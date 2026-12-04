import { TaskUiStateContext } from '@/features/conversation/react/taskUiStateContext';
import { t } from '@/services/i18nRuntime';
import type { MessageInfo } from '@/types/interfaces/conversationInfo';
import { mcpAskResolutionKey } from '@/utils/mcpAskResolution';
import { DownOutlined, UpOutlined } from '@ant-design/icons';
import classNames from 'classnames';
import React, {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useActiveInterventionQueue } from '../hooks/useActiveInterventionQueue';
import { useInterventionDialogFocus } from '../hooks/useInterventionDialogFocus';
import type {
  AcpPermissionInteraction,
  AcpPermissionRespondExtras,
  AcpRequestPermissionResponse,
} from '../types/acpIntervention';
import type {
  McpAskInteraction,
  McpAskRespondPayload,
} from '../types/mcpAskIntervention';
import {
  getResolvedMcpAskDraftKeys,
  mcpAskDraftKey,
  reconcileMcpAskDrafts,
} from '../utils/mcpAskDraft';
import styles from './AgentInterventionChatLayer.less';
import DockPanel from './DockPanel';

export interface AgentInterventionChatLayerProps {
  className?: string;
  chatInputContainerRef?: React.RefObject<HTMLDivElement>;
  conversationId?: number | string | null;
  messageList: MessageInfo[];
  onRespondAcpPermission: (
    interaction: AcpPermissionInteraction,
    response: AcpRequestPermissionResponse,
    extras?: AcpPermissionRespondExtras,
  ) => void | Promise<void>;
  onRespondMcpAsk: (
    interaction: McpAskInteraction,
    payload: McpAskRespondPayload,
  ) => void | Promise<void>;
}

const AgentInterventionChatLayer: React.FC<AgentInterventionChatLayerProps> = ({
  className,
  chatInputContainerRef,
  conversationId,
  messageList,
  onRespondAcpPermission,
  onRespondMcpAsk,
}) => {
  const draftScope = useContext(TaskUiStateContext)?.askDraft;
  const scopeKey = draftScope?.key;
  const expired = draftScope?.expired ?? false;
  const history = draftScope?.history;
  const resolved = useMemo(
    () =>
      scopeKey ? getResolvedMcpAskDraftKeys(scopeKey, history) : undefined,
    [scopeKey, history],
  );
  useEffect(() => {
    if (scopeKey)
      reconcileMcpAskDrafts(scopeKey, expired, messageList, resolved);
  }, [scopeKey, expired, messageList, resolved]);

  const [dismissedMcpAskRequestIds, setDismissedMcpAskRequestIds] = useState<
    Set<string>
  >(() => new Set());
  const [collapsedAskKey, setCollapsedAskKey] = useState<string | null>(null);
  const [collapseSupport, setCollapseSupport] = useState<{
    key: string;
    available: boolean;
  } | null>(null);

  const inFlight = useRef(new Set<string>());
  const responseKey = useCallback(
    (interaction: McpAskInteraction) =>
      JSON.stringify([conversationId, mcpAskResolutionKey(interaction)]),
    [conversationId],
  );

  const activeQueueItems = useActiveInterventionQueue(messageList);
  const queueItems = useMemo(
    () =>
      activeQueueItems.filter((item) => {
        if (item.kind !== 'mcp_ask') return true;
        const key = scopeKey
          ? mcpAskDraftKey(scopeKey, item.interaction)
          : undefined;
        return (
          !expired &&
          !(key && resolved?.has(key)) &&
          !dismissedMcpAskRequestIds.has(responseKey(item.interaction))
        );
      }),
    [
      activeQueueItems,
      dismissedMcpAskRequestIds,
      expired,
      resolved,
      responseKey,
      scopeKey,
    ],
  );

  const handleRespondMcpAsk = useCallback(
    async (interaction: McpAskInteraction, payload: McpAskRespondPayload) => {
      const requestId = responseKey(interaction);
      if (inFlight.current.has(requestId)) return;
      inFlight.current.add(requestId);
      setDismissedMcpAskRequestIds((prev) => new Set(prev).add(requestId));
      try {
        await onRespondMcpAsk(interaction, payload);
      } catch (error) {
        setDismissedMcpAskRequestIds((prev) => {
          const next = new Set(prev);
          next.delete(requestId);
          return next;
        });
        console.error('[agentIntervention] Failed to respond MCP ask', error);
      } finally {
        inFlight.current.delete(requestId);
      }
    },
    [onRespondMcpAsk, responseKey],
  );

  // 遮罩对话框的焦点管理：有干预时聚焦入内 + Tab 循环 + 关闭还原（hook 须无条件调用）
  const dialogFocus = useInterventionDialogFocus(queueItems.length > 0);

  const frontItem = queueItems[0];
  const activeAskKey =
    frontItem?.kind === 'mcp_ask' ? responseKey(frontItem.interaction) : null;
  const canCollapse =
    activeAskKey !== null &&
    (collapseSupport?.key !== activeAskKey || collapseSupport.available);
  const collapsed = canCollapse && collapsedAskKey === activeAskKey;

  useLayoutEffect(() => {
    const host = dialogFocus.containerRef.current;
    if (!host || !activeAskKey) return;
    const card = host.querySelector<HTMLElement>('[role="region"]');
    if (!card) return;
    const input = chatInputContainerRef?.current;
    const measure = () => {
      const wasCollapsed = host.classList.contains(styles.collapsed);
      if (wasCollapsed) host.classList.remove(styles.collapsed);
      const expandedHeight = card.getBoundingClientRect().height;
      const hostStyle = getComputedStyle(host);
      const inputHeight =
        input?.offsetHeight ??
        Number.parseFloat(hostStyle.getPropertyValue('--chat-input-height'));
      const extraHeight =
        Number.parseFloat(
          hostStyle.getPropertyValue('--intervention-fold-extra'),
        ) || 70;
      if (wasCollapsed) host.classList.add(styles.collapsed);
      if (!expandedHeight || !Number.isFinite(inputHeight) || inputHeight <= 0)
        return;
      const available = expandedHeight > inputHeight + extraHeight + 1;
      setCollapseSupport((previous) =>
        previous?.key === activeAskKey && previous.available === available
          ? previous
          : { key: activeAskKey, available },
      );
      if (!available) setCollapsedAskKey(null);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    [
      card,
      input,
      card.querySelector('header'),
      card.querySelector('form'),
    ].forEach((element) => {
      if (element) observer.observe(element);
    });
    return () => observer.disconnect();
  }, [
    activeAskKey,
    chatInputContainerRef,
    dialogFocus.containerRef,
    queueItems.length,
  ]);

  useEffect(() => {
    if (!queueItems.length) setCollapsedAskKey(null);
  }, [queueItems.length]);

  useEffect(() => {
    setCollapsedAskKey(null);
  }, [conversationId]);

  if (!queueItems.length) {
    return null;
  }

  return (
    <div
      className={classNames(styles.host, className, {
        [styles.collapsed]: collapsed,
      })}
      data-agent-intervention-dock
      role="dialog"
      aria-modal="true"
      aria-label={t('PC.Components.AgentInterventionChatLayer.dialogLabel')}
      tabIndex={-1}
      ref={dialogFocus.containerRef}
      onKeyDown={dialogFocus.handleKeyDown}
    >
      <div className={styles.panel}>
        {canCollapse ? (
          <div className={styles.toolbar}>
            <button
              type="button"
              className={styles.collapseButton}
              aria-expanded={!collapsed}
              onClick={() =>
                setCollapsedAskKey(collapsed ? null : activeAskKey)
              }
            >
              {t(
                collapsed
                  ? 'PC.Components.AgentInterventionChatLayer.expand'
                  : 'PC.Components.AgentInterventionChatLayer.collapse',
              )}
              {collapsed ? (
                <UpOutlined aria-hidden />
              ) : (
                <DownOutlined aria-hidden />
              )}
            </button>
          </div>
        ) : null}
        <DockPanel
          items={queueItems}
          onRespondAcpPermission={onRespondAcpPermission}
          onRespondMcpAsk={handleRespondMcpAsk}
        />
      </div>
    </div>
  );
};

export default AgentInterventionChatLayer;
