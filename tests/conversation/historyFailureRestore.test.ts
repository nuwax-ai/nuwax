import { hydrateMcpAskInteractionsInMessageList } from '@/components/business-component/AgentIntervention/utils/mcpAskHydrateMessage';
import { hydrateHistoryFailureStatus } from '@/features/conversation/domain/historyFailureStatus';
import { projectConversation } from '@/features/conversation/presentation-v2';
import { AssistantRoleEnum } from '@/types/enums/agent';
import { MessageStatusEnum } from '@/types/enums/common';
import type { MessageInfo } from '@/types/interfaces/conversationInfo';
import { describe, expect, it } from 'vitest';

const LIMIT_ERROR =
  '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';

const msg = (
  overrides: Partial<MessageInfo> & {
    id: string;
    role: AssistantRoleEnum;
  },
): MessageInfo =>
  ({
    text: '',
    time: '2026-12-21 10:00:00',
    componentExecutedList: [],
    messageType: 'ASSISTANT',
    index: 0,
    tenantId: 1,
    senderType: 'User',
    senderId: 'u1',
    userId: 1,
    agentId: 1,
    ...overrides,
  } as MessageInfo);

const processTag = (executeId: string) =>
  `\n\n<div><markdown-custom-process executeId="${executeId}" type="Mcp" status="FINISHED" name="查资料"></markdown-custom-process></div>\n\n`;

describe('历史失败轮状态恢复', () => {
  it('finished=true + finishReason=ERROR 恢复 Error，并保留已生成内容与错误原因', () => {
    const history = [
      msg({ id: 'u1', role: AssistantRoleEnum.USER, text: '任务' }),
      msg({
        id: 'a1',
        role: AssistantRoleEnum.ASSISTANT,
        text: '已生成的回答',
        finished: true,
        finishReason: 'ERROR',
        errorMessage: LIMIT_ERROR,
      }),
    ];

    const hydrated = hydrateHistoryFailureStatus(history);
    expect(hydrated[1].status).toBe(MessageStatusEnum.Error);
    expect(hydrated[1].text).toBe(`已生成的回答\n\n${LIMIT_ERROR}`);
    expect(hydrated[1].finalResult?.error).toBe(LIMIT_ERROR);
    expect(hydrated[1].text).toContain('已生成的回答');

    const turn = projectConversation(hydrated).turns[0];
    expect(turn.running).toBe(false);
    expect(turn.terminalStatus).toBe('error');
    expect(turn.finalAnswer.text).toContain('已生成的回答');
    expect(turn.finalAnswer.text).toContain(LIMIT_ERROR);
  });

  it('经 hydrateMcpAskInteractionsInMessageList 的历史加载入口同样恢复失败状态', () => {
    const hydrated = hydrateMcpAskInteractionsInMessageList([
      msg({
        id: 'a1',
        role: AssistantRoleEnum.ASSISTANT,
        text: '部分输出',
        finished: true,
        finishReason: 'error',
        errorMessage: '模型输出达到上限',
      }),
    ]);
    expect(hydrated[0].status).toBe(MessageStatusEnum.Error);
    expect(hydrated[0].text).toBe('部分输出\n\n模型输出达到上限');
  });

  it('成功轮、取消轮与未知 finishReason 不被误判为失败', () => {
    const success = msg({
      id: 'a-success',
      role: AssistantRoleEnum.ASSISTANT,
      text: '完成',
      finished: true,
    });
    const cancelled = msg({
      id: 'a-cancel',
      role: AssistantRoleEnum.ASSISTANT,
      text: '已停止',
      finished: true,
      finishReason: 'CANCELLED',
    });
    const unknown = msg({
      id: 'a-unknown',
      role: AssistantRoleEnum.ASSISTANT,
      text: '完成',
      finished: true,
      finishReason: 'STOP',
    });
    const list = [success, cancelled, unknown];
    const hydrated = hydrateHistoryFailureStatus(list);
    expect(hydrated).toBe(list);
    expect(hydrated.every((message) => message.status === undefined)).toBe(
      true,
    );
    expect(projectConversation(hydrated).turns[0].terminalStatus).not.toBe(
      'error',
    );
  });

  it('已有实时 status 的消息不被历史补丁覆盖', () => {
    const live = msg({
      id: 'a-live',
      role: AssistantRoleEnum.ASSISTANT,
      text: '实时消息',
      status: MessageStatusEnum.Complete,
      finishReason: 'ERROR',
    });
    expect(hydrateHistoryFailureStatus([live])[0]).toBe(live);
  });

  it('带工具过程标签的历史失败轮，最终回答仍保留过程说明与已生成内容', () => {
    const text = `先说明计划${processTag('e1')}最终生成的回答`;
    const hydrated = hydrateHistoryFailureStatus([
      msg({ id: 'u1', role: AssistantRoleEnum.USER, text: '任务' }),
      msg({
        id: 'a1',
        role: AssistantRoleEnum.ASSISTANT,
        text,
        finished: true,
        finishReason: 'ERROR',
        errorMessage: LIMIT_ERROR,
      }),
    ]);
    const turn = projectConversation(hydrated).turns[0];
    expect(turn.terminalStatus).toBe('error');
    expect(turn.finalAnswer.text).toContain('先说明计划');
    expect(turn.finalAnswer.text).toContain('最终生成的回答');
    expect(turn.finalAnswer.text).toContain(LIMIT_ERROR);
    // 历史失败轮没有可用的起止时间，不应覆盖按工具记录估算的耗时来源。
    expect(turn.metrics.elapsedSource).not.toBe('finalResult');
  });

  it('无已生成正文时历史恢复用错误原因作为展示正文，不产生重复文案', () => {
    const hydrated = hydrateHistoryFailureStatus([
      msg({
        id: 'a-empty',
        role: AssistantRoleEnum.ASSISTANT,
        text: '',
        finished: true,
        finishReason: 'ERROR',
        errorMessage: LIMIT_ERROR,
      }),
    ]);
    expect(hydrated[0].status).toBe(MessageStatusEnum.Error);
    expect(hydrated[0].text).toBe(`\`\`\`\n${LIMIT_ERROR}\n\`\`\``);
    expect(hydrated[0].finalResult?.outputText).toBe(
      `\`\`\`\n${LIMIT_ERROR}\n\`\`\``,
    );
  });
});
