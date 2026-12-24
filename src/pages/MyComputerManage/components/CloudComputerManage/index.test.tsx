import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CloudComputerManage from './index';

vi.mock('./index.less', () => ({ default: {} }));
vi.mock('@/components/base/SvgIcon', () => ({ default: () => null }));

const {
  getMyComputers,
  getSandboxFileConfig,
  getSandboxResources,
  listSandboxFiles,
  uploadSandboxFiles,
  deleteSandboxFiles,
  getSandboxFileDownloadUrl,
} = vi.hoisted(() => ({
  getMyComputers: vi.fn(),
  getSandboxFileConfig: vi.fn(),
  getSandboxResources: vi.fn(),
  listSandboxFiles: vi.fn(),
  uploadSandboxFiles: vi.fn(),
  deleteSandboxFiles: vi.fn(),
  getSandboxFileDownloadUrl: vi.fn(),
}));

vi.mock('@/services/sandboxResources', () => ({
  getMyComputers,
  getSandboxFileConfig,
  getSandboxResources,
  listSandboxFiles,
  uploadSandboxFiles,
  deleteSandboxFiles,
  getSandboxFileDownloadUrl,
}));

vi.mock('@/services/i18nRuntime', () => ({
  dict: (key: string, ...values: (string | number)[]) =>
    values.length ? `${key}:${values.join(',')}` : key,
}));

vi.mock('@/components/WorkspaceLayout', () => ({
  default: ({ children, leftSlot, rightSlot }: any) => (
    <div>
      <div data-testid="left-slot">{leftSlot}</div>
      <div data-testid="right-slot">{rightSlot}</div>
      {children}
    </div>
  ),
}));

const cloudComputer = {
  sandboxId: 11,
  name: '云电脑-Win11',
  scope: 'GLOBAL',
  online: true,
  description: '',
};
const personalComputer = {
  sandboxId: 22,
  name: '个人电脑',
  scope: 'USER',
  online: true,
  description: '',
};
const folder = {
  name: 'docs',
  path: 'docs',
  isDir: true,
  isSymlink: false,
  size: null,
  mtimeMs: 1700000000000,
  extension: null,
  mimeType: null,
  childCount: 2,
  isHidden: false,
  isProtected: false,
};
const file = {
  name: 'brief.md',
  path: 'brief.md',
  isDir: false,
  isSymlink: false,
  size: 2048,
  mtimeMs: 1700000000000,
  extension: 'md',
  mimeType: 'text/markdown',
  childCount: null,
  isHidden: false,
  isProtected: false,
};

const listResponse = {
  code: '0000',
  data: {
    path: '',
    entries: [folder, file],
    counts: { total: 2, dirs: 1, files: 1 },
    truncated: false,
    returned: 2,
    limit: 200,
    exists: true,
  },
};

beforeEach(() => {
  getMyComputers.mockReset().mockResolvedValue({
    code: '0000',
    data: [cloudComputer, personalComputer],
  });
  getSandboxFileConfig.mockReset().mockResolvedValue({
    code: '0000',
    data: {
      rootName: 'home',
      maxUploadBytes: 1024 * 1024,
      maxUploadCount: 2,
      maxDownloadBytes: 1024,
      conflictPolicy: 'reject',
      protectedEntries: [],
      listMaxEntries: 200,
    },
  });
  getSandboxResources.mockReset().mockResolvedValue({
    code: '0000',
    data: { disk: null },
  });
  listSandboxFiles.mockReset().mockResolvedValue(listResponse);
  uploadSandboxFiles.mockReset().mockResolvedValue({
    code: '0000',
    data: { results: [], succeeded: 1, failed: 0 },
  });
  deleteSandboxFiles.mockReset().mockResolvedValue({
    code: '0000',
    data: {
      results: [{ path: 'brief.md', success: true }],
      succeeded: 1,
      failed: 0,
    },
  });
  getSandboxFileDownloadUrl
    .mockReset()
    .mockReturnValue('/api/sandbox-files/download?sandboxId=11&path=docs');
});

afterEach(cleanup);

it('仅展示云电脑，自动选中并加载当前目录列表', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});

  expect(screen.getAllByText('云电脑-Win11').length).toBeGreaterThan(0);
  expect(screen.queryByText('个人电脑')).not.toBeInTheDocument();
  expect(listSandboxFiles).toHaveBeenCalledWith({
    sandboxId: 11,
    path: undefined,
    type: undefined,
  });
  expect(screen.getByText('docs')).toBeInTheDocument();
  expect(screen.getByText('brief.md')).toBeInTheDocument();
});

it('点击文件夹进入下一层目录', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});

  fireEvent.click(screen.getByText('docs'));
  await act(async () => {});
  expect(listSandboxFiles).toHaveBeenLastCalledWith({
    sandboxId: 11,
    path: 'docs',
    type: undefined,
  });
});

it('上传文件携带当前目录与 relativePaths，并校验大小上限', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});
  const input = document.querySelector(
    'input[type="file"]',
  ) as HTMLInputElement;

  const tooLarge = new File([new Uint8Array(1024 * 1024 + 1)], 'big.bin');
  fireEvent.change(input, { target: { files: [tooLarge] } });
  expect(uploadSandboxFiles).not.toHaveBeenCalled();

  const small = new File(['hello'], 'a.txt', { type: 'text/plain' });
  fireEvent.change(input, { target: { files: [small] } });
  await waitFor(() => expect(uploadSandboxFiles).toHaveBeenCalledTimes(1));
  expect(uploadSandboxFiles).toHaveBeenCalledWith({
    sandboxId: 11,
    path: '',
    relativePaths: ['a.txt'],
    files: [small],
  });
  await waitFor(() => expect(listSandboxFiles).toHaveBeenCalledTimes(2));
});

it('下载调用下载 URL 构造器', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});
  const clickSpy = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => {});
  const downloadButtons = screen.getAllByRole('img', { name: 'download' });
  expect(downloadButtons).toHaveLength(1);
  fireEvent.click(downloadButtons[0]);
  expect(getSandboxFileDownloadUrl).toHaveBeenCalledWith(11, 'brief.md');
  expect(clickSpy).toHaveBeenCalled();
  clickSpy.mockRestore();
});

it('删除确认后调用批量删除接口并刷新列表', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});
  fireEvent.click(screen.getAllByRole('img', { name: 'delete' })[1]);
  const okButton = await screen.findByRole('button', {
    name: 'PC.Common.Global.confirm',
  });
  await act(async () => {
    fireEvent.click(okButton);
  });
  await waitFor(() =>
    expect(deleteSandboxFiles).toHaveBeenCalledWith({
      sandboxId: 11,
      paths: ['brief.md'],
    }),
  );
  await waitFor(() => expect(listSandboxFiles).toHaveBeenCalledTimes(2));
});
