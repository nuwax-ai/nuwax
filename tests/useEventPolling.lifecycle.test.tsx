import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { collect, clear, emit } = vi.hoisted(() => ({
  collect: vi.fn(),
  clear: vi.fn(),
  emit: vi.fn(),
}));
vi.mock('umi', async () => {
  const { useRealUmiRequest } = await import('./helpers/useRealUmiRequest');
  return { useRequest: useRealUmiRequest };
});
vi.mock('@/services/event', () => ({
  apiCollectEvent: collect,
  apiClearEvent: clear,
}));
vi.mock('@/services/account', () => ({ apiUserInfo: vi.fn() }));
vi.mock('@/utils/router', () => ({
  isChatTemp: () => false,
  redirectToLogin: vi.fn(),
}));
vi.mock('@/utils/authNavigation', () => ({ navigateToAuthUrl: vi.fn() }));
vi.mock('@/constants/home.constants', () => ({
  APP_VERSION: 'appVersion',
  USER_INFO: 'userInfo',
  TENANT_CONFIG_INFO: 'TENANT_CONFIG_INFO',
  GLOBAL_POLLING_INTERVAL: 5000,
}));
vi.mock('@/utils/commercialEdition', () => ({
  getCommercialEdition: (config?: { workCommercialEdition?: boolean }) => ({
    aiOSCommercialEdition: false,
    workCommercialEdition: config?.workCommercialEdition === true,
  }),
}));
vi.mock('@/services/i18nRuntime', () => ({ dict: (key: string) => key }));
vi.mock('@/utils/eventBus', () => ({
  default: { emit, on: vi.fn(), off: vi.fn() },
  EVENT_NAMES: { AUTH_SESSION_CLEARED: 'auth_session_cleared' },
}));
vi.mock('@ant-design/icons', () => ({ ExclamationCircleFilled: () => null }));
vi.mock('antd', () => ({
  Modal: { useModal: () => [{ confirm: vi.fn() }, null] },
}));

import useEventPolling from '@/hooks/useEventPolling';
import {
  __resetForTest,
  handleHostActivityPayload,
} from '@/services/hostVisibility';
import {
  __resetImChannelStateForTest,
  setPartnerAvailability,
  subscribeImEvents,
} from '@/services/imEventBridge';
import { UserService } from '@/services/userService';
import { EVENT_NAMES } from '@/utils/eventBus';

const empty = { code: '0000', data: { hasEvent: false, eventList: [] } };
const events = {
  code: '0000',
  data: {
    hasEvent: true,
    eventList: [{ type: 'test-event', event: { id: 1 } }],
  },
};
const login = () => UserService.saveUserInfoToStorage({ id: 1 });
const emissionsFor = (type: string) =>
  emit.mock.calls.filter(([eventName]) => eventName === type);

const interval = 30_000;
const fastInterval = 5_000;
let connListener: ((state: string) => void) | undefined;

function mountHealthyIm() {
  connListener = undefined;
  setPartnerAvailability({ workCommercialEdition: true, hasImMenu: true });
  (window as any).__im = {
    onCustomEvent: () => () => {},
    onConnectionChange: (cb: (state: string) => void) => {
      connListener = cb;
      return () => {
        if (connListener === cb) connListener = undefined;
      };
    },
    getSnapshot: () => ({
      connState: 'connected',
      connected: true,
      unreadTotal: 0,
      userId: '1',
    }),
  };
  return subscribeImEvents();
}
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function holdClear() {
  let finish!: () => void;
  clear.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  return finish;
}

describe('全局通知真实 React / Umi request 生命周期', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    __resetForTest();
    __resetImChannelStateForTest();
    delete (window as any).__im;
    connListener = undefined;
    UserService.clearUserInfo();
    collect.mockResolvedValue(empty);
    clear.mockResolvedValue({ code: '0000' });
  });
  afterEach(() => {
    cleanup();
    delete (window as any).__im;
    __resetImChannelStateForTest();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('未开伙伴时真实 useRequest 每 5 秒轮询；开启伙伴后保持 30 秒（IM 断开不退回 5 秒），关闭伙伴才切回 5 秒', async () => {
    login();
    renderHook(() => useEventPolling());
    await advance(0);
    expect(collect).toHaveBeenCalledTimes(1);
    await advance(fastInterval - 1);
    expect(collect).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(collect).toHaveBeenCalledTimes(2);

    const disposeIm = mountHealthyIm();
    try {
      await advance(fastInterval);
      expect(collect).toHaveBeenCalledTimes(2);
      await advance(interval - fastInterval);
      expect(collect).toHaveBeenCalledTimes(3);

      // IM WS 断开时由信道健康巡检负责重连，batch 不主动退回 5 秒。
      act(() => {
        connListener?.('closed');
      });
      await advance(fastInterval);
      expect(collect).toHaveBeenCalledTimes(3);
      await advance(interval - fastInterval);
      expect(collect).toHaveBeenCalledTimes(4);

      // 只有租户/菜单关闭伙伴时才切回 5 秒并立即补拉。
      act(() => {
        setPartnerAvailability({
          workCommercialEdition: false,
          hasImMenu: false,
        });
      });
      await advance(0);
      expect(collect).toHaveBeenCalledTimes(5);
      await advance(fastInterval - 1);
      expect(collect).toHaveBeenCalledTimes(5);
      await advance(1);
      expect(collect).toHaveBeenCalledTimes(6);
    } finally {
      disposeIm();
    }
  });

  it('后台采集失败不产生未处理拒绝或清会话，下一轮恢复后正常分发', async () => {
    login();
    const disposeIm = mountHealthyIm();
    try {
      collect
        .mockRejectedValueOnce(new Error('HTTP 401'))
        .mockResolvedValueOnce(events)
        .mockResolvedValue(empty);
      renderHook(() => useEventPolling());
      await act(async () => {
        await Promise.resolve();
      });
      expect(collect).toHaveBeenCalledTimes(1);
      expect(emissionsFor('test-event')).toHaveLength(0);
      expect(emissionsFor(EVENT_NAMES.AUTH_SESSION_CLEARED)).toHaveLength(0);
      await advance(interval);
      expect(collect).toHaveBeenCalledTimes(2);
      expect(emissionsFor('test-event')).toHaveLength(1);
      expect(clear).toHaveBeenCalledTimes(1);
      await advance(interval);
      expect(collect).toHaveBeenCalledTimes(3);
    } finally {
      disposeIm();
    }
  });

  it('隐藏状态下通过真实 useRequest 每 30 秒请求，处理事件后也遵守间隔，登出即停止', async () => {
    vi.stubGlobal('NuwaClawBridge', { host: { getProduct: () => 'nuwax' } });
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    handleHostActivityPayload({ visible: false });
    login();
    const disposeIm = mountHealthyIm();
    try {
      collect.mockResolvedValueOnce(events);
      renderHook(() => useEventPolling());
      await advance(0);
      expect(collect).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledWith('test-event', { id: 1 });
      expect(clear).toHaveBeenCalledOnce();
      await advance(interval - 1);
      expect(collect).toHaveBeenCalledTimes(1);
      await advance(1);
      expect(collect).toHaveBeenCalledTimes(2);
      await advance(interval);
      expect(collect).toHaveBeenCalledTimes(3);
      act(() => {
        UserService.logout();
      });
      await advance(2 * interval);
      expect(collect).toHaveBeenCalledTimes(3);
    } finally {
      disposeIm();
    }
  });

  it('未登录挂载不首跑，也不在可见页反复重试', async () => {
    renderHook(() => useEventPolling());
    await advance(interval);
    expect(collect).not.toHaveBeenCalled();
  });

  it('已登录保持正常轮询，宿主隐藏与 document 隐藏暂停，恢复立即查询', async () => {
    login();
    const disposeIm = mountHealthyIm();
    try {
      renderHook(() => useEventPolling());
      await act(async () => {
        await Promise.resolve();
      });
      expect(collect).toHaveBeenCalledTimes(1);
      await advance(interval);
      expect(collect).toHaveBeenCalledTimes(2);
      act(() => handleHostActivityPayload({ visible: false }));
      await advance(2 * interval);
      expect(collect).toHaveBeenCalledTimes(2);
      await act(async () => {
        handleHostActivityPayload({ visible: true });
      });
      expect(collect).toHaveBeenCalledTimes(3);
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      act(() => document.dispatchEvent(new Event('visibilitychange')));
      await advance(2 * interval);
      expect(collect).toHaveBeenCalledTimes(3);
      hidden.mockReturnValue(false);
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(collect).toHaveBeenCalledTimes(4);
    } finally {
      disposeIm();
    }
  });

  it.each(['logout', 'unmount'])(
    '事件清理在 %s 后迟到完成不会复活轮询',
    async (ending) => {
      login();
      collect.mockResolvedValue(events);
      const finish = holdClear();
      const { unmount } = renderHook(() => useEventPolling());
      await act(async () => {
        await Promise.resolve();
      });
      expect(emissionsFor('test-event')).toHaveLength(1);
      expect(clear).toHaveBeenCalledTimes(1);
      act(() => {
        if (ending === 'logout') UserService.logout();
        else unmount();
      });
      await act(async () => {
        finish();
        await vi.advanceTimersByTimeAsync(2 * interval);
      });
      expect(collect).toHaveBeenCalledTimes(1);
      expect(emissionsFor('test-event')).toHaveLength(1);
      expect(emissionsFor(EVENT_NAMES.AUTH_SESSION_CLEARED)).toHaveLength(
        ending === 'logout' ? 1 : 0,
      );
    },
  );

  it('旧登录会话的 clear 不能干扰重新登录后的轮询', async () => {
    login();
    const disposeIm = mountHealthyIm();
    try {
      collect.mockResolvedValueOnce(events).mockResolvedValue(empty);
      const finish = holdClear();
      renderHook(() => useEventPolling());
      await act(async () => {
        await Promise.resolve();
      });
      await act(async () => {
        UserService.logout();
        login();
      });
      expect(emissionsFor(EVENT_NAMES.AUTH_SESSION_CLEARED)).toHaveLength(1);
      expect(emissionsFor('test-event')).toHaveLength(1);
      expect(collect).toHaveBeenCalledTimes(2);
      await act(async () => {
        finish();
        await Promise.resolve();
      });
      expect(collect).toHaveBeenCalledTimes(2);
      await advance(interval);
      expect(collect).toHaveBeenCalledTimes(3);
    } finally {
      disposeIm();
    }
  });

  it('清理期间隐藏再恢复，清理完成后继续查询且不并发', async () => {
    login();
    const disposeIm = mountHealthyIm();
    try {
      collect.mockResolvedValueOnce(events).mockResolvedValue(empty);
      const finish = holdClear();
      renderHook(() => useEventPolling());
      await act(async () => {
        await Promise.resolve();
      });
      act(() => {
        handleHostActivityPayload({ visible: false });
        handleHostActivityPayload({ visible: true });
      });
      expect(collect).toHaveBeenCalledTimes(1);
      await act(async () => {
        finish();
        await Promise.resolve();
      });
      await advance(interval - 1);
      expect(collect).toHaveBeenCalledTimes(1);
      await advance(1);
      expect(collect).toHaveBeenCalledTimes(2);
    } finally {
      disposeIm();
    }
  });
});
