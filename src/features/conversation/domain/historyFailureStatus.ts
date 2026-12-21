import { AssistantRoleEnum } from '@/types/enums/agent';
import { MessageStatusEnum } from '@/types/enums/common';
import type {
  ConversationFinalResult,
  MessageInfo,
} from '@/types/interfaces/conversationInfo';

const FAILED_FINISH_REASON = 'ERROR';

const isFailedFinishReason = (finishReason?: string): boolean =>
  (finishReason || '').trim().toUpperCase() === FAILED_FINISH_REASON;

const TRAILING_FENCED_BLOCK = /```\n((?:(?!```)[\s\S])*?)\n```$/;

function matchesTrailingFencedReason(
  trimmedText: string,
  reason: string,
): boolean {
  const match = TRAILING_FENCED_BLOCK.exec(trimmedText);
  return Boolean(match && match[1].trim() === reason);
}

export function hasTrailingDisplayFailureReason(
  text: string | undefined,
  errorMessage: string | undefined,
): boolean {
  const body = text || '';
  const reason = (errorMessage || '').trim();
  if (!reason) return false;
  const trimmed = body.trimEnd();
  if (
    trimmed === reason ||
    trimmed.endsWith(`\n${reason}`) ||
    trimmed.endsWith(`\n\n${reason}`)
  ) {
    return true;
  }
  return matchesTrailingFencedReason(trimmed, reason);
}

export function appendDisplayFailureReason(
  text: string | undefined,
  errorMessage: string | undefined,
): string {
  const body = text || '';
  const reason = (errorMessage || '').trim();
  if (!reason) return body;
  if (hasTrailingDisplayFailureReason(body, reason)) return body;
  return body ? `${body}\n\n${reason}` : `\`\`\`\n${reason}\n\`\`\``;
}

/** 去掉尾部已追加的展示失败原因，便于判断正文本身是否仍有可见内容。 */
export function stripDisplayFailureReason(
  text: string | undefined,
  errorMessage: string | undefined,
): string {
  const body = text || '';
  const reason = (errorMessage || '').trim();
  if (!reason) return body;
  const trimmed = body.trimEnd();
  if (trimmed === reason) return '';
  const fenced = TRAILING_FENCED_BLOCK.exec(trimmed);
  if (fenced && fenced[1].trim() === reason) {
    return trimmed.slice(0, fenced.index);
  }
  if (trimmed.endsWith(`\n${reason}`)) {
    return trimmed.slice(0, -(reason.length + 1));
  }
  return body;
}

/**
 * 历史会话消息恢复失败终态。
 *
 * 平台失败轮把助手消息落库为 `finished=true` + `finishReason="ERROR"`，展示用错误原因
 * 单独放在 `errorMessage`（不污染模型上下文），但历史接口没有流式 `status` / `finalResult`。
 * 不恢复时 RunOver/projectConversation 会把失败轮当“运行完毕”。这里只依据显式失败
 * 标记把展示原因补回正文并补 `status=Error` 与最小 `finalResult(success=false)`：
 * - 成功轮（无 finishReason）与取消轮（无 ERROR 标记）不受影响；
 * - 只有缺少 `status` 的历史消息才补，实时消息已有终态时保持原对象。
 */
export function hydrateHistoryFailureStatus(
  messageList: MessageInfo[] = [],
): MessageInfo[] {
  let changed = false;
  const hydrated = messageList.map((message) => {
    if (
      message.role !== AssistantRoleEnum.ASSISTANT ||
      message.status ||
      !isFailedFinishReason(message.finishReason)
    ) {
      return message;
    }
    changed = true;
    const reason = (message.errorMessage || '').trim();
    const text = appendDisplayFailureReason(message.text, reason);
    return {
      ...message,
      text,
      status: MessageStatusEnum.Error,
      ...(message.finalResult
        ? {}
        : {
            // V2 最终回答优先取 finalResult.outputText；历史失败轮补一份最小终态，
            // 让已生成的整段正文（含工具过程前的说明）仍是最终回答而不是只剩末段。
            // 不补 startTime/endTime，避免把按工具记录估算的耗时覆盖成 0。
            finalResult: {
              success: false,
              error: reason,
              outputText: text,
            } as ConversationFinalResult,
          }),
    };
  });
  return changed ? hydrated : messageList;
}
