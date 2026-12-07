const SCOPE_ATTR = 'data-repo-app-scope';

/** 只为 Univer 自己的 body 级弹层容器补资料库作用域。 */
export function scopeUniverOverlayRoot(container: HTMLElement): {
  dispose(): void;
} {
  if (!container.closest(`[${SCOPE_ATTR}]`)) return { dispose() {} };

  const marked = new Map<
    HTMLElement,
    { minHeight: string; background: string }
  >();
  const mark = (element: Element | null) => {
    if (
      !(element instanceof HTMLElement) ||
      element.parentElement !== document.body
    )
      return;
    if (
      element.hasAttribute(SCOPE_ATTR) ||
      !element.querySelector(':scope > .univer-popup')
    )
      return;

    marked.set(element, {
      minHeight: element.style.minHeight,
      background: element.style.background,
    });
    element.setAttribute(SCOPE_ATTR, '');
    element.style.minHeight = '0';
    element.style.background = 'transparent';
  };

  const scan = () => {
    for (const element of Array.from(document.body.children)) mark(element);
  };
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of Array.from(record.addedNodes)) {
        if (!(node instanceof Element)) continue;
        // 容器和弹层可能分两次挂载；只处理实际包含 Univer 弹层的 body 子节点。
        let root: Element | null = node;
        while (root && root.parentElement !== document.body)
          root = root.parentElement;
        mark(root);
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  scan();

  return {
    dispose() {
      observer.disconnect();
      for (const [element, previous] of marked) {
        element.removeAttribute(SCOPE_ATTR);
        element.style.minHeight = previous.minHeight;
        element.style.background = previous.background;
      }
      marked.clear();
    },
  };
}
