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

it('NW-081 恢复流终稿在同轮空占位重载后保留，冲突请求不继承', async () => {
  const user = { id: 1, role: AssistantRoleEnum.USER, text: '调试问题' };
  const blank = {
    id: 2,
    role: AssistantRoleEnum.ASSISTANT,
    text: '',
    status: MessageStatusEnum.Complete,
  };
  const resumed = {
    id: '12345678-1234-4123-8123-123456789abc',
    role: AssistantRoleEnum.ASSISTANT,
    text: '恢复流新终稿',
    status: MessageStatusEnum.Complete,
    requestId: 'r1',
    finalResult: { success: true, outputText: '恢复流新终稿' },
  };
  const { result } = renderHook(() => useConversationAgent());
  const reload = async (messages: any[]) => {
    vi.mocked(apiAgentConversation).mockResolvedValueOnce({
      data: { id: 901, taskStatus: TaskStatus.COMPLETE, messageList: messages },
    } as any);
    await act(async () => {
      await result.current.runAsync(901);
    });
  };
  await reload([user, blank]);
  act(() =>
    result.current.setMessageList([user, blank, resumed] as MessageInfo[]),
  );
  await reload([user, blank]);
  expect(
    projectConversation(result.current.messageList).turns[0].finalAnswer.text,
  ).toBe('恢复流新终稿');
  act(() =>
    result.current.setMessageList([user, blank, resumed] as MessageInfo[]),
  );
  await reload([user, { ...blank, requestId: 'other' }]);
  expect(
    projectConversation(result.current.messageList).turns[0].finalAnswer.text,
  ).not.toBe('恢复流新终稿');
  act(() =>
    result.current.setMessageList([user, blank, resumed] as MessageInfo[]),
  );
  await reload([
    { ...user, id: 3 },
    { ...blank, id: 4 },
  ]);
  expect(
    result.current.messageList.some(
      (message) => message.text === '恢复流新终稿',
    ),
  ).toBe(false);
  act(() =>
    result.current.setMessageList([user, blank, resumed] as MessageInfo[]),
  );
  await reload([user, blank, { ...blank, id: 5 }]);
  expect(
    result.current.messageList.some(
      (message) => message.text === '恢复流新终稿',
    ),
  ).toBe(false);
});

it('NW-081 恢复流空占位被正式终稿替代且不串新轮', async () => {
  const user = { id: 1, role: AssistantRoleEnum.USER, text: '调试问题' };
  const blank = {
    id: 2,
    role: AssistantRoleEnum.ASSISTANT,
    text: '',
    status: MessageStatusEnum.Complete,
  };
  const resumed = {
    id: '12345678-1234-4123-8123-123456789abc',
    role: AssistantRoleEnum.ASSISTANT,
    text: '恢复流新终稿',
    status: MessageStatusEnum.Complete,
    requestId: 'r1',
    finalResult: { success: true, outputText: '恢复流新终稿' },
  };
  const { result } = renderHook(() => useConversationAgent());
  const reload = async (messageList: any[]) => {
    vi.mocked(apiAgentConversation).mockResolvedValueOnce({
      data: { id: 901, taskStatus: TaskStatus.COMPLETE, messageList },
    } as any);
    await act(async () => {
      await result.current.runAsync(901);
    });
  };
  await reload([user, blank]);
  act(() =>
    result.current.setMessageList([user, blank, resumed] as MessageInfo[]),
  );
  await reload([user, blank]);
  expect(
    projectConversation(result.current.messageList).turns[0].finalAnswer.text,
  ).toBe('恢复流新终稿');
  const formal = {
    ...blank,
    requestId: 'r1',
    text: '修正后的正式答案',
    finalResult: { success: true, outputText: '修正后的正式答案' },
  };
  await reload([user, { ...formal, requestId: 'other' }]);
  expect(
    projectConversation(result.current.messageList).turns[0].finalAnswer.text,
  ).toBe('恢复流新终稿');
  await reload([user, formal]);
  expect(
    projectConversation(result.current.messageList).turns[0].finalAnswer.text,
  ).toBe('修正后的正式答案');
  await reload([user, blank]);
  expect(
    projectConversation(result.current.messageList).turns[0].finalAnswer.text,
  ).toBe('修正后的正式答案');
  const nextUser = { ...user, id: 3, text: '新问题' };
  const nextAnswer = {
    ...formal,
    id: 4,
    requestId: 'r2',
    text: '新回答',
    finalResult: { success: true, outputText: '新回答' },
  };
  await reload([user, formal, nextUser, nextAnswer]);
  const turns = projectConversation(result.current.messageList).turns;
  expect(turns.map((turn) => turn.finalAnswer.text)).toEqual([
    '修正后的正式答案',
    '新回答',
  ]);
});

it('NW-081 正式终稿仅回退缺省的恢复流字段，显式空值和冲突保持边界', async () => {
  const user = { id: 1, role: AssistantRoleEnum.USER, text: '问题' };
  const blank = {
    id: 2,
    role: AssistantRoleEnum.ASSISTANT,
    text: '',
    status: MessageStatusEnum.Complete,
  };
  const resumed = {
    id: '12345678-1234-4123-8123-123456789abc',
    role: AssistantRoleEnum.ASSISTANT,
    text: '临时终稿',
    status: MessageStatusEnum.Complete,
    requestId: 'r1',
    finalResult: { success: true, outputText: '临时终稿' },
    think: '本地思考',
    thinkBlocks: ['本地思考'],
    attachments: [{ fileName: '本地附件' }],
    processingList: [{ executeId: 'local-tool' }],
  };
  const { result } = renderHook(() => useConversationAgent());
  const reload = async (messages: any[]) => {
    vi.mocked(apiAgentConversation).mockResolvedValueOnce({
      data: { id: 901, taskStatus: TaskStatus.COMPLETE, messageList: messages },
    } as any);
    await act(async () => {
      await result.current.runAsync(901);
    });
  };
  const prepare = async () => {
    act(() =>
      result.current.setMessageList([user, blank, resumed] as MessageInfo[]),
    );
    await reload([user, blank]);
  };
  await reload([user, blank]);
  await prepare();
  const formal = {
    ...blank,
    requestId: 'r1',
    text: '正式答案',
    finalResult: { success: true, outputText: '正式答案' },
  };
  await reload([user, formal]);
  expect(result.current.messageList[1]).toMatchObject({
    text: '正式答案',
    think: '本地思考',
    thinkBlocks: ['本地思考'],
    attachments: [{ fileName: '本地附件' }],
    processingList: [{ executeId: 'local-tool' }],
  });
  await reload([user, blank]);
  expect(result.current.messageList[1]).toMatchObject({
    text: '正式答案',
    think: '本地思考',
  });
  await prepare();
  await reload([user, { ...formal, requestId: 'other', think: '冲突思考' }]);
  expect(result.current.messageList[1]).toMatchObject({
    think: '本地思考',
    resumeFinalPendingPersistence: true,
  });
  await reload([
    user,
    {
      ...formal,
      think: '服务端思考',
      attachments: [{ fileName: '服务端附件' }],
    },
  ]);
  expect(result.current.messageList[1]).toMatchObject({
    think: '服务端思考',
    thinkBlocks: ['本地思考'],
    attachments: [{ fileName: '服务端附件' }],
    processingList: [{ executeId: 'local-tool' }],
  });
  await prepare();
  await reload([
    user,
    {
      ...formal,
      think: '',
      thinkBlocks: [],
      attachments: [],
      processingList: [],
    },
  ]);
  expect(result.current.messageList[1]).toMatchObject({
    think: '',
    thinkBlocks: [],
    attachments: [],
    processingList: [],
  });
  await prepare();
  await reload([
    user,
    {
      ...formal,
      think: null,
      thinkBlocks: null,
      attachments: null,
      processingList: null,
    },
  ]);
  expect(result.current.messageList[1]).toMatchObject({
    think: null,
    thinkBlocks: null,
    attachments: null,
    processingList: null,
  });
  const newUser = { ...user, id: 3, text: '第二轮' };
  const newAnswer = {
    ...formal,
    id: 4,
    requestId: 'r2',
    text: '新回答',
    finalResult: { success: true, outputText: '新回答' },
  };
  await reload([
    user,
    {
      ...formal,
      think: '',
      thinkBlocks: [],
      attachments: [],
      processingList: [],
    },
    newUser,
    newAnswer,
  ]);
  expect(
    projectConversation(result.current.messageList).turns.map(
      (turn) => turn.finalAnswer.text,
    ),
  ).toEqual(['正式答案', '新回答']);
  act(() => result.current.resetInit());
  await reload([]);
  expect(result.current.messageList).toEqual([]);
});
