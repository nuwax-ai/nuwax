import { hydrateHistoryFailureStatus } from '@/features/conversation/domain/historyFailureStatus';
import { AssistantRoleEnum, MessageTypeEnum } from '@/types/enums/agent';
import { MessageStatusEnum } from '@/types/enums/common';
import type { MessageInfo } from '@/types/interfaces/conversationInfo';
import { describe, expect, it } from 'vitest';
import {
  appendOutgoingConversationMessages,
  areMessageListsEquivalent,
  findCurrentRoundStart,
  isOptimisticMessageId,
  needsTerminalHistoryReload,
  preserveOptimisticMessageTail,
  reconcileConversationSnapshotMessages,
  shouldDropLateMessageChunk,
} from './conversationInfoMessageList';

describe('appendOutgoingConversationMessages', () => {
  it('preserves submitted ask/question state when appending resume messages', () => {
    const existing = {
      id: 'agent-message',
      status: MessageStatusEnum.Complete,
      mcpAskInteractions: [
        {
          input: {
            toolName: 'nuwax_ask_question',
            requestId: 'ask-1',
            prompt: 'fill form',
            schema: {},
            ui: {},
          },
          responseStatus: 'submitted',
          formData: { thesisTitle: 'AI Based Thesis Defense PPT Generator' },
        },
      ],
    } as unknown as MessageInfo;

    const appended = appendOutgoingConversationMessages(
      [existing],
      { id: 'user-message', text: 'resume' } as MessageInfo,
      {
        id: 'assistant-message',
        status: MessageStatusEnum.Loading,
      } as MessageInfo,
    );

    expect(appended).toHaveLength(3);
    expect(appended[0].mcpAskInteractions?.[0].responseStatus).toBe(
      'submitted',
    );
  });

  it('completes incomplete messages without mutating the original item', () => {
    const existing = {
      id: 'agent-message',
      status: MessageStatusEnum.Incomplete,
    } as MessageInfo;

    const appended = appendOutgoingConversationMessages(
      [existing],
      { id: 'user-message' } as MessageInfo,
      { id: 'assistant-message' } as MessageInfo,
    );

    expect(appended[0].status).toBe(MessageStatusEnum.Complete);
    expect(existing.status).toBe(MessageStatusEnum.Incomplete);
  });

  it('assigns stable client render keys when creating an optimistic round', () => {
    const user = { id: 'user-id' } as MessageInfo;
    const assistant = { id: 'assistant-id' } as MessageInfo;

    const appended = appendOutgoingConversationMessages([], user, assistant);

    expect(appended[0].clientRenderKey).toBe('user-id');
    expect(appended[1].clientRenderKey).toBe('assistant-id');
  });
});

describe('isOptimisticMessageId', () => {
  it('treats frontend uuidv4 id as optimistic', () => {
    expect(isOptimisticMessageId('11111111-1111-4111-8111-111111111111')).toBe(
      true,
    );
  });

  it('treats number id as persisted (backend)', () => {
    expect(isOptimisticMessageId(42)).toBe(false);
  });

  it('does not treat empty string id (opening placeholder) as optimistic', () => {
    expect(isOptimisticMessageId('')).toBe(false);
    expect(isOptimisticMessageId('  ')).toBe(false);
  });

  it('does not classify stringified-number id as optimistic (backend id as string)', () => {
    expect(isOptimisticMessageId('123')).toBe(false);
    expect(isOptimisticMessageId('100')).toBe(false);
  });

  it('does not classify backend 32-char hex id as optimistic', () => {
    expect(isOptimisticMessageId('056c255fee9e4a1f8347e022a6c80e1d')).toBe(
      false,
    );
  });
});

describe('terminal history reload helpers', () => {
  it('treats equal message snapshots as equivalent', () => {
    const list = [
      {
        id: '056c255fee9e4a1f8347e022a6c80e1d',
        role: AssistantRoleEnum.ASSISTANT,
        text: 'done',
        status: MessageStatusEnum.Complete,
      },
    ] as MessageInfo[];

    expect(areMessageListsEquivalent(list, [...list])).toBe(true);
    expect(needsTerminalHistoryReload(list, [...list])).toBe(false);
  });

  it('immediately appends persisted messages returned by polling', () => {
    const current = [{ id: 1, role: AssistantRoleEnum.USER, text: 'u1' }];
    const incoming = [
      ...current,
      {
        id: 2,
        role: AssistantRoleEnum.ASSISTANT,
        text: 'a1',
        status: MessageStatusEnum.Complete,
      },
    ];

    expect(
      reconcileConversationSnapshotMessages(
        current as MessageInfo[],
        incoming as MessageInfo[],
      ),
    ).toEqual(incoming);
  });

  it('keeps the same list reference when a polling snapshot is unchanged', () => {
    const current = [
      {
        id: 1,
        role: AssistantRoleEnum.ASSISTANT,
        text: 'done',
        status: MessageStatusEnum.Complete,
      },
    ] as MessageInfo[];

    expect(reconcileConversationSnapshotMessages(current, [...current])).toBe(
      current,
    );
  });

  it('尾部消息变化时未变化消息保留原对象引用（bug 2486 执行期整树重渲染）', () => {
    // 执行中快照轮询：只有末条 in-progress 消息在增长，历史消息内容不变
    const current = [
      { id: 1, role: AssistantRoleEnum.USER, text: 'u1' },
      {
        id: 2,
        role: AssistantRoleEnum.ASSISTANT,
        text: 'done',
        status: MessageStatusEnum.Complete,
      },
      {
        id: 3,
        role: AssistantRoleEnum.ASSISTANT,
        text: '流式输出前半段',
        status: MessageStatusEnum.Incomplete,
      },
    ] as MessageInfo[];
    const incoming = current.map((message, index) =>
      index === current.length - 1
        ? { ...message, text: '流式输出前半段+新增' }
        : { ...message },
    ) as MessageInfo[];

    const merged = reconcileConversationSnapshotMessages(current, incoming);

    // 未变化的消息沿用旧引用 → React 只重渲染真正变化的末条消息
    expect(merged[0]).toBe(current[0]);
    expect(merged[1]).toBe(current[1]);
    expect(merged[2]).not.toBe(current[2]);
    expect(merged[2].text).toBe('流式输出前半段+新增');
  });

  it('preserves older pages that are absent from the latest polling window', () => {
    const current = [
      { id: 1, role: AssistantRoleEnum.USER, text: 'older page' },
      { id: 2, role: AssistantRoleEnum.ASSISTANT, text: 'current answer' },
    ] as MessageInfo[];
    const incoming = [
      { id: 2, role: AssistantRoleEnum.ASSISTANT, text: 'current answer' },
      { id: 3, role: AssistantRoleEnum.USER, text: 'new question' },
    ] as MessageInfo[];

    expect(reconcileConversationSnapshotMessages(current, incoming)).toEqual([
      current[0],
      incoming[0],
      incoming[1],
    ]);
  });

  it('deduplicates the id-less synthetic opening message across polls', () => {
    const opening = (time: string) =>
      ({
        id: null,
        index: null,
        role: AssistantRoleEnum.ASSISTANT,
        type: 'CHAT',
        messageType: MessageTypeEnum.ASSISTANT,
        text: '这里是通用智能体~~~',
        time,
      } as MessageInfo);
    const current = [
      opening('2026-08-07T13:51:17.000+00:00'),
      opening('2026-08-07T13:51:22.000+00:00'),
    ];
    const incoming = [opening('2026-08-07T13:51:27.000+00:00')];

    const merged = reconcileConversationSnapshotMessages(current, incoming);

    expect(merged).toHaveLength(1);
    expect(merged[0]).toBe(current[0]);
  });

  it('流式中的快照无思考时保留本地已渲染思考（正文仍以快照为准）', () => {
    const current = [
      {
        id: '056c255fee9e4a1f8347e022a6c80e1d',
        role: AssistantRoleEnum.ASSISTANT,
        text: '流式正文',
        think: '本地流式渲染的第一轮思考',
        thinkingFinished: false,
        status: MessageStatusEnum.Incomplete,
        clientRenderKey: 'round-1',
      },
    ] as MessageInfo[];
    // 轮询/resume 快照：正文已更新，但不带 think（思考只存在于流式管道）
    const incoming = [
      {
        ...current[0],
        text: '流式正文（快照版）',
        think: '',
      },
    ] as MessageInfo[];

    const merged = reconcileConversationSnapshotMessages(current, incoming);

    expect(merged[0].text).toBe('流式正文（快照版）');
    expect(merged[0].think).toBe('本地流式渲染的第一轮思考');
    expect(merged[0].thinkingFinished).toBe(false);
  });

  it('流式中的快照携带思考时仍以快照为准', () => {
    const current = [
      {
        id: '056c255fee9e4a1f8347e022a6c80e1d',
        role: AssistantRoleEnum.ASSISTANT,
        text: '流式正文',
        think: '本地思考',
        status: MessageStatusEnum.Incomplete,
        clientRenderKey: 'round-1',
      },
    ] as MessageInfo[];
    const incoming = [
      {
        ...current[0],
        think: '快照思考',
      },
    ] as MessageInfo[];

    const merged = reconcileConversationSnapshotMessages(current, incoming);

    expect(merged[0].think).toBe('快照思考');
  });

  it('requires terminal reload when incoming contains a missing persisted message', () => {
    const current = [{ id: 1, role: AssistantRoleEnum.USER, text: 'u1' }];
    const incoming = [
      { id: 1, role: AssistantRoleEnum.USER, text: 'u1' },
      {
        id: '056c255fee9e4a1f8347e022a6c80e1d',
        role: AssistantRoleEnum.ASSISTANT,
        text: 'a1',
        status: MessageStatusEnum.Complete,
      },
    ];

    expect(
      needsTerminalHistoryReload(
        current as MessageInfo[],
        incoming as MessageInfo[],
      ),
    ).toBe(true);
  });
});

describe('preserveOptimisticMessageTail', () => {
  // 乐观消息 id 用前端 uuidv4；落库消息 id 可能是 number、数字串或后端 hex 字符串。
  const optimisticUserId = '11111111-1111-4111-8111-111111111111';
  const optimisticAsstId = '22222222-2222-4222-8222-222222222222';
  const persistedUser = (text: string, id = 1) =>
    ({ id, role: AssistantRoleEnum.USER, text } as MessageInfo);
  const persistedAsst = (id = 2) =>
    ({
      id,
      role: AssistantRoleEnum.ASSISTANT,
      status: MessageStatusEnum.Complete,
    } as MessageInfo);
  const optimisticUser = (text: string) =>
    ({
      id: optimisticUserId,
      role: AssistantRoleEnum.USER,
      text,
    } as MessageInfo);
  const optimisticAsst = (overrides: Partial<MessageInfo> = {}) =>
    ({
      id: optimisticAsstId,
      role: AssistantRoleEnum.ASSISTANT,
      status: MessageStatusEnum.Loading,
      ...overrides,
    } as MessageInfo);

  it('returns incoming as-is when prev is empty', () => {
    const incoming = [persistedUser('hi'), persistedAsst()];
    expect(preserveOptimisticMessageTail(undefined, incoming)).toBe(incoming);
    expect(preserveOptimisticMessageTail([], incoming)).toBe(incoming);
  });

  it('appends optimistic tail when incoming lacks that user message', () => {
    const prev = [
      persistedUser('old', 1),
      optimisticUser('hello'),
      optimisticAsst(),
    ];
    const incoming = [persistedUser('old', 1)]; // 后端还没落库这一轮 hello
    const merged = preserveOptimisticMessageTail(prev, incoming);
    expect(merged).toEqual([
      persistedUser('old', 1),
      optimisticUser('hello'),
      optimisticAsst(),
    ]);
  });

  it('drops the whole tail when incoming already persisted that user round (no dup/reorder)', () => {
    const prev = [
      persistedUser('old', 1),
      optimisticUser('hello'),
      optimisticAsst(),
    ];
    // 后端已落库 user+asst（数字 id）→ 必须丢弃乐观尾巴，避免 [user, asst, userOpt, asstOpt] 重复错序
    const incoming = [
      persistedUser('old', 1),
      persistedUser('hello', 2),
      persistedAsst(3),
    ];
    const merged = preserveOptimisticMessageTail(prev, incoming);
    expect(merged).toBe(incoming);
    expect(merged.some((m) => m.id === optimisticUserId)).toBe(false);
    expect(merged.some((m) => m.id === optimisticAsstId)).toBe(false);
  });

  it('keeps assistant placeholder (drops userOpt) when user persisted but assistant still in-flight', () => {
    // sub 场景：后端建新会话先落库 user，assistant 仍在流式（未落库）
    const prev = [
      persistedUser('old', 1),
      optimisticUser('hello'),
      optimisticAsst(),
    ];
    const incoming = [persistedUser('old', 1), persistedUser('hello', 2)]; // user 落库，无 assistant
    const merged = preserveOptimisticMessageTail(prev, incoming);
    // userOpt 丢弃（后端已有 user），assistant 占位保留（SSE 流式回填目标）
    expect(merged).toEqual([
      persistedUser('old', 1),
      persistedUser('hello', 2),
      optimisticAsst(),
    ]);
    expect(merged.some((m) => m.id === optimisticUserId)).toBe(false);
    expect(merged.some((m) => m.id === optimisticAsstId)).toBe(true);
  });

  it('keeps optimistic tail when backend returned empty list (still in flight)', () => {
    const prev = [optimisticUser('hello'), optimisticAsst()];
    const merged = preserveOptimisticMessageTail(prev, []);
    expect(merged).toEqual([optimisticUser('hello'), optimisticAsst()]);
  });

  it('does not treat empty-id opening message as optimistic tail', () => {
    const opening = { id: '', text: 'opening' } as MessageInfo;
    const prev = [opening, optimisticUser('hello'), optimisticAsst()];
    const incoming = [persistedUser('hello', 1), persistedAsst(2)];
    // 后端已落库 hello → 丢弃乐观尾巴；开场消息（空 id）本就不在连续乐观尾巴段
    const merged = preserveOptimisticMessageTail(prev, incoming);
    expect(merged).toBe(incoming);
  });

  it('drops assistant-only placeholder tail when incoming ends with a persisted assistant', () => {
    const prev = [persistedUser('hi', 1), optimisticAsst()]; // 仅 assistant 占位（如 sub 占位）
    const incoming = [persistedUser('hi', 1), persistedAsst(2)];
    const merged = preserveOptimisticMessageTail(prev, incoming);
    expect(merged).toBe(incoming);
    expect(merged.some((m) => m.id === optimisticAsstId)).toBe(false);
  });

  it('keeps assistant-only placeholder tail when incoming is empty', () => {
    const prev = [optimisticAsst()];
    const merged = preserveOptimisticMessageTail(prev, []);
    expect(merged).toEqual([optimisticAsst()]);
  });

  it('inserts assistant-only placeholder after its anchor user when backend already has the next user', () => {
    const asstOpt = optimisticAsst({ text: 'streamed answer' });
    const prev = [persistedUser('user1', 'u1'), asstOpt];
    const incoming = [
      persistedUser('user1', 'u1'),
      persistedUser('user2', 'u2'),
    ];

    const merged = preserveOptimisticMessageTail(prev, incoming);

    expect(merged).toEqual([
      persistedUser('user1', 'u1'),
      {
        ...asstOpt,
        status: MessageStatusEnum.Complete,
      },
      persistedUser('user2', 'u2'),
    ]);
  });

  it('drops assistant-only placeholder when backend already persisted the anchored assistant before the next user', () => {
    const prev = [persistedUser('user1', 'u1'), optimisticAsst()];
    const incoming = [
      persistedUser('user1', 'u1'),
      persistedAsst('a1'),
      persistedUser('user2', 'u2'),
    ];

    const merged = preserveOptimisticMessageTail(prev, incoming);

    expect(merged).toBe(incoming);
  });

  it('keeps assistant-only placeholder at the tail for a single in-flight round', () => {
    const asstOpt = optimisticAsst({ text: 'streaming' });
    const prev = [persistedUser('user1', 'u1'), asstOpt];
    const incoming = [persistedUser('user1', 'u1')];

    const merged = preserveOptimisticMessageTail(prev, incoming);

    expect(merged).toEqual([persistedUser('user1', 'u1'), asstOpt]);
  });

  it('stops collecting tail at the first persisted message (non-contiguous optimistic msgs not kept)', () => {
    // prev 中间夹了落库消息：从末尾往前收集连续乐观段，遇到 persistedUser('b') 即停
    const prev = [
      optimisticUser('a'),
      persistedUser('b', 1),
      optimisticUser('c'),
    ];
    // 连续乐观尾巴 = [optimisticUser('c')]（'a' 被 'b' 隔断，不计入）
    const incoming = [persistedUser('b', 1)];
    const merged = preserveOptimisticMessageTail(prev, incoming);
    expect(merged).toEqual([persistedUser('b', 1), optimisticUser('c')]);
  });

  it('treats backend stringified-number ids as persisted (no contamination)', () => {
    // 后端把数字 id 序列化成字符串：尾巴收集应立即 break，不当乐观尾巴
    const stringIdUser = {
      id: '100',
      role: AssistantRoleEnum.USER,
      text: 'hi',
    };
    const stringIdAsst = {
      id: '101',
      role: AssistantRoleEnum.ASSISTANT,
      status: MessageStatusEnum.Complete,
    };
    const prev = [stringIdUser, stringIdAsst] as any[];
    const incoming = [stringIdUser, stringIdAsst] as any[];
    const merged = preserveOptimisticMessageTail(prev, incoming);
    expect(merged).toBe(incoming);
    expect(merged).toHaveLength(2);
  });

  it('treats backend hex ids as persisted and does not replay them as optimistic tail', () => {
    const backendUser = {
      id: 'd6f9583a51494ad7a7e3f3c7ac7af340',
      role: AssistantRoleEnum.USER,
      text: '你好，请简单介绍一下你自己',
    };
    const backendAsst = {
      id: '056c255fee9e4a1f8347e022a6c80e1d',
      role: AssistantRoleEnum.ASSISTANT,
      text: '你好！我是基于 LangGraph 工作流图运行的智能助手',
      status: MessageStatusEnum.Complete,
    };
    const prev = [backendUser, backendAsst] as MessageInfo[];
    const incoming = [backendUser, backendAsst] as MessageInfo[];

    const merged = preserveOptimisticMessageTail(prev, incoming);

    expect(merged).toBe(incoming);
    expect(merged).toHaveLength(2);
  });

  it('keeps optimistic assistant placeholder when incoming ends with an incomplete persisted assistant', () => {
    const prev = [
      persistedUser('old', 1),
      optimisticUser('hello'),
      optimisticAsst(),
    ];
    const incoming = [
      persistedUser('old', 1),
      persistedUser('hello', 2),
      {
        id: 3,
        role: AssistantRoleEnum.ASSISTANT,
        status: MessageStatusEnum.Incomplete,
      } as MessageInfo,
    ];

    const merged = preserveOptimisticMessageTail(prev, incoming);

    expect(merged).toEqual([...incoming, optimisticAsst()]);
  });

  it('keeps the optimistic user with an SSE assistant that already has a server-shaped id', () => {
    const streamedAssistant = {
      id: 'stream-message-id',
      role: AssistantRoleEnum.ASSISTANT,
      text: 'streaming answer',
      status: MessageStatusEnum.Incomplete,
    } as MessageInfo;
    const prev = [
      persistedUser('old', 1),
      optimisticUser('new question'),
      streamedAssistant,
    ];
    const incoming = [persistedUser('old', 1)];

    expect(preserveOptimisticMessageTail(prev, incoming)).toEqual(prev);
  });

  it('does not drop or duplicate an optimistic round when polling sees a stale snapshot', () => {
    const streamedAssistant = {
      id: 'stream-message-id',
      role: AssistantRoleEnum.ASSISTANT,
      text: 'streaming answer',
      status: MessageStatusEnum.Incomplete,
    } as MessageInfo;
    const current = [
      persistedUser('old', 1),
      optimisticUser('new question'),
      streamedAssistant,
    ];
    const incoming = [persistedUser('old', 1)];

    const merged = reconcileConversationSnapshotMessages(current, incoming);

    expect(merged).toBe(current);
    expect(merged).toEqual([
      persistedUser('old', 1),
      optimisticUser('new question'),
      streamedAssistant,
    ]);
  });

  it('replaces the optimistic user only after polling returns its persisted copy', () => {
    const streamedAssistant = {
      id: 'stream-message-id',
      role: AssistantRoleEnum.ASSISTANT,
      text: 'streaming answer',
      status: MessageStatusEnum.Incomplete,
    } as MessageInfo;
    const current = [
      persistedUser('old', 1),
      optimisticUser('new question'),
      streamedAssistant,
    ];
    const persistedNewUser = persistedUser('new question', 2);

    expect(
      reconcileConversationSnapshotMessages(current, [
        persistedUser('old', 1),
        persistedNewUser,
      ]),
    ).toEqual([
      persistedUser('old', 1),
      { ...persistedNewUser, clientRenderKey: optimisticUserId },
      streamedAssistant,
    ]);
  });

  it('preserves optimistic render keys when the first round becomes fully persisted', () => {
    const current = [
      optimisticUser('first question'),
      optimisticAsst({ text: 'first answer' }),
    ];
    const incoming = [
      persistedUser('first question', 101),
      {
        id: 102,
        role: AssistantRoleEnum.SYSTEM,
        text: 'intermediate event',
      } as MessageInfo,
      {
        id: 103,
        role: AssistantRoleEnum.ASSISTANT,
        text: 'first answer',
        status: MessageStatusEnum.Complete,
      } as MessageInfo,
    ];

    const merged = reconcileConversationSnapshotMessages(current, incoming);

    expect(merged).toEqual([
      { ...incoming[0], clientRenderKey: optimisticUserId },
      incoming[1],
      { ...incoming[2], clientRenderKey: optimisticAsstId },
    ]);
  });

  it('keeps the assistant render key when user and assistant persist in separate snapshots', () => {
    const optimisticRound = appendOutgoingConversationMessages(
      [],
      optimisticUser('first question'),
      optimisticAsst({ text: 'first answer' }),
    );
    const userSnapshot = [persistedUser('first question', 101)];

    const afterUserPersisted = reconcileConversationSnapshotMessages(
      optimisticRound,
      userSnapshot,
    );
    const finalSnapshot = [
      persistedUser('first question', 101),
      {
        id: 103,
        role: AssistantRoleEnum.ASSISTANT,
        text: 'first answer',
        status: MessageStatusEnum.Complete,
      } as MessageInfo,
    ];

    expect(
      reconcileConversationSnapshotMessages(afterUserPersisted, finalSnapshot),
    ).toEqual([
      { ...finalSnapshot[0], clientRenderKey: optimisticUserId },
      { ...finalSnapshot[1], clientRenderKey: optimisticAsstId },
    ]);
  });

  it.each([
    [MessageStatusEnum.Stopped, ''],
    [MessageStatusEnum.Stopped, '部分输出'],
    [MessageStatusEnum.Error, ''],
    [MessageStatusEnum.Complete, ''],
  ])(
    '恢复快照能补齐未收到协议终态的本地 %s 消息（正文 %s）',
    (status, text) => {
      const current = [
        {
          ...persistedUser('first question', 101),
          clientRenderKey: optimisticUserId,
        },
        {
          id: 103,
          role: AssistantRoleEnum.ASSISTANT,
          clientRenderKey: optimisticAsstId,
          text,
          status,
        } as MessageInfo,
      ];
      const recovered = {
        id: 103,
        role: AssistantRoleEnum.ASSISTANT,
        text: '服务端完整回答',
        status: MessageStatusEnum.Complete,
        finalResult: { success: true, outputText: '服务端完整回答' },
      } as MessageInfo;
      const merged = reconcileConversationSnapshotMessages(current, [
        persistedUser('first question', 101),
        recovered,
      ]);
      expect(merged[1]).toMatchObject({
        ...recovered,
        clientRenderKey: optimisticAsstId,
      });
      // 接受已落库终态后仍维持已有防闪烁合同。
      expect(
        reconcileConversationSnapshotMessages(merged, [
          persistedUser('first question', 101),
          { ...recovered, text: '滞后快照' },
        ])[1].text,
      ).toBe('服务端完整回答');
    },
  );

  it.each([undefined, MessageStatusEnum.Complete])(
    '短旧快照 status=%s 不截断中断回答，后到终稿仍能恢复',
    (status) => {
      const local = {
        id: 103,
        role: AssistantRoleEnum.ASSISTANT,
        clientRenderKey: optimisticAsstId,
        requestId: 'round-a',
        text: '本地已经接收的较完整回答',
        think: '仅流式携带的思考',
        thinkBlocks: ['思考块'],
        attachments: [
          {
            fileName: 'result.txt',
            fileUrl: '/fixture/result.txt',
            fileKey: 'fixture-result',
            mimeType: 'text/plain',
          },
        ],
        status: MessageStatusEnum.Stopped,
      } as MessageInfo;
      const stale = {
        ...local,
        text: '本地已经',
        think: undefined,
        thinkBlocks: undefined,
        attachments: undefined,
        clientRenderKey: undefined,
        status,
      };
      const merged = reconcileConversationSnapshotMessages([local], [stale]);
      expect(merged[0]).toMatchObject({
        text: local.text,
        think: local.think,
        attachments: local.attachments,
      });
      const final = {
        ...stale,
        status: MessageStatusEnum.Complete,
        text: '终稿',
        finalResult: { success: true, outputText: '终稿' },
      } as MessageInfo;
      const recovered = reconcileConversationSnapshotMessages(merged, [final]);
      // 有协议终稿时允许权威纠正为更短正文，不拿字数代替终态证据。
      expect(recovered[0]).toMatchObject({
        text: '终稿',
        finalResult: final.finalResult,
        think: local.think,
        thinkBlocks: local.thinkBlocks,
        attachments: local.attachments,
        clientRenderKey: optimisticAsstId,
      });
    },
  );

  it('同消息ID但请求身份冲突的终稿不能覆盖本地中断轮', () => {
    const local = {
      id: 103,
      role: AssistantRoleEnum.ASSISTANT,
      clientRenderKey: optimisticAsstId,
      requestId: 'round-a',
      text: '本轮中断正文',
      status: MessageStatusEnum.Stopped,
    } as MessageInfo;
    const foreign = {
      ...local,
      requestId: 'round-b',
      text: '其他轮正文',
      finalResult: { success: true },
    } as MessageInfo;
    expect(
      reconcileConversationSnapshotMessages([local], [foreign])[0],
    ).toMatchObject({ text: local.text, requestId: 'round-a' });
  });

  it('恢复中的残缺快照不能覆盖本地中断前内容', () => {
    const local = {
      id: 103,
      role: AssistantRoleEnum.ASSISTANT,
      clientRenderKey: optimisticAsstId,
      text: '中断前输出',
      status: MessageStatusEnum.Stopped,
    } as MessageInfo;
    const incoming = {
      ...local,
      clientRenderKey: undefined,
      text: '',
      status: MessageStatusEnum.Incomplete,
    };
    expect(
      reconcileConversationSnapshotMessages([local], [incoming])[0].text,
    ).toBe('中断前输出');
  });

  it('keeps locally finalized assistant content when the persisted snapshot differs', () => {
    const localFinalResult = {
      success: true,
      outputText: 'SSE final answer',
    };
    const current = appendOutgoingConversationMessages(
      [],
      optimisticUser('first question'),
      optimisticAsst({
        text: 'SSE final answer',
        think: 'SSE final thinking',
        status: MessageStatusEnum.Complete,
        thinkingFinished: true,
        finalResult: localFinalResult as MessageInfo['finalResult'],
        processingList: [
          { executeId: 'local-execution' },
        ] as unknown as MessageInfo['processingList'],
      }),
    );
    const incomingAssistant = {
      id: 103,
      index: 2,
      role: AssistantRoleEnum.ASSISTANT,
      text: 'Persisted answer with a small difference',
      think: 'Persisted thinking',
      status: MessageStatusEnum.Incomplete,
      finalResult: { success: true, outputText: 'Persisted answer' },
      processingList: [{ executeId: 'persisted-execution' }],
      mcpAskInteractions: [{ responseStatus: 'submitted' }],
    } as unknown as MessageInfo;

    const merged = reconcileConversationSnapshotMessages(current, [
      persistedUser('first question', 101),
      incomingAssistant,
    ]);

    expect(merged[1]).toMatchObject({
      id: 103,
      index: 2,
      clientRenderKey: optimisticAsstId,
      text: 'SSE final answer',
      think: 'SSE final thinking',
      status: MessageStatusEnum.Complete,
      thinkingFinished: true,
      finalResult: localFinalResult,
      processingList: [{ executeId: 'local-execution' }],
      mcpAskInteractions: [{ responseStatus: 'submitted' }],
    });
  });

  it('keeps locally finalized content unchanged across repeated snapshots', () => {
    const current = [
      {
        id: 101,
        index: 1,
        role: AssistantRoleEnum.USER,
        clientRenderKey: optimisticUserId,
        text: 'first question',
      } as MessageInfo,
      {
        id: 103,
        index: 2,
        role: AssistantRoleEnum.ASSISTANT,
        clientRenderKey: optimisticAsstId,
        text: 'SSE final answer',
        status: MessageStatusEnum.Complete,
        finalResult: { success: true, outputText: 'SSE final answer' },
      } as MessageInfo,
    ];
    const incoming = [
      {
        ...current[0],
        clientRenderKey: undefined,
      },
      {
        ...current[1],
        clientRenderKey: undefined,
        text: 'Persisted answer with a small difference',
      },
    ];

    // toEqual 而非 toBe：冻结本地呈现后合并结果是一份新列表，
    // 但内容必须与本地终态完全一致（vitest toEqual 忽略 undefined 值属性）。
    expect(reconcileConversationSnapshotMessages(current, incoming)).toEqual(
      current,
    );
  });

  it('protects locally finalized intermediate and final assistant messages within a round', () => {
    const current = appendOutgoingConversationMessages(
      [],
      optimisticUser('first question'),
      optimisticAsst({
        text: 'SSE final answer',
        status: MessageStatusEnum.Complete,
        finalResult: {
          success: true,
        } as MessageInfo['finalResult'],
      }),
    );
    current.splice(1, 0, {
      ...current[1],
      id: 'stream-intermediate-id',
      text: 'SSE intermediate output',
      finalResult: undefined,
    });
    const incoming = [
      persistedUser('first question', 101),
      {
        id: 102,
        role: AssistantRoleEnum.ASSISTANT,
        text: 'Persisted intermediate output',
      } as MessageInfo,
      {
        id: 103,
        role: AssistantRoleEnum.ASSISTANT,
        text: 'Persisted final answer with a difference',
      } as MessageInfo,
    ];

    const merged = reconcileConversationSnapshotMessages(current, incoming);

    // 中间过程消息同样保留本地呈现，不再被快照覆盖（避免会话结束后轮询闪烁）
    expect(merged[1].text).toBe('SSE intermediate output');
    expect(merged[1].clientRenderKey).toBe(optimisticAsstId);
    expect(merged[1].status).toBe(MessageStatusEnum.Complete);
    expect(merged[2].text).toBe('SSE final answer');
    expect(merged[2].finalResult).toEqual({ success: true });
  });

  it('protects earlier persisted rounds by stable id from polling overwrites', () => {
    const current = [
      {
        id: 101,
        index: 1,
        role: AssistantRoleEnum.USER,
        clientRenderKey: optimisticUserId,
        text: 'earlier question',
      } as MessageInfo,
      {
        id: 102,
        index: 2,
        role: AssistantRoleEnum.ASSISTANT,
        clientRenderKey: optimisticAsstId,
        text: 'SSE earlier answer',
        think: 'SSE earlier thinking',
        status: MessageStatusEnum.Complete,
        thinkingFinished: true,
      } as MessageInfo,
    ];
    const incoming = [
      {
        id: 101,
        index: 1,
        role: AssistantRoleEnum.USER,
        text: 'earlier question',
      },
      {
        id: 102,
        index: 2,
        role: AssistantRoleEnum.ASSISTANT,
        text: 'Persisted earlier answer with a difference',
        think: 'Persisted earlier thinking',
        status: MessageStatusEnum.Complete,
      },
    ] as MessageInfo[];

    const merged = reconcileConversationSnapshotMessages(current, incoming);

    expect(merged[1]).toMatchObject({
      id: 102,
      index: 2,
      clientRenderKey: optimisticAsstId,
      text: 'SSE earlier answer',
      think: 'SSE earlier thinking',
      status: MessageStatusEnum.Complete,
      thinkingFinished: true,
    });
  });

  it('漏收 ERROR 后，同一失败快照补入 errorMessage 且保留本地正文与 finalResult', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const current = appendOutgoingConversationMessages(
      [],
      optimisticUser('失败任务'),
      optimisticAsst({
        text: '本地已收到的部分正文',
        status: MessageStatusEnum.Error,
        finalResult: {
          success: false,
          error: limitError,
          outputText: '本地已收到的部分正文',
        } as MessageInfo['finalResult'],
      }),
    );
    const incoming = [
      persistedUser('失败任务', 101),
      {
        id: 103,
        index: 2,
        role: AssistantRoleEnum.ASSISTANT,
        text: '本地已收到的部分正文',
        finished: true,
        finishReason: 'ERROR',
        errorMessage: limitError,
      } as MessageInfo,
    ];

    const merged = reconcileConversationSnapshotMessages(current, incoming);

    expect(merged[1]).toMatchObject({
      clientRenderKey: optimisticAsstId,
      status: MessageStatusEnum.Error,
      text: `本地已收到的部分正文\n\n${limitError}`,
      errorMessage: limitError,
      finalResult: {
        success: false,
        error: limitError,
        outputText: `本地已收到的部分正文\n\n${limitError}`,
      },
    });
    // 再次收到同一失败快照不重复追加错误原因。
    const repeated = reconcileConversationSnapshotMessages(merged, incoming);
    expect(repeated[1]).toMatchObject({
      text: `本地已收到的部分正文\n\n${limitError}`,
      finalResult: {
        outputText: `本地已收到的部分正文\n\n${limitError}`,
      },
    });
  });

  it('本地最终回答和流式正文都无可见内容时，用失败快照的可见回答补最终回答并保留本地工具轨迹', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const toolTag =
      '<div><markdown-custom-process executeId="e1" type="Mcp" status="FINISHED"></markdown-custom-process></div>';
    const current = appendOutgoingConversationMessages(
      [],
      optimisticUser('失败任务'),
      optimisticAsst({
        text: toolTag,
        status: MessageStatusEnum.Error,
        finalResult: {
          success: false,
          error: limitError,
          outputText: ' \n',
        } as MessageInfo['finalResult'],
      }),
    );
    const incoming = [
      persistedUser('失败任务', 101),
      {
        id: 103,
        index: 2,
        role: AssistantRoleEnum.ASSISTANT,
        text: '快照中已落库的完整回答',
        finished: true,
        finishReason: 'ERROR',
        errorMessage: limitError,
      } as MessageInfo,
    ];

    const merged = reconcileConversationSnapshotMessages(current, incoming);

    expect(merged[1]).toMatchObject({
      clientRenderKey: optimisticAsstId,
      status: MessageStatusEnum.Error,
      text: `${toolTag}\n\n${limitError}`,
      errorMessage: limitError,
      finalResult: {
        success: false,
        error: limitError,
        outputText: `快照中已落库的完整回答\n\n${limitError}`,
      },
    });
    const repeated = reconcileConversationSnapshotMessages(merged, incoming);
    expect(repeated[1].text).toBe(`${toolTag}\n\n${limitError}`);
    expect(repeated[1].finalResult?.outputText).toBe(
      `快照中已落库的完整回答\n\n${limitError}`,
    );
  });

  it('先收到 ERROR 再合并失败快照时，排除已追加错误提示后仍采用快照完整回答', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const toolTag =
      '<div><markdown-custom-process executeId="e1" type="Mcp" status="FINISHED"></markdown-custom-process></div>';
    const localAfterError = `${toolTag}\n\n${limitError}`;
    const current = appendOutgoingConversationMessages(
      [],
      optimisticUser('失败任务'),
      optimisticAsst({
        text: localAfterError,
        status: MessageStatusEnum.Error,
        finalResult: {
          success: false,
          error: limitError,
          outputText: localAfterError,
        } as MessageInfo['finalResult'],
      }),
    );
    const incoming = [
      persistedUser('失败任务', 101),
      {
        id: 103,
        index: 2,
        role: AssistantRoleEnum.ASSISTANT,
        text: '快照中已落库的完整回答',
        finished: true,
        finishReason: 'ERROR',
        errorMessage: limitError,
      } as MessageInfo,
    ];

    const merged = reconcileConversationSnapshotMessages(current, incoming);

    expect(merged[1]).toMatchObject({
      clientRenderKey: optimisticAsstId,
      status: MessageStatusEnum.Error,
      text: localAfterError,
      finalResult: {
        success: false,
        error: limitError,
        outputText: `快照中已落库的完整回答\n\n${limitError}`,
      },
    });
  });

  it('漏收 FINAL_RESULT：PROCESSING/ERROR 后空最终结果合并快照保留本地工具轨迹并补最终回答', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const toolTag =
      '<div><markdown-custom-process executeId="e1" type="Mcp" status="FINISHED"></markdown-custom-process></div>';
    const current = appendOutgoingConversationMessages(
      [],
      optimisticUser('失败任务'),
      optimisticAsst({
        text: `${toolTag}\n\n${limitError}`,
        status: MessageStatusEnum.Error,
      }),
    );
    const incoming = hydrateHistoryFailureStatus([
      persistedUser('失败任务', 101),
      {
        id: 103,
        index: 2,
        role: AssistantRoleEnum.ASSISTANT,
        text: '快照已落库的完整回答',
        finished: true,
        finishReason: 'ERROR',
        errorMessage: limitError,
      } as MessageInfo,
    ]);

    const merged = reconcileConversationSnapshotMessages(current, incoming);

    expect(merged[1]).toMatchObject({
      clientRenderKey: optimisticAsstId,
      status: MessageStatusEnum.Error,
      text: `${toolTag}\n\n快照已落库的完整回答\n\n${limitError}`,
      finalResult: {
        success: false,
        error: limitError,
        outputText: `快照已落库的完整回答\n\n${limitError}`,
      },
    });
    // 同一失败快照再次到达时，V1 正文与最终回答都不重复追加正文或错误原因。
    const repeated = reconcileConversationSnapshotMessages(merged, incoming);
    expect(repeated[1].text).toBe(
      `${toolTag}\n\n快照已落库的完整回答\n\n${limitError}`,
    );
    expect(repeated[1].finalResult?.outputText).toBe(
      `快照已落库的完整回答\n\n${limitError}`,
    );
  });

  it('漏收 FINAL_RESULT：本地两张工具卡而快照只含第一张卡时，恢复不重复也不重排轨迹', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const card = (executeId: string) =>
      `<div><markdown-custom-process executeId="${executeId}" type="Mcp" status="FINISHED"></markdown-custom-process></div>`;
    const current = appendOutgoingConversationMessages(
      [],
      optimisticUser('失败任务'),
      optimisticAsst({
        text: `${card('e1')}\n\n${card('e2')}\n\n${limitError}`,
        status: MessageStatusEnum.Error,
      }),
    );
    const incoming = hydrateHistoryFailureStatus([
      persistedUser('失败任务', 101),
      {
        id: 103,
        index: 2,
        role: AssistantRoleEnum.ASSISTANT,
        // 断连后落库的快照只带第一张卡和完整回答，第二张卡只在本地流式轨迹里。
        text: `${card('e1')}\n\n快照完整回答`,
        finished: true,
        finishReason: 'ERROR',
        errorMessage: limitError,
      } as MessageInfo,
    ]);

    const merged = reconcileConversationSnapshotMessages(current, incoming);

    // e1 只出现一次且仍在 e2 之前；e2 保留；快照里本地没有的内容（完整回答）接在轨迹之后。
    expect(merged[1].text).toBe(
      `${card('e1')}\n\n${card('e2')}\n\n快照完整回答\n\n${limitError}`,
    );
    expect(merged[1].finalResult?.outputText).toBe(
      `快照完整回答\n\n${limitError}`,
    );
    const repeated = reconcileConversationSnapshotMessages(merged, incoming);
    expect(repeated[1].text).toBe(merged[1].text);
  });

  it('漏收 FINAL_RESULT：去掉快照里重复的工具卡后保留块边界，列表仍从独立行开始', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const card = (executeId: string) =>
      `<div><markdown-custom-process executeId="${executeId}" type="Mcp" status="FINISHED"></markdown-custom-process></div>`;
    const current = appendOutgoingConversationMessages(
      [],
      optimisticUser('失败任务'),
      optimisticAsst({
        text: `${card('e1')}\n\n${card('e2')}`,
        status: MessageStatusEnum.Error,
      }),
    );
    const incoming = hydrateHistoryFailureStatus([
      persistedUser('失败任务', 101),
      {
        id: 103,
        index: 2,
        role: AssistantRoleEnum.ASSISTANT,
        // 快照正文：说明段、本地已有的 e1 卡、紧跟一个列表。
        text: `已有说明\n\n${card('e1')}\n\n- 列表正文`,
        finished: true,
        finishReason: 'ERROR',
        errorMessage: limitError,
      } as MessageInfo,
    ]);

    const merged = reconcileConversationSnapshotMessages(current, incoming);

    // 删除重复卡不能把说明段和列表粘成一行。
    expect(merged[1].text).toBe(
      `${card('e1')}\n\n${card(
        'e2',
      )}\n\n已有说明\n\n- 列表正文\n\n${limitError}`,
    );
    expect(merged[1].finalResult?.outputText).toBe(
      `已有说明\n\n- 列表正文\n\n${limitError}`,
    );
  });

  it('漏收 FINAL_RESULT：去掉重复工具卡只动卡片区间，后面代码块里的空行原样保留', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const card = (executeId: string) =>
      `<div><markdown-custom-process executeId="${executeId}" type="Mcp" status="FINISHED"></markdown-custom-process></div>`;
    const codeBlock = '```python\na = 1\n\n\n\nb = 2\n```';
    const current = appendOutgoingConversationMessages(
      [],
      optimisticUser('失败任务'),
      optimisticAsst({
        text: `${card('e1')}\n\n${card('e2')}`,
        status: MessageStatusEnum.Error,
      }),
    );
    const incoming = hydrateHistoryFailureStatus([
      persistedUser('失败任务', 101),
      {
        id: 103,
        index: 2,
        role: AssistantRoleEnum.ASSISTANT,
        // 快照以重复卡开头，后面正文里的代码块带有多个连续空行。
        text: `${card('e1')}\n\n说明\n\n${codeBlock}`,
        finished: true,
        finishReason: 'ERROR',
        errorMessage: limitError,
      } as MessageInfo,
    ]);

    const merged = reconcileConversationSnapshotMessages(current, incoming);

    expect(merged[1].text).toBe(
      `${card('e1')}\n\n${card('e2')}\n\n说明\n\n${codeBlock}\n\n${limitError}`,
    );
    expect(merged[1].finalResult?.outputText).toBe(
      `说明\n\n${codeBlock}\n\n${limitError}`,
    );
  });
});

describe('findCurrentRoundStart 轮次边界', () => {
  it('空列表/undefined 返回 0', () => {
    expect(findCurrentRoundStart([])).toBe(0);
    expect(findCurrentRoundStart(undefined)).toBe(0);
    expect(findCurrentRoundStart(null)).toBe(0);
  });

  it('无 USER 消息时返回 0（全列表视为当前轮）', () => {
    const list = [
      { role: AssistantRoleEnum.ASSISTANT, text: 'a' },
      { role: AssistantRoleEnum.ASSISTANT, text: 'b' },
    ] as MessageInfo[];
    expect(findCurrentRoundStart(list)).toBe(0);
  });

  it('最后一条 USER 之后有消息 → 返回 USER 下一条索引', () => {
    const list = [
      { role: AssistantRoleEnum.USER, text: '问' },
      { role: AssistantRoleEnum.ASSISTANT, text: '步1' },
      { role: AssistantRoleEnum.ASSISTANT, text: '步2' },
    ] as MessageInfo[];
    expect(findCurrentRoundStart(list)).toBe(1);
  });

  it('多轮对话 → 返回最后一条 USER 的下一条（不是第一条）', () => {
    const list = [
      { role: AssistantRoleEnum.USER, text: '第1轮' },
      { role: AssistantRoleEnum.ASSISTANT, text: '回答1' },
      { role: AssistantRoleEnum.USER, text: '第2轮' },
      { role: AssistantRoleEnum.ASSISTANT, text: '步1' },
      { role: AssistantRoleEnum.ASSISTANT, text: '步2' },
    ] as MessageInfo[];
    expect(findCurrentRoundStart(list)).toBe(3);
  });

  it('USER 是末条（刚发送无回复）→ 返回列表长度', () => {
    const list = [
      { role: AssistantRoleEnum.ASSISTANT, text: '前轮' },
      { role: AssistantRoleEnum.USER, text: '新消息' },
    ] as MessageInfo[];
    expect(findCurrentRoundStart(list)).toBe(2);
  });
});

describe('shouldDropLateMessageChunk 终态守卫', () => {
  const terminalCases = [
    MessageStatusEnum.Complete,
    MessageStatusEnum.Error,
    MessageStatusEnum.Stopped,
  ];
  const chunk = { type: 'CHAT', text: '我来' };

  it('轮终态后迟到分片（消息终态 + messageIdRef 已被 FINAL_RESULT 清空）→ 丢弃', () => {
    for (const status of terminalCases) {
      const message = { id: 'm1', status } as MessageInfo;
      expect(shouldDropLateMessageChunk(message, 'm1', '', chunk)).toBe(true);
    }
  });

  it('多步输出中间步边界（messageIdRef 非空）→ 放行', () => {
    const message = {
      id: 'm1',
      status: MessageStatusEnum.Complete,
    } as MessageInfo;
    expect(
      shouldDropLateMessageChunk(message, 'm1', 'step-2-message-id', chunk),
    ).toBe(false);
  });

  it('轮初/流式中（消息未终态）→ 放行（即使 messageIdRef 为空，如 THINK 首分片）', () => {
    for (const status of [
      MessageStatusEnum.Loading,
      MessageStatusEnum.Incomplete,
      undefined,
    ]) {
      const message = { id: 'm1', status } as MessageInfo;
      expect(shouldDropLateMessageChunk(message, 'm1', '', chunk)).toBe(false);
    }
  });
});
