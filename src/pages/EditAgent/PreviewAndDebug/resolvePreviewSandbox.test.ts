import { describe, expect, it } from 'vitest';
import {
  isCloudNotConfiguredError,
  lastPreviewMessageHasCloudFailure,
  resolvePreviewCloudRecovery,
  resolvePreviewSandbox,
} from './resolvePreviewSandbox';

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

describe('云电脑未配置时的刷子恢复', () => {
  it('仅识别最后一条助手终态的明确云端未配置错误', () => {
    const failure = {
      role: 'ASSISTANT',
      finalResult: { success: false, error: 'Agent computer not configured' },
    };
    expect(lastPreviewMessageHasCloudFailure([failure] as any)).toBe(true);
    expect(
      lastPreviewMessageHasCloudFailure([
        failure,
        { role: 'ASSISTANT', finalResult: { success: true } },
      ] as any),
    ).toBe(false);
    expect(
      lastPreviewMessageHasCloudFailure([
        { role: 'ASSISTANT', text: 'Agent computer not configured' },
      ] as any),
    ).toBe(false);
    expect(
      isCloudNotConfiguredError({
        info: { message: 'Agent computer not configured' },
      }),
    ).toBe(true);
    expect(isCloudNotConfiguredError({ info: { message: '其他错误' } })).toBe(
      false,
    );
  });

  it('列表含云端哨兵时仍可按个人电脑记忆回退，且不覆盖显式绑定', () => {
    const params = {
      targetSandboxId: '-1',
      initialized: true,
      computers: [cloud, local, { id: '444', name: '另一台' }],
      agentId: 7,
      agentSelectedMap: { '7': '444' },
    };
    expect(resolvePreviewCloudRecovery(params)).toBe('444');
    expect(
      resolvePreviewCloudRecovery({
        ...params,
        agentSelectedMap: { '7': '-1' },
      }),
    ).toBe('435');
    expect(
      resolvePreviewCloudRecovery({ ...params, targetSandboxId: '435' }),
    ).toBeUndefined();
    expect(
      resolvePreviewCloudRecovery({ ...params, agentSandboxId: '377' }),
    ).toBeUndefined();
    expect(
      resolvePreviewCloudRecovery({ ...params, initialized: false }),
    ).toBeUndefined();
    expect(
      resolvePreviewCloudRecovery({ ...params, computers: [cloud] }),
    ).toBeUndefined();
  });
});
