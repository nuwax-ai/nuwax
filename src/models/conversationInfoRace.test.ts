import { apiAgentConversation } from '@/services/agentConfig';
import { AssistantRoleEnum, TaskStatus } from '@/types/enums/agent';
import type { MessageInfo } from '@/types/interfaces/conversationInfo';
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import useConversationAgent from './conversationInfo';

vi.mock('umi', () => ({
  useModel: () => ({
    handleChatProcessingList: vi.fn(),
    runHistory: vi.fn(),
    runHistoryItem: vi.fn(),
  }),
}));
vi.mock('@/services/agentConfig', () => ({
  apiAgentConversation: vi.fn(),
  apiAgentConversationUpdate: vi.fn(),
  apiAgentConversationChatStop: vi.fn(),
  apiAgentConversationChatSuggest: vi.fn(),
  apiAgentConversationMessageList: vi.fn(),
}));
vi.mock('@/services/i18nRuntime', () => ({ dict: (key: string) => key }));

it('NW-081 清空后旧详情迟到不能复活旧消息或覆盖新消息', async () => {
  let resolveOld!: (
    value: Awaited<ReturnType<typeof apiAgentConversation>>,
  ) => void;
  const pending = new Promise<Awaited<ReturnType<typeof apiAgentConversation>>>(
    (resolve) => {
      resolveOld = resolve;
    },
  );
  vi.mocked(apiAgentConversation).mockReset().mockReturnValueOnce(pending);
  const { result } = renderHook(() => useConversationAgent());
  let request!: Promise<unknown>;
  act(() => {
    request = result.current.runAsync(901);
  });
  await vi.waitFor(
    () => expect(apiAgentConversation).toHaveBeenCalledWith(901),
    { timeout: 2000 },
  );
  act(() => {
    result.current.resetInit();
    result.current.setMessageList([
      { id: 8, role: AssistantRoleEnum.USER, text: '新会话消息' },
    ] as MessageInfo[]);
  });
  await act(async () => {
    resolveOld({
      data: {
        id: 901,
        taskStatus: TaskStatus.COMPLETE,
        messageList: [
          { id: 2, role: AssistantRoleEnum.ASSISTANT, text: '旧终稿' },
        ],
      },
    } as Awaited<ReturnType<typeof apiAgentConversation>>);
    await request;
  });
  expect(result.current.messageList.map((m) => m.text)).toEqual(['新会话消息']);
});

it('NW-081 清空切换后旧响应迟到，新会话及其消息保持不变', async () => {
  let finishOld!: (
    value: Awaited<ReturnType<typeof apiAgentConversation>>,
  ) => void;
  const pending = new Promise<Awaited<ReturnType<typeof apiAgentConversation>>>(
    (resolve) => {
      finishOld = resolve;
    },
  );
  vi.mocked(apiAgentConversation)
    .mockReset()
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce({
      data: {
        id: 902,
        taskStatus: TaskStatus.COMPLETE,
        messageList: [
          { id: 9, role: AssistantRoleEnum.USER, text: '新会话消息' },
        ],
      },
    } as Awaited<ReturnType<typeof apiAgentConversation>>);
  const { result } = renderHook(() => useConversationAgent());
  act(() => {
    void result.current.runAsync(901);
  });
  await vi.waitFor(() =>
    expect(apiAgentConversation).toHaveBeenCalledWith(901),
  );
  act(() => {
    result.current.invalidateConversationQuery();
    result.current.setMessageList([]);
  });
  await act(async () => {
    await result.current.runAsync(902);
  });
  await act(async () => {
    finishOld({
      data: {
        id: 901,
        messageList: [
          { id: 2, role: AssistantRoleEnum.ASSISTANT, text: '旧终稿' },
        ],
      },
    } as Awaited<ReturnType<typeof apiAgentConversation>>);
    await Promise.resolve();
  });
  expect(result.current.messageList.map((m) => m.text)).toEqual(['新会话消息']);
  expect(result.current.conversationInfo?.id).toBe(902);
});
