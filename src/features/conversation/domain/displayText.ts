const HTML_SPACING = /(?:<\/?(?:div|p)>|<br\s*\/?>|&(?:nbsp|#160|#xa0);)/
  .source;
const LEADING_HTML_SPACING = new RegExp('^(?:\\s*' + HTML_SPACING + ')+', 'i');
const TRAILING_HTML_SPACING = new RegExp('(?:' + HTML_SPACING + '\\s*)+$', 'i');

function decodeEntitiesForVisibility(text: string): string {
  return text
    .replace(/&nbsp;/gi, '\u00A0')
    .replace(/&ZeroWidthSpace;/gi, '\u200B')
    .replace(
      /&#(x?)([0-9a-f]+);/gi,
      (match, prefix: string, digits: string) => {
        if (prefix) {
          if (!/^[0-9a-f]+$/i.test(digits)) return match;
          const codePoint = parseInt(digits, 16);
          return codePoint <= 0x10ffff
            ? String.fromCodePoint(codePoint)
            : match;
        }
        if (!/^\d+$/.test(digits)) return match;
        const codePoint = parseInt(digits, 10);
        return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : match;
      },
    );
}

function hasVisibleText(text: string): boolean {
  // 先剥离真实 HTML 包装，再解码实体：&#60;br&#62; 解码出的 <br> 是字面正文，
  // 不能二次当作空白标签剥掉。
  const withoutHtmlSpacing = text
    .replace(LEADING_HTML_SPACING, '')
    .replace(TRAILING_HTML_SPACING, '')
    .trim();
  if (!withoutHtmlSpacing) return false;
  return Boolean(
    decodeEntitiesForVisibility(withoutHtmlSpacing)
      .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
      .trim(),
  );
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
