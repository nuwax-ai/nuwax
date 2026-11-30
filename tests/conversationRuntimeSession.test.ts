/**
 * 新线 runtime session 核心环合同测试（双线方案 R2）。
 * send → live 连接（transport mock）→ 事件投影 → 终态收尾，编排语义对齐旧线。
 */
import { processInterventionSsePatch } from '@/components/business-component/AgentIntervention/utils/processInterventionSsePatch';
import { reconcileAcpPermissionStatusesInMessageList } from '@/components/business-component/AgentIntervention/utils/reconcileAcpPermissionStatus';
import { createConversationRuntimeSession } from '@/features/conversation/runtime/createConversationRuntimeSession';
import type { ConversationEffectsAdapter } from '@/features/conversation/runtime/effectDispatcher';
import {
  AssistantRoleEnum,
  ConversationEventTypeEnum,
  MessageModeEnum,
  TaskStatus,
} from '@/types/enums/agent';
import { MessageStatusEnum } from '@/types/enums/common';
import type {
  ConversationChatParams,
  ConversationChatResponse,
  MessageInfo,
} from '@/types/interfaces/conversationInfo';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockOpenLive, mockOpenResume, mockSyncTerminal, mockCreateSSE } =
  vi.hoisted(() => ({
    mockOpenLive: vi.fn(),
    mockOpenResume: vi.fn(),
    mockSyncTerminal: vi.fn().mockResolvedValue(undefined),
    mockCreateSSE: vi.fn(),
  }));

vi.mock('@/features/conversation/runtime/conversationTransport', () => ({
  openLiveConversationStream: (...args: unknown[]) => mockOpenLive(...args),
  openResumeConversationStream: (...args: unknown[]) => mockOpenResume(...args),
}));

vi.mock('@/utils/conversationTaskStatusSync', () => ({
  // 全量 stub：真实模块经 services 引入 umi 传递依赖，会破坏非 umi 测试环境
  fetchConversationTaskStatus: (...args: unknown[]) =>
    mockSyncTerminal(...args),
  emitConversationListTaskStatus: vi.fn(),
}));

vi.mock('@/utils/fetchEventSourceConversationInfo', () => ({
  createSSEConnection: (...args: unknown[]) => mockCreateSSE(...args),
}));

vi.mock('@/services/i18nRuntime', () => ({
  dict: (key: string) => key,
}));

// 基线版 common/home.constants 经 i18nRuntime→umi 传递依赖破坏非 umi 测试环境
//（与 resumeController.test 同法 mock）
vi.mock('@/constants/common.constants', () => ({
  CONVERSATION_CONNECTION_URL: '/api/agent/conversation/chat',
  CONVERSATION_CHAT_SUB_URL: '/api/agent/conversation/chat/sub',
  MESSAGE_PAGE_SIZE: 20,
}));
vi.mock('@/constants/home.constants', () => ({
  ACCESS_TOKEN: 'ACCESS_TOKEN',
}));

type LiveCallbacks = {
  onOpen?: () => void;
  onMessage: (res: ConversationChatResponse) => void;
  onClose: () => void;
  onError: () => void;
};

const createSession = (
  extraConfig: Partial<
    Parameters<typeof createConversationRuntimeSession>[0]
  > = {},
) => {
  const dispatched: unknown[] = [];
  const effectsAdapter: ConversationEffectsAdapter = {
    dispatch: (effect) => {
      dispatched.push(effect);
    },
  };
  const session = createConversationRuntimeSession({
    adapters: {
      renderProcessingBlock: vi.fn(() => 'block'),
      reconcileFinalMessage: vi.fn((message) => message),
    },
    effectsAdapter,
    ...extraConfig,
  });
  return { session, dispatched };
};

/** 已落库的历史消息 */
const persisted = {
  id: 'persisted-1',
  text: '历史',
  status: MessageStatusEnum.Complete,
} as never;

const messageEvent = (
  text: string,
  finished = false,
  id = 'server-output',
  requestId = 'req-1',
): ConversationChatResponse =>
  ({
    requestId,
    eventType: ConversationEventTypeEnum.MESSAGE,
    data: { id, type: MessageModeEnum.CHAT, text, finished },
  } as ConversationChatResponse);

describe('conversationRuntimeSession', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSyncTerminal.mockResolvedValue(undefined);
  });

  it('send：乐观追加 user/assistant 占位并携带请求体', () => {
    const { session } = createSession();
    mockOpenLive.mockReturnValue(vi.fn());

    session.send({ conversationId: 1001, message: '你好' });

    const messages = session.store.getSnapshot();
    expect(messages).toHaveLength(2);
    expect(messages[0].text).toBe('你好');
    expect(messages[1].status).toBe(MessageStatusEnum.Loading);

    const params = mockOpenLive.mock.calls[0][0] as ConversationChatParams;
    expect(params.conversationId).toBe(1001);
    expect(params.message).toBe('你好');

    expect(session.getState().isConversationActive).toBe(true);
    expect(session.getState().isAwaitingChatTerminal).toBe(true);
  });

  it('send：sandboxId 随 chat 请求体透传（不传时请求体不带该字段）', () => {
    const { session } = createSession();
    mockOpenLive.mockReturnValue(vi.fn());

    session.send({
      conversationId: 1001,
      message: '你好',
      sandboxId: '4321',
    });
    const withSandbox = mockOpenLive.mock.calls[0][0] as ConversationChatParams;
    expect(withSandbox.sandboxId).toBe('4321');

    session.send({ conversationId: 1001, message: '再来' });
    const withoutSandbox = mockOpenLive.mock
      .calls[1][0] as ConversationChatParams;
    expect(withoutSandbox.sandboxId).toBeUndefined();
  });

  it('事件投影：MESSAGE chunk 归并进 assistant 占位，requestId 更新', () => {
    const { session } = createSession();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '你好' });
    const callbacks = mockOpenLive.mock.calls[0][1] as LiveCallbacks;

    callbacks.onMessage(messageEvent('答'));
    callbacks.onMessage(messageEvent('案', true));

    const messages = session.store.getSnapshot();
    expect(messages[1].text).toBe('答案');
    expect(messages[1].status).toBe(MessageStatusEnum.Complete);
    expect(session.getState().currentRequestId).toBe('req-1');
  });

  it('ASK_QUESTION 优先投影为干预交互，不落入普通 PROCESSING', () => {
    const { session } = createSession({
      interventionAdapter: {
        patchEvent: processInterventionSsePatch,
        reconcileMessages: reconcileAcpPermissionStatusesInMessageList,
      },
    });
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '演示 ask-question' });
    const callbacks = mockOpenLive.mock.calls[0][1] as LiveCallbacks;

    callbacks.onMessage({
      eventType: ConversationEventTypeEnum.PROCESSING,
      requestId: 'req-ask',
      data: {
        name: 'AskQuestion',
        type: 'Event',
        status: 'EXECUTING',
        subEventType: 'ASK_QUESTION',
        result: {
          name: '请选择继续方式',
          type: 'Event',
          success: true,
          data: {
            schemaVersion: 'nuwax.mcp_ask.v1',
            requestId: 'ask-runtime-1',
            revision: 1,
            title: '请选择继续方式',
            ui: {
              presentation: 'inline',
              title: '请选择继续方式',
              fields: [
                {
                  name: 'choice',
                  title: '继续方式',
                  widget: 'radio',
                  required: true,
                  options: [
                    { value: '继续', label: '继续执行' },
                    { value: '暂停', label: '暂停等待' },
                  ],
                },
              ],
            },
          },
          executeId: 'tool-call-runtime-1',
          input: null,
        },
      },
    } as ConversationChatResponse);

    const assistant = session.store.getSnapshot()[1];
    expect(assistant.mcpAskInteractions).toHaveLength(1);
    expect(assistant.mcpAskInteractions?.[0]).toMatchObject({
      toolCallId: 'ask-runtime-1',
      executeId: 'tool-call-runtime-1',
      responseStatus: 'pending',
      input: { requestId: 'ask-runtime-1' },
    });
    expect(assistant.processingList).toBeUndefined();
    expect(assistant.text).toBe('');
    expect(session.getState().currentRequestId).toBe('req-ask');
  });

  it('REQUEST_PERMISSION 优先投影为 ACP 干预交互，不落入普通 PROCESSING', () => {
    const { session } = createSession({
      interventionAdapter: {
        patchEvent: processInterventionSsePatch,
        reconcileMessages: reconcileAcpPermissionStatusesInMessageList,
      },
    });
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '演示权限审批' });
    const callbacks = mockOpenLive.mock.calls[0][1] as LiveCallbacks;

    callbacks.onMessage({
      eventType: ConversationEventTypeEnum.PROCESSING,
      requestId: 'req-perm',
      data: {
        targetId: -1,
        name: 'Backend.Sandbox.Event.RequestPermission',
        type: 'Event',
        status: 'FINISHED',
        executeId: 'perm-runtime-1',
        subEventType: 'REQUEST_PERMISSION',
        result: {
          id: -1,
          name: 'Backend.Sandbox.Event.RequestPermission',
          type: 'Event',
          startTime: Date.now(),
          endTime: Date.now(),
          input: {
            request_permission_request: {
              sessionId: 'sess-runtime-1',
              toolCall: {
                toolCallId: 'perm-runtime-1',
                kind: 'other',
                status: 'pending',
                title: '执行 bash 命令',
                rawInput: { command: 'ls -la' },
              },
              options: [
                {
                  optionId: 'allow_once',
                  name: '允许一次',
                  kind: 'allow_once',
                },
                { optionId: 'reject', name: '拒绝', kind: 'reject_once' },
              ],
            },
            toolCallId: 'perm-runtime-1',
          },
          executeId: 'perm-runtime-1',
        },
        _meta: {
          nuwaclaw_intervention_id: 'itv-perm-runtime-1',
          nuwaclaw_revision: 1,
        },
      },
    } as ConversationChatResponse);

    const assistant = session.store.getSnapshot()[1];
    expect(assistant.acpPermissionInteractions).toHaveLength(1);
    expect(assistant.acpPermissionInteractions?.[0]).toMatchObject({
      executeId: 'perm-runtime-1',
      responseStatus: 'pending',
    });
    expect(assistant.acpPermissionInteractions?.[0]?.intervention).toBeTruthy();
    // 干预事件不进通用 PROCESSING 投影（不产工具块、不污染正文）
    expect(assistant.processingList).toBeUndefined();
    expect(assistant.text).toBe('');
    expect(session.getState().currentRequestId).toBe('req-perm');
  });

  it('没有终态的 EOF 保留半成品，释放连接状态并查询原任务', async () => {
    const { session } = createSession();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '你好' });
    const callbacks = mockOpenLive.mock.calls[0][1] as LiveCallbacks;

    callbacks.onClose();
    await vi.waitFor(() => {
      expect(session.getState().isAwaitingChatTerminal).toBe(false);
    });

    expect(session.store.getSnapshot()[1].status).toBe(
      MessageStatusEnum.Loading,
    );
    expect(session.getState().isConversationActive).toBe(false);
    // FINAL 未带明确终态 → 兜底查询发生
    expect(mockSyncTerminal).toHaveBeenCalledWith(1001);
  });

  it('FINAL 已解析终态时 onClose 不做兜底查询', () => {
    const { session } = createSession();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '你好' });
    const callbacks = mockOpenLive.mock.calls[0][1] as LiveCallbacks;

    callbacks.onMessage({
      requestId: 'req-1',
      eventType: ConversationEventTypeEnum.FINAL_RESULT,
      data: {
        success: true,
        outputText: '答',
        error: '',
        componentExecuteResults: [],
      },
    } as ConversationChatResponse);
    callbacks.onClose();

    expect(mockSyncTerminal).not.toHaveBeenCalled();
    expect(session.getState().isAwaitingChatTerminal).toBe(false);
  });

  it('ERROR 事件：FAILED 补丁经 effects 分发', () => {
    const { session, dispatched } = createSession();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '你好' });
    const callbacks = mockOpenLive.mock.calls[0][1] as LiveCallbacks;

    callbacks.onMessage({
      requestId: 'req-1',
      eventType: ConversationEventTypeEnum.ERROR,
    } as ConversationChatResponse);

    expect(dispatched).toContainEqual({
      type: 'recent.status.patch',
      conversationId: 1001,
      status: 'FAILED',
    });
  });

  it('onError 保留半成品供续接，释放连接状态但不判任务失败', () => {
    const { session } = createSession();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '你好' });
    const callbacks = mockOpenLive.mock.calls[0][1] as LiveCallbacks;

    callbacks.onError();

    expect(session.store.getSnapshot()[1].status).toBe(
      MessageStatusEnum.Loading,
    );
    expect(session.getState().isConversationActive).toBe(false);
    expect(session.getState().isAwaitingChatTerminal).toBe(false);
  });

  it('高频连续发送：上一轮连接的迟到 onClose 只清理自己的消息', () => {
    const { session } = createSession();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '一' });
    const firstCallbacks = mockOpenLive.mock.calls[0][1] as LiveCallbacks;

    session.send({ conversationId: 1001, message: '二' });
    const secondCallbacks = mockOpenLive.mock.calls[1][1] as LiveCallbacks;

    // 第一轮的迟到 close 在第二轮进行中到达
    firstCallbacks.onClose();

    const messages = session.store.getSnapshot();
    // 第二轮不受影响：仍有 4 条（两轮乐观），第二轮 assistant 仍 Loading
    expect(messages).toHaveLength(4);
    expect(messages[3].status).toBe(MessageStatusEnum.Loading);
    expect(session.getState().isConversationActive).toBe(true);

    // 第二轮未收到终态即断开，继续保留它的半成品等待恢复。
    secondCallbacks.onClose();
    expect(messages[3].status).toBe(MessageStatusEnum.Loading); // 引用旧快照
    expect(session.store.getSnapshot()[3].status).toBe(
      MessageStatusEnum.Loading,
    );
  });

  it('stop：接口成功仍保留 live，接收尾部正文并以后台终态收尾', async () => {
    const stopRequest = vi.fn().mockResolvedValue(undefined);
    const applyTaskStatus = vi.fn();
    const { session } = createSession({ stopRequest, applyTaskStatus });
    const abort = vi.fn();
    mockOpenLive.mockReturnValue(abort);
    session.send({ conversationId: 1001, message: '你好' });
    const callbacks = mockOpenLive.mock.calls[0][1] as LiveCallbacks;
    await session.stop(1001);
    expect(stopRequest).toHaveBeenCalledWith('1001');
    expect(abort).not.toHaveBeenCalled();
    expect(session.getState().isStopping).toBe(true);
    callbacks.onMessage(messageEvent('停止前的尾部输出'));
    expect(session.store.getSnapshot()[1].text).toContain('停止前的尾部输出');
    callbacks.onMessage({
      eventType: 'FINAL_RESULT',
      data: { success: true, taskStatus: TaskStatus.COMPLETE },
    } as never);
    callbacks.onClose();
    expect(session.getState().isStopping).toBe(false);
    expect(applyTaskStatus).toHaveBeenCalledWith(1001, TaskStatus.COMPLETE);
    expect(abort).not.toHaveBeenCalled();
  });

  it('启动中的停止在流建立后补发一次，流已建立时不重复停止', async () => {
    const stopRequest = vi.fn().mockResolvedValue(undefined);
    const { session } = createSession({ stopRequest });
    session.send({ conversationId: 1001, message: '第一轮' });
    const first = mockOpenLive.mock.calls[0][1] as LiveCallbacks;
    await session.stop(1001);
    expect(stopRequest).toHaveBeenCalledTimes(1);
    first.onOpen?.();
    await Promise.resolve();
    expect(stopRequest).toHaveBeenCalledTimes(2);
    first.onOpen?.();
    await Promise.resolve();
    expect(stopRequest).toHaveBeenCalledTimes(2);

    session.finalizeConversationTerminal(1001, TaskStatus.CANCEL);
    await vi.waitFor(() => expect(session.getState().isStopping).toBe(false));
    session.send({ conversationId: 1001, message: '第二轮' });
    const second = mockOpenLive.mock.calls[1][1] as LiveCallbacks;
    second.onOpen?.();
    await session.stop(1001);
    expect(stopRequest).toHaveBeenCalledTimes(3);
  });

  it('流先建立或任务先结束时，迟到的停止确认不会误停后续轮次', async () => {
    let resolveStop!: () => void;
    const stopRequest = vi.fn().mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveStop = resolve;
        }),
    );
    const { session } = createSession({ stopRequest });
    session.send({ conversationId: 1001, message: '第一轮' });
    const first = mockOpenLive.mock.calls[0][1] as LiveCallbacks;
    const pending = session.stop(1001);
    await Promise.resolve();
    first.onOpen?.();
    first.onMessage({
      eventType: 'FINAL_RESULT',
      data: { success: true, taskStatus: TaskStatus.COMPLETE },
    } as never);
    session.send({ conversationId: 1001, message: '第二轮' });
    resolveStop();
    await pending;
    await Promise.resolve();
    expect(stopRequest).toHaveBeenCalledTimes(1);
    expect(session.getState().isConversationActive).toBe(true);
  });

  it('流先建立、停止确认后到达时仍补发一次', async () => {
    let resolveStop!: () => void;
    const stopRequest = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveStop = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    const { session } = createSession({ stopRequest });
    session.send({ conversationId: 1001, message: '第一轮' });
    const callbacks = mockOpenLive.mock.calls[0][1] as LiveCallbacks;
    const pending = session.stop(1001);
    await Promise.resolve();
    callbacks.onOpen?.();
    expect(stopRequest).toHaveBeenCalledTimes(1);
    resolveStop();
    await pending;
    await Promise.resolve();
    expect(stopRequest).toHaveBeenCalledTimes(2);
  });

  it('补发尚未执行时收到终态，不向已结束的轮次发停止', async () => {
    const stopRequest = vi.fn().mockResolvedValue(undefined);
    const { session } = createSession({ stopRequest });
    session.send({ conversationId: 1001, message: '第一轮' });
    const callbacks = mockOpenLive.mock.calls[0][1] as LiveCallbacks;
    await session.stop(1001);
    callbacks.onOpen?.();
    callbacks.onMessage({
      eventType: 'FINAL_RESULT',
      data: { success: true },
    } as never);
    await Promise.resolve();
    expect(stopRequest).toHaveBeenCalledTimes(1);
  });

  it('补发停止仍在途时，即使旧轮已结束也禁止发送新轮，直到补发收尾', async () => {
    let resolveRetry!: () => void;
    const stopRequest = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveRetry = resolve;
          }),
      );
    const { session } = createSession({ stopRequest });
    session.send({ conversationId: 1001, message: '第一轮' });
    const callbacks = mockOpenLive.mock.calls[0][1] as LiveCallbacks;
    await session.stop(1001);
    callbacks.onOpen?.();
    await Promise.resolve();
    expect(stopRequest).toHaveBeenCalledTimes(2);
    callbacks.onMessage({
      eventType: 'FINAL_RESULT',
      data: { success: true },
    } as never);
    expect(session.getState().isStopping).toBe(true);
    session.send({ conversationId: 1001, message: '补发未返回时不能发送' });
    expect(mockOpenLive).toHaveBeenCalledTimes(1);
    resolveRetry();
    await vi.waitFor(() => expect(session.getState().isStopping).toBe(false));
    session.send({ conversationId: 1001, message: '补发返回后正常发送' });
    expect(mockOpenLive).toHaveBeenCalledTimes(2);
  });

  it.each(['before', 'after'])(
    '仅在停止确认与无结果终态均已到达时显示停止（确认 %s 终态）',
    async (order) => {
      let resolveStop!: () => void;
      const stopRequest = vi.fn().mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            resolveStop = resolve;
          }),
      );
      const { session } = createSession({ stopRequest });
      session.send({ conversationId: 1001, message: '停止测试' });
      const callbacks = mockOpenLive.mock.calls[0][1] as LiveCallbacks;
      const pending = session.stop(1001);
      await Promise.resolve();
      if (order === 'before') {
        resolveStop();
        await pending;
      }
      callbacks.onMessage({
        eventType: 'FINAL_RESULT',
        requestId: 'req-stop',
        data: { success: null, error: null, outputText: '' },
      } as never);
      if (order === 'after') {
        resolveStop();
        await pending;
      }
      expect(session.store.getSnapshot().at(-1)?.status).toBe(
        MessageStatusEnum.Stopped,
      );
    },
  );

  it('未确认停止的空结果不臆造停止状态', () => {
    const { session } = createSession();
    session.send({ conversationId: 1001, message: '正常请求' });
    const callbacks = mockOpenLive.mock.calls[0][1] as LiveCallbacks;
    callbacks.onMessage({
      eventType: 'FINAL_RESULT',
      data: { success: null, error: null, outputText: '' },
    } as never);
    expect(session.store.getSnapshot().at(-1)?.status).toBe(
      MessageStatusEnum.Complete,
    );
  });

  it('stop：同毫秒点击停止阻止重复请求和新发送，终态后可以再发', async () => {
    const stopRequest = vi.fn().mockResolvedValue(undefined);
    const { session } = createSession({ stopRequest });
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '你好' });
    const pending = session.stop(1001);
    expect(session.stop(1001)).toBe(pending);
    session.send({ conversationId: 1001, message: '等待时不能发送' });
    await pending;
    expect(stopRequest).toHaveBeenCalledTimes(1);
    expect(mockOpenLive).toHaveBeenCalledTimes(1);
    expect(session.getState().isConversationActive).toBe(true);
    session.finalizeConversationTerminal(1001, TaskStatus.CANCEL);
    session.send({ conversationId: 1001, message: '再次提问' });
    expect(mockOpenLive).toHaveBeenCalledTimes(2);
  });

  it('stop：sub 恢复时不主动断流，不凭 HTTP 成功写 CANCEL', async () => {
    const abortSub = vi.fn();
    mockCreateSSE.mockReturnValue(abortSub);
    const applyTaskStatus = vi.fn();
    const { session } = createSession({
      stopRequest: vi.fn().mockResolvedValue(undefined),
      applyTaskStatus,
    });
    session.resumeConversationStream(1001, []);
    await session.stop(1001);
    expect(abortSub).not.toHaveBeenCalled();
    expect(applyTaskStatus).not.toHaveBeenCalled();
    expect(session.getState().isStopping).toBe(true);
    const callbacks = mockCreateSSE.mock.calls[0][0];
    callbacks.onMessage({
      eventType: 'FINAL_RESULT',
      data: { success: false, taskStatus: TaskStatus.CANCEL },
    });
    callbacks.onClose();
    expect(session.getState().isStopping).toBe(false);
    expect(applyTaskStatus).toHaveBeenCalledWith(1001, TaskStatus.CANCEL);
  });

  it('sub 恢复后发起新一轮时，旧 sub 的迟到 ERROR 不能终结新一轮', () => {
    const applyTaskStatus = vi.fn();
    const { session } = createSession({ applyTaskStatus });
    const abortSub = vi.fn();
    mockCreateSSE.mockReturnValue(abortSub);
    session.resumeConversationStream(1001, []);
    const oldSub = mockCreateSSE.mock.calls[0][0];
    session.send({ conversationId: 1001, message: '新一轮任务' });
    const live = mockOpenLive.mock.calls[0][1] as LiveCallbacks;
    live.onMessage(messageEvent('新任务的第一段', true, 'new-output'));
    const activeOutputId = session.runtime.getActiveOutputMessageId();
    expect(activeOutputId).not.toBe('');
    oldSub.onClose();
    expect(session.runtime.getActiveOutputMessageId()).toBe(activeOutputId);
    oldSub.onMessage({ eventType: ConversationEventTypeEnum.ERROR });
    expect(abortSub).toHaveBeenCalledTimes(1);
    expect(applyTaskStatus).not.toHaveBeenCalled();
    expect(session.getState().isConversationActive).toBe(true);
    expect(session.store.getSnapshot().at(-1)?.status).toBe(
      MessageStatusEnum.Complete,
    );
  });

  it('sub 接管后的旧 live 延迟关闭不清算仍在恢复的正文', () => {
    const { session } = createSession();
    session.send({ conversationId: 1001, message: '继续执行' });
    const live = mockOpenLive.mock.calls[0][1] as LiveCallbacks;
    live.onMessage(messageEvent('断线前的正文'));
    const before = session.store.getSnapshot();
    session.resumeConversationStream(1001, before);
    live.onClose();
    expect(session.store.getSnapshot()).toEqual(before);
    expect(mockSyncTerminal).not.toHaveBeenCalled();
    expect(session.store.getSnapshot()[1].text).toContain('断线前的正文');
  });

  it('stop：无 FINAL 自然关闭后查询终态解除等待，查询迟到不能影响新轮次', async () => {
    const { session } = createSession({
      stopRequest: vi.fn().mockResolvedValue(undefined),
    });
    mockOpenLive.mockReturnValue(vi.fn());
    mockSyncTerminal.mockResolvedValueOnce(TaskStatus.CANCEL);
    session.send({ conversationId: 1001, message: '提问' });
    await session.stop(1001);
    (mockOpenLive.mock.calls[0][1] as LiveCallbacks).onError();
    expect(session.getState().isStopping).toBe(true);
    (mockOpenLive.mock.calls[0][1] as LiveCallbacks).onClose();
    await Promise.resolve();
    await Promise.resolve();
    expect(session.getState().isStopping).toBe(false);
    let resolve!: (status: TaskStatus) => void;
    mockSyncTerminal.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    session.send({ conversationId: 1001, message: '下一轮' });
    (mockOpenLive.mock.calls[1][1] as LiveCallbacks).onClose();
    session.send({ conversationId: 1001, message: '最新轮' });
    await session.stop(1001);
    resolve(TaskStatus.CANCEL);
    await Promise.resolve();
    await Promise.resolve();
    expect(session.getState().isStopping).toBe(true);
  });

  it('stop：失败保留连接并释放停止锁，允许重试', async () => {
    const stopRequest = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(undefined);
    const { session } = createSession({ stopRequest });
    const abort = vi.fn();
    mockOpenLive.mockReturnValue(abort);
    session.send({ conversationId: 1001, message: '你好' });
    await expect(session.stop(1001)).rejects.toThrow('network');
    expect(session.getState().isStopping).toBe(false);
    expect(session.getState().isConversationActive).toBe(true);
    expect(abort).not.toHaveBeenCalled();
    await session.stop(1001);
    expect(stopRequest).toHaveBeenCalledTimes(2);
  });

  it('stop：旧停止请求在切会话后失败，不影响新会话停止状态', async () => {
    let rejectStop!: (error: Error) => void;
    const { session } = createSession({
      stopRequest: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<void>((_, reject) => {
              rejectStop = reject;
            }),
        )
        .mockResolvedValue(undefined),
    });
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '旧轮' });
    const oldStop = session.stop(1001);
    const caught = oldStop.catch(() => undefined);
    await Promise.resolve();
    session.resetForConversationSwitch();
    session.send({ conversationId: 1002, message: '新轮' });
    await session.stop(1002);
    rejectStop(new Error('old'));
    await caught;
    expect(session.getState().isStopping).toBe(true);
    expect(session.getState().currentConversationId).toBe(1002);
  });

  it('stop：任务终态后 setConversationActive 保活窗口机制随窗口一并移除——onClose 复位不再受 3s 约束', () => {
    const { session } = createSession();
    let liveOnClose: () => void = () => {};
    mockOpenLive.mockImplementation(
      (_params: unknown, callbacks: LiveCallbacks) => {
        liveOnClose = callbacks.onClose;
        return vi.fn();
      },
    );

    session.send({ conversationId: 1001, message: '你好' });
    // 发送同毫秒连接即被服务端关闭（异常结束最快路径）
    liveOnClose();

    expect(session.getState().isConversationActive).toBe(false);
  });

  it('disableConversationActive：仅清前端活跃态，不发送空 ID stop 请求', () => {
    const stopRequest = vi.fn().mockResolvedValue(undefined);
    const { session } = createSession({ stopRequest });
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '你好' });

    session.disableConversationActive();

    expect(session.getState().isConversationActive).toBe(false);
    expect(stopRequest).not.toHaveBeenCalled();
  });

  it('轮询/sub 确认终态：完整收敛 Loading 占位、执行中工具与会话活跃态', () => {
    const applyTaskStatus = vi.fn();
    const { session } = createSession({ applyTaskStatus });
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '继续执行' });
    const assistant = session.store.getSnapshot()[1];
    session.store.patchMessage(assistant.id, {
      processingList: [
        {
          executeId: 'tool-running',
          status: 'EXECUTING',
        } as never,
      ],
    });

    session.finalizeConversationTerminal(1001, TaskStatus.COMPLETE);

    const finalized = session.store.getSnapshot()[1];
    expect(finalized.status).toBe(MessageStatusEnum.Complete);
    expect(finalized.thinkingFinished).toBe(true);
    expect(finalized.processingList?.[0].status).toBe('FINISHED');
    expect(session.getState()).toMatchObject({
      isConversationActive: false,
      isAwaitingChatTerminal: false,
    });
    expect(applyTaskStatus).toHaveBeenCalledWith(1001, TaskStatus.COMPLETE);
  });

  it('切换会话：中断 live/sub 并清空上一会话状态，避免空 Loading 跨会话残留', () => {
    const { session } = createSession();
    const abortLive = vi.fn();
    mockOpenLive.mockReturnValue(abortLive);
    session.send({ conversationId: 1001, message: '上一会话' });

    session.resetForConversationSwitch();

    expect(abortLive).toHaveBeenCalledTimes(1);
    expect(session.store.getSnapshot()).toEqual([]);
    expect(session.getState()).toEqual({
      isStopping: false,
      isConversationActive: false,
      isAwaitingChatTerminal: false,
      currentRequestId: '',
      currentConversationId: null,
    });
  });

  it('R3 load：详情加载整体替换并保留乐观尾，过期返回丢弃', async () => {
    const loadRequest = vi
      .fn()
      .mockResolvedValue({ data: { id: 1001, messageList: [persisted] } });
    const { session } = createSession({ loadRequest });
    // 先有本地乐观轮次
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '本地' });

    const data = await session.load(1001);

    expect(loadRequest).toHaveBeenCalledWith(1001);
    expect(data?.id).toBe(1001);
    // 乐观 user/assistant 保留在尾部，persisted 在前
    const messages = session.store.getSnapshot();
    expect(messages[0].id).toBe('persisted-1');
    expect(messages.some((message) => message.text === '本地')).toBe(true);

    // 过期丢弃：慢请求挂起期间发起了新会话的 load（currentConversationId 已切换）
    let resolveLate: (value: unknown) => void;
    loadRequest.mockReturnValue(
      new Promise((resolve) => {
        resolveLate = resolve;
      }),
    );
    const late = session.load(1001);
    loadRequest.mockResolvedValue({ data: { id: 2002, messageList: [] } });
    void session.load(2002); // 同步置 currentConversationId = 2002
    resolveLate!({ data: { id: 1001, messageList: [] } });
    expect(await late).toBeUndefined();
  });

  it('历史详情与轮询快照统一经过 hydrate 后再写入 store', async () => {
    const hydrateHistoryMessages = vi.fn((messages: any[]) =>
      messages.map((message) => ({ ...message, hydrated: true })),
    );
    const loadRequest = vi
      .fn()
      .mockResolvedValue({ data: { id: 1001, messageList: [persisted] } });
    const { session } = createSession({
      loadRequest,
      hydrateHistoryMessages,
    });

    const loaded = await session.load(1001);
    expect((loaded?.messageList?.[0] as any).hydrated).toBe(true);
    expect((session.store.getSnapshot()[0] as any).hydrated).toBe(true);

    session.applySnapshot(1001, [{ ...persisted, id: 'persisted-2' } as never]);
    expect(hydrateHistoryMessages).toHaveBeenCalledTimes(2);
    expect(
      (
        session.store
          .getSnapshot()
          .find((item) => item.id === 'persisted-2') as any
      ).hydrated,
    ).toBe(true);
  });

  it('R3 applySnapshot：会话门禁——不匹配的快照丢弃', () => {
    const { session } = createSession();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '你好' });
    const before = session.store.getSnapshot();

    session.applySnapshot(9999, [{ id: 'other', text: '别家会话' } as never]);

    expect(session.store.getSnapshot()).toBe(before);

    session.applySnapshot(1001, [{ id: 's1', text: '本会话快照' } as never]);
    expect(session.store.getSnapshot().length).toBeGreaterThan(before.length);
  });

  it('R3 resume：sub 订阅追加 assistant 占位并共用事件投影', () => {
    const { session } = createSession();
    const abort = vi.fn();
    mockCreateSSE.mockReturnValue(abort);

    session.resumeConversationStream(1001, [], undefined, 'test');

    // resumeController 直用 createSSEConnection 建立 sub 流
    expect(mockCreateSSE).toHaveBeenCalledTimes(1);
    expect(mockCreateSSE.mock.calls[0][0].url).toContain('/sub/1001');
    // 开流不清空现有显示；首个有效 chunk 才创建占位并投影。
    const messages = session.store.getSnapshot();
    expect(messages).toHaveLength(0);

    // sub chunk 投影进占位（与 live 共用 applyStreamEvent）
    const resumeCallbacks = mockCreateSSE.mock.calls[0][0];
    resumeCallbacks.onMessage(messageEvent('恢复'));

    expect(session.store.getSnapshot()[0].text).toBe('恢复');
    expect(session.getState().currentRequestId).toBe('req-1');

    resumeCallbacks.onClose();
    expect(mockCreateSSE).toHaveBeenCalledTimes(1);
  });

  it('跨端新 user 后收到旧轮 FINAL_RESULT，不能复制旧回答或把新轮标为完成', () => {
    const applyTaskStatus = vi.fn();
    const { session } = createSession({ applyTaskStatus });
    mockCreateSSE.mockReturnValue(vi.fn());
    const history = [
      {
        id: 'old-user',
        role: AssistantRoleEnum.USER,
        time: '2026-10-08T13:34:53Z',
      },
      {
        id: 'old-answer',
        role: AssistantRoleEnum.ASSISTANT,
        text: '旧回答',
        time: '2026-10-08T13:35:02Z',
      },
      {
        id: 'mobile-user',
        role: AssistantRoleEnum.USER,
        text: '你来确认',
        time: '2026-10-08T13:35:12Z',
      },
    ] as MessageInfo[];
    session.resumeConversationStream(1695407, history);
    const { onMessage } = mockCreateSSE.mock.calls[0][0];
    onMessage({
      eventType: ConversationEventTypeEnum.FINAL_RESULT,
      requestId: 'old-run',
      completed: true,
      data: {
        success: true,
        outputText: '旧回答',
        endTime: Date.parse('2026-10-08T13:35:02Z'),
      },
    });
    expect(session.store.getSnapshot()).toEqual(history);
    expect(applyTaskStatus).not.toHaveBeenCalled();
    expect(session.getState().currentRequestId).not.toBe('old-run');
    onMessage({ ...messageEvent('本轮新回答'), requestId: 'new-run' });
    onMessage({
      eventType: ConversationEventTypeEnum.FINAL_RESULT,
      requestId: 'new-run',
      completed: true,
      data: {
        success: true,
        outputText: '本轮新回答',
        endTime: Date.parse('2026-10-08T13:38:57Z'),
      },
    });
    expect(session.store.getSnapshot()[3].text).toBe('本轮新回答');
    expect(applyTaskStatus).toHaveBeenCalledWith(1695407, TaskStatus.COMPLETE);
  });

  it('R3 resume：sub FINAL_RESULT 统一清算半途快照、恢复占位与执行中工具', () => {
    const applyTaskStatus = vi.fn();
    const { session } = createSession({ applyTaskStatus });
    mockCreateSSE.mockReturnValue(vi.fn());

    const history = [
      { id: 'resume-user', role: AssistantRoleEnum.USER },
      {
        id: 'resume-history',
        role: AssistantRoleEnum.ASSISTANT,
        status: MessageStatusEnum.Loading,
        thinkingFinished: false,
        text: '恢复前的分析。',
      },
    ] as MessageInfo[];
    session.resumeConversationStream(1001, history, undefined, 'test-terminal');
    const resumeCallbacks = mockCreateSSE.mock.calls[0][0];
    resumeCallbacks.onMessage(messageEvent('恢复中的正文'));
    const assistant = session.store.getSnapshot()[2];
    session.store.patchMessage(String(assistant.id), {
      processingList: [
        { executeId: 'resume-tool', status: 'EXECUTING' } as never,
      ],
    });

    resumeCallbacks.onMessage({
      eventType: ConversationEventTypeEnum.FINAL_RESULT,
      data: {
        success: true,
        outputText: '恢复完成',
        componentExecuteResults: [],
      },
    } as ConversationChatResponse);

    expect(session.store.getSnapshot()[1]).toMatchObject({
      status: MessageStatusEnum.Complete,
      thinkingFinished: true,
    });
    const finalized = session.store.getSnapshot()[2];
    expect(finalized.status).toBe(MessageStatusEnum.Complete);
    expect(finalized.processingList?.[0].status).toBe('FINISHED');
    expect(applyTaskStatus).toHaveBeenCalledWith(1001, TaskStatus.COMPLETE);
  });
});

describe('conversationRuntimeSession R6 收口', () => {
  const createSessionWith = (
    extraConfig: Partial<
      Parameters<typeof createConversationRuntimeSession>[0]
    > = {},
  ) => {
    const dispatched: unknown[] = [];
    const appliedStatuses: Array<[unknown, unknown]> = [];
    const session = createConversationRuntimeSession({
      adapters: {
        renderProcessingBlock: vi.fn(() => 'block'),
        reconcileFinalMessage: vi.fn((message) => message),
      },
      effectsAdapter: {
        dispatch: (effect: unknown) => {
          dispatched.push(effect);
        },
      } as never,
      ...extraConfig,
      applyTaskStatus: (id, status) => {
        appliedStatuses.push([id, status]);
        extraConfig.applyTaskStatus?.(id, status);
      },
    });
    return { session, dispatched, appliedStatuses };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockSyncTerminal.mockResolvedValue(undefined);
  });

  it('isSync=false：不发乐观「执行中」标记', () => {
    const { session, dispatched } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({
      conversationId: 1001,
      message: 'x',
      topicGate: { isSync: false },
    });
    expect(
      dispatched.filter(
        (e) =>
          (e as { type: string; status?: string }).type ===
          'recent.status.patch',
      ),
    ).toEqual([]);
  });

  it('ERROR 事件：taskStatus 经 applyTaskStatus 写回', () => {
    const { session, appliedStatuses } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: 'x' });
    const callbacks = mockOpenLive.mock.calls[0][1];
    callbacks.onMessage({ eventType: 'ERROR' } as never);
    expect(appliedStatuses).toContainEqual([1001, 'FAILED']);
  });

  it.each(['', '此前已输出的回答'])(
    'Java ERROR completed/data:null 合同：保留正文 %s，close 不覆盖 FAILED',
    async (body) => {
      const { session, appliedStatuses } = createSessionWith();
      mockOpenLive.mockReturnValue(vi.fn());
      mockSyncTerminal.mockResolvedValue(TaskStatus.COMPLETE);
      session.send({ conversationId: 1001, message: '错误合同验收' });
      const callbacks = mockOpenLive.mock.calls[0][1] as LiveCallbacks;
      if (body) callbacks.onMessage(messageEvent(body));
      const error =
        'Agent execution failed. Please retry or contact the administrator.';
      callbacks.onMessage({
        requestId: 'req-failed',
        eventType: 'ERROR',
        completed: true,
        error,
        data: null,
      } as never);
      callbacks.onClose();
      await Promise.resolve();
      expect(appliedStatuses).toEqual([[1001, TaskStatus.FAILED]]);
      expect(mockSyncTerminal).not.toHaveBeenCalled();
      expect(session.getState()).toMatchObject({
        isConversationActive: false,
        isAwaitingChatTerminal: false,
      });
      const message = session.store.getSnapshot().at(-1);
      expect(message?.status).toBe(MessageStatusEnum.Error);
      expect(message?.text).toBe(body ? `${body}\n\n${error}` : error);
      expect(message?.requestId).toBe('req-failed');
    },
  );

  it('FINAL 冲突文案：dispatch conflict.confirmStop；成功终态：写回 taskStatus', () => {
    const { session, dispatched, appliedStatuses } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: 'x' });
    const callbacks = mockOpenLive.mock.calls[0][1];

    callbacks.onMessage({
      eventType: 'FINAL_RESULT',
      error: 'Agent正在执行任务，请等待当前任务完成后再发送新请求',
    } as never);
    expect(dispatched).toContainEqual({
      type: 'conflict.confirmStop',
      conversationId: 1001,
    });

    callbacks.onMessage({
      eventType: 'FINAL_RESULT',
      data: {
        success: true,
        outputText: 'ok',
        error: '',
        componentExecuteResults: [],
      },
    } as never);
    expect(appliedStatuses.length).toBeGreaterThan(0);
  });

  it('onError 不写 FAILED，失败只认协议事件或查询终态', () => {
    const { session, appliedStatuses } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: 'x' });
    const callbacks = mockOpenLive.mock.calls[0][1];
    callbacks.onError();
    expect(appliedStatuses).toEqual([]);
  });

  it('参数面：modelId/agentMode/skillIds 透传请求体', () => {
    const { session } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({
      conversationId: 1001,
      message: 'x',
      modelId: 7,
      agentMode: 'yolo',
      skillIds: [3, 5],
    });
    const params = mockOpenLive.mock.calls.at(-1)![0];
    expect(params.modelId).toBe(7);
    expect(params.agentMode).toBe('yolo');
    expect(params.skillIds).toEqual([3, 5]);
  });

  // ── topic.update（bug2382：会话名自动更新）──
  // 旧实现挂在 FINAL 分支且要求 FINAL 为首事件，正常流式必为 false，
  // /api/agent/conversation/update 永不触发；现为对齐旧线的「首事件即更名」。
  const topicUpdateDispatches = (dispatched: unknown[]) =>
    dispatched.filter((e) => (e as { type: string }).type === 'topic.update');
  const currentInfo = { id: 1001, topicUpdated: 0 } as never;

  it('topic.update：连接首个事件即分发（MESSAGE 打头，非 FINAL）', () => {
    const { session, dispatched } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({
      conversationId: 1001,
      message: '帮我起个名字',
      currentInfo,
    });
    const callbacks = mockOpenLive.mock.calls[0][1];

    callbacks.onMessage(messageEvent('正在思考'));
    callbacks.onMessage(messageEvent(' 答案'));
    callbacks.onClose();

    expect(topicUpdateDispatches(dispatched)).toEqual([
      {
        type: 'topic.update',
        conversationId: 1001,
        firstMessage: '帮我起个名字',
        currentInfo,
      },
    ]);
  });

  it('topic.update：单连接只分发一次（多事件不重复）', () => {
    const { session, dispatched } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({
      conversationId: 1001,
      message: 'x',
      currentInfo,
    });
    const callbacks = mockOpenLive.mock.calls[0][1];

    callbacks.onMessage(messageEvent('a'));
    callbacks.onMessage(messageEvent('b'));
    callbacks.onMessage(messageEvent('c'));

    expect(topicUpdateDispatches(dispatched)).toHaveLength(1);
  });

  it('topic.update：已命名会话（topicUpdated===1 且有名字）不分发', () => {
    const { session, dispatched } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({
      conversationId: 1001,
      message: 'x',
      currentInfo: { id: 1001, topicUpdated: 1, topic: '已有名字' } as never,
    });
    const callbacks = mockOpenLive.mock.calls[0][1];
    callbacks.onMessage(messageEvent('a'));
    expect(topicUpdateDispatches(dispatched)).toEqual([]);
  });

  it('topic.update：预置无名会话（topicUpdated===1 且空 topic）仍分发（bug2382 回归：/api/project/create 预建会话形态）', () => {
    const { session, dispatched } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({
      conversationId: 1001,
      message: '第一句话',
      currentInfo: { id: 1001, topicUpdated: 1, topic: '' } as never,
    });
    const callbacks = mockOpenLive.mock.calls[0][1];
    callbacks.onMessage(messageEvent('a'));
    expect(topicUpdateDispatches(dispatched)).toHaveLength(1);
    expect(topicUpdateDispatches(dispatched)[0]).toMatchObject({
      type: 'topic.update',
      firstMessage: '第一句话',
    });
  });

  it('topic.update：隔离入口（isSync=false）不分发', () => {
    const { session, dispatched } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({
      conversationId: 1001,
      message: 'x',
      currentInfo,
      topicGate: { isSync: false },
    });
    const callbacks = mockOpenLive.mock.calls[0][1];
    callbacks.onMessage(messageEvent('a'));
    expect(topicUpdateDispatches(dispatched)).toEqual([]);
  });

  it('topic.update：无快照（currentInfo 缺失）不分发，且不阻断后续事件投影', () => {
    const { session, dispatched } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: 'x' });
    const callbacks = mockOpenLive.mock.calls[0][1];
    callbacks.onMessage(messageEvent('a'));
    expect(topicUpdateDispatches(dispatched)).toEqual([]);
    // 事件投影不受影响（占位消息收到文本）
    expect(session.store.getSnapshot()[1].text).toBe('a');
  });
});

describe('conversationRuntimeSession 关键业务场景（T03/T04/T06）', () => {
  const createSessionWith = () => {
    const dispatched: unknown[] = [];
    const session = createConversationRuntimeSession({
      adapters: {
        renderProcessingBlock: vi.fn(() => 'block'),
        reconcileFinalMessage: vi.fn((message) => message),
      },
      effectsAdapter: {
        dispatch: (effect: unknown) => {
          dispatched.push(effect);
        },
      } as never,
    });
    return { session, dispatched };
  };
  const getCallbacks = (n = -1) =>
    mockOpenLive.mock.calls.at(n)![1] as {
      onMessage: (res: ConversationChatResponse) => void;
      onClose: () => void;
      onError: () => void;
    };

  beforeEach(() => {
    vi.clearAllMocks();
    mockSyncTerminal.mockResolvedValue(undefined);
  });

  it('T03 多 assistant 输出（真实形态：首段 unfinished，后续新 id + finished 插行）', () => {
    const { session } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '多段' });
    const placeholderId = session.store.getSnapshot()[1].id;

    // 首段：未结束，累积进占位（对齐旧线「工作流多段」输入形态）
    getCallbacks().onMessage(messageEvent('第一段', false, 'out-1'));
    // 第二段：新 id + finished → 插入新行（replaceCount=0，占位保留）
    getCallbacks().onMessage(messageEvent(' 第二段', true, 'out-2'));

    const messages = session.store.getSnapshot();
    // user + 占位 + 新插入行
    expect(messages).toHaveLength(3);
    // 占位仍在且持有首段文本
    expect(messages.some((m) => m.id === placeholderId)).toBe(true);
    // 新行使用后端 id
    expect(messages.some((m) => m.id === 'out-2')).toBe(true);
    const inserted = messages.find((m) => m.id === 'out-2');
    expect(inserted?.text).toBe('第一段 第二段');
  });

  it('T04 工具调用：PROCESSING 写入 processingList，同 executeId 更新不重复', () => {
    const { session } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '调工具' });

    const toolEvent = (status: string) =>
      ({
        requestId: 'req-t04',
        eventType: ConversationEventTypeEnum.PROCESSING,
        data: {
          type: 'ToolCall',
          name: 'search',
          executeId: 'exec-t04',
          status,
          result: { executeId: 'exec-t04' },
        },
      } as ConversationChatResponse);

    getCallbacks().onMessage(toolEvent('EXECUTING'));
    getCallbacks().onMessage(toolEvent('FINISHED'));

    const assistant = session.store.getSnapshot()[1];
    expect(assistant.processingList).toHaveLength(1); // 同 id 更新非追加
    expect(assistant.processingList?.[0].status).toBe('FINISHED');
  });

  it('T06 网络 reject 后 onClose 保留消息，恢复只打开 GET 订阅而不重发任务', async () => {
    const { session } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: 'x' });
    const callbacks = getCallbacks();
    callbacks.onMessage({
      eventType: ConversationEventTypeEnum.PROCESSING,
      data: {
        type: 'ToolCall',
        executeId: 'running-tool',
        status: 'EXECUTING',
        result: { executeId: 'running-tool' },
      },
    } as ConversationChatResponse);
    callbacks.onMessage(messageEvent('已经收到的正文'));
    const before = session.store.getSnapshot();

    callbacks.onError();
    callbacks.onClose();
    await Promise.resolve();

    expect(session.store.getSnapshot()).toEqual(before);
    expect(session.store.getSnapshot()[1].processingList?.[0].status).toBe(
      'EXECUTING',
    );
    expect(session.store.getSnapshot()[1].text).toContain('已经收到的正文');
    expect(session.getState().isAwaitingChatTerminal).toBe(false);
    session.resumeConversationStream(1001, session.store.getSnapshot());
    expect(mockCreateSSE).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'GET',
        url: '/api/agent/conversation/chat/sub/1001',
      }),
    );
    expect(mockOpenLive).toHaveBeenCalledTimes(1);
    const resumed = mockCreateSSE.mock.calls[0][0];
    resumed.onMessage({ eventType: ConversationEventTypeEnum.HEART_BEAT });
    resumed.onClose();
    expect(session.store.getSnapshot()).toEqual(before);
    session.finalizeConversationTerminal(1001, TaskStatus.COMPLETE);
    expect(session.store.getSnapshot()[1].text).toContain('已经收到的正文');
  });

  it('T04 页面组件：PROCESSING Page dispatch preview.page.open（资源路由）', () => {
    const { session, dispatched } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '页面' });

    getCallbacks().onMessage({
      requestId: 'req-page',
      eventType: ConversationEventTypeEnum.PROCESSING,
      data: {
        type: 'Page',
        status: 'EXECUTING',
        executeId: 'exec-page',
        result: {
          executeId: 'exec-page',
          input: { uri: '/chart', method: 'get', arguments: { a: 1 } },
        },
      },
    } as ConversationChatResponse);

    expect(dispatched).toContainEqual({
      type: 'preview.page.open',
      preview: expect.objectContaining({
        executeId: 'exec-page',
        uri: '/chart',
      }),
    });
  });
});

describe('conversationRuntimeSession 文件树刷新信号生产者（V2 目录不刷新回归）', () => {
  const createSessionWith = () => {
    const dispatched: unknown[] = [];
    const session = createConversationRuntimeSession({
      adapters: {
        renderProcessingBlock: vi.fn(() => 'block'),
        reconcileFinalMessage: vi.fn((message) => message),
      },
      effectsAdapter: {
        dispatch: (effect: unknown) => {
          dispatched.push(effect);
        },
      } as never,
    });
    return { session, dispatched };
  };
  const getCallbacks = (n = -1) =>
    mockOpenLive.mock.calls.at(n)![1] as {
      onMessage: (res: ConversationChatResponse) => void;
      onClose: () => void;
      onError: () => void;
    };
  const fileRefreshDispatches = (dispatched: unknown[]) =>
    dispatched.filter(
      (e) => (e as { type: string }).type === 'preview.file.refresh',
    );
  const settleDispatches = (dispatched: unknown[]) =>
    dispatched.filter(
      (e) => (e as { type: string }).type === 'taskResult.settle',
    );

  beforeEach(() => {
    vi.clearAllMocks();
    mockSyncTerminal.mockResolvedValue(undefined);
  });

  it.each([
    { name: 'search', status: 'EXECUTING', result: {}, refresh: false },
    { name: 'search', status: 'FINISHED', result: {}, refresh: false },
    {
      name: '读取文件',
      status: 'FINISHED',
      result: { kind: 'read' },
      refresh: false,
    },
    {
      name: '写入文件',
      status: 'EXECUTING',
      result: { kind: 'write' },
      refresh: false,
    },
    {
      name: '写入文件',
      status: 'FINISHED',
      result: { kind: 'write' },
      refresh: true,
    },
    {
      name: '编辑文件',
      status: 'FINISHED',
      result: { kind: 'edit' },
      refresh: true,
    },
    {
      name: '终端',
      status: 'FINISHED',
      // 终端字符串不推断文件修改；上游 9f2a2120c 仅允许显式 edit/write/diff。
      result: { kind: 'execute', input: { command: 'echo done > output.txt' } },
      refresh: false,
    },
    {
      name: '终端',
      status: 'FINISHED',
      result: { kind: 'execute', input: { command: 'pwd' } },
      refresh: false,
    },
    { name: 'apply_patch', status: 'FINISHED', result: {}, refresh: true },
    {
      name: '删除文件',
      status: 'FINISHED',
      result: { kind: 'delete' },
      refresh: true,
      scope: 'tree' as const,
    },
  ])(
    'PROCESSING ToolCall 按完成后的文件变更刷新：$name/$status/$refresh',
    ({ name, status, result, refresh, scope }) => {
      const { session, dispatched } = createSessionWith();
      mockOpenLive.mockReturnValue(vi.fn());
      session.send({ conversationId: 1001, message: '调工具' });

      getCallbacks().onMessage({
        requestId: 'req-tool',
        eventType: ConversationEventTypeEnum.PROCESSING,
        data: {
          type: 'ToolCall',
          name,
          executeId: 'exec-1',
          status,
          result,
        },
      } as ConversationChatResponse);

      expect(fileRefreshDispatches(dispatched)).toEqual(
        refresh
          ? [
              {
                type: 'preview.file.refresh',
                conversationId: 1001,
                mode: 'throttled',
                scope: scope ?? 'content',
                paths: [],
              },
            ]
          : [],
      );
    },
  );

  it('PROCESSING 非改文件的 ToolCall 不发文件树刷新', () => {
    const { session, dispatched } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '搜索' });

    getCallbacks().onMessage({
      requestId: 'req-search',
      eventType: ConversationEventTypeEnum.PROCESSING,
      data: {
        type: 'ToolCall',
        name: 'search',
        executeId: 'exec-search',
        status: 'EXECUTING',
        result: {},
      },
    } as ConversationChatResponse);

    expect(fileRefreshDispatches(dispatched)).toEqual([]);
  });

  it('PROCESSING 非 ToolCall（Page）不发文件树刷新', () => {
    const { session, dispatched } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({ conversationId: 1001, message: '页面' });

    getCallbacks().onMessage({
      requestId: 'req-page',
      eventType: ConversationEventTypeEnum.PROCESSING,
      data: {
        type: 'Page',
        status: 'EXECUTING',
        executeId: 'exec-page',
        result: { executeId: 'exec-page', input: { uri: '/chart' } },
      },
    } as ConversationChatResponse);

    expect(fileRefreshDispatches(dispatched)).toEqual([]);
  });

  it('FINAL_RESULT + TaskAgent：dispatch taskResult.settle（task-result 文件原始终路径）', () => {
    const { session, dispatched } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({
      conversationId: 1001,
      message: '生成文件',
      currentInfo: {
        id: 1001,
        agent: { type: 'TaskAgent', enableVersionControl: 1 },
      } as never,
    });

    getCallbacks().onMessage({
      requestId: 'req-final',
      eventType: ConversationEventTypeEnum.FINAL_RESULT,
      data: {
        success: true,
        outputText:
          '<task-result><description>报告</description><file>/home/user/1001/docs/report.md</file></task-result>',
        error: '',
        componentExecuteResults: [],
      },
    } as ConversationChatResponse);

    expect(settleDispatches(dispatched)).toEqual([
      {
        type: 'taskResult.settle',
        conversationId: 1001,
        taskResult: {
          hasTaskResult: true,
          file: '/home/user/1001/docs/report.md',
        },
        enableVersionControl: true,
      },
    ]);
  });

  it('FINAL_RESULT + 非 TaskAgent 普通智能体：也发 taskResult.settle（a73c39f86f 起问答型以外均收尾刷文件树）', () => {
    const { session, dispatched } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({
      conversationId: 1001,
      message: '普通对话',
      currentInfo: { id: 1001, agent: { type: 'Chat' } } as never,
    });

    getCallbacks().onMessage({
      requestId: 'req-final',
      eventType: ConversationEventTypeEnum.FINAL_RESULT,
      data: {
        success: true,
        outputText: '答',
        error: '',
        componentExecuteResults: [],
      },
    } as ConversationChatResponse);

    expect(settleDispatches(dispatched)).toEqual([
      {
        type: 'taskResult.settle',
        conversationId: 1001,
        enableVersionControl: false,
        taskResult: { hasTaskResult: false },
      },
    ]);
  });

  it('FINAL_RESULT + 问答型 ChatBot：不发 taskResult.settle（问答无文件产出）', () => {
    const { session, dispatched } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({
      conversationId: 1001,
      message: '问答',
      currentInfo: { id: 1001, agent: { type: 'ChatBot' } } as never,
    });

    getCallbacks().onMessage({
      requestId: 'req-final',
      eventType: ConversationEventTypeEnum.FINAL_RESULT,
      data: {
        success: true,
        outputText: '答',
        error: '',
        componentExecuteResults: [],
      },
    } as ConversationChatResponse);

    expect(settleDispatches(dispatched)).toEqual([]);
  });

  it('FINAL_RESULT 无 task-result：settle 携带 hasTaskResult=false（消费端走兜底 trigger）', () => {
    const { session, dispatched } = createSessionWith();
    mockOpenLive.mockReturnValue(vi.fn());
    session.send({
      conversationId: 1001,
      message: '无产物任务',
      currentInfo: {
        id: 1001,
        agent: { type: 'TaskAgent' },
      } as never,
    });

    getCallbacks().onMessage({
      requestId: 'req-final',
      eventType: ConversationEventTypeEnum.FINAL_RESULT,
      data: {
        success: true,
        outputText: '完成',
        error: '',
        componentExecuteResults: [],
      },
    } as ConversationChatResponse);

    expect(settleDispatches(dispatched)).toEqual([
      {
        type: 'taskResult.settle',
        conversationId: 1001,
        taskResult: { hasTaskResult: false },
        enableVersionControl: false,
      },
    ]);
  });
});
