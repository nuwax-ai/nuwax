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
const setChannelState = (
  partnerEnabled: boolean,
  connState: 'unmounted' | 'connected' | 'closed' = partnerEnabled
    ? 'connected'
    : 'unmounted',
) => {
  const subscribed = connState !== 'unmounted';
  mocks.channelSnap = {
    partnerEnabled,
    subscribed,
    connState,
    realtimeHealthy: partnerEnabled && subscribed && connState === 'connected',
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
  it('未开伙伴时使用 5 秒间隔', async () => {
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

  it('已开伙伴时即使 IM 断开或未挂载也保持 30 秒，客户端主窗口锁屏和隐藏时继续运行，登出后停止', async () => {
    setChannelState(true, 'unmounted');
    renderHook(() => useEventPolling());
    expect(mocks.options.pollingInterval).toBe(30_000);
    expect(mocks.options.pollingWhenHidden).toBe(true);
    expect(mocks.run).toHaveBeenCalledTimes(1);

    act(() => setChannelState(true, 'closed'));
    expect(mocks.options.pollingInterval).toBe(30_000);
    expect(mocks.cancel).not.toHaveBeenCalled();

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

  it('仅伙伴配置关闭时才降级回 5 秒并补拉，重新开启后重排到 30 秒', () => {
    setChannelState(true, 'connected');
    renderHook(() => useEventPolling());
    expect(mocks.options.pollingInterval).toBe(30_000);
    expect(mocks.run).toHaveBeenCalledTimes(1);

    act(() => setChannelState(true, 'closed'));
    expect(mocks.options.pollingInterval).toBe(30_000);
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.run).toHaveBeenCalledTimes(1);

    act(() => setChannelState(false, 'unmounted'));
    expect(mocks.options.pollingInterval).toBe(5_000);
    expect(mocks.cancel).toHaveBeenCalledTimes(1);
    expect(mocks.run).toHaveBeenCalledTimes(2);

    act(() => setChannelState(true, 'unmounted'));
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
      setChannelState(true, 'connected');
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
