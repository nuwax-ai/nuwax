import { projectConversation } from '@/features/conversation/presentation-v2/projectConversation';
import { apiAgentConversation } from '@/services/agentConfig';
import { AssistantRoleEnum, TaskStatus } from '@/types/enums/agent';
import { MessageStatusEnum } from '@/types/enums/common';
import type { MessageInfo } from '@/types/interfaces/conversationInfo';
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import useConversationAgent from './conversationAgent';

vi.mock('umi', () => ({
  useModel: () => ({ handleChatProcessingList: vi.fn() }),
}));
vi.mock('@/services/agentConfig', () => ({
  apiAgentConversation: vi.fn(),
  apiAgentConversationChatStop: vi.fn(),
  apiAgentConversationChatSuggest: vi.fn(),
  apiAgentConversationMessageList: vi.fn(),
}));
vi.mock('@/services/i18nRuntime', () => ({ dict: (key: string) => key }));

it('NW-081 调试会话重新加载时，空快照不能抹去本轮终稿，切换会话不继承回答', async () => {
  const user = { id: 1, role: AssistantRoleEnum.USER, text: '调试插件' };
  const blank = {
    id: 2,
    role: AssistantRoleEnum.ASSISTANT,
    text: '',
    status: MessageStatusEnum.Complete,
  };
  const { result } = renderHook(() => useConversationAgent());
  const reload = async (id: number) => {
    vi.mocked(apiAgentConversation).mockResolvedValueOnce({
      data: { id, taskStatus: TaskStatus.COMPLETE, messageList: [user, blank] },
    } as Awaited<ReturnType<typeof apiAgentConversation>>);
    await act(async () => {
      await result.current.runAsync(id);
    });
  };
  await reload(901);
  act(() =>
    result.current.setMessageList([
      user,
      {
        ...blank,
        clientRenderKey: 'local-answer',
        finalResult: { success: true, outputText: '调试终稿' },
      },
    ] as MessageInfo[]),
  );
  const answer = () =>
    projectConversation(result.current.messageList).turns[0].finalAnswer.text;
  expect(answer()).toBe('调试终稿');
  await reload(901);
  expect(answer()).toBe('调试终稿');
  // 清空后同一会话的空快照不能从先前的本地终稿重新填充内容。
  act(() => result.current.setMessageList([]));
  await reload(901);
  expect(answer()).toBe('');
  act(() =>
    result.current.setMessageList([
      user,
      {
        ...blank,
        clientRenderKey: 'local-answer',
        finalResult: { success: true, outputText: '调试终稿' },
      },
    ] as MessageInfo[]),
  );
  await reload(902);
  expect(answer()).toBe('');
});
