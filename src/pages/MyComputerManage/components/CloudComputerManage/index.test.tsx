import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CloudComputerManage from './index';

vi.mock('./index.less', () => ({ default: {} }));
const { openBusinessRouteWindow } = vi.hoisted(() => ({
  openBusinessRouteWindow: vi.fn(),
}));
vi.mock('@/utils/hostBridge/openBusinessRouteWindow', () => ({
  openBusinessRouteWindow,
}));
vi.mock('@/components/base/SvgIcon', () => ({ default: () => null }));
vi.mock('@/components/custom/Loading', () => ({
  default: () => <div>PC.Common.Global.loading</div>,
}));
vi.mock('@/components/business-component/FilePreview', () => ({
  default: ({ content, src, fileType }: any) => (
    <div data-testid="file-preview">{`${content ?? src}|${fileType}`}</div>
  ),
}));

const {
  getMyComputers,
  getSandboxFileConfig,
  getSandboxResources,
  listSandboxFiles,
  uploadSandboxFiles,
  deleteSandboxFiles,
  getSandboxFileDownloadUrl,
  getSandboxFileStaticUrl,
  copySandboxFiles,
  createSandboxDirectory,
  renameSandboxFile,
  moveSandboxFiles,
} = vi.hoisted(() => ({
  getMyComputers: vi.fn(),
  getSandboxFileConfig: vi.fn(),
  getSandboxResources: vi.fn(),
  listSandboxFiles: vi.fn(),
  uploadSandboxFiles: vi.fn(),
  deleteSandboxFiles: vi.fn(),
  getSandboxFileDownloadUrl: vi.fn(),
  getSandboxFileStaticUrl: vi.fn(),
  copySandboxFiles: vi.fn(),
  createSandboxDirectory: vi.fn(),
  renameSandboxFile: vi.fn(),
  moveSandboxFiles: vi.fn(),
}));

vi.mock('@/services/sandboxResources', () => ({
  getMyComputers,
  getSandboxFileConfig,
  getSandboxResources,
  listSandboxFiles,
  uploadSandboxFiles,
  deleteSandboxFiles,
  getSandboxFileDownloadUrl,
  getSandboxFileStaticUrl,
  copySandboxFiles,
  createSandboxDirectory,
  renameSandboxFile,
  moveSandboxFiles,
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

const previewResponse = (
  body: { text?: string; blob?: Blob },
  contentType: string,
) => ({
  ok: true,
  headers: {
    get: (name: string) =>
      name.toLowerCase() === 'content-type' ? contentType : null,
  },
  text: () => Promise.resolve(body.text ?? ''),
  blob: () => Promise.resolve(body.blob ?? new Blob()),
});

beforeEach(() => {
  getMyComputers.mockReset().mockResolvedValue({
    code: '0000',
    data: [
      cloudComputer,
      personalComputer,
      { ...cloudComputer, sandboxId: 12, name: '离线云电脑', online: false },
    ],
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
  getSandboxFileStaticUrl
    .mockReset()
    .mockImplementation(
      (_sandboxId: number, path: string) =>
        `/api/sandbox-files/static/11/${path}`,
    );
  copySandboxFiles.mockReset().mockResolvedValue({
    code: '0000',
    data: {
      results: [{ path: 'brief.md', success: true }],
      succeeded: 1,
      failed: 0,
    },
  });
  createSandboxDirectory.mockReset().mockResolvedValue({ code: '0000' });
  renameSandboxFile.mockReset().mockResolvedValue({ code: '0000' });
  moveSandboxFiles.mockReset().mockResolvedValue({
    code: '0000',
    data: {
      results: [{ path: '.copy-tmp/x/brief.md', success: true }],
      succeeded: 1,
      failed: 0,
    },
  });
});

afterEach(cleanup);

it('仅展示云电脑，自动选中并加载当前目录列表', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});

  expect(screen.getAllByText('云电脑-Win11').length).toBeGreaterThan(0);
  expect(screen.queryByText('个人电脑')).not.toBeInTheDocument();
  expect(screen.queryByText('离线云电脑')).not.toBeInTheDocument();
  expect(listSandboxFiles).toHaveBeenCalledWith({
    sandboxId: 11,
    path: undefined,
    type: undefined,
  });
  expect(screen.getByText('docs')).toBeInTheDocument();
  expect(screen.getByText('brief.md')).toBeInTheDocument();
});

it('点击关联会话主题在新页签打开对应会话，不进入文件夹', async () => {
  openBusinessRouteWindow.mockReset();
  listSandboxFiles.mockResolvedValue({
    ...listResponse,
    data: {
      ...listResponse.data,
      entries: [
        {
          ...folder,
          name: '1475021',
          path: '1475021',
          conversation: { id: 1475021, agentId: 57, topic: '天气查询' },
        },
        folder,
      ],
    },
  });
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});
  expect(
    screen.getAllByText('PC.Pages.CloudComputerManage.itemCount:2'),
  ).toHaveLength(2);

  const link = screen.getByText('天气查询');
  fireEvent.keyDown(link, { key: 'Enter' });
  fireEvent.click(link);
  await act(async () => {});
  expect(openBusinessRouteWindow).toHaveBeenCalledWith('/home/chat/1475021/57');
  expect(listSandboxFiles).toHaveBeenCalledTimes(1);
});

it('已有云电脑和资源缓存时不再重复查询列表和资源', async () => {
  render(
    <CloudComputerManage
      onBack={vi.fn()}
      cacheReady
      cachedComputers={[cloudComputer]}
      cachedResources={{
        11: {
          alive: true,
          disk: {
            totalBytes: 100,
            usedBytes: 40,
            availableBytes: 60,
            usedPercent: 40,
            provisionedBytes: null,
            source: 'volume',
            sampledAt: '',
          },
        },
      }}
    />,
  );
  await act(async () => {});
  expect(getMyComputers).not.toHaveBeenCalled();
  expect(getSandboxResources).not.toHaveBeenCalled();
  expect(listSandboxFiles).toHaveBeenCalledWith({
    sandboxId: 11,
    path: undefined,
    type: undefined,
  });
  expect(screen.getAllByText('云电脑-Win11').length).toBeGreaterThan(0);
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

it('右键文件阻止默认菜单，仅展示重命名与复制', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});
  const target = screen.getByText('brief.md');
  const event = createEvent.contextMenu(target, {
    clientX: 100,
    clientY: 100,
  });
  fireEvent(target, event);
  expect(event.defaultPrevented).toBe(true);
  expect(
    screen.getByText('PC.Pages.CloudComputerManage.contextRename'),
  ).toBeInTheDocument();
  expect(
    screen.getByText('PC.Pages.CloudComputerManage.contextCopy'),
  ).toBeInTheDocument();
  expect(
    screen.queryByText('PC.Pages.CloudComputerManage.contextNewFolder'),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText('PC.Pages.CloudComputerManage.contextPaste'),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText('PC.Pages.CloudComputerManage.contextDelete'),
  ).toBeInTheDocument();
  expect(screen.getByText('下载')).toBeInTheDocument();

  fireEvent.click(screen.getByText('PC.Pages.CloudComputerManage.contextCopy'));
  expect(copySandboxFiles).not.toHaveBeenCalled();

  fireEvent.contextMenu(screen.getByText('docs'), {
    clientX: 100,
    clientY: 100,
  });
  fireEvent.click(
    screen.getByText('PC.Pages.CloudComputerManage.contextPaste'),
  );
  await waitFor(() =>
    expect(copySandboxFiles).toHaveBeenCalledWith({
      sandboxId: 11,
      paths: ['brief.md'],
      destDir: 'docs',
      conflictPolicy: 'rename',
    }),
  );
  await waitFor(() =>
    expect(listSandboxFiles).toHaveBeenLastCalledWith({
      sandboxId: 11,
      path: 'docs',
      type: undefined,
    }),
  );
  expect(listSandboxFiles).toHaveBeenCalledTimes(2);

  // 粘贴成功后清空复制内容，再次右键文件夹不再显示粘贴项目
  const folderRows = screen.getAllByText('docs');
  fireEvent.contextMenu(folderRows[folderRows.length - 1], {
    clientX: 100,
    clientY: 100,
  });
  expect(
    screen.queryByText('PC.Pages.CloudComputerManage.contextPaste'),
  ).not.toBeInTheDocument();
});

it('右键文件夹支持新建目录，并按父目录创建', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});
  fireEvent.contextMenu(screen.getByText('docs'), {
    clientX: 100,
    clientY: 100,
  });
  fireEvent.click(
    screen.getByText('PC.Pages.CloudComputerManage.contextNewFolder'),
  );
  const input = await screen.findByPlaceholderText(
    'PC.Pages.CloudComputerManage.namePlaceholder',
  );
  await waitFor(() => expect(input).toHaveFocus());
  fireEvent.change(input, { target: { value: 'nested' } });
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: 'PC.Common.Global.confirm' }),
    );
  });
  await waitFor(() =>
    expect(createSandboxDirectory).toHaveBeenCalledWith({
      sandboxId: 11,
      parentPath: 'docs',
      name: 'nested',
    }),
  );
  await waitFor(() => expect(listSandboxFiles).toHaveBeenCalledTimes(2));
});

it('右键重命名行内输入，失焦时确认修改', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});
  fireEvent.contextMenu(screen.getByText('brief.md'), {
    clientX: 100,
    clientY: 100,
  });
  fireEvent.click(
    screen.getByText('PC.Pages.CloudComputerManage.contextRename'),
  );
  const input = await screen.findByDisplayValue('brief.md');
  expect(input.selectionStart).toBe(0);
  expect(input.selectionEnd).toBe(5);
  fireEvent.change(input, { target: { value: 'renamed.md' } });
  await act(async () => {
    fireEvent.blur(input);
  });
  await waitFor(() =>
    expect(renameSandboxFile).toHaveBeenCalledWith({
      sandboxId: 11,
      path: 'brief.md',
      newName: 'renamed.md',
    }),
  );
  await waitFor(() => expect(listSandboxFiles).toHaveBeenCalledTimes(2));
});

it('重命名按 Enter 确认，失败时还原文件名', async () => {
  renameSandboxFile.mockResolvedValueOnce({ code: '0001', message: 'fail' });
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});
  fireEvent.contextMenu(screen.getByText('brief.md'), {
    clientX: 100,
    clientY: 100,
  });
  fireEvent.click(
    screen.getByText('PC.Pages.CloudComputerManage.contextRename'),
  );
  const input = await screen.findByDisplayValue('brief.md');
  fireEvent.change(input, { target: { value: 'bad.md' } });
  await act(async () => {
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', charCode: 13 });
  });
  await waitFor(() =>
    expect(renameSandboxFile).toHaveBeenCalledWith({
      sandboxId: 11,
      path: 'brief.md',
      newName: 'bad.md',
    }),
  );
  await waitFor(() =>
    expect(screen.queryByDisplayValue('bad.md')).not.toBeInTheDocument(),
  );
  expect(screen.getByText('brief.md')).toBeInTheDocument();
});

it('粘贴过程中在目标文件夹名称后显示粘贴中提示', async () => {
  let resolveCopy!: (value: any) => void;
  copySandboxFiles.mockReturnValueOnce(
    new Promise((resolve) => {
      resolveCopy = resolve;
    }),
  );
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});
  fireEvent.contextMenu(screen.getByText('brief.md'), {
    clientX: 100,
    clientY: 100,
  });
  fireEvent.click(screen.getByText('PC.Pages.CloudComputerManage.contextCopy'));
  fireEvent.contextMenu(screen.getByText('docs'), {
    clientX: 100,
    clientY: 100,
  });
  fireEvent.click(
    screen.getByText('PC.Pages.CloudComputerManage.contextPaste'),
  );
  expect(
    await screen.findByText('PC.Pages.CloudComputerManage.pasting'),
  ).toBeInTheDocument();
  await act(async () => {
    resolveCopy({
      code: '0000',
      data: {
        results: [{ path: 'brief.md', success: true }],
        succeeded: 1,
        failed: 0,
      },
    });
  });
  await waitFor(() =>
    expect(
      screen.queryByText('PC.Pages.CloudComputerManage.pasting'),
    ).not.toBeInTheDocument(),
  );
});

it('拖动文件到文件夹调用移动接口', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});
  const dataTransfer = {
    setData: vi.fn(),
    effectAllowed: '',
    dropEffect: '',
  };
  const fileRow = screen
    .getByText('brief.md')
    .closest('[draggable="true"]') as HTMLElement;
  const folderRow = screen
    .getByText('docs')
    .closest('[draggable="true"]') as HTMLElement;
  fireEvent.dragStart(fileRow, { dataTransfer });
  fireEvent.dragOver(folderRow, { dataTransfer });
  fireEvent.drop(folderRow, { dataTransfer });
  await waitFor(() =>
    expect(moveSandboxFiles).toHaveBeenCalledWith({
      sandboxId: 11,
      paths: ['brief.md'],
      destDir: 'docs',
      conflictPolicy: 'rename',
    }),
  );
  await waitFor(() =>
    expect(listSandboxFiles).toHaveBeenLastCalledWith({
      sandboxId: 11,
      path: 'docs',
      type: undefined,
    }),
  );
  expect(listSandboxFiles).toHaveBeenCalledTimes(2);
});

it('点击文件打开在线预览，文本文件展示内容', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(previewResponse({ text: '# preview' }, 'text/markdown'));
  vi.stubGlobal('fetch', fetchMock);
  try {
    render(<CloudComputerManage onBack={vi.fn()} />);
    await act(async () => {});
    fireEvent.click(screen.getByText('brief.md'));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/sandbox-files/static/11/brief.md',
        expect.objectContaining({ credentials: expect.any(String) }),
      ),
    );
    expect(await screen.findByText('# preview|markdown')).toBeInTheDocument();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('点击图片会带登录态拉取静态文件并交给预览组件', async () => {
  const imageFile = {
    ...file,
    name: 'image.png',
    path: 'image.png',
    extension: 'png',
    mimeType: 'image/png',
  };
  listSandboxFiles.mockResolvedValue({
    code: '0000',
    data: {
      ...listResponse.data,
      entries: [imageFile],
      counts: { total: 1, dirs: 0, files: 1 },
      returned: 1,
    },
  });
  const imageBlob = new Blob(['png'], { type: 'image/png' });
  const fetchMock = vi
    .fn()
    .mockResolvedValue(previewResponse({ blob: imageBlob }, 'image/png'));
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const createObjectURL = vi.fn(() => 'blob:preview-image');
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  try {
    render(<CloudComputerManage onBack={vi.fn()} />);
    await act(async () => {});
    fireEvent.click(screen.getByText('image.png'));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/sandbox-files/static/11/image.png',
        expect.objectContaining({ credentials: expect.any(String) }),
      ),
    );
    expect(
      await screen.findByText('blob:preview-image|image'),
    ).toBeInTheDocument();
    expect(createObjectURL).toHaveBeenCalled();
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.unstubAllGlobals();
  }
});

it('点击 JSON 文件按文本预览，不因 application/json 误判为未登录', async () => {
  const jsonFile = {
    ...file,
    name: 'package.json',
    path: 'package.json',
    extension: 'json',
    mimeType: 'application/json',
  };
  listSandboxFiles.mockResolvedValue({
    code: '0000',
    data: {
      ...listResponse.data,
      entries: [jsonFile],
      counts: { total: 1, dirs: 0, files: 1 },
      returned: 1,
    },
  });
  const fetchMock = vi
    .fn()
    .mockResolvedValue(
      previewResponse({ text: '{"name":"demo"}' }, 'application/json'),
    );
  vi.stubGlobal('fetch', fetchMock);
  try {
    render(<CloudComputerManage onBack={vi.fn()} />);
    await act(async () => {});
    fireEvent.click(screen.getByText('package.json'));
    expect(await screen.findByText('{"name":"demo"}|text')).toBeInTheDocument();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('heic 等不支持预览的图片不拉取文件，直接提示不支持预览', async () => {
  const heicFile = {
    ...file,
    name: '测试heic.heic',
    path: '测试heic.heic',
    extension: 'heic',
    mimeType: 'image/heic',
  };
  listSandboxFiles.mockResolvedValue({
    code: '0000',
    data: {
      ...listResponse.data,
      entries: [heicFile],
      counts: { total: 1, dirs: 0, files: 1 },
      returned: 1,
    },
  });
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  try {
    render(<CloudComputerManage onBack={vi.fn()} />);
    await act(async () => {});
    fireEvent.click(screen.getByText('测试heic.heic'));
    expect(
      screen.getByText('PC.Pages.CloudComputerManage.previewUnsupported'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('file-preview')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('doc、xls、ppt 旧格式提示不支持预览而非预览失败', async () => {
  const legacyFiles = [
    {
      ...file,
      name: 'legacy.doc',
      path: 'legacy.doc',
      extension: 'doc',
      mimeType: 'application/msword',
    },
    {
      ...file,
      name: 'legacy.xls',
      path: 'legacy.xls',
      extension: 'xls',
      mimeType: 'application/vnd.ms-excel',
    },
    {
      ...file,
      name: 'legacy.ppt',
      path: 'legacy.ppt',
      extension: 'ppt',
      mimeType: 'application/vnd.ms-powerpoint',
    },
  ];
  listSandboxFiles.mockResolvedValue({
    code: '0000',
    data: {
      ...listResponse.data,
      entries: legacyFiles,
      counts: { total: 3, dirs: 0, files: 3 },
      returned: 3,
    },
  });
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});

  for (const legacy of legacyFiles) {
    fireEvent.click(screen.getByText(legacy.name));
    expect(
      screen.getByText('PC.Pages.CloudComputerManage.previewUnsupported'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('file-preview')).not.toBeInTheDocument();
  }
});

it('点击 .ts 文件按文本源码预览，不因 video/mp2t 误判为视频', async () => {
  const tsFile = {
    ...file,
    name: 'types.ts',
    path: 'types.ts',
    extension: 'ts',
    mimeType: 'video/mp2t',
  };
  listSandboxFiles.mockResolvedValue({
    code: '0000',
    data: {
      ...listResponse.data,
      entries: [tsFile],
      counts: { total: 1, dirs: 0, files: 1 },
      returned: 1,
    },
  });
  const fetchMock = vi
    .fn()
    .mockResolvedValue(previewResponse({ text: 'const a = 1;' }, 'text/plain'));
  vi.stubGlobal('fetch', fetchMock);
  try {
    render(<CloudComputerManage onBack={vi.fn()} />);
    await act(async () => {});
    fireEvent.click(screen.getByText('types.ts'));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/sandbox-files/static/11/types.ts',
        expect.objectContaining({ credentials: expect.any(String) }),
      ),
    );
    expect(await screen.findByText('const a = 1;|text')).toBeInTheDocument();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('Dockerfile 与 .mjs 等源码扩展名按文本预览', async () => {
  const dockerfile = {
    ...file,
    name: 'Dockerfile',
    path: 'Dockerfile',
    extension: null,
    mimeType: 'application/octet-stream',
  };
  const mjsFile = {
    ...file,
    name: 'index.mjs',
    path: 'index.mjs',
    extension: 'mjs',
    mimeType: 'application/javascript',
  };
  listSandboxFiles.mockResolvedValue({
    code: '0000',
    data: {
      ...listResponse.data,
      entries: [dockerfile, mjsFile],
      counts: { total: 2, dirs: 0, files: 2 },
      returned: 2,
    },
  });
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(previewResponse({ text: 'FROM node' }, 'text/plain'))
    .mockResolvedValueOnce(
      previewResponse({ text: 'export {}' }, 'text/javascript'),
    );
  vi.stubGlobal('fetch', fetchMock);
  try {
    render(<CloudComputerManage onBack={vi.fn()} />);
    await act(async () => {});
    fireEvent.click(screen.getByText('Dockerfile'));
    expect(await screen.findByText('FROM node|text')).toBeInTheDocument();
    fireEvent.click(screen.getByText('index.mjs'));
    expect(await screen.findByText('export {}|text')).toBeInTheDocument();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('文件夹空白区域右键显示新建文件夹菜单', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});
  const header = screen.getByText('PC.Pages.CloudComputerManage.columnName');
  fireEvent.contextMenu(header, { clientX: 100, clientY: 100 });
  expect(
    screen.getByText('PC.Pages.CloudComputerManage.contextNewFolder'),
  ).toBeInTheDocument();
  expect(
    screen.queryByText('PC.Pages.CloudComputerManage.contextRename'),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText('PC.Pages.CloudComputerManage.contextCopy'),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText('PC.Pages.CloudComputerManage.contextUpload'),
  ).toBeInTheDocument();
});

it('空白区域拖拽框选多个条目，右键显示批量菜单并可多选移动', async () => {
  const archiveFolder = {
    ...folder,
    name: 'archive',
    path: 'archive',
  };
  listSandboxFiles.mockResolvedValue({
    code: '0000',
    data: {
      ...listResponse.data,
      entries: [folder, file, archiveFolder],
      counts: { total: 3, dirs: 2, files: 1 },
      returned: 3,
    },
  });
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});

  const rows = Array.from(
    document.querySelectorAll<HTMLElement>('[data-entry-path]'),
  );
  rows.forEach((row, index) => {
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      right: 200,
      top: index * 50,
      bottom: index * 50 + 40,
      width: 200,
      height: 40,
      x: 0,
      y: index * 50,
      toJSON: () => ({}),
    } as DOMRect);
  });

  const fileList = document.querySelector('[data-file-list]');
  expect(fileList).toBeTruthy();
  fireEvent.mouseDown(fileList as HTMLElement, {
    button: 0,
    clientX: 0,
    clientY: 0,
  });
  await act(async () => {
    fireEvent.mouseMove(window, { clientX: 100, clientY: 70 });
    fireEvent.mouseUp(window);
  });

  // 框选到 docs 与 brief.md（不含 archive），右键显示多选菜单
  fireEvent.contextMenu(screen.getByText('docs'), {
    clientX: 100,
    clientY: 100,
  });
  expect(
    screen.getAllByText('PC.Pages.CloudComputerManage.contextDelete').length,
  ).toBeGreaterThan(0);
  expect(
    screen.queryByText('PC.Pages.CloudComputerManage.contextRename'),
  ).not.toBeInTheDocument();

  // 多选拖拽到未选中的 archive 文件夹
  const dataTransfer = {
    setData: vi.fn(),
    setDragImage: vi.fn(),
    effectAllowed: '',
    dropEffect: '',
  };
  const docsRow = screen
    .getByText('docs')
    .closest('[data-entry-path]') as HTMLElement;
  const archiveRow = screen
    .getByText('archive')
    .closest('[data-entry-path]') as HTMLElement;
  fireEvent.dragStart(docsRow, { dataTransfer });
  expect(dataTransfer.setDragImage).toHaveBeenCalledTimes(1);
  fireEvent.dragOver(archiveRow, { dataTransfer });
  fireEvent.drop(archiveRow, { dataTransfer });
  await waitFor(() =>
    expect(moveSandboxFiles).toHaveBeenCalledWith({
      sandboxId: 11,
      paths: ['docs', 'brief.md'],
      destDir: 'archive',
      conflictPolicy: 'rename',
    }),
  );
});

it('文件夹右键菜单上传文件时上传到该文件夹', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});
  fireEvent.contextMenu(screen.getByText('docs'), {
    clientX: 100,
    clientY: 100,
  });
  const uploadItem = screen.getByText(
    'PC.Pages.CloudComputerManage.contextUpload',
  );
  const input = document.querySelector(
    'input[type="file"]',
  ) as HTMLInputElement;
  const clickSpy = vi.spyOn(input, 'click').mockImplementation(() => {});
  fireEvent.click(uploadItem);
  expect(clickSpy).toHaveBeenCalled();
  const file = new File(['hello'], 'menu.txt', { type: 'text/plain' });
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() =>
    expect(uploadSandboxFiles).toHaveBeenCalledWith({
      sandboxId: 11,
      path: 'docs',
      relativePaths: ['menu.txt'],
      files: [file],
    }),
  );
  await waitFor(() =>
    expect(listSandboxFiles).toHaveBeenLastCalledWith({
      sandboxId: 11,
      path: 'docs',
      type: undefined,
    }),
  );
  clickSpy.mockRestore();
});

it('列表数据量较大时启用虚拟滚动，不一次性渲染全部行', async () => {
  const entries = Array.from({ length: 200 }, (_, index) => ({
    ...file,
    name: `file-${index}.txt`,
    path: `file-${index}.txt`,
    extension: 'txt',
  }));
  listSandboxFiles.mockResolvedValue({
    code: '0000',
    data: {
      ...listResponse.data,
      entries,
      counts: { total: 200, dirs: 0, files: 200 },
      returned: 200,
    },
  });
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});
  const renderedRows = document.querySelectorAll('[data-entry-path]');
  expect(renderedRows.length).toBeGreaterThan(0);
  expect(renderedRows.length).toBeLessThan(80);
  expect(screen.getByText('file-0.txt')).toBeInTheDocument();
  expect(screen.queryByText('file-199.txt')).not.toBeInTheDocument();
});

it('切换筛选 tab 时展示加载中并携带类型重新请求列表', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});
  let resolveList!: (value: any) => void;
  listSandboxFiles.mockReturnValueOnce(
    new Promise((resolve) => {
      resolveList = resolve;
    }),
  );

  fireEvent.click(screen.getByText('PC.Pages.CloudComputerManage.filterDirs'));
  expect(screen.getByText('PC.Common.Global.loading')).toBeInTheDocument();
  expect(listSandboxFiles).toHaveBeenLastCalledWith({
    sandboxId: 11,
    path: undefined,
    type: 'dir',
  });

  await act(async () => {
    resolveList(listResponse);
  });
  await waitFor(() =>
    expect(
      screen.queryByText('PC.Common.Global.loading'),
    ).not.toBeInTheDocument(),
  );
});

it('表头全选与行勾选可切换选中状态，且不会打开文件', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});

  const selectAll = screen.getByRole('checkbox', {
    name: 'PC.Pages.CloudComputerManage.selectAll',
  });
  const folderCheckbox = screen.getByRole('checkbox', {
    name: 'PC.Pages.CloudComputerManage.selectItem:docs',
  });
  const fileCheckbox = screen.getByRole('checkbox', {
    name: 'PC.Pages.CloudComputerManage.selectItem:brief.md',
  });

  fireEvent.click(selectAll);
  expect(folderCheckbox).toBeChecked();
  expect(fileCheckbox).toBeChecked();
  expect(selectAll).toBeChecked();

  fireEvent.click(selectAll);
  expect(folderCheckbox).not.toBeChecked();
  expect(fileCheckbox).not.toBeChecked();

  fireEvent.click(fileCheckbox);
  expect(fileCheckbox).toBeChecked();
  expect(folderCheckbox).not.toBeChecked();
  expect(selectAll).not.toBeChecked();
  expect(selectAll).toBePartiallyChecked();
  expect(screen.queryByTestId('file-preview')).not.toBeInTheDocument();

  // 点表头文字不应清掉已勾选项
  fireEvent.mouseDown(
    screen.getByText('PC.Pages.CloudComputerManage.columnName'),
    { button: 0, clientX: 80, clientY: 10 },
  );
  fireEvent.mouseUp(window);
  expect(fileCheckbox).toBeChecked();
  expect(folderCheckbox).not.toBeChecked();
  expect(selectAll).toBePartiallyChecked();

  // 点列表空白处也不应清掉已勾选项
  const fileList = document.querySelector('[data-file-list]');
  expect(fileList).toBeTruthy();
  fireEvent.mouseDown(fileList as HTMLElement, {
    button: 0,
    clientX: 20,
    clientY: 200,
  });
  fireEvent.mouseUp(window);
  expect(fileCheckbox).toBeChecked();
  expect(folderCheckbox).not.toBeChecked();
  expect(selectAll).toBePartiallyChecked();
});

it('勾选后在列表下方显示删除栏，确认后走批量删除', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});

  expect(
    document.querySelector('[data-selection-footer]'),
  ).not.toBeInTheDocument();

  fireEvent.click(
    screen.getByRole('checkbox', {
      name: 'PC.Pages.CloudComputerManage.selectItem:brief.md',
    }),
  );
  expect(document.querySelector('[data-selection-footer]')).toBeInTheDocument();
  expect(
    screen.getByText('PC.Pages.CloudComputerManage.selectedCount:1'),
  ).toBeInTheDocument();

  const footer = document.querySelector(
    '[data-selection-footer]',
  ) as HTMLElement;
  fireEvent.click(footer.querySelector('button') as HTMLButtonElement);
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

it('勾选多项后删除其中一项，底部已选数量同步减少', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});

  fireEvent.click(
    screen.getByRole('checkbox', {
      name: 'PC.Pages.CloudComputerManage.selectItem:docs',
    }),
  );
  fireEvent.click(
    screen.getByRole('checkbox', {
      name: 'PC.Pages.CloudComputerManage.selectItem:brief.md',
    }),
  );
  expect(
    screen.getByText('PC.Pages.CloudComputerManage.selectedCount:2'),
  ).toBeInTheDocument();

  listSandboxFiles.mockResolvedValueOnce({
    ...listResponse,
    data: {
      ...listResponse.data,
      entries: [folder],
      counts: { total: 1, dirs: 1, files: 0 },
      returned: 1,
    },
  });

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
  await waitFor(() =>
    expect(screen.queryByText('brief.md')).not.toBeInTheDocument(),
  );
  expect(
    screen.getByText('PC.Pages.CloudComputerManage.selectedCount:1'),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('checkbox', {
      name: 'PC.Pages.CloudComputerManage.selectItem:docs',
    }),
  ).toBeChecked();
});

it('再次点击当前云电脑仍会刷新并展示数据，不出现空白', async () => {
  render(<CloudComputerManage onBack={vi.fn()} />);
  await act(async () => {});
  expect(listSandboxFiles).toHaveBeenCalledTimes(1);

  const computerButtons = screen.getAllByRole('button', {
    name: '云电脑-Win11',
  });
  fireEvent.click(computerButtons[0]);
  await waitFor(() => expect(listSandboxFiles).toHaveBeenCalledTimes(2));
  expect(screen.getByText('docs')).toBeInTheDocument();
  expect(screen.getByText('brief.md')).toBeInTheDocument();
});
