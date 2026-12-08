import {
  apiAgentComponentList,
  apiAgentComponentModelUpdate,
} from '@/services/agentConfig';
import { AgentComponentTypeEnum } from '@/types/enums/agent';
import type {
  AgentComponentInfo,
  AgentConfigInfo,
} from '@/types/interfaces/agent';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateAgentModelSelection } from './updateAgentModelSelection';

vi.mock('@/services/agentConfig', () => ({
  apiAgentComponentList: vi.fn(),
  apiAgentComponentModelUpdate: vi.fn(),
}));

const listComponents = vi.mocked(apiAgentComponentList);
const update = vi.mocked(apiAgentComponentModelUpdate);
const component = {
  id: 432601,
  type: AgentComponentTypeEnum.Model,
  targetId: 111,
  name: 'deleted model',
  bindConfig: { temperature: 0.5 },
} as AgentComponentInfo;
const agent = (
  modelComponentConfig: AgentComponentInfo | null,
  list: AgentComponentInfo[] = [],
) =>
  ({
    id: 33305868,
    modelComponentConfig,
    agentComponentConfigList: list,
  } as unknown as AgentConfigInfo);

describe('updateAgentModelSelection', () => {
  beforeEach(() => {
    update.mockReset();
    listComponents.mockReset();
    listComponents.mockResolvedValue({ code: '0000', data: [] } as any);
    update.mockResolvedValue({
      code: '0000',
      success: true,
      data: null,
    } as any);
  });

  it('switches an agent whose former model is no longer available', async () => {
    const result = await updateAgentModelSelection(
      agent(component),
      300698,
      'new model',
    );
    expect(update).toHaveBeenCalledWith({
      id: 432601,
      targetId: 300698,
      bindConfig: component.bindConfig,
    });
    expect(result).toMatchObject({
      id: 432601,
      targetId: 300698,
      name: 'new model',
    });
  });

  it('uses the model component in the list when the shortcut field is missing', async () => {
    const result = await updateAgentModelSelection(
      agent(null, [component]),
      300698,
      'new model',
    );
    expect(update).toHaveBeenCalledWith({
      id: 432601,
      targetId: 300698,
      bindConfig: component.bindConfig,
    });
    expect(result?.targetId).toBe(300698);
  });

  it('does not claim success or send an update without a model component', async () => {
    await expect(
      updateAgentModelSelection(agent(null), 300698, 'new model'),
    ).resolves.toBeNull();
    expect(update).not.toHaveBeenCalled();
    expect(listComponents).toHaveBeenCalledWith(33305868);
  });

  it('queries the independent component list when both detail fields omit the model', async () => {
    listComponents.mockResolvedValueOnce({
      code: '0000',
      data: [component],
    } as any);
    const result = await updateAgentModelSelection(
      agent(null),
      300698,
      'new model',
    );
    expect(listComponents).toHaveBeenCalledWith(33305868);
    expect(update).toHaveBeenCalledWith({
      id: component.id,
      targetId: 300698,
      bindConfig: component.bindConfig,
    });
    expect(result?.targetId).toBe(300698);
  });

  it('does not update if the independent component lookup fails', async () => {
    listComponents.mockRejectedValueOnce(new Error('lookup failed'));
    await expect(
      updateAgentModelSelection(agent(null), 300698, 'new model'),
    ).rejects.toThrow('lookup failed');
    expect(update).not.toHaveBeenCalled();
  });

  it('does not return an updated model when the request fails', async () => {
    update.mockRejectedValueOnce(new Error('update failed'));
    await expect(
      updateAgentModelSelection(agent(component), 300698, 'new model'),
    ).rejects.toThrow('update failed');
  });

  it('treats an update business error response as failure', async () => {
    update.mockResolvedValueOnce({ code: '4000', data: null } as any);
    await expect(
      updateAgentModelSelection(agent(component), 300698, 'new model'),
    ).rejects.toThrow();
  });

  it('does not update when the component lookup returns a business error', async () => {
    listComponents.mockResolvedValueOnce({ code: '4000', data: [] } as any);
    await expect(
      updateAgentModelSelection(agent(null), 300698, 'new model'),
    ).rejects.toThrow();
    expect(update).not.toHaveBeenCalled();
  });
});
