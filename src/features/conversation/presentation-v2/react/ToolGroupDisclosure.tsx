/** 工具与思考合并组：组头汇总工具动作，子项按原顺序保留执行与思考详情。 */
import SvgIcon from '@/components/base/SvgIcon';
import { getToolGroupStatus } from '@/features/conversation/presentation-v2/traceItems';
import { dict } from '@/services/i18nRuntime';
import { theme } from 'antd';
import classNames from 'classnames';
import React, { useMemo } from 'react';
import type {
  ConversationProcessNode,
  ConversationToolActionKind,
  ConversationToolGroupTraceItem,
  ConversationToolResource,
} from '../types';
import ProcessNodeRow, {
  getToolNodePresentation,
  toolActionLabel,
  ToolPresentationIcon,
} from './ProcessNodeRow';
import styles from './index.less';

const cx = classNames.bind(styles);

/** 终态组头计数词条（ConversationRendererV2 命名空间内词条名） */
const TOOL_GROUP_COUNT_KEYS: Record<ConversationToolActionKind, string> = {
  terminal: 'toolGroupCountTerminal',
  'file-read': 'toolGroupCountFileRead',
  'file-edit': 'toolGroupCountFileEdit',
  search: 'toolGroupCountSearch',
  browser: 'toolGroupCountBrowser',
  skill: 'toolGroupCountSkill',
  todo: 'toolGroupCountTodo',
  generic: 'toolGroupCountGeneric',
};

export interface ToolGroupDisclosureProps {
  group: ConversationToolGroupTraceItem;
  nodes: ConversationProcessNode[];
  expanded: boolean;
  onToggle: () => void;
  nodeIsExpanded: (node: ConversationProcessNode) => boolean;
  onToggleNode: (nodeId: string) => void;
  onOpenResource?: (resource: ConversationToolResource) => void;
}

const ToolGroupDisclosure: React.FC<ToolGroupDisclosureProps> = ({
  group,
  nodes,
  expanded,
  onToggle,
  nodeIsExpanded,
  onToggleNode,
  onOpenResource,
}) => {
  const { token } = theme.useToken();
  const presentations = useMemo(
    () =>
      nodes
        .filter((node) => node.kind === 'tool')
        .map((node) => ({ node, ...getToolNodePresentation(node) })),
    [nodes],
  );
  const labels = group.actionKinds
    .map((kind) => {
      const matching = presentations.filter((item) => item.kind === kind);
      if (!matching.length) return '';
      const allCreate =
        kind === 'file-edit' && matching.every((item) => item.isCreate);
      const kindStatus = getToolGroupStatus(matching.map((item) => item.node));
      // 运行中的动作类保持动词词条（live 语义）；终态按组内节点数计数拼接。
      // 活动组（整轮仍在跑且本组是最后一项）里，工具执行完到下一条命令到来之间
      // 组内会短暂全部 finished，若此时切回计数词条，标题就在「正在运行命令」与
      // 「运行了 N 条命令」之间随每条命令反复跳变（文案长度、灰阶、扫光一起变，
      // 视觉抖动）。所以活动组整轮保持动词词条，整轮收尾才落成计数。
      if (
        kindStatus === 'running' ||
        (group.active && kindStatus === 'finished')
      ) {
        return toolActionLabel(kind, 'running', allCreate);
      }
      return dict(
        `PC.Components.ConversationRendererV2.${
          allCreate ? 'toolGroupCountFileCreate' : TOOL_GROUP_COUNT_KEYS[kind]
        }`,
        matching.length,
      );
    })
    .filter(Boolean);
  const title = labels.join(' · ');
  const firstKind = presentations[0]?.kind ?? 'generic';
  const bodyId = `v2-tool-group-${React.useId().replace(/:/g, '')}`;

  return (
    <div
      className={cx(styles['tool-group'], {
        [styles['is-failed']]: group.status === 'failed',
      })}
      data-tool-group-id={group.id}
      data-tool-group-active={group.active ? 'true' : 'false'}
    >
      <button
        type="button"
        className={cx(styles['tool-group-toggle'])}
        aria-expanded={expanded}
        aria-controls={bodyId}
        onClick={onToggle}
      >
        <ToolPresentationIcon
          kind={firstKind}
          className={cx(styles['tool-group-icon'])}
          style={{ color: token.colorTextTertiary }}
          aria-hidden="true"
        />
        <span
          className={cx(
            styles['tool-group-title'],
            // 活动组与 running 组同样带扫光：命令间隙若停扫光，标题会随每条
            // 命令反复明暗跳变，观感与文案切换叠加成抖动。
            (group.status === 'running' || group.active) &&
              styles['shimmer-text'],
          )}
        >
          {title}
        </span>
        <span
          className={cx(styles['tool-group-chevron'], {
            [styles['tool-group-chevron-open']]: expanded,
          })}
          aria-hidden="true"
        >
          <SvgIcon name="icons-common-caret_down" style={{ fontSize: 10 }} />
        </span>
      </button>
      {expanded && (
        <div id={bodyId} className={cx(styles['tool-group-body'])}>
          {nodes.map((node) => (
            <ProcessNodeRow
              key={node.id}
              node={node}
              grouped
              expanded={nodeIsExpanded(node)}
              onToggle={() => onToggleNode(node.id)}
              onOpenResource={onOpenResource}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default ToolGroupDisclosure;
