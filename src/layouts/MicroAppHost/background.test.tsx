import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  loggedIn: true,
  allowed: true,
  menuTree: [{ code: 'message', path: '/instant-message', status: 1 }],
  loginListeners: new Set<() => void>(),
  loadMicroApp:
    vi.fn<
      (options: {
        name: string;
        props: { active: boolean; callRoot: HTMLElement };
      }) => unknown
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
vi.mock('@/services/imEventBridge', () => ({
  subscribeImEvents: () => () => {},
}));
vi.mock('@/services/microAppAuth', () => ({ expireMicroAppSession: vi.fn() }));
vi.mock('@/utils/businessAuth', () => ({
  prepareMicroAppAuthSession: async () => true,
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
});

describe('伙伴后台接收', () => {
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
