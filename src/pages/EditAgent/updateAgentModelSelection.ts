import { apiAgentComponentModelUpdate } from '@/services/agentConfig';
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
  const component = agent.modelComponentConfig?.id
    ? agent.modelComponentConfig
    : agent.agentComponentConfigList?.find(
        (item) => item.type === AgentComponentTypeEnum.Model && !!item.id,
      );
  if (!component?.id) return null;

  await apiAgentComponentModelUpdate({
    id: component.id,
    targetId: modelId,
    bindConfig: component.bindConfig as ComponentModelBindConfig,
  });
  return { ...component, targetId: modelId, name };
}
