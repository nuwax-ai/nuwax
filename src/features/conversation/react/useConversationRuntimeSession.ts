import type { AgentMode } from '@/components/business-component/AgentIntervention';
import {
  hydrateMcpAskInteractionsInMessageList,
  prependAndHydrateMcpAskMessageList,
  processInterventionSsePatch,
  useAgentInterventionHandlers,
} from '@/components/business-component/AgentIntervention';
import { reconcileAcpPermissionStatusesInMessageList } from '@/components/business-component/AgentIntervention/utils/reconcileAcpPermissionStatus';
import { reconcileFinalMessageState } from '@/components/business-component/AgentIntervention/utils/reconcileFinalMessageState';
import { MESSAGE_PAGE_SIZE } from '@/constants/common.constants';
import { canOpenDesktopFromEvent } from '@/features/conversation/domain/openDesktopEvent';
import { normalizeInterleavedProcessBlocks } from '@/features/conversation/domain/streamingMessageText';
import { mergeConversationInfoTaskStatus } from '@/features/conversation/domain/taskStatus';
import {
  applyTerminalTaskStatus,
  createRuntimeLineEffectsAdapter,
  runtimeLineHttp,
  type RuntimeLineEffectsResources,
} from '@/features/conversation/react/runtimeLineHttp';
import {
  createConversationMessageStore,
  type ConversationMessageStore,
} from '@/features/conversation/runtime/conversationMessageStore';
import {
  createConversationRuntimeSession,
  type ConversationRuntimeSession,
} from '@/features/conversation/runtime/createConversationRuntimeSession';
import { useConversationChanged } from '@/hooks/useDirectorySync';
import { usePageModel } from '@/modelScopes/usePageModel';
import { getCustomBlock } from '@/plugins/ds-markdown-process';
import {
  appendThinkChunk,
  finalizeThinkBlock,
  hasOpenThinkBlock,
} from '@/plugins/ds-markdown-think';
import { dict } from '@/services/i18nRuntime';
import {
  AssistantRoleEnum,
  MessageModeEnum,
  TaskStatus,
} from '@/types/enums/agent';
import { OpenCloseEnum } from '@/types/enums/space';
import type { UploadFileInfo } from '@/types/interfaces/common';
import type {
  ConversationInfo,
  MessageInfo,
} from '@/types/interfaces/conversationInfo';
import type { SelectedDocInfo } from '@/types/interfaces/repo';
import { modalConfirm } from '@/utils/ant-custom';
import { isConversationRuntimeEnabled } from '@/utils/conversationRuntimeFlag';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

/** store → React Dispatch 形状适配（AgentIntervention 件以 setMessageList 为 deps） */
const storeAsDispatch = (
  store: ConversationMessageStore,
): React.Dispatch<React.SetStateAction<MessageInfo[]>> =>
  ((action: React.SetStateAction<MessageInfo[]>) => {
    if (typeof action === 'function') {
      store.update(action as (prev: MessageInfo[]) => MessageInfo[]);
    } else {
      store.applyStreamReduction(action);
    }
  }) as never;

/**
 * runtime session 的 React 绑定。
 *
 * 默认开启 runtime；显式关闭 flag 时不创建 session、返回 null，入口回落旧线。
 * flag 开启时创建 session 并产出「与旧线 chatSessionProps 会话面同形状」的 props：
 * 入口以对象展开覆盖旧线字段（flag off 时无覆盖，原路径原值）。
 *
 * 页面资源（卡片/桌面/文件树等 state 与函数）按「单份共享」决策仍归页面/旧 model，
 * 经 effectsResources 注入新线 effects adapter；未注入的 effect 类型静默忽略。
 */
export interface RuntimeSessionLineOptions {
  conversationId?: number;
  /** 页面资源注入（effect 执行体所需；形态见 runtimeLineHttp 的 RuntimeLineEffectsResources） */
  effectsResources?: Record<string, unknown>;
  /** 滚动 refs（resumeController 滚动跟随） */
  messageViewRef?: { current: HTMLDivElement | null };
  allowAutoScrollRef?: { current: boolean };
  /** 是否同步会话记录（隔离入口传 false：不发乐观列表标记、不更新主题） */
  isSync?: boolean;
  /**
   * chat 请求 sandboxId 取值器（入口当前生效的电脑）：发送时求值，
   * 未提供或返回空时请求体不带该字段（兜底口径由入口决定，本 hook 不越权补值）。
   */
  getSandboxId?: () => string | undefined;
  /** 发送时读取入口当前有效的对话变量。 */
  getVariableParams?: () => Record<string, unknown> | undefined;
}

export interface UseConversationRuntimeSessionResult {
  session: ConversationRuntimeSession;
  messageList: MessageInfo[];
  state: ReturnType<ConversationRuntimeSession['getState']>;
  /** 会话面 props：与旧线 chatSessionProps 对应字段同形状，入口展开覆盖 */
  conversationProps: Record<string, unknown>;
  /**
   * 完整活跃（本地流式 || 后台执行中）：conversationProps.isConversationActive
   * 的同源类型化出口——入口结束沿等场景无须从 conversationProps 强转挖值。
   */
  effectiveIsActive: boolean;
  /** 显式重置并重装当前会话（同会话 id 重放用；语义同会话切换 effect） */
  resetAndReloadConversation: () => Promise<void>;
}

/**
 * 服务端历史/轮询快照会把一轮正文压成一条 MessageInfo，过程块可能仍在
 * 正文中间。加载时把同一消息内的正文收拢到过程块之前；实时流式仍走
 * 按 output id 精确重排的 reducer，两边最终顺序一致。
 */
function hydrateConversationHistoryMessages(
  messages: MessageInfo[],
): MessageInfo[] {
  const hydrated = hydrateMcpAskInteractionsInMessageList(messages);
  let changed = false;
  const ordered = hydrated.map((message) => {
    if (
      typeof message.text !== 'string' ||
      !message.text.includes('<markdown-custom-process')
    ) {
      return message;
    }
    const text = normalizeInterleavedProcessBlocks(message.text);
    if (text === message.text) return message;
    changed = true;
    return { ...message, text };
  });
  return changed ? ordered : hydrated;
}

export function useConversationRuntimeSession(
  options: RuntimeSessionLineOptions = {},
): UseConversationRuntimeSessionResult | null {
  // flag 在 hook 初始化时读取一次：切换即组件树重建（双线方案 §6 风险控制）
  const [enabled] = useState(() => isConversationRuntimeEnabled());
  const {
    conversationId,
    effectsResources,
    messageViewRef,
    allowAutoScrollRef,
    getSandboxId,
  } = options;

  // ---- 绑定层本地会话状态（新线不写旧 model） ----
  const [conversationInfo, setConversationInfo] = useState<
    ConversationInfo | null | undefined
  >(null);
  const [chatSuggestList, setChatSuggestList] = useState<string[]>([]);
  const [loadingSuggest, setLoadingSuggest] = useState(false);
  const [isMoreMessage, setIsMoreMessage] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const conversationInfoRef = useRef<ConversationInfo | null | undefined>(null);
  conversationInfoRef.current = conversationInfo;
  useConversationChanged((event) => {
    if (
      event.operation !== 'updated' ||
      String(conversationId) !== event.conversationId ||
      !event.patch
    ) {
      return;
    }
    setConversationInfo((previous) => {
      if (!previous || String(previous.id) !== event.conversationId) {
        return previous;
      }
      const next = {
        ...previous,
        ...(event.patch?.topic !== undefined
          ? { topic: event.patch.topic }
          : {}),
        ...(event.patch?.icon !== undefined ? { icon: event.patch.icon } : {}),
        ...(event.patch?.taskStatus !== undefined
          ? { taskStatus: event.patch.taskStatus }
          : {}),
      };
      return next.topic === previous.topic &&
        next.icon === previous.icon &&
        next.taskStatus === previous.taskStatus
        ? previous
        : next;
    });
  });
  /** 会话是否开启建议（对齐旧线 isSuggest：agent.openSuggest === Open） */
  const isSuggestEnabledRef = useRef(false);
  isSuggestEnabledRef.current =
    conversationInfo?.agent?.openSuggest === OpenCloseEnum.Open;

  /** 入口当前生效的电脑 sandboxId 取值器（render 期同步最新闭包，发送时求值） */
  const getSandboxIdRef = useRef(options.getSandboxId);
  getSandboxIdRef.current = options.getSandboxId;
  const getVariableParamsRef = useRef(options.getVariableParams);
  getVariableParamsRef.current = options.getVariableParams;

  const sessionRef = useRef<ConversationRuntimeSession | null>(null);

  const pageResources = (effectsResources as RuntimeLineEffectsResources) || {};
  const rawOpenDesktopView = pageResources.openDesktopView;
  /**
   * 页面回调每次渲染写入。会话实例只创建一次，执行副作用时读这里的最新函数。
   */
  const effectsResourcesRef = useRef<RuntimeLineEffectsResources>({});
  effectsResourcesRef.current = {
    ...pageResources,
    openDesktopView: rawOpenDesktopView
      ? (eventConversationId: number) => {
          if (
            !canOpenDesktopFromEvent({
              conversationId: eventConversationId,
              pageConversationId: conversationId,
              hideDesktop: pageResources.hideDesktop,
              sandboxId:
                pageResources.getOpenDesktopSandboxId?.() ?? getSandboxId?.(),
            })
          ) {
            return;
          }
          rawOpenDesktopView(eventConversationId);
        }
      : undefined,
    onSuggestLoadingChange: (loading, targetConversationId) => {
      if (
        sessionRef.current?.getState().currentConversationId ===
        targetConversationId
      ) {
        setLoadingSuggest(loading);
      }
    },
    onSuggestLoaded: (list, targetConversationId) => {
      if (
        sessionRef.current?.getState().currentConversationId ===
        targetConversationId
      ) {
        setChatSuggestList(list);
      }
    },
    confirmStop: (targetConversationId) => {
      // 对齐旧线「正在执行任务」冲突确认：确认后停止本会话
      modalConfirm(
        dict('PC.Models.ConversationInfo.taskConflictTitle'),
        dict('PC.Models.ConversationInfo.taskConflictContent'),
        () => {
          void sessionRef.current
            ?.stop(targetConversationId)
            .catch((error) =>
              console.error('[runtimeSession] stop request failed', error),
            );
          return new Promise((resolve) => {
            setTimeout(resolve, 2000);
          });
        },
      );
    },
  };

  if (enabled && !sessionRef.current) {
    sessionRef.current = createConversationRuntimeSession({
      adapters: {
        renderProcessingBlock: getCustomBlock,
        reconcileFinalMessage: reconcileFinalMessageState,
        thinkBlock: {
          hasOpenThinkBlock,
          appendThinkChunk,
          finalizeThinkBlock,
        },
      },
      interventionAdapter: {
        patchEvent: processInterventionSsePatch,
        reconcileMessages: reconcileAcpPermissionStatusesInMessageList,
      },
      hydrateHistoryMessages: hydrateConversationHistoryMessages,
      effectsAdapter: createRuntimeLineEffectsAdapter({
        setConversationInfo,
        getResources: () => effectsResourcesRef.current,
      }),
      stopRequest: (id) => runtimeLineHttp.stopConversation(String(id)),
      loadRequest: (id) => runtimeLineHttp.loadConversation(id),
      applyTaskStatus: (conversationId, status) => {
        applyTerminalTaskStatus(setConversationInfo, conversationId, status);
      },
    });
  }
  const session = sessionRef.current;

  /**
   * 「清本地状态 → 重置 session → 装载会话 → 回填」共享核心：会话切换
   * effect 与显式重置重装（同会话 id 重放）共用同一序列，可重置状态
   * 清单只有这一处维护点。
   */
  const resetLocalAndLoadConversation = useCallback(async () => {
    if (!session || conversationId === undefined) {
      return;
    }
    setConversationInfo(null);
    setChatSuggestList([]);
    setLoadingSuggest(false);
    session.resetForConversationSwitch();
    const data = await session.load(conversationId);
    if (data) {
      setConversationInfo((prev) =>
        mergeConversationInfoTaskStatus(prev, data),
      );
      const messages = data.messageList ?? [];
      const lastMessage = messages[messages.length - 1];
      if (
        lastMessage?.type === MessageModeEnum.QUESTION &&
        lastMessage.ext?.length
      ) {
        setChatSuggestList(lastMessage.ext.map((item) => item.content));
      } else if (
        data.agent?.openSuggest === OpenCloseEnum.Open &&
        data.taskStatus === TaskStatus.COMPLETE &&
        lastMessage?.role === AssistantRoleEnum.ASSISTANT &&
        lastMessage.type === MessageModeEnum.CHAT &&
        messages.some((message) => message.role === AssistantRoleEnum.USER)
      ) {
        // 详情未保存建议时，重新进入已完成的会话需补拉一次。
        // 仅在显式装载时恢复，后台历史刷新不重复生成。
        session.runtime.effects.dispatch({
          type: 'suggest.fetch',
          params: { conversationId } as never,
        });
      }
    }
    // 有历史则允许首次上滑确认（对齐旧线：len > 0 → isMoreMessage = true）
    setIsMoreMessage((data?.messageList?.length ?? 0) > 0);
  }, [session, conversationId]);

  // 会话切换：重置绑定层本地会话状态
  useEffect(() => {
    if (!session || conversationId === undefined) {
      return;
    }
    void resetLocalAndLoadConversation()
      .then(() => {
        // 会话加载后置底（对齐旧线 load 后强制置底；rAF 连续 800ms）
        const startTime = Date.now();
        const forceScrollToBottom = () => {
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
      })
      // URL id 外提后（bug 2477）无效会话也会发起 load，防 unhandled rejection
      .catch((error) =>
        console.error(
          '[useConversationRuntimeSession] load conversation failed:',
          error,
        ),
      );
  }, [session, conversationId, messageViewRef, resetLocalAndLoadConversation]);

  /**
   * 显式「重置并重装」（同会话 id 重放用，mock 调试页 prepareScenario）：
   * 终态残留的 conversationInfo 必须先清——否则
   * mergeConversationInfoTaskStatus 的「终态不被 EXECUTING 盖回」守卫
   * 会吞掉新场景的 EXECUTING，活跃信号（taskStatus）永不恢复。
   */
  const resetAndReloadConversation = useCallback(
    () => resetLocalAndLoadConversation(),
    [resetLocalAndLoadConversation],
  );

  // 滚动 refs 注入
  useEffect(() => {
    if (session && messageViewRef && allowAutoScrollRef) {
      session.setViewRefs(messageViewRef, allowAutoScrollRef);
    }
  }, [session, messageViewRef, allowAutoScrollRef]);

  // session 派生状态订阅
  const [, bumpVersion] = useState(0);
  useEffect(() => {
    if (!session) {
      return;
    }
    return session.subscribeState({
      onStateChanged: () => {
        bumpVersion((version) => version + 1);
      },
    });
  }, [session]);

  // 干预回执（Ask/ACP）：写入走新线 store（flag off 时落到空 store，无副作用）
  const fallbackStoreRef = useRef<ConversationMessageStore | null>(null);
  if (!fallbackStoreRef.current) {
    fallbackStoreRef.current = createConversationMessageStore();
  }
  const interventionStore = session?.store ?? fallbackStoreRef.current;
  const interventionSetMessageList = useMemo(
    () => storeAsDispatch(interventionStore),
    [interventionStore],
  );
  const { respondAcpPermission, respondMcpAsk } = useAgentInterventionHandlers({
    setMessageList: interventionSetMessageList,
    conversationId,
  });

  const emptyList = useRef<MessageInfo[]>([]);
  const messageList = useSyncExternalStore(
    (listener) => (session ? session.store.subscribe(listener) : () => {}),
    () => (session ? session.store.getSnapshot() : emptyList.current),
  );

  // 桥接渲染数据源：MarkdownCustomProcess（Plan 步骤/diff 内容/详情弹窗）经
  // chat model 的 getProcessingById 读实时数据；旧线由 useConversationActiveState
  // 的 rAF 派生同步，runtime 轨在此对齐。session 为空（flag 关闭）时不同步，
  // 避免清掉旧线写入的数据。
  const { handleChatProcessingList } = usePageModel('chat');
  /** 处理明细签名不变时不再写入 chat model，避免 messageList 换引用后 effect 自激 */
  const processingSignatureRef = useRef('');
  useEffect(() => {
    if (!session) return;
    const list = messageList.flatMap((message) =>
      Array.isArray(message.processingList) ? message.processingList : [],
    );
    const signature = list
      .map(
        (item) =>
          `${item.executeId ?? ''}:${item.type ?? ''}:${item.status ?? ''}`,
      )
      .join('|');
    if (signature === processingSignatureRef.current) {
      return;
    }
    processingSignatureRef.current = signature;
    handleChatProcessingList?.(list);
  }, [session, messageList, handleChatProcessingList]);

  const onSendMessage = useCallback(
    (
      messageInfo: string,
      files?: UploadFileInfo[],
      skillIds?: number[],
      modelId?: number,
      agentMode?: AgentMode,
      selectedDocs?: SelectedDocInfo[],
    ) => {
      if (!session || conversationId === undefined) {
        return;
      }
      const isSync = options.isSync !== false;
      session.send({
        conversationId,
        message: messageInfo,
        files: files as never,
        variableParams: getVariableParamsRef.current?.(),
        currentInfo: conversationInfoRef.current,
        debug: false,
        isSuggestEnabled: isSuggestEnabledRef.current,
        topicGate: { isSync },
        skillIds,
        selectedDocs,
        modelId,
        agentMode,
        sandboxId: getSandboxIdRef.current?.(),
      });
    },
    [session, conversationId, options.isSync],
  );

  const onLoadMoreMessage = useCallback(
    async (targetConversationId: number) => {
      if (!session || loadingMore || !isMoreMessage) {
        return;
      }
      const list = session.store.getSnapshot();
      if (!list.length) {
        return;
      }
      const currentIndex = (list[0] as { index?: number }).index || 0;
      setLoadingMore(true);
      try {
        const result = await runtimeLineHttp.fetchMessagePage(
          targetConversationId,
          currentIndex,
          MESSAGE_PAGE_SIZE,
        );
        const page = (result?.data ?? []) as MessageInfo[];
        if (page.length) {
          session.store.prependFromHistory(
            prependAndHydrateMcpAskMessageList(page, []),
          );
          setIsMoreMessage(page.length >= MESSAGE_PAGE_SIZE);
        } else {
          setIsMoreMessage(false);
        }
      } catch (error) {
        console.error('[runtimeLine] load more failed:', error);
      } finally {
        setLoadingMore(false);
      }
    },
    [session, loadingMore, isMoreMessage],
  );

  const runStopConversation = useCallback(
    async (id: string) => {
      await session?.stop(id);
    },
    [session],
  );

  const onReloadConversationHistoryAsync = useCallback(
    async (reloadId: number) => {
      if (!session) {
        return undefined;
      }
      const data = await session.load(reloadId);
      if (data) {
        setConversationInfo((prev) =>
          mergeConversationInfoTaskStatus(prev, data),
        );
      }
      return data?.messageList;
    },
    [session],
  );

  const onConversationSnapshot = useCallback(
    (snapshot: ConversationInfo) => {
      if (!session || !snapshot) {
        return;
      }
      session.applySnapshot(snapshot.id, snapshot.messageList || []);
    },
    [session],
  );

  const onTerminalTaskStatus = useCallback(
    (status: never) => {
      if (!session) {
        return;
      }
      const current = session.getState().currentConversationId;
      if (current === null) {
        return;
      }
      session.finalizeConversationTerminal(current, status);
    },
    [session],
  );

  // UnifiedChatSession 的轮询 Hook 会把 resume/abort 句柄放入 refreshDeps。
  // 不能在 conversationProps 中直接 bind，否则每次快照写回 render 都会生成新引用，
  // 使 useRequest 立即重启并形成「详情请求 -> render -> 再请求」循环。
  const onResumeConversationStream = useCallback(
    (
      ...args: Parameters<
        ConversationRuntimeSession['resumeConversationStream']
      >
    ) => session?.resumeConversationStream(...args),
    [session],
  );
  const onAbortResumeStream = useCallback(
    () => session?.abortResumeStream(),
    [session],
  );

  if (!session) {
    return null;
  }

  const state = session.getState();
  const taskExecuting = conversationInfo?.taskStatus === 'EXECUTING';
  // 完整活跃（本地流式 || 后台执行中）：与旧线入口合成规则一致
  const effectiveIsActive =
    state.isConversationActive || state.isStopping || taskExecuting;

  const conversationProps: Record<string, unknown> = {
    messageList,
    isConversationActive: effectiveIsActive,
    isLocallyStreaming: state.isConversationActive,
    isAwaitingChatTerminal: state.isAwaitingChatTerminal,
    onSendMessage,
    runStopConversation,
    loadingStopConversation: state.isStopping,
    onResumeConversationStream,
    onAbortResumeStream,
    onReloadConversationHistoryAsync,
    onConversationSnapshot,
    onTerminalTaskStatus,
    conversationInfo,
    chatSuggestList,
    loadingSuggest,
    isMoreMessage,
    loadingMore,
    onLoadMoreMessage,
    interventionHandlers: { respondAcpPermission, respondMcpAsk },
    isLoadingOtherInterface: false,
    getCurrentConversationId: () =>
      session.getState().currentConversationId as number | null,
    getCurrentConversationRequestId: () => session.getState().currentRequestId,
    disabledConversationActive: session.disableConversationActive,
    setMessageList: storeAsDispatch(session.store),
  };

  return {
    session,
    messageList,
    state,
    conversationProps,
    effectiveIsActive,
    resetAndReloadConversation,
  };
}
