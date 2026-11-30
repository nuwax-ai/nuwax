/**
 * ConversationRendererV2 · V2 会话消息列表渲染器（specs/nuwax-conversation-renderer-v2.md）。
 *
 * 结构：USER 原始输入（复用 ChatView 气泡，视觉零差异）→ 整轮工作轨迹
 * （整轮 / 工具组 / 单项详情三层折叠）→ 最终回答常显。待回答审批/提问卡仍由
 * AgentInterventionChatLayer dock 独立置顶，不在本渲染器内。
 *
 * 安全边界：投影或渲染出现未捕获异常时，整份会话回退 V1（逐消息 ChatView）
 * 并记录诊断，禁止白屏或半套混渲。
 */
import agentImage from '@/assets/images/agent_image.png';
import ChatView from '@/components/ChatView';
import RunOver from '@/components/ChatView/RunOver';
import { useConversationRendererPreference } from '@/hooks/useConversationRendererPreference';
import { AssistantRoleEnum } from '@/types/enums/agent';
import { MessageStatusEnum } from '@/types/enums/common';
import type {
  MessageInfo,
  RoleInfo,
} from '@/types/interfaces/conversationInfo';
import type { OpenUiArtifact } from '@/types/interfaces/openUi';
import classNames from 'classnames';
import React, { useEffect, useMemo, useState } from 'react';
import { stripInterruptedOutput } from '../interruptedOutput';
import { createConversationProjector } from '../projectConversation';
import type {
  ConversationPresentationV2,
  ConversationRenderPreferencesV2,
  ConversationToolResource,
  ConversationTurnPresentationV2,
} from '../types';
import FinalAnswerBlock from './FinalAnswerBlock';
import UserBubbleCollapse from './UserBubbleCollapse';
import WorkTraceDisclosure, { NarrationText } from './WorkTraceDisclosure';
import styles from './index.less';

const cx = classNames.bind(styles);

export interface ConversationRendererV2Props {
  messageList?: MessageInfo[];
  conversationId?: number | string;
  roleInfo: RoleInfo;
  messageBottomMode?: 'none' | 'home' | 'chat';
  showDebug?: boolean;
  showStatusDesc?: boolean;
  /** 测试/调试可注入偏好；缺省走用户偏好 hook */
  preferences?: ConversationRenderPreferencesV2;
  /** 投影结果观察口（e2e 断言与单测使用） */
  onPresentation?: (presentation: ConversationPresentationV2 | null) => void;
  /** 可选宿主资源联动；未提供时文件与 URL 仍在详情内可读。 */
  onOpenToolResource?: (resource: ConversationToolResource) => void;
  /** OpenUI sidecar 打开联动（预览面板 + 文件树选中 .openui.json）；未提供时摘要行仍展示。 */
  onOpenOpenUiSidecar?: (artifact: OpenUiArtifact) => void;
}

/** 与 ChatContentArea.getChatMessageRenderKey 同规则（复制实现避免循环依赖） */
const getRenderKey = (message: MessageInfo, fallbackIndex: number): string => {
  const id = message.clientRenderKey || message.id;
  if (id !== null && id !== undefined && String(id).trim() !== '') {
    return `message-${String(id)}`;
  }
  return `message-fallback-${message.role}-${message.index ?? fallbackIndex}`;
};

/** V1 回退：与 ChatContentArea 未传 messageRenderer 时的分支同构 */
const V1FallbackList: React.FC<
  Omit<ConversationRendererV2Props, 'preferences' | 'onPresentation'>
> = ({
  messageList = [],
  conversationId,
  roleInfo,
  messageBottomMode,
  showDebug,
  showStatusDesc,
}) => (
  <div className={cx(styles['fallback-list'])} data-v2-fallback="v1">
    {messageList.map((item, idx) => (
      <ChatView
        key={getRenderKey(item, idx)}
        conversationId={conversationId}
        messageInfo={item}
        roleInfo={roleInfo}
        mode={messageBottomMode}
        showDebug={showDebug}
        showStatusDesc={showStatusDesc}
      />
    ))}
  </div>
);

/** 单轮展示块：标题栏 + 工作轨迹 + 最终回答 */
const TurnBlock: React.FC<{
  turn: ConversationTurnPresentationV2;
  conversationId?: number | string;
  roleInfo: RoleInfo;
  messageBottomMode?: 'none' | 'home' | 'chat';
  showDebug?: boolean;
  showStatusDesc?: boolean;
  preferences: ConversationRenderPreferencesV2;
  onOpenToolResource?: (resource: ConversationToolResource) => void;
  onOpenOpenUiSidecar?: (artifact: OpenUiArtifact) => void;
}> = ({
  turn,
  conversationId,
  roleInfo,
  messageBottomMode,
  showDebug,
  showStatusDesc,
  preferences,
  onOpenToolResource,
  onOpenOpenUiSidecar,
}) => {
  const [manualExpanded, setManualExpanded] = useState<boolean | undefined>(
    undefined,
  );
  // 流式结束时回到终态默认值（收起）；结束后用户仍可再次手动展开。
  useEffect(() => {
    if (!turn.running) setManualExpanded(undefined);
  }, [turn.running]);
  // 状态栏参考最后一条 ASSISTANT 消息（assistantMessages 含 SYSTEM/FUNCTION）
  const lastAssistant = [...turn.assistantMessages]
    .reverse()
    .find((message) => message.role === AssistantRoleEnum.ASSISTANT);
  const interruptedAnswer = !turn.running
    ? stripInterruptedOutput(turn.finalAnswer.text, lastAssistant)
    : { text: turn.finalAnswer.text, interrupted: false };
  const interrupted = interruptedAnswer.interrupted;
  // 轨迹条只在确有节点行（非 narration）或运行中时出现；
  // 仅剩 narration（无工具无思考）的终态轮直接以正文展示，不套空轨迹条
  const narrationOnly = turn.nodes.some((node) => node.kind === 'narration');
  const showTrace =
    turn.nodes.some((node) => node.kind !== 'narration') || turn.running;

  return (
    <div className={cx(styles['turn-container'])} data-turn-key={turn.key}>
      <div className={cx(styles['agent-title-bar'])}>
        <img
          className={cx(styles['avatar'])}
          src={roleInfo?.assistant?.avatar || agentImage}
          alt=""
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = agentImage;
          }}
        />
        <div className={cx(styles['author'])}>{roleInfo?.assistant?.name}</div>
        {lastAssistant && (
          <div className={cx(styles['run-over'])}>
            <RunOver
              messageInfo={
                interrupted
                  ? { ...lastAssistant, status: MessageStatusEnum.Stopped }
                  : lastAssistant
              }
              showStatusDesc={showStatusDesc !== false}
              showTerminalStatus={interrupted && !!interruptedAnswer.text}
            />
          </div>
        )}
      </div>
      <div className={cx(styles['inner-container'])}>
        {showTrace && (
          <WorkTraceDisclosure
            turn={turn}
            preferences={preferences}
            manualExpanded={manualExpanded}
            onManualToggle={setManualExpanded}
            onOpenResource={onOpenToolResource}
            conversationId={conversationId}
            onOpenSidecar={onOpenOpenUiSidecar}
          />
        )}
        {/* 无节点行的轮次（纯说明）：narration 直接以正文展示 */}
        {!showTrace && narrationOnly && (
          <div className={cx(styles['narration-block'])}>
            {turn.nodes
              .filter((node) => node.kind === 'narration')
              .map((node) => (
                <NarrationText key={node.id} narrationId={node.id}>
                  {node.text ?? ''}
                </NarrationText>
              ))}
          </div>
        )}
        <FinalAnswerBlock
          turn={turn}
          messageBottomMode={messageBottomMode}
          showDebug={showDebug}
          conversationId={conversationId}
        />
      </div>
    </div>
  );
};

interface TurnRowProps {
  turn: ConversationTurnPresentationV2;
  conversationId?: number | string;
  roleInfo: RoleInfo;
  messageBottomMode?: 'none' | 'home' | 'chat';
  showDebug?: boolean;
  showStatusDesc?: boolean;
  preferences: ConversationRenderPreferencesV2;
  onOpenToolResource?: (resource: ConversationToolResource) => void;
  onOpenOpenUiSidecar?: (artifact: OpenUiArtifact) => void;
}

const TurnRowInner: React.FC<TurnRowProps> = ({
  turn,
  conversationId,
  roleInfo,
  messageBottomMode,
  showDebug,
  showStatusDesc,
  preferences,
  onOpenToolResource,
  onOpenOpenUiSidecar,
}) => (
  <>
    {turn.userMessage && (
      <div className={cx(styles['user-message-wrapper'])}>
        {/* 用户气泡超限折叠（V2 专属）：超过 10 行默认收起，可展开 */}
        <UserBubbleCollapse>
          <ChatView
            conversationId={conversationId}
            messageInfo={turn.userMessage}
            roleInfo={roleInfo}
            mode={messageBottomMode}
            showDebug={showDebug}
          />
        </UserBubbleCollapse>
      </div>
    )}
    {turn.assistantMessages.length > 0 && (
      <TurnBlock
        turn={turn}
        conversationId={conversationId}
        roleInfo={roleInfo}
        messageBottomMode={messageBottomMode}
        showDebug={showDebug}
        showStatusDesc={showStatusDesc}
        preferences={preferences}
        onOpenToolResource={onOpenToolResource}
        onOpenOpenUiSidecar={onOpenOpenUiSidecar}
      />
    )}
  </>
);

/**
 * 转行组件：用户消息 + 整轮工作轨迹 + 最终回答
 *
 * 对比前后两个 props，如果其中任何一个不相等，则需要重新渲染。
 *
 * 对比前后两个 turn，如果其中任何一个不相等，则需要重新渲染。
 * prevProps: 上一次的 props
 * nextProps: 这一次的 props
 * return true;  // 返回 true  → props 相等 → 跳过渲染（不更新）
 * return false; // 返回 false → props 不等 → 重新渲染
 */
const TurnRow = React.memo(TurnRowInner, (previous, next) => {
  if (
    previous.conversationId !== next.conversationId ||
    previous.roleInfo !== next.roleInfo ||
    previous.messageBottomMode !== next.messageBottomMode ||
    previous.showDebug !== next.showDebug ||
    previous.showStatusDesc !== next.showStatusDesc ||
    previous.preferences !== next.preferences ||
    previous.onOpenToolResource !== next.onOpenToolResource ||
    previous.onOpenOpenUiSidecar !== next.onOpenOpenUiSidecar
  ) {
    return false; // 不相等 → 需要重新渲染
  }

  const before = previous.turn;
  const after = next.turn;
  // 投影每次会重建 turn/nodes；消息仓的未变更消息保持原引用。只比较本轮
  // 来源消息即可跳过历史轮 DOM 提交，运行轮的 SSE 新对象仍会正常重渲染。
  return (
    before.key === after.key &&
    before.userMessage === after.userMessage &&
    before.assistantMessages.length === after.assistantMessages.length &&
    before.assistantMessages.every(
      (message, index) => message === after.assistantMessages[index],
    )
  );
});

class V2ErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode; resetKey: string },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    // 诊断日志：投影/渲染异常明细（生产排查依据）
    console.error(
      '[ConversationRendererV2] rendering failed, falling back to V1',
      error,
      info?.componentStack,
    );
  }

  componentDidUpdate(prevProps: Readonly<{ resetKey: string }>) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

const ConversationRendererV2Inner: React.FC<ConversationRendererV2Props> = (
  props,
) => {
  const {
    messageList,
    conversationId,
    roleInfo,
    messageBottomMode = 'chat',
    showDebug,
    showStatusDesc,
    preferences: preferencesProp,
    onPresentation,
    onOpenToolResource,
    onOpenOpenUiSidecar,
  } = props;
  const { preferences: hookPreferences } = useConversationRendererPreference();
  const preferences = preferencesProp ?? hookPreferences;
  const projectConversation = useMemo(
    () => createConversationProjector(),
    [conversationId],
  );

  const projection = useMemo(() => {
    try {
      return {
        data: projectConversation(messageList ?? []),
        error: null as unknown,
      };
    } catch (error) {
      return { data: null, error };
    }
  }, [messageList, projectConversation]);

  useEffect(() => {
    onPresentation?.(projection.data);
  }, [projection, onPresentation]);

  if (!projection.data) {
    console.error(
      '[ConversationRendererV2] projection failed, falling back to V1',
      projection.error,
    );
    return (
      <V1FallbackList
        messageList={messageList}
        conversationId={conversationId}
        roleInfo={roleInfo}
        messageBottomMode={messageBottomMode}
        showDebug={showDebug}
        showStatusDesc={showStatusDesc}
      />
    );
  }

  return (
    <>
      {projection.data.turns.map((turn) => (
        <TurnRow
          key={`${conversationId ?? 'unknown'}:${turn.key}`}
          turn={turn}
          conversationId={conversationId}
          roleInfo={roleInfo}
          messageBottomMode={messageBottomMode}
          showDebug={showDebug}
          showStatusDesc={showStatusDesc}
          preferences={preferences}
          onOpenToolResource={onOpenToolResource}
          onOpenOpenUiSidecar={onOpenOpenUiSidecar}
        />
      ))}
    </>
  );
};

/**
 * V2 渲染器对外出口：ErrorBoundary 兜底（渲染期异常整份回退 V1）。
 */
const ConversationRendererV2: React.FC<ConversationRendererV2Props> = (
  props,
) => (
  <V2ErrorBoundary
    resetKey={String(props.conversationId ?? 'unknown')}
    fallback={
      <V1FallbackList
        messageList={props.messageList}
        conversationId={props.conversationId}
        roleInfo={props.roleInfo}
        messageBottomMode={props.messageBottomMode}
        showDebug={props.showDebug}
        showStatusDesc={props.showStatusDesc}
      />
    }
  >
    <ConversationRendererV2Inner {...props} />
  </V2ErrorBoundary>
);

export default ConversationRendererV2;
