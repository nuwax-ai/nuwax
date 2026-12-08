import { SUCCESS_CODE } from '@/constants/codes.constants';
import {
  apiAgentComponentList,
  apiAgentComponentModelUpdate,
} from '@/services/agentConfig';
import { AgentComponentTypeEnum } from '@/types/enums/agent';
import type {
  AgentComponentInfo,
  AgentConfigInfo,
  ComponentModelBindConfig,
} from '@/types/interfaces/agent';

export async function updateAgentModelSelection(
  agent: AgentConfigInfo,
  modelId: number,
  name: string,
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
  if (!component?.id) {
    // 让服务端处理缺失的组件；不能把 agentId 当作组件 ID 使用。
    const response = await apiAgentComponentModelUpdate({
      id: null,
      targetId: modelId,
      bindConfig: null,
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

  const response = await apiAgentComponentModelUpdate({
    id: component.id,
    targetId: modelId,
    bindConfig: component.bindConfig as ComponentModelBindConfig,
  });
  if (response.code !== SUCCESS_CODE) throw new Error('Failed to update model');
  return { ...component, targetId: modelId, name };
}
