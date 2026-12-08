import { getMessageStyleRoot } from './hostRuntime';

/** 乾坤将子应用样式放在容器内；弹窗是新文档，必须单独带上作用域和样式。 */
export function prepareMessageMeetingStyles(
  target: Document,
  root: HTMLElement,
): void {
  // 主站样式会设置 html 最小宽度，独立会议窗口需要按自身视口缩放。
  target.documentElement.style.minWidth = '0';
  root.setAttribute('data-message-app-scope', '');
  const container = getMessageStyleRoot();
  if (!container) return;

  for (const node of container.querySelectorAll(
    'link[rel="stylesheet"], style',
  )) {
    const clone = node.cloneNode(true) as HTMLElement;
    if (clone.tagName === 'LINK') {
      const link = clone as HTMLLinkElement;
      const href = link.getAttribute('href');
      if (href) link.href = new URL(href, node.ownerDocument.baseURI).href;
      if (
        Array.from(target.head.querySelectorAll('link[rel="stylesheet"]')).some(
          (existing) => (existing as HTMLLinkElement).href === link.href,
        )
      )
        continue;
    }
    target.head.appendChild(clone);
  }
}
