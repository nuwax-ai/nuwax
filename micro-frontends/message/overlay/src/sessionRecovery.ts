import { useChatStore } from './store/chat';

// 仅恢复首次身份探测。建连后的断网由 ImSocket 处理，不能重新登录打断通话。
export function startSessionRecovery(): () => void {
  const store = useChatStore;
  const delays = [2000, 5000, 15000];
  let attempts = 0;
  let timer: number | undefined;
  const retry = () => {
    const state = store.getState();
    if (
      state.authProbe !== 'unavailable' ||
      (state.userId !== null && state.userId !== undefined) ||
      !navigator.onLine
    )
      return;
    attempts++;
    void state.probePlatformSession();
  };
  const cancel = () => {
    window.clearTimeout(timer);
    window.removeEventListener('online', retry);
  };
  const unsubscribe = store.subscribe((state, previous) => {
    if (state.authProbe === previous.authProbe) return;
    cancel();
    if (state.authProbe === 'probing') return;
    if (
      state.authProbe !== 'unavailable' ||
      (state.userId !== null && state.userId !== undefined)
    ) {
      unsubscribe();
      return;
    }
    window.addEventListener('online', retry);
    const delay = delays[attempts];
    if (delay !== undefined) timer = window.setTimeout(retry, delay);
  });
  return () => {
    cancel();
    unsubscribe();
  };
}
