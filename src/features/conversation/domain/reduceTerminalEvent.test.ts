import {
  AssistantRoleEnum,
  ConversationEventTypeEnum,
  MessageTypeEnum,
  TaskStatus,
} from '@/types/enums/agent';
import { MessageStatusEnum } from '@/types/enums/common';
import type {
  ConversationChatResponse,
  ConversationFinalResult,
  MessageInfo,
} from '@/types/interfaces/conversationInfo';
import { describe, expect, it } from 'vitest';
import { reduceTerminalEvent } from './reduceTerminalEvent';

/**
 * 回归背景：reconciler 会把只在 finalResult.componentExecuteResults 里的补投
 * 结果以 markdown-custom-process 块追加进 text（真实现见
 * reconcileFinalMessageState → getCustomBlock）。这里用同形 stub 表达该契约，
 * 避免单测耦合 AgentIntervention 依赖链。
 */
const appendedBlock =
  '<div><markdown-custom-process executeId="exec-backfill-1" type="ToolCall" status="3"></markdown-custom-process></div>';

const stubReconciler = (message: MessageInfo) => ({
  ...message,
  text: `${message.text || ''}${appendedBlock}`,
});

function finalResultEvent(): ConversationChatResponse {
  const finalResult: ConversationFinalResult = {
    success: true,
    outputText: '回答正文',
    completionTokens: 1,
    promptTokens: 1,
    totalTokens: 2,
    componentExecuteResults: [],
    startTime: 1000,
    endTime: 2000,
    error: '',
  };
  return {
    completed: true,
    eventType: ConversationEventTypeEnum.FINAL_RESULT,
    data: finalResult,
    error: '',
    requestId: 'req-1',
  };
}

function currentMessage(): MessageInfo {
  return {
    id: 'm1',
    index: 0,
    role: AssistantRoleEnum.ASSISTANT,
    time: '2026-10-02 10:00:00',
    componentExecutedList: [],
    messageType: MessageTypeEnum.ASSISTANT,
    tenantId: 1,
    senderType: 'AGENT',
    senderId: '5',
    userId: 1,
    agentId: 5,
    text: '回答正文',
    processingList: [],
  };
}

describe('reduceTerminalEvent FINAL_RESULT text 投影', () => {
  it('终态 text 保留 reconciler 写入的补投块，不被 reconcile 前的 text 覆盖', () => {
    const { message, applied, taskStatus } = reduceTerminalEvent(
      [currentMessage()],
      'm1',
      finalResultEvent(),
      stubReconciler,
    );

    expect(applied).toBe(true);
    expect(taskStatus).toBeTruthy();
    expect(message?.status).toBe(MessageStatusEnum.Complete);
    // 回归点：修复前 text: closeOpenThinkBlock() 用 reconcile 前的
    // currentMessage.text 整体覆盖，补投块被丢弃
    expect(message?.text).toContain('executeId="exec-backfill-1"');
    expect(message?.text).toContain('回答正文');
  });

  it('思考收口基于 reconcile 之后的 text：finalizer 收到补投块且其输出成为终态 text', () => {
    const seenTexts: string[] = [];
    const trackingFinalizer = (text: string) => {
      seenTexts.push(text);
      return `${text}<!--think-closed-->`;
    };

    const { message } = reduceTerminalEvent(
      [currentMessage()],
      'm1',
      finalResultEvent(),
      stubReconciler,
      trackingFinalizer,
    );

    expect(seenTexts).toHaveLength(1);
    expect(seenTexts[0]).toContain('executeId="exec-backfill-1"');
    expect(message?.text).toContain('<!--think-closed-->');
  });
});

describe('reduceTerminalEvent FINAL_RESULT 终态透出（NW-050）', () => {
  const failedFinal = (
    error: string,
    overrides: Partial<ConversationFinalResult> = {},
  ): ConversationChatResponse => ({
    completed: true,
    eventType: ConversationEventTypeEnum.FINAL_RESULT,
    data: {
      ...finalResultEvent().data,
      success: false,
      error,
      ...overrides,
    } as ConversationFinalResult,
    error: '',
    requestId: 'req-failed-final',
  });

  it('success=false 明确失败时消息置 Error，不再显示为运行完成', () => {
    const { message, taskStatus } = reduceTerminalEvent(
      [currentMessage()],
      'm1',
      failedFinal('context length exceeded'),
      stubReconciler,
    );
    expect(taskStatus).toBe(TaskStatus.FAILED);
    expect(message?.status).toBe(MessageStatusEnum.Error);
  });

  it('用户主动取消（保留部分输出）不标 Error：取消不是失败', () => {
    const { message, taskStatus } = reduceTerminalEvent(
      [{ ...currentMessage(), text: '部分输出' }],
      'm1',
      failedFinal('用户主动取消任务', { outputText: '部分输出' }),
      stubReconciler,
    );
    expect(taskStatus).toBe(TaskStatus.CANCEL);
    expect(message?.status).toBe(MessageStatusEnum.Complete);
  });

  it('「正在执行任务」冲突拒绝新请求时不标 Error：旧任务仍在执行', () => {
    const { message, taskStatus } = reduceTerminalEvent(
      [currentMessage()],
      'm1',
      failedFinal('Agent正在执行任务，请等待当前任务完成后再发送新请求'),
      stubReconciler,
    );
    expect(taskStatus).toBeUndefined();
    expect(message?.status).toBe(MessageStatusEnum.Complete);
  });
});

describe('reduceTerminalEvent ERROR 合同', () => {
  const safeError =
    'Agent execution failed. Please retry or contact the administrator.';
  const event: ConversationChatResponse = {
    requestId: 'req-failed',
    eventType: ConversationEventTypeEnum.ERROR,
    completed: true,
    error: safeError,
    data: null,
  };

  it('重复 ERROR 不重复追加安全错误，并保留原正文与服务端 requestId', () => {
    const first = reduceTerminalEvent(
      [currentMessage()],
      'm1',
      event,
      stubReconciler,
    );
    const repeated = reduceTerminalEvent(
      first.messages,
      'm1',
      event,
      stubReconciler,
    );
    expect(repeated.message?.text).toBe(`回答正文\n\n${safeError}`);
    expect(repeated.message?.requestId).toBe('req-failed');
    expect(repeated.message?.status).toBe(MessageStatusEnum.Error);
  });

  it('ERROR 缺 requestId 时保留当前消息的 requestId', () => {
    const message = { ...currentMessage(), requestId: 'req-existing' };
    const result = reduceTerminalEvent(
      [message],
      'm1',
      { ...event, requestId: '' },
      stubReconciler,
    );
    expect(result.message?.requestId).toBe('req-existing');
  });

  it('FINAL_RESULT 失败后 ERROR 只追加一次错误文案，保留已生成内容并同步最终回答', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const failedFinal: ConversationChatResponse = {
      completed: true,
      eventType: ConversationEventTypeEnum.FINAL_RESULT,
      data: {
        ...finalResultEvent().data,
        success: false,
        error: limitError,
        outputText: '已生成的回答',
      } as ConversationFinalResult,
      error: '',
      requestId: 'req-limit',
    };
    const passthrough = (message: MessageInfo) => message;
    const afterFinal = reduceTerminalEvent(
      [{ ...currentMessage(), text: '已生成的回答' }],
      'm1',
      failedFinal,
      passthrough,
    );
    expect(afterFinal.message?.status).toBe(MessageStatusEnum.Error);

    const errored = reduceTerminalEvent(
      afterFinal.messages,
      'm1',
      { ...event, requestId: 'req-limit', error: limitError },
      passthrough,
    );
    // 保留已生成内容，错误文案只追加一次；V2 最终回答优先取 outputText，需同步。
    expect(errored.message?.text).toBe(`已生成的回答\n\n${limitError}`);
    expect(errored.message?.finalResult?.outputText).toBe(
      `已生成的回答\n\n${limitError}`,
    );
    expect(errored.message?.status).toBe(MessageStatusEnum.Error);
  });

  it('平台已以 finished=true 代码块下发过的错误，ERROR 不再重复追加', () => {
    const message = {
      ...currentMessage(),
      text: `已生成的回答\n\`\`\`\n${safeError}\n\`\`\``,
      status: MessageStatusEnum.Complete,
    };
    const result = reduceTerminalEvent([message], 'm1', event, stubReconciler);
    expect(result.message?.text).toBe(
      `已生成的回答\n\`\`\`\n${safeError}\n\`\`\``,
    );
    expect(result.message?.status).toBe(MessageStatusEnum.Error);
  });

  it('流式正文为空时从 FINAL_RESULT.outputText 保留已生成内容再追加一次错误', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const message = {
      ...currentMessage(),
      text: '',
      finalResult: {
        ...finalResultEvent().data,
        success: false,
        error: limitError,
        outputText: '已生成的最终回答',
      } as ConversationFinalResult,
    };
    const result = reduceTerminalEvent(
      [message],
      'm1',
      { ...event, error: limitError },
      (current) => current,
    );
    expect(result.message?.text).toBe(`已生成的最终回答\n\n${limitError}`);
    expect(result.message?.finalResult?.outputText).toBe(
      `已生成的最终回答\n\n${limitError}`,
    );
    expect(result.message?.status).toBe(MessageStatusEnum.Error);
  });

  it('流式正文只有开头时分别更新流式正文和完整最终回答，各自只追加一次错误', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const message = {
      ...currentMessage(),
      text: '前半段',
      status: MessageStatusEnum.Complete,
      finalResult: {
        ...finalResultEvent().data,
        success: false,
        error: limitError,
        outputText: '前半段，已补齐的后半段完整正文',
      } as ConversationFinalResult,
    };
    const result = reduceTerminalEvent(
      [message],
      'm1',
      { ...event, error: limitError },
      (current) => current,
    );
    expect(result.message?.text).toBe(`前半段\n\n${limitError}`);
    expect(result.message?.finalResult?.outputText).toBe(
      `前半段，已补齐的后半段完整正文\n\n${limitError}`,
    );
    expect(result.message?.status).toBe(MessageStatusEnum.Error);
  });

  it('工具标签撑长流式正文时仍保留 complete FINAL_RESULT.outputText 不被覆盖', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const toolTag =
      '<div><markdown-custom-process executeId="e1" type="Mcp" status="FINISHED"></markdown-custom-process></div>';
    const streamed = `已生成的${toolTag}`;
    const message = {
      ...currentMessage(),
      text: streamed,
      status: MessageStatusEnum.Complete,
      finalResult: {
        ...finalResultEvent().data,
        success: false,
        error: limitError,
        outputText: '已生成的完整回答',
      } as ConversationFinalResult,
    };
    const result = reduceTerminalEvent(
      [message],
      'm1',
      { ...event, error: limitError },
      (current) => current,
    );
    expect(result.message?.text).toBe(`${streamed}\n\n${limitError}`);
    expect(result.message?.finalResult?.outputText).toBe(
      `已生成的完整回答\n\n${limitError}`,
    );
    expect(result.message?.status).toBe(MessageStatusEnum.Error);
  });

  it.each([
    ' \n',
    '\n<div><markdown-custom-process executeId="e1" type="Mcp" status="FINISHED"></markdown-custom-process></div>\n',
    '\u200B',
    '\u200C',
    '<p>&#x200B;</p>',
    '<p>&#x200C;</p>',
    '<p>&#8203;</p>',
    '&#8204;',
    '&#8205;',
    '&#8288;',
    '&#65279;',
    '&#08203;',
    '&#x200C;',
  ])(
    '最终回答只有空白或展示标签（%j）时回退已流出的可见正文并保留原始排版',
    (blankFinalOutput) => {
      const limitError =
        '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
      const streamed = '  已流出的正文\n  第二行保留缩进  ';
      const message = {
        ...currentMessage(),
        text: streamed,
        status: MessageStatusEnum.Complete,
        finalResult: {
          ...finalResultEvent().data,
          success: false,
          error: limitError,
          outputText: blankFinalOutput,
        } as ConversationFinalResult,
      };
      const result = reduceTerminalEvent(
        [message],
        'm1',
        { ...event, error: limitError },
        (current) => current,
      );
      expect(result.message?.text).toBe(`${streamed}\n\n${limitError}`);
      expect(result.message?.finalResult?.outputText).toBe(
        `${streamed}\n\n${limitError}`,
      );
      expect(result.message?.status).toBe(MessageStatusEnum.Error);
    },
  );

  it('最终回答有可见正文时保留其原始空白排版再追加错误', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const finalOutput = '  第一行保留缩进\n  第二行  ';
    const message = {
      ...currentMessage(),
      text: '流式短正文',
      status: MessageStatusEnum.Complete,
      finalResult: {
        ...finalResultEvent().data,
        success: false,
        error: limitError,
        outputText: finalOutput,
      } as ConversationFinalResult,
    };
    const result = reduceTerminalEvent(
      [message],
      'm1',
      { ...event, error: limitError },
      (current) => current,
    );
    expect(result.message?.finalResult?.outputText).toBe(
      `${finalOutput}\n\n${limitError}`,
    );
    expect(result.message?.text).toBe(`流式短正文\n\n${limitError}`);
  });

  it('流式正文只有工具标签而最终回答可见时，message.text 保留轨迹标签且最终回答正常追加错误', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const toolTag =
      '<div><markdown-custom-process executeId="e1" type="Mcp" status="FINISHED"></markdown-custom-process></div>';
    const message = {
      ...currentMessage(),
      text: toolTag,
      status: MessageStatusEnum.Complete,
      finalResult: {
        ...finalResultEvent().data,
        success: false,
        error: limitError,
        outputText: '最终回答正文',
      } as ConversationFinalResult,
    };
    const result = reduceTerminalEvent(
      [message],
      'm1',
      { ...event, error: limitError },
      (current) => current,
    );
    expect(result.message?.text).toBe(`${toolTag}\n\n${limitError}`);
    expect(result.message?.finalResult?.outputText).toBe(
      `最终回答正文\n\n${limitError}`,
    );
  });

  it('流式正文只有空白而最终回答可见时，message.text 回退可见最终回答并保留原始排版', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const finalOutput = '  最终回答保留缩进\n  第二行  ';
    const message = {
      ...currentMessage(),
      text: ' \n\t ',
      status: MessageStatusEnum.Complete,
      finalResult: {
        ...finalResultEvent().data,
        success: false,
        error: limitError,
        outputText: finalOutput,
      } as ConversationFinalResult,
    };
    const result = reduceTerminalEvent(
      [message],
      'm1',
      { ...event, error: limitError },
      (current) => current,
    );
    expect(result.message?.text).toBe(`${finalOutput}\n\n${limitError}`);
    expect(result.message?.finalResult?.outputText).toBe(
      `${finalOutput}\n\n${limitError}`,
    );
  });

  it('最终回答是可见数字实体时按解码结果判定可见，并保留原始实体排版', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const message = {
      ...currentMessage(),
      text: '流式短正文',
      status: MessageStatusEnum.Complete,
      finalResult: {
        ...finalResultEvent().data,
        success: false,
        error: limitError,
        outputText: '&#65;',
      } as ConversationFinalResult,
    };
    const result = reduceTerminalEvent(
      [message],
      'm1',
      { ...event, error: limitError },
      (current) => current,
    );
    expect(result.message?.finalResult?.outputText).toBe(
      `&#65;\n\n${limitError}`,
    );
  });

  it('已下发代码块内异常文案带尾随换行时 ERROR 不再重复追加裸文案', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const message = {
      ...currentMessage(),
      text: `已生成的回答\n\n\`\`\`\n${limitError}\n\n\`\`\``,
      status: MessageStatusEnum.Complete,
    };
    const result = reduceTerminalEvent(
      [message],
      'm1',
      { ...event, error: limitError },
      (current) => current,
    );
    expect(result.message?.text).toBe(
      `已生成的回答\n\n\`\`\`\n${limitError}\n\n\`\`\``,
    );
    expect(result.message?.status).toBe(MessageStatusEnum.Error);
  });

  it('错误块前存在普通代码块时只比较最后一个独立围栏，不重复追加错误文案', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const original = `已生成的回答\n\n\`\`\`\nconsole.log(1)\n\`\`\`\n\n\`\`\`\n${limitError}\n\`\`\``;
    const message = {
      ...currentMessage(),
      text: original,
      status: MessageStatusEnum.Complete,
    };
    const result = reduceTerminalEvent(
      [message],
      'm1',
      { ...event, error: limitError },
      (current) => current,
    );
    expect(result.message?.text).toBe(original);
  });

  it('转义的 HTML 示例 &#60;br&#62; 按字面正文判定可见并保留原实体', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const message = {
      ...currentMessage(),
      text: '流式短正文',
      status: MessageStatusEnum.Complete,
      finalResult: {
        ...finalResultEvent().data,
        success: false,
        error: limitError,
        outputText: '&#60;br&#62;',
      } as ConversationFinalResult,
    };
    const result = reduceTerminalEvent(
      [message],
      'm1',
      { ...event, error: limitError },
      (current) => current,
    );
    expect(result.message?.finalResult?.outputText).toBe(
      `&#60;br&#62;\n\n${limitError}`,
    );
  });

  it('零宽实体夹住真实 <br> 的终稿按不可见处理，回退已流出的回答', () => {
    const limitError =
      '模型输出达到上限，回答未完整生成。请分步重试，或缩小本次任务范围。';
    const message = {
      ...currentMessage(),
      text: '已流出的回答',
      status: MessageStatusEnum.Complete,
      finalResult: {
        ...finalResultEvent().data,
        success: false,
        error: limitError,
        outputText: '&#8203;<br>&#8203;',
      } as ConversationFinalResult,
    };
    const result = reduceTerminalEvent(
      [message],
      'm1',
      { ...event, error: limitError },
      (current) => current,
    );
    expect(result.message?.text).toBe(`已流出的回答\n\n${limitError}`);
    expect(result.message?.finalResult?.outputText).toBe(
      `已流出的回答\n\n${limitError}`,
    );
  });
});
