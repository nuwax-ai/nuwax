/**
 * ACP 的一条 assistant 消息（同一 messageId）可以跨多个文本 chunk 输出；
 * 工具事件若在这期间到达，会被 getCustomBlock 追加为消息 text 末尾的过程块。
 * 后续正文仍属于这条消息时，需要把过程块让到正文之后，避免轨迹展开时工具卡片
 * 把同一段正文切成多截。
 */

const PROCESS_BLOCK_PATTERN =
  /<(?:div|p)>\s*<markdown-custom-process\b[^>]*>(?:<\/markdown-custom-process>)?\s*<\/(?:div|p)>/g;

function trailingProcessBlockStart(text: string): number | null {
  if (!text.includes('<markdown-custom-process')) return null;
  const matches = [...text.matchAll(PROCESS_BLOCK_PATTERN)];
  let insertAt: number | null = null;
  let cursor = text.length;
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const match = matches[index];
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (text.slice(end, cursor).trim() !== '') break;
    insertAt = start;
    cursor = start;
  }
  return insertAt;
}

/**
 * 把续传正文插到消息尾部的过程块之前。只移除 getCustomBlock 在块前插入的
 * 两个换行，保留正文自己的换行。
 */
export function appendMessageTextChunk(
  beforeText: string,
  chunkText: string,
): string {
  if (!chunkText) return beforeText;
  let insertAt = trailingProcessBlockStart(beforeText);
  if (insertAt === null) return `${beforeText}${chunkText}`;
  if (beforeText.slice(Math.max(0, insertAt - 2), insertAt) === '\n\n') {
    insertAt -= 2;
  }
  return `${beforeText.slice(0, insertAt)}${chunkText}${beforeText.slice(
    insertAt,
  )}`;
}

/**
 * 服务端快照的历史消息会把整轮正文合成一条 MessageInfo，逐 chunk 的
 * output id 已经不在了；同一段 text 内若过程块后面还有正文，只能按整条
 * 消息收口：正文保持到达顺序，过程块按原相对顺序移到末尾。
 */
export function normalizeInterleavedProcessBlocks(input: string): string {
  if (!input || !input.includes('<markdown-custom-process')) return input;
  const blocks: string[] = [];
  let body = '';
  let cursor = 0;
  for (const match of input.matchAll(PROCESS_BLOCK_PATTERN)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    let before = input.slice(cursor, start);
    if (before.endsWith('\n\n')) before = before.slice(0, -2);
    body += before;
    blocks.push(match[0]);
    cursor = end;
    if (input.slice(cursor, cursor + 2) === '\n\n') cursor += 2;
  }
  if (blocks.length === 0) return input;
  body += input.slice(cursor);
  return `${body}${blocks.map((block) => `\n\n${block}\n\n`).join('')}`;
}
