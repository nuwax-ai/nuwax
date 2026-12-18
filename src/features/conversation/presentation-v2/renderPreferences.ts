/**
 * V2 渲染偏好 · 预设与逐类覆盖解析（spec「Rendering and Configuration」）。
 *
 * 三档预设（默认 balanced）：
 * | 节点类型                      | focused | balanced | detailed        |
 * | 思考、上下文                  | 隐藏    | 摘要     | 已完成节点展开   |
 * | 工具、子智能体                | 摘要    | 摘要     | 已完成节点展开   |
 * | 计划                          | 摘要    | 摘要     | 已完成节点展开   |
 * | 已完成交互、未知节点           | 摘要    | 摘要     | 摘要             |
 *
 * 高级设置可把任一类型改为 hidden/summary/expanded；失败节点即使配置隐藏
 * 也至少恢复为错误摘要；隐藏节点不占轨迹行，由「另有 N 项已隐藏」入口恢复。
 * （narration 是穿插过程正文：不受本表过滤，但仍随整轮轨迹展开/收起。）
 */
import type {
  ConversationDisclosureMode,
  ConversationProcessNode,
  ConversationProcessNodeKind,
  ConversationRenderPreferencesV2,
  ConversationRendererPreset,
  ConversationTurnPresentationV2,
  NodePresentationMode,
} from './types';

export const DEFAULT_V2_PRESET: ConversationRendererPreset = 'balanced';

/** 产品默认：过程默认收起，用户点开才看 */
export const DEFAULT_V2_DISCLOSURE: ConversationDisclosureMode = 'collapsed';

/** 节点行类型（narration 排除：穿插直出正文，无行级档位） */
export type RowNodeKind = Exclude<ConversationProcessNodeKind, 'narration'>;

export const PROCESS_NODE_KINDS: RowNodeKind[] = [
  'reasoning',
  'context',
  'tool',
  'subagent',
  'plan',
  'completed-interaction',
  'unknown',
];

export const PRESET_NODE_MODES: Record<
  ConversationRendererPreset,
  Record<RowNodeKind, NodePresentationMode>
> = {
  focused: {
    reasoning: 'hidden',
    context: 'hidden',
    tool: 'summary',
    subagent: 'summary',
    plan: 'summary',
    'completed-interaction': 'summary',
    unknown: 'summary',
  },
  balanced: {
    reasoning: 'summary',
    context: 'summary',
    tool: 'summary',
    subagent: 'summary',
    plan: 'summary',
    'completed-interaction': 'summary',
    unknown: 'summary',
  },
  detailed: {
    reasoning: 'expanded',
    context: 'expanded',
    tool: 'expanded',
    subagent: 'expanded',
    plan: 'expanded',
    'completed-interaction': 'summary',
    unknown: 'summary',
  },
};

export const isRendererPreset = (
  value: unknown,
): value is ConversationRendererPreset =>
  value === 'focused' || value === 'balanced' || value === 'detailed';

export const isNodePresentationMode = (
  value: unknown,
): value is NodePresentationMode =>
  value === 'hidden' || value === 'summary' || value === 'expanded';

export const isDisclosureMode = (
  value: unknown,
): value is ConversationDisclosureMode =>
  value === 'collapsed' || value === 'standard';

/**
 * 解析单节点有效档位：高级覆盖 > 预设表 > summary。
 * 失败节点配置 hidden 时至少恢复为错误摘要（可追溯性下限）。
 */
export function resolveNodeMode(
  node: Pick<ConversationProcessNode, 'kind' | 'failed'>,
  preferences: ConversationRenderPreferencesV2,
): NodePresentationMode {
  // narration 穿插直出正文，不走档位表（防御性兜底；正常链路在拆分前已分流）
  if (node.kind === 'narration') return 'summary';
  const presetModes =
    PRESET_NODE_MODES[preferences.preset] ?? PRESET_NODE_MODES.balanced;
  const overridden = preferences.nodeOverrides?.[node.kind];
  const mode = overridden ?? presetModes[node.kind] ?? 'summary';
  if (mode === 'hidden' && node.failed) {
    return 'summary';
  }
  return mode;
}

export interface TurnNodeVisibility {
  /** 按原序保留的可见节点（mode !== hidden；narration 不受逐类过滤） */
  visibleNodes: ConversationProcessNode[];
  /** 被隐藏的节点数（供「另有 N 项已隐藏」入口；narration 不计） */
  hiddenCount: number;
}

export function splitNodesByVisibility(
  nodes: ConversationProcessNode[],
  preferences: ConversationRenderPreferencesV2,
): TurnNodeVisibility {
  const visibleNodes: ConversationProcessNode[] = [];
  let hiddenCount = 0;
  nodes.forEach((node) => {
    // narration 不受逐类过滤、不参与隐藏计数，渲染层仍遵循整轮折叠状态。
    if (
      node.kind !== 'narration' &&
      resolveNodeMode(node, preferences) === 'hidden'
    ) {
      hiddenCount += 1;
      return;
    }
    visibleNodes.push(node);
  });
  return { visibleNodes, hiddenCount };
}

/**
 * 外层轨迹默认展开态：
 * - collapsed（产品默认）：运行中、终态一律收起，过程由用户点开；
 * - standard：运行轮恒展开；终态轮若未产出最终总结回答（如用户中途停止、
 *   模型断流、或纯工具执行轮无总结正文）且存在过程节点，默认保持展开；
 *   已有最终总结回答的终态轮默认收起，突出结论。
 * 用户手动操作后由渲染层固定，本函数只提供「未手动干预时」的默认值。
 */
export function defaultTraceExpanded(
  turn: Pick<ConversationTurnPresentationV2, 'running'> &
    Partial<Pick<ConversationTurnPresentationV2, 'finalAnswer' | 'nodes'>>,
  preferences: Pick<ConversationRenderPreferencesV2, 'disclosure'>,
): boolean {
  if ((preferences.disclosure ?? DEFAULT_V2_DISCLOSURE) === 'collapsed') {
    return false;
  }
  if (turn.running) return true;
  if (
    turn.finalAnswer !== undefined &&
    !turn.finalAnswer.text.trim() &&
    (turn.nodes?.length ?? 0) > 0
  ) {
    return true;
  }
  return false;
}
