import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  collect: vi.fn(),
  clear: vi.fn(),
  emit: vi.fn(),
  loggedIn: true,
  loginListener: undefined as undefined | (() => void),
}));
vi.mock('umi', async () => ({
  useRequest: (await import('ahooks')).useRequest,
}));
vi.mock('antd', () => ({
  Modal: { useModal: () => [{ confirm: vi.fn() }, null] },
}));
vi.mock('@ant-design/icons', () => ({ ExclamationCircleFilled: () => null }));
vi.mock('@/services/event', () => ({
  apiCollectEvent: mocks.collect,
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
  getHostVisibility: () => false,
  subscribeHostVisibility: () => () => {},
}));
vi.mock('@/utils/hostBridge', () => ({
  isDesktopHost: () => true,
  isShellWindow: () => false,
}));
vi.mock('@/utils/eventBus', () => ({ default: { emit: mocks.emit } }));

import useEventPolling from './useEventPolling';

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  mocks.loggedIn = true;
  mocks.collect.mockResolvedValue({ hasEvent: false, eventList: [] });
  mocks.clear.mockResolvedValue(undefined);
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    value: true,
  });
});
afterEach(() => {
  delete (document as any).hidden;
  vi.useRealTimers();
});

it('隐藏状态下通过真实 useRequest 每 30 秒请求，处理事件后也遵守间隔，登出即停止', async () => {
  mocks.collect.mockResolvedValueOnce({
    hasEvent: true,
    eventList: [{ type: 'message', event: { id: 1 } }],
  });
  const view = renderHook(() => useEventPolling());
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(mocks.collect).toHaveBeenCalledTimes(1);
  expect(mocks.emit).toHaveBeenCalledWith('message', { id: 1 });
  expect(mocks.clear).toHaveBeenCalledOnce();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(29_999);
  });
  expect(mocks.collect).toHaveBeenCalledTimes(1);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(mocks.collect).toHaveBeenCalledTimes(2);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(30_000);
  });
  expect(mocks.collect).toHaveBeenCalledTimes(3);
  act(() => {
    mocks.loggedIn = false;
    mocks.loginListener?.();
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60_000);
  });
  expect(mocks.collect).toHaveBeenCalledTimes(3);
  view.unmount();
});
