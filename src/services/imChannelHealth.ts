import {
  getHostVisibility,
  subscribeHostVisibility,
} from '@/services/hostVisibility';
import { imRealtimeChannelState } from '@/services/imEventBridge';
import { getCurrentLoginStatus } from '@/services/userService';
import type { ImChannelDiagnostics } from '@/types/interfaces/im';

export type ImHealthCheckTrigger =
  | 'interval'
  | 'host-visible'
  | 'visibility'
  | 'online';

export interface ImChannelHealthMonitorOptions {
  isPartnerEnabled: () => boolean;
  isAuthExpired: () => boolean;
  isImMounted: () => boolean;
  isImActive: () => boolean;
  ensureMounted: () => void;
  reloadMicroApp: () => void;
  resubscribe: () => void;
  prepareAuthSession?: () => Promise<boolean>;
  checkIntervalMs?: number;
  stalePongMs?: number;
  stalledConnectingMs?: number;
  escalateReprobeMs?: number;
  normalBackoffMs?: readonly number[];
  kickedBackoffMs?: readonly number[];
  stableConnectionMs?: number;
  now?: () => number;
}

const DEFAULT_CHECK_INTERVAL_MS = 30_000;
const DEFAULT_STALE_PONG_MS = 45_000;
const DEFAULT_STALLED_CONNECTING_MS = 45_000;
const DEFAULT_ESCALATE_REPROBE_MS = 120_000;
const DEFAULT_STABLE_CONNECTION_MS = 60_000;
const DEFAULT_NORMAL_BACKOFF_MS = [30_000, 60_000, 120_000, 300_000] as const;
const DEFAULT_KICKED_BACKOFF_MS = [60_000, 180_000, 300_000] as const;

const isKickedLimit = (diag: ImChannelDiagnostics): boolean =>
  diag.kickedReason === 'too_many_devices' ||
  diag.kickedReason === 'same_device_replaced' ||
  diag.rejectCode === 'IM_10429';

const isAccountDisabled = (diag: ImChannelDiagnostics): boolean =>
  diag.kickedReason === 'account_disabled' || diag.rejectCode === 'IM_10403';

const isForegroundVisible = (): boolean =>
  getHostVisibility() && document.visibilityState === 'visible';

const backoffDelay = (schedule: readonly number[], attempt: number): number =>
  schedule[Math.min(attempt, schedule.length - 1)];

const logHealth = (info: {
  trigger: ImHealthCheckTrigger;
  connState: string;
  action: string;
  kickedReason?: string | null;
  rejectCode?: string | null;
}) => {
  console.info('[IM-CHANNEL-HEALTH]', {
    trigger: info.trigger,
    connState: info.connState,
    action: info.action,
    ...(info.kickedReason ? { kickedReason: info.kickedReason } : {}),
    ...(info.rejectCode ? { rejectCode: info.rejectCode } : {}),
  });
};

/**
 * 持续守护伙伴 IM WS 信道：
 * - 唤醒（host-activity / visibility / online）或心跳超时主动验活；
 * - 宿主订阅丢失立即重订；
 * - 断连/卡死分层温和恢复（带退避与通话中/活跃页不打断护栏）；
 * - 被多端/多标签上限踢下线后仅在前台且过冷却期才重探，避免后台互踢风暴。
 */
export function createImChannelHealthMonitor(
  options: ImChannelHealthMonitorOptions,
): {
  dispose: () => void;
  checkNow: (trigger?: ImHealthCheckTrigger) => Promise<void>;
} {
  const checkIntervalMs = options.checkIntervalMs ?? DEFAULT_CHECK_INTERVAL_MS;
  const stalePongMs = options.stalePongMs ?? DEFAULT_STALE_PONG_MS;
  const stalledConnectingMs =
    options.stalledConnectingMs ?? DEFAULT_STALLED_CONNECTING_MS;
  const escalateReprobeMs =
    options.escalateReprobeMs ?? DEFAULT_ESCALATE_REPROBE_MS;
  const normalBackoffMs = options.normalBackoffMs ?? DEFAULT_NORMAL_BACKOFF_MS;
  const kickedBackoffMs = options.kickedBackoffMs ?? DEFAULT_KICKED_BACKOFF_MS;
  const stableConnectionMs =
    options.stableConnectionMs ?? DEFAULT_STABLE_CONNECTION_MS;
  const now = options.now ?? (() => Date.now());

  let disposed = false;
  let checking = false;
  let lastConnState = imRealtimeChannelState.getSnapshot().connState;
  let unhealthySince: number | null =
    lastConnState === 'connected' ? null : now();
  let connectedSince: number | null =
    lastConnState === 'connected' ? now() : null;
  let lastNormalRecoveryAt = 0;
  let normalAttempt = 0;
  let lastKickedRecoveryAt = 0;
  let kickedAttempt = 0;
  let consecutiveFailures = 0;
  let prevHostVisible = getHostVisibility();

  const resetNormalRecoveryState = () => {
    unhealthySince = null;
    lastNormalRecoveryAt = 0;
    normalAttempt = 0;
    consecutiveFailures = 0;
  };

  const resetKickedCooldown = () => {
    lastKickedRecoveryAt = 0;
    kickedAttempt = 0;
  };

  const canAttemptNormal = (ts: number) =>
    lastNormalRecoveryAt === 0 ||
    ts - lastNormalRecoveryAt >=
      backoffDelay(normalBackoffMs, Math.max(0, normalAttempt - 1));

  const canAttemptKicked = (ts: number) =>
    lastKickedRecoveryAt === 0 ||
    ts - lastKickedRecoveryAt >=
      backoffDelay(kickedBackoffMs, Math.max(0, kickedAttempt - 1));

  const runCheck = async (
    trigger: ImHealthCheckTrigger = 'interval',
  ): Promise<void> => {
    if (disposed || checking) return;
    if (
      !getCurrentLoginStatus() ||
      !options.isPartnerEnabled() ||
      options.isAuthExpired() ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      return;
    }

    checking = true;
    try {
      const ts = now();
      const im = window.__im;
      const channelSnap = imRealtimeChannelState.getSnapshot();

      if (!options.isImMounted() || !im) {
        if (!canAttemptNormal(ts)) return;
        lastNormalRecoveryAt = ts;
        normalAttempt += 1;
        if (!options.isImMounted()) {
          options.ensureMounted();
          logHealth({
            trigger,
            connState: 'unmounted',
            action: 'ensure-mount',
          });
        } else if (!options.isImActive()) {
          options.reloadMicroApp();
          logHealth({ trigger, connState: 'no-bridge', action: 'reload' });
        }
        return;
      }

      if (
        !channelSnap.subscribed ||
        (typeof im.customEventSubscriberCount === 'function' &&
          im.customEventSubscriberCount() === 0)
      ) {
        options.resubscribe();
        logHealth({
          trigger,
          connState: channelSnap.connState,
          action: 'resubscribe',
        });
      }

      const diag: ImChannelDiagnostics =
        typeof im.getHealthDiagnostics === 'function'
          ? im.getHealthDiagnostics()
          : {
              connState: im.getSnapshot?.()?.connState ?? 'idle',
              userId: im.getSnapshot?.()?.userId ?? null,
              hasOpenSocket: im.getSnapshot?.()?.connected,
            };

      const isWakeTrigger =
        trigger === 'host-visible' ||
        trigger === 'visibility' ||
        trigger === 'online';

      if (diag.connState === 'connected') {
        resetNormalRecoveryState();
        if (connectedSince === null) {
          connectedSince = ts;
        } else if (ts - connectedSince >= stableConnectionMs) {
          // 仅在持续稳定连接满阈值后重置多端踢线冷却，避免短暂重连绕过冷却导致互踢。
          resetKickedCooldown();
        }
        const stalePong =
          typeof diag.lastPongAt === 'number' &&
          diag.lastPongAt > 0 &&
          ts - diag.lastPongAt > stalePongMs;
        if (isWakeTrigger || stalePong || diag.hasOpenSocket === false) {
          const result = im.checkConnection?.() ?? 'healthy';
          logHealth({
            trigger,
            connState: 'connected',
            action: `probe:${result}`,
          });
        }
        return;
      }

      if (unhealthySince === null) unhealthySince = ts;
      connectedSince = null;
      const unhealthyMs = ts - unhealthySince;

      if (
        diag.connState === 'connecting' ||
        diag.connState === 'reconnecting'
      ) {
        if (isWakeTrigger || unhealthyMs >= stalledConnectingMs) {
          im.checkConnection?.();
          logHealth({
            trigger,
            connState: diag.connState,
            action: 'check-stalled',
          });
        }
        if (
          unhealthyMs >= escalateReprobeMs &&
          !diag.callActive &&
          canAttemptNormal(ts)
        ) {
          lastNormalRecoveryAt = ts;
          normalAttempt += 1;
          if (consecutiveFailures >= 2 && !options.isImActive()) {
            consecutiveFailures = 0;
            options.reloadMicroApp();
            logHealth({
              trigger,
              connState: diag.connState,
              action: 'reload-stalled',
            });
          } else if (typeof im.recoverConnection === 'function') {
            const ok = await im
              .recoverConnection({ forceReprobe: true })
              .catch(() => false);
            consecutiveFailures = ok ? 0 : consecutiveFailures + 1;
            logHealth({
              trigger,
              connState: diag.connState,
              action: ok ? 'reprobe-ok' : 'reprobe-pending',
            });
          } else {
            consecutiveFailures += 1;
          }
        }
        return;
      }

      if (diag.connState === 'idle') {
        if (diag.authProbe === 'probing' || !canAttemptNormal(ts)) return;
        lastNormalRecoveryAt = ts;
        normalAttempt += 1;
        if (
          (typeof im.recoverConnection !== 'function' ||
            consecutiveFailures >= 2) &&
          !diag.callActive &&
          !options.isImActive()
        ) {
          consecutiveFailures = 0;
          options.reloadMicroApp();
          logHealth({ trigger, connState: 'idle', action: 'reload-idle' });
          return;
        }
        if (typeof im.recoverConnection === 'function') {
          const ok = await im
            .recoverConnection({ forceReprobe: true })
            .catch(() => false);
          consecutiveFailures = ok ? 0 : consecutiveFailures + 1;
          logHealth({
            trigger,
            connState: 'idle',
            action: ok ? 'reprobe-ok' : 'reprobe-pending',
          });
        }
        return;
      }

      // closed / rejected
      if (isAccountDisabled(diag)) {
        logHealth({
          trigger,
          connState: diag.connState,
          action: 'skip-account-disabled',
          kickedReason: diag.kickedReason,
          rejectCode: diag.rejectCode,
        });
        return;
      }

      if (isKickedLimit(diag)) {
        if (!isForegroundVisible() || !canAttemptKicked(ts)) return;
        lastKickedRecoveryAt = ts;
        kickedAttempt += 1;
        if (typeof im.recoverConnection === 'function') {
          const ok = await im
            .recoverConnection({ forceReprobe: true })
            .catch(() => false);
          consecutiveFailures = ok ? 0 : consecutiveFailures + 1;
          logHealth({
            trigger,
            connState: diag.connState,
            action: ok ? 'kicked-reprobe-ok' : 'kicked-reprobe-pending',
            kickedReason: diag.kickedReason,
            rejectCode: diag.rejectCode,
          });
        }
        return;
      }

      if (!canAttemptNormal(ts)) return;
      lastNormalRecoveryAt = ts;
      normalAttempt += 1;
      if (options.prepareAuthSession) {
        const sessionOk = await options.prepareAuthSession().catch(() => true);
        if (disposed || !sessionOk) {
          logHealth({
            trigger,
            connState: diag.connState,
            action: 'skip-auth-invalid',
            kickedReason: diag.kickedReason,
            rejectCode: diag.rejectCode,
          });
          return;
        }
      }
      if (typeof im.recoverConnection === 'function') {
        const ok = await im
          .recoverConnection({ forceReprobe: true })
          .catch(() => false);
        consecutiveFailures = ok ? 0 : consecutiveFailures + 1;
        logHealth({
          trigger,
          connState: diag.connState,
          action: ok ? 'recover-ok' : 'recover-pending',
          kickedReason: diag.kickedReason,
          rejectCode: diag.rejectCode,
        });
      } else if (!diag.callActive && !options.isImActive()) {
        options.reloadMicroApp();
        logHealth({
          trigger,
          connState: diag.connState,
          action: 'reload-closed',
          kickedReason: diag.kickedReason,
          rejectCode: diag.rejectCode,
        });
      }
    } finally {
      checking = false;
    }
  };

  const unsubscribeChannel = imRealtimeChannelState.subscribe(() => {
    const nextState = imRealtimeChannelState.getSnapshot().connState;
    if (nextState === lastConnState) return;
    lastConnState = nextState;
    if (nextState === 'connected') {
      resetNormalRecoveryState();
      connectedSince = now();
    } else {
      connectedSince = null;
      if (unhealthySince === null) {
        unhealthySince = now();
      }
    }
  });

  const unsubscribeHost = subscribeHostVisibility((visible) => {
    const becameVisible = visible && !prevHostVisible;
    prevHostVisible = visible;
    if (becameVisible) void runCheck('host-visible');
  });

  const onVisibility = () => {
    if (document.visibilityState === 'visible') void runCheck('visibility');
  };
  const onOnline = () => {
    lastNormalRecoveryAt = 0;
    normalAttempt = 0;
    void runCheck('online');
  };

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('online', onOnline);
  const timer = window.setInterval(() => {
    void runCheck('interval');
  }, checkIntervalMs);

  return {
    checkNow: runCheck,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      unsubscribeHost();
      unsubscribeChannel();
    },
  };
}
