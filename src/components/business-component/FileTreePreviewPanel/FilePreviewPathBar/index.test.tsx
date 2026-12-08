import type { FileNode } from '@/types/interfaces/appDev';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
