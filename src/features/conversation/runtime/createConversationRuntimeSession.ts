import { isOpenDesktopProcessingEvent } from '@/features/conversation/domain/openDesktopEvent';
import type { ConversationEventReducerAdapters } from '@/features/conversation/domain/reduceConversationEvent';
import {
  isTerminalTaskStatus,
  resolveTerminalTaskStatus,
} from '@/features/conversation/domain/taskStatus';
import { classifyWorkspaceFileRefresh } from '@/features/conversation/domain/workspaceFileChange';
import {
  AssistantRoleEnum,
  DefaultSelectedEnum,
  MessageModeEnum,
  TaskStatus,
} from '@/types/enums/agent';
import { MessageStatusEnum } from '@/types/enums/common';
import { AgentTypeEnum, OpenCloseEnum } from '@/types/enums/space';
import type {
  AttachmentFile,
  ConversationChatParams,
  ConversationChatResponse,
  ConversationInfo,
  MessageInfo,
} from '@/types/interfaces/conversationInfo';
import type { SelectedDocInfo } from '@/types/interfaces/repo';
// 直连纯函数模块：勿改回 '@/utils' 桶——桶转发组件链会在非 umi 环境（vitest/parity）
// 拉起 @umijs/bundler-utils 的 esbuild 触发 TextEncoder 不变量崩溃
import {
  emitConversationListTaskStatus,
  fetchConversationTaskStatus,
} from '@/utils/conversationTaskStatusSync';
import { extractTaskResult } from '@/utils/taskResult';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import {
  createConversationMessageStore,
  type ConversationMessageStore,
} from './conversationMessageStore';
import { openLiveConversationStream } from './conversationTransport';
import {
  createConversationRuntime,
  type ConversationRuntime,
} from './createConversationRuntime';
import type { ConversationEffectsAdapter } from './effectDispatcher';
import {
  createResumeController,
  type ResumeController,
} from './resumeController';

/** 新线发送输入（对齐旧线 SendMessageParams 的会话面） */
export interface RuntimeSessionSendInput {
  conversationId: number;
  message: string;
  files?: { key?: string; url?: string; name?: string; type?: string }[];
  variableParams?: Record<string, unknown>;
  debug?: boolean;
  isSync?: boolean;
  /** 发起时的会话信息快照（topic.update / 冲突提示等 gate 使用） */
  currentInfo?: ConversationInfo | null;
  /** 会话是否开启问题建议（FINAL 后拉取） */
  isSuggestEnabled?: boolean;
  /** isSync 语义（false = 隔离入口：不发乐观列表标记、不更新主题） */
  topicGate?: { isSync: boolean };
  /** 附加参数面（透传 chat 请求体，与旧线 SendMessageParams 对齐） */
  modelId?: number;
  agentMode?: string;
  skillIds?: number[];
  /** 选中的资料库文档（能力弹窗资料库 chip，与旧线 selectedDocs 对齐） */
  selectedDocs?: SelectedDocInfo[];
  sandboxId?: string;
  infos?: unknown[];
}

/** session 上报给 React 绑定层的非消息状态变化（R4 绑定消费） */
export interface RuntimeSessionListener {
  /** 会话级派生态变化（活跃/等终态/请求 ID） */
  onStateChanged?: () => void;
}

/** 绑定层注入的外部句柄（R3）：HTTP 与视图资源不进 session 核心，保持可测试性 */
export interface RuntimeSessionConfig {
  adapters: ConversationEventReducerAdapters;
  effectsAdapter: ConversationEffectsAdapter;
  /**
   * 干预事件必须先于通用 reducer 消费，否则 ASK/ACP 会被当作普通 PROCESSING，
   * 导致 DockPanel 丢失。具体协议解析由绑定层注入，runtime 核心不反向依赖组件层。
   */
  interventionAdapter?: {
    patchEvent: (
      event: ConversationChatResponse,
      currentMessage: MessageInfo,
      contextMessages: MessageInfo[],
    ) => MessageInfo | null;
    reconcileMessages?: (messages: MessageInfo[]) => MessageInfo[];
  };
  /** 历史详情与轮询快照进入 store 前的统一 hydrate（ASK 等历史协议重建）。 */
  hydrateHistoryMessages?: (messages: MessageInfo[]) => MessageInfo[];
  /** 后端 stop 请求句柄 */
  stopRequest?: (conversationId: string) => Promise<unknown>;
  /** 会话详情查询句柄（load 用；返回 hydrate 后的消息列表由绑定层负责） */
  loadRequest?: (
    conversationId: number,
  ) => Promise<{ data?: ConversationInfo } | undefined>;
  /**
   * 终态 taskStatus 写回通道（绑定层注入：写 conversationInfo）。
   * 仅协议终态与 onClose 查询确认的终态经此写回；传输断线不能判定任务失败。
   */
  applyTaskStatus?: (
    conversationId: number | string,
    status: TaskStatus,
  ) => void;
}

export interface ConversationRuntimeSession {
  readonly store: ConversationMessageStore;
  readonly runtime: ConversationRuntime;
  send(input: RuntimeSessionSendInput): void;
  stop(conversationId: number | string): Promise<void>;
  /** 切换会话时完整释放上一会话连接、消息与派生态。 */
  resetForConversationSwitch(): void;
  /** 对齐 legacy 的轮询/sub/live 终态统一清算。 */
  finalizeConversationTerminal(
    conversationId: number | string,
    status: TaskStatus,
  ): void;
  /** 仅清理前端活跃态，不中断连接、不发送后端 stop 请求。 */
  disableConversationActive(): void;
  /** 加载会话详情：消息整体替换（保留乐观尾）；返回会话数据供绑定层消费 */
  load(conversationId: number): Promise<ConversationInfo | undefined>;
  /** 轮询/恢复快照归并（conversationId 门禁，与旧线兼容回调同规则） */
  applySnapshot(conversationId: number | string, incoming: MessageInfo[]): void;
  /** sub 流式恢复（resumeController 编排，投影与 live 共用同一事件处理） */
  resumeConversationStream(
    conversationId: number | string,
    currentList: MessageInfo[],
    onClose?: () => void,
    debugSource?: string,
  ): void;
  abortResumeStream(): void;
  /** 绑定层注入滚动 refs（resumeController 的滚动跟随） */
  setViewRefs(
    messageViewRef: { current: HTMLDivElement | null },
    allowAutoScrollRef: { current: boolean },
  ): void;
  dispose(): void;
  getState(): {
    isStopping: boolean;
    isConversationActive: boolean;
    isAwaitingChatTerminal: boolean;
    currentRequestId: string;
    currentConversationId: number | string | null;
  };
  subscribeState(listener: RuntimeSessionListener): () => void;
}

/**
 * 新线（runtime line）的会话运行时核心（双线方案 §3.2-3，R2 片）。
 *
 * 本片覆盖：乐观发送 → live 连接（transport）→ 事件投影（runtime reducer → store）
 * → recent/taskStatus 副作用（effects）→ stop/关闭/错误收尾。
 * 编排顺序逐字对齐旧线 model（handleConversation / onMessageSend / handleChangeMessageList
 * 的消息面），差异仅：写入经 store、副作用经 effects、连接经 transport。
 * load/snapshot/干预/恢复编排在 R3 片补全。
 *
 * 活跃态复位语义：所有非活跃路径（连接关闭 onClose / 网络
 * 错误 onError / 协议终态）一律走 disableConversationActive 强制复位，
 * 不做「发送后 N 秒保活」——保活窗口会让发送后快速停止的会话永久卡在
 * 「执行中」（禅道 bug2528），用户停止仅等待后台终态，不主动复位。
 */
export function createConversationRuntimeSession(
  config: RuntimeSessionConfig,
): ConversationRuntimeSession {
  const runtime = createConversationRuntime(config.adapters, {
    effectsAdapter: config.effectsAdapter,
    effectDispatchMode: 'live',
  });
  const store = createConversationMessageStore();

  // 会话级派生态（React 绑定经 subscribeState 消费）
  let isStopping = false;
  let stopPromise: Promise<void> | null = null;
  let isConversationActive = false;
  let isAwaitingChatTerminal = false;
  let currentRequestId = '';
  let currentConversationId: number | string | null = null;
  /**
   * 当前会话的智能体快照（TaskAgent 收尾 / 版本管理判定用）：
   * load 详情与 send 快照双路写入，切会话时随 reset 清空
   *（对齐旧线 conversationInfoRef.current?.agent 的读取口径）。
   */
  let currentAgent: ConversationInfo['agent'] | undefined;
  /**
   * 本会话已确认的协议终态：终态后到达的轮询快照可能仍带滞后的 EXECUTING
   * 消息（服务端 messageList 落库晚于 taskStatus），reconcile 的稳定 ID 覆盖
   * 语义会把已收敛的 processing 盖回执行中——归并后按终态重新收敛
   *（对齐旧线 useConversationTerminalFinalizer 的 taskStatus 监听 sweep）。
   * send（新一轮）/ 切会话时清空。
   */
  let settledTerminalStatus: TaskStatus | null = null;
  // 停止接口跨异步边界：同会话新一轮或切页后，旧停止成功不得取消当前轮。
  let stopRequestGeneration = 0;
  // 切走再返回同一 ID 也属于新生命周期，旧连接及其查询不得重新获得写入权。
  let streamGeneration = 0;
  let liveAwaitingOpen = false;
  let activeStopAttempt: {
    generation: number;
    streamGeneration: number;
    conversationId: number | string;
    retryAfterOpen: boolean;
    opened: boolean;
    acknowledged: boolean;
    terminalSeen: boolean;
    retryInFlight: boolean;
    neutralMessageId?: string;
  } | null = null;
  const stateListeners = new Set<RuntimeSessionListener>();

  const notifyState = () => {
    stateListeners.forEach((listener) => {
      listener.onStateChanged?.();
    });
  };

  const disableConversationActive = () => {
    isConversationActive = false;
    notifyState();
  };

  // stop 可能先于 chat 在服务端建好任务。仅对这种启动竞态，在流建立后补发一次；
  // 轮次结束或切换后不再补发，避免迟到请求停止下一轮。
  const retryEarlyStopAfterOpen = (
    attempt: NonNullable<typeof activeStopAttempt>,
  ) => {
    if (
      activeStopAttempt !== attempt ||
      attempt.generation !== stopRequestGeneration ||
      attempt.streamGeneration !== streamGeneration ||
      !isStopping ||
      !attempt.retryAfterOpen ||
      !attempt.opened ||
      !attempt.acknowledged ||
      attempt.terminalSeen
    )
      return;
    attempt.retryAfterOpen = false;
    attempt.retryInFlight = true;
    void Promise.resolve()
      .then(() => {
        if (
          activeStopAttempt !== attempt ||
          attempt.generation !== stopRequestGeneration ||
          attempt.streamGeneration !== streamGeneration ||
          !isStopping ||
          attempt.terminalSeen
        )
          return;
        return config.stopRequest?.(String(attempt.conversationId));
      })
      .catch((error) => {
        console.error('[runtimeSession] retry early stop failed:', error);
      })
      .finally(() => {
        attempt.retryInFlight = false;
        if (
          activeStopAttempt === attempt &&
          attempt.generation === stopRequestGeneration &&
          attempt.streamGeneration === streamGeneration &&
          settledTerminalStatus !== null &&
          isStopping
        ) {
          isStopping = false;
          stopPromise = null;
          notifyState();
        }
      });
  };

  const stop = (conversationId: number | string): Promise<void> => {
    if (String(currentConversationId) !== String(conversationId))
      return Promise.resolve();
    if (isStopping) return stopPromise ?? Promise.resolve();
    const stopGeneration = ++stopRequestGeneration;
    const attempt: NonNullable<typeof activeStopAttempt> = {
      generation: stopGeneration,
      streamGeneration,
      conversationId,
      retryAfterOpen: liveAwaitingOpen,
      opened: false,
      acknowledged: false,
      terminalSeen: false,
      retryInFlight: false,
    };
    activeStopAttempt = attempt;
    isStopping = true;
    notifyState();
    // 停止请求不结束 live/sub；保留尾部输出，终态由后台事件或查询确认。
    const request = Promise.resolve().then(() =>
      config.stopRequest?.(String(conversationId)),
    );
    stopPromise = request
      .then(() => {
        if (
          activeStopAttempt !== attempt ||
          stopGeneration !== stopRequestGeneration ||
          attempt.streamGeneration !== streamGeneration
        )
          return;
        attempt.acknowledged = true;
        if (attempt.neutralMessageId) {
          store.patchMessage(attempt.neutralMessageId, {
            status: MessageStatusEnum.Stopped,
          });
        }
        retryEarlyStopAfterOpen(attempt);
      })
      .catch((error) => {
        if (stopGeneration === stopRequestGeneration) {
          isStopping = false;
          stopPromise = null;
          notifyState();
        }
        throw error;
      });
    return stopPromise;
  };

  const finalizeConversationTerminal = (
    conversationId: number | string,
    status: TaskStatus,
  ) => {
    if (
      status === TaskStatus.EXECUTING ||
      (currentConversationId !== null &&
        String(currentConversationId) !== String(conversationId))
    ) {
      return;
    }
    isConversationActive = false;
    isAwaitingChatTerminal = false;
    // 补发仍在途时保持发送锁，避免该停止请求迟到后命中新一轮。
    isStopping = Boolean(
      activeStopAttempt?.retryInFlight &&
        activeStopAttempt.streamGeneration === streamGeneration,
    );
    if (!isStopping) stopPromise = null;
    settledTerminalStatus = status;
    store.finalizeOnTerminalTaskStatus(status);
    config.applyTaskStatus?.(conversationId, status);
    notifyState();
  };

  /**
   * 流事件投影（live 与 sub 恢复共用）：reducer 归并 → store 写入 +
   * requestId 记录 + ERROR 终态的 FAILED 补丁。旧线 handleChangeMessageList 的消息面。
   */
  const applyStreamEvent = (
    res: ConversationChatResponse,
    ownerMessageId: string,
    context?: {
      isSuggestEnabled?: boolean;
    },
  ) => {
    currentRequestId = res.requestId || '';
    const snapshot = store.getSnapshot();
    const currentMessage = snapshot.find(
      (message) => message.id === ownerMessageId,
    );
    const interventionPatch = currentMessage
      ? config.interventionAdapter?.patchEvent(res, currentMessage, snapshot)
      : null;
    if (interventionPatch) {
      const patchedMessages = snapshot.map((message) =>
        message.id === ownerMessageId ? interventionPatch : message,
      );
      store.applyStreamReduction(
        config.interventionAdapter?.reconcileMessages?.(patchedMessages) ??
          patchedMessages,
      );
      return;
    }

    const reduction = runtime.reduceStreamEvent(snapshot, ownerMessageId, res);
    store.applyStreamReduction(reduction.messages);

    const data = (res.data ?? {}) as Record<string, unknown>;
    const conversationId = currentConversationId;

    if (res.eventType === 'ERROR') {
      if (conversationId !== null) {
        finalizeConversationTerminal(conversationId, TaskStatus.FAILED);
        runtime.effects.dispatch({
          type: 'recent.status.patch',
          conversationId,
          status: TaskStatus.FAILED,
        });
      }
      return;
    }

    if (res.eventType === 'PROCESSING' && conversationId !== null) {
      const processing = (reduction.processing ?? data) as Record<string, any>;
      const input = processing?.result?.input ?? {};
      // 编辑/新增等结束后才刷新；搜索和工具开始不代表树有变化。
      // 编辑当前预览文件只重拉正文，新增/删除/移动/重命名刷树。消费端保留节流。
      const fileRefresh = classifyWorkspaceFileRefresh(processing);
      if (fileRefresh.scope !== 'none') {
        runtime.effects.dispatch({
          type: 'preview.file.refresh',
          conversationId: conversationId as number,
          mode: 'throttled',
          scope: fileRefresh.scope,
          paths: fileRefresh.paths,
        });
      }
      // 页面预览 / 链接打开（对齐旧线 PROCESSING 分支）
      if (processing?.status === 'EXECUTING' && data.type === 'Page') {
        const uriType = input.uri_type ?? 'Page';
        if (!uriType || uriType === 'Page') {
          runtime.effects.dispatch({
            type: 'preview.page.open',
            preview: {
              uri: input.uri,
              params: input.arguments || {},
              executeId: processing.executeId || data.executeId || '',
              method: input.method,
              request_id: input.request_id,
              data_type: input.data_type,
            },
          });
        }
        if (uriType === 'Link') {
          const queryString = new URLSearchParams(input.arguments).toString();
          runtime.effects.dispatch({
            type: 'preview.link.open',
            url: `${input.uri}?${queryString}`,
          });
        }
      }
      // 卡片
      if (
        processing?.status === 'FINISHED' &&
        processing?.cardBindConfig &&
        processing?.cardData
      ) {
        runtime.effects.dispatch({
          type: 'card.result.apply',
          cardBindConfig: processing.cardBindConfig,
          cardData: processing.cardData,
          append: res.requestId === currentRequestId,
        });
      }
      // 打开远程桌面。各页面注入自己的 openDesktopView，条件由页面决定。
      if (isOpenDesktopProcessingEvent(processing)) {
        runtime.effects.dispatch({
          type: 'desktop.open',
          conversationId: conversationId as number,
        });
      }
      return;
    }

    if (res.eventType === 'FINAL_RESULT' && conversationId !== null) {
      // 「正在执行任务」冲突：确认后停止（对齐旧线 modalConfirm 分支，执行体经 effect）
      const errorText =
        (res.error as string | undefined) ??
        (data as { error?: string }).error ??
        '';
      if (errorText.includes('正在执行任务')) {
        runtime.effects.dispatch({
          type: 'conflict.confirmStop',
          conversationId: conversationId as number,
        });
      }
      // FINAL 明确终态写回（对齐旧线 applyTerminalTaskStatus(eventReduction.taskStatus)）
      const terminalStatus = resolveTerminalTaskStatus(
        (data as { success?: boolean }).success,
        data,
        res,
      );
      if (terminalStatus) {
        // applyStreamEvent 同时承接 live 与 sub；终态必须在这里统一清算，
        // 否则历史会话通过 sub 恢复时只会更新 taskStatus，Loading/工具态仍残留。
        finalizeConversationTerminal(conversationId, terminalStatus);
      }
      // 问答型以外的智能体收尾（对齐旧线 conversationInfo：立即刷文件树
      // → 按需刷 Git → task-result 文件选中开预览 → 未命中发兜底 trigger；
      // 执行体在消费端 taskResult.settle case，file 传含会话段的原始终路径）
      if (currentAgent?.type && currentAgent.type !== AgentTypeEnum.ChatBot) {
        const taskResult = extractTaskResult(
          (data as { outputText?: string }).outputText ?? '',
        );
        runtime.effects.dispatch({
          type: 'taskResult.settle',
          conversationId: conversationId as number,
          taskResult: {
            hasTaskResult: taskResult.hasTaskResult,
            file: taskResult.file,
          },
          enableVersionControl:
            // 与 isAgentVersionControlEnabled 同语义（枚举直比，避免引入
            // agent.constants 的 i18nRuntime/umi 重链破坏非 umi 测试环境）
            currentAgent?.enableVersionControl === DefaultSelectedEnum.Yes,
        });
      }
      // live 使用发送时的开关；sub 恢复没有发送上下文，读取已加载的智能体配置。
      const isSuggestEnabled =
        context?.isSuggestEnabled ??
        currentAgent?.openSuggest === OpenCloseEnum.Open;
      if (isSuggestEnabled) {
        runtime.effects.dispatch({
          type: 'suggest.fetch',
          params: { conversationId } as never,
        });
      }
      return;
    }
  };

  const load = async (conversationId: number) => {
    currentConversationId = conversationId;
    notifyState();
    if (!config.loadRequest) {
      return undefined;
    }
    const result = await config.loadRequest(conversationId);
    const data = result?.data;
    // 切换会话后丢弃过期返回（与旧线 reload 门禁同语义）
    if (currentConversationId !== conversationId) {
      return undefined;
    }
    currentAgent = data?.agent;
    if (data?.messageList) {
      const hydratedMessages =
        config.hydrateHistoryMessages?.(data.messageList) ?? data.messageList;
      store.replaceFromHistory(hydratedMessages);
      return { ...data, messageList: hydratedMessages };
    }
    return data;
  };

  const applySnapshot = (
    conversationId: number | string,
    incoming: MessageInfo[],
  ) => {
    // 会话不匹配时丢弃（与旧线 syncConversationSnapshotMessages 门禁一致）
    if (
      currentConversationId === null ||
      String(currentConversationId) !== String(conversationId)
    ) {
      return;
    }
    store.mergeSnapshot(config.hydrateHistoryMessages?.(incoming) ?? incoming);
    // 终态后的快照归并以终态重收敛收尾：服务端 messageList 可能滞后于
    // taskStatus（EXECUTING 残留），reconcile 覆盖语义不得复活执行中工具
    if (
      settledTerminalStatus !== null &&
      settledTerminalStatus !== TaskStatus.EXECUTING
    ) {
      store.finalizeOnTerminalTaskStatus(settledTerminalStatus);
    }
  };

  // sub 恢复编排（resumeController）：消息写入经 store.update（setState 形状兼容），
  // 事件投影与 live 共用 applyStreamEvent；滚动 refs 由绑定层经 setViewRefs 注入。
  let resumeMessageViewRef: { current: HTMLDivElement | null } = {
    current: null,
  };
  let resumeAllowAutoScrollRef: { current: boolean } = { current: true };
  const resumeController: ResumeController = createResumeController({
    runtime,
    setMessageList: (action) => {
      if (typeof action === 'function') {
        store.update(action as (prev: MessageInfo[]) => MessageInfo[]);
      }
    },
    handleChangeMessageList: (_params, res, ownerMessageId) => {
      applyStreamEvent(res, ownerMessageId);
    },
    messageViewRef: (() => ({
      get current() {
        return resumeMessageViewRef.current;
      },
      set current(value) {
        resumeMessageViewRef.current = value;
      },
    }))(),
    allowAutoScrollRef: (() => ({
      get current() {
        return resumeAllowAutoScrollRef.current;
      },
      set current(value) {
        resumeAllowAutoScrollRef.current = value;
      },
    }))(),
  });

  const send = (input: RuntimeSessionSendInput) => {
    if (isStopping) return;
    stopRequestGeneration += 1;
    activeStopAttempt = null;
    const liveGeneration = ++streamGeneration;
    liveAwaitingOpen = true;
    const { conversationId, message } = input;
    // 取代上一轮连接：中断、重置投影
    runtime.liveConnection.abortCurrent();
    resumeController.abortResumeStream();
    runtime.resetStreamProjection();
    currentConversationId = conversationId;
    // 新一轮发送：清上一轮终态记忆（终态自愈只对本轮快照生效）
    settledTerminalStatus = null;
    // send 携带快照时刷新 agent 快照（TaskAgent 收尾判定；隔离入口可缺省沿用）
    if (input.currentInfo?.agent) {
      currentAgent = input.currentInfo.agent;
    }

    isAwaitingChatTerminal = true;
    isConversationActive = true;
    notifyState();

    // 乐观「执行中」标记（经 effects；旧线 eventBus 直发等价）。
    // isSync 语义统一经 topicGate 携带（false = 隔离入口：不同步会话记录）
    if (input.topicGate?.isSync !== false) {
      runtime.effects.dispatch({
        type: 'recent.status.patch',
        conversationId,
        status: TaskStatus.EXECUTING,
        context: {
          agentId: input.currentInfo?.agentId,
          topic: input.currentInfo?.topic,
        },
      });
    }

    const attachments: AttachmentFile[] =
      input.files?.map((file) => ({
        fileKey: file.key || '',
        fileUrl: file.url || '',
        fileName: file.name || '',
        mimeType: file.type || '',
      })) || [];

    const chatMessage = {
      role: AssistantRoleEnum.USER,
      type: MessageModeEnum.CHAT,
      text: message,
      time: dayjs().toString(),
      attachments,
      id: uuidv4(),
    } as MessageInfo;

    const currentMessageId = uuidv4();
    const currentMessage = {
      role: AssistantRoleEnum.ASSISTANT,
      type: MessageModeEnum.CHAT,
      text: '',
      think: '',
      time: dayjs().toString(),
      id: currentMessageId,
      status: MessageStatusEnum.Loading,
    } as MessageInfo;

    store.applyOptimisticRound(chatMessage, currentMessage);

    const params = {
      conversationId,
      variableParams: input.variableParams,
      message,
      attachments,
      debug: input.debug,
      selectedComponents: input.infos,
      sandboxId: input.sandboxId,
      skillIds: input.skillIds,
      selectedDocs: input.selectedDocs,
      modelId: input.modelId,
      agentMode: input.agentMode,
    } as unknown as ConversationChatParams;

    // 连接级终态解析记忆（与旧线 hasResolvedTerminalStatus 一致）
    let hasResolvedTerminalStatus = false;
    // 首事件即更名（对齐旧线 updateTopicOnce 时机）：本连接首个事件（任意类型）
    // 消费一次。此前分发挂在 FINAL 分支且要求 FINAL 为首事件——正常流式回答前面
    // 必有 MESSAGE/THINK 事件，到 FINAL 时恒为 false，改名接口永不触发（禅道 bug2382）
    let topicUpdateArmed = true;
    const liveRunId = runtime.liveConnection.startRun();

    const abortConnection = openLiveConversationStream(params, {
      onOpen: () => {
        if (
          liveGeneration !== streamGeneration ||
          !runtime.liveConnection.isCurrent(liveRunId)
        )
          return;
        liveAwaitingOpen = false;
        if (activeStopAttempt?.streamGeneration === liveGeneration) {
          activeStopAttempt.opened = true;
          retryEarlyStopAfterOpen(activeStopAttempt);
        }
      },
      onMessage: (res: ConversationChatResponse) => {
        if (!runtime.liveConnection.isCurrent(liveRunId)) {
          return;
        }
        const attempt =
          activeStopAttempt?.streamGeneration === liveGeneration
            ? activeStopAttempt
            : null;
        if (
          attempt &&
          (res.eventType === 'FINAL_RESULT' || res.eventType === 'ERROR')
        ) {
          attempt.terminalSeen = true;
          if (
            res.eventType === 'FINAL_RESULT' &&
            res.data?.success === null &&
            !res.data?.error &&
            !res.error
          ) {
            attempt.neutralMessageId = currentMessageId;
          }
        }
        let terminalStatus: TaskStatus | undefined;
        if (res.eventType === 'FINAL_RESULT') {
          terminalStatus = resolveTerminalTaskStatus(
            res.data?.success,
            res.data,
            res,
          );
          hasResolvedTerminalStatus = Boolean(terminalStatus);
        } else if (res.eventType === 'ERROR') {
          terminalStatus = TaskStatus.FAILED;
          // Java ERROR 本身已给确定终态；close 不能再用旧详情 COMPLETE 覆盖失败。
          hasResolvedTerminalStatus = true;
        }

        // 首轮消息后更新会话主题（gate 与旧线同源：快照存在且【未更名过或还没有
        // 名字】、非隔离入口 isSync 语义；bug2382：/api/project/create 预建的会话
        // 预置 topicUpdated=1+空 topic，仅看标记会被堵死，无名即应尝试命名；
        // 重复防护=执行体 needUpdateTopic 锁+后端 topicUpdated）
        if (topicUpdateArmed) {
          topicUpdateArmed = false;
          if (
            input.currentInfo &&
            (input.currentInfo.topicUpdated !== 1 ||
              !input.currentInfo.topic) &&
            input.topicGate?.isSync !== false
          ) {
            runtime.effects.dispatch({
              type: 'topic.update',
              conversationId,
              firstMessage: message,
              currentInfo: input.currentInfo,
            });
          }
        }

        notifyState();
        // 消息投影 + 事件分支副作用（live 与 sub 恢复共用）
        applyStreamEvent(res, currentMessageId, {
          isSuggestEnabled: input.isSuggestEnabled,
        });
        if (
          attempt?.acknowledged &&
          attempt.neutralMessageId === currentMessageId
        ) {
          store.patchMessage(currentMessageId, {
            status: MessageStatusEnum.Stopped,
          });
        }
        if (
          !terminalStatus &&
          (res.eventType === 'FINAL_RESULT' || res.eventType === 'ERROR')
        ) {
          isAwaitingChatTerminal = false;
          notifyState();
        }
      },
      onClose: () => {
        const ownsClose = () =>
          liveGeneration === streamGeneration &&
          currentConversationId === conversationId &&
          !runtime.liveConnection.isSuperseded(liveRunId);
        // 新 live 取代旧连接才清理旧消息；sub 承接原任务时仍需保留同一份正文。
        if (!ownsClose()) {
          if (runtime.liveConnection.isSuperseded(liveRunId)) {
            store.finalizeOwnedOnStaleClose(currentMessageId);
          }
          return;
        }
        liveAwaitingOpen = false;
        if (activeStopAttempt?.streamGeneration === liveGeneration) {
          activeStopAttempt.terminalSeen = true;
        }
        // EOF、静默超时和网络错误都可能发生在任务继续执行时。
        // 保留半成品与工具状态，供状态查询和 sub 接管；只有已确认的终态才收尾。
        if (hasResolvedTerminalStatus) store.finalizeOnClose();
        isAwaitingChatTerminal = false;
        disableConversationActive();

        // FINAL 已解析出明确终态时不重复查询；否则异步兜底（与旧线一致）
        if (conversationId && !hasResolvedTerminalStatus) {
          // runtime 消费明确的状态值，不把 React setter 的函数式 updater
          // 误当对象读取（bug2528）。旧查询迟到时也不能终结新一轮或其列表状态。
          void fetchConversationTaskStatus(conversationId)
            .then((status) => {
              if (!ownsClose() || !status || !isTerminalTaskStatus(status)) {
                return;
              }
              finalizeConversationTerminal(conversationId, status);
              emitConversationListTaskStatus(conversationId, status);
            })
            .catch((error) => {
              console.error(
                '[runtimeSession] sync terminal taskStatus failed:',
                error,
              );
            })
            .finally(() => {
              if (!ownsClose()) return;
              isAwaitingChatTerminal = false;
              notifyState();
            });
        } else {
          isAwaitingChatTerminal = false;
          notifyState();
        }

        if (input.topicGate?.isSync !== false && conversationId) {
          runtime.effects.dispatch({
            type: 'recent.list.refresh',
            conversationId,
            reason: 'stream-closed',
          });
        }
      },
      onError: () => {
        if (
          liveGeneration !== streamGeneration ||
          currentConversationId !== conversationId ||
          runtime.liveConnection.isSuperseded(liveRunId)
        ) {
          return;
        }
        // 请求可能已被服务端接收，重试 POST 会重复启动任务。
        // 工具层随后必调 onClose，由查询/sub 续接原任务，失败仅认协议或查询终态。
        isAwaitingChatTerminal = false;
        disableConversationActive();
      },
    });

    runtime.liveConnection.attach(liveRunId, abortConnection);
  };

  const resetForConversationSwitch = () => {
    stopRequestGeneration += 1;
    streamGeneration += 1;
    activeStopAttempt = null;
    liveAwaitingOpen = false;
    isStopping = false;
    stopPromise = null;
    runtime.liveConnection.abortCurrent();
    resumeController.abortResumeStream();
    runtime.resetStreamProjection();
    store.reset();
    isConversationActive = false;
    isAwaitingChatTerminal = false;
    currentRequestId = '';
    currentConversationId = null;
    currentAgent = undefined;
    settledTerminalStatus = null;
    notifyState();
  };

  return {
    store,
    runtime,
    send,
    stop,
    resetForConversationSwitch,
    finalizeConversationTerminal,
    disableConversationActive,
    load,
    applySnapshot,
    resumeConversationStream: (
      conversationId,
      currentList,
      onClose,
      debugSource,
    ) => {
      // sub 接管后旧 live 的回调及查询失效；恢复仍属于原任务，不重发 chat。
      streamGeneration += 1;
      liveAwaitingOpen = false;
      runtime.liveConnection.abortCurrent();
      isConversationActive = false;
      isAwaitingChatTerminal = false;
      currentConversationId = conversationId;
      // 独立恢复入口可能只传入历史快照，尚未调用 load；先展示历史，
      // 已有正文则保留，不能用恢复查询中的短快照擦掉断流前的输出。
      if (!store.getSnapshot().length && currentList.length) {
        store.replaceFromHistory(currentList);
      }
      notifyState();
      resumeController.resumeConversationStream(
        conversationId,
        currentList,
        onClose,
        debugSource,
      );
    },
    abortResumeStream: () => {
      resumeController.abortResumeStream();
    },
    /** 绑定层注入滚动 refs（resumeController 的滚动跟随） */
    setViewRefs(
      messageViewRef: { current: HTMLDivElement | null },
      allowAutoScrollRef: { current: boolean },
    ) {
      resumeMessageViewRef = messageViewRef;
      resumeAllowAutoScrollRef = allowAutoScrollRef;
    },
    dispose() {
      resetForConversationSwitch();
    },
    getState: () => ({
      isStopping,
      isConversationActive,
      isAwaitingChatTerminal,
      currentRequestId,
      currentConversationId,
    }),
    subscribeState(listener) {
      stateListeners.add(listener);
      return () => {
        stateListeners.delete(listener);
      };
    },
  };
}
