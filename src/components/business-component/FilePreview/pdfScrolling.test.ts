import { afterEach, expect, it, vi } from 'vitest';
import { improvePdfScrolling } from './pdfScrolling';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('快速翻页优先绘制可见页，取消离屏渲染，销毁后不再回调', async () => {
  let nextFrame: FrameRequestCallback | undefined;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    nextFrame = callback;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    {} as any,
  );
  const wrapper = document.createElement('div');
  const wrapperMain = document.createElement('div');
  wrapper.appendChild(wrapperMain);
  Object.defineProperty(wrapper, 'clientHeight', { value: 600 });
  const onRendered = vi.fn();
  const onError = vi.fn();
  const tasks: Array<{
    cancel: ReturnType<typeof vi.fn>;
    resolve: () => void;
  }> = [];
  const pdfPage = {
    getViewport: ({ scale }: { scale: number }) => ({
      width: 500 * scale,
      height: 700 * scale,
    }),
    render: () => {
      let resolve!: () => void;
      const promise = new Promise<void>((done) => {
        resolve = done;
      });
      const task = { cancel: vi.fn(), resolve };
      tasks.push(task);
      return { promise, cancel: task.cancel };
    },
  };
  const getPage = vi.fn().mockResolvedValue(pdfPage);
  const originalDestroy = vi.fn();
  const previewer = {
    wrapper,
    wrapperMain,
    options: { onRendered, onError },
    onScroll: Object.assign(vi.fn(), { cancel: vi.fn() }),
    totalItems: 20,
    pageWidth: 500,
    pageHeight: 700,
    pdfDocument: { getPage },
    destroy: originalDestroy,
    renderList: vi.fn(),
  };
  improvePdfScrolling(previewer);
  previewer.renderList();
  nextFrame!(0);
  await Promise.resolve();
  expect(getPage.mock.calls.map(([id]) => id)).toEqual([1, 2]);
  expect(wrapperMain.children).toHaveLength(3);

  wrapper.scrollTop = 7100;
  wrapper.dispatchEvent(new Event('scroll'));
  nextFrame!(0);
  expect(tasks[0].cancel).toHaveBeenCalledOnce();
  expect(tasks[1].cancel).toHaveBeenCalledOnce();
  tasks[0].resolve();
  tasks[1].resolve();
  await vi.waitFor(() => expect(getPage).toHaveBeenCalledWith(11));
  expect(onRendered).not.toHaveBeenCalled();

  previewer.destroy();
  expect(originalDestroy).toHaveBeenCalledOnce();
  tasks.slice(2).forEach((task) => task.resolve());
  await Promise.resolve();
  expect(onRendered).not.toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
});

it('面板宽度变化重建后，按页内相对位置恢复 PDF 阅读位置', () => {
  let nextFrame!: FrameRequestCallback;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    nextFrame = callback;
    return 1;
  });
  const wrapper = document.createElement('div');
  const wrapperMain = document.createElement('div');
  wrapper.appendChild(wrapperMain);
  Object.defineProperty(wrapper, 'clientHeight', { value: 600 });
  const previewer = {
    wrapper,
    wrapperMain,
    options: {},
    onScroll: vi.fn(),
    totalItems: 20,
    pageWidth: 500,
    pageHeight: 700,
    pdfDocument: { getPage: vi.fn(() => new Promise(() => {})) },
    destroy: vi.fn(),
    renderList: vi.fn(),
  };
  improvePdfScrolling(previewer, { top: 2020, pageHeight: 1000 });
  expect(wrapper.dataset.previewResizeScroll).toBe('pending');
  previewer.renderList();
  nextFrame(0);
  expect(wrapper.dataset.previewResizeScroll).toBe('restored');
  expect(wrapper.scrollTop).toBe(1420);
  expect(previewer.pdfDocument.getPage).toHaveBeenCalledWith(3);
});
