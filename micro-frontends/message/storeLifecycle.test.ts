import { renderHook } from '@testing-library/react';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

/** 对固定 main 真源应用正式 patch，验证实际 store，而不是复刻一个测试实现。 */
const adapterDir = path.resolve('micro-frontends/message');
const workspace = path.resolve(adapterDir, '../..');
const sourceRepo = path.join(workspace, 'submodules/nuwax-im');
let fixture: string;
let source: string;
let chat: any;
let runtime: any;
let notifications: any;
let bridge: any;
let reconcile: any;
let recovery: any;
let channelHealth: any;
const sockets: any[] = [];
const me = vi.fn();
const roomInfoSafe = vi.fn();
const reports = { answered: vi.fn(), ended: vi.fn(), declined: vi.fn() };
const unreadTotal = vi.fn();
const register = vi.fn();
const unregister = vi.fn();
const reportRead = vi.fn();
const originalBridge = (window as any).NuwaClawBridge;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((finish, fail) => {
    reject = fail;
    resolve = finish;
  });
  return { promise, resolve, reject };
}

async function settle() {
  for (let i = 0; i < 16; i += 1) await Promise.resolve();
}

function setVisibility(value: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value,
  });
}

beforeAll(async () => {
  mkdirSync(path.join(workspace, '.cache'), { recursive: true });
  fixture = mkdtempSync(path.join(workspace, '.cache/message-store-test-'));
  const archive = execFileSync(
    'git',
    [
      '-C',
      sourceRepo,
      'archive',
      JSON.parse(readFileSync(path.join(adapterDir, 'adapter.json'), 'utf8'))
        .pin,
      // 正式补丁同时涉及源码与测试配置，固定提交的前端目录是完整输入。
      'nuwax-im-web',
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  execFileSync('tar', ['-x', '-C', fixture], { input: archive });
  // 避免 git apply 误认宿主的 .cache 忽略路径而静默跳过。
  execFileSync('git', ['init', '-q'], { cwd: fixture });
  execFileSync('git', ['apply', path.join(adapterDir, 'adapter.patch')], {
    cwd: fixture,
  });
  cpSync(
    path.join(adapterDir, 'overlay/src/hostRuntime.ts'),
    path.join(fixture, 'nuwax-im-web/src/hostRuntime.ts'),
  );
  cpSync(
    path.join(adapterDir, 'overlay/src/unreadReconcile.ts'),
    path.join(fixture, 'nuwax-im-web/src/unreadReconcile.ts'),
  );
  source = path.join(fixture, 'nuwax-im-web/src');
  cpSync(
    path.join(adapterDir, 'overlay/src/callRecovery.ts'),
    path.join(source, 'callRecovery.ts'),
  );
  cpSync(
    path.join(adapterDir, 'overlay/src/sessionRecovery.ts'),
    path.join(source, 'sessionRecovery.ts'),
  );
  cpSync(
    path.join(adapterDir, 'overlay/src/channelHealth.ts'),
    path.join(source, 'channelHealth.ts'),
  );

  vi.doMock(path.join(source, 'lib/pinyinMatch.ts'), () => ({
    pinyinIncludes: (target: string, query: string) =>
      target.toLowerCase().includes(query.toLowerCase()),
  }));
  vi.doMock(path.join(source, 'lib/contactGroup.ts'), () => ({
    groupContacts: (list: unknown[]) => list,
  }));
  vi.doMock(path.join(source, 'authMode.ts'), () => ({
    isPlatformMode: true,
    PLATFORM_LOGIN_URL: '/login',
  }));
  vi.doMock(path.join(source, 'api/index.ts'), () => ({
    authApi: { me },
    callApi: reports,
    meetingPublicApi: { roomInfoSafe },
    contactApi: { list: vi.fn().mockResolvedValue([]) },
    convApi: { list: vi.fn().mockResolvedValue({ records: [] }) },
    deviceApi: { register, unregister },
    msgApi: {},
    readApi: { report: reportRead },
    stickerApi: {},
    syncApi: { unreadTotal },
  }));
  vi.doMock(path.join(source, 'api/client.ts'), () => ({
    ApiError: class ApiError extends Error {},
    tokenStore: {
      get: vi.fn(() => null),
      userId: vi.fn(() => null),
      userName: vi.fn(() => null),
      set: vi.fn(),
      clear: vi.fn(),
    },
  }));
  vi.doMock(path.join(source, 'ws/ImSocket.ts'), () => ({
    ImSocket: class {
      listeners = {};
      active = false;
      connected = false;
      stopReconnect = false;
      manualClose = false;
      connect = vi.fn(() => {
        this.active = true;
        this.connected = true;
        this.stopReconnect = false;
        this.manualClose = false;
      });
      disconnect = vi.fn(() => {
        this.active = false;
        this.connected = false;
        this.stopReconnect = true;
        this.manualClose = true;
      });
      checkHealth = vi.fn(() =>
        this.stopReconnect || this.manualClose
          ? 'stopped'
          : this.connected
          ? 'probed'
          : 'healthy',
      );
      getHealthDiagnostics = vi.fn(() => ({
        state: this.connected ? 'connected' : 'closed',
        stopReconnect: this.stopReconnect,
        manualClose: this.manualClose,
        lastPongAt: 0,
        pingsSincePong: 0,
        hasOpenSocket: this.connected,
      }));
      sendReadReport = vi.fn();
      sendRecvAck = vi.fn();
      constructor() {
        sockets.push(this);
      }
    },
  }));
  // 标签页仲裁依赖 BroadcastChannel 探测定时器，先用真实时钟完成一次。
  const protocol = await import(
    /* @vite-ignore */ path.join(source, 'ws/protocol.ts')
  );
  await protocol.ensureUniqueTabId();
  vi.useFakeTimers();
  chat = await import(/* @vite-ignore */ path.join(source, 'store/chat.ts'));
  runtime = await import(
    /* @vite-ignore */ path.join(source, 'hostRuntime.ts')
  );
  notifications = await import(
    /* @vite-ignore */ path.join(source, 'lib/notify.ts')
  );
  recovery = await import(
    /* @vite-ignore */ path.join(source, 'sessionRecovery.ts')
  );
  reconcile = await import(
    /* @vite-ignore */ path.join(source, 'unreadReconcile.ts')
  );
  channelHealth = await import(
    /* @vite-ignore */ path.join(source, 'channelHealth.ts')
  );
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  delete (window as any).NuwaClawBridge;
  localStorage.clear();
  register.mockResolvedValue(undefined);
  unregister.mockResolvedValue(undefined);
  reportRead.mockResolvedValue({ advanced: true, readSeqAfter: 2 });
  unreadTotal.mockResolvedValue({ total: 0 });
  me.mockResolvedValue({ userId: '101', userName: '用户一' });
  chat.beginImEmbeddedSession();
  runtime.beginMessageRuntime(document.createElement('div'), {}, true);
});

afterEach(() => {
  chat.disposeImEmbeddedSession();
  notifications.disposeImNotifications();
  runtime.endMessageRuntime();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setVisibility('visible');
  localStorage.clear();
  (window as any).NuwaClawBridge = originalBridge;
});

afterAll(() => {
  rmSync(fixture, { recursive: true, force: true });
});

describe('嵌入会议的离会保护', () => {
  it('会中切换主站菜单保留会议，关闭主文档时仍拦截卸载', async () => {
    const { useLeaveGuard } = await import(
      /* @vite-ignore */ path.join(source, 'lib/leaveGuard.ts')
    );
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const pushState = vi
      .spyOn(window.history, 'pushState')
      .mockImplementation(() => {});
    const leave = vi.fn();
    const previousUrl = window.location.href;
    const previousState = window.history.state;
    const guard = renderHook(() => useLeaveGuard(true, leave));
    try {
      for (const path of ['/repo', '/']) {
        window.history.replaceState(null, '', path);
        window.dispatchEvent(
          Object.assign(new PopStateEvent('popstate'), {
            singleSpa: true,
            singleSpaTrigger: 'pushState',
          }),
        );
        runtime.updateMessageRuntime({ path, active: false });
      }
      expect(confirm).not.toHaveBeenCalled();
      expect(leave).not.toHaveBeenCalled();
      expect(pushState).not.toHaveBeenCalled();
      expect(
        window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
      ).toBe(false);
    } finally {
      guard.unmount();
      window.history.replaceState(previousState, '', previousUrl);
    }
    expect(
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })),
    ).toBe(true);
  });
});

describe('消息 main store 的正式适配生命周期', () => {
  it('重连立即补拉未读总数并通过真实监听桥更新导航', async () => {
    expect(await chat.useChatStore.getState().probePlatformSession()).toBe(
      true,
    );
    await settle();
    chat.useChatStore.setState({
      syncIncremental: vi.fn().mockResolvedValue(undefined),
      loadConversations: vi.fn().mockResolvedValue(undefined),
      loadContacts: vi.fn().mockResolvedValue(undefined),
    });
    const events = await import(
      /* @vite-ignore */ path.join(source, 'lib/imBridge.ts')
    );
    const updated = vi.fn();
    const off = events.onImUnreadChange(updated);
    try {
      unreadTotal.mockClear().mockResolvedValue({ total: 12 });
      sockets.at(-1).listeners.onReconnected();
      await settle();
      expect(unreadTotal).toHaveBeenCalledOnce();
      expect(chat.useChatStore.getState().unreadTotal).toBe(12);
      expect(updated).toHaveBeenLastCalledWith({ total: 12 });
    } finally {
      off();
    }
  });

  it('监听桥跟随重建后的真实 store，卸载后旧 store 不再推未读或覆盖快照', async () => {
    bridge = await import(
      /* @vite-ignore */ path.join(source, 'lib/imBridge.ts')
    );
    const unread = vi.fn();
    const off = bridge.onImUnreadChange(unread);
    try {
      const previous = chat.useChatStore;
      previous.setState({ userId: '101', unreadTotal: 100 });
      expect(unread).toHaveBeenLastCalledWith({ total: 100 });
      expect(bridge.getImBridgeSnapshot().unreadTotal).toBe(100);
      chat.disposeImEmbeddedSession();
      previous.setState({ unreadTotal: 200 });
      expect(unread).toHaveBeenCalledOnce();
      expect(bridge.getImBridgeSnapshot()).toMatchObject({
        unreadTotal: 0,
        userId: null,
      });
      chat.beginImEmbeddedSession();
      chat.useChatStore.setState({ userId: '102', unreadTotal: 7 });
      expect(unread).toHaveBeenLastCalledWith({ total: 7 });
      expect(bridge.getImBridgeSnapshot()).toMatchObject({
        unreadTotal: 7,
        userId: '102',
      });
      previous.setState({ unreadTotal: 300 });
      expect(unread).toHaveBeenCalledTimes(2);
      expect(bridge.getImBridgeSnapshot().unreadTotal).toBe(7);
    } finally {
      off();
    }
  });
  it('原生能力存在时不发 browser Notification、不请求浏览器权限，原开关仍写盘并转发', async () => {
    const forward = vi.fn().mockResolvedValue(undefined);
    (window as any).NuwaClawBridge = {
      im: { setNotificationEnabled: forward },
    };
    const permission = vi.fn().mockResolvedValue('denied');
    vi.stubGlobal('Notification', {
      permission: 'denied',
      requestPermission: permission,
    });
    const create = vi.fn();
    expect(notifications.notifyStateNow()).toBe('granted');
    expect(
      await notifications.requestNotifyPermission({
        secureContext: false,
        hasNotification: false,
        permission: 'denied',
      }),
    ).toBe('granted');
    expect(permission).not.toHaveBeenCalled();
    expect(
      notifications.pushNotify(
        { convId: '7', title: '消息', body: '内容' },
        {
          env: {
            secureContext: true,
            hasNotification: true,
            permission: 'granted',
          },
          enabled: true,
          hidden: true,
          force: true,
          create,
        },
      ),
    ).toBe(false);
    expect(create).not.toHaveBeenCalled();
    notifications.writeNotifyEnabled(false);
    expect(forward).toHaveBeenCalledWith(false);
    expect(localStorage.getItem('nuwax-im.notify')).toBe('0');
    expect(notifications.readNotifyEnabled()).toBe(false);
  });

  it('开关存储失败仍转发原生偏好，卸载后旧开关动作不能再影响壳', () => {
    const forward = vi.fn().mockResolvedValue(undefined);
    (window as any).NuwaClawBridge = {
      im: { setNotificationEnabled: forward },
    };
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => notifications.writeNotifyEnabled(false)).not.toThrow();
    expect(forward).toHaveBeenCalledWith(false);
    runtime.invalidateMessageRequests();
    notifications.writeNotifyEnabled(true);
    expect(forward).toHaveBeenCalledOnce();
  });

  it('卸载后晚到 whoami 不写状态、不注册设备、不建连', async () => {
    const request = deferred<{ userId: string; userName: string }>();
    me.mockReturnValueOnce(request.promise);
    const previous = chat.useChatStore;
    const socket = sockets.at(-1);
    const probe = previous.getState().probePlatformSession();
    expect(previous.getState().authProbe).toBe('probing');
    chat.disposeImEmbeddedSession();
    request.resolve({ userId: '101', userName: '用户一' });
    expect(await probe).toBe(false);
    expect(previous.getState().userId).toBeNull();
    expect(register).not.toHaveBeenCalled();
    expect(socket.connect).not.toHaveBeenCalled();
    expect(socket.listeners).toEqual({});
  });

  it('卸载后晚到设备注册不建连、不占据下一挂载探测', async () => {
    const request = deferred<void>();
    register.mockReturnValueOnce(request.promise);
    const previous = chat.useChatStore;
    const socket = sockets.at(-1);
    const probe = previous.getState().probePlatformSession();
    await settle();
    expect(register).toHaveBeenCalledOnce();
    chat.disposeImEmbeddedSession();
    chat.beginImEmbeddedSession();
    expect(chat.useChatStore).not.toBe(previous);
    expect(await chat.useChatStore.getState().probePlatformSession()).toBe(
      true,
    );
    request.resolve();
    expect(await probe).toBe(false);
    expect(socket.connect).not.toHaveBeenCalled();
    expect(sockets.at(-1).connect).toHaveBeenCalledOnce();
  });

  it('新挂载是独立 store/连接，已释放旧动作无法写进新身份', async () => {
    const previous = chat.useChatStore;
    const previousSocket = sockets.at(-1);
    expect(await previous.getState().probePlatformSession()).toBe(true);
    chat.beginImEmbeddedSession();
    const current = chat.useChatStore;
    expect(current).not.toBe(previous);
    expect(sockets.at(-1)).not.toBe(previousSocket);
    me.mockResolvedValueOnce({ userId: '202', userName: '用户二' });
    expect(await current.getState().probePlatformSession()).toBe(true);
    await previous
      .getState()
      .loginFromSession({ userId: '303', userName: '过期身份' });
    expect(current.getState().userId).toBe('202');
    expect(previousSocket.connect).toHaveBeenCalledOnce();
    expect(previousSocket.disconnect).toHaveBeenCalled();
    expect(unregister).not.toHaveBeenCalled();
  });

  it('隐藏仍保持连接和未读；切回才按真实焦点补报', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    expect(await chat.useChatStore.getState().probePlatformSession()).toBe(
      true,
    );
    const socket = sockets.at(-1);
    chat.useChatStore.setState({
      activeConvId: '7',
      convs: [{ convId: '7', unreadCount: 2, readSeq: 0 }],
      unreadTotal: 2,
      messagesByConv: { '7': [{ msgId: '9', convId: '7', seq: 2 }] },
    });
    runtime.updateMessageRuntime({ active: false, path: '/repo/doc/7' });
    chat.useChatStore.getState().reportRead('7');
    vi.advanceTimersByTime(30_000);
    expect(chat.useChatStore.getState().unreadTotal).toBe(2);
    expect(reportRead).not.toHaveBeenCalled();
    expect(socket.sendReadReport).not.toHaveBeenCalled();
    expect(socket.connected).toBe(true);
    runtime.updateMessageRuntime({ active: true, path: '/instant-message' });
    chat.useChatStore.getState().flushPendingRead();
    expect(chat.useChatStore.getState().unreadTotal).toBe(0);
    vi.advanceTimersByTime(500);
    expect(reportRead).toHaveBeenCalledWith(
      '7',
      expect.objectContaining({ readSeq: 2 }),
    );
    expect(socket.sendReadReport).not.toHaveBeenCalled();
  });

  it('IM 隐藏保活时周期对账仍刷新未读总数，未满间隔不请求', async () => {
    expect(await chat.useChatStore.getState().probePlatformSession()).toBe(
      true,
    );
    chat.useChatStore.setState({ unreadTotal: 2 });
    runtime.updateMessageRuntime({ active: false, path: '/repo/doc/7' });
    unreadTotal.mockClear();
    unreadTotal.mockResolvedValue({ total: 5 });
    const stop = reconcile.startUnreadReconcile();
    vi.advanceTimersByTime(reconcile.UNREAD_RECONCILE_INTERVAL_MS - 1);
    await settle();
    expect(unreadTotal).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    await settle();
    expect(unreadTotal).toHaveBeenCalledOnce();
    expect(chat.useChatStore.getState().unreadTotal).toBe(5);
    stop();
  });

  it('未登录或页面不可见时周期对账不请求', async () => {
    const stop = reconcile.startUnreadReconcile();
    vi.advanceTimersByTime(reconcile.UNREAD_RECONCILE_INTERVAL_MS);
    await settle();
    expect(unreadTotal).not.toHaveBeenCalled();
    expect(await chat.useChatStore.getState().probePlatformSession()).toBe(
      true,
    );
    unreadTotal.mockClear();
    setVisibility('hidden');
    vi.advanceTimersByTime(reconcile.UNREAD_RECONCILE_INTERVAL_MS);
    await settle();
    expect(unreadTotal).not.toHaveBeenCalled();
    stop();
  });

  it('回到前台立即对账；停止后定时器与监听都被清理', async () => {
    expect(await chat.useChatStore.getState().probePlatformSession()).toBe(
      true,
    );
    unreadTotal.mockClear();
    unreadTotal.mockResolvedValue({ total: 7 });
    const timersBefore = vi.getTimerCount();
    const stop = reconcile.startUnreadReconcile();
    expect(vi.getTimerCount()).toBe(timersBefore + 1);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(chat.useChatStore.getState().unreadTotal).toBe(7);
    stop();
    expect(vi.getTimerCount()).toBe(timersBefore);
    unreadTotal.mockClear();
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(unreadTotal).not.toHaveBeenCalled();
  });

  it('卸载清理心跳、已读窗口、焦点重试、缓存写定时器，保留磁盘数据', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    expect(await chat.useChatStore.getState().probePlatformSession()).toBe(
      true,
    );
    const cacheKey = 'nuwax-im.cache.v1.u.101.msgs.preserved';
    localStorage.setItem(cacheKey, 'retained');
    const socket = sockets.at(-1);
    chat.useChatStore.setState({
      activeConvId: '7',
      convs: [{ convId: '7', unreadCount: 2, readSeq: 0 }],
      unreadTotal: 2,
      messagesByConv: { '7': [{ msgId: '9', convId: '7', seq: 2 }] },
    });
    chat.useChatStore.getState().reportRead('7');
    vi.mocked(document.hasFocus).mockReturnValue(false);
    chat.useChatStore.getState().flushPendingRead();
    expect(vi.getTimerCount()).toBeGreaterThan(1);
    chat.disposeImEmbeddedSession();
    // jsdom 将 localStorage 的 storage 事件排为 0ms 任务；这不是应用运行时定时器。
    vi.advanceTimersByTime(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(socket.listeners).toEqual({});
    expect(socket.connected).toBe(false);
    expect(unregister).not.toHaveBeenCalled();
    expect(localStorage.getItem(cacheKey)).toBe('retained');
  });

  it('真卸载关闭桌面通知且释放旧会话点击回调', () => {
    const notification = { onclick: null, close: vi.fn() };
    const openConv = vi.fn();
    expect(
      notifications.pushNotify(
        { convId: '7', title: '新消息', body: '消息内容' },
        {
          env: {
            secureContext: true,
            hasNotification: true,
            permission: 'granted',
          },
          hidden: true,
          unfocused: false,
          enabled: true,
          create: () => notification,
          openConv,
        },
      ),
    ).toBe(true);
    expect(notification.onclick).toBeTypeOf('function');
    notifications.disposeImNotifications();
    expect(notification.onclick).toBeNull();
    expect(notification.close).toHaveBeenCalledOnce();
    expect(openConv).not.toHaveBeenCalled();
  });
});

describe('嵌入通话的状态订阅', () => {
  let useCallStore: any;
  let events: any;
  let emitIncomingCallMessage: any;
  let callRecovery: any;
  let recoveryInstance: any;
  let stop: () => void;
  beforeEach(async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.doMock(path.join(source, 'lib/livekitRoom.ts'), () => ({
      setShareHolderApi: vi.fn(),
      leaveLiveKit: vi.fn().mockResolvedValue(undefined),
    }));
    ({ useCallStore } = await import(
      /* @vite-ignore */ path.join(source, 'store/call.ts')
    ));
    events = await import(
      /* @vite-ignore */ path.join(source, 'lib/customEvents.ts')
    );
    ({ emitIncomingCallMessage } = await import(
      /* @vite-ignore */ path.join(source, 'lib/callSignals.ts')
    ));
    callRecovery = await import(
      /* @vite-ignore */ path.join(source, 'callRecovery.ts')
    );
    chat.useChatStore.setState({ userId: '101' });
    useCallStore.getState().init();
    recoveryInstance = callRecovery.startCallRecovery(useCallStore);
    stop = recoveryInstance.dispose;
    roomInfoSafe.mockReset();
    Object.values(reports).forEach((fn) =>
      fn.mockReset().mockResolvedValue({}),
    );
  });
  afterEach(() => {
    stop();
    useCallStore.getState().clearEnded();
  });
  function invite(callId: string) {
    emitIncomingCallMessage({
      msgId: '1',
      convId: '2',
      senderId: '3',
      msgType: 'voip',
      sendTime: Date.now(),
      body: { callId, roomName: 'room', mediaType: 'audio' },
    });
  }
  function signal(callId: string, kind: string) {
    events.emitCustomEvent({
      eventId: callId,
      eventType: 'voip:' + kind,
      payload: { callId },
    });
  }
  it.each(['cancel', 'timeout', 'decline', 'answered'])(
    '先收到 %s 再收到邀请不响铃，也不误报忙线',
    (kind) => {
      signal(kind, kind);
      invite(kind);
      expect(useCallStore.getState().phase).toBe('idle');
      invite('other');
      invite(kind);
      expect(useCallStore.getState().phase).toBe('incoming');
      expect(reports.declined).not.toHaveBeenCalled();
    },
  );
  it('消息重连后只根据同一房间的明确终态停铃，不发拒绝或取消', async () => {
    invite('recover');
    roomInfoSafe.mockResolvedValue({ room: 'room', status: 2 });
    chat.useChatStore.setState({ connState: 'connected' });
    window.dispatchEvent(new Event('online'));
    await settle();
    expect(roomInfoSafe).toHaveBeenCalledWith('room', expect.any(AbortSignal));
    expect(roomInfoSafe).toHaveBeenCalledOnce();
    expect(useCallStore.getState().phase).toBe('ended');
    expect(reports.declined).not.toHaveBeenCalled();
    expect(reports.ended).not.toHaveBeenCalled();
  });
  it('宿主隐藏后切回时补查同房终态，不依赖文档可见性事件', async () => {
    invite('host-return');
    roomInfoSafe.mockResolvedValue({ room: 'room', status: 2 });
    runtime.updateMessageRuntime({ active: false });
    runtime.updateMessageRuntime({ active: true });
    recoveryInstance.onHostActive();
    await settle();
    expect(roomInfoSafe).toHaveBeenCalledOnce();
    expect(useCallStore.getState().phase).toBe('ended');
    expect(reports.ended).not.toHaveBeenCalled();
    expect(reports.declined).not.toHaveBeenCalled();
  });
  it('宿主切回时仍在查询，失败后只补查一次', async () => {
    const first = deferred<unknown>();
    roomInfoSafe
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ room: 'room', status: 3 });
    invite('host-race');
    window.dispatchEvent(new Event('focus'));
    recoveryInstance.onHostActive();
    recoveryInstance.onHostActive();
    expect(roomInfoSafe).toHaveBeenCalledOnce();
    first.reject(new Error('offline'));
    await settle();
    expect(roomInfoSafe).toHaveBeenCalledTimes(2);
    expect(useCallStore.getState().phase).toBe('ended');
  });
  it('首查旧快照不能吞掉在途时的宿主切回', async () => {
    const first = deferred<unknown>();
    roomInfoSafe
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ room: 'room', status: 2 });
    invite('stale-snapshot');
    window.dispatchEvent(new Event('focus'));
    recoveryInstance.onHostActive();
    first.resolve({ room: 'room', status: 1 });
    await settle();
    expect(roomInfoSafe).toHaveBeenCalledTimes(2);
    expect(useCallStore.getState().phase).toBe('ended');
    expect(reports.ended).not.toHaveBeenCalled();
    expect(reports.declined).not.toHaveBeenCalled();
  });
  it('首查在途时页面隐藏后重新可见，旧快照后补查明确终态', async () => {
    const first = deferred<unknown>();
    roomInfoSafe
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ room: 'room', status: 2 });
    invite('visibility-race');
    window.dispatchEvent(new Event('focus'));
    setVisibility('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    setVisibility('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    first.resolve({ room: 'room', status: 1 });
    await settle();
    expect(roomInfoSafe).toHaveBeenCalledTimes(2);
    expect(useCallStore.getState().phase).toBe('ended');
    expect(reports.ended).not.toHaveBeenCalled();
    expect(reports.declined).not.toHaveBeenCalled();
  });
  it.each(['focus', 'resume', 'pageshow'])(
    '%s 恢复被合并后补查一次，不因补查期间恢复而循环',
    async (kind) => {
      const first = deferred<unknown>();
      const second = deferred<unknown>();
      roomInfoSafe
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise);
      invite('page-' + kind);
      window.dispatchEvent(new Event('focus'));
      if (kind === 'focus') {
        window.dispatchEvent(new Event('blur'));
        window.dispatchEvent(new Event('focus'));
      } else if (kind === 'resume') document.dispatchEvent(new Event('resume'));
      else
        window.dispatchEvent(
          new PageTransitionEvent('pageshow', { persisted: true }),
        );
      first.resolve({ room: 'room', status: 1 });
      await settle();
      expect(roomInfoSafe).toHaveBeenCalledTimes(2);
      document.dispatchEvent(new Event('resume'));
      second.resolve({ room: 'room', status: 1 });
      await settle();
      expect(roomInfoSafe).toHaveBeenCalledTimes(2);
      expect(useCallStore.getState().phase).toBe('incoming');
    },
  );
  it('重复焦点事件没有失焦时不触发补查', async () => {
    const first = deferred<unknown>();
    roomInfoSafe.mockReturnValueOnce(first.promise);
    invite('duplicate-focus');
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('focus'));
    first.resolve({ room: 'room', status: 1 });
    await settle();
    expect(roomInfoSafe).toHaveBeenCalledOnce();
    expect(useCallStore.getState().phase).toBe('incoming');
  });
  it.each(['failure', 'timeout'])(
    '页面恢复合并后首查 %s，只补查一次并忽略迟到响应',
    async (outcome) => {
      const first = deferred<unknown>();
      roomInfoSafe
        .mockReturnValueOnce(first.promise)
        .mockResolvedValueOnce({ room: 'room', status: 3 });
      invite('page-' + outcome);
      window.dispatchEvent(new Event('focus'));
      setVisibility('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      setVisibility('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      if (outcome === 'failure') first.reject(new Error('offline'));
      else await vi.advanceTimersByTimeAsync(5000);
      await settle();
      expect(roomInfoSafe).toHaveBeenCalledTimes(2);
      expect(useCallStore.getState().phase).toBe('ended');
      if (outcome === 'timeout') {
        useCallStore.getState().clearEnded();
        invite('after-page-timeout');
        first.resolve({ room: 'room', status: 2 });
        await settle();
        expect(useCallStore.getState().phase).toBe('incoming');
      }
    },
  );
  it.each(['active', 'next'])(
    '页面恢复合并后状态变为 %s 时旧响应不影响通话',
    async (state) => {
      const first = deferred<unknown>();
      roomInfoSafe.mockReturnValueOnce(first.promise);
      invite('page-old');
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      if (state === 'active') useCallStore.setState({ phase: 'active' });
      else {
        signal('page-old', 'cancel');
        useCallStore.getState().clearEnded();
        invite('page-new');
      }
      first.resolve({ room: 'room', status: 2 });
      await settle();
      expect(roomInfoSafe).toHaveBeenCalledOnce();
      expect(useCallStore.getState().phase).toBe(
        state === 'active' ? 'active' : 'incoming',
      );
    },
  );
  it('合并重连后首查挂起，限时补查并忽略迟到响应', async () => {
    const first = deferred<unknown>();
    roomInfoSafe
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ room: 'room', status: 2 });
    invite('hung');
    window.dispatchEvent(new Event('focus'));
    recoveryInstance.onHostActive();
    await vi.advanceTimersByTimeAsync(5000);
    expect(roomInfoSafe).toHaveBeenCalledTimes(2);
    expect(useCallStore.getState().phase).toBe('ended');
    useCallStore.getState().clearEnded();
    invite('new-call');
    first.resolve({ room: 'room', status: 3 });
    await settle();
    expect(useCallStore.getState().phase).toBe('incoming');
    expect(reports.ended).not.toHaveBeenCalled();
    expect(reports.declined).not.toHaveBeenCalled();
  });
  it('两个请求均挂起时限制实际并发，卸载清理超时器', async () => {
    const first = deferred<unknown>();
    const second = deferred<unknown>();
    roomInfoSafe
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    invite('bounded-hung');
    window.dispatchEvent(new Event('focus'));
    recoveryInstance.onHostActive();
    await vi.advanceTimersByTimeAsync(5000);
    recoveryInstance.onHostActive();
    await vi.advanceTimersByTimeAsync(10000);
    recoveryInstance.onHostActive();
    expect(roomInfoSafe).toHaveBeenCalledTimes(2);
    expect(useCallStore.getState().phase).toBe('incoming');
    stop();
    first.resolve({ room: 'room', status: 2 });
    second.resolve({ room: 'room', status: 2 });
    await settle();
    expect(useCallStore.getState().phase).toBe('incoming');
  });
  it('超时取消底层查询后，新来电和重新登录仍可查询，密集触发不增加并发', async () => {
    let active = 0;
    let peak = 0;
    roomInfoSafe.mockImplementation((_room: string, signal: AbortSignal) => {
      active++;
      peak = Math.max(peak, active);
      return new Promise((_resolve, reject) => {
        signal.addEventListener(
          'abort',
          () => {
            active--;
            reject(new Error('aborted'));
          },
          { once: true },
        );
      });
    });
    invite('abort-first');
    window.dispatchEvent(new Event('focus'));
    for (let i = 0; i < 20; i++) recoveryInstance.onHostActive();
    await vi.advanceTimersByTimeAsync(10000);
    expect(active).toBe(0);
    expect(peak).toBeLessThanOrEqual(2);
    signal('abort-first', 'cancel');
    useCallStore.getState().clearEnded();
    chat.useChatStore.setState({ userId: '102' });
    stop();
    recoveryInstance = callRecovery.startCallRecovery(useCallStore);
    stop = recoveryInstance.dispose;
    invite('after-login');
    roomInfoSafe.mockResolvedValueOnce({ room: 'room', status: 2 });
    recoveryInstance.onHostActive();
    await settle();
    expect(useCallStore.getState().phase).toBe('ended');
    expect(peak).toBeLessThanOrEqual(2);
  });
  it('底层无视取消时，重挂不能绕过实际并发上限，释放后可恢复', async () => {
    const first = deferred<unknown>();
    const second = deferred<unknown>();
    roomInfoSafe
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    invite('ignore-abort');
    window.dispatchEvent(new Event('focus'));
    recoveryInstance.onHostActive();
    await vi.advanceTimersByTimeAsync(5000);
    stop();
    signal('ignore-abort', 'cancel');
    useCallStore.getState().clearEnded();
    chat.useChatStore.setState({ userId: '102' });
    recoveryInstance = callRecovery.startCallRecovery(useCallStore);
    stop = recoveryInstance.dispose;
    invite('new-session');
    recoveryInstance.onHostActive();
    expect(roomInfoSafe).toHaveBeenCalledTimes(2);
    first.resolve({ room: 'room', status: 2 });
    await settle();
    expect(useCallStore.getState().phase).toBe('incoming');
    roomInfoSafe.mockResolvedValueOnce({ room: 'room', status: 3 });
    recoveryInstance.onHostActive();
    await settle();
    expect(useCallStore.getState().phase).toBe('ended');
    second.resolve({ room: 'room', status: 2 });
    await settle();
  });
  it('宿主切回被合并后如果已经接通，失败请求不能再补查', async () => {
    const first = deferred<unknown>();
    roomInfoSafe.mockReturnValueOnce(first.promise);
    invite('host-answered');
    window.dispatchEvent(new Event('focus'));
    recoveryInstance.onHostActive();
    useCallStore.setState({ phase: 'active' });
    first.reject(new Error('offline'));
    await settle();
    expect(roomInfoSafe).toHaveBeenCalledOnce();
    expect(useCallStore.getState().phase).toBe('active');
  });
  it('卸载后宿主切回不会查询；已接通或无通话也不会查询', async () => {
    recoveryInstance.onHostActive();
    invite('active-host');
    useCallStore.setState({ phase: 'active' });
    recoveryInstance.onHostActive();
    stop();
    useCallStore.setState({ phase: 'incoming' });
    recoveryInstance.onHostActive();
    await settle();
    expect(roomInfoSafe).not.toHaveBeenCalled();
  });
  it('已接通通话本地挂断后切回，不重启通话或误报取消', async () => {
    invite('host-hangup');
    useCallStore.setState({ phase: 'active' });
    await useCallStore.getState().hangup();
    expect(useCallStore.getState().phase).toBe('ended');
    recoveryInstance.onHostActive();
    await settle();
    expect(roomInfoSafe).not.toHaveBeenCalled();
    expect(reports.ended).not.toHaveBeenCalled();
    expect(reports.declined).not.toHaveBeenCalled();
  });
  it.each([
    { room: 'room', active: false, status: null },
    { room: 'other', status: 2 },
    { room: 'room', status: 1, numParticipants: 0 },
  ])('房间信息不足不误挂断 %j', async (info) => {
    roomInfoSafe.mockResolvedValue(info);
    invite('unknown');
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(roomInfoSafe).toHaveBeenCalledOnce();
    expect(useCallStore.getState().phase).toBe('incoming');
  });
  it('恢复页面时查询失败，紧随其后的连接恢复可以重新查询', async () => {
    invite('resume');
    roomInfoSafe
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ room: 'room', status: 3 });
    document.dispatchEvent(new Event('resume'));
    await settle();
    expect(useCallStore.getState().phase).toBe('incoming');
    chat.useChatStore.setState({ connState: 'connected' });
    await settle();
    expect(roomInfoSafe).toHaveBeenCalledTimes(2);
    expect(useCallStore.getState().phase).toBe('ended');
  });
  it('NW-620 页面补查尚未返回时重连，首查失败后补查一次明确终态', async () => {
    const first = deferred<unknown>();
    roomInfoSafe.mockReturnValueOnce(first.promise).mockResolvedValueOnce({
      room: 'room',
      status: 2,
    });
    invite('resume-race');
    document.dispatchEvent(new Event('resume'));
    chat.useChatStore.setState({ connState: 'connected' });
    window.dispatchEvent(new Event('focus'));
    expect(roomInfoSafe).toHaveBeenCalledOnce();
    first.reject(new Error('offline'));
    await settle();
    expect(roomInfoSafe).toHaveBeenCalledTimes(2);
    expect(useCallStore.getState().phase).toBe('ended');
    expect(reports.ended).not.toHaveBeenCalled();
    expect(reports.declined).not.toHaveBeenCalled();
  });

  it.each(['account', 'active', 'dispose', 'next'])(
    'NW-620 重连后状态变化不再补查 %s',
    async (reason) => {
      const first = deferred<unknown>();
      roomInfoSafe.mockReturnValueOnce(first.promise);
      invite('race');
      document.dispatchEvent(new Event('resume'));
      chat.useChatStore.setState({ connState: 'connected' });
      if (reason === 'account') chat.useChatStore.setState({ userId: '102' });
      if (reason === 'active') useCallStore.setState({ phase: 'active' });
      if (reason === 'dispose') stop();
      if (reason === 'next') {
        signal('race', 'cancel');
        useCallStore.getState().clearEnded();
        invite('next');
      }
      first.reject(new Error('offline'));
      await settle();
      expect(roomInfoSafe).toHaveBeenCalledOnce();
    },
  );

  it('NW-620 补查期间再次联网且补查失败，不循环重试或推断终态', async () => {
    const second = deferred<unknown>();
    roomInfoSafe
      .mockRejectedValueOnce(new Error('offline'))
      .mockReturnValueOnce(second.promise);
    invite('bounded');
    document.dispatchEvent(new Event('resume'));
    window.dispatchEvent(new Event('online'));
    await settle();
    expect(roomInfoSafe).toHaveBeenCalledTimes(2);
    chat.useChatStore.setState({ connState: 'connected' });
    second.reject(new Error('offline'));
    await settle();
    expect(roomInfoSafe).toHaveBeenCalledTimes(2);
    expect(useCallStore.getState().phase).toBe('incoming');
  });

  it('旧通话的补查响应不会结束新来电', async () => {
    const reply = deferred<unknown>();
    roomInfoSafe.mockReturnValue(reply.promise);
    invite('previous');
    window.dispatchEvent(new Event('pageshow'));
    expect(roomInfoSafe).toHaveBeenCalledOnce();
    signal('previous', 'cancel');
    useCallStore.getState().clearEnded();
    invite('next');
    reply.resolve({ room: 'room', status: 2 });
    await settle();
    expect(useCallStore.getState().phase).toBe('incoming');
  });
  it('离线拒绝立即停铃，多次联网事件只上报一次', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    invite('offline');
    useCallStore.getState().decline();
    expect(reports.declined).not.toHaveBeenCalled();
    expect(useCallStore.getState().phase).toBe('ended');
    online.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(6000);
    expect(reports.declined).toHaveBeenCalledOnce();
  });
  it('查询期间已接通，迟到的房间终态不挂断', async () => {
    const reply = deferred<unknown>();
    roomInfoSafe.mockReturnValue(reply.promise);
    invite('active');
    window.dispatchEvent(new Event('online'));
    useCallStore.setState({ phase: 'active' });
    reply.resolve({ room: 'room', status: 3 });
    await settle();
    expect(useCallStore.getState().phase).toBe('active');
  });
  it('拒绝先停铃，网络失败只重试一次并复用同一请求', async () => {
    reports.declined.mockRejectedValue({ code: 'NETWORK' });
    invite('decline');
    useCallStore.getState().decline();
    expect(useCallStore.getState().phase).toBe('ended');
    await vi.advanceTimersByTimeAsync(8000);
    expect(reports.declined).toHaveBeenCalledTimes(2);
    expect(reports.declined.mock.calls[0][0]).toBe(
      reports.declined.mock.calls[1][0],
    );
  });
  it.each(['session', 'signal', '401', 'dispose'])(
    '阻止过期或未授权重试 %s',
    async (reason) => {
      reports.declined.mockRejectedValueOnce({
        httpStatus: reason === '401' ? 401 : 503,
      });
      invite('stale');
      useCallStore.getState().decline();
      await settle();
      if (reason === 'session')
        chat.useChatStore.setState({ sessionGeneration: 77 });
      if (reason === 'signal') signal('stale', 'cancel');
      if (reason === 'dispose') runtime.invalidateMessageRequests();
      await vi.advanceTimersByTimeAsync(3000);
      expect(reports.declined).toHaveBeenCalledOnce();
    },
  );
  it('取消上报保持原协议，接听后挂断不再补报接听', async () => {
    const api = callRecovery.createCallReports(useCallStore.getState);
    const req = { convId: '2', msgId: '1', reason: 'cancel' };
    reports.ended.mockRejectedValueOnce({ httpStatus: 502 });
    const sent = api.ended('out', req);
    await vi.advanceTimersByTimeAsync(1000);
    await sent;
    expect(reports.ended.mock.calls).toEqual([[req], [req]]);
    invite('in');
    useCallStore.setState({ phase: 'connecting' });
    reports.answered.mockRejectedValueOnce({ code: 'NETWORK' });
    const answering = api.answered({ callId: 'in', convId: '2', msgId: '1' });
    await settle();
    useCallStore.getState().clearEnded();
    await vi.advanceTimersByTimeAsync(1000);
    await answering;
    expect(reports.answered).toHaveBeenCalledOnce();
  });
  it('恢复日志可按 callId 关联且不记录邀请正文及房间名', () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => {});
    invite('trace-id');
    signal('trace-id', 'cancel');
    const entries = log.mock.calls
      .filter(([tag]) => tag === '[IM-CALL-RECOVERY]')
      .map(([, item]) => item);
    expect(entries.map((e) => e.detail)).toEqual([
      'incoming',
      'cancel',
      'ended',
    ]);
    for (const entry of entries)
      expect(entry).toEqual({
        callId: 'trace-id',
        event: expect.any(String),
        detail: expect.any(String),
        at: expect.any(Number),
      });
  });
  it('卸载后复用同一模块，取消等状态仍能停铃，旧宿主不再收到事件', async () => {
    const host = (window as any).__im;
    const oldListener = vi.fn();
    useCallStore.getState().init();
    const count = events.customEventSubscriberCount();
    host.onCustomEvent(oldListener);
    expect(events.customEventSubscriberCount()).toBe(count + 1);
    chat.disposeImEmbeddedSession();
    events.clearHostEventSubscribers();
    chat.beginImEmbeddedSession();
    useCallStore.getState().init();
    const current = vi.fn();
    const off = host.onCustomEvent(current);
    try {
      for (const kind of ['cancel', 'decline', 'timeout', 'answered']) {
        const callId = 'remount-' + kind;
        emitIncomingCallMessage({
          msgId: '1',
          convId: '2',
          senderId: '3',
          msgType: 'voip',
          sendTime: Date.now(),
          body: { callId, roomName: 'room', mediaType: 'audio' },
        });
        expect(useCallStore.getState().phase).toBe('incoming');
        events.emitCustomEvent({
          eventId: callId,
          eventType: 'voip:' + kind,
          payload: { callId },
        });
        expect(useCallStore.getState().phase).toBe('ended');
        useCallStore.getState().clearEnded();
      }
      expect(oldListener).not.toHaveBeenCalled();
      expect(current).toHaveBeenCalledTimes(4);
    } finally {
      off();
      useCallStore.getState().clearEnded();
    }
    expect(events.customEventSubscriberCount()).toBe(count);
  });
});

describe('后台通话建连前的会话恢复', () => {
  it('首次 503 后定时恢复并建立连接，恢复联网不会重复登录', async () => {
    const stop = recovery.startSessionRecovery();
    me.mockRejectedValueOnce({ httpStatus: 503 });
    try {
      const store = chat.useChatStore;
      await store.getState().probePlatformSession();
      expect(store.getState().authProbe).toBe('unavailable');
      await vi.advanceTimersByTimeAsync(2000);
      expect(store.getState().userId).toBe('101');
      expect(sockets.at(-1).connect).toHaveBeenCalledOnce();
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(30000);
      expect(me).toHaveBeenCalledTimes(2);
    } finally {
      stop();
    }
  });

  it('持续异常只定时重试三次，联网可以唤醒，卸载后不再发请求', async () => {
    const stop = recovery.startSessionRecovery();
    me.mockRejectedValue({ httpStatus: 503 });
    await chat.useChatStore.getState().probePlatformSession();
    await vi.advanceTimersByTimeAsync(60000);
    expect(me).toHaveBeenCalledTimes(4);
    window.dispatchEvent(new Event('online'));
    await settle();
    expect(me).toHaveBeenCalledTimes(5);
    stop();
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(60000);
    expect(me).toHaveBeenCalledTimes(5);
  });

  it('未认证不自动重试', async () => {
    const stop = recovery.startSessionRecovery();
    me.mockRejectedValueOnce({ httpStatus: 401 });
    try {
      await chat.useChatStore.getState().probePlatformSession();
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(30000);
      expect(me).toHaveBeenCalledOnce();
    } finally {
      stop();
    }
  });
});

describe('IM 信道健康桥与被踢后恢复', () => {
  it('挂载/卸载清理诊断方法，被踢后 forceReprobe 可重新探测并建立连接', async () => {
    const cleanup = channelHealth.installImChannelHealth();
    try {
      const host = (window as any).__im;
      expect(typeof host.checkConnection).toBe('function');
      expect(typeof host.recoverConnection).toBe('function');
      expect(typeof host.getHealthDiagnostics).toBe('function');

      const store = chat.useChatStore;
      await store.getState().probePlatformSession();
      const firstSocket = sockets.at(-1);
      expect(firstSocket.connected).toBe(true);

      // 模拟被 too_many_devices 踢下线。
      firstSocket.active = false;
      firstSocket.connected = false;
      firstSocket.stopReconnect = true;
      firstSocket.listeners.onKicked?.('too_many_devices');
      expect(host.getHealthDiagnostics().kickedReason).toBe('too_many_devices');
      expect(host.checkConnection()).toBe('stopped');

      const recovered = await host.recoverConnection({ forceReprobe: true });
      expect(recovered).toBe(true);
      expect(firstSocket.connected).toBe(true);
      expect(host.getHealthDiagnostics().kickedReason).toBeNull();

      // 模拟卡在 reconnecting：forceReprobe 先断开旧连接，避免 enterSession 因 imSocket.active 短路。
      firstSocket.active = true;
      firstSocket.connected = false;
      firstSocket.stopReconnect = false;
      store.setState({ connState: 'reconnecting' });
      const recoveredFromStalled = await host.recoverConnection({
        forceReprobe: true,
      });
      expect(recoveredFromStalled).toBe(true);
      expect(firstSocket.disconnect).toHaveBeenCalled();
      expect(firstSocket.connected).toBe(true);
    } finally {
      cleanup();
    }
    const hostAfter = (window as any).__im;
    expect(hostAfter.checkConnection).toBeUndefined();
    expect(hostAfter.recoverConnection).toBeUndefined();
    expect(hostAfter.getHealthDiagnostics).toBeUndefined();
  });
});
