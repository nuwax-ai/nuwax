import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  loggedIn: true,
  allowed: true,
  menuTree: [{ code: 'message', path: '/instant-message', status: 1 }],
  loginListeners: new Set<() => void>(),
  prepareSession: vi.fn<() => Promise<boolean>>(),
  expireSession:
    vi.fn<
      (
        target: string,
        microApp?: string,
        options?: { skipRecheck?: boolean; onRetained?: () => void },
      ) => Promise<void>
    >(),
  healthOptions: undefined as { isAuthExpired: () => boolean } | undefined,
  healthCheckNow: vi.fn(async () => {}),
  loadMicroApp: vi.fn<
    (
      options: {
        name: string;
        props: {
          active: boolean;
          callRoot: HTMLElement;
          onAuthExpired?: (target: string) => void;
        };
      },
      config: { fetch: typeof window.fetch },
    ) => unknown
  >(),
}));

vi.mock('./index.less', () => ({
  default: { host: 'host', container: 'container', callRoot: 'callRoot' },
}));
vi.mock('@/hooks/useCommercialEdition', () => ({
  default: () => ({ workCommercialEdition: mocks.allowed }),
}));
vi.mock('@/services/userService', () => ({
  getCurrentLoginStatus: () => mocks.loggedIn,
  subscribeLoginStatus: (listener: () => void) => {
    mocks.loginListeners.add(listener);
    return () => mocks.loginListeners.delete(listener);
  },
}));
vi.mock('@/services/i18nRuntime', () => ({ t: (key: string) => key }));
vi.mock('@/services/imChannelHealth', () => ({
  createImChannelHealthMonitor: (options: { isAuthExpired: () => boolean }) => {
    mocks.healthOptions = options;
    return {
      checkNow: mocks.healthCheckNow,
      dispose: () => {},
    };
  },
}));
vi.mock('@/services/imEventBridge', () => ({
  subscribeImEvents: () => () => {},
  setPartnerAvailability: () => {},
  imRealtimeChannelState: {
    getSnapshot: () => ({
      partnerEnabled: true,
      subscribed: true,
      connState: 'connected',
      realtimeHealthy: true,
    }),
    subscribe: () => () => {},
  },
}));
vi.mock('@/services/microAppAuth', () => ({
  expireMicroAppSession: mocks.expireSession,
}));
vi.mock('@/utils/businessAuth', () => ({
  prepareMicroAppAuthSession: mocks.prepareSession,
}));
vi.mock('umi', () => ({
  history: { location: { pathname: '/', search: '', hash: '' } },
  useModel: () => ({ menuTree: mocks.menuTree }),
}));
vi.mock('qiankun', () => ({ loadMicroApp: mocks.loadMicroApp }));

import MicroAppHost from './index';
import { microAppHostStore } from './store';

beforeEach(() => {
  mocks.loggedIn = true;
  mocks.allowed = true;
  mocks.menuTree = [{ code: 'message', path: '/instant-message', status: 1 }];
  mocks.prepareSession.mockReset();
  mocks.prepareSession.mockResolvedValue(true);
  mocks.expireSession.mockReset();
  mocks.expireSession.mockResolvedValue(undefined);
  mocks.healthOptions = undefined;
  mocks.healthCheckNow.mockClear();
  mocks.loadMicroApp.mockReset();
  mocks.loadMicroApp.mockImplementation(() => ({
    mountPromise: Promise.resolve(),
    getStatus: () => 'MOUNTED',
    update: async () => {},
    unmount: async () => {},
  }));
});
afterEach(() => {
  cleanup();
  microAppHostStore.invalidateAll();
  vi.unstubAllGlobals();
});

describe('伙伴后台接收', () => {
  it('伙伴和资料库入口重新验证，静态资源保留原缓存策略', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('ok'));
    vi.stubGlobal('fetch', fetch);
    render(<MicroAppHost />);
    await waitFor(() => expect(mocks.loadMicroApp).toHaveBeenCalledTimes(1));
    act(() =>
      microAppHostStore.activate({ name: 'nuwax-repo-web', path: '/repo' }),
    );
    await waitFor(() => expect(mocks.loadMicroApp).toHaveBeenCalledTimes(2));

    const calls = mocks.loadMicroApp.mock.calls;
    for (const [name, entry] of [
      ['nuwax-im-web', '/micro-apps/message/index.html'],
      ['nuwax-repo-web', '/micro-apps/repo/index.html'],
    ]) {
      const config = calls.find(([options]) => options.name === name)?.[1];
      expect(config).toBeDefined();
      const init: RequestInit = { credentials: 'same-origin' };
      await config!.fetch(entry, init);
      expect(fetch).toHaveBeenLastCalledWith(entry, {
        ...init,
        cache: 'no-cache',
      });
      const absoluteEntry = new URL(entry, window.location.href);
      await config!.fetch(absoluteEntry, init);
      expect(fetch).toHaveBeenLastCalledWith(absoluteEntry, {
        ...init,
        cache: 'no-cache',
      });
      const asset = entry.replace('index.html', 'assets/index-abc.js');
      await config!.fetch(asset, init);
      expect(fetch).toHaveBeenLastCalledWith(asset, init);
      const otherOrigin = `https://other.example${entry}`;
      await config!.fetch(otherOrigin, init);
      expect(fetch).toHaveBeenLastCalledWith(otherOrigin, init);
    }
  });

  it('登录后未打开伙伴也加载后台实例，通话层始终在隐藏宿主外，登出时清理', async () => {
    const view = render(<MicroAppHost />);
    await waitFor(() => expect(mocks.loadMicroApp).toHaveBeenCalledTimes(1));
    const options = mocks.loadMicroApp.mock.calls[0][0];
    expect(options.name).toBe('nuwax-im-web');
    expect(options.props.active).toBe(false);
    const callRoot = options.props.callRoot as HTMLElement;
    expect(callRoot.parentElement).toBe(document.body);
    expect(
      view.container
        .querySelector('[data-micro-app-host]')
        ?.getAttribute('style'),
    ).toContain('display: none');

    act(() =>
      microAppHostStore.activate({
        name: 'nuwax-im-web',
        path: '/instant-message',
      }),
    );
    act(() => microAppHostStore.deactivate('nuwax-im-web'));
    expect(mocks.loadMicroApp).toHaveBeenCalledTimes(1);
    expect(callRoot.isConnected).toBe(true);
    expect(callRoot.closest('[data-micro-app-host]')).toBeNull();

    act(() => {
      mocks.loggedIn = false;
      mocks.loginListeners.forEach((listener) => listener());
    });
    await waitFor(() => expect(callRoot.isConnected).toBe(false));
    expect(microAppHostStore.getSnapshot().entries).toEqual([]);
  });

  it('未登录或没有工作版授权时不启动伙伴后台', async () => {
    mocks.loggedIn = false;
    const view = render(<MicroAppHost />);
    expect(mocks.loadMicroApp).not.toHaveBeenCalled();
    mocks.allowed = false;
    act(() => {
      mocks.loggedIn = true;
      mocks.loginListeners.forEach((listener) => listener());
    });
    view.rerender(<MicroAppHost />);
    expect(mocks.loadMicroApp).not.toHaveBeenCalled();
  });

  it('等待启用的伙伴菜单，撤销菜单后释放实例，恢复后重新启动', async () => {
    mocks.menuTree = [];
    const view = render(<MicroAppHost />);
    expect(mocks.loadMicroApp).not.toHaveBeenCalled();
    mocks.menuTree = [{ code: 'message', path: '/instant-message', status: 1 }];
    view.rerender(<MicroAppHost />);
    await waitFor(() => expect(mocks.loadMicroApp).toHaveBeenCalledTimes(1));
    const callRoot = mocks.loadMicroApp.mock.calls[0][0].props.callRoot;
    act(() =>
      microAppHostStore.activate({
        name: 'nuwax-im-web',
        path: '/instant-message',
      }),
    );
    mocks.menuTree = [{ code: 'message', path: '/instant-message', status: 0 }];
    view.rerender(<MicroAppHost />);
    await waitFor(() => expect(callRoot.isConnected).toBe(false));
    mocks.menuTree = [{ code: 'message', path: '/instant-message', status: 1 }];
    view.rerender(<MicroAppHost />);
    await waitFor(() => expect(mocks.loadMicroApp).toHaveBeenCalledTimes(2));
  });
});

describe('后台消息挂载恢复', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('后台加载失败后恢复，释放旧浮层且后续联网不重复挂载', async () => {
    vi.useFakeTimers();
    mocks.loadMicroApp.mockImplementationOnce(() => {
      throw new Error('network');
    });
    await act(async () => {
      render(<MicroAppHost />);
    });
    expect(mocks.loadMicroApp).toHaveBeenCalledTimes(1);
    const old = mocks.loadMicroApp.mock.calls[0][0].props.callRoot;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(old.isConnected).toBe(false);
    expect(mocks.loadMicroApp).toHaveBeenCalledTimes(2);
    expect(mocks.loadMicroApp.mock.calls[1][0].props.callRoot.isConnected).toBe(
      true,
    );
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(mocks.loadMicroApp).toHaveBeenCalledTimes(2);
  });

  it('持续加载失败只重试三次，网络恢复后立即重试一次', async () => {
    vi.useFakeTimers();
    mocks.loadMicroApp.mockImplementation(() => {
      throw new Error('network');
    });
    await act(async () => {
      render(<MicroAppHost />);
    });
    for (const delay of [2000, 5000, 15000, 60000]) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(delay);
      });
    }
    expect(mocks.loadMicroApp).toHaveBeenCalledTimes(4);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      window.dispatchEvent(new Event('online'));
    });
    expect(mocks.loadMicroApp).toHaveBeenCalledTimes(5);
  });

  it('重试期间登出会取消定时器和联网监听', async () => {
    vi.useFakeTimers();
    mocks.loadMicroApp.mockImplementationOnce(() => {
      throw new Error('network');
    });
    await act(async () => {
      render(<MicroAppHost />);
    });
    act(() => {
      mocks.loggedIn = false;
      mocks.loginListeners.forEach((listener) => listener());
    });
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(mocks.loadMicroApp).toHaveBeenCalledTimes(1);
  });

  it('未登录时即使显式 activate 也不发起会话同步或加载微应用', async () => {
    mocks.loggedIn = false;
    render(<MicroAppHost />);
    act(() => {
      microAppHostStore.activate({
        name: 'nuwax-im-web',
        path: '/instant-message',
      });
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(mocks.prepareSession).not.toHaveBeenCalled();
    expect(mocks.loadMicroApp).not.toHaveBeenCalled();
  });

  it('会话同步返回 false 时直接触发认证跳转，不展示重新加载也不后台重试', async () => {
    vi.useFakeTimers();
    window.history.replaceState({}, '', '/instant-message?convId=2');
    mocks.prepareSession.mockResolvedValue(false);
    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(<MicroAppHost />);
    });
    expect(mocks.expireSession).toHaveBeenCalledWith(
      '/login?redirect=%2Finstant-message%3FconvId%3D2',
      'nuwax-im-web',
      { skipRecheck: true },
    );
    expect(view.queryByText('PC.Components.MicroAppHost.retry')).toBeNull();
    expect(mocks.loadMicroApp).not.toHaveBeenCalled();
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(mocks.prepareSession).toHaveBeenCalledTimes(1);
    window.history.replaceState({}, '', '/');
  });

  it('会话同步抛错（服务暂不可用）仍展示重新加载并保留后台重试', async () => {
    vi.useFakeTimers();
    mocks.prepareSession
      .mockRejectedValueOnce(new Error('Cookie session validation unavailable'))
      .mockResolvedValueOnce(true);
    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(<MicroAppHost />);
    });
    expect(mocks.expireSession).not.toHaveBeenCalled();
    expect(view.getByText('PC.Components.MicroAppHost.retry')).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(mocks.prepareSession).toHaveBeenCalledTimes(2);
    expect(mocks.loadMicroApp).toHaveBeenCalledTimes(1);
  });

  it('桌面会话复核保留登录后解除 authExpired 锁定并立即触发巡检', async () => {
    render(<MicroAppHost />);
    await waitFor(() => expect(mocks.loadMicroApp).toHaveBeenCalledTimes(1));
    expect(mocks.healthOptions?.isAuthExpired()).toBe(false);

    const onAuthExpired =
      mocks.loadMicroApp.mock.calls[0][0].props.onAuthExpired;
    act(() => {
      onAuthExpired?.('https://login.example.com/login');
    });
    expect(mocks.healthOptions?.isAuthExpired()).toBe(true);
    const options = mocks.expireSession.mock.calls[0][2];
    expect(typeof options?.onRetained).toBe('function');

    act(() => {
      options?.onRetained?.();
    });
    expect(mocks.healthOptions?.isAuthExpired()).toBe(false);
    expect(mocks.healthCheckNow).toHaveBeenCalledWith('interval');
  });
});
