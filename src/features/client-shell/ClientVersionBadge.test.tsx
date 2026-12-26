import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ClientVersionBadge from './ClientVersionBadge';

const h = vi.hoisted(() => ({
  state: null as ClientUpdateState | null,
  listeners: new Set<(state: ClientUpdateState | null) => void>(),
  download: vi.fn(),
  install: vi.fn(),
  checkLatest: vi.fn(),
}));

vi.mock('@/services/i18nRuntime', () => ({ dict: (key: string) => key }));
vi.mock('./clientUpdateService', () => ({
  checkLatest: () => h.checkLatest(),
  isAvailable: () => true,
  start: vi.fn(),
  subscribe: (listener: (state: ClientUpdateState | null) => void) => {
    h.listeners.add(listener);
    listener(h.state);
    return () => h.listeners.delete(listener);
  },
  download: () => h.download(),
  install: () => h.install(),
}));

const key = (name: string) => `PC.Components.ClientUpdate.${name}`;

function state(overrides: Partial<ClientUpdateState> = {}) {
  h.state = {
    hostVersion: '3.0.15',
    version: '3.0.17-beta.2',
    status: 'available',
    releaseDate: '2026-10-16T00:00:00Z',
    releaseNotes: '## 更新日志\n- 保留安装进度',
    ...overrides,
  };
}

async function openLog() {
  await userEvent.click(screen.getByRole('button', { name: key('ready') }));
  return screen.findByRole('tooltip');
}

beforeEach(() => {
  state();
  h.listeners.clear();
  h.download.mockReset().mockResolvedValue(true);
  h.install.mockReset().mockResolvedValue({ success: true });
  h.checkLatest.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function advanceProgress() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1_100);
  });
}

describe('更新就绪日志入口与主进程一键策略', () => {
  it('每次打开日志都核对新版并原位更新版本、日期和说明', async () => {
    render(<ClientVersionBadge />);
    const card = await openLog();
    expect(h.checkLatest).toHaveBeenCalledTimes(1);
    await act(async () => {
      state({
        version: '3.0.17-beta.5',
        releaseDate: '2026-10-30T00:00:00Z',
        releaseNotes: '最新发布说明',
      });
      h.listeners.forEach((listener) => listener(h.state));
    });
    expect(card).toHaveTextContent('v3.0.17-beta.5');
    expect(card).toHaveTextContent('2026-10-30');
    expect(card).toHaveTextContent('最新发布说明');
    await userEvent.click(screen.getByRole('button', { name: key('ready') }));
    await openLog();
    expect(h.checkLatest).toHaveBeenCalledTimes(2);
    expect(h.download).not.toHaveBeenCalled();
  });
  it('点击徽标只打开版本、日期和日志，明确点击日志内动作后才开始升级', async () => {
    state({ installAfterDownload: true });
    render(<ClientVersionBadge />);
    const card = await openLog();
    expect(card).toHaveTextContent('v3.0.17-beta.2');
    expect(card).toHaveTextContent('2026-10-16');
    expect(card).toHaveTextContent('保留安装进度');
    expect(h.download).not.toHaveBeenCalled();
    expect(h.install).not.toHaveBeenCalled();
    await userEvent.click(
      within(card).getByRole('button', { name: key('install') }),
    );
    expect(h.download).toHaveBeenCalledTimes(1);
    expect(h.install).not.toHaveBeenCalled();
  });

  it('旧宿主仍只下载，不由 renderer 追加安装调用', async () => {
    render(<ClientVersionBadge />);
    const card = await openLog();
    await userEvent.click(
      within(card).getByRole('button', { name: key('download') }),
    );
    expect(h.download).toHaveBeenCalledTimes(1);
    expect(h.install).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('已经下载的更新先查看日志，安装动作复用缓存且重复点击不重复提交', async () => {
    state({ status: 'downloaded', installAfterDownload: true });
    let finish!: (value: { success: boolean }) => void;
    h.install.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<ClientVersionBadge />);
    const card = await openLog();
    expect(h.install).not.toHaveBeenCalled();
    const action = within(card).getByRole('button', {
      name: key('updateClient'),
    });
    await userEvent.dblClick(action);
    expect(h.install).toHaveBeenCalledTimes(1);
    expect(h.download).not.toHaveBeenCalled();
    await act(async () => finish({ success: true }));
    expect(
      screen.getByRole('button', { name: key('installing') }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('下载到安装状态由宿主推进，显示进度并且不追加第二次安装', async () => {
    state({ installAfterDownload: true });
    let finish!: (value: boolean) => void;
    h.download.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<ClientVersionBadge />);
    const card = await openLog();
    await userEvent.dblClick(
      within(card).getByRole('button', { name: key('install') }),
    );
    expect(h.download).toHaveBeenCalledTimes(1);
    act(() => {
      state({
        status: 'downloading',
        installAfterDownload: true,
        progress: {
          percent: 42,
          bytesPerSecond: 1,
          transferred: 42,
          total: 100,
        },
      });
      h.listeners.forEach((listener) => listener(h.state));
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getByRole('button', { name: key('downloading') }),
    ).toBeInTheDocument();
    vi.useFakeTimers();
    act(() => {
      state({ status: 'installing', installAfterDownload: true });
      h.listeners.forEach((listener) => listener(h.state));
    });
    await advanceProgress();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getByRole('button', { name: key('installing') }),
    ).toBeInTheDocument();
    await act(async () => finish(true));
    expect(h.install).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getByRole('button', { name: key('installing') }),
    ).toBeInTheDocument();
  });

  it('canceling a version switch keeps the downloaded action available without a failure dialog', async () => {
    state({ installAfterDownload: true });
    h.download.mockImplementation(async () => {
      state({ status: 'downloaded', installAfterDownload: true });
      h.listeners.forEach((listener) => listener(h.state));
      return false;
    });
    render(<ClientVersionBadge />);
    const card = await openLog();
    await userEvent.click(
      within(card).getByRole('button', { name: key('install') }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: key('installing') }),
    ).not.toBeInTheDocument();
    expect(h.download).toHaveBeenCalledTimes(1);
  });
  it('一键任务失败后可以从日志重试，不触发安装', async () => {
    state({ installAfterDownload: true });
    h.download.mockResolvedValue(false);
    render(<ClientVersionBadge />);
    const card = await openLog();
    await userEvent.click(
      within(card).getByRole('button', { name: key('install') }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(key('installFailed'));
    await userEvent.click(
      within(dialog).getByRole('button', { name: key('close') }),
    );
    const retryCard = await openLog();
    await userEvent.click(
      within(retryCard).getByRole('button', { name: key('install') }),
    );
    expect(h.download).toHaveBeenCalledTimes(2);
    expect(h.install).not.toHaveBeenCalled();
  });

  it('MSI 等不支持自动更新时保留下载页动作', async () => {
    state({ canAutoUpdate: false, installAfterDownload: true });
    render(<ClientVersionBadge />);
    const card = await openLog();
    await userEvent.click(
      within(card).getByRole('button', { name: key('download') }),
    );
    expect(h.download).toHaveBeenCalledTimes(1);
    expect(h.install).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('任务已交给宿主后再报告安装错误，撤下等待状态并显示具体原因', async () => {
    state({ installAfterDownload: true });
    render(<ClientVersionBadge />);
    const card = await openLog();
    await userEvent.click(
      within(card).getByRole('button', { name: key('install') }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getByRole('button', { name: key('installing') }),
    ).toBeInTheDocument();
    act(() => {
      state({
        status: 'error',
        installAfterDownload: true,
        error: 'installer start failed',
      });
      h.listeners.forEach((listener) => listener(h.state));
    });
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'installer start failed',
    );
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: key('close'),
      }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('安装失败后结束局部等待状态，不残留进度弹窗', () => {
    vi.useFakeTimers();
    state({ status: 'installing', installAfterDownload: true });
    render(<ClientVersionBadge />);
    act(() => vi.advanceTimersByTime(500));
    act(() => {
      state({ status: 'error', installAfterDownload: true, error: 'failed' });
      h.listeners.forEach((listener) => listener(h.state));
    });
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getByRole('button', { name: key('errorTitle') }),
    ).toBeInTheDocument();
  });

  it('键盘打开日志不会发起下载或安装', async () => {
    render(<ClientVersionBadge />);
    screen.getByRole('button', { name: key('ready') }).focus();
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      '保留安装进度',
    );
    expect(h.download).not.toHaveBeenCalled();
    expect(h.install).not.toHaveBeenCalled();
  });
});

describe('ClientVersionBadge', () => {
  // 旧宿主可能不提供发布日期和日志。
  function initial(overrides: Partial<ClientUpdateState>) {
    state({
      hostVersion: '1.0.6',
      releaseDate: undefined,
      releaseNotes: undefined,
      ...overrides,
    });
  }

  it('一键更新下载阶段只显示局部进度，不阻挡页面', async () => {
    vi.useFakeTimers();
    initial({
      status: 'downloading',
      installAfterDownload: true,
      version: '1.0.7',
      progress: { percent: 42, bytesPerSecond: 1, transferred: 42, total: 100 },
    });
    render(<ClientVersionBadge />);
    expect(
      screen.getByRole('button', {
        name: key('downloading'),
      }),
    ).toBeInTheDocument();
    await advanceProgress();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.download).not.toHaveBeenCalled();
    expect(h.install).not.toHaveBeenCalled();
  });

  it('安装持续期间只显示局部忙碌状态，始终不展示进度弹窗', () => {
    vi.useFakeTimers();
    initial({
      status: 'installing',
      installAfterDownload: true,
      version: '1.0.7',
    });
    render(<ClientVersionBadge />);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getByRole('button', {
        name: key('installing'),
      }),
    ).toBeInTheDocument();
    expect(h.download).not.toHaveBeenCalled();
    expect(h.install).not.toHaveBeenCalled();
  });

  it('一键更新从日志内发起，单次点击只调用宿主下载编排', async () => {
    initial({
      status: 'available',
      installAfterDownload: true,
      version: '1.0.7',
    });
    render(<ClientVersionBadge />);
    await userEvent.click(screen.getByRole('button', { name: key('ready') }));
    await userEvent.click(
      await screen.findByRole('button', {
        name: key('install'),
      }),
    );
    expect(h.download).toHaveBeenCalledTimes(1);
    expect(h.install).not.toHaveBeenCalled();
  });

  it('available → 就绪胶囊点击仅查看日志，无下载图标', async () => {
    initial({
      status: 'available',
      version: '1.0.7',
      releaseDate: '2026-09-16T00:00:00.000Z',
      releaseNotes: '## 变更\n- 修复若干问题',
    });
    render(<ClientVersionBadge />);
    const badge = screen.getByRole('button', {
      name: key('ready'),
    });
    expect(badge.textContent).toBe(key('ready'));
    expect(document.querySelector('.anticon-download')).toBeNull();
    await userEvent.click(badge);
    expect(await screen.findByRole('tooltip')).toBeInTheDocument();
    expect(h.download).not.toHaveBeenCalled();
  });

  it('downloaded → 明确安装后保持局部状态，不弹进度框', async () => {
    initial({ status: 'downloaded', version: '1.0.7' });
    render(<ClientVersionBadge />);
    const badge = screen.getByRole('button', {
      name: key('ready'),
    });
    // 图标态已收敛为文案态
    expect(badge.textContent).toContain(key('ready'));
    expect(document.querySelector('.anticon-rocket')).toBeNull();
    let finishInstall!: (res: { success: boolean }) => void;
    h.install.mockReturnValue(
      new Promise<{ success: boolean }>((resolve) => {
        finishInstall = resolve;
      }),
    );
    await userEvent.click(badge);
    expect(h.install).not.toHaveBeenCalled();
    const action = await screen.findByRole('button', {
      name: key('updateClient'),
    });
    vi.useFakeTimers();
    fireEvent.click(action);
    expect(h.install).toHaveBeenCalledTimes(1);
    // 分步宿主无需先上报 installing，徽标也立即反馈任务已交出。
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getByRole('button', {
        name: key('installing'),
      }),
    ).toBeInTheDocument();
    await advanceProgress();
    expect(screen.queryByRole('dialog')).toBeNull();
    // 成功后保留局部忙碌状态到进程退出。
    await act(async () => finishInstall({ success: true }));
    expect(
      screen.getByRole('button', {
        name: key('installing'),
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('downloaded → 宿主拒绝安装（dev/MSI）→ 提示错误，可关闭', async () => {
    initial({ status: 'downloaded', version: '1.0.7' });
    render(<ClientVersionBadge />);
    const badge = screen.getByRole('button', {
      name: key('ready'),
    });
    h.install.mockResolvedValue({
      success: false,
      error: 'dev build unsupported',
    });
    await userEvent.click(badge);
    await userEvent.click(
      await screen.findByRole('button', {
        name: key('updateClient'),
      }),
    );
    // 失败提示保留宿主回传的错误详情。
    expect(await screen.findByText(key('installFailed'))).toBeInTheDocument();
    expect(screen.getByText('dev build unsupported')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: key('close') }));
    expect(screen.queryByText(key('installFailed'))).toBeNull();
  });

  it('error（有目标版本）→ 日志展示错误，明确重试才下载', async () => {
    initial({ status: 'error', version: '1.0.7', error: 'HTTP 500' });
    render(<ClientVersionBadge />);
    await userEvent.click(
      screen.getByRole('button', {
        name: key('errorTitle'),
      }),
    );
    expect(h.download).not.toHaveBeenCalled();
    await userEvent.click(
      await screen.findByRole('button', {
        name: key('retry'),
      }),
    );
    expect(h.download).toHaveBeenCalledTimes(1);
  });
});
