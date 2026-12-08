import { SUCCESS_CODE } from '@/constants/codes.constants';
import {
  apiAgentComponentList,
  apiAgentComponentModelUpdate,
} from '@/services/agentConfig';
import { AgentComponentTypeEnum } from '@/types/enums/agent';
import { UpdateModeComponentEnum } from '@/types/enums/library';
import type {
  AgentComponentInfo,
  AgentConfigInfo,
  ComponentModelBindConfig,
} from '@/types/interfaces/agent';
import type { ModelConfigInfo } from '@/types/interfaces/model';

function getModelBindConfig(
  original: AgentComponentInfo | null | undefined,
  component: AgentComponentInfo | null | undefined,
  model: Pick<ModelConfigInfo, 'maxTokens'> | undefined,
): ComponentModelBindConfig | null {
  if (!model) return component?.bindConfig ?? original?.bindConfig ?? null;
  const config = {
    ...(original?.bindConfig || {}),
    ...(component?.bindConfig || {}),
  } as Partial<ComponentModelBindConfig>;
  const maxTokens = config.maxTokens ?? model?.maxTokens;
  if (typeof maxTokens !== 'number' || !Number.isFinite(maxTokens)) return null;
  return {
    ...config,
    mode: config.mode ?? UpdateModeComponentEnum.Balanced,
    temperature: config.temperature ?? 1,
    topP: config.topP ?? 0.7,
    maxTokens:
      typeof model?.maxTokens === 'number' && model.maxTokens > 0
        ? Math.min(maxTokens, model.maxTokens)
        : maxTokens,
    contextRounds: config.contextRounds ?? 3,
    reasoningModelId: config.reasoningModelId ?? null,
  };
}

export async function updateAgentModelSelection(
  agent: AgentConfigInfo,
  modelId: number,
  name: string,
  model?: Pick<ModelConfigInfo, 'maxTokens'>,
): Promise<AgentComponentInfo | null> {
  let component = agent.modelComponentConfig?.id
    ? agent.modelComponentConfig
    : agent.agentComponentConfigList?.find(
        (item) => item.type === AgentComponentTypeEnum.Model && !!item.id,
      );
  if (!component?.id) {
    const { code, data } = await apiAgentComponentList(agent.id);
    if (code !== SUCCESS_CODE)
      throw new Error('Failed to query model component');
    component = data?.find(
      (item) => item.type === AgentComponentTypeEnum.Model && !!item.id,
    );
  }
  const bindConfig = getModelBindConfig(
    agent.modelComponentConfig,
    component,
    model,
  );
  if (!component?.id) {
    // 让服务端处理缺失的组件；不能把 agentId 当作组件 ID 使用。
    const response = await apiAgentComponentModelUpdate({
      id: null,
      targetId: modelId,
      bindConfig,
    });
    if (response.code !== SUCCESS_CODE)
      throw new Error('Failed to update model');
    const refreshed = await apiAgentComponentList(agent.id);
    if (refreshed.code !== SUCCESS_CODE)
      throw new Error('Failed to query model component');
    component = refreshed.data?.find(
      (item) => item.type === AgentComponentTypeEnum.Model && !!item.id,
    );
    if (!component?.id || component.targetId !== modelId) return null;
    return component;
  }

  if (!bindConfig) throw new Error('Missing model configuration');
  const response = await apiAgentComponentModelUpdate({
    id: component.id,
    targetId: modelId,
    bindConfig,
  });
  if (response.code !== SUCCESS_CODE) throw new Error('Failed to update model');
  return { ...component, targetId: modelId, name };
}
