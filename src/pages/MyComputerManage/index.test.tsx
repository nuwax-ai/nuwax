import eventBus from '@/utils/eventBus';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MyComputerManage from './index';

vi.mock('./index.less', () => ({ default: {} }));
vi.mock('./components/CloudComputerBanner/index.less', () => ({ default: {} }));
vi.mock('@/components/custom/Loading/index.less', () => ({ default: {} }));

const {
  fetchList,
  getMyComputers,
  getSandboxResources,
  locationRef,
  push,
  edition,
  cloudComputerFlag,
} = vi.hoisted(() => ({
  fetchList: vi.fn(),
  getMyComputers: vi.fn(),
  getSandboxResources: vi.fn(),
  locationRef: {
    current: { pathname: '/my-computer' } as {
      pathname: string;
      state?: { _t?: number };
    },
  },
  push: vi.fn(),
  edition: { workCommercialEdition: false },
  cloudComputerFlag: { enabled: false },
}));
vi.mock('./cloudComputerFlag', () => ({
  get ENABLE_CLOUD_COMPUTER() {
    return cloudComputerFlag.enabled;
  },
}));
vi.mock('umi', () => ({
  useLocation: () => locationRef.current,
  history: { push },
}));
vi.mock('@/hooks/useCommercialEdition', () => ({
  default: () => edition,
}));
vi.mock('@/components/WorkspaceLayout', () => ({
  default: ({ children, leftSlot, rightSlot, title }: any) => (
    <div>
      <h1>{title}</h1>
      <div data-testid="left-slot">{leftSlot}</div>
      <div data-testid="right-slot">{rightSlot}</div>
      {children}
    </div>
  ),
}));
vi.mock('./components/CloudComputerManage', () => ({
  default: ({ onBack }: any) => (
    <div>
      <span>cloud-view</span>
      <button type="button" onClick={onBack}>
        cloud-back
      </button>
    </div>
  ),
}));
vi.mock('./components/EditComputerModal', () => ({ default: () => null }));
vi.mock('@/utils/clipboard', () => ({ copyTextToClipboard: vi.fn() }));
vi.mock('@/services/i18nRuntime', () => ({ dict: (key: string) => key }));
vi.mock('@/services/systemManage', () => ({
  apiGetSandboxUserConfigList: fetchList,
  apiCreateSandboxUserConfig: vi.fn(),
  apiDeleteSandboxUserConfig: vi.fn(),
  apiToggleSandboxConfig: vi.fn(),
  apiUpdateSandboxUserConfig: vi.fn(),
}));
vi.mock('@/services/sandboxResources', () => ({
  getMyComputers,
  getSandboxResources,
}));

const online = {
  id: 999,
  name: '刚上线的电脑',
  description: '',
  online: true,
  isActive: true,
};
beforeEach(() => {
  locationRef.current = { pathname: '/my-computer' };
  fetchList.mockReset().mockResolvedValue({ code: '0000', data: [] });
  getMyComputers.mockReset().mockResolvedValue({ code: '0000', data: [] });
  getSandboxResources.mockReset().mockResolvedValue({
    code: '0000',
    data: { disk: null },
  });
  push.mockReset();
  edition.workCommercialEdition = false;
  cloudComputerFlag.enabled = false;
});
afterEach(cleanup);

it('左侧筛选展示各状态数量，云电脑管理入口已关闭', async () => {
  fetchList.mockResolvedValue({
    code: '0000',
    data: [
      { ...online, id: 1 },
      { ...online, id: 2 },
      { ...online, id: 3, online: false },
      { ...online, id: 4, online: false, isActive: false },
      { ...online, id: 5, online: true, isActive: false },
    ],
  });
  render(<MyComputerManage />);
  await act(async () => {});
  expect(
    screen.getByText('PC.Pages.MyComputerManage.filterAll').parentElement!
      .textContent,
  ).toContain('5');
  expect(
    screen.getByText('PC.Pages.MyComputerManage.filterOnline').parentElement!
      .textContent,
  ).toContain('2');
  expect(
    screen.getByText('PC.Pages.MyComputerManage.filterOffline').parentElement!
      .textContent,
  ).toContain('1');
  expect(
    screen.getByText('PC.Pages.MyComputerManage.filterDeactivated')
      .parentElement!.textContent,
  ).toContain('2');

  // 开关关闭时不展示云电脑管理入口，也不请求云电脑接口
  expect(
    screen.queryByText('PC.Pages.MyComputerManage.cloudComputerManage'),
  ).not.toBeInTheDocument();
  expect(getMyComputers).not.toHaveBeenCalled();
  expect(getSandboxResources).not.toHaveBeenCalled();
});

it('云电脑开关开启时展示管理入口，并可进入后返回', async () => {
  cloudComputerFlag.enabled = true;
  render(<MyComputerManage />);
  await act(async () => {});
  fireEvent.click(
    screen
      .getByText('PC.Pages.MyComputerManage.cloudComputerManage')
      .closest('button')!,
  );
  expect(screen.getByText('cloud-view')).toBeInTheDocument();
  fireEvent.click(screen.getByText('cloud-back'));
  expect(
    screen.getByText('PC.Pages.MyComputerManage.pageTitle'),
  ).toBeInTheDocument();
});

const withAgent = { ...online, id: 7, agentId: 44 };
const clickChat = async () => {
  fetchList.mockResolvedValue({ code: '0000', data: [withAgent] });
  render(<MyComputerManage />);
  await act(async () => {});
  fireEvent.click(
    screen.getByRole('img', { name: 'message' }).closest('button')!,
  );
};

it('work 授权时聊天按钮站内跳转伙伴会话', async () => {
  edition.workCommercialEdition = true;
  await clickChat();
  expect(push).toHaveBeenCalledWith('/instant-message?agentId=44');
});

it('非 work 授权时聊天按钮沿用后端重定向', async () => {
  const original = window.location;
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { href: '' },
  });
  try {
    await clickChat();
    expect(window.location.href).toBe('/api/sandbox/config/redirect/7');
    expect(push).not.toHaveBeenCalled();
  } finally {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: original,
    });
  }
});

it('上线事件刷新我的电脑列表，卸载后不再请求', async () => {
  const { unmount } = render(<MyComputerManage />);
  await act(async () => {});
  expect(fetchList).toHaveBeenCalledTimes(1);
  fetchList.mockResolvedValue({ code: '0000', data: [online] });
  await act(async () => eventBus.emit('sandbox_online', { sandboxId: 999 }));
  expect(screen.getByText('刚上线的电脑')).toBeInTheDocument();
  expect(fetchList).toHaveBeenCalledTimes(2);
  unmount();
  eventBus.emit('sandbox_online');
  expect(fetchList).toHaveBeenCalledTimes(2);
});

it('事件后的新列表不被迟到的旧请求覆盖', async () => {
  let resolveOld!: (value: any) => void;
  fetchList.mockReturnValueOnce(
    new Promise((resolve) => {
      resolveOld = resolve;
    }),
  );
  render(<MyComputerManage />);
  fetchList.mockResolvedValue({ code: '0000', data: [online] });
  await act(async () => eventBus.emit('sandbox_online'));
  await act(async () => resolveOld({ code: '0000', data: [] }));
  expect(screen.getByText('刚上线的电脑')).toBeInTheDocument();
});

describe('云电脑开关开启', () => {
  beforeEach(() => {
    cloudComputerFlag.enabled = true;
  });

  it('云电脑资源加载中先占位，避免列表被顶下去', async () => {
    let resolveComputers!: (value: unknown) => void;
    getMyComputers.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveComputers = resolve;
      }),
    );
    fetchList.mockResolvedValue({ code: '0000', data: [online] });
    render(<MyComputerManage />);
    await act(async () => {});
    expect(screen.getByText('PC.Common.Global.loading')).toBeInTheDocument();
    expect(screen.getByText('刚上线的电脑')).toBeInTheDocument();
    await act(async () => resolveComputers({ code: '0000', data: [] }));
    expect(
      screen.queryByText('PC.Common.Global.loading'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('PC.Pages.MyComputerManage.fileManage'),
    ).not.toBeInTheDocument();
  });

  it('云电脑列表成功后就结束 loading，资源用量随后补上', async () => {
    let resolveResources!: (value: unknown) => void;
    getMyComputers.mockResolvedValue({
      code: '0000',
      data: [
        {
          sandboxId: 333,
          name: '云电脑-Win11',
          scope: 'GLOBAL',
          online: true,
          description: '98G',
        },
      ],
    });
    getSandboxResources.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveResources = resolve;
      }),
    );
    fetchList.mockResolvedValue({ code: '0000', data: [online] });
    render(<MyComputerManage />);
    await act(async () => {});
    expect(
      screen.queryByText('PC.Common.Global.loading'),
    ).not.toBeInTheDocument();
    expect(screen.getByText('云电脑-Win11')).toBeInTheDocument();
    expect(
      screen.getByText('PC.Pages.MyComputerManage.fileManage'),
    ).toBeInTheDocument();
    await act(async () =>
      resolveResources({
        code: '0000',
        data: {
          alive: true,
          disk: null,
          containerCpuPercent: 20,
          containerCpuLimitCores: 2,
          containerMemoryMb: 512,
          containerMemoryLimitMb: 1024,
        },
      }),
    );
    expect(screen.getByText('20%')).toBeInTheDocument();
  });

  it('已有云电脑时进入文件管理再返回，不重复查询列表和资源', async () => {
    getMyComputers.mockResolvedValue({
      code: '0000',
      data: [
        {
          sandboxId: 333,
          name: '云电脑-Win11',
          scope: 'GLOBAL',
          online: true,
          description: '',
        },
      ],
    });
    getSandboxResources.mockResolvedValue({
      code: '0000',
      data: {
        alive: true,
        disk: null,
        containerCpuPercent: 20,
        containerCpuLimitCores: 2,
        containerMemoryMb: 512,
        containerMemoryLimitMb: 1024,
      },
    });
    fetchList.mockResolvedValue({ code: '0000', data: [online] });
    render(<MyComputerManage />);
    await act(async () => {});
    expect(getMyComputers).toHaveBeenCalledTimes(1);
    expect(getSandboxResources).toHaveBeenCalledTimes(1);

    fireEvent.click(
      screen
        .getByText('PC.Pages.MyComputerManage.fileManage')
        .closest('button')!,
    );
    expect(screen.getByText('cloud-view')).toBeInTheDocument();
    fireEvent.click(screen.getByText('cloud-back'));
    await act(async () => {});
    expect(getMyComputers).toHaveBeenCalledTimes(1);
    expect(getSandboxResources).toHaveBeenCalledTimes(1);
    expect(screen.getByText('云电脑-Win11')).toBeInTheDocument();
  });

  it('再次点击我的电脑菜单时，云电脑资源和个人电脑列表一起刷新', async () => {
    getMyComputers.mockResolvedValue({
      code: '0000',
      data: [
        {
          sandboxId: 333,
          name: '云电脑-Win11',
          scope: 'GLOBAL',
          online: true,
          description: '',
        },
      ],
    });
    getSandboxResources.mockResolvedValue({
      code: '0000',
      data: {
        alive: true,
        disk: null,
        containerCpuPercent: 20,
        containerCpuLimitCores: 2,
        containerMemoryMb: 512,
        containerMemoryLimitMb: 1024,
      },
    });
    fetchList.mockResolvedValue({ code: '0000', data: [online] });
    const { rerender } = render(<MyComputerManage />);
    await act(async () => {});
    expect(fetchList).toHaveBeenCalledTimes(1);
    expect(getMyComputers).toHaveBeenCalledTimes(1);
    expect(getSandboxResources).toHaveBeenCalledTimes(1);

    locationRef.current = {
      pathname: '/my-computer-manage',
      state: { _t: 2 },
    };
    rerender(<MyComputerManage />);
    await act(async () => {});
    expect(fetchList).toHaveBeenCalledTimes(2);
    expect(getMyComputers).toHaveBeenCalledTimes(2);
    expect(getSandboxResources).toHaveBeenCalledTimes(2);
    expect(getSandboxResources).toHaveBeenLastCalledWith({
      sandboxId: 333,
      includeProcesses: false,
    });
    expect(screen.getByText('云电脑-Win11')).toBeInTheDocument();
  });

  it('在云电脑管理时再次点击我的电脑菜单，回到我的电脑页面', async () => {
    fetchList.mockResolvedValue({ code: '0000', data: [online] });
    const { rerender } = render(<MyComputerManage />);
    await act(async () => {});
    fireEvent.click(
      screen
        .getByText('PC.Pages.MyComputerManage.cloudComputerManage')
        .closest('button')!,
    );
    expect(screen.getByText('cloud-view')).toBeInTheDocument();

    locationRef.current = {
      pathname: '/my-computer-manage',
      state: { _t: 3 },
    };
    rerender(<MyComputerManage />);
    await act(async () => {});
    expect(screen.queryByText('cloud-view')).not.toBeInTheDocument();
    expect(
      screen.getByText('PC.Pages.MyComputerManage.pageTitle'),
    ).toBeInTheDocument();
    expect(screen.getByText('刚上线的电脑')).toBeInTheDocument();
  });

  it('没有在线云电脑时不查询资源，也不展示资源模块', async () => {
    getMyComputers.mockResolvedValue({
      code: '0000',
      data: [
        {
          sandboxId: 22,
          name: '个人电脑',
          scope: 'USER',
          online: true,
          description: '',
        },
        {
          sandboxId: 324,
          name: '离线云电脑',
          scope: 'GLOBAL',
          online: false,
          description: '',
        },
      ],
    });
    fetchList.mockResolvedValue({ code: '0000', data: [online] });
    render(<MyComputerManage />);
    await act(async () => {});
    expect(getMyComputers).toHaveBeenCalled();
    expect(getSandboxResources).not.toHaveBeenCalled();
    expect(
      screen.queryByText('PC.Pages.MyComputerManage.fileManage'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('PC.Pages.MyComputerManage.cloudRunning'),
    ).not.toBeInTheDocument();
    expect(screen.getByText('刚上线的电脑')).toBeInTheDocument();
    expect(screen.queryByText('离线云电脑')).not.toBeInTheDocument();
  });

  it('资源接口失败后不再补查', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getMyComputers.mockResolvedValue({
      code: '0000',
      data: [
        {
          sandboxId: 324,
          name: '云电脑-Win11',
          scope: 'GLOBAL',
          online: true,
          description: '',
        },
      ],
    });
    getSandboxResources.mockRejectedValue(new Error('resources failed'));
    fetchList.mockResolvedValue({ code: '0000', data: [online] });
    render(<MyComputerManage />);
    await act(async () => {});
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 900);
      });
    });
    expect(getSandboxResources).toHaveBeenCalledTimes(1);
    expect(getSandboxResources).toHaveBeenCalledWith({
      sandboxId: 324,
      includeProcesses: false,
    });
    errorSpy.mockRestore();
  });

  it('云电脑条先拉 my-computers，再按 sandboxId 查询资源', async () => {
    getMyComputers.mockResolvedValue({
      code: '0000',
      data: [
        {
          sandboxId: 333,
          name: '云电脑-Win11',
          scope: 'GLOBAL',
          online: true,
          description: '2 核 100G',
        },
        {
          sandboxId: 334,
          name: '云电脑-第二台',
          scope: 'GLOBAL',
          online: true,
          description: '',
        },
        {
          sandboxId: 335,
          name: '离线云电脑',
          scope: 'GLOBAL',
          online: false,
          description: '',
        },
        {
          sandboxId: 22,
          name: '个人电脑',
          scope: 'USER',
          online: true,
          description: '',
        },
      ],
    });
    getSandboxResources.mockResolvedValue({
      code: '0000',
      data: {
        alive: true,
        disk: {
          totalBytes: 100 * 1024 ** 3,
          usedBytes: 50 * 1024 ** 3,
          availableBytes: 50 * 1024 ** 3,
          usedPercent: 50,
          provisionedBytes: null,
          source: 'volume',
          sampledAt: '',
        },
        containerCpuPercent: 58,
        containerCpuLimitCores: 8,
        containerMemoryMb: 7.2 * 1024,
        containerMemoryLimitMb: 8 * 1024,
      },
    });
    fetchList.mockResolvedValue({ code: '0000', data: [online] });
    render(<MyComputerManage />);
    await act(async () => {});
    expect(getMyComputers).toHaveBeenCalled();
    expect(getSandboxResources).toHaveBeenCalledWith({
      sandboxId: 333,
      includeProcesses: false,
    });
    expect(getSandboxResources).not.toHaveBeenCalledWith({
      sandboxId: 334,
      includeProcesses: false,
    });
    expect(getSandboxResources).not.toHaveBeenCalledWith({
      sandboxId: 22,
      includeProcesses: false,
    });
    expect(screen.getByText('云电脑-Win11')).toBeInTheDocument();
    expect(screen.queryByText('云电脑-第二台')).not.toBeInTheDocument();
    expect(screen.queryByText('离线云电脑')).not.toBeInTheDocument();
    expect(getSandboxResources).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText('PC.Pages.MyComputerManage.cloudRunning'),
    ).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
    fireEvent.click(
      screen
        .getByText('PC.Pages.MyComputerManage.fileManage')
        .closest('button')!,
    );
    expect(screen.getByText('cloud-view')).toBeInTheDocument();
  });
});

it('刷新失败保留已有电脑，下一次上线事件可以重试', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  fetchList.mockResolvedValueOnce({ code: '0000', data: [online] });
  render(<MyComputerManage />);
  await act(async () => {});
  fetchList.mockRejectedValueOnce(new Error('network'));
  await act(async () => eventBus.emit('sandbox_online'));
  expect(screen.getByText('刚上线的电脑')).toBeInTheDocument();
  fetchList.mockResolvedValue({ code: '0000', data: [] });
  await act(async () => eventBus.emit('sandbox_online'));
  expect(screen.queryByText('刚上线的电脑')).not.toBeInTheDocument();
  vi.restoreAllMocks();
});
