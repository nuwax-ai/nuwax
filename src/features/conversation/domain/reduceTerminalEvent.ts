import { ConversationEventTypeEnum, TaskStatus } from '@/types/enums/agent';
import { MessageStatusEnum } from '@/types/enums/common';
import type {
  ConversationChatResponse,
  ConversationFinalResult,
  MessageInfo,
} from '@/types/interfaces/conversationInfo';
import { hasVisibleDisplayText } from './displayText';
import { resolveTerminalTaskStatus } from './taskStatus';

export type FinalMessageReconciler = (
  currentMessage: MessageInfo,
  finalResult: ConversationFinalResult,
) => MessageInfo | null;

/** 收口 text 中未闭合思考标签（终态兜底）；缺省不写入标签。 */
export type ThinkBlockFinalizer = (
  text: string,
  roundContent: string,
) => string;

const silentThinkFinalizer: ThinkBlockFinalizer = (text) => text;

/**
 * 安全错误文案是否已经在正文尾部展示（含平台错误正文的 markdown 代码块形态）。
 * 平台部分错误路径会先把文案包进 ``` 代码块经 MESSAGE 下发，ERROR 事件又只带裸文案；
 * 两处是同一份错误，不能重复追加。
 */
function hasTrailingErrorMessage(
  currentText: string,
  errorText: string,
): boolean {
  if (!errorText) return false;
  const text = currentText.trimEnd();
  if (text === errorText || text.endsWith(`\n\n${errorText}`)) return true;
  const fenced = `\`\`\`\n${errorText}\n\`\`\``;
  return text.endsWith(fenced) || text.endsWith(`\n${fenced}`);
}

export interface TerminalEventReduction {
  messages: MessageInfo[];
  message?: MessageInfo;
  taskStatus?: TaskStatus;
  removed: boolean;
  applied: boolean;
}

/**
 * 归并协议终态对所属 assistant 消息的确定性投影。
 *
 * Intervention/processing 的 FINAL_RESULT 补齐通过 reconciler Adapter 注入；网络、React、
 * eventBus、suggest、文件等 effect 不属于该 Module。
 */
export function reduceTerminalEvent(
  messageList: MessageInfo[],
  currentMessageId: string,
  event: ConversationChatResponse,
  reconcileFinalMessage: FinalMessageReconciler,
  closeThinkBlock: ThinkBlockFinalizer = silentThinkFinalizer,
): TerminalEventReduction {
  const currentIndex = messageList.findIndex(
    (message) => message.id === currentMessageId,
  );
  if (currentIndex < 0) {
    return {
      messages: messageList,
      removed: false,
      applied: false,
    };
  }

  const currentMessage = messageList[currentIndex];
  const messages = [...messageList];
  // 终态兜底收口：流若结束于思考中，text 里的思考标签保持 finished 形态
  const closeOpenThinkBlock = () =>
    closeThinkBlock(
      currentMessage.text || '',
      currentMessage.thinkBlocks?.[currentMessage.thinkBlocks.length - 1] || '',
    );

  if (event.eventType === ConversationEventTypeEnum.ERROR) {
    const errorText = typeof event.error === 'string' ? event.error.trim() : '';
    // 带工具/过程标签的流式正文与 finalResult.outputText 是两种表示，不能用
    // 原始字符串长度二选一。分别追加错误，避免标签撑长流式正文后覆盖完整最终回答。
    const appendError = (base: string): string =>
      [base, hasTrailingErrorMessage(base, errorText) ? '' : errorText]
        .filter(Boolean)
        .join('\n\n');
    const streamedText = closeOpenThinkBlock();
    const finalOutputText = currentMessage.finalResult?.outputText || '';
    const streamedVisible = hasVisibleDisplayText(streamedText);
    const finalVisible = hasVisibleDisplayText(finalOutputText);
    // message.text 只要含过程/思考展示标签就保留轨迹原文；纯空白且最终回答可见时回退，
    // 避免旧渲染只显示空白和错误文案。
    const streamedHasDisplayTag = /<markdown-custom-(?:process|think)\b/.test(
      streamedText,
    );
    const textBase =
      streamedVisible || (streamedText && streamedHasDisplayTag)
        ? streamedText
        : finalVisible
        ? finalOutputText
        : streamedText || finalOutputText;
    // 最终回答按去掉空白/展示标签后的可见正文决定是否回退，并保留选中原文的原始排版。
    const finalAnswerBase = finalVisible
      ? finalOutputText
      : streamedVisible
      ? streamedText
      : finalOutputText || streamedText;
    // 同一 ERROR 重投时保留既有错误，避免在各自尾部重复追加。
    const text = appendError(textBase);
    const message = {
      ...currentMessage,
      text,
      thinkingFinished: true,
      status: MessageStatusEnum.Error,
      requestId: event.requestId || currentMessage.requestId,
      // V2 最终回答优先取 finalResult.outputText；只在该完整最终回答上追加错误，
      // 不被流式正文/工具标签覆盖。
      ...(currentMessage.finalResult
        ? {
            finalResult: {
              ...currentMessage.finalResult,
              outputText: appendError(finalAnswerBase),
            },
          }
        : {}),
    };
    messages.splice(currentIndex, 1, message);
    return {
      messages,
      message,
      taskStatus: TaskStatus.FAILED,
      removed: false,
      applied: true,
    };
  }

  if (event.eventType !== ConversationEventTypeEnum.FINAL_RESULT) {
    return {
      messages: messageList,
      removed: false,
      applied: false,
    };
  }

  const finalResult = event.data as ConversationFinalResult;
  // 收口必须基于 reconcile 之后的 text：reconciler 会把只在
  // finalResult.componentExecuteResults 里的补投结果以自定义块追加进 text，
  // 若用 reconcile 前 currentMessage.text 覆盖，补投块会被整体丢弃。
  const reconciled = (reconcileFinalMessage(currentMessage, finalResult) ||
    {}) as Partial<MessageInfo>;
  const taskStatus = resolveTerminalTaskStatus(
    finalResult?.success,
    finalResult,
    event,
  );
  const message = {
    ...reconciled,
    text: closeThinkBlock(
      reconciled.text || '',
      reconciled.thinkBlocks?.[reconciled.thinkBlocks.length - 1] || '',
    ),
    thinkingFinished: true,
    // 明确失败（success=false / 结构化 error 终态，且非用户取消、非任务冲突）时消息
    // 透出异常终态：RunOver 状态栏显示「运行出错」，不再被「运行完成」掩盖
    // （NW-050：失败收尾被当作正常完成，用户无从得知本轮已中断）。
    status:
      taskStatus === TaskStatus.FAILED
        ? MessageStatusEnum.Error
        : MessageStatusEnum.Complete,
    finalResult,
    requestId: event.requestId,
  } as MessageInfo;
  const shouldRemove =
    !finalResult?.success &&
    finalResult?.error?.includes('用户主动取消任务') &&
    !message.text &&
    !finalResult.outputText;

  if (shouldRemove) {
    messages.splice(currentIndex, 1);
  } else {
    messages.splice(currentIndex, 1, message);
  }

  return {
    messages,
    message: shouldRemove ? undefined : message,
    taskStatus,
    removed: shouldRemove,
    applied: true,
  };
}
