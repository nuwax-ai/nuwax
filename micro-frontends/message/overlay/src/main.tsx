// organize-imports-ignore
// dev refresh 沙箱桩必须先于任何组件模块求值。
import './qiankun-setup';
import {
  exportQiankunLifeCycles,
  qiankunWindow,
} from '@tiny-codes/vite-plugin-qiankun';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { redirectStandaloneImEntry } from '../imEntryRedirect.js';
import App from './App';
import { startCallRecovery } from './callRecovery';
import { installImChannelHealth } from './channelHealth';
import './host.css';
import {
  beginMessageRuntime,
  endMessageRuntime,
  getMessagePortalRoot,
  getMessageHostSnapshot,
  invalidateMessageRequests,
  isMessageActive,
  updateMessageRuntime,
  type MessageHostProps,
} from './hostRuntime';
import { useCallStore } from './store/call';
import { clearHostEventSubscribers } from './lib/customEvents';
import { disposeImNotifications } from './lib/notify';
import { resetTitleBase } from './lib/titleBadge';
import {
  beginImEmbeddedSession,
  disposeImEmbeddedSession,
  useChatStore,
} from './store/chat';
import { startSessionRecovery } from './sessionRecovery';
import './styles.css';
import { startUnreadReconcile } from './unreadReconcile';

let root: Root | null = null;
let queryClient: QueryClient | null = null;
let callRecovery: ReturnType<typeof startCallRecovery> | null = null;
let stopSessionRecovery: (() => void) | null = null;
let stopUnreadReconcile: (() => void) | null = null;
let stopChannelHealth: (() => void) | null = null;

function render(props: MessageHostProps = {}, embedded = false): void {
  if (root !== null) throw new Error('消息实例尚未卸载，拒绝重复挂载');
  const element = embedded
    ? props.container?.querySelector<HTMLElement>('#root')
    : document.getElementById('root');
  if (element === null || element === undefined)
    throw new Error('消息入口缺少应用内 #root 容器');
  beginMessageRuntime(element, props, embedded);
  beginImEmbeddedSession();
  stopChannelHealth = installImChannelHealth({
    isCallActive: () => useCallStore.getState().phase !== 'idle',
  });
  // 先接通信令，再由 React 启动会话，避免首次挂载期间错过通话事件。
  useCallStore.getState().init();
  callRecovery = startCallRecovery(useCallStore);
  if (embedded) stopSessionRecovery = startSessionRecovery();
  stopUnreadReconcile = startUnreadReconcile();
  resetTitleBase();
  queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 30_000 },
    },
  });
  root = createRoot(element);
  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <ConfigProvider
          locale={zhCN}
          prefixCls="nuwax-im"
          iconPrefixCls="nuwax-imicon"
          getPopupContainer={getMessagePortalRoot}
          getTargetContainer={getMessagePortalRoot}
        >
          <App />
        </ConfigProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

exportQiankunLifeCycles({
  name: 'nuwax-im-web',
  mount: async (props) => render(props as MessageHostProps, true),
  update: async (props) => {
    const previous = getMessageHostSnapshot();
    updateMessageRuntime(props as MessageHostProps);
    const next = getMessageHostSnapshot();
    const state = useChatStore.getState();
    // 未鉴权时由启动链路消费最新目标；更新不等待网络，后续目标才能及时接管。
    if (
      next.active &&
      next.navigationRevision !== previous.navigationRevision &&
      state.userId !== null &&
      state.userId !== undefined
    ) {
      void state.openHostDirectConversation().catch((error) => {
        console.error('[message-host] direct navigation failed', error);
      });
    }
    // IM 常驻隐藏，切回不触发 focus/visibilitychange；回到前台时主动对账未读总数。
    if (
      !previous.active &&
      next.active &&
      state.userId !== null &&
      state.userId !== undefined
    ) {
      void state.refreshUnreadTotal().catch(() => undefined);
      // 菜单切换不触发文档可见性变化，响铃时补查房间的明确终态。
      callRecovery?.onHostActive();
    }
    // 从其它菜单回来时补已读仍走源仓的真实焦点/可见性判据。
    if (isMessageActive()) useChatStore.getState().flushPendingRead();
  },
  unmount: async () => {
    callRecovery?.dispose();
    callRecovery = null;
    stopChannelHealth?.();
    stopChannelHealth = null;
    stopSessionRecovery?.();
    stopSessionRecovery = null;
    stopUnreadReconcile?.();
    stopUnreadReconcile = null;
    invalidateMessageRequests();
    try {
      root?.unmount();
    } finally {
      root = null;
      try {
        await queryClient?.cancelQueries();
      } finally {
        queryClient?.clear();
        queryClient = null;
        disposeImEmbeddedSession();
        disposeImNotifications();
        clearHostEventSubscribers();
        resetTitleBase();
        endMessageRuntime();
      }
    }
  },
});

if (
  !qiankunWindow.__POWERED_BY_QIANKUN__ &&
  !redirectStandaloneImEntry(window)
) {
  render();
}
