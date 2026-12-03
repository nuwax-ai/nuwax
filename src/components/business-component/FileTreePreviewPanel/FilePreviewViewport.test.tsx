import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import FilePreviewViewport from './FilePreviewViewport';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
    {},
  ] as any);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(2000);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('正文晚于预览容器到达时仍恢复滚动位置，用户滚回顶部也会记忆', async () => {
  const onChange = vi.fn();
  const props = {
    identity: '383:readme.md:preview',
    active: true,
    position: { 'root:0': { top: 640, left: 20 } },
    onPositionChange: onChange,
  };
  const { rerender, getByTestId } = render(
    <FilePreviewViewport {...props}>{null}</FilePreviewViewport>,
  );
  rerender(
    <FilePreviewViewport {...props}>
      <div data-testid="body" />
    </FilePreviewViewport>,
  );
  await waitFor(() => expect(getByTestId('body').scrollTop).toBe(640));
  expect(getByTestId('body').scrollLeft).toBe(20);
  getByTestId('body').scrollTop = 0;
  fireEvent.scroll(getByTestId('body'));
  expect(onChange).toHaveBeenLastCalledWith({ 'root:0': { top: 0, left: 20 } });
});

it('隐藏页面的滚动归零不会擦掉阅读位置', () => {
  const onChange = vi.fn();
  const { rerender, getByTestId } = render(
    <FilePreviewViewport
      identity="383:file:preview"
      active
      onPositionChange={onChange}
    >
      <div data-testid="body" />
    </FilePreviewViewport>,
  );
  getByTestId('body').scrollTop = 480;
  fireEvent.scroll(getByTestId('body'));
  expect(onChange).toHaveBeenCalledOnce();
  rerender(
    <FilePreviewViewport
      identity="383:file:preview"
      active={false}
      onPositionChange={onChange}
    >
      <div data-testid="body" />
    </FilePreviewViewport>,
  );
  getByTestId('body').scrollTop = 0;
  fireEvent.scroll(getByTestId('body'));
  expect(onChange).toHaveBeenCalledOnce();
});

it('刷新替换正文滚动节点后仍停留在原位置', async () => {
  const onChange = vi.fn();
  const props = {
    identity: '383:file:preview',
    active: true,
    onPositionChange: onChange,
  };
  const { rerender, getByTestId } = render(
    <FilePreviewViewport {...props}>
      <div key="old" data-testid="body" />
    </FilePreviewViewport>,
  );
  getByTestId('body').scrollTop = 720;
  fireEvent.scroll(getByTestId('body'));
  rerender(
    <FilePreviewViewport {...props}>
      <div key="new" data-testid="body" />
    </FilePreviewViewport>,
  );
  await waitFor(() => expect(getByTestId('body').scrollTop).toBe(720));
});

it('滚动节点内部的画布变化不会把正在滚动的位置拉回旧值', async () => {
  const { getByTestId } = render(
    <FilePreviewViewport identity="pdf" active onPositionChange={vi.fn()}>
      <div data-testid="body">
        <canvas />
      </div>
    </FilePreviewViewport>,
  );
  const body = getByTestId('body');
  body.scrollTop = 300;
  fireEvent.scroll(body);
  // 浏览器产生新的 scroll 事件前，插件先替换了可见页画布。
  body.scrollTop = 650;
  body.replaceChildren(document.createElement('canvas'));
  await Promise.resolve();
  expect(body.scrollTop).toBe(650);
});

it('PDF 调整宽度时由预览器按缩放比例恢复位置，不覆盖为旧像素值', async () => {
  const onChange = vi.fn();
  const props = { identity: 'pdf', active: true, onPositionChange: onChange };
  const { getByTestId, rerender } = render(
    <FilePreviewViewport {...props}>
      <div key="old" data-testid="body" />
    </FilePreviewViewport>,
  );
  getByTestId('body').scrollTop = 500;
  fireEvent.scroll(getByTestId('body'));
  rerender(
    <FilePreviewViewport {...props}>
      <div key="new" data-testid="body" data-preview-resize-scroll="pending" />
    </FilePreviewViewport>,
  );
  await Promise.resolve();
  const body = getByTestId('body');
  expect(body.scrollTop).toBe(0);
  body.setAttribute('data-preview-resize-scroll', 'restored');
  body.scrollTop = 700;
  fireEvent.scroll(body);
  body.appendChild(document.createElement('canvas'));
  await Promise.resolve();
  expect(body.scrollTop).toBe(700);
  expect(onChange).toHaveBeenLastCalledWith({
    'root:0': { top: 700, left: 0 },
  });
});

it('PDF 完成比例恢复后，异步到达的滚动事件不会被旧位置抢先覆盖', async () => {
  const props = { identity: 'pdf', active: true, onPositionChange: vi.fn() };
  const { getByTestId, rerender } = render(
    <FilePreviewViewport {...props}>
      <div key="old" data-testid="body" />
    </FilePreviewViewport>,
  );
  getByTestId('body').scrollTop = 500;
  fireEvent.scroll(getByTestId('body'));

  rerender(
    <FilePreviewViewport {...props}>
      <div key="new" data-testid="body" data-preview-resize-scroll="pending" />
    </FilePreviewViewport>,
  );
  const body = getByTestId('body');
  // 真浏览器的 scroll 事件晚于 scrollTop 赋值及画布节点变更。
  body.scrollTop = 700;
  body.setAttribute('data-preview-resize-scroll', 'restored');
  body.appendChild(document.createElement('canvas'));
  await Promise.resolve();
  expect(body.scrollTop).toBe(700);
  expect(body.getAttribute('data-preview-resize-scroll')).toBe('restored');
  expect(props.onPositionChange).toHaveBeenLastCalledWith({
    'root:0': { top: 700, left: 0 },
  });
});

it('PDF 比例恢复与滚动事件完成后，重新监听同一节点也不会写回旧像素值', async () => {
  const onPositionChange = vi.fn();
  const view = (active: boolean) => (
    <FilePreviewViewport
      identity="pdf"
      active={active}
      position={{ 'root:0': { top: 500, left: 0 } }}
      onPositionChange={onPositionChange}
    >
      <div data-testid="body" data-preview-resize-scroll="pending" />
    </FilePreviewViewport>
  );
  const { getByTestId, rerender } = render(view(true));
  const body = getByTestId('body');
  body.appendChild(document.createElement('canvas'));
  await Promise.resolve();
  body.scrollTop = 700;
  body.setAttribute('data-preview-resize-scroll', 'restored');
  fireEvent.scroll(body);
  expect(onPositionChange).toHaveBeenLastCalledWith({
    'root:0': { top: 700, left: 0 },
  });

  // 另一次监听仍拿到旧缓存，但 PDF 并未重新创建滚动节点。
  rerender(view(false));
  rerender(view(true));
  body.appendChild(document.createElement('canvas'));
  await Promise.resolve();
  expect(getByTestId('body')).toBe(body);
  expect(body.scrollTop).toBe(700);
});

it('加载提示插入或移除导致节点路径变化时，保留同一滚动节点的当前位置', async () => {
  const onChange = vi.fn();
  const view = (loading: boolean, bodyKey = 'body') => (
    <FilePreviewViewport identity="pdf" active onPositionChange={onChange}>
      <div>
        {loading && <div key="loading">加载中</div>}
        <div key={bodyKey} data-testid="body" />
      </div>
    </FilePreviewViewport>
  );
  const { getByTestId, rerender } = render(view(false));
  const body = getByTestId('body');
  body.scrollTop = 500;
  fireEvent.scroll(body);
  body.scrollTop = 700;
  rerender(view(true));
  await Promise.resolve();
  expect(body.scrollTop).toBe(700);
  rerender(view(false));
  await Promise.resolve();
  expect(body.scrollTop).toBe(700);
  fireEvent.scroll(body);
  rerender(view(false, 'replacement'));
  await waitFor(() => expect(getByTestId('body').scrollTop).toBe(700));
});

it('同源 HTML iframe 的文档滚动可记录并在重新加载后恢复', () => {
  const onChange = vi.fn();
  const { container } = render(
    <FilePreviewViewport
      identity="383:file:preview"
      active
      onPositionChange={onChange}
    >
      <iframe title="HTML Preview" />
    </FilePreviewViewport>,
  );
  const frame = container.querySelector('iframe')!;
  const doc = frame.contentDocument!;
  Object.defineProperty(doc, 'scrollingElement', {
    configurable: true,
    value: doc.documentElement,
  });
  Object.defineProperty(doc.documentElement, 'clientHeight', {
    configurable: true,
    value: 200,
  });
  Object.defineProperty(doc.documentElement, 'scrollHeight', {
    configurable: true,
    value: 2000,
  });
  doc.documentElement.scrollTop = 900;
  fireEvent.scroll(doc);
  expect(onChange).toHaveBeenLastCalledWith({
    'frame0:': { top: 900, left: 0 },
  });
  doc.documentElement.scrollTop = 0;
  fireEvent.load(frame);
  expect(doc.documentElement.scrollTop).toBe(900);
});
