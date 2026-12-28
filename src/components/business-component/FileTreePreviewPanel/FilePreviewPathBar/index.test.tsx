import type { FileNode } from '@/types/interfaces/appDev';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FilePreviewPathBar from './index';

const copy = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@/utils/clipboard', () => ({ copyTextToClipboard: copy }));
vi.mock('@/services/i18nRuntime', () => ({ dict: (key: string) => key }));
vi.mock('./index.less', () => ({
  default: new Proxy({}, { get: (_, key) => String(key) }),
}));

afterEach(() => {
  cleanup();
  copy.mockClear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('文件预览路径复制', () => {
  it('复制未截断的相对路径，并提供文件名与目录操作', async () => {
    const fileNode = {
      id: 'workspace:project/src/long name/file.ts',
      relativePath: 'workspace:project/src/long name/file.ts',
      name: 'file.ts',
      type: 'file',
    } as FileNode;
    render(<FilePreviewPathBar fileNode={fileNode} />);
    expect(
      screen.getByTitle('project > src > long name > file.ts'),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'PC.Components.FilePreview.copyPath',
      }),
    );
    expect(copy).toHaveBeenLastCalledWith(
      'project/src/long name/file.ts',
      undefined,
      true,
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: 'PC.Components.FilePreview.copyOptions',
      }),
    );
    fireEvent.click(
      await screen.findByText('PC.Components.FilePreview.copyFileName'),
    );
    expect(copy).toHaveBeenLastCalledWith('file.ts', undefined, true);
    fireEvent.click(
      screen.getByRole('button', {
        name: 'PC.Components.FilePreview.copyOptions',
      }),
    );
    fireEvent.click(
      await screen.findByText('PC.Components.FilePreview.copyDirectory'),
    );
    expect(copy).toHaveBeenLastCalledWith(
      'project/src/long name',
      undefined,
      true,
    );
  });

  it('窄预览区切换为竖排后仍可切换，扩宽时恢复横排', () => {
    let width = 300;
    let notifyBar: (() => void) | undefined;
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(
      () => width,
    );
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private callback: ResizeObserverCallback) {}
        observe(target: Element) {
          if (target.classList.contains('pathBar')) {
            notifyBar = () =>
              this.callback([], this as unknown as ResizeObserver);
          }
        }
        unobserve() {}
        disconnect() {}
      },
    );
    const onChange = vi.fn();
    const fileNode = {
      id: 'notes.html',
      name: 'notes.html',
      type: 'file',
      content: '<p>hello</p>',
    } as FileNode;
    const { rerender } = render(
      <FilePreviewPathBar onViewFileTypeChange={onChange} />,
    );
    rerender(
      <FilePreviewPathBar
        fileNode={fileNode}
        onViewFileTypeChange={onChange}
      />,
    );
    expect(
      screen.getByRole('radiogroup').getAttribute('aria-orientation'),
    ).toBe('horizontal');
    expect(notifyBar).toBeDefined();
    width = 110;
    act(() => notifyBar?.());
    expect(
      screen.getByRole('radiogroup').getAttribute('aria-orientation'),
    ).toBe('vertical');
    fireEvent.click(screen.getByText('PC.Components.FilePathHeader.code'));
    expect(onChange).toHaveBeenCalledWith('code');
    width = 300;
    act(() => notifyBar?.());
    expect(
      screen.getByRole('radiogroup').getAttribute('aria-orientation'),
    ).toBe('horizontal');
  });

  it('根目录文件没有可复制的上级目录', async () => {
    render(
      <FilePreviewPathBar
        fileNode={{ id: 'a.txt', name: 'a.txt', type: 'file' } as FileNode}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: 'PC.Components.FilePreview.copyOptions',
      }),
    );
    expect(
      (
        await screen.findByText('PC.Components.FilePreview.copyDirectory')
      ).closest('[aria-disabled="true"]'),
    ).toBeTruthy();
  });
});
