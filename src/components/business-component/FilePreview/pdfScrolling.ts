/** 适配 @js-preview/pdf 2.x 的虚拟页面，避免滚动时反复绘制大尺寸画布。 */
export function improvePdfScrolling(
  previewer: any,
  initialPosition?: { top: number; pageHeight: number },
) {
  const { wrapper, wrapperMain, options } = previewer;
  if (!wrapper || !wrapperMain || !previewer.onScroll) return;

  wrapper.removeEventListener('scroll', previewer.onScroll);
  previewer.onScroll.cancel?.();
  wrapper.style.overflowAnchor = 'none';
  // 尺寸变化时由 PDF 按页内比例恢复，避免外层按旧像素位置覆盖。
  if (initialPosition) wrapper.dataset.previewResizeScroll = 'pending';

  type Page = {
    canvas: HTMLCanvasElement;
    task?: { cancel: () => void; promise: Promise<unknown> };
    state: 'waiting' | 'loading' | 'done';
  };
  const pages = new Map<number, Page>();
  let disposed = false;
  let frame = 0;
  let running = 0;
  let rendered = false;
  let desired: number[] = [];
  let positionToRestore = initialPosition;

  async function renderPage(index: number, entry: Page) {
    try {
      const page = await previewer.pdfDocument.getPage(index);
      if (disposed || pages.get(index) !== entry) return;
      const base = page.getViewport({ scale: 1 });
      // 控制像素总量；高 DPI 屏幕仍保留最多 2 倍的显示分辨率。
      const scale = Math.min(
        window.devicePixelRatio || 1,
        2,
        Math.sqrt(4_000_000 / (previewer.pageWidth * previewer.pageHeight)),
      );
      const viewport = page.getViewport({
        scale: (previewer.pageWidth / base.width) * scale,
      });
      entry.canvas.width = Math.ceil(viewport.width);
      entry.canvas.height = Math.ceil(viewport.height);
      const context = entry.canvas.getContext('2d');
      if (!context) throw new Error('PDF canvas context is unavailable');
      entry.task = page.render({ canvasContext: context, viewport });
      await entry.task!.promise;
      if (disposed || pages.get(index) !== entry) return;
      entry.state = 'done';
      if (!rendered) {
        rendered = true;
        options.onRendered?.();
      }
    } catch (error: any) {
      if (
        !disposed &&
        pages.get(index) === entry &&
        error?.name !== 'RenderingCancelledException'
      ) {
        options.onError?.(error);
      }
    } finally {
      running -= 1;
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      pump();
    }
  }

  function pump() {
    if (disposed) return;
    while (running < 2) {
      const index = desired.find((id) => pages.get(id)?.state === 'waiting');
      if (index === undefined) return;
      const entry = pages.get(index)!;
      entry.state = 'loading';
      running += 1;
      void renderPage(index, entry);
    }
  }

  const update = () => {
    frame = 0;
    if (disposed || !previewer.totalItems || !previewer.pageHeight) return;
    const gap = options.gap || 10;
    const padding = parseFloat(getComputedStyle(wrapperMain).paddingTop) || 0;
    const stride = previewer.pageHeight + gap;
    if (positionToRestore) {
      wrapper.scrollTop =
        Math.min(positionToRestore.top, padding) +
        (Math.max(positionToRestore.top - padding, 0) * stride) /
          (positionToRestore.pageHeight + gap);
      positionToRestore = undefined;
      // 外层可能先观察到画布变更，后收到原生 scroll 事件；保留结果供外层认领。
      wrapper.dataset.previewResizeScroll = 'restored';
    }
    const first = Math.max(
      1,
      Math.floor(Math.max(wrapper.scrollTop - padding, 0) / stride) + 1,
    );
    const last = Math.min(
      previewer.totalItems,
      Math.ceil((wrapper.scrollTop + wrapper.clientHeight - padding) / stride),
    );
    const start = Math.max(1, first - 2);
    const end = Math.min(previewer.totalItems, Math.max(first, last) + 2);
    for (const [index, entry] of pages) {
      if (index >= start && index <= end) continue;
      pages.delete(index);
      entry.task?.cancel();
      entry.canvas.remove();
    }
    desired = [];
    for (let index = first; index <= Math.max(first, last); index += 1)
      desired.push(index);
    for (let index = first + 1; index <= end; index += 1)
      if (!desired.includes(index)) desired.push(index);
    for (let index = first - 1; index >= start; index -= 1) desired.push(index);
    for (const index of desired) {
      if (pages.has(index)) continue;
      const canvas = document.createElement('canvas');
      canvas.dataset.id = String(index);
      Object.assign(canvas.style, {
        position: 'absolute',
        top: `${(index - 1) * stride + padding}px`,
        left: '50%',
        transform: 'translateX(-50%)',
        backgroundColor: '#fff',
        width: `${previewer.pageWidth}px`,
        height: `${previewer.pageHeight}px`,
      });
      wrapperMain.appendChild(canvas);
      pages.set(index, { canvas, state: 'waiting' });
    }
    pump();
  };
  const schedule = () => {
    if (!frame && !disposed) frame = requestAnimationFrame(update);
  };
  previewer.renderList = schedule;
  wrapper.addEventListener('scroll', schedule, { passive: true });
  const destroy = previewer.destroy.bind(previewer);
  previewer.destroy = () => {
    disposed = true;
    cancelAnimationFrame(frame);
    wrapper.removeEventListener('scroll', schedule);
    pages.forEach(({ task }) => task?.cancel());
    pages.clear();
    destroy();
  };
}
