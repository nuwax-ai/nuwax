import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  product: vi.fn(),
  clear: vi.fn().mockResolvedValue(true),
  clearStorage: vi.fn(),
  clearCache: vi.fn(),
  navigate: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/utils/hostBridge', () => ({
  hostBridge: {
    host: { getProduct: mocks.product },
    auth: { clear: mocks.clear },
  },
}));
vi.mock('@/utils/businessAuth', () => ({
  getBusinessRequestAuth: () => ({ credentials: 'include', headers: {} }),
}));
vi.mock('@/utils/eventBus', () => ({
  default: { on: vi.fn() },
  EVENT_NAMES: {
    AUTH_SESSION_CLEARED: 'auth_session_cleared',
    AUTH_SESSION_STARTING: 'auth_session_starting',
  },
}));
vi.mock('@/utils/authStorageCleanup', () => ({
  clearStoragePreservingUserPrefs: mocks.clearStorage,
}));
vi.mock('@/services/userService', () => ({
  clearLoginStatusCache: mocks.clearCache,
}));
vi.mock('@/utils/authNavigation', () => ({
  navigateToAuthUrl: mocks.navigate,
}));

describe('微应用会话失效', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mocks.product.mockReturnValue('nuwax');
    window.history.replaceState({}, '', '/workspace');
    localStorage.setItem('USER_INFO', '{"id":"account-a"}');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  it('桌面会话仍有效时不清理或跳转，并触发 onRetained', async () => {
    const onRetained = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        status: 200,
        ok: true,
        json: async () => ({ code: '0000', data: { id: 1 } }),
      }),
    );
    const { expireMicroAppSession } = await import('./microAppAuth');
    await expireMicroAppSession(
      'https://login.example.com/login',
      'nuwax-im-web',
      { onRetained },
    );
    await vi.waitFor(() => expect(onRetained).toHaveBeenCalledOnce());
    expect(fetch).toHaveBeenCalledOnce();
    expect(mocks.clearStorage).not.toHaveBeenCalled();
    expect(mocks.clear).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('桌面复核网络失败时保留会话并触发 onRetained', async () => {
    const onRetained = vi.fn();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));
    const { expireMicroAppSession } = await import('./microAppAuth');
    await expireMicroAppSession(
      'https://login.example.com/login',
      'nuwax-im-web',
      { onRetained },
    );
    await vi.waitFor(() => expect(onRetained).toHaveBeenCalledOnce());
    expect(mocks.clearStorage).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('桌面会话确实失效时清理并跳转，不触发 onRetained', async () => {
    const onRetained = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ status: 401, ok: false }),
    );
    const { expireMicroAppSession } = await import('./microAppAuth');
    await expireMicroAppSession(
      'https://login.example.com/login',
      'nuwax-im-web',
      { onRetained },
    );
    await vi.waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith(
        'https://login.example.com/login',
        { force: true },
      ),
    );
    expect(onRetained).not.toHaveBeenCalled();
    expect(mocks.clearStorage).toHaveBeenCalledOnce();
    expect(mocks.clear).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'micro-app',
        microApp: 'nuwax-im-web',
      }),
    );
  });

  it('普通浏览器沿用原有跳转', async () => {
    mocks.product.mockReturnValue(null);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { expireMicroAppSession } = await import('./microAppAuth');
    await expireMicroAppSession('https://login.example.com/login');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.clearStorage).toHaveBeenCalledOnce();
    expect(mocks.navigate).toHaveBeenCalledWith(
      'https://login.example.com/login',
      { force: true },
    );
  });

  it('skipRecheck 直接清理并强制跳转，不再发起复核请求', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { expireMicroAppSession } = await import('./microAppAuth');
    await expireMicroAppSession(
      'https://login.example.com/login',
      'nuwax-im-web',
      { skipRecheck: true },
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.clearStorage).toHaveBeenCalledOnce();
    expect(mocks.clearCache).toHaveBeenCalledOnce();
    expect(mocks.clear).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'micro-app',
        reason: 'auth-expired',
        microApp: 'nuwax-im-web',
      }),
    );
    expect(mocks.navigate).toHaveBeenCalledWith(
      'https://login.example.com/login',
      { force: true },
    );
  });

  it('清理宿主会话期间发生同站业务页切换仍跳转；已在登录页则跳过', async () => {
    mocks.clear.mockImplementationOnce(async () => {
      window.history.replaceState({}, '', '/instant-message?convId=2');
      return true;
    });
    const { expireMicroAppSession } = await import('./microAppAuth');
    await expireMicroAppSession(
      'https://login.example.com/login',
      'nuwax-im-web',
      { skipRecheck: true },
    );
    expect(mocks.navigate).toHaveBeenCalledWith(
      'https://login.example.com/login',
      { force: true },
    );

    mocks.navigate.mockClear();
    mocks.clear.mockImplementationOnce(async () => {
      window.history.replaceState({}, '', '/login');
      return true;
    });
    await expireMicroAppSession(
      'https://login.example.com/login',
      'nuwax-im-web',
      { skipRecheck: true },
    );
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
});
