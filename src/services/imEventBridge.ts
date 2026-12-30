import { EVENT_TYPE } from '@/constants/event.constants';
import { TENANT_CONFIG_INFO } from '@/constants/home.constants';
import {
  getCurrentLoginStatus,
  subscribeLoginStatus,
} from '@/services/userService';
import type {
  HostImUnreadSnapshot,
  ImConnectionState,
} from '@/types/interfaces/im';
import type { TenantConfigInfo } from '@/types/interfaces/login';
import type { RequestResponse } from '@/types/interfaces/request';
import { getCommercialEdition } from '@/utils/commercialEdition';
import eventBus, { EVENT_NAMES } from '@/utils/eventBus';
import { hostBridge } from '@/utils/hostBridge';
import { request } from 'umi';

let unreadCount = 0;
let unreadRevision = 0;
let hasWebUnreadConfirmation = false;
const unreadListeners = new Set<() => void>();
let disconnectCurrent: (() => void) | undefined;

export interface ImRealtimeChannelSnapshot {
  partnerEnabled: boolean;
  subscribed: boolean;
  connState: ImConnectionState | 'unmounted';
  realtimeHealthy: boolean;
}

const readCachedTenantWorkCommercial = (): boolean | null => {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(TENANT_CONFIG_INFO);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Pick<
      TenantConfigInfo,
      'workCommercialEdition'
    > | null;
    if (!parsed || typeof parsed !== 'object') return null;
    return getCommercialEdition(parsed).workCommercialEdition;
  } catch {
    return null;
  }
};

let tenantWorkCommercialEdition: boolean | null =
  readCachedTenantWorkCommercial();
let partnerMenuEnabled: boolean | null = null;
let customEventSubscribed = false;
let imConnState: ImConnectionState | 'unmounted' = 'unmounted';
const channelListeners = new Set<() => void>();

const computeChannelSnapshot = (): ImRealtimeChannelSnapshot => {
  const partnerEnabled =
    tenantWorkCommercialEdition === true && partnerMenuEnabled !== false;
  return {
    partnerEnabled,
    subscribed: customEventSubscribed,
    connState: imConnState,
    realtimeHealthy:
      partnerEnabled && customEventSubscribed && imConnState === 'connected',
  };
};

let channelSnapshot: ImRealtimeChannelSnapshot = computeChannelSnapshot();

const publishChannelState = (): void => {
  const next = computeChannelSnapshot();
  if (
    next.partnerEnabled === channelSnapshot.partnerEnabled &&
    next.subscribed === channelSnapshot.subscribed &&
    next.connState === channelSnapshot.connState &&
    next.realtimeHealthy === channelSnapshot.realtimeHealthy
  ) {
    return;
  }
  channelSnapshot = next;
  channelListeners.forEach((listener) => listener());
};

/** 同步租户配置里的 workCommercialEdition，未加载/为空时保守按 false（走 5s batch）。 */
export function syncTenantPartnerAvailability(
  config?: Pick<TenantConfigInfo, 'workCommercialEdition'> | null,
): void {
  tenantWorkCommercialEdition =
    getCommercialEdition(config).workCommercialEdition;
  publishChannelState();
}

/** 由 MicroAppHost 同步租户授权与伙伴菜单启用状态。 */
export function setPartnerAvailability(input: {
  workCommercialEdition: boolean;
  hasImMenu: boolean;
}): void {
  tenantWorkCommercialEdition = input.workCommercialEdition === true;
  partnerMenuEnabled = input.hasImMenu === true;
  publishChannelState();
}

/** 伙伴开启状态与 IM WS 实时信道状态的单一事实源（供 useSyncExternalStore 消费）。 */
export const imRealtimeChannelState = {
  getSnapshot: (): ImRealtimeChannelSnapshot => channelSnapshot,
  subscribe(listener: () => void): () => void {
    channelListeners.add(listener);
    return () => channelListeners.delete(listener);
  },
};

/** 仅供单测重置模块级伙伴与信道状态。 */
export function __resetImChannelStateForTest(): void {
  tenantWorkCommercialEdition = null;
  partnerMenuEnabled = null;
  customEventSubscribed = false;
  imConnState = 'unmounted';
  channelSnapshot = computeChannelSnapshot();
  channelListeners.forEach((listener) => listener());
}
// 认证或设备限制已明确拒绝当前会话时，停止后台校准，等待新的登录生命周期。
const UNREAD_REFRESH_STOP_CODES = new Set([
  '4010',
  '4011',
  'IM_10401',
  'IM_10402',
  'IM_10403',
  'IM_10429',
]);

function updateUnreadCount(total: number): void {
  if (!Number.isSafeInteger(total) || total < 0) return;
  if (total === unreadCount) return;
  unreadCount = total;
  unreadListeners.forEach((listener) => listener());
}

function confirmWebUnreadCount(total: number): void {
  if (!Number.isSafeInteger(total) || total < 0) return;
  // 快照可能是挂载占位值；只有查询成功或推送才确认新数量，相同数值也算确认。
  unreadRevision += 1;
  hasWebUnreadConfirmation = true;
  updateUnreadCount(total);
}

/** 商业客户端取壳层值；普通 Web 共用导航查询与 IM 推送的展示值。 */
export const imUnreadState = {
  getSnapshot: (): number => unreadCount,
  subscribe(listener: () => void): () => void {
    unreadListeners.add(listener);
    return () => unreadListeners.delete(listener);
  },
};

/** 导航持有此生命周期，未打开 IM 时也能查询；卸载及账号变化使在途响应失效。 */
export function createWebImUnreadRefresh(): {
  refresh(): Promise<void>;
  dispose(): void;
} {
  if (hostBridge.im.hasNativeUnread()) {
    return { refresh: async () => undefined, dispose: () => undefined };
  }
  let disposed = false;
  let requestRevision = 0;
  let controller: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let authBlocked = false;
  const clearTimer = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
  };
  const canRefresh = () =>
    !disposed &&
    getCurrentLoginStatus() &&
    !hostBridge.im.hasNativeUnread() &&
    !authBlocked;
  const isVisibleOnline = () =>
    document.visibilityState === 'visible' && navigator.onLine !== false;
  // 先声明再赋值，schedule 与 refresh 需要互相调用。
  let refresh: () => Promise<void>;
  const schedule = (delay = 45_000) => {
    clearTimer();
    if (!canRefresh()) return;
    timer = setTimeout(() => {
      timer = undefined;
      // 已挂载 IM 自带未读校准；未打开 IM 时由导航兜底，避免两路周期查询。
      const im = window.__im;
      const userId = im?.getSnapshot?.()?.userId;
      // 已登录的 IM 实例自己校准未读；userId 缺失表示尚未挂上可用会话。
      const imOwnsUnread =
        typeof im?.onUnreadChange === 'function' &&
        userId !== null &&
        userId !== undefined;
      if (!isVisibleOnline() || controller || (!failures && imOwnsUnread)) {
        schedule();
        return;
      }
      void refresh();
    }, delay);
  };
  refresh = async () => {
    if (!canRefresh()) return;
    if (!isVisibleOnline()) {
      schedule();
      return;
    }
    clearTimer();
    controller?.abort();
    const abort = new AbortController();
    controller = abort;
    const currentRequest = ++requestRevision;
    const currentUnreadRevision = unreadRevision;
    const isCurrent = () => canRefresh() && currentRequest === requestRevision;
    let retry = true;
    let blocked = false;
    try {
      const result: RequestResponse<{ total: number }> = await request(
        '/api/instant-message/unread-total',
        {
          method: 'GET',
          silentPolling: true,
          timeout: 15_000,
          signal: abort.signal,
        },
      );
      if (!isCurrent()) return;
      const total = result?.data?.total;
      if (
        result?.code === '0000' &&
        typeof total === 'number' &&
        Number.isSafeInteger(total) &&
        total >= 0
      ) {
        retry = false;
        failures = 0;
        if (currentUnreadRevision === unreadRevision)
          confirmWebUnreadCount(total);
      } else {
        blocked = UNREAD_REFRESH_STOP_CODES.has(String(result?.code));
      }
    } catch (error) {
      const failure = error as {
        info?: { code?: unknown };
        response?: { status?: number };
        status?: number;
      };
      // silentPolling 的 HTTP 200 业务失败由请求层包装为 BizError.info.code。
      blocked =
        UNREAD_REFRESH_STOP_CODES.has(String(failure?.info?.code)) ||
        [401, 403].includes(failure?.response?.status ?? failure?.status ?? 0);
    } finally {
      if (controller === abort) controller = undefined;
      if (isCurrent() && blocked) authBlocked = true;
      else if (isCurrent()) {
        const delay = retry
          ? Math.min(30_000, 1_000 * 2 ** Math.min(failures++, 5))
          : 45_000;
        schedule(
          retry ? Math.round(delay * (0.75 + Math.random() * 0.25)) : delay,
        );
      }
    }
  };
  const clear = () => {
    requestRevision += 1;
    controller?.abort();
    controller = undefined;
    clearTimer();
    failures = 0;
    authBlocked = false;
    if (!hostBridge.im.hasNativeUnread()) {
      hasWebUnreadConfirmation = false;
      updateUnreadCount(0);
    }
  };
  const offLogin = subscribeLoginStatus(() => {
    clear();
    if (getCurrentLoginStatus()) void refresh();
  });
  const online = () => {
    failures = 0;
    void refresh();
  };
  const offline = () => {
    requestRevision += 1;
    controller?.abort();
    controller = undefined;
    schedule();
  };
  window.addEventListener('online', online);
  window.addEventListener('offline', offline);
  const sessionCleared = () => {
    clear();
    authBlocked = true;
  };
  eventBus.on(EVENT_NAMES.AUTH_SESSION_CLEARED, sessionCleared);
  schedule();
  return {
    refresh,
    dispose() {
      if (disposed) return;
      disposed = true;
      requestRevision += 1;
      controller?.abort();
      clearTimer();
      hasWebUnreadConfirmation = false;
      offLogin();
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      eventBus.off(EVENT_NAMES.AUTH_SESSION_CLEARED, sessionCleared);
    },
  };
}

/** 挂载完成后接入；返回的退订函数也负责清理当前账号的展示值。 */
export function subscribeImEvents(): () => void {
  disconnectCurrent?.();
  const im = window.__im;
  if (!getCurrentLoginStatus() || !im) return () => {};

  let disposed = false;
  const unsubscribers: Array<() => void> = [];
  const isCurrent = () => !disposed && getCurrentLoginStatus();
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    unsubscribers.forEach((unsubscribe) => unsubscribe());
    if (disconnectCurrent === dispose) {
      disconnectCurrent = undefined;
      customEventSubscribed = false;
      imConnState = 'unmounted';
      publishChannelState();
      if (!hostBridge.im.hasNativeUnread()) {
        hasWebUnreadConfirmation = false;
        updateUnreadCount(0);
      }
    }
  };
  disconnectCurrent = dispose;

  unsubscribers.push(
    subscribeLoginStatus(() => {
      if (!getCurrentLoginStatus()) dispose();
    }),
  );
  eventBus.on(EVENT_NAMES.AUTH_SESSION_CLEARED, dispose);
  unsubscribers.push(() =>
    eventBus.off(EVENT_NAMES.AUTH_SESSION_CLEARED, dispose),
  );

  if (typeof im.onCustomEvent === 'function') {
    unsubscribers.push(
      im.onCustomEvent((event) => {
        // IM 只发布 payload；消费标记仍由 batch 自己负责。
        if (!isCurrent()) return;
        eventBus.emit(event.eventType, event.payload);
        if (
          event.eventType === 'chat_start' ||
          event.eventType === EVENT_TYPE.ChatFinished
        ) {
          // 项目面板已有开始/结束处理器；无 ID 的刷新通知只更新导航任务列表。
          eventBus.emit(EVENT_TYPE.RefreshConversationList);
        }
      }),
    );
    customEventSubscribed = true;
  } else {
    customEventSubscribed = false;
  }

  if (typeof im.onConnectionChange === 'function') {
    unsubscribers.push(
      im.onConnectionChange((state) => {
        if (!isCurrent()) return;
        imConnState = state;
        publishChannelState();
      }),
    );
  }
  const initialSnapshot =
    typeof im.getSnapshot === 'function' ? im.getSnapshot() : undefined;
  if (initialSnapshot?.connState) {
    imConnState = initialSnapshot.connState;
  } else if (initialSnapshot?.connected === true) {
    imConnState = 'connected';
  } else {
    imConnState = 'idle';
  }
  publishChannelState();
  if (
    !hostBridge.im.hasNativeUnread() &&
    typeof im.onUnreadChange === 'function'
  ) {
    unsubscribers.push(
      im.onUnreadChange(({ total }) => {
        if (isCurrent()) confirmWebUnreadCount(total);
      }),
    );
  }
  // 先订阅再读快照，覆盖宿主晚挂载、未读数尚未再次变化的情况。
  if (
    !hostBridge.im.hasNativeUnread() &&
    !hasWebUnreadConfirmation &&
    isCurrent() &&
    typeof im.getSnapshot === 'function'
  ) {
    updateUnreadCount(im.getSnapshot().unreadTotal);
  }
  return dispose;
}

/** 壳已有独立 WS；这里只接展示事件，不建立连接、请求 unread-total 或轮询。 */
export function subscribeNativeImUnread(): () => void {
  if (!hostBridge.im.hasNativeUnread()) return () => undefined;
  let disposed = false;
  let generation = 0;
  let unsubscribe = () => {};
  const clear = () => {
    generation += 1;
    unsubscribe();
    unsubscribe = () => {};
    updateUnreadCount(0);
  };
  const connect = async () => {
    clear();
    if (disposed || !getCurrentLoginStatus()) return;
    const currentGeneration = generation;
    const isCurrent = () =>
      !disposed && generation === currentGeneration && getCurrentLoginStatus();
    let latest: HostImUnreadSnapshot | null = null;
    let eventReceived = false;
    const apply = (snapshot: HostImUnreadSnapshot | null) => {
      if (!isCurrent()) return;
      if (snapshot === null) {
        latest = null;
        updateUnreadCount(0);
        return;
      }
      if (
        ![snapshot.sessionGeneration, snapshot.revision, snapshot.total].every(
          (value) => Number.isSafeInteger(value) && value >= 0,
        )
      )
        return;
      if (
        latest &&
        (snapshot.sessionGeneration < latest.sessionGeneration ||
          (snapshot.sessionGeneration === latest.sessionGeneration &&
            snapshot.revision <= latest.revision))
      )
        return;
      latest = snapshot;
      updateUnreadCount(snapshot.total);
    };
    try {
      // 文档先与当前账号握手，再登记推送目标。
      const context = await hostBridge.auth.getContext();
      if (!context || !isCurrent()) return;
      unsubscribe = hostBridge.im.onUnreadChanged((snapshot) => {
        eventReceived = true;
        apply(snapshot);
      });
      const snapshot = await hostBridge.im.getUnreadSnapshot();
      // invoke 回包可能晚于更新/清零事件；优先保留订阅收到的最新值。
      if (!eventReceived) apply(snapshot);
    } catch {
      // 桥失败保留最后成功的展示值，下一次账号初始化重新接入。
    }
  };
  const offLogin = subscribeLoginStatus(() => {
    void connect();
  });
  eventBus.on(EVENT_NAMES.AUTH_SESSION_CLEARED, clear);
  void connect();
  return () => {
    disposed = true;
    offLogin();
    eventBus.off(EVENT_NAMES.AUTH_SESSION_CLEARED, clear);
    clear();
  };
}
