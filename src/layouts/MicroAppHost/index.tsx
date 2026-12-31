import useCommercialEdition from '@/hooks/useCommercialEdition';
import { t } from '@/services/i18nRuntime';
import { createImChannelHealthMonitor } from '@/services/imChannelHealth';
import {
  setPartnerAvailability,
  subscribeImEvents,
} from '@/services/imEventBridge';
import { expireMicroAppSession } from '@/services/microAppAuth';
import {
  getCurrentLoginStatus,
  subscribeLoginStatus,
} from '@/services/userService';
import { prepareMicroAppAuthSession } from '@/utils/businessAuth';
import { isWorkCommercialApp } from '@/utils/commercialEdition';
import eventBus, { EVENT_NAMES } from '@/utils/eventBus';
import { containsEnabledImMenu } from '@/utils/imMenuPolicy';
import { findMicroAppRoute, MICRO_APP_ROUTES } from '@/utils/microAppRoutes';
import { Button, Spin } from 'antd';
import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { history, useModel } from 'umi';
import { createEntryFetch } from './entryFetch';
import styles from './index.less';
import { microAppLifecycleQueue } from './lifecycle';
import { watchMicroAppLoad } from './loadDiagnostics';
import { microAppHostStore, type MicroAppHostEntry } from './store';
import useDelegatedScrollbarScrollShow from './useDelegatedScrollbarScrollShow';

interface MicroAppInstanceProps {
  entry: MicroAppHostEntry;
  active: boolean;
  onAuthExpiredChange?: (expired: boolean) => void;
}

class MicroAppSessionExpiredError extends Error {
  constructor(message = '微应用会话已失效') {
    super(message);
    this.name = 'MicroAppSessionExpiredError';
  }
}

const MicroAppInstance: React.FC<MicroAppInstanceProps> = ({
  entry,
  active,
  onAuthExpiredChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef({ entry, active });
  currentRef.current = { entry, active };
  const leaseRef = useRef<ReturnType<typeof microAppLifecycleQueue.acquire>>();
  const navigationEnabledRef = useRef(false);
  const [retry, setRetry] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(
    'loading',
  );

  useEffect(() => {
    const config = MICRO_APP_ROUTES.find((item) => item.name === entry.name);
    const container = containerRef.current;
    if (!config || !container) return;
    const loadLog = watchMicroAppLoad(
      entry.name === 'nuwax-im-web' ? 'im' : 'repo',
    );
    let mounted = true;
    let authExpired = false;
    let stopRetry: (() => void) | undefined;
    setStatus('loading');
    let unsubscribeImEvents: (() => void) | undefined;
    const callRoot =
      entry.name === 'nuwax-im-web' ? document.createElement('div') : undefined;
    if (callRoot) {
      callRoot.setAttribute('data-message-app-scope', '');
      callRoot.className = styles.callRoot;
      document.body.appendChild(callRoot);
    }

    const navigate = (
      path: string,
      replace = false,
      ownAppOnly = false,
    ): boolean => {
      if (
        !mounted ||
        !navigationEnabledRef.current ||
        !currentRef.current.active ||
        typeof path !== 'string' ||
        !/^\/(?!\/)/.test(path) ||
        /[\\\u0000-\u001f\u007f]/.test(path)
      )
        return false;
      try {
        const url = new URL(path, window.location.origin);
        if (
          url.origin !== window.location.origin ||
          (ownAppOnly && findMicroAppRoute(url.pathname)?.name !== entry.name)
        )
          return false;
        const target = `${url.pathname}${url.search}${url.hash}`;
        const current = history.location;
        if (
          `${current.pathname}${current.search}${current.hash || ''}` !== target
        ) {
          if (replace) history.replace(target);
          else history.push(target);
        }
        return true;
      } catch {
        return false;
      }
    };
    // 保留旧内部路由的边界；IM 的宿主能力由乾坤 props.host 下发。
    const onNavigate = (path: string, replace = false) => {
      navigate(path, replace, true);
    };
    const host: Window['NuwaxHost'] = {
      navigate: (path, options) => navigate(path, options?.replace === true),
    };

    const lease = microAppLifecycleQueue.acquire(entry.name, async () => {
      loadLog.phase('session-sync');
      const sessionReady = await prepareMicroAppAuthSession();
      if (!mounted) throw new Error('微应用加载已取消');
      if (!sessionReady) {
        authExpired = true;
        onAuthExpiredChange?.(true);
        stopRetry?.();
        loadLog.authExpired();
        const returnPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        const target = `/login?redirect=${encodeURIComponent(returnPath)}`;
        void expireMicroAppSession(target, entry.name, {
          skipRecheck: true,
        }).catch((error) =>
          console.error('[micro-app] 会话同步失效认证跳转失败', error),
        );
        throw new MicroAppSessionExpiredError();
      }
      loadLog.phase('qiankun-import');
      const { loadMicroApp } = await import('qiankun');
      if (!mounted) throw new Error('微应用加载已取消');
      navigationEnabledRef.current = true;
      loadLog.phase('entry-assets');
      const handle = loadMicroApp(
        {
          name: entry.name,
          entry: config.entry,
          container,
          props: {
            path: currentRef.current.entry.path,
            active: currentRef.current.active,
            navigationRevision: currentRef.current.entry.navigationRevision,
            onNavigate,
            ...(entry.name === 'nuwax-im-web' ? { host, callRoot } : {}),
            onAuthExpired: (target: string) => {
              if (mounted) {
                authExpired = true;
                onAuthExpiredChange?.(true);
                stopRetry?.();
                loadLog.authExpired();
                void expireMicroAppSession(target, entry.name, {
                  onRetained: () => {
                    if (mounted) {
                      authExpired = false;
                      onAuthExpiredChange?.(false);
                    }
                  },
                }).catch((error) =>
                  console.error('[micro-app] 认证跳转失败', error),
                );
              }
            },
          },
        },
        {
          sandbox: true,
          fetch: createEntryFetch(config.entry),
          // Vite 的 ESM 入口只求值一次；重新登录后容器 XPath 可能变化。
          // 按应用名复用同一个 qiankun 生命周期和沙箱，避免新沙箱等不到注册。
          $$cacheLifecycleByAppName: entry.name === 'nuwax-im-web',
        },
      );
      loadLog.trackParcel(() => handle.getStatus());
      return handle;
    });
    leaseRef.current = lease;
    void lease.ready.then(
      (handle) => {
        if (handle && !lease.isDisposed()) {
          loadLog.finish('ready');
          if (entry.name === 'nuwax-im-web') {
            onAuthExpiredChange?.(false);
            unsubscribeImEvents = subscribeImEvents();
          }
          setStatus('ready');
        }
      },
      (error) => {
        if (!lease.isDisposed()) {
          if (authExpired || error instanceof MicroAppSessionExpiredError) {
            navigationEnabledRef.current = false;
            return;
          }
          loadLog.finish('failed');
          console.error('[micro-app] 加载失败', error);
          navigationEnabledRef.current = false;
          setStatus('failed');
          // 后台没有可见的重试按钮。只重试尚未挂载成功的消息实例，
          // 不因路由更新失败或网络波动重建已在通话的实例。
          if (entry.name !== 'nuwax-im-web' || authExpired) return;
          const delay = [2000, 5000, 15000][retry];
          const retryMount = () => {
            if (
              !mounted ||
              authExpired ||
              !getCurrentLoginStatus() ||
              !navigator.onLine
            )
              return;
            stopRetry?.();
            setRetry(retry + 1);
          };
          const timer =
            delay === undefined
              ? undefined
              : window.setTimeout(retryMount, delay);
          window.addEventListener('online', retryMount);
          stopRetry = () => {
            window.clearTimeout(timer);
            window.removeEventListener('online', retryMount);
          };
        }
      },
    );
    return () => {
      mounted = false;
      stopRetry?.();
      loadLog.dispose();
      navigationEnabledRef.current = false;
      unsubscribeImEvents?.();
      lease.dispose();
      callRoot?.remove();
      if (leaseRef.current === lease) leaseRef.current = undefined;
    };
  }, [entry.name, entry.generation, retry]);

  useEffect(() => {
    const lease = leaseRef.current;
    if (!lease) return;
    void lease
      .update({
        path: entry.path,
        active,
        navigationRevision: entry.navigationRevision,
      })
      .catch((error) => {
        if (!lease.isDisposed()) {
          if (error instanceof MicroAppSessionExpiredError) {
            navigationEnabledRef.current = false;
            return;
          }
          console.error('[micro-app] 路由同步失败', error);
          navigationEnabledRef.current = false;
          setStatus('failed');
        }
      });
  }, [entry.path, entry.navigationRevision, active, retry]);

  return (
    <div
      data-micro-app={entry.name}
      aria-hidden={!active}
      style={{
        display: active ? 'block' : 'none',
        height: '100%',
        width: '100%',
        position: 'relative',
      }}
    >
      <div ref={containerRef} className={styles.container} />
      {status !== 'ready' && (
        <div
          role={status === 'failed' ? 'alert' : 'status'}
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            background: 'var(--xagi-color-bg-container, #fff)',
          }}
        >
          {status === 'loading' ? (
            <>
              <Spin />
              <span>{t('PC.Components.MicroAppHost.loading')}</span>
            </>
          ) : (
            <>
              <span>{t('PC.Components.MicroAppHost.loadFailed')}</span>
              <Button onClick={() => microAppHostStore.reload(entry.name)}>
                {t('PC.Components.MicroAppHost.retry')}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
};

/** 固定在主站内容插槽内；仅当前微应用占位，其余实例常驻隐藏。 */
const MicroAppHost: React.FC = () => {
  const { workCommercialEdition } = useCommercialEdition();
  const { menuTree } = useModel('menuModel');
  const hasImMenu = containsEnabledImMenu(menuTree);
  const loggedIn = useSyncExternalStore(
    subscribeLoginStatus,
    getCurrentLoginStatus,
    () => false,
  );
  const snapshot = useSyncExternalStore(
    microAppHostStore.subscribe,
    microAppHostStore.getSnapshot,
    microAppHostStore.getSnapshot,
  );
  // 子应用滚动条统一「滚动时才出现」：样式锚点 styles.host + 本 hook 的事件委托
  const hostRef = useDelegatedScrollbarScrollShow();
  const imAuthExpiredRef = useRef(false);
  const monitorRef = useRef<ReturnType<
    typeof createImChannelHealthMonitor
  > | null>(null);
  const resubscribedUnsubRef = useRef<(() => void) | undefined>();
  const partnerEnabled = workCommercialEdition && hasImMenu;
  // 已挂载实例在授权撤销或登出后也必须释放，不能仅隐藏路由出口。
  const allowedEntries = loggedIn
    ? snapshot.entries.filter(
        (entry) =>
          (workCommercialEdition || !isWorkCommercialApp(entry.name)) &&
          (entry.name !== 'nuwax-im-web' || hasImMenu),
      )
    : [];
  const hasActiveEntry = allowedEntries.some(
    (entry) => entry.name === snapshot.activeName,
  );

  useEffect(() => {
    setPartnerAvailability({ workCommercialEdition, hasImMenu });
  }, [workCommercialEdition, hasImMenu]);

  useEffect(() => {
    const clear = () => {
      imAuthExpiredRef.current = false;
      resubscribedUnsubRef.current?.();
      resubscribedUnsubRef.current = undefined;
      microAppHostStore.invalidateAll();
    };
    eventBus.on(EVENT_NAMES.AUTH_SESSION_CLEARED, clear);
    return () => eventBus.off(EVENT_NAMES.AUTH_SESSION_CLEARED, clear);
  }, []);

  useEffect(() => {
    if (loggedIn && partnerEnabled) {
      microAppHostStore.ensureBackground('nuwax-im-web', '/instant-message');
    } else if (!loggedIn) {
      imAuthExpiredRef.current = false;
      microAppHostStore.invalidateAll();
    }
  }, [loggedIn, partnerEnabled]);

  useEffect(() => {
    if (!loggedIn || !partnerEnabled) return;
    const monitor = createImChannelHealthMonitor({
      isPartnerEnabled: () => partnerEnabled,
      isAuthExpired: () => imAuthExpiredRef.current,
      isImMounted: () =>
        microAppHostStore
          .getSnapshot()
          .entries.some((entry) => entry.name === 'nuwax-im-web'),
      isImActive: () =>
        microAppHostStore.getSnapshot().activeName === 'nuwax-im-web',
      ensureMounted: () =>
        microAppHostStore.ensureBackground('nuwax-im-web', '/instant-message'),
      reloadMicroApp: () => microAppHostStore.reload('nuwax-im-web'),
      resubscribe: () => {
        resubscribedUnsubRef.current = subscribeImEvents();
      },
      prepareAuthSession: prepareMicroAppAuthSession,
    });
    monitorRef.current = monitor;
    return () => {
      monitorRef.current = null;
      monitor.dispose();
      resubscribedUnsubRef.current?.();
      resubscribedUnsubRef.current = undefined;
    };
  }, [loggedIn, partnerEnabled]);

  return (
    <div
      ref={hostRef}
      data-micro-app-host
      className={styles.host}
      style={{
        height: '100%',
        width: '100%',
        display: hasActiveEntry ? 'block' : 'none',
      }}
    >
      {allowedEntries.map((entry) => (
        <MicroAppInstance
          key={`${entry.name}:${entry.generation}`}
          entry={entry}
          active={snapshot.activeName === entry.name}
          onAuthExpiredChange={
            entry.name === 'nuwax-im-web'
              ? (expired) => {
                  const wasExpired = imAuthExpiredRef.current;
                  imAuthExpiredRef.current = expired;
                  if (wasExpired && !expired) {
                    void monitorRef.current?.checkNow('interval');
                  }
                }
              : undefined
          }
        />
      ))}
    </div>
  );
};

export default MicroAppHost;
