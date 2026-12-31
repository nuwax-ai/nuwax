import {
  checkImSocketHealth,
  getImSocketDiagnostics,
  recoverImConnection,
} from './store/chat';

export interface ImChannelHealthOptions {
  isCallActive?: () => boolean;
}

/**
 * 将 WS 信道验活、温和恢复与诊断挂到 window.__im；
 * 仅清理本实例挂载的函数引用，避免卸载旧实例时误删新实例引用。
 */
export function installImChannelHealth(
  options: ImChannelHealthOptions = {},
): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const host = window as unknown as { __im?: Record<string, unknown> };
  const bridge: Record<string, unknown> =
    host.__im && typeof host.__im === 'object' ? host.__im : {};

  const checkConnection = () => checkImSocketHealth();
  const recoverConnection = (opts?: { forceReprobe?: boolean }) =>
    recoverImConnection(opts);
  const getHealthDiagnostics = () => ({
    ...getImSocketDiagnostics(),
    callActive: options.isCallActive ? options.isCallActive() : false,
  });

  bridge.checkConnection = checkConnection;
  bridge.recoverConnection = recoverConnection;
  bridge.getHealthDiagnostics = getHealthDiagnostics;
  host.__im = bridge;

  return () => {
    const current = host.__im;
    if (!current || typeof current !== 'object') return;
    if (current.checkConnection === checkConnection)
      delete current.checkConnection;
    if (current.recoverConnection === recoverConnection)
      delete current.recoverConnection;
    if (current.getHealthDiagnostics === getHealthDiagnostics)
      delete current.getHealthDiagnostics;
  };
}
