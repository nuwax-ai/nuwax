import { UnifiedChatSession } from '@/components/business-component';
import { type AgentMode } from '@/components/business-component/AgentIntervention';
import { useComputerList } from '@/components/ChatInputHome/ComputerTypeSelector/useComputerList';
import { EVENT_TYPE } from '@/constants/event.constants';
import { GLOBAL_POLLING_INTERVAL } from '@/constants/home.constants';
import { canOpenDesktopFromEvent } from '@/features/conversation/react/openDesktopEvent';
import { useConversationRuntimeSession } from '@/features/conversation/react/useConversationRuntimeSession';
import useConversation from '@/hooks/useConversation';
import useMessageEventDelegate from '@/hooks/useMessageEventDelegate';
import useSelectedComponent from '@/hooks/useSelectedComponent';
import { useAutoPreviewFile } from '@/pages/Chat/hooks/useAutoPreviewFile';
import { apiAgentConfigInfo } from '@/services/agentConfig';
import { dict } from '@/services/i18nRuntime';
import {
  AssistantRoleEnum,
  ExpandPageAreaEnum,
  HideDesktopEnum,
  TaskStatus,
} from '@/types/enums/agent';
import { AgentTypeEnum, EditAgentShowType } from '@/types/enums/space';
import { AgentConfigInfo } from '@/types/interfaces/agent';
import type { PreviewAndDebugHeaderProps } from '@/types/interfaces/agentConfig';
import type { UploadFileInfo } from '@/types/interfaces/common';
import {
  MessageInfo,
  RoleInfo,
  SendMessageParams,
} from '@/types/interfaces/conversationInfo';
import { arraysContainSameItems } from '@/utils/common';
import {
  isRealAgentSandboxBinding,
  normalizeSandboxIdValue,
} from '@/utils/effectiveSandbox';
import eventBus from '@/utils/eventBus';
import { Form, message } from 'antd';
import classNames from 'classnames';
import cloneDeep from 'lodash/cloneDeep';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useModel, useRequest } from 'umi';
import styles from './index.less';
import PreviewAndDebugHeader from './PreviewAndDebugHeader';
import {
  isCloudNotConfiguredError,
  lastPreviewMessageHasCloudFailure,
  resolvePreviewCloudRecovery,
  resolvePreviewSandbox,
} from './resolvePreviewSandbox';

const cx = classNames.bind(styles);

/**
 * PreviewAndDebug 组件的 Props 接口
 */
interface PreviewAndDebugProps extends PreviewAndDebugHeaderProps {
  /** 设置智能体配置信息的方法 */
  onAgentConfigInfo: (info: AgentConfigInfo) => void;
  onOpenPreview?: () => void;
  onOpenTerminalPanel?: () => void;
  /** 关闭底部终端面板 */
  onCloseTerminalPanel?: () => void;
  /** 折叠底部终端面板（保留头部） */
  onCollapseTerminalPanel?: () => void;
  /** 底部终端是否处于展开选中态 */
  isTerminalActive?: boolean;
  onChangeSelectedComputerId?: (id: string) => void;
  /** 读取右侧文件树面板当前选中的文件 ID（用于打开预览时判断是否展开文件树） */
  getSelectedPreviewFileId?: () => string;
}

/**
 * 预览与调试组件
 */
const PreviewAndDebug: React.FC<PreviewAndDebugProps> = ({
  agentId,
  agentConfigInfo,
  onAgentConfigInfo,
  onPressDebug,
  onOpenPreview,
  onChangeSelectedComputerId,
  onOpenTerminalPanel,
  onCloseTerminalPanel,
  onCollapseTerminalPanel,
  isTerminalActive,
  getSelectedPreviewFileId,
}) => {
  const [form] = Form.useForm();
  // 会话ID
  const devConversationIdRef = useRef<number>(0);
  /**
   * 会话内容是否正处于初始化、创建或切换阶段。
   *
   * 不直接依赖 ahooks 的 loading：会话详情请求配置了 debounce/loadingDelay，
   * 在该时间窗口内会短暂渲染上一个会话的开场信息，造成明显闪烁。
   */
  const [isConversationTransitioning, setIsConversationTransitioning] =
    useState(true);
  const loadingConversationIdRef = useRef<number | null>(null);
  const loadedConversationIdRef = useRef<number | null>(null);
  const conversationLoadVersionRef = useRef(0);
  // 变量参数
  const [variableParams, setVariableParams] = useState<Record<
    string,
    string | number
  > | null>(null);
  // 选中的电脑ID（用于通用型智能体模式）
  const [selectedComputerId, setSelectedComputerId] = useState<string>('');
  // 记录用户是否已发送消息（用于锁定电脑选择）
  const [hasUserSentMessage, setHasUserSentMessage] = useState<boolean>(false);

  const location = useLocation();
  const queryFileParam = useMemo(() => {
    return new URLSearchParams(location.search).get('file');
  }, [location.search]);

  const { handleAutoPreviewLastFile } = useAutoPreviewFile();
  const hasAutoPreviewedRef = useRef(false);

  const {
    setCardList,
    handleRefreshFileList,
    refreshSelectedFileContentThrottled,
    refreshFileListImmediately,
    refreshGitListRef,
    setFileTreeRefreshTrigger,

    conversationInfo,
    messageList,
    setMessageList,
    chatSuggestList,
    loadingConversation,
    setIsLoadingConversation,
    loadingSuggest,
    onMessageSend,
    messageViewRef,
    messageViewScrollToBottom,
    allowAutoScrollRef,
    scrollTimeoutRef,
    handleClearSideEffect,
    showScrollBtn,
    setShowScrollBtn,
    manualComponents,
    variables,
    userFillVariables,
    requiredNameList,
    showType,
    setShowType,
    resetInit,
    setFinalResult,
    setIsLoadingOtherInterface,
    clearFilePanelInfo,
    viewMode,
    openPreviewView,
    openDesktopView,
    closePreviewView,
    isFileTreeVisible,
    setIsFileTreePinned,
    taskAgentSelectedFileId,
    setTaskAgentSelectedFileId,
    setTaskAgentSelectTrigger,
    // 加载更多消息相关
    isMoreMessage,
    setIsMoreMessage,
    loadingMore,
    handleLoadMoreMessage,
    // 停止会话相关
    runStopConversation,
    loadingStopConversation,
    getCurrentConversationId,
    getCurrentConversationRequestId,
    disabledConversationActive,
    // 其它接口加载状态
    isLoadingOtherInterface,
    isConversationActive,
    isAwaitingChatTerminal,
    // 会话流式恢复(sub)
    resumeConversationStream,
    abortResumeStream,
    runAsync,
  } = useModel('conversationInfo');

  // 获取 chat model 中的页面预览状态
  const { pagePreviewData, hidePagePreview, showPagePreview } =
    useModel('chat');

  // 创建智能体会话
  const { runAsyncConversationCreate } = useConversation();
  // 会话输入框已选择组件
  const {
    selectedComponentList,
    handleSelectComponent,
    initSelectedComponentList,
  } = useSelectedComponent();

  const values = Form.useWatch([], { form, preserve: true });

  useEffect(() => {
    // 监听form表单值变化
    // 当表单值为空对象且有必填参数时，应该设置 variableParams 为 null
    if (
      values &&
      Object.keys(values).length === 0 &&
      requiredNameList?.length > 0
    ) {
      setVariableParams(null);
      return;
    }
    // 如果没有必填参数，空对象也是有效的
    if (values && Object.keys(values).length === 0) {
      return;
    }
    form
      .validateFields({ validateOnly: true })
      .then(() => setVariableParams(values))
      .catch(() => setVariableParams(null));
  }, [form, values, requiredNameList]);

  useEffect(() => {
    if (!!userFillVariables) {
      setVariableParams(userFillVariables);
    }
  }, [userFillVariables]);

  // 聊天会话框是否禁用，不能发送消息
  const wholeDisabled = useMemo(() => {
    // 变量参数为空，不发送消息
    if (requiredNameList?.length > 0) {
      // 未填写必填参数，禁用发送按钮
      if (!variableParams) {
        return true;
      }
      const isSameName = arraysContainSameItems(
        requiredNameList,
        Object.keys(variableParams),
      );
      return !isSameName;
    }
    return false;
  }, [requiredNameList, variableParams]);

  // 角色信息（名称、头像）
  const roleInfo: RoleInfo = useMemo(() => {
    return {
      assistant: {
        name: agentConfigInfo?.name as string,
        avatar: agentConfigInfo?.icon as string,
      },
      system: {
        name: agentConfigInfo?.name as string,
        avatar: agentConfigInfo?.icon as string,
      },
    };
  }, [agentConfigInfo]);

  useEffect(() => {
    // 初始化选中的组件列表
    initSelectedComponentList(manualComponents);
  }, [manualComponents]);

  useEffect(() => {
    const devConversationId = agentConfigInfo?.devConversationId;
    if (!devConversationId) {
      return;
    }

    devConversationIdRef.current = devConversationId;

    // 同一个会话已完成加载或正在加载时不重复请求。轮询、刷子创建成功和
    // 初始进入页面都会经过这里，因此需要在入口统一去重。
    if (loadedConversationIdRef.current === devConversationId) {
      setIsConversationTransitioning(false);
      setIsLoadingOtherInterface(false);
      return;
    }
    if (loadingConversationIdRef.current === devConversationId) {
      return;
    }

    const loadVersion = ++conversationLoadVersionRef.current;
    loadingConversationIdRef.current = devConversationId;
    setIsConversationTransitioning(true);
    setIsLoadingOtherInterface(true);

    // runAsync 与 model 内的 onSuccess 共用同一条数据回填链路；在此等待它结束，
    // 仅由本 effect 作为详情加载入口，避免刷子创建后的重复加载。
    runAsync(devConversationId)
      .then(() => {
        if (conversationLoadVersionRef.current === loadVersion) {
          loadedConversationIdRef.current = devConversationId;
        }
      })
      .catch((error: any) => {
        console.error('[PreviewAndDebug] load conversation failed', error);
      })
      .finally(() => {
        if (loadingConversationIdRef.current === devConversationId) {
          loadingConversationIdRef.current = null;
        }
        if (conversationLoadVersionRef.current === loadVersion) {
          setIsConversationTransitioning(false);
          setIsLoadingOtherInterface(false);
        }
      });
  }, [
    agentConfigInfo?.devConversationId,
    runAsync,
    setIsLoadingOtherInterface,
  ]);

  // 轮询 agent 配置，感知后端 devConversationId 变化（flow-debugger `session.sh new` 代建新会话后回写）。
  // 仅合并 devConversationId 单字段 + 变化守卫，绝不整体覆盖 agentConfigInfo（以免冲掉未保存的编排/模型/提示词编辑）。
  // 值变化即触发上面的 useEffect 加载新会话；组件卸载（hideChatArea）自动停止轮询。
  useRequest(() => apiAgentConfigInfo(agentId), {
    ready: !!agentId,
    pollingInterval: GLOBAL_POLLING_INTERVAL,
    pollingWhenHidden: false,
    pollingErrorRetryCount: -1,
    onSuccess: (result: Awaited<ReturnType<typeof apiAgentConfigInfo>>) => {
      const next = result?.data?.devConversationId;
      if (
        next !== null &&
        next !== undefined &&
        agentConfigInfo &&
        next !== agentConfigInfo.devConversationId
      ) {
        const merged = cloneDeep(agentConfigInfo) as AgentConfigInfo;
        merged.devConversationId = next;
        onAgentConfigInfo(merged);
      }
    },
  });

  // 监听会话加载成功，根据参数或 task-result 自动打开文件
  useEffect(() => {
    const convId = devConversationIdRef.current;
    if (convId && messageList?.length > 0 && !hasAutoPreviewedRef.current) {
      hasAutoPreviewedRef.current = true;

      // 如果 URL 带了 file 参数，直接打开对应文件
      if (queryFileParam) {
        openPreviewView(convId);
        setTaskAgentSelectedFileId(queryFileParam);
        setTaskAgentSelectTrigger(Date.now());
      } else {
        // 否则保持原来逻辑：如果最后一条消息存在 task-result 自动打开
        handleAutoPreviewLastFile(messageList, convId);
      }
    }
  }, [messageList, queryFileParam]);

  // 切换会话时，重置自动预览的限制状态
  useEffect(() => {
    hasAutoPreviewedRef.current = false;
  }, [agentConfigInfo?.devConversationId]);

  // 监听会话更新事件，更新会话记录
  const handleConversationUpdate = (data: {
    conversationId: string;
    message: MessageInfo;
  }) => {
    const { conversationId, message } = data;
    if (devConversationIdRef.current === Number(conversationId)) {
      setMessageList((list: MessageInfo[]) => [...list, message]);
      // 当用户手动滚动时，暂停自动滚动
      if (allowAutoScrollRef.current) {
        // 滚动到底部
        messageViewScrollToBottom();
      }
    }
  };

  useEffect(() => {
    // 监听新消息事件
    eventBus.on(EVENT_TYPE.RefreshChatMessage, handleConversationUpdate);

    return () => {
      eventBus.off(EVENT_TYPE.RefreshChatMessage, handleConversationUpdate);
      // 组件卸载时重置全局会话状态，防止污染其他页面（如临时会话页面）
      resetInit();
    };
  }, []);

  const {
    rawComputerList,
    agentSelectedMap,
    initialized: computersInitialized,
    refresh: refreshComputers,
  } = useComputerList(
    true,
    true,
    agentConfigInfo?.type === AgentTypeEnum.TaskAgent,
  );
  const previewSandbox = resolvePreviewSandbox({
    selectedComputerId,
    agentSandboxId: conversationInfo?.agent?.sandboxId,
    sessionSandboxId: conversationInfo?.sandboxServerId,
    hasUserMessage:
      hasUserSentMessage ||
      !!messageList?.some(
        (item: MessageInfo) => item.role === AssistantRoleEnum.USER,
      ),
    initialized: computersInitialized,
    computers: rawComputerList,
    agentId,
    agentSelectedMap,
  });
  const effectiveSandboxId = previewSandbox.active;
  useEffect(() => {
    if (
      isConversationTransitioning ||
      !computersInitialized ||
      selectedComputerId ||
      hasUserSentMessage ||
      messageList?.some(
        (item: MessageInfo) => item.role === AssistantRoleEnum.USER,
      ) ||
      !conversationInfo?.id ||
      conversationInfo.id !== agentConfigInfo?.devConversationId ||
      isRealAgentSandboxBinding(conversationInfo?.agent?.sandboxId) ||
      isRealAgentSandboxBinding(conversationInfo?.sandboxServerId) ||
      effectiveSandboxId === '-1'
    )
      return;
    setSelectedComputerId(effectiveSandboxId);
    onChangeSelectedComputerId?.(effectiveSandboxId);
  }, [
    isConversationTransitioning,
    computersInitialized,
    selectedComputerId,
    hasUserSentMessage,
    messageList,
    conversationInfo?.id,
    conversationInfo?.agent?.sandboxId,
    conversationInfo?.sandboxServerId,
    agentConfigInfo?.devConversationId,
    effectiveSandboxId,
    onChangeSelectedComputerId,
  ]);
  const waitingForComputer =
    agentConfigInfo?.type === AgentTypeEnum.TaskAgent &&
    !computersInitialized &&
    !selectedComputerId &&
    !isRealAgentSandboxBinding(conversationInfo?.agent?.sandboxId) &&
    !isRealAgentSandboxBinding(conversationInfo?.sandboxServerId);

  const ensureComputerReady = useCallback(() => {
    if (!waitingForComputer) return true;
    refreshComputers();
    message.warning(dict('PC.Components.ComputerTypeSelector.selectComputer'));
    return false;
  }, [refreshComputers, waitingForComputer]);

  /**
   * 会话共享电脑不参与锁选（bug 2490 收尾，2026-09-23 走查实证）：空会话
   * （无消息）可能延续创建时的共享沙箱绑定（sandboxServerId=真实 id），
   * 若当绑定锁 fixedSelection，菜单点击全被吞——即「空会话选不了电脑」。
   * 与 Chat 页同口径：共享绑定仅经 effectiveSandboxId 四级链第 4 级做展示
   * （云哨兵 -1 与未绑定同义）；锁选只留智能体真实绑定（UnifiedChatSession
   * isAgentSandboxBound）与会话进度锁（hasUserSentMessage / messageList）。
   */

  /**
   * 切到非云端电脑时，若停留在智能体电脑视图则关闭，
   * 避免入口隐藏后残留桌面预览（与 Chat 页兜底同口径，见 3f8a2426a）。
   */
  useEffect(() => {
    if (effectiveSandboxId !== '-1' && viewMode === 'desktop') {
      closePreviewView();
    }
  }, [effectiveSandboxId, viewMode, closePreviewView]);

  // 消息发送
  const handleMessageSend = (
    messageInfo: string,
    files?: UploadFileInfo[],
    skillIds?: number[],
    modelId?: number,
    selectedAgentMode?: AgentMode,
  ) => {
    const id = devConversationIdRef.current;
    if (!id) {
      return;
    }

    // 变量参数为空，不发送消息
    if (wholeDisabled) {
      form.validateFields(); // 触发表单验证以显示error
      message.warning(dict('PC.Pages.PreviewAndDebug.fillRequiredParams'));
      return;
    }
    // 标记用户已发送消息
    setHasUserSentMessage(true);

    // 发送消息参数
    const sendParams: SendMessageParams = {
      id,
      messageInfo,
      files,
      infos: selectedComponentList,
      variableParams: variableParams || undefined,
      sandboxId: effectiveSandboxId,
      debug: true,
      // 是否同步会话记录
      isSync: false,
      // 技能ID列表
      skillIds,
      modelId,
      agentMode: selectedAgentMode || 'yolo',
    };
    onMessageSend(sendParams);
  };

  /**
   * 打开 / 切换 文件预览面板
   * 行为与聊天页面保持一致：
   * - 文件树未打开：打开预览视图
   * - 文件树已打开且当前为 preview：再次点击关闭
   * - 文件树已打开且当前为 desktop：切换为 preview
   * - 打开预览且无已选中文件时，默认展开左侧文件树
   */
  const handleOpenPreviewPanel = () => {
    const convId = devConversationIdRef.current;
    if (!convId) {
      message.warning(
        dict('PC.Pages.PreviewAndDebug.convIdNotFoundFilePreview'),
      );
      return;
    }

    const openingFileTree = !isFileTreeVisible;
    const switchingToPreview = isFileTreeVisible && viewMode !== 'preview';
    const hasSelectedPreviewFile = Boolean(
      getSelectedPreviewFileId?.() || taskAgentSelectedFileId,
    );

    // 关闭页面预览
    showPagePreview(null);

    // 终端展开中：切换到文件预览，折叠终端但保持文件树
    if (isFileTreeVisible && viewMode === 'preview' && isTerminalActive) {
      onCollapseTerminalPanel?.();
      return;
    }

    if (isFileTreeVisible && viewMode !== 'preview') {
      onCloseTerminalPanel?.();
    }

    if (!isFileTreeVisible) {
      openPreviewView(convId);
    } else if (viewMode === 'preview') {
      closePreviewView();
      onCloseTerminalPanel?.();
    } else {
      openPreviewView(convId);
    }

    if (openingFileTree || switchingToPreview) {
      if (!hasSelectedPreviewFile) {
        setIsFileTreePinned(true);
      }
    }
  };

  /**
   * 打开 / 切换 智能体电脑面板
   * 行为与聊天页面保持一致：
   * - 文件树未打开：打开智能体电脑视图
   * - 文件树已打开且当前为 desktop：再次点击关闭
   * - 文件树已打开且当前为 preview：切换为 desktop
   */
  const handleOpenDesktopPanel = () => {
    const convId = devConversationIdRef.current;
    if (!convId) {
      message.warning(dict('PC.Pages.PreviewAndDebug.convIdNotFoundDesktop'));
      return;
    }

    onCloseTerminalPanel?.();

    if (!isFileTreeVisible) {
      openDesktopView(convId);
      return;
    }

    if (viewMode === 'desktop') {
      closePreviewView();
    } else {
      openDesktopView(convId);
    }
  };

  // 消息事件代理（处理会话输出中的点击事件）
  useMessageEventDelegate({
    containerRef: messageViewRef,
    eventBindConfig: conversationInfo?.agent?.eventBindConfig,
  });

  // 互斥面板逻辑：管理 PagePreview 和 DebugDetails 的互斥展示
  useEffect(() => {
    // 当页面预览打开时，关闭调试面板
    if (pagePreviewData && showType === EditAgentShowType.Debug_Details) {
      setShowType(EditAgentShowType.Hide);
    }
  }, [pagePreviewData, showType, setShowType]);

  /**
   * 会话事件打开远程桌面。条件与 Chat 页共用：未隐藏桌面，且生效电脑是云电脑。
   */
  const openDesktopViewFromEvent = useCallback(
    (conversationId: number) => {
      const pageConversationId =
        devConversationIdRef.current || conversationInfo?.id;
      if (
        !canOpenDesktopFromEvent({
          conversationId,
          pageConversationId,
          hideDesktop:
            conversationInfo?.agent?.hideDesktop ??
            agentConfigInfo?.hideDesktop,
          sandboxId: effectiveSandboxId,
        })
      ) {
        return;
      }
      void openDesktopView(conversationId);
    },
    [
      agentConfigInfo?.hideDesktop,
      conversationInfo?.agent?.hideDesktop,
      conversationInfo?.id,
      effectiveSandboxId,
      openDesktopView,
    ],
  );

  const runtimeLine = useConversationRuntimeSession({
    conversationId: devConversationIdRef.current || undefined,
    // 隔离入口与旧线（onMessageSend isSync:false）一致：不同步会话记录
    //（不发乐观列表标记、不更新主题）
    isSync: false,
    // chat 请求携带当前生效电脑的 sandboxId（effectiveSandboxId 链尾已兜底云电脑 -1）
    getSandboxId: () => effectiveSandboxId,
    effectsResources: {
      showPagePreview,
      openDesktopView: openDesktopViewFromEvent,
      setCardList,
      setShowType,
      refreshFileListThrottled: handleRefreshFileList,
      refreshSelectedFileContentThrottled,
      refreshFileListImmediately,
      refreshGitListRef,
      openPreviewView,
      setTaskAgentSelectedFileId,
      setTaskAgentSelectTrigger,
      setFileTreeRefreshTrigger,
    },
  });

  /**
   * 当前生效的消息列表（bug 2490）：V2 新线消息只写 runtime store，不回写
   * conversationInfo model（RefreshChatMessage 事件已无生产者），旧线才写
   * model 的 messageList。头部工具图标（文件系统/终端/远程电脑）的显隐判定
   * 必须取「实际渲染的那份列表」——新线启用取 runtime 投影，关闭回落旧 model。
   */
  const effectiveMessageList = runtimeLine?.messageList ?? messageList;

  // 清空会话记录，实际上是创建新的会话
  const handleClear = useCallback(async () => {
    if (!ensureComputerReady()) return;
    // 在创建请求发出前立刻遮罩会话区域，避免旧会话的开场信息重新渲染。
    // 破坏性清理延后至创建成功，失败时仍可恢复原会话内容。
    setIsConversationTransitioning(true);
    setIsLoadingOtherInterface(true);

    try {
      // 列表可能仍宣称云端可选，但本轮终态已确认云服务未配置。
      // 有在线个人电脑时直接创建到该电脑；其余错误和真实智能体绑定维持原选择。
      const recoveryId = resolvePreviewCloudRecovery({
        targetSandboxId: previewSandbox.next,
        agentSandboxId: conversationInfo?.agent?.sandboxId,
        initialized: computersInitialized,
        computers: rawComputerList,
        agentId,
        agentSelectedMap,
      });
      let targetId =
        recoveryId &&
        lastPreviewMessageHasCloudFailure(effectiveMessageList || [])
          ? recoveryId
          : previewSandbox.next;
      const create = (sandboxId: string) =>
        runAsyncConversationCreate({
          agentId,
          devMode: true,
          sandboxId: normalizeSandboxIdValue(sandboxId),
        });
      let result;
      try {
        result = await create(targetId);
      } catch (error) {
        if (
          !recoveryId ||
          targetId !== '-1' ||
          !isCloudNotConfiguredError(error)
        ) {
          throw error;
        }
        targetId = recoveryId;
        result = await create(targetId);
      }
      // 请求层被调用方配置为返回业务失败时也支持同一恢复路径。
      if (
        !result.success &&
        targetId === '-1' &&
        recoveryId &&
        isCloudNotConfiguredError(result.message)
      ) {
        targetId = recoveryId;
        result = await create(targetId);
      }
      const { success, data } = result;

      if (success) {
        // 点击刷子时,智能体要"重置",默认有打开页面就返回到默认首页,默认没有打开页面,则把页面收起来
        const agent = data?.agent || {};
        const expandPageArea = agent.expandPageArea; // 0: 收起, 1: 展开
        const pageHomeIndex = agent.pageHomeIndex;
        if (expandPageArea === ExpandPageAreaEnum.No) {
          hidePagePreview();
        } else {
          showPagePreview({
            uri: pageHomeIndex,
            params: {},
          });
        }

        const id = data?.id;
        setSelectedComputerId(targetId);
        onChangeSelectedComputerId?.(targetId);
        // 重置对话设置和旧会话数据；此时新会话尚在 Loading，不会出现空态闪烁。
        form.resetFields();
        setFinalResult(null);
        handleClearSideEffect();
        setIsMoreMessage(false);
        clearFilePanelInfo();
        setMessageList([]);
        setIsLoadingConversation(false);
        setHasUserSentMessage(false);
        devConversationIdRef.current = id;
        if (agentConfigInfo) {
          // 更新智能体配置信息
          const _agentConfigInfo = cloneDeep(
            agentConfigInfo,
          ) as AgentConfigInfo;
          _agentConfigInfo.devConversationId = id;
          onAgentConfigInfo(_agentConfigInfo);
        }
        // 更新 devConversationId 后由上方 effect 统一加载详情，轮询发现新会话时也复用该入口。
      } else {
        setIsConversationTransitioning(false);
        setIsLoadingOtherInterface(false);
      }
    } catch (error) {
      console.error('[PreviewAndDebug] create conversation failed', error);
      setIsConversationTransitioning(false);
      setIsLoadingOtherInterface(false);
    }
  }, [
    agentId,
    agentConfigInfo,
    clearFilePanelInfo,
    computersInitialized,
    conversationInfo?.agent?.sandboxId,
    effectiveMessageList,
    ensureComputerReady,
    form,
    handleClearSideEffect,
    hidePagePreview,
    onAgentConfigInfo,
    onChangeSelectedComputerId,
    rawComputerList,
    agentSelectedMap,
    previewSandbox.next,
    runAsyncConversationCreate,
    setFinalResult,
    setIsLoadingConversation,
    setIsLoadingOtherInterface,
    setIsMoreMessage,
    setMessageList,
    showPagePreview,
  ]);

  /**
   * 是否显示文件面板：
   * 1. 仅通用型智能体 (TaskAgent) 才显示
   * 2. 必须存在消息
   * 3. 如果只有一条消息，则该消息的 id 不能为空（id 为空视为无效消息）
   */
  const isShowFilePanel = useMemo(() => {
    if (agentConfigInfo?.type !== AgentTypeEnum.TaskAgent) {
      return false;
    }

    if (!effectiveMessageList || effectiveMessageList.length === 0) {
      return false;
    }

    if (effectiveMessageList.length === 1) {
      const first = effectiveMessageList[0];
      return !!first?.id;
    }

    return true;
  }, [agentConfigInfo?.type, effectiveMessageList]);

  return (
    <div className={cx(styles.container, 'flex', 'h-full')}>
      {/* 主内容区域 */}
      {agentConfigInfo?.hideChatArea ? null : (
        <div
          className={cx('flex', 'flex-col', 'flex-1')}
          style={{ minWidth: 340 }}
        >
          <PreviewAndDebugHeader
            onPressDebug={onPressDebug}
            // 是否显示预览页面图标
            isShowPreview={
              agentConfigInfo?.expandPageArea !== ExpandPageAreaEnum.No
            }
            isPreviewPageActive={!!pagePreviewData && !isFileTreeVisible}
            // 打开预览页面回调方法
            onShowPreview={onOpenPreview}
            // 是否显示智能体电脑
            isShowDesktop={
              agentConfigInfo?.hideDesktop === HideDesktopEnum.No &&
              effectiveSandboxId === '-1'
            }
            // 是否显示文件面板: 通用型智能体 + 文件树未打开
            showFilePanel={isShowFilePanel}
            // 文件预览 / 智能体电脑切换
            isFileTreeVisible={isFileTreeVisible}
            viewMode={viewMode}
            onOpenPreviewPanel={handleOpenPreviewPanel}
            onOpenTerminalPanel={onOpenTerminalPanel}
            isTerminalActive={isTerminalActive}
            onOpenDesktopPanel={handleOpenDesktopPanel}
          />
          <div
            className={cx(
              styles['main-content'],
              'flex-1',
              'flex',
              'flex-col',
              'overflow-hide',
            )}
          >
            <UnifiedChatSession
              showDebug
              conversationId={devConversationIdRef.current}
              messageList={messageList}
              roleInfo={roleInfo}
              isLoading={isConversationTransitioning}
              loadingMore={loadingMore}
              isMoreMessage={isMoreMessage}
              isConversationActive={
                isConversationActive ||
                conversationInfo?.taskStatus === TaskStatus.EXECUTING
              }
              isLocallyStreaming={isConversationActive}
              isAwaitingChatTerminal={isAwaitingChatTerminal}
              messageBottomMode="chat"
              loadingSuggest={loadingSuggest}
              chatSuggestList={chatSuggestList}
              agentInfo={{
                id: agentId,
                name: agentConfigInfo?.name,
                icon: agentConfigInfo?.icon,
                type: agentConfigInfo?.type,
                openingChatMsg: agentConfigInfo?.openingChatMsg,
                guidQuestionDtos: agentConfigInfo?.guidQuestionDtos,
                eventBindConfig: agentConfigInfo?.eventBindConfig,
                hasPermission: conversationInfo?.agent?.hasPermission,
                sandboxId:
                  // 与 Chat 页同语义（bug 2451/2490）：只传智能体自身绑定，
                  // 会话共享电脑不进此位（共享绑定经 selectedComputerId=
                  // effectiveSandboxId 四级链第 4 级仅做展示，勿锁选——空会话
                  // 延续创建绑定时会锁死选择器）；云端哨兵 -1 由
                  // UnifiedChatSession isRealAgentSandboxBinding 排除
                  conversationInfo?.agent?.sandboxId || undefined,
                allowChooseMode: agentConfigInfo?.allowChooseMode,
              }}
              onSendMessage={handleMessageSend}
              beforeSend={
                agentConfigInfo?.type === AgentTypeEnum.TaskAgent
                  ? async () => {
                      if (wholeDisabled) {
                        void form.validateFields().catch(() => {});
                        message.warning(
                          dict('PC.Pages.PreviewAndDebug.fillRequiredParams'),
                        );
                        return false;
                      }
                      if (!ensureComputerReady()) return false;
                      // V2 直接调用 runtime 的发送函数，不经过 handleMessageSend。
                      // 在发送前固定当前电脑，防止列表刷新把运行中的会话切走。
                      if (!selectedComputerId) {
                        setSelectedComputerId(effectiveSandboxId);
                        onChangeSelectedComputerId?.(effectiveSandboxId);
                      }
                      setHasUserSentMessage(true);
                      return true;
                    }
                  : undefined
              }
              onClear={handleClear}
              onLoadMoreMessage={handleLoadMoreMessage}
              selectedModelId={undefined}
              manualComponents={manualComponents}
              selectedComponentList={selectedComponentList}
              onSelectComponent={handleSelectComponent}
              requiredNameList={requiredNameList}
              variableParams={variableParams}
              form={form}
              variables={variables}
              userFillVariables={userFillVariables}
              isVariablesFilled={true}
              clearLoading={isConversationTransitioning}
              chatInputDisabled={isConversationTransitioning || wholeDisabled}
              // 共享绑定不锁选（见上方口径注释）：空会话必须可改选电脑，
              // 有消息后由 UnifiedChatSession 进度锁（messageList/hasUserSentMessage）接管
              isSelectionLocked={false}
              hasUserSentMessage={hasUserSentMessage}
              // 与 Chat 页 finalSelectedId 同模式：传四级链解析值而非原始手动
              // 选择，空会话（未手选）也正确显示云端勾选（agent 云端记忆 -1 不
              // 再经 agentSandboxId 压值，见 UnifiedChatSession isAgentSandboxBound）
              selectedComputerId={effectiveSandboxId}
              onComputerSelect={(id) => {
                setSelectedComputerId(id);
                onChangeSelectedComputerId?.(id);
              }}
              showScrollBtn={showScrollBtn}
              allowAutoScrollRef={allowAutoScrollRef}
              scrollTimeoutRef={scrollTimeoutRef}
              setShowScrollBtn={setShowScrollBtn}
              readonly={false}
              enableMention={false}
              placeholder={dict(
                'PC.Components.ChatInputHomeMentionEditor.placeholderWithoutMention',
              )}
              messageViewRef={messageViewRef}
              // 原 conversationInfo model 数据，传给独立版输入组件
              runStopConversation={runStopConversation}
              loadingStopConversation={loadingStopConversation}
              getCurrentConversationId={getCurrentConversationId}
              getCurrentConversationRequestId={getCurrentConversationRequestId}
              disabledConversationActive={disabledConversationActive}
              loadingConversation={loadingConversation}
              isLoadingOtherInterface={isLoadingOtherInterface}
              conversationInfo={conversationInfo}
              // 会话流式恢复(sub)：刷新页面/新开标签时重建 EXECUTING 会话的流式输出
              onResumeConversationStream={resumeConversationStream}
              onAbortResumeStream={abortResumeStream}
              onReloadConversationHistoryAsync={async (id) =>
                (await runAsync(Number(id)))?.data?.messageList
              }
              resumeDebugSource="edit-agent:preview-and-debug"
              {...(runtimeLine?.conversationProps ?? {})}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default PreviewAndDebug;
