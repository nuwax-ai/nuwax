/**
 * V2 投影 · MessageInfo[] → ConversationPresentationV2（specs/nuwax-conversation-renderer-v2.md）。
 *
 * 历史回放与实时流式共用本函数；legacy model 与 runtime session 两条数据线
 * 产出同构 MessageInfo[]，投影对两线无感（四组合矩阵的唯一投影事实源）。
 *
 * 稳定性契约：
 * - 轮次优先按 requestId 归组，缺失（乐观消息/中断轮/历史常态）回退 USER 边界；
 * - 词法解析容错，畸形内容产出 unknown 节点不中断整轮；
 * - 工具按稳定 executeId 去重（保留最后一次出现的位置与属性，与 V1 分组算法一致）；
 * - 本函数不做异常吞噬：投影层自身 bug 抛出，由渲染层捕获并整份回退 V1。
 */
import { getToolPresentationKind } from '@/components/MarkdownCustomProcess/toolPresentation';
import { AgentComponentTypeEnum, AssistantRoleEnum } from '@/types/enums/agent';
import { MessageStatusEnum, ProcessingEnum } from '@/types/enums/common';
import type {
  ExecuteResultInfo,
  MessageInfo,
  ProcessingInfo,
} from '@/types/interfaces/conversationInfo';
import {
  findAnswerSegmentsThroughAsk,
  findLastAnswerCandidateSegment,
  isAnswerCandidateMessage,
  selectFinalResultAnswerText,
} from './finalAnswerSelection';
import {
  parseMessageSegments,
  stripCustomTags,
  type MessageSegment,
} from './parseMessageSegments';
import type {
  ConversationFinalAnswer,
  ConversationPresentationV2,
  ConversationProcessNode,
  ConversationTurnPresentationV2,
} from './types';

/** 与 useActiveInterventionQueue.isActiveResponseStatus 同语义：pending/submitting（含缺省）视为待回答，不投影为节点 */
const INTERACTION_ACTIVE_STATUS = new Set(['pending', 'submitting']);

const isUserMessage = (message: MessageInfo): boolean =>
  message.role === AssistantRoleEnum.USER;

const isRunningStatus = (status?: string): boolean =>
  status === MessageStatusEnum.Loading ||
  status === MessageStatusEnum.Incomplete;

const firstLine = (text: string, max = 80): string => {
  const line = (text || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
};

/**
 * 思考段时长锚点（会话页面内存）：思考段没有任何后端时间戳，投影在
 * 首见 running / 翻 finished 时打点推 durationMs。锚点放投影层而非
 * 渲染层 effect——focused 预设/轨迹收起时思考行不挂载也能记录。
 * TODO(后端契约)：思考段补 startTime/endTime 后替换此内存锚点。
 */
type ThinkTimingAnchor = { start: number; end?: number };
type ProjectionState = {
  thinkTimingAnchors: Map<string, ThinkTimingAnchor>;
  parsedMessages: WeakMap<
    MessageInfo,
    { text: MessageInfo['text']; segments: MessageSegment[] }
  >;
};
const createProjectionState = (): ProjectionState => ({
  thinkTimingAnchors: new Map(),
  parsedMessages: new WeakMap(),
});
// 保留纯函数入口的兼容观测窗口；每次只保留当前输入里的思考段。
const defaultProjectionState = createProjectionState();

/**
 * 思考行时长的最小可信窗口（ms）。锚点量的是「客户端观测到的思考流式窗口」
 * （首见 running → 翻 finished），而不是模型真实思考时长：后端常把整段思考
 * 一次性突发落盘（分片间隔远小于思考时长），不足 1 秒的窗口在秒级粒度下
 * 既无法与 0 区分、也无法区分「真实思考不足 1 秒」与「突发落盘 / 刷新恢复
 * 中途接入」造成的观测截断——按不可推断处理（回落首行摘要），绝不显示
 * 「持续了 0 秒」（禅道bug2492）。展示层以同一阈值双保险过滤。
 */
export const THINK_DURATION_MIN_MS = 1000;

const thinkDurationMs = (
  nodeId: string,
  running: boolean,
  thinkTimingAnchors: ProjectionState['thinkTimingAnchors'],
): number | undefined => {
  const anchor = thinkTimingAnchors.get(nodeId);
  if (running) {
    // 首见 running 打点。已带 end 的旧锚点说明同一 nodeId 被复用（跨会话
    // 切换不清锚点、无 id 消息的位置兜底键随列表漂移）：同一思考段的状态
    // 只会 thinking→finished 单向翻转，不会再回 running，故重开新锚点，
    // 避免把上一任的起止时间套在本行头上（陈旧差值可能正是 0 秒来源）。
    if (!anchor || anchor.end !== undefined) {
      thinkTimingAnchors.set(nodeId, { start: Date.now() });
    }
    return undefined;
  }
  // 历史消息（刷新后加载）首见即终态：无锚点，不臆造时长
  if (!anchor) return undefined;
  if (anchor.end === undefined) {
    anchor.end = Date.now();
  }
  const durationMs = anchor.end - anchor.start;
  // 观测窗口不足 1 秒（含时钟回拨产生的负差值）视为不可推断：
  // 不做 Math.max(0,·) 钳制——钳成 0 正是「持续了 0 秒」的显示来源
  return durationMs >= THINK_DURATION_MIN_MS ? durationMs : undefined;
};

/** 测试专用：清空思考时长锚点（测试夹具常复用同一 node id，防用例间串扰） */
export const __resetThinkTimingAnchorsForTest = (): void => {
  defaultProjectionState.thinkTimingAnchors.clear();
};

const parseCachedMessage = (
  message: MessageInfo,
  state: ProjectionState,
): MessageSegment[] => {
  const cached = state.parsedMessages.get(message);
  if (cached && cached.text === message.text) return cached.segments;
  const segments = parseMessageSegments(message.text);
  state.parsedMessages.set(message, { text: message.text, segments });
  return segments;
};

const messageStableKey = (
  message: MessageInfo,
  fallbackIndex: number,
): string => {
  const id = message.clientRenderKey || message.id;
  if (id !== null && id !== undefined && String(id).trim() !== '') {
    return String(id);
  }
  return `idx-${message.index ?? fallbackIndex}`;
};

/**
 * 按会话顺序稳定排序。
 *
 * 只有全部消息都带有后端全局 index 时才可直接比较；本地乐观消息和
 * sub 恢复占位没有 index，若用它们的数组位置与历史全局 index 混排，
 * 最新流式轮次会被错误提到列表头部。混合场景以消息仓的数组顺序为准。
 */
const sortMessages = (list: MessageInfo[]): MessageInfo[] => {
  if (!list.every((message) => typeof message.index === 'number')) {
    return list;
  }
  return list.slice().sort((a, b) => a.index - b.index);
};

/** 历史执行结果 → ProcessingInfo（success 推断终态，与 reconcileFinalMessageState.toProcessingData 同规则） */
const toProcessingFromResult = (result: ExecuteResultInfo): ProcessingInfo =>
  ({
    executeId: result.executeId,
    name: result.name,
    type: result.type,
    status:
      result.success === false
        ? ProcessingEnum.FAILED
        : ProcessingEnum.FINISHED,
    result,
    targetId: -1,
    cardBindConfig: null,
  } as unknown as ProcessingInfo);

/**
 * 消息内工具执行详情合并（spec「数据与状态」）：
 * 1) 历史 componentExecutedList 作基底（历史消息 processingList 常缺失，过滤无 executeId 条目）；
 * 2) 消息 processingList（流式）覆盖基底；
 * 3) finalResult.componentExecuteResults（终态）覆盖一切——终态覆盖流式、缺失补齐；
 * 4) finalResult 在场时残余 EXECUTING 判 FAILED（与 reconcileFinalMessageState 同规则）。
 */
const collectProcessingByKey = (
  message: MessageInfo,
): Map<string, ProcessingInfo> => {
  const map = new Map<string, ProcessingInfo>();
  const upsert = (item: ProcessingInfo) => {
    if (!item?.executeId) return;
    map.set(item.executeId, item);
  };
  if (Array.isArray(message.componentExecutedList)) {
    message.componentExecutedList.forEach((raw) => {
      const result = (raw as { result?: ExecuteResultInfo })?.result;
      if (!result?.executeId) return;
      upsert(toProcessingFromResult(result));
    });
  }
  (message.processingList ?? []).forEach(upsert);
  const terminalResults =
    (message.finalResult?.componentExecuteResults ?? []).filter(
      (result) => !!result?.executeId,
    ) ?? [];
  terminalResults.forEach((result) => upsert(toProcessingFromResult(result)));
  if (message.finalResult) {
    map.forEach((item, executeId) => {
      if (item.status === ProcessingEnum.EXECUTING) {
        map.set(executeId, { ...item, status: ProcessingEnum.FAILED });
      }
    });
  }
  return map;
};

const isOpenUiRenderName = (name?: string): boolean =>
  !!name &&
  (/nuwax_render_openui/i.test(name) ||
    /Backend\.Sandbox\.Event\.renderUI/i.test(name));

const isPlainEventSegment = (segment: MessageSegment): boolean =>
  segment.type === 'process' &&
  segment.componentType === AgentComponentTypeEnum.Event &&
  !isOpenUiRenderName(segment.name);

/** 计划呈现语义段：Plan 组件，或名称命中 todo 启发式的工具段（TodoWrite） */
const isTodoPresentingSegment = (
  segment: Extract<MessageSegment, { type: 'process' }>,
  processingByKey: ReadonlyMap<string, ProcessingInfo>,
): boolean => {
  const detail = processingByKey.get(segment.executeId ?? '');
  // live 标签可能保留启动时名称（如 TodoWrite），返回结果已更新为「N todos」。
  // 去重与待办卡使用同一份最新工具信息，避免 Plan 与 ToolCall 重复呈现。
  return (
    getToolPresentationKind({
      componentType: detail?.type ?? segment.componentType,
      name: detail?.name || segment.name,
      result: detail?.result,
    }) === 'todo'
  );
};

/** process 段过滤+去重：丢弃纯 Event 与无 executeId 段（与 V1 渲染 null 分支一致）；executeId 去重保留最后一次出现 */
const dedupeProcessSegments = (
  segments: MessageSegment[],
  processingByKey: ReadonlyMap<string, ProcessingInfo>,
): MessageSegment[] => {
  const lastIndexOf = new Map<string, number>();
  segments.forEach((segment, index) => {
    if (segment.type !== 'process' || !segment.executeId) return;
    lastIndexOf.set(segment.executeId, index);
  });
  const kept = segments.filter((segment, index) => {
    if (segment.type !== 'process') return true;
    if (isPlainEventSegment(segment)) return false;
    if (!segment.executeId) return false;
    return lastIndexOf.get(segment.executeId) === index;
  });
  // 相邻「计划呈现」段去冗余（只保留最后一个）：Plan 组件段（原规则，与
  // groupMarkdownProcesses 同源），扩展到名称命中 todo 启发式的工具段——
  // deepagents TodoWrite 下发 type=ToolCall，连续多次更新只留最新清单
  const result: MessageSegment[] = [];
  kept.forEach((segment) => {
    const prev = result[result.length - 1];
    if (
      segment.type === 'process' &&
      prev?.type === 'process' &&
      isTodoPresentingSegment(segment, processingByKey) &&
      isTodoPresentingSegment(prev, processingByKey)
    ) {
      result.pop();
    }
    result.push(segment);
  });
  return result;
};

const processingNodeStatus = (
  segment: Extract<MessageSegment, { type: 'process' }>,
  detail?: ProcessingInfo,
): ConversationProcessNode['status'] => {
  if (detail?.status === ProcessingEnum.FAILED) return 'failed';
  if (detail?.status === ProcessingEnum.FINISHED) return 'finished';
  if (detail?.status === ProcessingEnum.EXECUTING) return 'running';
  if (segment.status === ProcessingEnum.FAILED) return 'failed';
  if (segment.status === ProcessingEnum.FINISHED) return 'finished';
  if (segment.status === ProcessingEnum.EXECUTING) return 'running';
  return 'unknown';
};

interface TurnDraft {
  key: string;
  userMessage?: MessageInfo;
  requestId?: string;
  assistantMessages: MessageInfo[];
}

const collectCompletedAskInteractions = (
  message: MessageInfo,
): NonNullable<ConversationProcessNode['interaction']>[] =>
  (message.mcpAskInteractions ?? [])
    .filter(
      (interaction) =>
        !!interaction.responseStatus &&
        !INTERACTION_ACTIVE_STATUS.has(interaction.responseStatus),
    )
    .map((interaction) => ({
      kind: 'ask' as const,
      title: interaction.input?.title || interaction.input?.description || '',
      answerSummary: '',
      toolCallId: interaction.toolCallId,
      triggeredAt: interaction.triggeredAt,
    }));

const collectCompletedPermissionInteractions = (
  message: MessageInfo,
): NonNullable<ConversationProcessNode['interaction']>[] =>
  (
    (message.acpPermissionInteractions ?? []) as Array<{
      id: string;
      responseStatus?: string;
      selectedOptionId?: string;
      triggeredAt?: number;
      intervention?: {
        acp?: {
          request?: { toolCall?: { toolCallId?: string; title?: string } };
        };
      };
    }>
  )
    .filter(
      (interaction) =>
        !!interaction.responseStatus &&
        !INTERACTION_ACTIVE_STATUS.has(interaction.responseStatus),
    )
    .map((interaction) => ({
      kind: 'permission' as const,
      title: interaction.intervention?.acp?.request?.toolCall?.title || '',
      answerSummary: interaction.selectedOptionId || '',
      toolCallId: interaction.intervention?.acp?.request?.toolCall?.toolCallId,
      triggeredAt: interaction.triggeredAt,
    }));

/** 单轮投影：节点序列、最终回答、指标 */
const projectTurn = (
  draft: TurnDraft,
  state: ProjectionState,
): ConversationTurnPresentationV2 => {
  const assistantMessages = draft.assistantMessages;
  const running = assistantMessages.some((message) =>
    isRunningStatus(message.status),
  );
  // 终态/状态参考消息取最后一条 ASSISTANT 角色消息：assistantMessages 含
  // SYSTEM/FUNCTION（context），轮末跟随时其无 status，不得遮蔽真实终态
  const lastAssistantRoleMessage = [...assistantMessages]
    .reverse()
    .find((message) => message.role === AssistantRoleEnum.ASSISTANT);
  const assistantStatus = lastAssistantRoleMessage?.status;
  const terminalStatus: ConversationTurnPresentationV2['terminalStatus'] =
    assistantStatus === MessageStatusEnum.Error ||
    // 历史快照消息可能不带临时 status：与 ConversationStatus 同口径，success=false 视为失败，
    // 不能把历史失败轮投影成“运行完毕”。
    (!assistantStatus &&
      lastAssistantRoleMessage?.finalResult?.success === false)
      ? 'error'
      : assistantStatus === MessageStatusEnum.Stopped
      ? 'stopped'
      : 'complete';

  const parsedSegments = assistantMessages.map((message) =>
    parseCachedMessage(message, state),
  );

  // ---- 最终回答第一优先级：最新输出的 finalResult（剥标签后仍非空）----
  let answerFromFinalResult: string | undefined;
  let answerFromFinalResultMessageIndex: number | undefined;
  for (let i = assistantMessages.length - 1; i >= 0; i -= 1) {
    if (!isAnswerCandidateMessage(assistantMessages[i])) continue;
    const outputText = assistantMessages[i].finalResult?.outputText;
    const stripped = outputText ? stripCustomTags(outputText) : '';
    if (stripped) {
      answerFromFinalResult = stripped;
      answerFromFinalResultMessageIndex = i;
      break;
    }
    // 续接的新输出尚无 finalResult 时，旧结果不得盖过新正文或流式占位。
    // SYSTEM/QUESTION 等非回答消息已跳过；空的已完成消息仍允许历史回退。
    if (
      isRunningStatus(assistantMessages[i].status) ||
      parsedSegments[i].some(
        (segment) => segment.type === 'text' && !!segment.content.trim(),
      )
    ) {
      break;
    }
  }

  // ---- 确定「回答正文段」归属（回答不进轨迹，其余正文段为 narration）----
  const lastAnswerSegment = findLastAnswerCandidateSegment(
    assistantMessages,
    parsedSegments,
  );
  const normalizeForCompare = (text: string): string =>
    text.replace(/\s+/g, '');
  /** outputText 与正文段同源判定：任一方向包含即视为同一内容（终态 outputText 常为正文段的聚合/截断） */
  const isSameAnswerContent = (
    outputText: string,
    segmentText: string,
  ): boolean => {
    const a = normalizeForCompare(outputText);
    const b = normalizeForCompare(segmentText);
    if (!a || !b) return false;
    return a.includes(b) || b.includes(a);
  };
  const answerRef: { messageIndex: number; segmentIndex: number } | null =
    (() => {
      if (answerFromFinalResult) {
        // 去重：消息末尾与 outputText 同源的正文段即最终回答本身，不得再入轨迹
        const tail = lastAnswerSegment;
        if (
          tail &&
          isSameAnswerContent(
            answerFromFinalResult,
            (
              parsedSegments[tail.messageIndex][tail.segmentIndex] as Extract<
                MessageSegment,
                { type: 'text' }
              >
            ).content,
          )
        ) {
          return tail;
        }
        return null;
      }
      if (running) {
        // 运行态：最后一条候选消息的末尾若为正文段，即为实时回答区。
        // 轮末瞬时跟随 SYSTEM/FUNCTION（非候选）时回退扫描最后的候选正文段，
        // 避免实时回答区闪烁清空、已流出正文降级为轨迹摘要。
        const last = parsedSegments.length - 1;
        if (last < 0) return null;
        if (!isAnswerCandidateMessage(assistantMessages[last])) {
          return lastAnswerSegment;
        }
        const segs = parsedSegments[last];
        const tail = segs[segs.length - 1];
        return tail?.type === 'text' && tail.content.trim()
          ? { messageIndex: last, segmentIndex: segs.length - 1 }
          : null;
      }
      // 终态回退：全轮最后一个非空候选正文段
      return lastAnswerSegment;
    })();

  const resolvedFinalResultAnswer = selectFinalResultAnswerText({
    outputText: answerFromFinalResult,
    outputMessageIndex: answerFromFinalResultMessageIndex,
    running,
    messages: assistantMessages,
    parsedSegments,
  });
  const answerRefs = findAnswerSegmentsThroughAsk(
    assistantMessages,
    parsedSegments,
    answerRef,
  );
  const finalAnswer: ConversationFinalAnswer = resolvedFinalResultAnswer
    ? { text: resolvedFinalResultAnswer, source: 'finalResult' }
    : answerRef
    ? {
        text: answerRefs
          .map(
            (ref) =>
              (
                parsedSegments[ref.messageIndex][ref.segmentIndex] as Extract<
                  MessageSegment,
                  { type: 'text' }
                >
              ).content,
          )
          .join('\n\n'),
        source: 'messageText',
      }
    : { text: '', source: 'none' };

  // ---- 组装节点（保持真实顺序）----
  // 回答正文段按对象身份排除（dedupe 只会移除 process 段，text 段对象引用稳定）
  const answerSegments = new Set(
    answerRefs
      .map((ref) => parsedSegments[ref.messageIndex][ref.segmentIndex])
      .filter(
        (segment) =>
          !resolvedFinalResultAnswer ||
          (segment.type === 'text' &&
            isSameAnswerContent(resolvedFinalResultAnswer, segment.content)),
      ),
  );
  const nodes: ConversationProcessNode[] = [];
  const processNodePositions = new Map<string, number>();
  assistantMessages.forEach((message, messageIndex) => {
    const messageKey = messageStableKey(message, messageIndex);
    const processingByKey = collectProcessingByKey(message);

    // SYSTEM/FUNCTION 消息整体作为 context 节点（上下文/系统提示），不再做段解析：
    // 其正文是上下文内容，既不产生 narration，也不得成为最终回答
    if (
      message.role === AssistantRoleEnum.SYSTEM ||
      message.role === AssistantRoleEnum.FUNCTION
    ) {
      nodes.push({
        id: `${messageKey}-context`,
        kind: 'context',
        title: '',
        summary: firstLine(message.text ?? ''),
        status: 'finished',
        failed: false,
        text: message.text ?? '',
      });
      return;
    }

    // 历史消息兜底：text 无思考标签但有聚合 think/thinkBlocks 时补 reasoning 节点
    const segments = parsedSegments[messageIndex];
    const hasThinkSegment = segments.some((seg) => seg.type === 'think');
    if (!hasThinkSegment) {
      const thinkTexts =
        message.thinkBlocks?.filter((block) => !!block && !!block.trim()) ??
        (message.think?.trim() ? [message.think] : []);
      thinkTexts.forEach((thinkText, blockIndex) => {
        nodes.push({
          id: `${messageKey}-think-legacy-${blockIndex}`,
          kind: 'reasoning',
          title: '',
          summary: firstLine(thinkText),
          status: 'finished',
          failed: false,
          thinkText,
        });
      });
    }

    const processSegments = dedupeProcessSegments(segments, processingByKey);
    processSegments.forEach((segment, segmentIndex) => {
      if (segment.type === 'think') {
        const thinkNodeId = `${messageKey}-think-${segmentIndex}`;
        const thinkRunning = segment.status === 'thinking';
        nodes.push({
          id: thinkNodeId,
          kind: 'reasoning',
          title: '',
          summary: firstLine(segment.content),
          status: thinkRunning ? 'running' : 'finished',
          failed: false,
          thinkText: segment.content,
          durationMs: thinkDurationMs(
            thinkNodeId,
            thinkRunning,
            state.thinkTimingAnchors,
          ),
        });
        return;
      }
      if (segment.type === 'process') {
        const detail = segment.executeId
          ? processingByKey.get(segment.executeId)
          : undefined;
        const status = processingNodeStatus(segment, detail);
        const kind: ConversationProcessNode['kind'] =
          segment.componentType === AgentComponentTypeEnum.SubAgent
            ? 'subagent'
            : segment.componentType === AgentComponentTypeEnum.Plan
            ? 'plan'
            : 'tool';
        const node: ConversationProcessNode = {
          id: segment.executeId ?? `${messageKey}-process-${segmentIndex}`,
          kind,
          title: detail?.name || segment.name || segment.componentType || '',
          summary: firstLine(detail?.executingMessage ?? ''),
          status,
          failed: status === 'failed',
          processing: detail,
          executeId: segment.executeId,
          componentType: segment.componentType,
          segmentStatus: segment.status,
          startTime:
            typeof detail?.result?.startTime === 'number'
              ? detail.result.startTime
              : undefined,
          endTime:
            typeof detail?.result?.endTime === 'number'
              ? detail.result.endTime
              : undefined,
        };
        // 同轮恢复流会重放快照已有的执行。维持节点位置和 key，只更新其状态。
        const previousIndex = processNodePositions.get(node.id);
        if (previousIndex !== undefined) {
          const previous = nodes[previousIndex];
          nodes[previousIndex] = {
            ...node,
            processing: node.processing ?? previous.processing,
            startTime: node.startTime ?? previous.startTime,
            endTime: node.endTime ?? previous.endTime,
          };
        } else {
          processNodePositions.set(node.id, nodes.length);
          nodes.push(node);
        }
        return;
      }
      if (segment.type === 'unknown') {
        nodes.push({
          id: `${messageKey}-unknown-${segmentIndex}`,
          kind: 'unknown',
          title: '',
          summary: firstLine(segment.content),
          status: 'unknown',
          failed: false,
          text: segment.content,
        });
        return;
      }
      // text 段：被选为最终回答的段不进轨迹；其余为中间正文（narration）——
      // 留在节点序列原位穿插（工具之间），渲染层直出正文而非折叠行
      if (answerSegments.has(segment)) {
        return;
      }
      nodes.push({
        id: `${messageKey}-narration-${segmentIndex}`,
        kind: 'narration',
        title: '',
        summary: firstLine(segment.content),
        status: running ? 'running' : 'finished',
        failed: false,
        text: segment.content,
      });
    });

    // 已完成交互（提问/权限）→ completed-interaction 节点（待回答的留在 dock，不进轨迹）
    const completedInteractions = [
      ...collectCompletedAskInteractions(message),
      ...collectCompletedPermissionInteractions(message),
    ];
    completedInteractions.forEach((interaction) => {
      const anchorIndex = interaction.toolCallId
        ? (() => {
            const idx = nodes.findIndex(
              (node) => node.id === interaction.toolCallId,
            );
            return idx;
          })()
        : -1;
      const node: ConversationProcessNode = {
        id: `${messageKey}-interaction-${
          interaction.toolCallId ?? nodes.length
        }`,
        kind: 'completed-interaction',
        title: interaction.title,
        summary: interaction.answerSummary,
        status: 'finished',
        failed: false,
        interaction,
      };
      if (anchorIndex >= 0) {
        nodes.splice(anchorIndex + 1, 0, node);
      } else {
        nodes.push(node);
      }
    });
  });

  // ---- 指标 ----
  const toolExecuteIds = new Set(
    nodes
      .filter((node) => node.kind === 'tool' || node.kind === 'subagent')
      .map((node) => node.executeId ?? node.id),
  );
  const messageCount = nodes.filter(
    (node) =>
      node.kind === 'reasoning' ||
      node.kind === 'context' ||
      node.kind === 'completed-interaction',
  ).length;

  const lastFinalResult = [...assistantMessages]
    .reverse()
    .find((message) => message.finalResult)?.finalResult;
  let elapsedMs: number | undefined;
  let elapsedAnchor: number | undefined;
  let elapsedSource: 'finalResult' | 'tools' | undefined;
  if (running) {
    // 续接期间旧助手消息可能已有 finalResult，计时仍从本轮开始。
    const userStartTime = new Date(draft.userMessage?.time ?? '').getTime();
    const starts = nodes
      .map((node) => node.startTime)
      .filter((value): value is number => Number.isFinite(value));
    const assistantStartTime = new Date(
      assistantMessages[0]?.time ?? '',
    ).getTime();
    if (Number.isFinite(userStartTime)) {
      elapsedAnchor = userStartTime;
    } else if (starts.length) {
      elapsedAnchor = Math.min(...starts);
    } else if (Number.isFinite(assistantStartTime)) {
      elapsedAnchor = assistantStartTime;
    }
  } else if (
    Number.isFinite(lastFinalResult?.startTime) &&
    Number.isFinite(lastFinalResult?.endTime) &&
    lastFinalResult!.endTime >= lastFinalResult!.startTime
  ) {
    elapsedMs = lastFinalResult!.endTime - lastFinalResult!.startTime;
    elapsedSource = 'finalResult';
  } else {
    const timedNodes = nodes.filter(
      (node) =>
        (node.kind === 'tool' || node.kind === 'subagent') &&
        Number.isFinite(node.startTime) &&
        Number.isFinite(node.endTime) &&
        node.endTime! >= node.startTime!,
    );
    if (timedNodes.length) {
      elapsedMs =
        Math.max(...timedNodes.map((node) => node.endTime!)) -
        Math.min(...timedNodes.map((node) => node.startTime!));
      elapsedSource = 'tools';
    }
  }

  return {
    key: draft.key,
    userMessage: draft.userMessage,
    userAttachments: draft.userMessage?.attachments,
    assistantMessages,
    nodes,
    finalAnswer,
    running,
    terminalStatus,
    metrics: {
      toolCount: toolExecuteIds.size,
      messageCount,
      elapsedMs,
      elapsedSource,
      elapsedAnchor,
    },
  };
};

/**
 * 消息列表 → 轮次展示投影。纯函数；分组规则：
 * USER 消息开启新轮；无 USER 前导的 assistant/system 消息（历史半轮/开场白）
 * 自成一轮；同一轮内非空 requestId 变化时切分新轮（requestId 优先归组）。
 */
function projectWithState(
  messageList: MessageInfo[] | undefined | null,
  state: ProjectionState,
): ConversationPresentationV2 {
  const ordered = sortMessages((messageList ?? []).slice());
  const drafts: TurnDraft[] = [];
  let current: TurnDraft | null = null;
  let seq = 0;

  ordered.forEach((message, position) => {
    if (isUserMessage(message)) {
      current = {
        key: `turn-${messageStableKey(message, position)}`,
        userMessage: message,
        requestId: message.requestId ?? undefined,
        assistantMessages: [],
      };
      drafts.push(current);
      return;
    }
    if (!current) {
      current = {
        key: `turn-head-${messageStableKey(message, position)}`,
        assistantMessages: [],
      };
      drafts.push(current);
    }
    const nextRequestId = message.requestId ?? undefined;
    const turnRequestId = current.requestId ?? nextRequestId;
    if (
      turnRequestId &&
      nextRequestId &&
      nextRequestId !== turnRequestId &&
      current.assistantMessages.length > 0
    ) {
      current = {
        key: `turn-${messageStableKey(message, position)}-${seq++}`,
        requestId: nextRequestId,
        assistantMessages: [],
      };
      drafts.push(current);
    } else if (!current.requestId && nextRequestId) {
      current.requestId = nextRequestId;
    }
    current.assistantMessages.push(message);
  });

  const turns = drafts.map((draft) => projectTurn(draft, state));
  const presentReasoningIds = new Set(
    turns.flatMap((turn) =>
      turn.nodes
        .filter((node) => node.kind === 'reasoning')
        .map((node) => node.id),
    ),
  );
  for (const key of state.thinkTimingAnchors.keys()) {
    if (!presentReasoningIds.has(key)) state.thinkTimingAnchors.delete(key);
  }
  return { turns };
}

export function projectConversation(
  messageList: MessageInfo[] | undefined | null,
): ConversationPresentationV2 {
  return projectWithState(messageList, defaultProjectionState);
}

/** 实例持有状态，随会话渲染器释放；WeakMap 不延长历史消息的生命周期。 */
export function createConversationProjector(): typeof projectConversation {
  const state = createProjectionState();
  return (messageList) => projectWithState(messageList, state);
}
