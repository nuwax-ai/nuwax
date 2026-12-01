import { mcpAskResolutionKey } from '@/utils/mcpAskResolution';
import classNames from 'classnames';
import React, { useCallback } from 'react';
import AcpPermissionCard from '../AcpPermissionCard';
import type { InterventionQueueItem } from '../hooks/useActiveInterventionQueue';
import McpAskQuestionCard from '../McpAskQuestionCard';
import type {
  AcpPermissionInteraction,
  AcpPermissionRespondExtras,
  AcpRequestPermissionResponse,
} from '../types/acpIntervention';
import type {
  McpAskInteraction,
  McpAskRespondPayload,
} from '../types/mcpAskIntervention';
import styles from './DockPanel.less';
import dockCardStyles from './intervention-dock-card.module.less';

const STACK_OFFSET_PX = 5;

interface InterventionDockPanelProps {
  items: InterventionQueueItem[];
  keyboardShortcutsEnabled?: boolean;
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

function getItemKey(item: InterventionQueueItem): string {
  if (item.kind === 'acp_permission') {
    return `acp-${item.interaction.intervention.id}`;
  }
  return `ask-${mcpAskResolutionKey(item.interaction)}`;
}

const DockPanel: React.FC<InterventionDockPanelProps> = ({
  items,
  keyboardShortcutsEnabled = true,
  onRespondAcpPermission,
  onRespondMcpAsk,
}) => {
  const renderCard = useCallback(
    (item: InterventionQueueItem, keyboardShortcutsEnabled: boolean) => {
      const dockShellClassName = dockCardStyles.root;
      if (item.kind === 'acp_permission') {
        return (
          <AcpPermissionCard
            interaction={item.interaction}
            docked
            dockShellClassName={dockShellClassName}
            keyboardShortcutsEnabled={keyboardShortcutsEnabled}
            onRespond={(response, extras) =>
              onRespondAcpPermission(item.interaction, response, extras)
            }
          />
        );
      }
      return (
        <McpAskQuestionCard
          key={mcpAskResolutionKey(item.interaction)}
          interaction={item.interaction}
          dockShellClassName={dockShellClassName}
          keyboardShortcutsEnabled={keyboardShortcutsEnabled}
          onRespond={(payload) => onRespondMcpAsk(item.interaction, payload)}
        />
      );
    },
    [onRespondAcpPermission, onRespondMcpAsk],
  );

  if (!items.length) {
    return null;
  }

  const stackDepth = items.length;

  if (stackDepth === 1) {
    return (
      <div className={styles.cardSlot} aria-label="Agent intervention">
        {renderCard(items[0], keyboardShortcutsEnabled)}
      </div>
    );
  }

  const offsetTotal = (stackDepth - 1) * STACK_OFFSET_PX;

  // FIFO：items 已按 sortKey 升序，最早触发的在 front（index 0），逐个审批
  return (
    <div
      className={styles.stackRoot}
      aria-label="Agent interventions"
      style={{
        ['--stack-offset-total' as string]: `${offsetTotal}px`,
      }}
    >
      {stackDepth > 2 ? (
        <span
          className={styles.stackBadge}
          style={{ zIndex: stackDepth + 10 }}
          aria-hidden
        >
          {stackDepth - 1}
        </span>
      ) : null}

      <div className={styles.stack}>
        {items.map((item, index) => {
          const isFront = index === 0;
          return (
            <div
              key={getItemKey(item)}
              className={classNames(styles.stackLayer, {
                [styles.stackLayerFront]: isFront,
                [styles.stackLayerBack]: !isFront,
              })}
              style={{
                zIndex: stackDepth - index,
                ...(isFront
                  ? undefined
                  : {
                      bottom: index * STACK_OFFSET_PX,
                      transform: `translate(${index * STACK_OFFSET_PX}px, -${
                        index * STACK_OFFSET_PX
                      }px)`,
                    }),
              }}
              aria-hidden={!isFront}
            >
              <div className={styles.cardSlot}>
                {renderCard(item, isFront && keyboardShortcutsEnabled)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default DockPanel;
