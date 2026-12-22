import { describe, expect, it } from 'vitest';
import { resolvePreviewSandbox } from './resolvePreviewSandbox';

const local = { id: '435', name: '个人电脑' };
const cloud = { id: '-1', name: '云电脑' };
const base = {
  selectedComputerId: '',
  hasUserMessage: false,
  initialized: true,
  computers: [local],
  agentId: 7,
  agentSelectedMap: {},
};

describe('预览会话电脑与清空后的新会话', () => {
  it('无云电脑时，未绑定的空会话和刷子均使用可用个人电脑', () => {
    expect(resolvePreviewSandbox(base)).toEqual({ active: '435', next: '435' });
  });

  it('失败后有消息且原会话无个人绑定：保留旧会话，刷子使用个人电脑', () => {
    expect(
      resolvePreviewSandbox({
        ...base,
        sessionSandboxId: '-1',
        hasUserMessage: true,
      }),
    ).toEqual({ active: '-1', next: '435' });
  });

  it('真实历史绑定在当前会话和刷子中新会话中保留', () => {
    expect(
      resolvePreviewSandbox({
        ...base,
        sessionSandboxId: '377',
        hasUserMessage: true,
      }),
    ).toEqual({ active: '377', next: '377' });
  });

  it('智能体绑定和手动选择优先，不因列表暂缺而切走', () => {
    expect(resolvePreviewSandbox({ ...base, agentSandboxId: '377' })).toEqual({
      active: '377',
      next: '377',
    });
    expect(
      resolvePreviewSandbox({ ...base, selectedComputerId: '377' }),
    ).toEqual({ active: '377', next: '377' });
  });

  it('有云电脑、列表未就绪或没有可用电脑时保留原本兜底', () => {
    expect(
      resolvePreviewSandbox({ ...base, computers: [cloud, local] }),
    ).toEqual({ active: '-1', next: '-1' });
    expect(resolvePreviewSandbox({ ...base, initialized: false })).toEqual({
      active: '-1',
      next: '-1',
    });
    expect(resolvePreviewSandbox({ ...base, computers: [] })).toEqual({
      active: '-1',
      next: '-1',
    });
  });

  it('多台个人电脑时，优先使用仍在线的智能体记忆', () => {
    expect(
      resolvePreviewSandbox({
        ...base,
        computers: [local, { id: '444', name: '另一台' }],
        agentSelectedMap: { '7': '444' },
      }),
    ).toEqual({ active: '444', next: '444' });
  });
});
