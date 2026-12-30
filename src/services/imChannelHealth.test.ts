import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  loggedIn: true,
  hostVisible: true,
  hostListeners: new Set<(visible: boolean) => void>(),
  channelSnap: {
    partnerEnabled: true,
    subscribed: true,
    connState: 'connected' as string,
    realtimeHealthy: true,
  },
  channelListeners: new Set<() => void>(),
}));

vi.mock('@/services/userService', () => ({
  getCurrentLoginStatus: () => mocks.loggedIn,
}));
vi.mock('@/services/hostVisibility', () => ({
  getHostVisibility: () => mocks.hostVisible,
  subscribeHostVisibility: (listener: (visible: boolean) => void) => {
    mocks.hostListeners.add(listener);
    return () => mocks.hostListeners.delete(listener);
  },
}));
vi.mock('@/services/imEventBridge', () => ({
  imRealtimeChannelState: {
    getSnapshot: () => mocks.channelSnap,
    subscribe: (listener: () => void) => {
      mocks.channelListeners.add(listener);
      return () => mocks.channelListeners.delete(listener);
    },
  },
}));

import { createImChannelHealthMonitor } from './imChannelHealth';

const setHostVisible = (visible: boolean) => {
  mocks.hostVisible = visible;
  mocks.hostListeners.forEach((listener) => listener(visible));
};

const setDocumentVisibility = (state: DocumentVisibilityState) => {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: state,
  });
};

const setChannelState = (connState: string, subscribed = true) => {
  mocks.channelSnap = {
    partnerEnabled: true,
    subscribed,
    connState,
    realtimeHealthy: subscribed && connState === 'connected',
  };
  mocks.channelListeners.forEach((listener) => listener());
};

const createOptions = (
  overrides: Partial<Parameters<typeof createImChannelHealthMonitor>[0]> = {},
) => ({
  isPartnerEnabled: () => true,
  isAuthExpired: () => false,
  isImMounted: () => true,
  isImActive: () => false,
  ensureMounted: vi.fn(),
  reloadMicroApp: vi.fn(),
  resubscribe: vi.fn(),
  ...overrides,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  mocks.loggedIn = true;
  mocks.hostVisible = true;
  mocks.hostListeners.clear();
  mocks.channelListeners.clear();
  setDocumentVisibility('visible');
  setChannelState('connected', true);
  delete window.__im;
});

afterEach(() => {
  delete window.__im;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('IM 信道健康巡检与自愈', () => {
  it('桌面 host-activity 恢复可见时对 connected 主动验活', async () => {
    const checkConnection = vi.fn(() => 'probed' as const);
    window.__im = {
      customEventSubscriberCount: () => 1,
      checkConnection,
      getHealthDiagnostics: () => ({
        connState: 'connected',
        userId: '1',
        hasOpenSocket: true,
        lastPongAt: Date.now(),
      }),
    };
    const monitor = createImChannelHealthMonitor(createOptions());
    try {
      setHostVisible(false);
      setHostVisible(true);
      await Promise.resolve();
      expect(checkConnection).toHaveBeenCalledOnce();
    } finally {
      monitor.dispose();
    }
  });

  it('浏览器标签页 visibilitychange 恢复可见时同样主动验活', async () => {
    const checkConnection = vi.fn(() => 'probed' as const);
    window.__im = {
      customEventSubscriberCount: () => 1,
      checkConnection,
      getHealthDiagnostics: () => ({
        connState: 'connected',
        userId: '1',
        hasOpenSocket: true,
        lastPongAt: Date.now(),
      }),
    };
    const monitor = createImChannelHealthMonitor(createOptions());
    try {
      // 浏览器端 hostVisible 恒为 true，仅靠 document.visibilityState 切换。
      setDocumentVisibility('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
      expect(checkConnection).not.toHaveBeenCalled();

      setDocumentVisibility('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
      expect(checkConnection).toHaveBeenCalledOnce();
    } finally {
      monitor.dispose();
    }
  });

  it('reconnecting 卡死超时先验活，持续失败且非通话/非活跃页才升级 reload', async () => {
    const checkConnection = vi.fn(() => 'recovering' as const);
    const recoverConnection = vi.fn(async () => false);
    const reloadMicroApp = vi.fn();
    let callActive = false;
    setChannelState('reconnecting', true);
    window.__im = {
      customEventSubscriberCount: () => 1,
      checkConnection,
      recoverConnection,
      getHealthDiagnostics: () => ({
        connState: 'reconnecting',
        userId: '1',
        callActive,
      }),
    };
    const monitor = createImChannelHealthMonitor(
      createOptions({
        reloadMicroApp,
        normalBackoffMs: [10_000],
      }),
    );
    try {
      await vi.advanceTimersByTimeAsync(60_000);
      expect(checkConnection).toHaveBeenCalled();
      expect(recoverConnection).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(60_000);
      expect(recoverConnection).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(recoverConnection).toHaveBeenCalledTimes(2);

      // 通话中绝不 reload。
      callActive = true;
      await vi.advanceTimersByTimeAsync(30_000);
      expect(reloadMicroApp).not.toHaveBeenCalled();

      callActive = false;
      await vi.advanceTimersByTimeAsync(30_000);
      expect(reloadMicroApp).toHaveBeenCalledOnce();
    } finally {
      monitor.dispose();
    }
  });

  it('idle 恢复重试带退避，连续失败两次后在非活跃非通话页 reload', async () => {
    const recoverConnection = vi.fn(async () => false);
    const reloadMicroApp = vi.fn();
    setChannelState('idle', true);
    window.__im = {
      customEventSubscriberCount: () => 1,
      recoverConnection,
      getHealthDiagnostics: () => ({
        connState: 'idle',
        userId: null,
        authProbe: 'idle',
        callActive: false,
      }),
    };
    const monitor = createImChannelHealthMonitor(
      createOptions({
        reloadMicroApp,
        normalBackoffMs: [30_000, 60_000],
      }),
    );
    try {
      await monitor.checkNow('interval');
      expect(recoverConnection).toHaveBeenCalledTimes(1);
      // 第一次失败后退避 30 秒。
      await vi.advanceTimersByTimeAsync(29_999);
      expect(recoverConnection).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(recoverConnection).toHaveBeenCalledTimes(2);
      // 第二次失败后退避 60 秒，并升级 reload。
      await vi.advanceTimersByTimeAsync(30_000);
      expect(reloadMicroApp).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(reloadMicroApp).toHaveBeenCalledOnce();
    } finally {
      monitor.dispose();
    }
  });

  it.each([
    { kickedReason: 'too_many_devices', rejectCode: null },
    { kickedReason: null, rejectCode: 'IM_10429' },
  ])(
    '多端/配额限制 %o 在后台绝不抢连，切回前台且过冷却后温和重探',
    async ({ kickedReason, rejectCode }) => {
      const recoverConnection = vi.fn(async () => true);
      setChannelState('closed', true);
      window.__im = {
        customEventSubscriberCount: () => 1,
        recoverConnection,
        getHealthDiagnostics: () => ({
          connState: kickedReason ? 'closed' : 'rejected',
          userId: '1',
          kickedReason,
          rejectCode,
          callActive: false,
        }),
      };
      const monitor = createImChannelHealthMonitor(
        createOptions({ kickedBackoffMs: [60_000] }),
      );
      try {
        setHostVisible(false);
        setDocumentVisibility('hidden');
        await monitor.checkNow('interval');
        expect(recoverConnection).not.toHaveBeenCalled();

        setDocumentVisibility('visible');
        setHostVisible(true);
        await Promise.resolve();
        expect(recoverConnection).toHaveBeenCalledTimes(1);

        // 冷却期内不再抢连。
        await monitor.checkNow('interval');
        expect(recoverConnection).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(recoverConnection).toHaveBeenCalledTimes(2);
      } finally {
        monitor.dispose();
      }
    },
  );

  it('多端踢线后短暂重连再被踢仍保留冷却，持续稳定连接满阈值才重置', async () => {
    const recoverConnection = vi.fn(async () => true);
    let connState: 'closed' | 'connected' = 'closed';
    setChannelState('closed', true);
    window.__im = {
      customEventSubscriberCount: () => 1,
      recoverConnection,
      getHealthDiagnostics: () => ({
        connState,
        userId: '1',
        kickedReason: connState === 'closed' ? 'too_many_devices' : null,
        hasOpenSocket: connState === 'connected',
        lastPongAt: Date.now(),
        callActive: false,
      }),
    };
    const monitor = createImChannelHealthMonitor(
      createOptions({
        kickedBackoffMs: [60_000, 180_000],
        stableConnectionMs: 60_000,
      }),
    );
    try {
      await monitor.checkNow('interval');
      expect(recoverConnection).toHaveBeenCalledTimes(1);

      // 1 秒内短暂连接成功又被踢，不得立刻二次抢连。
      connState = 'connected';
      setChannelState('connected', true);
      await vi.advanceTimersByTimeAsync(1_000);
      connState = 'closed';
      setChannelState('closed', true);
      await monitor.checkNow('online');
      expect(recoverConnection).toHaveBeenCalledTimes(1);

      // 仍需等待 60s 冷却完成。
      await vi.advanceTimersByTimeAsync(58_999);
      expect(recoverConnection).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(recoverConnection).toHaveBeenCalledTimes(2);

      // 第二次踢线冷却已升级为 180s；持续稳定 connected 满 60s 后冷却才重置。
      connState = 'connected';
      setChannelState('connected', true);
      await monitor.checkNow('interval');
      await vi.advanceTimersByTimeAsync(60_000);
      connState = 'closed';
      setChannelState('closed', true);
      await monitor.checkNow('interval');
      expect(recoverConnection).toHaveBeenCalledTimes(3);
    } finally {
      monitor.dispose();
    }
  });

  it.each([
    { kickedReason: 'account_disabled', rejectCode: null },
    { kickedReason: null, rejectCode: 'IM_10403' },
  ])('账号停用 %o 不重连', async ({ kickedReason, rejectCode }) => {
    const recoverConnection = vi.fn(async () => true);
    setChannelState('closed', true);
    window.__im = {
      customEventSubscriberCount: () => 1,
      recoverConnection,
      getHealthDiagnostics: () => ({
        connState: 'closed',
        userId: '1',
        kickedReason,
        rejectCode,
      }),
    };
    const monitor = createImChannelHealthMonitor(createOptions());
    try {
      await monitor.checkNow('interval');
      await monitor.checkNow('online');
      expect(recoverConnection).not.toHaveBeenCalled();
    } finally {
      monitor.dispose();
    }
  });

  it('宿主事件订阅丢失时自动重新订阅', async () => {
    const resubscribe = vi.fn();
    window.__im = {
      customEventSubscriberCount: () => 0,
      getHealthDiagnostics: () => ({
        connState: 'connected',
        userId: '1',
        hasOpenSocket: true,
        lastPongAt: Date.now(),
      }),
    };
    const monitor = createImChannelHealthMonitor(
      createOptions({ resubscribe }),
    );
    try {
      await monitor.checkNow('interval');
      expect(resubscribe).toHaveBeenCalledOnce();
    } finally {
      monitor.dispose();
    }
  });

  it('dispose 与登出后清理定时器且不再触发恢复', async () => {
    const reloadMicroApp = vi.fn();
    const monitor = createImChannelHealthMonitor(
      createOptions({ isImMounted: () => false, reloadMicroApp }),
    );
    monitor.dispose();
    await vi.advanceTimersByTimeAsync(120_000);
    setHostVisible(false);
    setHostVisible(true);
    window.dispatchEvent(new Event('online'));
    expect(reloadMicroApp).not.toHaveBeenCalled();

    const ensureMounted = vi.fn();
    mocks.loggedIn = false;
    const monitor2 = createImChannelHealthMonitor(
      createOptions({ isImMounted: () => false, ensureMounted }),
    );
    try {
      await vi.advanceTimersByTimeAsync(120_000);
      expect(ensureMounted).not.toHaveBeenCalled();
    } finally {
      monitor2.dispose();
    }
  });
});
