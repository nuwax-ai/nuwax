const HTML_SPACING = /(?:<\/?(?:div|p)>|<br\s*\/?>|&(?:nbsp|#160|#xa0);)/
  .source;
const LEADING_HTML_SPACING = new RegExp('^(?:\\s*' + HTML_SPACING + ')+', 'i');
const TRAILING_HTML_SPACING = new RegExp('(?:' + HTML_SPACING + '\\s*)+$', 'i');
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/g;
// 实体解码出的非空白字符只是“有内容”的证明，用私有区占位符代替，避免解码出的
// `<`、`b`、`r`、`>` 在下一轮被当成真实的 `<br>` 包装剥掉。
const VISIBLE_ENTITY_PLACEHOLDER = '\uE000';

function decodeEntitiesForVisibility(text: string): string {
  return text
    .replace(/&nbsp;/gi, '\u00A0')
    .replace(/&ZeroWidthSpace;/gi, '\u200B')
    .replace(
      /&#(x?)([0-9a-f]+);/gi,
      (match, prefix: string, digits: string) => {
        let codePoint: number;
        if (prefix) {
          if (!/^[0-9a-f]+$/i.test(digits)) return match;
          codePoint = parseInt(digits, 16);
        } else {
          if (!/^\d+$/.test(digits)) return match;
          codePoint = parseInt(digits, 10);
        }
        if (codePoint > 0x10ffff) return match;
        const char = String.fromCodePoint(codePoint);
        return /[\s\u200B-\u200D\u2060\uFEFF]/.test(char)
          ? char
          : VISIBLE_ENTITY_PLACEHOLDER;
      },
    );
}

function hasVisibleText(text: string): boolean {
  // 真实包装只会在原文里出现；实体解码出的非空白字符一律换成占位符，所以
  // &#60;br&#62; 是字面正文，而 &#8203;<br>&#8203; 这种“实体空白夹住真实包装”
  // 会在下一轮被剥空。实体最多解码一轮，循环两次即可收敛。
  let current = text;
  for (let pass = 0; pass < 3; pass += 1) {
    const next = decodeEntitiesForVisibility(current)
      .replace(ZERO_WIDTH, '')
      .replace(LEADING_HTML_SPACING, '')
      .replace(TRAILING_HTML_SPACING, '')
      .trim();
    if (next === current) break;
    current = next;
  }
  return Boolean(current);
}

function normalizeCustomDisplayText(input: string | undefined | null): string {
  const text = typeof input === 'string' ? input : '';
  if (!text) return '';
  return (
    text
      .replace(
        /(?:\s*<(?:div|p)>\s*)?<markdown-custom-(?:process|think)\b[^>]*>(?:<\/markdown-custom-(?:process|think)>)?(?:\s*<\/(?:div|p)>\s*)?/g,
        '\n\n',
      )
      // 包装是块边界，不能连同相邻换行一起删掉，否则首个列表项会粘回引导段落。
      .replace(/(?:\s*<(?:div|p)>\s*|\s*<\/(?:div|p)>\s*)/g, '\n\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

/** 去掉空白、过程/思考标签及包装后是否仍有可见正文；只判定可见性，不改写调用方原始排版。 */
export function hasVisibleDisplayText(
  input: string | undefined | null,
): boolean {
  return hasVisibleText(normalizeCustomDisplayText(input));
}

export function stripCustomDisplayTags(
  input: string | undefined | null,
): string {
  const stripped = normalizeCustomDisplayText(input);
  return hasVisibleText(stripped) ? stripped : '';
}

// 匹配区间止于标签/包装边界：不吞后面的空白，下一行的缩进由调用方按需跳过空行来保留。
const PROCESS_TAG =
  /(?:\s*<(?:div|p)>\s*)?<markdown-custom-process\b([^>]*)>(?:\s*<\/markdown-custom-process>)?(?:\s*<\/(?:div|p)>)?/g;
const PROCESS_TAG_ATTRS = /<markdown-custom-process\b([^>]*)>/g;
const EXECUTE_ID = /\bexecuteId\s*=\s*(?:"([^"]*)"|'([^']*)')/;

function executeIdOf(attributes: string): string | undefined {
  const match = EXECUTE_ID.exec(attributes);
  return match?.[1] || match?.[2] || undefined;
}

/**
 * 去掉 `text` 中已出现在 `reference` 里的工具卡标签（按 executeId 识别）。
 * V2 对工具卡按 executeId 去重并保留最后一次出现；把快照正文接在本地轨迹之后时，
 * 快照里重复的卡片会被挪到末尾，打乱本地已有的轨迹顺序。
 */
export function stripProcessTagsDuplicatedIn(
  text: string,
  reference: string,
): string {
  if (!text.includes('<markdown-custom-process')) return text;
  const referenceIds = new Set<string>();
  for (const match of reference.matchAll(PROCESS_TAG_ATTRS)) {
    const id = executeIdOf(match[1] ?? '');
    if (id) referenceIds.add(id);
  }
  if (!referenceIds.size) return text;
  // 只替换命中的卡片区间，其余正文（含代码块里的空行与缩进）原样保留；
  // 没有任何命中时返回原字符串。
  let output = '';
  let copiedUntil = 0;
  let removed = false;
  for (const match of text.matchAll(PROCESS_TAG)) {
    const id = executeIdOf(match[1] ?? '');
    if (!id || !referenceIds.has(id)) continue;
    output += text.slice(copiedUntil, match.index);
    // 卡片是块级元素：前后各留一个空行作为块边界（开头不留）。
    output += match.index === 0 ? '' : '\n\n';
    copiedUntil = match.index + match[0].length;
    // 跳过卡片后面的空行，但保留下一行内容自身的缩进。
    const blankLines = /^(?:[ \t]*\r?\n)+/.exec(text.slice(copiedUntil));
    if (blankLines) copiedUntil += blankLines[0].length;
    removed = true;
  }
  return removed ? output + text.slice(copiedUntil) : text;
}
