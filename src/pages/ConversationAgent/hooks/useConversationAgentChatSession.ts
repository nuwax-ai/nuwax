import type {
  AgentInterventionHandlersOverride,
  AgentMode,
} from '@/components/business-component/AgentIntervention';
import { CLOUD_SANDBOX_ID } from '@/constants/workspaceDirPolicy.constants';
import { useLocalFilesContext } from '@/features/client-shell/localFileService';
import { useConversationRuntimeSession } from '@/features/conversation/react/useConversationRuntimeSession';
import useConversation from '@/hooks/useConversation';
import {
  areMessageListsEquivalent,
  needsTerminalHistoryReload,
  reconcileConversationSnapshotMessages,
} from '@/models/conversationInfoMessageList';
import { usePageModel } from '@/modelScopes/usePageModel';
import { dict } from '@/services/i18nRuntime';
import { ExpandPageAreaEnum, TaskStatus } from '@/types/enums/agent';
import { AgentTypeEnum } from '@/types/enums/space';
import type {
  AgentConfigInfo,
  AgentSelectedComponentInfo,
} from '@/types/interfaces/agent';
import type { UploadFileInfo } from '@/types/interfaces/common';
import type {
  MessageInfo,
  RoleInfo,
} from '@/types/interfaces/conversationInfo';
import { resolveEffectiveSandboxId } from '@/utils/effectiveSandbox';
import cloneDeep from 'lodash/cloneDeep';
import { useCallback, useMemo } from 'react';

export interface UseConversationAgentChatSessionOptions {
  /** 当前智能体 ID */
  agentId: number;
  /** 智能体配置（开场白、模型权限等） */
  agentConfigInfo?: AgentConfigInfo;
  /** 更新智能体配置（清空会话后同步 devConversationId） */
  onAgentConfigInfo?: (info: AgentConfigInfo) => void;
  /** 当前选中的沙箱电脑 ID */
  selectedComputerId?: string;
  /** 沙箱选择变更回调 */
  onChangeSelectedComputerId?: (id: string) => void;
  /** 当前选中的模型 ID */
  selectedModelId?: number;
  /** 模型选择变更回调 */
  onModelSelect?: (modelId: number) => void;
  /** 已选工具/组件列表（发送消息时附带） */
  selectedComponentList?: AgentSelectedComponentInfo[];
  /** 选择/取消选择组件 */
  onSelectComponent?: (comp: AgentSelectedComponentInfo) => void;
  /** 是否锁定沙箱选择 */
  isSelectionLocked?: boolean;
  /** 是否额外禁用输入框（如主会话执行时禁用预览会话输入） */
  chatInputDisabled?: boolean;
}

/**
 * ConversationAgent 页面聊天会话 Hook
 * 所有会话数据与方法均来自 conversationAgent model，与 conversationInfo 完全隔离
 */
export function useConversationAgentChatSession(
  options: UseConversationAgentChatSessionOptions,
) {
  const {
    agentId,
    agentConfigInfo,
    onAgentConfigInfo,
    selectedComputerId = '',
    onChangeSelectedComputerId,
    selectedModelId,
    onModelSelect,
    selectedComponentList,
    onSelectComponent,
    isSelectionLocked = false,
    chatInputDisabled = false,
  } = options;

  const {
    conversationInfo,
    messageList,
    setMessageList,
    chatSuggestList,
    loadingConversation,
    loadingMore,
    isMoreMessage,
    loadingSuggest,
    onMessageSend,
    manualComponents,
    handleLoadMoreMessage,
    showScrollBtn,
    setIsMoreMessage,
    setIsLoadingConversation,
    setIsLoadingOtherInterface,
    isLoadingOtherInterface,
    handleClearSideEffect,
    invalidateConversationQuery,
    runQueryConversation,
    runAsync,
    clearFilePanelInfo,
    isConversationActive: agentStreamActive,
    isAwaitingChatTerminal,
    // 统一终态清算入口（终态确认后一次性收敛 taskStatus + awaiting + 活跃态 + 末条消息）
    finalizeConversationTerminal,
    // 停止会话相关
    runStopConversation,
    loadingStopConversation,
    disabledConversationActive,
    // 当前会话 ID 与请求 ID
    getCurrentConversationId,
    getCurrentConversationRequestId,
    resumeConversationStream,
    abortResumeStream,
    respondAcpPermission,
    respondMcpAsk,
  } = usePageModel('conversationAgent');

  const { hidePagePreview, showPagePreview } = usePageModel('chat');
  const { runAsyncConversationCreate } = useConversation();

  const roleInfo: RoleInfo = useMemo(
    () => ({
      assistant: {
        name: agentConfigInfo?.name as string,
        avatar: agentConfigInfo?.icon as string,
      },
      system: {
        name: agentConfigInfo?.name as string,
        avatar: agentConfigInfo?.icon as string,
      },
    }),
    [agentConfigInfo?.name, agentConfigInfo?.icon],
  );

  const devConversationId = agentConfigInfo?.devConversationId;
  useLocalFilesContext(
    devConversationId && conversationInfo?.id === devConversationId
      ? {
          cId: devConversationId,
          sandboxId: resolveEffectiveSandboxId({
            selectedComputerId,
            agentSandboxId: conversationInfo.agent?.sandboxId,
            sandboxServerId: conversationInfo.sandboxServerId,
          }),
          workspacePath: conversationInfo.fileWorkspacePath || undefined,
          projectId: conversationInfo.devTargetId,
          serviceType: conversationInfo.devTargetType,
          userId: conversationInfo.userId,
        }
      : null,
  );

  const handleSendMessage = useCallback(
    (
      messageInfo: string,
      files?: UploadFileInfo[],
      skillIds?: number[],
      modelId?: number,
      selectedAgentMode?: AgentMode,
    ) => {
      if (!devConversationId) {
        return;
      }

      onMessageSend({
        id: devConversationId,
        messageInfo,
        files,
        infos: selectedComponentList ?? manualComponents,
        sandboxId: selectedComputerId,
        debug: true,
        isSync: false,
        skillIds,
        modelId: modelId || selectedModelId,
        // 与 EditAgent 预览一致：未选中时兜底 yolo
        agentMode: selectedAgentMode || 'yolo',
      });
    },
    [
      devConversationId,
      selectedComputerId,
      selectedComponentList,
      manualComponents,
      onMessageSend,
      selectedModelId,
    ],
  );

  /**
   * 清空会话记录并创建新的开发会话
   */
  const handleClear = useCallback(async () => {
    invalidateConversationQuery();
    handleClearSideEffect();
    // 重置是否还有更多消息
    setIsMoreMessage(false);
    // 清除文件面板信息, 并关闭文件面板
    clearFilePanelInfo();
    // 清空消息列表
    setMessageList([]);
    // 重置加载状态
    setIsLoadingConversation(false);

    try {
      setIsLoadingOtherInterface(true);
      // 创建智能体会话(智能体编排页面devMode为true)；执行按创建时绑定的沙箱
      // 路由（bug 2451 口径），创建即带当前生效选择（手动 > 旧会话智能体快照
      // 绑定 > 云电脑哨兵）
      const { success, data } = await runAsyncConversationCreate({
        agentId,
        devMode: true,
        sandboxId: Number(
          resolveEffectiveSandboxId({
            selectedComputerId,
            agentSandboxId: conversationInfo?.agent?.sandboxId,
          }) || CLOUD_SANDBOX_ID,
        ),
      });

      if (success) {
        // 点击刷子时,智能体要"重置",默认有打开页面就返回到默认首页,默认没有打开页面,则把页面收起来
        const agent = data?.agent || {};
        const expandPageArea = agent.expandPageArea;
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
        if (agentConfigInfo && id) {
          // 更新智能体配置信息
          const _agentConfigInfo = cloneDeep(
            agentConfigInfo,
          ) as AgentConfigInfo;
          _agentConfigInfo.devConversationId = id;
          onAgentConfigInfo?.(_agentConfigInfo);
        }
        if (id) {
          // 查询会话
          await runQueryConversation(id);
        }
      }
    } finally {
      setIsLoadingOtherInterface(false);
    }
  }, [
    agentId,
    agentConfigInfo,
    conversationInfo?.agent?.sandboxId,
    onAgentConfigInfo,
    selectedComputerId,
    handleClearSideEffect,
    invalidateConversationQuery,
    setIsMoreMessage,
    clearFilePanelInfo,
    setMessageList,
    setIsLoadingConversation,
    setIsLoadingOtherInterface,
    runAsyncConversationCreate,
    hidePagePreview,
    showPagePreview,
    runQueryConversation,
  ]);

  const enableMention =
    agentConfigInfo?.type === AgentTypeEnum.TaskAgent &&
    agentConfigInfo?.allowAtSkill === 1;

  const agentTaskExecuting =
    conversationInfo?.taskStatus === TaskStatus.EXECUTING;

  /** 预览 Tab 使用 conversationAgent model，干预回执需与左侧主会话隔离 */
  const interventionHandlers = useMemo<AgentInterventionHandlersOverride>(
    () => ({
      respondAcpPermission,
      respondMcpAsk,
    }),
    [respondAcpPermission, respondMcpAsk],
  );

  // 双线分派（docs/conversation/conversation-dual-track-plan.md）：flag 开启时新线会话面 props 覆盖；
  // 关闭（默认）为空对象，旧线原值原行为。隔离入口注入空资源（隔离子集语义）。
  const runtimeLine = useConversationRuntimeSession({
    conversationId: devConversationId,
    effectsResources: {},
    // 隔离入口与旧线一致：不同步会话记录（不发乐观列表标记、不更新主题）
    isSync: false,
  });

  return {
    conversationId: devConversationId,
    messageList,
    roleInfo,
    isLoading: loadingConversation,
    loadingMore,
    isMoreMessage,
    isConversationActive: agentStreamActive || agentTaskExecuting,
    // 本地是否正在 SSE 发送/接收（纯，不含后台 EXECUTING），供流式恢复 hook 使用
    isLocallyStreaming: agentStreamActive,
    isAwaitingChatTerminal,
    queueContext: {
      streamActive: agentStreamActive,
      taskExecuting: agentTaskExecuting,
    },
    onResumeConversationStream: resumeConversationStream,
    onAbortResumeStream: abortResumeStream,
    onReloadConversationHistoryAsync: async (id: number | string) =>
      (await runAsync(Number(id)))?.data?.messageList,
    resumeDebugSource: 'agent-dev:preview-tab-session',
    onConversationSnapshot: (snapshot: {
      id?: number;
      messageList?: MessageInfo[];
    }) => {
      if (
        !devConversationId ||
        snapshot.id !== devConversationId ||
        getCurrentConversationId() !== devConversationId ||
        !Array.isArray(snapshot.messageList)
      )
        return;
      const incoming = snapshot.messageList;
      setMessageList((prev: MessageInfo[]) => {
        if (!prev.some((message) => message.resumeFinalPendingPersistence))
          return prev;
        return reconcileConversationSnapshotMessages(prev, incoming);
      });
    },
    onTerminalTaskStatus: async (status: TaskStatus) => {
      if (!devConversationId) return;
      // 统一终态清算：轮询/sub 关闭路径拿到的终态同样要收敛状态机，
      // 不能只写 taskStatus（1677549 复现：taskStatus 落了 COMPLETE 页面仍卡「会话中」）
      finalizeConversationTerminal(devConversationId, status, 'poll-snapshot');
      // 终态兜底 reload messageList：dev-agent 经 flow-debugger 等外部写入会话的消息，
      // 若错过 EXECUTING 窗口（sub 流没接住），这里拉最新历史确保预览可见
      if (getCurrentConversationId() !== devConversationId) return;
      try {
        const list = (await runAsync(devConversationId))?.data?.messageList;
        if (
          Array.isArray(list) &&
          getCurrentConversationId() === devConversationId
        ) {
          setMessageList((prev: MessageInfo[]) => {
            if (!needsTerminalHistoryReload(prev, list)) {
              return prev;
            }
            // 与轮询共用终稿校验，保留本地渲染标识、已定稿正文和未落库的乐观消息。
            const merged = reconcileConversationSnapshotMessages(prev, list);
            return areMessageListsEquivalent(prev, merged) ? prev : merged;
          });
        }
      } catch {
        // reload 失败不影响终态写回
      }
    },
    messageBottomMode: 'chat' as const,
    loadingSuggest,
    chatSuggestList,
    agentInfo: {
      id: agentId,
      name: agentConfigInfo?.name,
      icon: agentConfigInfo?.icon,
      type: agentConfigInfo?.type,
      openingChatMsg: agentConfigInfo?.openingChatMsg,
      guidQuestionDtos: agentConfigInfo?.guidQuestionDtos,
      eventBindConfig: agentConfigInfo?.eventBindConfig,
      hasPermission: conversationInfo?.agent?.hasPermission,
      // 与左侧聊天区一致，直接使用页面级选中的电脑 ID
      sandboxId: selectedComputerId,
      allowChooseMode: agentConfigInfo?.allowChooseMode,
    },
    allowOtherModel: agentConfigInfo?.allowOtherModel,
    selectedModelId,
    onModelSelect,
    isSelectionLocked,
    onSendMessage: handleSendMessage,
    onClear: handleClear,
    clearLoading: isLoadingOtherInterface,
    onLoadMoreMessage: handleLoadMoreMessage,
    manualComponents,
    selectedComponentList,
    onSelectComponent,
    selectedComputerId,
    onComputerSelect: (id: string) => {
      onChangeSelectedComputerId?.(id);
    },
    showScrollBtn,
    chatInputDisabled,
    enableMention,
    placeholder: enableMention
      ? dict('PC.Components.ChatInputHomeMentionEditor.placeholderWithMention')
      : dict(
          'PC.Components.ChatInputHomeMentionEditor.placeholderWithoutMention',
        ),
    chatInputProps: {
      // 与左侧一致：直接使用页面级选中的电脑 ID
      agentSandboxId: selectedComputerId,
      streamActiveOverride: agentStreamActive,
      taskExecutingOverride: agentTaskExecuting,
      stopConversationIdOverride: devConversationId,
      onStopConversationOverride: (id: number | string) => {
        void runStopConversation(String(id));
      },
      loadingStopConversationOverride: loadingStopConversation,
      onDisabledStreamActiveOverride: disabledConversationActive,
    },
    // 停止会话相关数据，供独立版输入组件使用（全部来自 conversationAgent model）
    runStopConversation,
    loadingStopConversation,
    getCurrentConversationId,
    getCurrentConversationRequestId,
    disabledConversationActive,
    loadingConversation,
    isLoadingOtherInterface,
    conversationInfo,
    interventionHandlers,
    // 双线分派：新线会话面在末尾展开覆盖（flag off 时空对象不影响旧线值）
    ...(runtimeLine?.conversationProps ?? {}),
  };
}
