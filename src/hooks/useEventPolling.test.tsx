import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  run: vi.fn(),
  cancel: vi.fn(),
  clear: vi.fn(),
  emit: vi.fn(),
  options: undefined as any,
  loggedIn: true,
  desktop: true,
  shellWindow: false,
  visible: true,
  hidden: false,
  realtimeHealthy: false,
  channelSnap: {
    partnerEnabled: false,
    subscribed: false,
    connState: 'unmounted' as string,
    realtimeHealthy: false,
  },
  channelListeners: new Set<() => void>(),
  hostListener: undefined as undefined | (() => void),
  loginListener: undefined as undefined | (() => void),
}));
const setRealtimeHealthy = (value: boolean) => {
  mocks.realtimeHealthy = value;
  mocks.channelSnap = {
    partnerEnabled: value,
    subscribed: value,
    connState: value ? 'connected' : 'unmounted',
    realtimeHealthy: value,
  };
  mocks.channelListeners.forEach((listener) => listener());
};
vi.mock('umi', () => ({
  useRequest: (_service: unknown, options: unknown) => {
    mocks.options = options;
    return { run: mocks.run, cancel: mocks.cancel };
  },
}));
vi.mock('antd', () => ({
  Modal: { useModal: () => [{ confirm: vi.fn() }, null] },
}));
vi.mock('@ant-design/icons', () => ({ ExclamationCircleFilled: () => null }));
vi.mock('@/services/event', () => ({
  apiCollectEvent: vi.fn(),
  apiClearEvent: mocks.clear,
}));
vi.mock('@/services/i18nRuntime', () => ({ dict: (key: string) => key }));
vi.mock('@/services/imEventBridge', () => ({
  imRealtimeChannelState: {
    getSnapshot: () => mocks.channelSnap,
    subscribe: (listener: () => void) => {
      mocks.channelListeners.add(listener);
      return () => mocks.channelListeners.delete(listener);
    },
  },
}));
vi.mock('@/services/userService', () => ({
  getCurrentLoginStatus: () => mocks.loggedIn,
  subscribeLoginStatus: (listener: () => void) => {
    mocks.loginListener = listener;
    return () => {
      mocks.loginListener = undefined;
    };
  },
}));
vi.mock('@/services/hostVisibility', () => ({
  getHostVisibility: () => mocks.visible,
  subscribeHostVisibility: (listener: () => void) => {
    mocks.hostListener = listener;
    return () => {
      mocks.hostListener = undefined;
    };
  },
}));
vi.mock('@/utils/hostBridge', () => ({
  isDesktopHost: () => mocks.desktop,
  isShellWindow: () => mocks.shellWindow,
}));
vi.mock('@/utils/eventBus', () => ({ default: { emit: mocks.emit } }));

import useEventPolling from './useEventPolling';

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  mocks.channelListeners.clear();
  Object.assign(mocks, {
    loggedIn: true,
    desktop: true,
    shellWindow: false,
    visible: true,
    hidden: false,
    realtimeHealthy: false,
    channelSnap: {
      partnerEnabled: false,
      subscribed: false,
      connState: 'unmounted',
      realtimeHealthy: false,
    },
    hostListener: undefined,
    loginListener: undefined,
  });
  mocks.clear.mockResolvedValue(undefined);
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => mocks.hidden,
  });
});
afterEach(() => {
  delete (document as any).hidden;
  vi.useRealTimers();
});

describe('事件收集轮询', () => {
  it('未开伙伴或 IM WS 未连通时使用 5 秒间隔', async () => {
    renderHook(() => useEventPolling());
    expect(mocks.options.pollingInterval).toBe(5_000);
    await act(async () => {
      await mocks.options.onSuccess({
        hasEvent: true,
        eventList: [{ type: 'message', event: { id: 1 } }],
      });
    });
    expect(mocks.run).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(4_999));
    expect(mocks.run).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(1));
    expect(mocks.run).toHaveBeenCalledTimes(2);
  });

  it('已开伙伴且 IM WS 连通时，客户端主窗口按 30 秒配置，锁屏和隐藏时继续处理事件，登出后停止', async () => {
    setRealtimeHealthy(true);
    renderHook(() => useEventPolling());
    expect(mocks.options.pollingInterval).toBe(30_000);
    expect(mocks.options.pollingWhenHidden).toBe(true);
    expect(mocks.run).toHaveBeenCalledTimes(1);
    act(() => {
      mocks.visible = false;
      mocks.hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(mocks.cancel).not.toHaveBeenCalled();
    await act(async () => {
      await mocks.options.onSuccess({
        hasEvent: true,
        eventList: [{ type: 'message', event: { id: 1 } }],
      });
    });
    expect(mocks.emit).toHaveBeenCalledWith('message', { id: 1 });
    expect(mocks.clear).toHaveBeenCalledOnce();
    expect(mocks.run).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(29_999));
    expect(mocks.run).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(1));
    expect(mocks.run).toHaveBeenCalledTimes(2);
    act(() => {
      mocks.loggedIn = false;
      mocks.loginListener?.();
    });
    expect(mocks.cancel).toHaveBeenCalledTimes(2);
  });

  it('IM 断开立即降级回 5 秒并补拉，恢复连通后重排到 30 秒', () => {
    setRealtimeHealthy(true);
    renderHook(() => useEventPolling());
    expect(mocks.options.pollingInterval).toBe(30_000);
    expect(mocks.run).toHaveBeenCalledTimes(1);

    act(() => setRealtimeHealthy(false));
    expect(mocks.options.pollingInterval).toBe(5_000);
    expect(mocks.cancel).toHaveBeenCalledTimes(1);
    expect(mocks.run).toHaveBeenCalledTimes(2);

    act(() => setRealtimeHealthy(true));
    expect(mocks.options.pollingInterval).toBe(30_000);
    expect(mocks.cancel).toHaveBeenCalledTimes(2);
    expect(mocks.run).toHaveBeenCalledTimes(2);
    act(() => vi.advanceTimersByTime(29_999));
    expect(mocks.run).toHaveBeenCalledTimes(2);
    act(() => vi.advanceTimersByTime(1));
    expect(mocks.run).toHaveBeenCalledTimes(3);
  });

  it.each([
    { desktop: false, shellWindow: false },
    { desktop: true, shellWindow: true },
  ])(
    '浏览器及独立窗口不可见时暂停，恢复可见后请求：%o',
    ({ desktop, shellWindow }) => {
      setRealtimeHealthy(true);
      Object.assign(mocks, { desktop, shellWindow });
      renderHook(() => useEventPolling());
      expect(mocks.options.pollingInterval).toBe(30_000);
      expect(mocks.options.pollingWhenHidden).toBe(false);
      act(() => {
        mocks.hidden = true;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(mocks.cancel).toHaveBeenCalledOnce();
      act(() => {
        mocks.hidden = false;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(mocks.run).toHaveBeenCalledTimes(2);
    },
  );

  it('登出后迟到的事件清除响应不重新启动轮询', async () => {
    let finish!: () => void;
    mocks.clear.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    renderHook(() => useEventPolling());
    let handling!: Promise<void>;
    act(() => {
      handling = mocks.options.onSuccess({ hasEvent: true, eventList: [] });
    });
    act(() => {
      mocks.loggedIn = false;
      mocks.loginListener?.();
    });
    await act(async () => {
      finish();
      await handling;
    });
    expect(mocks.run).toHaveBeenCalledOnce();
  });
});
