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
  hostListener: undefined as undefined | (() => void),
  loginListener: undefined as undefined | (() => void),
}));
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
  Object.assign(mocks, {
    loggedIn: true,
    desktop: true,
    shellWindow: false,
    visible: true,
    hidden: false,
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
  it('客户端主窗口按 30 秒配置，锁屏和隐藏时继续处理事件，登出后停止', async () => {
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

  it.each([
    { desktop: false, shellWindow: false },
    { desktop: true, shellWindow: true },
  ])(
    '浏览器及独立窗口不可见时暂停，恢复可见后请求：%o',
    ({ desktop, shellWindow }) => {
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
