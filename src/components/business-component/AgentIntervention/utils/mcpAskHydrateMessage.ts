import { hydrateHistoryFailureStatus } from '@/features/conversation/domain/historyFailureStatus';
import type { MessageInfo } from '@/types/interfaces/conversationInfo';
import { mcpAskResolutionKey } from '@/utils/mcpAskResolution';
import type { McpAskInteraction } from '../types/mcpAskIntervention';
import { createInterventionTriggeredAt } from './interventionTrigger';
import {
  getMcpAskComponentInput,
  getMcpAskComponentToolCallId,
  isMcpAskFailedComponent,
  resolveMcpAskHydratedResponseStatus,
  type McpAskExecutedComponent,
} from './mcpAskExecutedComponent';
import { parseMcpAskToolInput } from './parseMcpAskToolInput';
import { reconcileMcpAskHydratedMessageList } from './reconcileMcpAskHydratedStatus';

export function hydrateMcpAskInteractionsFromExecutedComponents(
  message: MessageInfo,
): MessageInfo {
  const componentExecutedList = (message.componentExecutedList ||
    []) as McpAskExecutedComponent[];
  if (!componentExecutedList.length) {
    return message;
  }

  const existing = message.mcpAskInteractions || [];
  const existingKeys = new Set(existing.map(mcpAskResolutionKey));
  const hydrated: McpAskInteraction[] = [];

  componentExecutedList.forEach((component) => {
    if (isMcpAskFailedComponent(component)) {
      return;
    }

    const input = parseMcpAskToolInput(getMcpAskComponentInput(component));
    const toolCallId = getMcpAskComponentToolCallId(component, input);
    if (!input || !toolCallId) {
      return;
    }

    const interaction = {
      input,
      toolCallId,
      responseStatus: resolveMcpAskHydratedResponseStatus(component),
      triggeredAt: createInterventionTriggeredAt(),
    };
    const key = mcpAskResolutionKey(interaction);
    if (existingKeys.has(key)) return;
    existingKeys.add(key);
    hydrated.push(interaction);
  });

  if (!hydrated.length) {
    return message;
  }

  return {
    ...message,
    mcpAskInteractions: [...existing, ...hydrated],
  };
}

/**
 * 从历史 componentExecutedList 重建 MCP Ask 交互，并结合完整会话上下文推断是否已回复。
 */
export function hydrateMcpAskInteractionsInMessageList(
  messageList: MessageInfo[] = [],
  contextMessageList: MessageInfo[] = messageList,
): MessageInfo[] {
  // 历史接口只带落库字段（finished/finishReason），先按平台失败标记恢复失败轮状态，
  // 再做 MCP Ask 水合，避免重开历史会话把失败轮显示成“运行完毕”。
  const statusHydratedList = hydrateHistoryFailureStatus(messageList);
  const statusHydratedContext = hydrateHistoryFailureStatus(contextMessageList);
  const hydratedList = statusHydratedList.map((message) =>
    hydrateMcpAskInteractionsFromExecutedComponents(message),
  );

  // 回执匹配依赖完整上下文中同标题 Ask 的数量与顺序。不能把未 hydrate 的
  // 原始历史传入，否则旧表单的「我已填写…」会误匹配到最新的同标题 Ask。
  const hydratedContext = statusHydratedContext.map((message) =>
    hydrateMcpAskInteractionsFromExecutedComponents(message),
  );

  return reconcileMcpAskHydratedMessageList(hydratedList, hydratedContext);
}

/**
 * 加载更多历史消息：前置合并后在完整上下文中 hydrate。
 */
export function prependAndHydrateMcpAskMessageList(
  olderMessages: MessageInfo[],
  currentMessageList: MessageInfo[],
): MessageInfo[] {
  const merged = [...olderMessages, ...currentMessageList];
  return hydrateMcpAskInteractionsInMessageList(merged, merged);
}
