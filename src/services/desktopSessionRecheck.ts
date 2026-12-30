import { USER_INFO } from '@/constants/home.constants';
import { getBusinessRequestAuth } from '@/utils/businessAuth';
import eventBus, { EVENT_NAMES } from '@/utils/eventBus';
import { hostBridge } from '@/utils/hostBridge';

// 旧复核不能清理之后的新登录或已手动结束的会话。
let sessionGeneration = 0;
let pending: {
  task: Promise<void>;
  generation: number;
  userInfo: string | null;
  controller: AbortController;
  retainedCallbacks: Array<() => void>;
} | null = null;
const invalidatePending = () => {
  sessionGeneration += 1;
  pending?.controller.abort();
  pending = null;
};
eventBus.on(EVENT_NAMES.AUTH_SESSION_CLEARED, invalidatePending);
eventBus.on(EVENT_NAMES.AUTH_SESSION_STARTING, invalidatePending);

/**
 * 单个接口的 401/4010/4011 不足以清除桌面 cookie 并停服务，先用账号接口复核。
 * 网络错误或结果不明时保留会话供重试；浏览器和其他宿主返回 false，沿用原流程。
 */
export function recheckDesktopSession(
  onExpired: () => void,
  onRetained?: () => void,
): boolean {
  const product = hostBridge.host.getProduct();
  if (product !== 'nuwax' && product !== 'nuwawork') return false;
  const generation = sessionGeneration;
  const userInfo = localStorage.getItem(USER_INFO);
  if (pending?.generation === generation && pending.userInfo === userInfo) {
    if (onRetained) pending.retainedCallbacks.push(onRetained);
    return true;
  }
  pending?.controller.abort();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8000);
  const retainedCallbacks: Array<() => void> = onRetained ? [onRetained] : [];
  const task = (async () => {
    let expired = false;
    try {
      const endpoint = new URL(
        '/api/user/getLoginInfo',
        new URL(process.env.BASE_URL || '/', window.location.origin),
      ).href;
      const auth = getBusinessRequestAuth(endpoint);
      const response = await fetch(endpoint, {
        method: 'GET',
        credentials: auth.credentials,
        headers: auth.headers,
        cache: 'no-store',
        redirect: 'manual',
        signal: controller.signal,
      });
      expired = response.status === 401;
      if (!expired && response.ok) {
        const payload = await response.json();
        expired = ['4010', '4011'].includes(String(payload?.code));
      }
      if (
        expired &&
        generation === sessionGeneration &&
        localStorage.getItem(USER_INFO) === userInfo &&
        !/^\/(?:login|verify-code)(?:\/|$)/i.test(window.location.pathname)
      ) {
        onExpired();
      }
    } catch {
      // 无法确认会话失效，保留当前会话。
      expired = false;
    } finally {
      window.clearTimeout(timer);
      if (
        !expired &&
        generation === sessionGeneration &&
        localStorage.getItem(USER_INFO) === userInfo
      ) {
        for (const callback of retainedCallbacks) {
          try {
            callback();
          } catch {
            // 隔离复核保留回调异常，不影响主流程。
          }
        }
      }
    }
  })();
  pending = { task, generation, userInfo, controller, retainedCallbacks };
  void task.finally(() => {
    if (pending?.task === task) pending = null;
  });
  return true;
}
