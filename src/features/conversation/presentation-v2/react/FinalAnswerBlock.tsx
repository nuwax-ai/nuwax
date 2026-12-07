/**
 * 最终回答常显区：轨迹下方正常 Markdown 展示 + 回答专属操作栏。
 * 复制内容只含最终回答本身，不含隐藏过程；调试入口读取整轮 finalResult。
 */
import CopyButton from '@/components/base/CopyButton';
import ChatBottomDebug from '@/components/ChatView/ChatBottomDebug';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import { mapEngineInternalErrorText } from '@/features/conversation/domain/engineErrorFallback';
import useMarkdownRender from '@/hooks/useMarkdownRender';
import { useUnifiedTheme } from '@/hooks/useUnifiedTheme';
import { dict } from '@/services/i18nRuntime';
import { AssistantRoleEnum } from '@/types/enums/agent';
import { formatTimeAgo } from '@/utils/common';
import { message } from 'antd';
import classNames from 'classnames';
import React, { useEffect, useState } from 'react';
import { isLargeUnfencedJsxSource } from '../largeUnfencedSource';
import type { ConversationTurnPresentationV2 } from '../types';
import styles from './index.less';

const cx = classNames.bind(styles);

export interface FinalAnswerBlockProps {
  turn: ConversationTurnPresentationV2;
  messageBottomMode?: 'none' | 'home' | 'chat';
  showDebug?: boolean;
  /** 会话 id：透传 MarkdownRenderer 供 <task-result> 文件卡切工作区相对路径
   *（缺失时 fileId 退化为 basename，嵌套目录文件打不开——对齐 V1 ChatView 传参） */
  conversationId?: number | string;
}

const FinalAnswerBlock: React.FC<FinalAnswerBlockProps> = ({
  turn,
  messageBottomMode = 'chat',
  showDebug = false,
  conversationId,
}) => {
  const { data: themeData } = useUnifiedTheme();
  const instanceId = React.useId().replace(/:/g, '');
  const lastAssistant = [...turn.assistantMessages]
    .reverse()
    .find((message) => message.role === AssistantRoleEnum.ASSISTANT);
  const messageTime = lastAssistant?.time;
  const [messageTimeLabel, setMessageTimeLabel] = useState(() =>
    messageTime ? formatTimeAgo(messageTime) : '',
  );

  // 与 V1 ChatSampleBottom 完全一致：按消息 time 计算相对时间，并每分钟刷新。
  useEffect(() => {
    if (!messageTime) {
      setMessageTimeLabel('');
      return undefined;
    }
    const updateTime = () => setMessageTimeLabel(formatTimeAgo(messageTime));
    updateTime();
    const timerId = window.setInterval(updateTime, 60_000);
    return () => window.clearInterval(timerId);
  }, [messageTime]);
  // NW-108：引擎内部错误（如 AcpEngine not initialized，可能包成代码块）不裸输出，
  // 整段命中时换成用户态兜底文案；正常回答不受影响
  const answerText = mapEngineInternalErrorText(
    turn.finalAnswer.text,
    dict('PC.Components.ConversationRendererV2.engineInternalError'),
  );
  const showSourceAsText = isLargeUnfencedJsxSource(answerText);
  const answerId = `v2-answer-${turn.key}-${instanceId}`;
  const { markdownRef, messageIdRef } = useMarkdownRender({
    id: answerId,
    answer: showSourceAsText ? '' : answerText,
    thinking: '',
  });

  // 仅复制成功才提示：失败提示由 clipboard 工具统一弹出
  const handleCopy = (_text: string, result?: boolean) => {
    if (result) {
      message.success(dict('PC.Toast.Global.copiedSuccessfully'));
    }
  };

  const terminal =
    !turn.running &&
    (lastAssistant?.status === 'complete' ||
      lastAssistant?.status === 'stopped' ||
      lastAssistant?.status === 'error' ||
      !lastAssistant?.status);
  const completedToolCount = turn.nodes.filter(
    (node) =>
      (node.kind === 'tool' || node.kind === 'subagent') &&
      node.status === 'finished',
  ).length;
  const hasProcessNodes = turn.nodes.length > 0;

  // V2 会话内搜索定位锚点：turn 聚合后无单条消息 DOM，把 turn 内全部
  // server 消息 id 挂到常显区根节点，供 ConversationSearchPanel 按词匹配定位
  const serverMessageIds = turn.assistantMessages
    .map((msg) => msg.id)
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={cx(styles['answer-block'])}
      data-testid="v2-final-answer"
      data-server-message-ids={serverMessageIds || undefined}
    >
      {answerText && showSourceAsText ? (
        <pre className={styles['answer-source']} data-testid="v2-answer-source">
          <code>{answerText}</code>
        </pre>
      ) : answerText ? (
        <MarkdownRenderer
          key={messageIdRef.current}
          id={messageIdRef.current}
          markdownRef={markdownRef}
          answer={answerText}
          conversationId={conversationId}
          theme={themeData.antdTheme === 'dark' ? 'dark' : 'light'}
          thinking=""
          status={lastAssistant?.status}
          thinkingFinished={lastAssistant?.thinkingFinished}
          collapseProcessGroups={false}
          autoCollapseEnabled={false}
        />
      ) : turn.terminalStatus === 'stopped' ? (
        <div className={cx(styles['answer-status'])}>
          {completedToolCount > 0
            ? dict(
                'PC.Components.ConversationRendererV2.answerStoppedWithTools',
                completedToolCount,
              )
            : dict('PC.Components.ConversationRendererV2.answerStopped')}
        </div>
      ) : turn.terminalStatus === 'error' ? (
        <div className={cx(styles['answer-status'])}>
          {completedToolCount > 0
            ? dict(
                'PC.Components.ConversationRendererV2.answerErrorWithTools',
                completedToolCount,
              )
            : dict('PC.Components.ConversationRendererV2.answerError')}
        </div>
      ) : terminal && !hasProcessNodes ? (
        // 仅在 0 节点且 0 正文的纯空轮显示轻提示；已有执行过程节点时上方轨迹已保持展开呈现结果，不再弹「未生成回答」
        <div className={cx(styles['answer-status'])}>
          {dict('PC.Components.ConversationRendererV2.answerEmpty')}
        </div>
      ) : null}
      {/* V1 在 home 模式（默认入口）也由 ChatSampleBottom 展示复制+时间，
          V2 操作栏对齐：仅 none 模式隐藏（messageBottomMode 默认值即 home） */}
      {terminal && answerText && messageBottomMode !== 'none' && (
        <div className={cx(styles['answer-actions'])}>
          <CopyButton text={answerText} onCopy={handleCopy}>
            {dict('PC.Components.ChatView.copy')}
          </CopyButton>
          {showDebug && lastAssistant && (
            <ChatBottomDebug messageInfo={lastAssistant} />
          )}
          {/* 沿用 V1 消息时间规则，并固定在当前操作栏最右侧。 */}
          {messageTimeLabel && (
            <span
              className={cx(styles['answer-time'])}
              data-testid="v2-answer-time"
            >
              {messageTimeLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export default FinalAnswerBlock;
