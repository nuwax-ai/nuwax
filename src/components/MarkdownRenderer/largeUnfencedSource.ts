/** 大段未标记的 JSX 会被当作 Markdown 解析，历史消息可能因此阻塞整个页面。 */
export function isLargeUnfencedJsxSource(text: string): boolean {
  if (text.length < 4000) return false;

  const lines = text.split('\n');
  if (lines.length < 60) return false;
  // 已有代码围栏的回答继续交给 Markdown；避免改变混排内容的展示。
  if (lines.some((line) => /^ {0,3}(?:`{3,}|~{3,})/.test(line))) {
    return false;
  }

  // 同时要求文件开头的 import、JSX 标签和代码结构，避免把普通长回答当源码。
  if (!lines.slice(0, 15).some((line) => /^\s*import\s/.test(line))) {
    return false;
  }
  let jsxLines = 0;
  let codeLines = 0;
  for (const line of lines) {
    if (/<\/?[A-Za-z][\w.:-]*(?:\s|\/?>)/.test(line)) jsxLines += 1;
    if (/\b(?:const|function|return|export|interface|type)\b/.test(line)) {
      codeLines += 1;
    }
    if (jsxLines >= 5 && codeLines >= 5) return true;
  }
  return false;
}
