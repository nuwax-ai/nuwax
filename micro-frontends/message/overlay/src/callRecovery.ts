import { callApi, meetingPublicApi } from './api';
import type {
  CallAnsweredRequest,
  CallDeclinedRequest,
  CallEndedRequest,
} from './api/types';
import {
  getMessageRequestGeneration,
  isMessageRequestCurrent,
} from './hostRuntime';
import type { useCallStore } from './store/call';
import { useChatStore } from './store/chat';

type Calls = typeof useCallStore;
type Snapshot = ReturnType<Calls['getState']>;
type Action = 'answered' | 'declined' | 'ended';

// 只输出关联标识与枚举，禁止整帧、身份、房间名和异常正文。
export function traceCall(id: string, event: string, detail: string) {
  const callId = /^[A-Za-z0-9._-]{1,128}$/.test(id) ? id : 'invalid';
  console.info('[IM-CALL-RECOVERY]', { callId, event, detail, at: Date.now() });
}

function sessionGuard() {
  const generation = getMessageRequestGeneration();
  const chat = useChatStore;
  const { userId, sessionGeneration } = chat.getState();
  return () =>
    isMessageRequestCurrent(generation) &&
    chat === useChatStore &&
    userId !== null &&
    userId !== undefined &&
    chat.getState().userId === userId &&
    chat.getState().sessionGeneration === sessionGeneration;
}

// 同一通话的新信令或用户操作优先，避免旧请求补发覆盖较新的状态。
const pending = new Map<string, symbol>();
export function receivedSignal(id: string, kind: string) {
  pending.delete(id);
  traceCall(id, 'signal', kind);
}

function waitForNetwork(ms: number) {
  return new Promise<void>((resolve) => {
    let timer: number;
    const done = () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', done);
      resolve();
    };
    timer = window.setTimeout(done, ms);
    window.addEventListener('online', done);
  });
}

export function createCallReports(get: () => Snapshot) {
  async function report(
    id: string,
    action: Action,
    send: () => Promise<unknown>,
  ) {
    const current = sessionGuard();
    const token = Symbol();
    pending.set(id, token);
    const deadline = Date.now() + 5000;
    const valid = () => {
      if (!current() || pending.get(id) !== token || Date.now() > deadline)
        return false;
      const { call, phase } = get();
      if (action === 'answered')
        return (
          call?.callId === id && (phase === 'active' || phase === 'connecting')
        );
      return call?.callId !== id || phase !== 'active';
    };
    try {
      if (!navigator.onLine) await waitForNetwork(5000);
      for (let attempt = 0; attempt < 2; attempt++) {
        if (!navigator.onLine || !valid()) {
          traceCall(id, action, 'skipped');
          return;
        }
        traceCall(id, action, attempt ? 'retry' : 'send');
        try {
          await send();
          traceCall(id, action, 'ok');
          return;
        } catch (error) {
          const failure = error as { code?: string; httpStatus?: number };
          const transient =
            failure?.code === 'NETWORK' ||
            [502, 503, 504].includes(failure?.httpStatus ?? 0);
          traceCall(id, action, transient ? 'transient' : 'failed');
          if (!transient || attempt || !valid()) return;
          await waitForNetwork(
            navigator.onLine ? 750 : Math.max(0, deadline - Date.now()),
          );
        }
      }
    } finally {
      if (pending.get(id) === token) pending.delete(id);
    }
  }
  return {
    state: callApi.state,
    answered: (req: CallAnsweredRequest & { callId: string }) =>
      report(req.callId, 'answered', () => callApi.answered(req)),
    declined: (req: CallDeclinedRequest & { callId: string }) =>
      report(req.callId, 'declined', () => callApi.declined(req)),
    ended: (id: string, req: CallEndedRequest) =>
      report(id, 'ended', () => callApi.ended(req)),
  };
}

// 房间终态只能证明通话不可再加入，不能从人数推断接听、拒绝或忙线。
let roomRequestsInFlight = 0;
export function startCallRecovery(calls: Calls) {
  let disposed = false;
  const timers = new Set<number>();
  const controllers = new Set<AbortController>();
  const chat = useChatStore;
  let last:
    | { callId: string; time: number; pending: boolean; reconnected: boolean }
    | undefined;
  const check = async (
    trigger: 'page' | 'restored' | 'connected' | 'host' | 'retry' = 'page',
  ): Promise<void> => {
    const { call, phase } = calls.getState();
    if (
      disposed ||
      !call ||
      call.mode !== 'call' ||
      !call.msgId ||
      (phase !== 'incoming' && phase !== 'outgoing') ||
      !navigator.onLine
    )
      return;
    const { callId, roomName } = call;
    const now = performance.now();
    if (last?.callId === callId && (last.pending || now - last.time < 1500)) {
      if (trigger !== 'page' && trigger !== 'retry' && last.pending)
        last.reconnected = true;
      return;
    }
    const current = sessionGuard();
    // fetch 无法取消时，保留其实际占用，避免反复超时产生无限并发。
    if (!current() || roomRequestsInFlight >= 2) return;
    const request = { callId, time: now, pending: true, reconnected: false };
    last = request;
    const stillRinging = () => {
      const state = calls.getState();
      return (
        !disposed &&
        current() &&
        state.call?.callId === callId &&
        state.call.roomName === roomName &&
        state.phase === phase
      );
    };
    try {
      const controller = new AbortController();
      controllers.add(controller);
      roomRequestsInFlight++;
      const query = meetingPublicApi
        .roomInfoSafe(roomName, controller.signal)
        .finally(() => {
          roomRequestsInFlight--;
          controllers.delete(controller);
        });
      let timer: number | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => {
          controller.abort();
          reject(new Error('timeout'));
        }, 5000);
        timers.add(timer);
      });
      let info: Awaited<ReturnType<typeof meetingPublicApi.roomInfoSafe>>;
      try {
        info = await Promise.race([query, timeout]);
      } finally {
        if (timer !== undefined) {
          window.clearTimeout(timer);
          timers.delete(timer);
        }
      }
      request.pending = false;
      if (last !== request || !stillRinging()) return;
      if (info?.room === roomName && (info.status === 2 || info.status === 3)) {
        traceCall(callId, 'room', 'ended');
        calls.getState().finishExpiredCall();
      } else {
        traceCall(callId, 'room', 'unconfirmed');
        if (request.reconnected && trigger !== 'retry') {
          last = undefined;
          void check('retry');
        }
      }
    } catch {
      if (last !== request) return;
      last = undefined;
      if (!stillRinging()) return;
      traceCall(callId, 'room', 'unavailable');
      // 被首查合并的恢复事件最多补查一次。
      if (request.reconnected && trigger !== 'retry') void check('retry');
    }
  };
  const connected = () => void check('connected');
  let wasHidden = document.visibilityState !== 'visible';
  let wasBlurred = false;
  const visibilityChanged = () => {
    if (document.visibilityState !== 'visible') {
      wasHidden = true;
      return;
    }
    const restored = wasHidden;
    wasHidden = false;
    void check(restored ? 'restored' : 'page');
  };
  const blurred = () => {
    wasBlurred = true;
  };
  const focused = () => {
    const restored = wasBlurred;
    wasBlurred = false;
    if (document.visibilityState === 'visible')
      void check(restored ? 'restored' : 'page');
  };
  const resumed = () => {
    if (document.visibilityState === 'visible') void check('restored');
  };
  const pageShown = (event: PageTransitionEvent) => {
    if (document.visibilityState === 'visible')
      void check(event.persisted ? 'restored' : 'page');
  };
  const offChat = chat.subscribe((state, prev) => {
    if (state.connState === prev.connState) return;
    const call = calls.getState().call;
    if (call?.mode === 'call')
      traceCall(call.callId, 'socket', state.connState);
    if (state.connState === 'connected') connected();
  });
  const offCalls = calls.subscribe((state, prev) => {
    const call = state.call ?? prev.call;
    if (call?.mode === 'call' && state.phase !== prev.phase)
      traceCall(call.callId, 'phase', state.phase);
  });
  document.addEventListener('visibilitychange', visibilityChanged);
  document.addEventListener('resume', resumed);
  window.addEventListener('pageshow', pageShown);
  window.addEventListener('online', connected);
  window.addEventListener('blur', blurred);
  window.addEventListener('focus', focused);
  return {
    onHostActive: () => void check('host'),
    dispose: () => {
      disposed = true;
      controllers.forEach((controller) => controller.abort());
      controllers.clear();
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
      offCalls();
      offChat();
      document.removeEventListener('visibilitychange', visibilityChanged);
      document.removeEventListener('resume', resumed);
      window.removeEventListener('pageshow', pageShown);
      window.removeEventListener('online', connected);
      window.removeEventListener('blur', blurred);
      window.removeEventListener('focus', focused);
    },
  };
}
