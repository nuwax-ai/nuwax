import { MessageStatusEnum } from '@/types/enums/common';
import type { MessageInfo } from '@/types/interfaces/conversationInfo';

// 历史接口可能把引擎中断提示写进正文；不能把代码块中的同名示例当作提示删除。
export function stripInterruptedOutput(
  text: string,
  message: MessageInfo | undefined,
): { text: string; interrupted: boolean } {
  if (
    !message ||
    (message.finished !== true && message.status !== MessageStatusEnum.Stopped)
  ) {
    return { text, interrupted: false };
  }
  if (/^\s*java\.util\.concurrent\.CancellationException\s*$/.test(text)) {
    return { text: '', interrupted: true };
  }
  const match =
    /(?:^|\r?\n\s*\r?\n)Interrupted output \(this exception can be ignored\)\s*$/.exec(
      text,
    );
  if (!match) return { text, interrupted: false };
  const prefix = text.slice(0, match.index);
  const fences = prefix.match(/^\s*(`{3,}|~{3,})/gm) ?? [];
  if (fences.length % 2 !== 0) return { text, interrupted: false };
  return { text: prefix.trimEnd(), interrupted: true };
}
