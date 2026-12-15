import {
  findProcessingOwnerIndex,
  reduceProcessingEvent,
} from '@/features/conversation/domain/reduceProcessingEvent';
import { useConversationStopRequest } from '@/hooks/useConversationStopRequest';
import {
  PageModelScopeContext,
  usePageModel,
} from '@/modelScopes/usePageModel';
/* eslint-disable @typescript-eslint/no-use-before-define */
import {
  hydrateMcpAskInteractionsInMessageList,
  prependAndHydrateMcpAskMessageList,
  processInterventionSsePatch,
  useAgentInterventionHandlers,
} from '@/components/business-component/AgentIntervention';
import { reconcileAcpPermissionStatusesInMessageList } from '@/components/business-component/AgentIntervention/utils/reconcileAcpPermissionStatus';
import { reconcileFinalMessageState } from '@/components/business-component/AgentIntervention/utils/reconcileFinalMessageState';
import { isAgentVersionControlEnabled } from '@/constants/agent.constants';
import { SUCCESS_CODE } from '@/constants/codes.constants';
import {
  CONVERSATION_CONNECTION_URL,
  MESSAGE_PAGE_SIZE,
} from '@/constants/common.constants';
import { EVENT_TYPE } from '@/constants/event.constants';
import { reduceTerminalEvent } from '@/features/conversation/domain/reduceTerminalEvent';
import {
  classifyWorkspaceFileRefresh,
  streamingContentRefreshAction,
} from '@/features/conversation/domain/workspaceFileChange';
import { useConversationActiveState } from '@/hooks/useConversationActiveState';
import { useResumeStreamHandlers } from '@/hooks/useResumeStreamHandlers';
import { getCustomBlock } from '@/plugins/ds-markdown-process';
import {
  appendThinkChunk,
  finalizeThinkBlock,
  hasOpenThinkBlock,
} from '@/plugins/ds-markdown-think';
import {
  apiAgentConversation,
  apiAgentConversationChatStop,
  apiAgentConversationChatSuggest,
  apiAgentConversationMessageList,
  apiAgentConversationUpdate,
} from '@/services/agentConfig';
import { dict } from '@/services/i18nRuntime';
import {
  apiEnsurePod,
  apiGetStaticFileList,
  apiKeepalivePod,
  apiRestartAgent,
  apiRestartPod,
  isEnsurePodThrottledError,
  type ComputerPodAppStage,
} from '@/services/vncDesktop';
import {
  AgentComponentTypeEnum,
  AssistantRoleEnum,
  ConversationEventTypeEnum,
  HideDesktopEnum,
  MessageModeEnum,
  MessageTypeEnum,
  TaskStatus,
} from '@/types/enums/agent';
import {
  CreateUpdateModeEnum,
  MessageStatusEnum,
  ProcessingEnum,
} from '@/types/enums/common';
import { BindCardStyleEnum } from '@/types/enums/plugin';
import {
  AgentTypeEnum,
  EditAgentShowType,
  OpenCloseEnum,
} from '@/types/enums/space';
import {
  AgentManualComponentInfo,
  GuidQuestionDto,
} from '@/types/interfaces/agent';
import { CardDataInfo } from '@/types/interfaces/cardInfo';
import type { BindConfigWithSub } from '@/types/interfaces/common';
import type {
  AttachmentFile,
  ConversationChatParams,
  ConversationChatResponse,
  ConversationChatSuggestParams,
  ConversationInfo,
  MessageInfo,
  MessageQuestionExtInfo,
  ProcessingInfo,
  SendMessageParams,
} from '@/types/interfaces/conversationInfo';
import {
  CardInfo,
  ConversationFinalResult,
} from '@/types/interfaces/conversationInfo';
import { RequestResponse } from '@/types/interfaces/request';
import {
  StaticFileInfo,
  StaticFileListResponse,
  VncDesktopContainerInfo,
} from '@/types/interfaces/vncDesktop';
import { extractTaskResult } from '@/utils';
import { emitConversationChanged } from '@/utils/directorySyncEvents';

import { useConversationTerminalFinalizer } from '@/hooks/useConversationTerminalFinalizer';
import { modalConfirm } from '@/utils/ant-custom';
import { isEmptyObject } from '@/utils/common';
import {
  applyTerminalTaskStatus,
  createSyncConversationTaskStatus,
  emitConversationListTaskStatus,
  mergeConversationInfoTaskStatus,
  resolveTerminalTaskStatus,
  subscribeChatFinishedTaskSync,
  syncTerminalConversationTaskStatus,
} from '@/utils/conversationTaskStatusSync';
import eventBus from '@/utils/eventBus';
import { createSSEConnection } from '@/utils/fetchEventSourceConversationInfo';
import {
  perfTracker,
  type MessagePerfLifecycle,
} from '@/utils/hostBridge/perfTracker';
import { conversationErrorTerminalLogger } from '@/utils/logger';
import { useRequest } from 'ahooks';
import { message } from 'antd';
import dayjs from 'dayjs';
import { throttle } from 'lodash';
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useModel } from 'umi';
import { v4 as uuidv4 } from 'uuid';
import {
  appendOutgoingConversationMessages,
  preserveOptimisticMessageTail,
  reconcileConversationSnapshotMessages,
  shouldDropLateMessageChunk,
} from './conversationInfoMessageList';

/** 后端漏发结构化干预事件时，等待持久化完成的补偿读取间隔。 */
const DEFERRED_INTERVENTION_RELOAD_DELAYS = [250, 750, 1500] as const;

/** FINAL_RESULT 中用于标识服务端执行事件的标准 markdown 协议标签。 */
const FINAL_EVENT_PROCESS_TAG_RE =
  /<markdown-custom-process\b[^>]*\btype=["']Event["']/i;

export default () => {
  const conversationQueryGenerationRef = useRef(0);
  const invalidateConversationQuery = useCallback(() => {
    conversationQueryGenerationRef.current += 1;
  }, []);
  // 历史记录
  const { runHistory, runHistoryItem } = useModel('conversationHistory');
  const { showPagePreview, handleChatProcessingList } = usePageModel('chat');
  // 是否是应用智能体模式
  const { isAppSidebarMode: globalIsAppSidebarMode } = useModel('useOpenApp');
  // 商业客户端常驻实例对应独立 /home/chat 或工作台，不属于开放应用侧栏。
  // 避免别的标签改变全局 useOpenApp 后影响隐藏实例的消息和列表同步。
  const isAppSidebarMode = useContext(PageModelScopeContext)
    ? false
    : globalIsAppSidebarMode;
  // 会话信息
  const [conversationInfo, setConversationInfo] =
    useState<ConversationInfo | null>();
  // 使用 ref 跟踪最新的 conversationInfo，解决异步回调中的闭包陈旧问题
  const conversationInfoRef = useRef<ConversationInfo | null>(null);
  useEffect(() => {
    conversationInfoRef.current = conversationInfo || null;
  }, [conversationInfo]);

  // 当前会话ID
  const [currentConversationId, setCurrentConversationId] = useState<
    number | null
  >(null);
  // 会话消息ID
  const [currentConversationRequestId, setCurrentConversationRequestId] =
    useState<string>('');
  // 是否用户问题建议
  // const [isSuggest, setIsSuggest] = useState<boolean>(false);
  const isSuggest = useRef(false);
  const setIsSuggest = (suggest: boolean) => {
    isSuggest.current = suggest;
  };
  // 是否还有更多消息, 默认没有更多消息，这样默认隐藏加载更多按钮
  const [isMoreMessage, setIsMoreMessage] = useState<boolean>(false);
  // 加载更多消息的状态
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  // 会话信息
  const [messageList, setMessageList] = useState<MessageInfo[]>([]);

  const { respondAcpPermission, respondMcpAsk } = useAgentInterventionHandlers({
    setMessageList,
    conversationId: currentConversationId,
  });
  // 缓存消息列表，用于消息会话错误时，修改消息状态（将当前会话的loading状态的消息改为Error状态）
  const messageListRef = useRef<MessageInfo[]>([]);
  const messageListRuntimeSyncFrameRef = useRef<number | null>(null);
  // 会话问题建议
  const [chatSuggestList, setChatSuggestList] = useState<
    string[] | GuidQuestionDto[]
  >([]);
  const messageViewRef = useRef<HTMLDivElement | null>(null);
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortConnectionRef = useRef<unknown>();
  const [showType, setShowType] = useState<EditAgentShowType>(
    EditAgentShowType.Hide,
  );
  // 会话请求ID
  const [requestId, setRequestId] = useState<string>('');
  // 会话消息ID
  const messageIdRef = useRef<string>('');
  /** 刷新 Git 源代码管理列表（由 Chat / ConversationAgent 等页面注入 fileView.refreshGitList） */
  const refreshGitListRef = useRef<(() => void | Promise<void>) | null>(null);
  // 调试结果
  const [finalResult, setFinalResult] =
    useState<ConversationFinalResult | null>(null);
  // 是否需要更新主题
  const needUpdateTopicRef = useRef<boolean>(true);
  // 展示台卡片列表
  const [cardList, setCardList] = useState<CardInfo[]>([]);
  // 是否正在加载会话
  const [isLoadingConversation, setIsLoadingConversation] =
    useState<boolean>(false);

  // 其它调用接口的情况下判断是否正在加载中用于禁用聊天发送按钮
  const [isLoadingOtherInterface, setIsLoadingOtherInterface] =
    useState<boolean>(false);

  // 会话活跃态状态机（与 conversationAgent model 共用实现，避免双份维护漂移）：
  // 乐观终态 ack + 发送保活 + 变迁溯源日志 + rAF 派生重算调度。
  // ack 的置位/复位点位在 model 侧：sweep 与 onError 置位、handleClearSideEffect 复位
  const {
    isConversationActive,
    isAwaitingChatTerminal,
    setIsAwaitingChatTerminal,
    setIsConversationActive,
    checkConversationActive,
    disabledConversationActive,
    syncMessageListRuntimeState,
    roundTerminalAckRef,
    lastSendAtRef,
  } = useConversationActiveState({
    messageListRef,
    messageListRuntimeSyncFrameRef,
    handleChatProcessingList,
    modelSource: 'conversationInfo',
  });
  // 添加一个 ref 来控制是否允许自动滚动
  const allowAutoScrollRef = useRef<boolean>(true);
  // 是否显示点击下滚按钮
  const [showScrollBtn, setShowScrollBtn] = useState<boolean>(false);
  // 可手动选择的组件列表
  const [manualComponents, setManualComponents] = useState<
    AgentManualComponentInfo[]
  >([]);

  // 变量参数
  const [variables, setVariables] = useState<BindConfigWithSub[]>([]);

  // 定时任务弹窗状态管理
  const [isTimedTaskOpen, setIsTimedTaskOpen] = useState<boolean>(false);
  const [timedTaskMode, setTimedTaskMode] = useState<CreateUpdateModeEnum>();

  // 用户填写的变量参数
  const [userFillVariables, setUserFillVariables] = useState<Record<
    string,
    string | number
  > | null>(null);
  // 必填变量参数name列表
  const [requiredNameList, setRequiredNameList] = useState<string[]>([]);

  // 文件树显隐状态
  const [isFileTreeVisible, setIsFileTreeVisible] = useState<boolean>(false);
  // 文件树是否固定（用户点击后固定）
  const [isFileTreePinned, setIsFileTreePinned] = useState<boolean>(false);
  // 任务智能体会话中点击选中的文件ID
  const [taskAgentSelectedFileId, setTaskAgentSelectedFileId] =
    useState<string>('');
  // 任务智能体文件选择触发标志，每次点击按钮时传入不同的值（如时间戳），用于强制触发文件选择
  const [taskAgentSelectTrigger, setTaskAgentSelectTrigger] = useState<
    number | string
  >(0);
  /**
   * 会话结束（FINAL_RESULT）文件树刷新完成后，用于兜底重拉当前打开文件正文的触发标志。
   * 场景：会话中 agent 修改了“当前已打开”的文件，但最终输出未携带指向它的
   * <task-result><file>（或 file 指向其他文件），既有“树长度变化 / task-result 命中 /
   * 手动刷新”三条正文刷新路径均未触发，正文停留在旧值。此处通过时间戳通知页面层
   * 调用 refreshSelectedFileContent，在树刷新完成后同步当前打开文件的内容。
   */
  const [fileTreeRefreshTrigger, setFileTreeRefreshTrigger] =
    useState<number>(0);
  /**
   * 流式编辑当前预览文件时只重拉正文，不刷文件树。
   * 页面把正在预览的文件 id 写入 previewFileIdRef。
   */
  const [
    previewFileContentRefreshTrigger,
    setPreviewFileContentRefreshTrigger,
  ] = useState<number>(0);
  const previewFileIdRef = useRef('');
  const setPreviewFileId = useCallback((fileId: string) => {
    previewFileIdRef.current = fileId;
  }, []);
  // 文件树数据
  const [fileTreeData, setFileTreeData] = useState<StaticFileInfo[]>([]);
  // 文件树数据加载状态
  const [fileTreeDataLoading, setFileTreeDataLoading] =
    useState<boolean>(false);
  /**
   * 页面自管文件树标志（#5a 文件树懒加载收尾）：Chat 页可见树已切单层懒加载 hook，
   * 模型层全量递归拉取对其无消费价值。置 true 后 refreshFileListImmediately 不再
   * 发起全量拉取，改发 fileTreeRefreshTrigger 由页面层自行刷新当前层。
   * 依赖模型全量树的页面（ConversationAgent / EditAgent 预览调试 /
   * SkillDetailsConversation）保持默认 false，行为不变。
   */
  const [fileTreeSelfManaged, setFileTreeSelfManagedState] =
    useState<boolean>(false);
  // ref 镜像：refreshFileListImmediately 读取标志时不引入依赖重建，
  // 避免 SSE 闭包持有旧的节流函数
  const fileTreeSelfManagedRef = useRef<boolean>(false);
  const setFileTreeSelfManaged = useCallback((value: boolean) => {
    fileTreeSelfManagedRef.current = value;
    setFileTreeSelfManagedState(value);
  }, []);
  // 文件树视图模式
  const [viewMode, setViewMode] = useState<'preview' | 'desktop'>('preview');
  // 使用 ref 跟踪当前视图模式和文件树可见状态，用于避免不必要的刷新
  const viewModeRef = useRef<'preview' | 'desktop'>('preview');
  const isFileTreeVisibleRef = useRef<boolean>(false);
  // 远程桌面容器信息
  const [vncContainerInfo, setVncContainerInfo] =
    useState<VncDesktopContainerInfo | null>(null);

  // 打开定时任务弹窗
  const openTimedTask = useCallback((taskMode: CreateUpdateModeEnum) => {
    setIsTimedTaskOpen(true);
    setTimedTaskMode(taskMode);
  }, []);

  // 关闭定时任务弹窗
  const closeTimedTask = useCallback(() => {
    setIsTimedTaskOpen(false);
  }, []);

  // 查询文件列表
  const { runAsync: runGetStaticFileList } = useRequest(apiGetStaticFileList, {
    manual: true,
    debounceWait: 500,
    onSuccess: (result: RequestResponse<StaticFileListResponse>) => {
      setFileTreeDataLoading(false);
      const files = result?.data?.files || [];
      if (files?.length) {
        const _fileTreeData = files.map((item) => ({
          ...item,
          fileId: item.name,
        }));
        setFileTreeData(_fileTreeData);
      } else {
        // 如果文件列表为空，则清空文件树数据(比如：删除所有文件后，文件树数据为空)
        setFileTreeData([]);
      }
    },
    onError: () => {
      setFileTreeDataLoading(false);
      setFileTreeData([]);
    },
  });

  /**
   * 网站应用环境（仅 AppDevPro 设置）。
   * 未设置时 computer/pod 老接口不带 appStage，保证会话智能体等页面行为不变。
   */
  const podAppStageRef = useRef<ComputerPodAppStage | undefined>(undefined);
  const setPodAppStage = useCallback((stage?: ComputerPodAppStage) => {
    podAppStageRef.current = stage;
  }, []);

  const ensurePodWithStage = useCallback(
    (cId: number) => apiEnsurePod(cId, podAppStageRef.current),
    [],
  );
  const keepalivePodWithStage = useCallback(
    (cId: number) => apiKeepalivePod(cId, podAppStageRef.current),
    [],
  );
  const restartPodWithStage = useCallback(
    (cId: number) => apiRestartPod(cId, podAppStageRef.current),
    [],
  );
  const restartAgentWithStage = useCallback(
    (cId: number) => apiRestartAgent(cId, podAppStageRef.current),
    [],
  );

  /**
   * 仅在标签页从隐藏恢复时，keepalive 轮询才补一次 ensure。
   * 否则 onBefore 会在「刚 ensure 完立刻启动保活」时再打一次 ensure。
   */
  const keepaliveNeedEnsureRef = useRef(false);
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        keepaliveNeedEnsureRef.current = true;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  // 重启智能体
  const { run: restartAgent, loading: isRestartAgentLoading } = useRequest(
    restartAgentWithStage,
    {
      manual: true,
      debounceWait: 500,
      onSuccess: (result: RequestResponse<null>) => {
        const { code } = result;
        if (code === SUCCESS_CODE) {
          message.success(
            dict('PC.Models.ConversationInfo.restartAgentSuccess'),
          );
        }
      },
    },
  );

  // 立即刷新文件列表（供用户手动点击刷新按钮使用，不做节流）
  const refreshFileListImmediately = useCallback(
    async (cId?: number) => {
      if (!cId) {
        return;
      }
      // 页面自管文件树：跳过全量递归拉取，改发时间戳由页面层（Chat 单层
      // hook 订阅 fileTreeRefreshTrigger）自行刷新当前层
      if (fileTreeSelfManagedRef.current) {
        setFileTreeRefreshTrigger(Date.now());
        return;
      }
      setFileTreeDataLoading(true);
      // 单层刷新，并通知页面上的文件树重拉已展开目录，显示最新结果。
      setFileTreeRefreshTrigger(Date.now());
      await runGetStaticFileList(cId, {
        relativePath: '',
        recursive: false,
      });
    },
    [runGetStaticFileList],
  );

  // 处理文件列表刷新事件（节流，供 SSE / 自动触发场景防刷）
  const handleRefreshFileList = useMemo(
    () =>
      throttle(refreshFileListImmediately, 5000, {
        leading: true,
        trailing: true,
      }),
    [refreshFileListImmediately],
  );

  /** 只重拉当前预览文件正文，5 秒内合并，和文件树节流分开 */
  const refreshPreviewFileContentOnly = useMemo(
    () =>
      throttle(
        () => {
          setPreviewFileContentRefreshTrigger(Date.now());
        },
        5000,
        { leading: true, trailing: true },
      ),
    [],
  );

  /**
   * 流式内容变更：只有改到当前预览文件才刷正文。
   * 不进入文件树节流。结构变化单独走 handleRefreshFileList，
   * 后面的编辑不会把已经排上的文件树刷新换成正文刷新。
   */
  const refreshSelectedFileContentThrottled = useCallback(
    (_cId: number, paths: string[]) => {
      if (
        streamingContentRefreshAction(paths, previewFileIdRef.current) !==
        'content'
      ) {
        return;
      }
      refreshPreviewFileContentOnly();
    },
    [refreshPreviewFileContentOnly],
  );

  // 打开预览视图或远程桌面视图时修改状态值
  const openPreviewChangeState = useCallback((mode: 'preview' | 'desktop') => {
    setViewMode(mode);
    setIsFileTreeVisible(true);
    // 更新 ref 值
    viewModeRef.current = mode;
    isFileTreeVisibleRef.current = true;
  }, []);

  // 远程桌面容器保活轮询
  const { run: runKeepalivePodPolling, cancel: stopKeepalivePodPolling } =
    useRequest(keepalivePodWithStage, {
      manual: true,
      loadingDelay: 30000,
      debounceWait: 5000,
      pollingInterval: 60000, // 轮询间隔，单位ms
      // 在屏幕不可见时，暂时暂停定时任务。
      pollingWhenHidden: false,
      // 轮询错误重试次数。如果设置为 -1，则无限次
      pollingErrorRetryCount: -1,
      // 仅标签页从隐藏恢复时补 ensure；刚启动保活时页面本来就是可见的，不能再打一次
      onBefore: async (params) => {
        if (
          !keepaliveNeedEnsureRef.current ||
          document.visibilityState !== 'visible' ||
          !params[0]
        ) {
          return;
        }
        keepaliveNeedEnsureRef.current = false;
        try {
          console.log(
            '[keepalive] Page visible, calling apiEnsurePod to ensure container running',
          );
          await ensurePodWithStage(params[0]);
        } catch (error) {
          console.error('[keepalive] apiEnsurePod failed:', error);
        }
      },
    });

  /**
   * 打开远程桌面视图
   * @param cId 会话 ID
   * @param options.stopKeepalive 打开前是否停止现有保活，默认 true。
   *   AppDevPro 进页已启动保活，传 false 避免会话事件打断轮询。
   *   其它页面不传该参数，行为与原先一致。
   */
  const openDesktopView = useCallback(
    async (cId: number, options?: { stopKeepalive?: boolean }) => {
      // 默认停止保活；AppDevPro 开发环境传 false，沿用进页已开的轮询
      if (options?.stopKeepalive !== false) {
        stopKeepalivePodPolling();
      }

      // 如果智能体配置的远程桌面不隐藏，则打开远程桌面视图
      if (
        conversationInfoRef.current?.agent?.hideDesktop !== HideDesktopEnum.Yes
      ) {
        // 打开预览视图或远程桌面视图时修改状态值
        openPreviewChangeState('desktop');
      }
      try {
        // 启动容器
        const { code, data } = await ensurePodWithStage(cId);
        if (code === SUCCESS_CODE) {
          // 设置远程桌面容器信息
          setVncContainerInfo(data?.container_info);
          // 启动保活, 60秒保活一次
          runKeepalivePodPolling(cId);
        }
      } catch (error) {
        console.error('Failed to open remote desktop view', error);
      }
    },
    [],
  );

  /**
   * 仅 ensurePod + 恢复 keepalive（不做视图切换），供 VncPreview 重连前调用。
   *
   * 与 openDesktopView 的区别：ensure 失败 / 节流 / 业务码非成功一律 rethrow，
   * 让调用方（VncPreview.handleRetry）能区分成功 / 节流 / 真实失败——而不是像
   * openDesktopView 那样被 console.error 静默吞掉后，让用户对着不存在的容器空等 60s。
   * 节流（容器刚 ensure 过、仍在运行）时仍恢复 keepalive，避免容器被回收——
   * 这正是「重连」要解决的回收问题（旧路径在节流/失败时会永久停 keepalive）。
   */
  const ensureDesktopConnection = useCallback(async (cId: number) => {
    try {
      const { code, data } = await ensurePodWithStage(cId);
      if (code !== SUCCESS_CODE) {
        // HTTP 200 但业务码非成功（配额/权限/策略等）：抛错让调用方感知
        throw new Error(`ensurePod failed (code: ${code})`);
      }
      setVncContainerInfo(data?.container_info);
      // 成功：重启 keepalive（先停后启，避免轮询叠加，按新 cId 重启）
      stopKeepalivePodPolling();
      runKeepalivePodPolling(cId);
    } catch (error) {
      // 节流 = 容器刚 ensure 过、仍在运行：重启 keepalive 后重新抛出，交调用方按节流处理；
      // 真实失败（网络/业务码/500）则不动 keepalive，避免误停仍在跑的轮询
      if (isEnsurePodThrottledError(error)) {
        stopKeepalivePodPolling();
        runKeepalivePodPolling(cId);
      }
      throw error;
    }
  }, []);

  /**
   * 重启智能体电脑。
   * @param cId 会话 ID
   * @param sandboxId 电脑 ID
   * @param options.openDesktop 非桌面视图且为云电脑时，是否先打开远程桌面。打开桌面会调用 ensure，默认 true
   * @returns 重启接口是否成功
   */
  const restartVncPod = useCallback(
    async (
      cId: number,
      sandboxId: string,
      options?: { openDesktop?: boolean },
    ): Promise<boolean> => {
      // 如果当前不是智能体电脑视图，并且用户选择是云端电脑（sandboxId === '-1'），则打开远程桌面视图
      if (
        options?.openDesktop !== false &&
        viewMode !== 'desktop' &&
        sandboxId === '-1'
      ) {
        // 切换到智能体电脑 tab。
        // AppDevPro 已通过 setPodAppStage 标记环境：打开桌面时不停进页保活。
        openDesktopView(cId, {
          stopKeepalive: !podAppStageRef.current,
        });
      }

      // 客户端电脑时，只重启容器，是否打开远程桌面视图由hideDesktop决定
      if (sandboxId !== '-1') {
        // 如果智能体配置的远程桌面不隐藏，则打开远程桌面视图
        if (
          conversationInfoRef.current?.agent?.hideDesktop !==
          HideDesktopEnum.Yes
        ) {
          // 打开预览视图或远程桌面视图时修改状态值
          openPreviewChangeState('desktop');
        }
      }

      const result = await restartPodWithStage(cId);
      if (result.code === SUCCESS_CODE) {
        message.success(
          dict('PC.Models.ConversationInfo.restartVncPodSuccess'),
        );
        return true;
      }
      return false;
    },
    [viewMode],
  );

  // 关闭预览视图
  const closePreviewView = useCallback(() => {
    // 关闭文件树
    setIsFileTreeVisible(false);
    // 更新 ref 值
    isFileTreeVisibleRef.current = false;

    // 停止保活
    stopKeepalivePodPolling();
  }, []);

  // 清除文件面板信息, 并关闭文件面板
  const clearFilePanelInfo = useCallback(() => {
    closePreviewView();
    // 清空文件树数据
    setFileTreeData([]);
    // 清除任务智能体待选文件，避免空文件树 + 残留 fileId 触发无限刷新
    setTaskAgentSelectedFileId('');
    setTaskAgentSelectTrigger(0);
    // 重置兜底刷新 trigger，避免切换会话后旧 trigger 残留
    setFileTreeRefreshTrigger(0);
    setPreviewFileContentRefreshTrigger(0);
    previewFileIdRef.current = '';
    // 设置视图模式为预览
    setViewMode('preview');
    // 更新 ref 值
    viewModeRef.current = 'preview';
    // 设置远程桌面容器信息为空
    setVncContainerInfo(null);
    // 重置文件树固定状态
    setIsFileTreePinned(false);
  }, []);

  // 打开预览视图
  const openPreviewView = useCallback(
    async (
      cId: number,
      options?: { forceRefresh?: boolean; skipFileTreeRefresh?: boolean },
    ) => {
      // 停止保活
      stopKeepalivePodPolling();

      // 检查是否需要刷新文件列表
      // 只有在模式发生变化（从 desktop 切换到 preview）或首次打开文件树时才刷新。
      // 任务结果点击会自行搜索并加载所在目录，传 skipFileTreeRefresh 避免再刷根目录。
      const needRefresh =
        !options?.skipFileTreeRefresh &&
        (options?.forceRefresh ||
          viewModeRef.current !== 'preview' ||
          !isFileTreeVisibleRef.current);

      // 打开预览视图或远程桌面视图时修改状态值
      openPreviewChangeState('preview');
      // 只在需要时触发文件列表刷新事件
      if (needRefresh) {
        await refreshFileListImmediately(cId);
      }
    },
    [refreshFileListImmediately, openPreviewChangeState],
  );

  // 滚动到底部
  const messageViewScrollToBottom = () => {
    // 只有在允许自动滚动时才执行滚动
    if (!allowAutoScrollRef.current) {
      return;
    }
    // 滚动到底部
    const element = messageViewRef.current;
    if (element) {
      // 标记为程序触发的滚动，避免被误判为用户滚动
      // 通过设置一个临时属性来标记
      (element as any).__isProgrammaticScroll = true;
      element.scrollTo({
        top: element.scrollHeight,
        behavior: 'smooth',
      });
      // 在滚动完成后清除标记（smooth 滚动大约需要 500ms）
      setTimeout(() => {
        (element as any).__isProgrammaticScroll = false;
      }, 600);
    }
  };

  // 修改 handleScrollBottom 函数，添加自动滚动控制
  const handleScrollBottom = () => {
    if (allowAutoScrollRef.current) {
      scrollTimeoutRef.current = setTimeout(() => {
        // 滚动到底部
        messageViewScrollToBottom();
      }, 400);
    }
  };

  // 根据用户消息更新会话主题
  const { runAsync: runUpdateTopic } = useRequest(apiAgentConversationUpdate, {
    manual: true,
    debounceWait: 300,
    onSuccess: (result: RequestResponse<ConversationInfo>) => {
      needUpdateTopicRef.current = false;
      setConversationInfo(
        (info) =>
          ({
            ...info,
            topic: result?.data?.topic,
            icon: result?.data?.icon,
            topicUpdated: result?.data?.topicUpdated,
          } as ConversationInfo),
      );
      if (result?.data?.id !== undefined) {
        emitConversationChanged({
          operation: 'updated',
          conversationId: String(result.data.id),
          patch: {
            topic: result.data.topic,
            icon: result.data.icon,
          },
          origin: 'conversation-legacy',
          reason: 'auto-topic',
        });
      }
    },
  });

  /**
   * 更新会话主题（仅在会话开始时调用一次）
   * @param params - 会话参数
   * @param currentInfo - 当前会话信息
   * @param isSync - 是否同步会话记录
   * @description 该方法用于在会话开始时更新主题，通过 needUpdateTopicRef 确保只调用一次
   */
  const updateTopicOnce = useCallback(
    async (
      params: ConversationChatParams,
      currentInfo: ConversationInfo | null | undefined,
      isSync: boolean,
    ) => {
      // 检查是否需要更新主题：必须满足以下条件
      // 1. isSync 为 true（需要同步）
      // 2. conversationInfo 存在
      // 3. topicUpdated 不等于 1（主题未更新过）或 topic 为空（bug2382：
      //    /api/project/create 预建会话预置 topicUpdated=1+空 topic，仅看标记
      //    会被堵死——无名即应尝试自动命名）
      // 4. needUpdateTopicRef.current 为 true（允许更新）
      if (
        isSync &&
        currentInfo &&
        (currentInfo?.topicUpdated !== 1 || !currentInfo?.topic) &&
        needUpdateTopicRef.current
      ) {
        // 标记已更新，防止重复调用
        needUpdateTopicRef.current = false;

        try {
          // 调用更新主题接口
          const result: RequestResponse<ConversationInfo> =
            await runUpdateTopic({
              id: params.conversationId,
              firstMessage: params.message,
            });

          // 更新会话信息
          setConversationInfo({
            ...currentInfo,
            topicUpdated: result.data?.topicUpdated,
            topic: result.data?.topic,
          });

          if (!isAppSidebarMode) {
            eventBus.emit(EVENT_TYPE.RefreshConversationList, {
              conversationId: params.conversationId,
              reason: 'topic-updated',
            });
          }

          // 如果是应用智能体模式，则同步更新当前智能体的会话记录
          if (isAppSidebarMode) {
            // 如果是会话聊天页（chat页），同步更新会话记录
            runHistory({
              agentId: currentInfo.agentId,
              limit: 8,
            });
          } else {
            // 如果是会话聊天页（chat页），同步更新会话记录
            runHistory({
              agentId: null,
              limit: 5,
            });

            // 获取当前智能体的历史记录
            runHistoryItem({
              agentId: currentInfo.agentId,
              limit: 20,
            });
          }
        } catch (error) {
          console.error('Failed to update session theme:', error);
          // 更新失败时重置标志，允许下次重试
          needUpdateTopicRef.current = true;
        }
      }
    },
    [runUpdateTopic, runHistory, runHistoryItem, isAppSidebarMode],
  );

  // 处理变量参数
  const handleVariables = (_variables: BindConfigWithSub[]) => {
    setVariables(_variables);
    // 必填参数name列表
    const _requiredNameList = _variables
      ?.filter(
        (item: BindConfigWithSub) => !item.systemVariable && item.require,
      )
      ?.map((item: BindConfigWithSub) => item.name);
    setRequiredNameList(_requiredNameList || []);
  };

  // ===== 统一终态清算 =====
  // 终态无论从哪条路径到达（chat SSE / sub 重放 / 轮询快照）一次性收敛状态机，
  // 打破「状态绑定在原发送连接回调」的卡死链（1677549 复现）。
  // 完整背景与守卫说明见 useConversationTerminalFinalizer。
  const {
    finalizeConversationTerminal,
    finalizeChatTerminalEvent,
    finalizeStreamingPlaceholder,
  } = useConversationTerminalFinalizer({
    source: 'conversationInfo',
    conversationInfoRef,
    lastSendAtRef,
    roundTerminalAckRef,
    setConversationInfo,
    setMessageList,
    messageListRef,
    setIsAwaitingChatTerminal,
    setIsConversationActive,
  });

  /**
   * 仅同步 taskStatus（ChatFinished / SSE 结束兜底），不导出、不侵入页面层
   */
  const syncConversationTaskStatus = useCallback(
    createSyncConversationTaskStatus(setConversationInfo),
    [],
  );

  // taskStatus=EXECUTING 时自动监听 ChatFinished，无需各页面手动接入
  useEffect(() => {
    return subscribeChatFinishedTaskSync(
      conversationInfo?.id,
      conversationInfo?.taskStatus,
      syncConversationTaskStatus,
    );
  }, [
    conversationInfo?.id,
    conversationInfo?.taskStatus,
    syncConversationTaskStatus,
  ]);

  // 设置所有的详细信息
  const setChatProcessingList = (messageList: MessageInfo[]) => {
    const list: any[] = [];
    messageList
      .filter((item) => item.role === AssistantRoleEnum.ASSISTANT)
      .forEach((item) => {
        const componentExecutedList = item?.componentExecutedList || [];
        // 补充执行ID，过滤掉 result 为空或无 executeId 的条目（如 SandboxStart 类型）
        const _list = componentExecutedList
          .filter((item: any) => item?.result?.executeId)
          .map((item: any) => ({
            ...item,
            executeId: item.result.executeId,
          }));
        list.push(..._list);
      });

    handleChatProcessingList(list);
  };

  /** 静默同步轮询/恢复读取到的消息快照，不触发整页 loading 或强制滚动。 */
  const syncConversationSnapshotMessages = useCallback(
    (snapshot: ConversationInfo) => {
      if (
        !snapshot ||
        !conversationInfoRef.current ||
        String(snapshot.id) !== String(conversationInfoRef.current.id)
      ) {
        return;
      }

      const incoming = hydrateMcpAskInteractionsInMessageList(
        snapshot.messageList || [],
      );
      const preview = reconcileConversationSnapshotMessages(
        messageListRef.current,
        incoming,
      );
      if (preview === messageListRef.current) {
        return;
      }
      messageListRef.current = preview;
      setMessageList((prev) => {
        const merged = reconcileConversationSnapshotMessages(prev, incoming);
        if (merged === prev) {
          return prev;
        }
        messageListRef.current = merged;
        return merged;
      });
      setChatProcessingList(preview);
      syncMessageListRuntimeState();
    },
    [syncMessageListRuntimeState],
  );

  // 查询会话消息列表
  const { runAsync: runQueryConversationMessageList } = useRequest(
    apiAgentConversationMessageList,
    {
      manual: true,
      debounceWait: 300,
    },
  );

  // 加载更多消息
  const handleLoadMoreMessage = async (conversationId: number) => {
    if (
      !conversationId ||
      loadingMore ||
      !isMoreMessage ||
      messageList?.length === 0
    ) {
      return;
    }

    // 使用消息列表第一项的 index 属性值作为查询的起始索引
    // 如果没有第一项或第一项没有 index 属性，则使用 0 作为默认值
    const firstMessage = messageList?.[0] as MessageInfo;
    const currentIndex = firstMessage?.index || 0;

    setLoadingMore(true);
    try {
      const { code, data } = await runQueryConversationMessageList({
        conversationId,
        index: currentIndex,
        size: MESSAGE_PAGE_SIZE,
      });

      if (code === SUCCESS_CODE) {
        // 如果查询到的消息数量大于0，则表示有更多消息
        if (!!data?.length) {
          // 将新消息追加到消息列表前面
          setMessageList((messageList: MessageInfo[]) =>
            prependAndHydrateMcpAskMessageList(data, messageList),
          );

          // 如果查询到的消息数量小于20，则表示没有更多消息
          if (data.length < MESSAGE_PAGE_SIZE) {
            setIsMoreMessage(false);
          } else {
            setIsMoreMessage(true);
          }
          // 滚动位置保持由 UnifiedChatSession 的 loadingMore 锚定负责
          // （useUnifiedChatScroll 触发沿记录锚点、落地沿恢复+安置窗口）。
          // 不在此调旧线 adjustScrollPositionAfterDOMUpdate：其活动窗口标记
          // 会让新线锚定整体让位，只剩单帧 ΔH+600ms 兜底且不跟随用户滚动，
          // prepend 后视口跳位/断档（NW-254）。
        } else {
          // 如果查询到的消息数量为0，则表示没有更多消息
          setIsMoreMessage(false);
        }
      }
    } catch (error) {
      console.error('Failed to load more messages:', error);
    } finally {
      setLoadingMore(false);
    }
  };

  // 查询会话
  const {
    run: runQueryWithGeneration,
    runAsync: runAsyncWithGeneration,
    loading: loadingConversation,
  } = useRequest(
    (_generation: number, ...args: Parameters<typeof apiAgentConversation>) =>
      apiAgentConversation(...args),
    {
      manual: true,
      debounceWait: 300,
      loadingDelay: 300, // 300ms内不显示loading
      onSuccess: (result: RequestResponse<ConversationInfo>, [generation]) => {
        if (generation !== conversationQueryGenerationRef.current) return;
        setIsLoadingConversation(true);
        const { data } = result;
        // 设置所有的详细信息
        setChatProcessingList(data?.messageList || []);
        // 设置会话信息（合并 taskStatus，避免 reload 把 FINAL_RESULT 已落的终态盖回 EXECUTING）
        setConversationInfo((prev) =>
          mergeConversationInfoTaskStatus(prev, data),
        );
        // 缓存当前会话ID
        if (data?.id) {
          setCurrentConversationId(data.id);
        }
        // // 如果任务状态为执行中，则设置会话状态为进行中
        // if (data?.taskStatus === TaskStatus.EXECUTING) {
        //   setIsConversationActive(true);
        // }
        // 是否开启用户问题建议
        setIsSuggest(data?.agent?.openSuggest === OpenCloseEnum.Open);
        // 可手动选择的组件列表
        setManualComponents(data?.agent?.manualComponents || []);
        // 变量参数
        const _variables = data?.agent?.variables || [];
        // 处理变量参数
        handleVariables(_variables);
        // 用户填写的变量参数
        setUserFillVariables(data?.variables || null);
        // 消息列表
        const _messageList = hydrateMcpAskInteractionsInMessageList(
          data?.messageList || [],
        );
        const len = _messageList?.length || 0;
        if (len) {
          // 保留本地末尾尚未落库的乐观消息（sub 续会话 / 切会话 reload 不再冲掉刚发送的用户消息）
          setMessageList((prev) => {
            const merged = preserveOptimisticMessageTail(prev, _messageList);
            messageListRef.current = merged;
            return merged;
          });
          // 最后一条消息为"问答"时，获取问题建议
          const lastMessage = _messageList[len - 1];
          if (
            lastMessage.type === MessageModeEnum.QUESTION &&
            lastMessage.ext?.length
          ) {
            // 问题建议列表
            const suggestList =
              lastMessage.ext.map((item) => item.content) || [];
            setChatSuggestList(suggestList);
          }
          // 如果消息列表大于1时，说明已开始会话，就不显示预置问题，反之显示
          else if (len === 1) {
            const guidQuestionDtos = data?.agent?.guidQuestionDtos || [];
            // 如果存在预置问题，显示预置问题
            setChatSuggestList(guidQuestionDtos);
          }

          // 无论初始返回的 messageList 长度多少，都认为可能有历史消息，
          // 保证第一次上滑到顶部时始终调用一次列表接口进行确认。
          if (len > 0) {
            setIsMoreMessage(true);
          }
        }
        // 不存在会话消息时，才显示开场白预置问题
        else {
          // 后端暂返回空时仍保留本地乐观尾巴（避免冲掉刚发送的消息）
          setMessageList((prev) => {
            const merged = preserveOptimisticMessageTail(prev, []);
            messageListRef.current = merged;
            return merged;
          });
          const guidQuestionDtos = data?.agent?.guidQuestionDtos || [];
          // 如果存在预置问题，显示预置问题
          setChatSuggestList(guidQuestionDtos);
        }

        syncMessageListRuntimeState();

        // 通过 requestAnimationFrame 在接下来的 800ms 内持续并在浏览器每次重绘前强制置底
        // 能够完美解决由于聊天气泡、Markdown、图片等异步渲染撑开高度，导致的跳闪和未置底问题
        const startTime = Date.now();
        const forceScrollToBottom = () => {
          // 滚动到底部
          const element = messageViewRef?.current;
          if (element) {
            element.scrollTo({
              top: element.scrollHeight,
              behavior: 'instant',
            });
          }
          if (Date.now() - startTime < 800) {
            requestAnimationFrame(forceScrollToBottom);
          }
        };
        requestAnimationFrame(forceScrollToBottom);
      },
      onError: () => {
        setIsLoadingConversation(true);
        disabledConversationActive('query-on-error');
      },
    },
  );
  const runQueryConversation = useCallback(
    (...args: Parameters<typeof apiAgentConversation>) =>
      runQueryWithGeneration(conversationQueryGenerationRef.current, ...args),
    [runQueryWithGeneration],
  );
  const runAsync = useCallback(
    (...args: Parameters<typeof apiAgentConversation>) =>
      runAsyncWithGeneration(conversationQueryGenerationRef.current, ...args),
    [runAsyncWithGeneration],
  );

  // 智能体会话问题建议
  const { run: runChatSuggest, loading: loadingSuggest } = useRequest(
    apiAgentConversationChatSuggest,
    {
      manual: true,
      debounceWait: 300,
      onSuccess: (result: RequestResponse<string[]>) => {
        setChatSuggestList(result.data);
        handleScrollBottom();
      },
    },
  );

  // 停止会话请求
  const { runAsync: runStopConversationReq } = useRequest(
    apiAgentConversationChatStop,
    {
      manual: true,
      debounceWait: 300,
    },
  );

  // 等待后台自然结束，不提前中断 SSE 或改写消息终态。
  const {
    stop: runStopConversation,
    isStopping: waitingForStop,
    isStopPending,
  } = useConversationStopRequest(
    currentConversationId,
    isConversationActive ||
      isAwaitingChatTerminal ||
      conversationInfo?.taskStatus === TaskStatus.EXECUTING,
    runStopConversationReq,
  );
  const loadingStopConversation = waitingForStop;

  // 修改消息列表
  const handleChangeMessageList = (
    params: ConversationChatParams,
    res: ConversationChatResponse,
    // 自定义随机id
    currentMessageId: string,
  ) => {
    const { data, eventType } = res;
    setCurrentConversationRequestId(res.requestId);

    // 立即执行同步更新：React 18 会自动处理批量更新合并，无需手动防抖。
    // 这保证了流式输出中的每一个数据包（Chunk）都能被正确拼接，且不会丢失。
    setMessageList((messageList) => {
      if (!messageList?.length) {
        return [];
      }
      // 深拷贝消息列表
      let list: any[] = [...messageList];
      let index = list.findIndex((item) => item.id === currentMessageId);
      // 数组splice方法的第二个参数表示删除的数量，这里我们只需要删除一个元素，所以设置为1， 如果为0，则表示不删除元素。
      let arraySpliceAction = 1;
      // 当前消息
      let currentMessage = list.find(
        (item) => item.id === currentMessageId,
      ) as MessageInfo;
      // 消息不存在时
      if (!currentMessage) {
        return messageList;
      }

      let newMessage: any = null;

      // 收口 text 中未闭合的思考标签块：思考被工具调用/正文/终态超越时调用。
      // 终态兜底路径拿不到 thinkBlocks 时传空串，由插件保留标签内已写出的内容。
      const closeOpenThinkBlock = () =>
        finalizeThinkBlock(
          currentMessage.text || '',
          currentMessage.thinkBlocks?.[currentMessage.thinkBlocks.length - 1] ||
            '',
        );

      const interventionPatch = processInterventionSsePatch(
        res,
        currentMessage,
        list,
      );
      if (interventionPatch) {
        list.splice(index, arraySpliceAction, interventionPatch);
        const reconciledList =
          reconcileAcpPermissionStatusesInMessageList(list);
        messageListRef.current = reconciledList;
        return reconciledList;
      }

      // 更新UI状态...
      if (eventType === ConversationEventTypeEnum.PROCESSING) {
        const processingResult = data.result || {};
        // 后端可能仅在 data.result.executeId 提供执行 ID；缺失时提升到顶层，
        // 否则 getCustomBlock / processingList 去重会因 executeId 为 undefined 而失效，
        // 导致流式处理块不展示。
        if (!data.executeId && processingResult.executeId) {
          data.executeId = processingResult.executeId;
        }
        const ownerIndex = findProcessingOwnerIndex(list, data);
        if (ownerIndex >= 0) {
          index = ownerIndex;
          currentMessage = list[index];
        }
        newMessage = reduceProcessingEvent(
          currentMessage,
          data,
          getCustomBlock,
          ownerIndex >= 0 ? undefined : finalizeThinkBlock,
        ).message;
        if (ownerIndex >= 0) {
          newMessage.status = currentMessage.status;
          newMessage.thinkingFinished = currentMessage.thinkingFinished;
        }

        // 添加处理扩展页面逻辑
        if (data.status === ProcessingEnum.EXECUTING) {
          // 判断页面类型
          if (data.type === 'Page') {
            const input = processingResult.input;
            // 添加页面类型 后的未返回默认 Page
            input.uri_type = processingResult.input.uri_type ?? 'Page';

            // 显示页面预览
            if (!input.uri_type || input.uri_type === 'Page') {
              const previewData = {
                uri: input.uri,
                params: input.arguments || {},
                executeId: data.executeId || '',
                method: input.method,
                request_id: input.request_id,
                data_type: input.data_type,
              };
              // console.log('CHART', previewData);
              // 显示页面预览
              showPagePreview(previewData);
            }

            // 链接类型
            if (input.uri_type === 'Link') {
              const input = processingResult.input;
              input.uri_type = processingResult.input.uri_type ?? 'Page';
              // 拼接 query 参数
              const queryString = new URLSearchParams(
                input.arguments,
              ).toString();
              const pageUrl = `${input.uri}?${queryString}`;
              window.open(pageUrl, '_blank');
            }
          }
        }

        // 已调用完毕后, 处理卡片信息
        if (
          data?.status === ProcessingEnum.FINISHED &&
          data?.cardBindConfig &&
          data?.cardData
        ) {
          // 卡片列表
          setCardList((cardList) => {
            // 竖向列表
            if (data.cardBindConfig?.bindCardStyle === BindCardStyleEnum.LIST) {
              // 过滤掉空对象, 因为cardData中可能存在空对象
              const _cardData =
                data?.cardData?.filter(
                  (item: CardDataInfo) => !isEmptyObject(item),
                ) || [];
              // 如果卡片列表不为空，则自动展开展示台
              if (_cardData?.length) {
                // 自动展开展示台
                setShowType(EditAgentShowType.Show_Stand);
              }
              const cardDataList =
                _cardData?.map((item: CardDataInfo) => ({
                  ...item,
                  cardKey: data.cardBindConfig.cardKey,
                })) || [];
              // 如果是同一次会话请求，则追加，否则更新
              return res.requestId === requestId
                ? [...cardList, ...cardDataList]
                : [...cardDataList];
            }
            // 自动展开展示台
            setShowType(EditAgentShowType.Show_Stand);
            // 单张卡片
            const cardInfo = {
              ...data?.cardData,
              cardKey: data.cardBindConfig?.cardKey,
            };
            // 如果是同一次会话请求，则追加，否则更新
            return (
              res.requestId === requestId ? [...cardList, cardInfo] : [cardInfo]
            ) as CardInfo[];
          });
        }

        // 通用型任务处理(打开远程桌面)
        // 仅云电脑（'-1'）会话响应 OPEN_DESKTOP 自动打开：个人/共享电脑会话入口按钮已隐藏，
        // 桌面路由也不可达（ttyd gateway route not found），且 openDesktopView 会 ensurePod
        // 拉起云端容器——gate 必须挡在 ensurePod 之前。
        if (
          data.type === AgentComponentTypeEnum.Event &&
          data.subEventType === 'OPEN_DESKTOP' &&
          // 优先使用本次会话请求携带的 conversationId，避免闭包中拿到的旧会话信息
          params.conversationId &&
          conversationInfo?.agent?.hideDesktop !== HideDesktopEnum.Yes &&
          // 生效电脑判定：发送参数（live 路径页面传入的生效 id）> 会话创建时
          // 绑定的电脑 > 智能体默认电脑 > 兜底云电脑。resume 路径 params 仅含
          // conversationId，须优先由 sandboxServerId 推导拦截，
          // 避免对非云电脑会话 ensurePod 拉起云端容器
          String(
            params.sandboxId ||
              conversationInfo?.sandboxServerId ||
              conversationInfo?.agent?.sandboxId ||
              '-1',
          ) === '-1'
        ) {
          const appStage = podAppStageRef.current;
          // AppDevPro 仅开发环境响应 OPEN_DESKTOP：进页已 ensure + 保活，
          // 会话事件只需复用容器，且不得 stopKeepalive。
          // 线上环境走预览域名，不再拉桌面。
          // 其它页面未设置 appStage，保持原逻辑（打开桌面并停止旧保活）。
          if (appStage !== 'prod') {
            openDesktopView(params.conversationId, {
              stopKeepalive: !appStage,
            });
          }
        }

        // 仅编辑、写入、新增、删除文件时刷新。编辑当前预览文件只刷正文。
        const fileRefresh = classifyWorkspaceFileRefresh(data);
        if (
          fileRefresh.scope !== 'none' &&
          isFileTreeVisibleRef.current && // 是否已经打开文件预览窗口
          viewModeRef.current === 'preview' && // 文件预览
          // 使用当前会话请求的 conversationId，避免闭包中 conversationInfo 还是旧值
          params.conversationId
        ) {
          if (fileRefresh.scope === 'content') {
            refreshSelectedFileContentThrottled(
              params.conversationId,
              fileRefresh.paths,
            );
          } else {
            handleRefreshFileList(params.conversationId);
          }
        }
      }
      // MESSAGE事件
      if (eventType === ConversationEventTypeEnum.MESSAGE) {
        const { text, type, id, finished } = data;
        // 终态守卫（判定与日志收敛于 shouldDropLateMessageChunk，详见其注释）：
        // 丢弃轮终态后迟到的乱序分片。本分支位于 setMessageList updater 内，
        // 命中后必须 return list（返回未变更列表，裸 return 会摧毁 messageList）。
        if (
          shouldDropLateMessageChunk(
            currentMessage,
            currentMessageId,
            messageIdRef.current,
            { type, text },
          )
        ) {
          return list;
        }
        // 思考think
        if (type === MessageModeEnum.THINK) {
          // 思考按流式位置写入 text 内联标签（plugins/ds-markdown-think），
          // think 字段继续累积全量思考供持久化与旧消费方使用。
          const thinkBlocks = [...(currentMessage.thinkBlocks || [])];
          if (!hasOpenThinkBlock(currentMessage.text || '')) {
            thinkBlocks.push('');
          }
          thinkBlocks[thinkBlocks.length - 1] += text;
          newMessage = {
            ...currentMessage,
            text: appendThinkChunk(
              currentMessage.text || '',
              thinkBlocks[thinkBlocks.length - 1],
              finished === true,
            ),
            think: `${currentMessage.think}${text}`,
            thinkBlocks,
            // 每一轮 THINK 都独立更新状态：新分片会将上一轮的“已思考”
            // 重新切回“正在思考”，本轮 finished=true 后再显示“已思考”。
            thinkingFinished: finished === true,
            status: MessageStatusEnum.Incomplete,
          };
        }
        // 问答
        else if (type === MessageModeEnum.QUESTION) {
          newMessage = {
            ...currentMessage,
            text: `${closeOpenThinkBlock()}${text}`,
            // QUESTION/CHAT 是 THINK 阶段之后的输出边界。
            thinkingFinished: true,
            // 如果finished为true，则状态为null，此时不会显示运行状态组件，否则为Incomplete
            status: finished ? null : MessageStatusEnum.Incomplete,
          };
        } else {
          // 工作流过程输出
          if (messageIdRef.current && messageIdRef.current !== id && finished) {
            newMessage = {
              ...currentMessage,
              id,
              text: `${closeOpenThinkBlock()}${text}`, // 这里需要添加 展示MCP 或者其他工具调用
              thinkingFinished: true,
              status: null, // 隐藏运行状态
            };
            // 插入新的消息
            arraySpliceAction = 0;
          } else {
            messageIdRef.current = id;
            newMessage = {
              ...currentMessage,
              text: `${closeOpenThinkBlock()}${text}`,
              // 后端 THINK 分片始终可能为 finished=false；首个正文分片即代表本轮思考结束。
              thinkingFinished: true,
              // 如果finished为true，则状态为Complete，否则为Incomplete
              status: finished
                ? MessageStatusEnum.Complete
                : MessageStatusEnum.Incomplete,
            };
          }
        }
      }
      // FINAL_RESULT事件
      if (eventType === ConversationEventTypeEnum.FINAL_RESULT) {
        // 重置消息ID
        messageIdRef.current = '';

        // 部分后端流只在 FINAL_RESULT 文案中保留 Event 过程，未下发
        // PROCESSING/ASK_QUESTION 的表单 schema（本次 SSE 即为此形态）。
        // 表单会稍后落库到会话详情；自动补偿读取，避免用户必须手动刷新页面。
        const hasDeferredInterventionProcess =
          typeof data?.outputText === 'string' &&
          FINAL_EVENT_PROCESS_TAG_RE.test(data.outputText);
        if (params.conversationId && hasDeferredInterventionProcess) {
          void (async () => {
            for (const delay of DEFERRED_INTERVENTION_RELOAD_DELAYS) {
              await new Promise<void>((resolve) => {
                window.setTimeout(resolve, delay);
              });

              // 切换会话后不再用旧会话的补偿结果覆盖当前页面。
              if (conversationInfoRef.current?.id !== params.conversationId) {
                return;
              }

              try {
                // 补偿读取必须保持静默：runAsync 会经过会话详情的 onSuccess，整体
                // 替换 messageList，使乐观消息切换为落库消息并重挂 ChatView，造成
                // 会话结束时最后一条助手消息闪烁。这里只读取并补丁缺失的 Ask 表单。
                const result = await apiAgentConversation(
                  params.conversationId,
                );
                const hydratedMessages = hydrateMcpAskInteractionsInMessageList(
                  result?.data?.messageList || [],
                );
                const pendingAskMessage = [...hydratedMessages]
                  .reverse()
                  .find((message) =>
                    message.mcpAskInteractions?.some(
                      (interaction) => interaction.responseStatus === 'pending',
                    ),
                  );
                if (pendingAskMessage?.mcpAskInteractions?.length) {
                  setMessageList((list) => {
                    const targetIndex = list.findIndex(
                      (message) => message.id === currentMessageId,
                    );
                    if (targetIndex < 0) {
                      return list;
                    }
                    const nextList = [...list];
                    nextList[targetIndex] = {
                      ...nextList[targetIndex],
                      mcpAskInteractions: pendingAskMessage.mcpAskInteractions,
                    };
                    messageListRef.current = nextList;
                    return nextList;
                  });
                  return;
                }
              } catch (error) {
                console.warn(
                  '[conversation] Failed to reload deferred Ask interaction',
                  error,
                );
              }
            }
          })();
        }

        setTimeout(async () => {
          // 会话结束后，问答型以外的智能体刷新文件树，避免用户点击生成的文件时无法定位，因为此时文件树未更新
          const endedAgentType = conversationInfoRef.current?.agent?.type;
          if (
            params.conversationId &&
            endedAgentType &&
            endedAgentType !== AgentTypeEnum.ChatBot
          ) {
            // 刷新文件树
            await refreshFileListImmediately(params.conversationId);

            // 开启版本管理时，同步刷新 Git 源代码管理列表
            if (
              isAgentVersionControlEnabled(
                conversationInfoRef.current?.agent?.enableVersionControl,
              )
            ) {
              void refreshGitListRef.current?.();
            }

            const taskResult = extractTaskResult(data.outputText);
            let selectedFileInTaskResult = false;
            // 如果有任务结果，并且有文件，则打开预览视图
            if (taskResult.hasTaskResult && taskResult.file) {
              // 打开预览视图
              openPreviewView(params.conversationId);
              const fileId = taskResult.file
                ?.split(`${params.conversationId}/`)
                .pop();
              // 如果文件ID存在，则设置文件ID
              if (fileId) {
                setTaskAgentSelectedFileId(fileId);
                // 每次设置文件ID时更新触发标志，确保即使文件ID相同也能触发文件选择
                setTaskAgentSelectTrigger(Date.now());
                selectedFileInTaskResult = true;
              }
            }

            // 兜底：本次最终输出未携带指向当前打开文件的 <task-result><file>
            // （或 file 指向其他文件），既有“树长度变化 / task-result 命中 / 手动刷新”
            // 三条正文刷新路径均未触发，文件树刷新完成后正文仍停留在旧内容。
            // 此处发出 trigger，通知页面层在树刷新完成后重拉当前打开文件的正文。
            // 仅 FINAL_RESULT 一次性触发，不作用于流式 tool_call 的树刷新路径，
            // 避免会话输出过程中当前打开文件被高频重拉。
            if (!selectedFileInTaskResult) {
              setFileTreeRefreshTrigger(Date.now());
            }
          }
        }, 0);

        /**
         * "error":"Agent正在执行任务，请等待当前任务完成后再发送新请求"
         */
        if (
          res.error?.includes('正在执行任务') ||
          (!data?.success && data?.error?.includes('正在执行任务'))
        ) {
          modalConfirm(
            dict('PC.Models.ConversationInfo.taskConflictTitle'),
            dict('PC.Models.ConversationInfo.taskConflictContent'),
            () => {
              if (params?.conversationId) {
                void runStopConversation(
                  params.conversationId.toString(),
                ).catch((error) => {
                  console.error('[conversation] stop conflict failed', error);
                });
              }
              return new Promise((resolve) => {
                setTimeout(resolve, 2000);
              });
            },
          );
        }

        newMessage = {
          ...(reconcileFinalMessageState(currentMessage, data) || {}),
          // 终态兜底收口：流若结束于思考中，text 里的思考标签保持 finished 形态
          text: closeOpenThinkBlock(),
          thinkingFinished: true,
          status: MessageStatusEnum.Complete,
          finalResult: data,
          requestId: res.requestId,
        };

        // 调试结果
        setRequestId(res.requestId);
        setFinalResult(data as ConversationFinalResult);
        // 是否开启问题建议,可用值:Open,Close
        if (isSuggest.current) {
          runChatSuggest(params as ConversationChatSuggestParams);
        }

        // 兜底：FINAL_RESULT 是确定结束信号；success=true 时直接落 COMPLETE，
        // 不依赖 onClose 后的轮询接口，避免后端落库延迟导致 taskStatus 固化 EXECUTING。
        // success=false 只接受结构化终态字段，不根据 error/message 文案猜测。
        // 放在 isSuggest 之后：开启 suggest 时先触发建议拉取，再落终态。
        applyTerminalTaskStatus(
          setConversationInfo,
          params.conversationId,
          resolveTerminalTaskStatus(data?.success, data, res),
        );

        // 用户主动取消任务
        if (!data?.success && data?.error?.includes('用户主动取消任务')) {
          // 如果没有输出文本，删除最后一条消息，不显示流式输出内容
          if (!newMessage?.text && !data.outputText) {
            // 将 newMessage 设置为 null，并保持 arraySpliceAction 为 1
            // 这样会在后续的 splice 操作中删除当前消息而不是替换
            newMessage = null;
            // 确保删除操作生效：直接从列表中移除当前消息
            list.splice(index, 1);
            // 标记已处理，跳过后续的 splice 逻辑
            // arraySpliceAction = 0;
          }
        }
      }
      // ERROR事件
      if (eventType === ConversationEventTypeEnum.ERROR) {
        newMessage = reduceTerminalEvent(
          list,
          currentMessage?.id?.toString(),
          res,
          (message) => message,
          () => closeOpenThinkBlock(),
        ).message;
        // 会话出错即终态：立即把会话 taskStatus 落为 FAILED（等同已停止），
        // 否则本地会固化在 EXECUTING，导致停止按钮常驻、队列因 taskExecuting 永不消费。
        // 同步补偿侧栏「最近使用/会话记录」列表，清除其「执行中」标记。
        if (params.conversationId) {
          conversationErrorTerminalLogger.warn('sse-error-event apply FAILED', {
            conversationId: params.conversationId,
            messageId: currentMessage?.id ?? currentMessageId,
            prevTaskStatus: conversationInfoRef.current?.taskStatus,
          });
          applyTerminalTaskStatus(
            setConversationInfo,
            params.conversationId,
            TaskStatus.FAILED,
          );
          emitConversationListTaskStatus(
            params.conversationId,
            TaskStatus.FAILED,
          );
        }
      }

      // 会话事件兼容处理，防止消息为空时，页面渲染报length错误
      if (newMessage) {
        list.splice(index, arraySpliceAction, newMessage as MessageInfo);
      }

      const reconciledList = reconcileAcpPermissionStatusesInMessageList(list);

      messageListRef.current = reconciledList;

      return reconciledList;
    });
    syncMessageListRuntimeState();
  };

  // 会话处理
  const handleConversation = async (
    params: ConversationChatParams,
    currentMessageId: string,
    perfLifecycle: MessagePerfLifecycle,
    // 是否同步会话记录
    isSync: boolean = true,
    data: any = null,
  ) => {
    // 当前 SSE 连接是否已从 FINAL_RESULT 解析出明确终态。
    // 使用连接级闭包隔离并发/前后轮次，避免共享 ref 被新一轮发送覆盖。
    let hasResolvedTerminalStatus = false;

    // 请求即将发起：用于计算前端从发送动作到真正网络发起的耗时。
    perfLifecycle.onHttpStart();

    // 启动连接（不传 abortController，让 createSSEConnection 内部创建）
    const abortConnection = createSSEConnection({
      url: CONVERSATION_CONNECTION_URL,
      method: 'POST',
      headers: {
        Accept: 'application/json, text/plain, */* ',
      },
      body: params,
      // 不传 abortController，让函数内部创建新的
      onOpen: () => {
        perfLifecycle.onSseConnect();
      },
      onMessage: (res: ConversationChatResponse) => {
        perfLifecycle.onFirstChunk(res?.eventType, res);
        if (
          res.eventType === ConversationEventTypeEnum.FINAL_RESULT ||
          res.eventType === ConversationEventTypeEnum.ERROR
        ) {
          setIsAwaitingChatTerminal(false);
        }
        if (res.eventType === ConversationEventTypeEnum.FINAL_RESULT) {
          hasResolvedTerminalStatus = Boolean(
            resolveTerminalTaskStatus(res.data?.success, res.data, res),
          );
        }
        if (res.eventType === ConversationEventTypeEnum.ERROR) {
          hasResolvedTerminalStatus = true;
        }
        if (
          res.eventType === ConversationEventTypeEnum.MESSAGE &&
          res.data.type === MessageModeEnum.QUESTION &&
          res.data.ext?.length
        ) {
          setChatSuggestList(
            res.data.ext.map((item: MessageQuestionExtInfo) => item.content),
          );
        }
        // 第一次收到消息后更新主题（仅调用一次）
        updateTopicOnce(params, conversationInfo ?? data, isSync);

        // 现在逻辑已重构为同步，按序处理所有包，包括带有 finished: true 的结束包。
        handleChangeMessageList(params, res, currentMessageId);
        // 终态事件即清算：不依赖本连接后续的 onClose（连接静默死亡时 onClose 永不触发），
        // FINAL_RESULT/ERROR 到达即收敛 awaiting/活跃态/末条消息（含 3s 保活强制打破）。
        finalizeChatTerminalEvent(params.conversationId, res);
        // 滚动到底部：在流式输出期间，使用 'instant' 以避免抖动，且只有在允许自动滚动时才触发
        if (allowAutoScrollRef.current) {
          // 使用 raf 确保在 DOM 更新后立即执行，且不带平滑动画以防指令堆积
          requestAnimationFrame(() => {
            const element = messageViewRef?.current;
            if (element) {
              element.scrollTo({
                top: element.scrollHeight,
                behavior: 'instant',
              });
            }
          });
        }
      },
      onClose: () => {
        // 过期连接保护：本连接被新一轮发送取代（handleClearSideEffect 先 abort 再置 null，
        // 随后新一轮 handleConversation 写入新句柄）时，其 abort 触发的延迟 onClose(500ms)
        // 会在新消息已追加后回调。此时只清理【本连接自己】的消息与执行态，跳过「按列表尾
        // 标记 Stopped / 清保活 / 关活跃态 / 终态同步」等全局收尾——否则会误停新一轮消息、
        // 使 streamActive 假性回落 → 队列提前消费下一条 → 新一轮
        // /api/agent/conversation/chat 被 handleClearSideEffect 意外 abort（高频发送必现）。
        if (
          abortConnectionRef.current &&
          abortConnectionRef.current !== abortConnection
        ) {
          setMessageList((list) => {
            const updatedList = list.map((info: MessageInfo) => {
              if (info.id !== currentMessageId) {
                return info;
              }
              const processingList = Array.isArray(info.processingList)
                ? info.processingList.map((item: ProcessingInfo) =>
                    item.status === ProcessingEnum.EXECUTING
                      ? { ...item, status: ProcessingEnum.FAILED }
                      : item,
                  )
                : info.processingList;
              return {
                ...info,
                thinkingFinished: true,
                status:
                  info.status === MessageStatusEnum.Loading ||
                  info.status === MessageStatusEnum.Incomplete
                    ? MessageStatusEnum.Stopped
                    : info.status,
                processingList,
              };
            });
            messageListRef.current = updatedList;
            return updatedList;
          });
          syncMessageListRuntimeState();
          return;
        }
        // 明确的流结束信号：打破「发送后 3s 保活」，确保活跃态能落 false（停止/快速结束场景）
        lastSendAtRef.current = 0;
        // 将当前会话的loading状态的消息改为Stopped状态，并将所有正在执行的 processing 状态更新为 FAILED
        setMessageList((list) => {
          try {
            const copyList = JSON.parse(JSON.stringify(list));

            // 从后往前遍历消息列表，修复包含有工具调用的前置消息状态
            for (let i = copyList.length - 1; i >= 0; i--) {
              const currentMessage = copyList[i];

              // 1. 结束最后一条消息的思考态；加载中的消息同时强置为 Stopped
              if (i === copyList.length - 1) {
                // 流已关闭，不允许遗留“正在思考”状态。
                currentMessage.thinkingFinished = true;
                if (
                  currentMessage.status === MessageStatusEnum.Loading ||
                  currentMessage.status === MessageStatusEnum.Incomplete
                ) {
                  currentMessage.status = MessageStatusEnum.Stopped;
                }
              }

              // 2. 遍历所有消息 of processingList，强置其中残余的 EXECUTING 状态为 FAILED
              if (
                currentMessage.processingList &&
                Array.isArray(currentMessage.processingList)
              ) {
                currentMessage.processingList =
                  currentMessage.processingList.map((item: ProcessingInfo) => {
                    if (item.status === ProcessingEnum.EXECUTING) {
                      return {
                        ...item,
                        status: ProcessingEnum.FAILED,
                      };
                    }
                    return item;
                  });
              }

              // 3. 将悬挂状态的权限审批与提问弹窗关闭
              // cleanupPendingInteractions(currentMessage);
            }

            messageListRef.current = copyList;
            return copyList;
          } catch (error) {
            console.error('[onClose] ERROR:', error);
            return list;
          }
        });
        syncMessageListRuntimeState();

        conversationErrorTerminalLogger.warn('sse-on-close', {
          conversationId: params.conversationId,
          hasResolvedTerminalStatus,
          isStale:
            abortConnectionRef.current !== undefined &&
            abortConnectionRef.current !== abortConnection,
        });
        // SSE 已经关闭时先释放本地流式态，不能让后端终态查询阻塞输入框恢复。
        // 否则详情接口响应慢或挂起时，即使回复已经结束，页面仍会一直显示停止按钮。
        disabledConversationActive('sse-on-close');

        // FINAL_RESULT 已解析出明确终态时，本地状态已经完成写回，无需重复查询详情。
        // 未收到 FINAL_RESULT 或终态不明确时，异步查询后端状态作为兜底；查询失败不影响本地收尾。
        if (params.conversationId && !hasResolvedTerminalStatus) {
          void syncTerminalConversationTaskStatus(
            params.conversationId,
            setConversationInfo,
          )
            .catch((error) => {
              console.error(
                '[onClose] sync terminal taskStatus failed:',
                error,
              );
            })
            .finally(() => {
              setIsAwaitingChatTerminal(false);
            });
        } else if (!params.conversationId) {
          setIsAwaitingChatTerminal(false);
        }

        if (isSync && !isAppSidebarMode && params.conversationId) {
          eventBus.emit(EVENT_TYPE.RefreshConversationList, {
            conversationId: params.conversationId,
            reason: 'stream-closed',
          });
        }

        perfLifecycle.onStreamEnd();
        perfLifecycle.onCloseRenderComplete();
      },
      onError: () => {
        // 过期连接保护：与 onClose 一致。上一轮连接的延迟错误回调只清理自己的消息，
        // 不弹错误提示、不清保活、不关活跃态，避免污染新一轮消息状态。
        if (
          abortConnectionRef.current &&
          abortConnectionRef.current !== abortConnection
        ) {
          setMessageList((list) => {
            const updatedList = list.map((info: MessageInfo) => {
              if (info.id !== currentMessageId) {
                return info;
              }
              const processingList = Array.isArray(info.processingList)
                ? info.processingList.map((item: ProcessingInfo) =>
                    item.status === ProcessingEnum.EXECUTING
                      ? { ...item, status: ProcessingEnum.FAILED }
                      : item,
                  )
                : info.processingList;
              return {
                ...info,
                status: MessageStatusEnum.Error,
                processingList,
              };
            });
            messageListRef.current = updatedList;
            return updatedList;
          });
          syncMessageListRuntimeState();
          return;
        }
        message.error(dict('PC.Models.ConversationInfo.networkTimeoutError'));
        setIsAwaitingChatTerminal(false);
        // 将当前会话的 loading 消息改为 Error，并把其 processingList 中执行中的项更新为 FAILED，
        // 否则 isSessionStreamBusy 会因残留 EXECUTING 项持续为 true，导致活跃态/停止按钮/队列消费卡死。
        setMessageList((list) => {
          const updatedList = list.map((info: MessageInfo) => {
            if (info?.id === currentMessageId) {
              const processingList = Array.isArray(info.processingList)
                ? info.processingList.map((item: ProcessingInfo) =>
                    item.status === ProcessingEnum.EXECUTING
                      ? { ...item, status: ProcessingEnum.FAILED }
                      : item,
                  )
                : info.processingList;
              return {
                ...info,
                status: MessageStatusEnum.Error,
                processingList,
              };
            }
            return info;
          });
          messageListRef.current = updatedList;
          return updatedList;
        });
        // 网络错误即终态：把会话 taskStatus 落为 FAILED（等同已停止），并同步侧栏列表，
        // 避免本地固化 EXECUTING 造成停止按钮常驻、队列 taskExecuting 永不消费。
        if (params.conversationId) {
          conversationErrorTerminalLogger.warn('sse-on-error apply FAILED', {
            conversationId: params.conversationId,
            messageId: currentMessageId,
            prevTaskStatus: conversationInfoRef.current?.taskStatus,
          });
          applyTerminalTaskStatus(
            setConversationInfo,
            params.conversationId,
            TaskStatus.FAILED,
          );
          emitConversationListTaskStatus(
            params.conversationId,
            TaskStatus.FAILED,
          );
        }
        // 明确终止：打破「发送后 3s 保活」，确保活跃态能立即落 false
        lastSendAtRef.current = 0;
        // 连接级错误 = 本轮终止（与 FINAL_RESULT/ERROR 同权的乐观终态）：
        // ack 置位防止后续派生信号复活活跃态
        roundTerminalAckRef.current = true;
        disabledConversationActive('sse-on-error');
        syncMessageListRuntimeState();
        perfLifecycle.onStreamEnd('error');
      },
    });
    // 保存本次连接的 abort 句柄（供下一轮发送/停止时中断；onClose/onError 用它做过期连接识别）
    abortConnectionRef.current = abortConnection;
  };

  // ===== 会话流式恢复(sub)：刷新页面 / 新开标签时，订阅 EXECUTING 会话的输出流 =====
  // 逻辑收敛到共享 hook（与 conversationAgent model 复用同一份实现，避免双份维护漂移）
  // 重置会被 handleChangeMessageList 写入的流式状态：恢复流开/关时调用，避免残留 messageIdRef 误插重复行
  const resetResumeMessageState = useCallback(() => {
    messageIdRef.current = '';
  }, []);
  const { resumeConversationStream, abortResumeStream } =
    useResumeStreamHandlers({
      setMessageList,
      handleChangeMessageList,
      messageViewRef,
      allowAutoScrollRef,
      resetResumeMessageState,
      // sub 重放送达终态时统一清算（本地连接静默死亡场景的唯一终态到达路径）
      onTerminalEvent: finalizeChatTerminalEvent,
      // sub 关闭时收尾占位，活跃态回落 → 详情轮询恢复（1560798 复现的 local-stream-active 永堵）
      onStreamClosed: finalizeStreamingPlaceholder,
      // sub 网络错误按 chat onError 同款收敛（占位 Error + FAILED），统一断网时的页面表现
      onStreamError: (placeholderId) =>
        finalizeStreamingPlaceholder(placeholderId, 'error'),
    });

  // 清除副作用
  function handleClearSideEffect() {
    // 复位乐观终态 ack：新发送（新一轮开始）/ 用户停止 / 会话切换（resetInit）
    // 三类场景都经此处，清零后新一轮的派生信号恢复驱动活跃态的资格
    roundTerminalAckRef.current = false;
    // 同步打破发送保活：三个调用方语义都是「本轮结束，活跃态可自由落」——
    // 否则发送后 3s 内切换会话/点停止时 disabledConversationActive 会被保活拦截，
    // active=true 残留到新会话（onMessageSend 会在乐观置活后重设保活时间戳）
    lastSendAtRef.current = 0;
    if (messageListRuntimeSyncFrameRef.current !== null) {
      cancelAnimationFrame(messageListRuntimeSyncFrameRef.current);
      messageListRuntimeSyncFrameRef.current = null;
    }
    // 中断会话流式恢复(sub)连接（hook 内部同时重置占位记忆），避免离开页面后残留
    abortResumeStream();
    // 重置消息ID
    messageIdRef.current = '';
    // 重置问题建议列表
    setChatSuggestList([]);
    if (scrollTimeoutRef.current) {
      clearTimeout(scrollTimeoutRef.current);
      scrollTimeoutRef.current = null;
    }
    // 主动关闭连接
    if (abortConnectionRef.current) {
      // 确保 abortConnectionRef.current 是一个可调用的函数
      if (typeof abortConnectionRef.current === 'function') {
        abortConnectionRef.current();
      }
      abortConnectionRef.current = null;
    }
  }

  // 重置初始化
  const resetInit = () => {
    invalidateConversationQuery();
    handleClearSideEffect();
    setIsAwaitingChatTerminal(false);
    // 重置是否还有更多消息
    setIsMoreMessage(false);
    // 重置加载更多消息的状态
    setLoadingMore(false);
    setShowType(EditAgentShowType.Hide);
    setManualComponents([]);
    needUpdateTopicRef.current = true;
    allowAutoScrollRef.current = true;
    setShowScrollBtn(false);
    // 重置卡片列表
    setCardList([]);
    // 重置消息列表
    setMessageList([]);
    // 重置会话信息
    setConversationInfo(null);
    conversationInfoRef.current = null;
    // 重置当前会话ID
    setCurrentConversationId(null);
    // 重置问题建议
    setIsSuggest(false);
    // 重置会话活跃状态（与 conversationAgent model 对齐；防切换时残留）
    disabledConversationActive('reset-init');
    // 重置请求ID
    setRequestId('');
    // 重置调试结果
    setFinalResult(null);
    // 重置会话消息ID
    setCurrentConversationRequestId('');
    // 重置变量参数（防止切换智能体时参数框闪烁）
    setVariables([]);
    setRequiredNameList([]);
    setUserFillVariables(null);

    // 清除文件面板信息, 并关闭文件面板
    clearFilePanelInfo();
  };

  // 发送消息
  const onMessageSend = async (sendParams: SendMessageParams) => {
    if (isStopPending()) return;
    const {
      id,
      messageInfo,
      files = [],
      infos = [],
      variableParams,
      sandboxId,
      debug = false,
      isSync = true,
      data = null,
      skillIds,
      selectedDocs,
      modelId,
      agentMode = 'yolo',
    } = sendParams;
    // 清除副作用
    handleClearSideEffect();

    // 独立记录协议终态；MESSAGE finished 只能表示消息块结束，不能放行详情轮询。
    setIsAwaitingChatTerminal(true);

    // 乐观标记会话活跃：发送瞬间即置为活跃，不依赖 messageList 出现 Loading 消息的延迟，
    // 消除"发送后会话开始状态"的空窗期（保证队列入队判定及时、停止按钮立即显示）。
    setIsConversationActive(true, 'send-optimistic');
    lastSendAtRef.current = Date.now(); // 触发"发送后保活"，3s 内拒绝置 false
    if (isSync && !isAppSidebarMode && id) {
      eventBus.emit(EVENT_TYPE.UpdateConversationListTaskStatus, {
        conversationId: id,
        agentId: conversationInfoRef.current?.agentId,
        topic: conversationInfoRef.current?.topic,
        taskStatus: TaskStatus.EXECUTING,
      });
    }

    // 附件文件
    const attachments: AttachmentFile[] =
      files?.map((file) => ({
        fileKey: file.key || '',
        fileUrl: file.url || '',
        fileName: file.name || '',
        mimeType: file.type || '',
      })) || [];

    // 将文件和消息加入会话中
    const chatMessage = {
      role: AssistantRoleEnum.USER,
      type: MessageModeEnum.CHAT,
      text: messageInfo,
      time: dayjs().toString(),
      attachments,
      id: uuidv4(),
      messageType: MessageTypeEnum.USER,
    } as MessageInfo;

    const currentMessageId = uuidv4();
    const perfLifecycle = perfTracker.createLifecycle(
      Number(id),
      currentMessageId,
    );
    // 发送动作时点：从用户动作开始对齐后续网络与流式阶段耗时。
    perfLifecycle.onSendClick();

    // 当前助手信息
    const currentMessage = {
      role: AssistantRoleEnum.ASSISTANT,
      type: MessageModeEnum.CHAT,
      text: '',
      think: '',
      time: dayjs().toString(),
      id: currentMessageId,
      messageType: MessageTypeEnum.ASSISTANT,
      status: MessageStatusEnum.Loading,
    } as MessageInfo;

    setMessageList((prevList) => {
      // 使用最新 state 追加消息，避免覆盖同一事件周期内刚更新的干预响应状态。
      const newMessageList = appendOutgoingConversationMessages(
        prevList,
        chatMessage,
        currentMessage,
      );

      // 缓存消息列表
      messageListRef.current = newMessageList;
      return newMessageList;
    });
    syncMessageListRuntimeState();

    // 允许滚动
    allowAutoScrollRef.current = true;
    // 隐藏点击下滚按钮
    setShowScrollBtn(false);
    // 滚动
    handleScrollBottom();
    // 会话请求参数
    const params: ConversationChatParams = {
      conversationId: id,
      variableParams,
      message: messageInfo,
      attachments,
      debug,
      selectedComponents: infos,
      sandboxId,
      // 技能ID列表
      skillIds,
      // 选中的资料库文档（空间文档仓库页面）
      selectedDocs,
      // 模型ID
      modelId,
      agentMode,
    };

    // 处理会话
    handleConversation(params, currentMessageId, perfLifecycle, isSync, data);
  };

  const handleDebug = useCallback((info: MessageInfo) => {
    const result = info?.finalResult;
    if (result) {
      setRequestId(info.requestId as string);
      setFinalResult(result);
    }
    setShowType(EditAgentShowType.Debug_Details);
    // 关闭文件树
    setIsFileTreeVisible(false);
    // 更新 ref 值
    isFileTreeVisibleRef.current = false;
  }, []);

  const getCurrentConversationRequestId = useCallback(() => {
    return currentConversationRequestId;
  }, [currentConversationRequestId]);

  // 获取当前会话ID
  const getCurrentConversationId = useCallback(() => {
    return currentConversationId;
  }, [currentConversationId]);

  return {
    setIsSuggest,
    conversationInfo,
    manualComponents,
    messageList,
    setMessageList,
    requestId,
    finalResult,
    setFinalResult,
    chatSuggestList,
    setChatSuggestList,
    loadingConversation,
    invalidateConversationQuery,
    runQueryConversation,
    isLoadingConversation,
    setIsLoadingConversation,
    runAsync,
    loadingSuggest,
    onMessageSend,
    respondAcpPermission,
    handleDebug,
    messageViewRef,
    // 是否还有更多消息
    isMoreMessage,
    setIsMoreMessage,
    // 加载更多消息的状态
    loadingMore,
    // 加载更多消息
    handleLoadMoreMessage,
    // 滚动到消息底部
    messageViewScrollToBottom,
    allowAutoScrollRef,
    scrollTimeoutRef,
    showType,
    setShowType,
    handleClearSideEffect,
    cardList,
    showScrollBtn,
    setShowScrollBtn,
    resetInit,
    variables,
    setVariables,
    userFillVariables,
    requiredNameList,
    handleVariables,
    runStopConversation,
    loadingStopConversation,
    respondMcpAsk,
    isConversationActive,
    isAwaitingChatTerminal,
    checkConversationActive,
    disabledConversationActive,
    // 统一终态清算入口：终态确认后一次性收敛 taskStatus + awaiting + 活跃态 + 末条消息
    finalizeConversationTerminal,
    // SSE 终态事件（FINAL_RESULT/ERROR）→ 统一终态清算（sub 恢复流经 useResumeStreamHandlers 复用）
    finalizeChatTerminalEvent,
    // 会话流式恢复(sub)
    resumeConversationStream,
    abortResumeStream,
    syncConversationSnapshotMessages,
    setCurrentConversationRequestId,
    getCurrentConversationRequestId,
    getCurrentConversationId,
    timedTaskMode,
    isTimedTaskOpen,
    openTimedTask,
    closeTimedTask,
    setConversationInfo,
    runUpdateTopic,
    // 文件树显隐状态
    isFileTreeVisible,
    // 文件树是否固定（用户点击后固定）
    isFileTreePinned,
    setIsFileTreePinned,
    closePreviewView,
    clearFilePanelInfo,
    // 文件树数据
    fileTreeData,
    fileTreeDataLoading,
    setFileTreeData,
    // 页面自管文件树（#5a 懒加载收尾）：Chat 页置 true 后模型层跳过全量拉取
    fileTreeSelfManaged,
    setFileTreeSelfManaged,
    // 文件树视图模式
    viewMode,
    setViewMode,
    // 处理文件列表刷新事件（节流，供 SSE / 自动触发）
    handleRefreshFileList,
    // 流式编辑当前预览文件：只刷正文；路径不匹配时内部改刷文件树
    refreshSelectedFileContentThrottled,
    setPreviewFileId,
    previewFileContentRefreshTrigger,
    // 立即刷新文件列表（供手动点击刷新按钮）
    refreshFileListImmediately,
    /** 刷新 Git 列表回调 ref，页面侧赋值 fileView.refreshGitList */
    refreshGitListRef,
    openDesktopView,
    /** 仅 ensurePod + keepalive（不做视图切换），供 VncPreview 重连前回调 */
    ensureDesktopConnection,
    openPreviewView,
    // 重启智能体电脑
    restartVncPod,
    /**
     * 仅 AppDevPro 设置：computer/pod 老接口附带 appStage，
     * 并决定 OPEN_DESKTOP 是否打开桌面、是否停止保活。
     * 离开页面时需清空，避免污染会话智能体等页面。
     */
    setPodAppStage,
    // 重启智能体
    restartAgent,
    isRestartAgentLoading,
    // 远程桌面容器信息, 暂时未使用
    vncContainerInfo,
    // 通用型智能体会话中点击选中的文件ID
    taskAgentSelectedFileId,
    setTaskAgentSelectedFileId,
    // 通用型智能体文件选择触发标志
    taskAgentSelectTrigger,
    setTaskAgentSelectTrigger,
    // 会话结束文件树刷新后兜底重拉当前打开文件正文的触发标志
    fileTreeRefreshTrigger,
    isLoadingOtherInterface,
    setIsLoadingOtherInterface,
  };
};
