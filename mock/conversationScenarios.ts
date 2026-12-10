/**
 * 会话 Mock 场景脚本定义
 *
 * 每个场景是一组按时间序排列的 SSE 事件，由 mock/conversationMock.ts
 * 在 dev-server 内按脚本回放。用于 /mock-chat 测试页面的故障注入验收。
 */

export type MockScenarioId =
  | 'NORMAL_SINGLE'
  | 'RAW_JSX_REF'
  | 'NORMAL_MULTI_STEP'
  | 'ERROR_MID_STREAM'
  | 'LATE_CHUNK'
  | 'SUB_ONLY_RECOVERY'
  | 'NETWORK_ERROR'
  | 'SUB_NETWORK_ERROR'
  | 'PROCESSING_STORM'
  | 'PROCESSING_UNFINISHED'
  | 'USER_CANCEL'
  | 'TASK_CONFLICT'
  | 'QUESTION_TYPE'
  | 'PLAN_PROCESSING'
  | 'EMPTY_CONVERSATION'
  | 'DEEP_HISTORY'
  | 'IDLE_POLL_TERMINAL'
  | 'MULTI_TOOL_ONE_MSG'
  | 'LONG_TASK_INTERLEAVED'
  | 'TERMINAL_OUTPUT'
  | 'COLLAPSE_SHOWCASE'
  | 'TERMINAL_COLLAPSE'
  | 'PERMISSION_REQUEST'
  | 'PERMISSION_DENY'
  | 'PERMISSION_TIMEOUT'
  | 'ASK_QUESTION'
  | 'ASK_QUESTION_UNANSWERED'
  | 'CHATBOT_ASK_REQUIRED'
  | 'CHATBOT_ASK_LONG'
  | 'CHATBOT_ASK_SKIPPABLE'
  | 'CHATBOT_ASK_SEQUENTIAL'
  | 'OPENUI_RENDER'
  | 'OPENUI_INTERACTIVE'
  | 'INTERVENTION_MIXED'
  | 'RENDER_SHOWCASE'
  | 'V2_GROUPED_TOOL_TRACE'
  | 'TOOL_RENDERING_TYPED'
  | 'TRACE_HAIRLINE'
  | 'SESSION_RESUME'
  | 'LATE_TOOL_UPDATE'
  | 'ASK_DUPLICATE'
  | 'INTERVENTION_STACK'
  | 'MESSAGE_QUEUE_HOLDING'
  | 'HEARTBEAT_ONLY'
  | 'CANCELLED_BY_BACKEND'
  | 'HEARTBEAT_REAL'
  | 'LATE_CHUNK_SLOW'
  | 'RENDERER_SHOWCASE';

export interface MockSseEvent {
  eventType: string;
  requestId: string;
  completed?: boolean;
  error?: string | null;
  data?: Record<string, unknown>;
  delayMs?: number; // 事件间隔，默认 100ms
}

export interface MockScenario {
  id: MockScenarioId;
  label: string;
  description: string;
  /** 验证的修复项 */
  verifies: string;
  events: MockSseEvent[];
  /** 问答型专项：每题只在收到真实 chat 回应后推进，不使用定时回放。 */
  responseDrivenAsk?: MockSseEvent[];
  agentType?: 'ChatBot';
  /** mock 服务端使用的传输故障模式。 */
  transport?: 'normal' | 'network-error' | 'keep-open' | 'sub-only';
  /**
   * 验收页播放方式：默认发送一条用户消息触发；'resume' 表示不发送、
   * 仅装载 initialMessages 快照后直接 sub 续接（模拟刷新/重进会话）。
   */
  entry?: 'resume';
  /** 详情接口的初始消息，用于历史/轮询类场景。 */
  initialMessages?: Array<Record<string, unknown>>;
  /** 详情接口在读取指定次数后切换到终态。 */
  pollTerminalAfter?: number;
  /**
   * 真实时长场景（M3）：事件 delayMs 为真实事故时长（60~154s），仅
   * E2E_REAL_TIMING=1 时进回归矩阵；日常回归跑压缩版（HEARTBEAT_ONLY 等）。
   */
  realTiming?: boolean;
}

// ── 工具函数 ──

const req = (id: string) => `mock-req-${id}`;

const think = (text: string, finished = false): MockSseEvent => ({
  eventType: 'MESSAGE',
  requestId: req('1'),
  data: { role: 'ASSISTANT', type: 'THINK', text, think: null, finished },
});

const chat = (text: string, finished = false, id?: string): MockSseEvent => ({
  eventType: 'MESSAGE',
  requestId: req('1'),
  data: { role: 'ASSISTANT', type: 'CHAT', text, think: null, finished, id },
});

const heartbeat = (): MockSseEvent => ({
  eventType: 'HEART_BEAT',
  requestId: req('1'),
});

/**
 * 终态事件的耗时载荷：startTime + 固定间隔模拟真实单步耗时，
 * 供 RunOver 单步耗时弹层与后续工具耗时徽标（渲染计划 P0-3）消费。
 */
const resultTiming = (
  status: string,
  deltaMs: number,
): { startTime: number; endTime?: number } => {
  const startTime = Date.now();
  return {
    startTime,
    ...(status !== 'EXECUTING' ? { endTime: startTime + deltaMs } : {}),
  };
};

const processing = (
  name: string,
  status: string,
  toolCallId: string,
  extra?: Record<string, unknown>,
  /**
   * 工具真实数据(ExecuteResultInfo 最小集):展开详情经
   * MarkdownCustomProcess 渲染 result.input(参数)/result.data(响应)。
   */
  detail?: { input?: unknown; data?: unknown },
): MockSseEvent => ({
  eventType: 'PROCESSING',
  requestId: req('1'),
  data: {
    targetId: -1,
    name,
    status,
    toolCallId,
    type: 'ToolCall',
    result: {
      executeId: toolCallId,
      ...resultTiming(status, 2400),
      ...(detail
        ? {
            name: toolCallId,
            success: status !== 'EXECUTING',
            error: '',
            id: 1,
            ...(detail.input !== undefined ? { input: detail.input } : {}),
            ...(detail.data !== undefined ? { data: detail.data } : {}),
          }
        : {}),
    },
    ...extra,
  },
});

// ── 干预类事件 helper ──
// 载荷对齐 AgentIntervention 三个 applier 的真实判别口径
// （applyAcpPermissionSseEvent / applyMcpAskToolCallSseEvent /
// applyOpenUiToolCallSseEvent）；扁平 ToolCall 形状不会触发审批卡 /
// ask-question 卡 / OpenUI 渲染。

const MOCK_SESSION_ID = 'mock-session-1';

/** 权限审批：PROCESSING + subEventType=REQUEST_PERMISSION，ACP 数据在 result.input。 */
const requestPermission = (
  toolCallId: string,
  title: string,
  rawInput: Record<string, unknown>,
  options: Array<{ optionId: string; name: string; kind: string }> = [
    { optionId: 'allow_once', name: '允许一次', kind: 'allow_once' },
    { optionId: 'reject', name: '拒绝', kind: 'reject_once' },
  ],
  kind = 'other',
): MockSseEvent => ({
  eventType: 'PROCESSING',
  requestId: req('1'),
  data: {
    targetId: -1,
    name: 'Backend.Sandbox.Event.RequestPermission',
    type: 'Event',
    status: 'FINISHED',
    executeId: toolCallId,
    subEventType: 'REQUEST_PERMISSION',
    result: {
      id: -1,
      name: 'Backend.Sandbox.Event.RequestPermission',
      type: 'Event',
      startTime: Date.now(),
      endTime: Date.now(),
      input: {
        request_permission_request: {
          sessionId: MOCK_SESSION_ID,
          toolCall: {
            toolCallId,
            kind,
            status: 'pending',
            title,
            rawInput,
          },
          options,
        },
        toolCallId,
      },
      executeId: toolCallId,
    },
    _meta: {
      nuwaclaw_intervention_id: `itv-${toolCallId}`,
      nuwaclaw_revision: 1,
    },
  },
});

/** ask-question：PROCESSING + result.input 携带 nuwax.mcp_ask.v2 表单。
 *  extra 携带富文案载荷（subTitle/description），覆盖标题/副标题/描述分层展示。 */
const askQuestion = (
  requestId: string,
  title: string,
  fields: Array<Record<string, unknown>>,
  extra?: { subTitle?: string; description?: string },
): MockSseEvent => ({
  eventType: 'PROCESSING',
  requestId: req('1'),
  data: {
    targetId: -1,
    executeId: requestId,
    result: {
      executeId: requestId,
      input: {
        schemaVersion: 'nuwax.mcp_ask.v2',
        requestId,
        revision: 1,
        sessionId: MOCK_SESSION_ID,
        title,
        subTitle: extra?.subTitle,
        description: extra?.description,
        toolName: 'nuwax_ask_question',
        ui: {
          version: 'nuwax.interaction.v2',
          presentation: 'inline',
          title,
          subTitle: extra?.subTitle,
          description: extra?.description,
          fields,
          submitLabel: '确认',
        },
      },
    },
  },
});

/**
 * ask-question（真实抓包形状，吸纳自 McpAskDuplicateDemo）：
 * PROCESSING + subEventType=ASK_QUESTION，mcpAsk 数据在 result.data——
 * 与 askQuestion() 的 result.input 路径分别覆盖 applier 的两条判别分支。
 * schemaVersion 保留真实后端曾下发的 v1 字面量 + v2 形状（fields 无 schema），
 * 前端走 parseMcpAskToolInput 的裸 v2 兜底。
 */
const askQuestionReal = (
  requestId: string,
  executeId: string,
  title: string,
  fields: Array<Record<string, unknown>>,
): MockSseEvent => ({
  eventType: 'PROCESSING',
  requestId: req('1'),
  data: {
    targetId: null,
    name: 'AskQuestion',
    type: 'Event',
    status: 'EXECUTING',
    subEventType: 'ASK_QUESTION',
    result: {
      name: title,
      type: 'Event',
      success: true,
      data: {
        schemaVersion: 'nuwax.mcp_ask.v1',
        ui: { presentation: 'inline', title, fields },
        requestId,
        title,
        revision: 1,
      },
      executeId,
      input: null,
    },
  },
});

/** 六种 widget 的富表单字段（吸纳自真实载荷 sharedFields）。 */
const RICH_ASK_FIELDS = [
  {
    widget: 'file',
    name: 'file',
    type: 'string',
    title: '补充内容',
    required: false,
  },
  {
    widget: 'text',
    name: 'name',
    type: 'string',
    title: '你的名字',
    required: false,
  },
  {
    widget: 'select',
    name: 'schedule',
    options: [
      { label: '立即执行', value: '立即执行' },
      { label: '夜间执行', value: '夜间执行' },
    ],
    type: 'string',
    title: '调度',
    required: false,
  },
  {
    widget: 'radio',
    name: 'priority',
    options: [
      { label: '低', value: 'low' },
      { label: '中', value: 'medium' },
      { label: '高', value: 'high' },
    ],
    type: 'string',
    title: '优先级',
    required: false,
  },
  {
    widget: 'checkboxes',
    name: 'notify',
    options: [
      { label: '站内信', value: 'inbox' },
      { label: '邮件', value: 'email' },
    ],
    type: 'array',
    title: '完成后通知',
    required: false,
  },
  {
    widget: 'number',
    name: 'retry',
    type: 'integer',
    title: '失败重试次数',
    required: false,
  },
];

/** OpenUI inline 渲染：PROCESSING + subEventType=RENDER_UI，openui-lang 源在 result.input。 */
const renderOpenUi = (
  executeId: string,
  title: string,
  source: string,
  status: 'EXECUTING' | 'FINISHED' = 'FINISHED',
): MockSseEvent => ({
  eventType: 'PROCESSING',
  requestId: req('1'),
  data: {
    targetId: -1,
    subEventType: 'RENDER_UI',
    status,
    executeId,
    result: {
      executeId,
      name: 'Backend.Sandbox.Event.RenderUi',
      status,
      data: null,
      input: {
        schemaVersion: 'nuwax.openui/v1',
        title,
        presentation: { mode: 'inline', preferredWidth: 'wide' },
        document: { language: 'openui-lang', specVersion: '0.5', source },
        bindings: { tools: [] },
        fallback: { markdown: '' },
      },
    },
  },
});

/** Plan 计划列表：同一 executeId 逐步 upsert 快照，步骤状态在 result.data 数组演进。 */
const planSteps = (
  toolCallId: string,
  steps: Array<{ status: string; content: string; priority?: string }>,
  status: 'EXECUTING' | 'FINISHED' = 'EXECUTING',
): MockSseEvent => ({
  eventType: 'PROCESSING',
  requestId: req('1'),
  data: {
    targetId: -1,
    name: '执行计划',
    status,
    toolCallId,
    type: 'Plan',
    result: {
      executeId: toolCallId,
      ...resultTiming(status, 6000),
      input: {},
      data: steps,
    },
  },
});

/** 指定 type 的 PROCESSING：不同 AgentComponentTypeEnum 在 MarkdownCustomProcess 有专属渲染。 */
const typedProcess = (
  type: string,
  name: string,
  toolCallId: string,
  input: Record<string, unknown> = {},
  data?: unknown,
): MockSseEvent => ({
  eventType: 'PROCESSING',
  requestId: req('1'),
  data: {
    targetId: -1,
    name,
    status: 'FINISHED',
    toolCallId,
    type,
    result: {
      executeId: toolCallId,
      ...resultTiming('FINISHED', 1800),
      input,
      ...(data !== undefined ? { data } : {}),
    },
  },
});

/** V2 分组验收使用的真实 ToolCall 载荷：kind 位于 result 顶层。 */
const protocolTool = (
  toolCallId: string,
  name: string,
  kind: 'execute' | 'read' | 'edit' | 'write' | 'browser',
  status: 'EXECUTING' | 'FINISHED' | 'FAILED',
  input: Record<string, unknown>,
  data?: unknown,
): MockSseEvent => ({
  eventType: 'PROCESSING',
  requestId: req('1'),
  data: {
    targetId: -1,
    name,
    status,
    toolCallId,
    type: kind === 'browser' ? 'Page' : 'ToolCall',
    result: {
      executeId: toolCallId,
      kind,
      ...(status === 'EXECUTING' ? {} : { success: status === 'FINISHED' }),
      ...resultTiming(status, 2200),
      input,
      ...(data !== undefined ? { data } : {}),
    },
  },
});

/** 文件 diff 工具调用：result.data 携带 diff 项，渲染 +N/-N 徽章与展开列表。 */
const fileDiff = (
  toolCallId: string,
  name: string,
  diffs: Array<{ path: string; oldText: string; newText: string }>,
): MockSseEvent => ({
  eventType: 'PROCESSING',
  requestId: req('1'),
  data: {
    targetId: -1,
    name,
    status: 'FINISHED',
    toolCallId,
    type: 'ToolCall',
    result: {
      executeId: toolCallId,
      ...resultTiming('FINISHED', 3200),
      input: {},
      data: diffs.map((item) => ({ type: 'diff', ...item })),
    },
  },
});

/**
 * 终端输出工具调用（渲染计划 P0-1 协议）：result.data 携带 terminal 项，
 * EXECUTING 时 content 为流式部分输出（不带 exitCode），终态带全量输出与退出码。
 */
const terminalOutput = (
  toolCallId: string,
  name: string,
  options: {
    command: string;
    content: string;
    exitCode?: number;
    status?: 'EXECUTING' | 'FINISHED' | 'FAILED';
  },
): MockSseEvent => {
  const status = options.status ?? 'FINISHED';
  return {
    eventType: 'PROCESSING',
    requestId: req('1'),
    data: {
      targetId: -1,
      name,
      status,
      toolCallId,
      type: 'ToolCall',
      result: {
        executeId: toolCallId,
        ...resultTiming(status, 4200),
        input: { command: options.command },
        data: [
          {
            type: 'terminal',
            command: options.command,
            content: options.content,
            ...(options.exitCode !== undefined
              ? { exitCode: options.exitCode }
              : {}),
          },
        ],
      },
    },
  };
};

const finalResult = (
  success: boolean,
  outputText: string,
  extra?: Record<string, unknown>,
): MockSseEvent => ({
  eventType: 'FINAL_RESULT',
  requestId: req('1'),
  completed: true,
  data: {
    success,
    outputText,
    startTime: Date.now(),
    endTime: Date.now(),
    ...extra,
  },
});

const errorEvent = (message: string): MockSseEvent => ({
  eventType: 'ERROR',
  requestId: req('1'),
  error: message,
});

const historyMessages = Array.from({ length: 52 }, (_, index) => ({
  id: `history-${index + 1}`,
  role: index % 2 === 0 ? 'USER' : 'ASSISTANT',
  messageType: index % 2 === 0 ? 'USER' : 'ASSISTANT',
  type: 'CHAT',
  status: 'complete',
  text:
    index % 2 === 0
      ? `历史问题 ${Math.floor(index / 2) + 1}`
      : `历史回答 ${Math.ceil(index / 2)}：这是用于验证长会话快照合并的内容。`,
  time: Date.now() - (52 - index) * 1000,
}));

// ── 真实抓包样本（吸纳自 src/examples/tool-plan-data-examples.ts）──
// 真实任务的 7 步计划（priority 等字段按抓包原样保留，贴近线上载荷）。
const REAL_PLAN_STEPS = [
  '删除TokenPriceQuery组件',
  '删除TokenIcon组件',
  '删除TokenPage页面',
  '从路由配置中移除Token页面路由',
  '从导航组件中移除Token页面链接',
  '从services.ts中删除Token相关API',
  '更新首页内容，移除Token查询相关描述',
].map((content) => ({ content, priority: 'medium', status: 'pending' }));

/** 按真实快照的推进形态生成计划：前 n 步 completed、第 n+1 步 in_progress。 */
const planProgress = (completedCount: number, inProgress = true) =>
  REAL_PLAN_STEPS.map((step, index) => ({
    ...step,
    status:
      index < completedCount
        ? 'completed'
        : index === completedCount && inProgress
        ? 'in_progress'
        : 'pending',
  }));

const planAllCompleted = () =>
  REAL_PLAN_STEPS.map((step) => ({ ...step, status: 'completed' }));

// ── 场景定义 ──

/** 对齐后端 Event/ASK_QUESTION 的标准 v2 载荷；每题 requestId 独立。 */
const chatbotQuestion = (
  index: number,
  allowSkip: boolean,
  longForm = false,
): MockSseEvent => ({
  eventType: 'PROCESSING',
  requestId: `mock-chatbot-turn-${index}`,
  data: {
    type: 'Event',
    name: 'Backend.Sandbox.Event.AskQuestion',
    status: 'FINISHED',
    subEventType: 'ASK_QUESTION',
    result: {
      data: {
        schemaVersion: 'nuwax.mcp_ask.v2',
        requestId: `mock-chatbot-ask-${index}`,
        revision: 1,
        sessionId: MOCK_SESSION_ID,
        toolName: 'nuwax_ask_question',
        title: '请选择继续方式',
        ui: {
          version: 'nuwax.interaction.v2',
          presentation: 'inline',
          title: '请选择继续方式',
          allowSkip,
          skipLabel: '跳过此问',
          submitLabel: '确认',
          cancelLabel: '取消此问',
          fields: [
            {
              name: 'choice',
              title: '处理方式',
              widget: 'radio',
              required: true,
              options: [
                { value: '方案A', label: '方案A' },
                { value: '方案B', label: '方案B' },
                ...(longForm
                  ? [
                      { value: '方案C', label: '方案C' },
                      { value: '方案D', label: '方案D' },
                    ]
                  : []),
              ],
            },
            ...(longForm
              ? Array.from({ length: 8 }, (_, i) => ({
                  name: `note${i + 1}`,
                  title: `补充说明${i + 1}`,
                  widget: 'textarea',
                  placeholder: `补充说明${i + 1}`,
                }))
              : []),
          ],
        },
      },
    },
  },
});

export const MOCK_SCENARIOS: MockScenario[] = [
  ...(
    [
      ['CHATBOT_ASK_REQUIRED', '问答型必答（回应后续跑）', false, 1],
      ['CHATBOT_ASK_LONG', '问答型长表单（回应后续跑）', false, 1],
      ['CHATBOT_ASK_SKIPPABLE', '问答型可跳过（回应后续跑）', true, 1],
      ['CHATBOT_ASK_SEQUENTIAL', '问答型连续同标题问题', false, 2],
    ] as const
  ).map(
    ([id, label, allowSkip, count]): MockScenario => ({
      id,
      label,
      description: '真实 ChatBot 身份，等待用户回应，不按定时器自动收尾',
      verifies: '等待、提交/取消/跳过、独立 requestId 与历史恢复',
      agentType: 'ChatBot',
      events: [],
      responseDrivenAsk: Array.from({ length: count }, (_, i) =>
        chatbotQuestion(i + 1, allowSkip, id === 'CHATBOT_ASK_LONG'),
      ),
    }),
  ),

  {
    id: 'NORMAL_SINGLE',
    label: '正常单步完成',
    description: 'THINK chunks → CHAT chunks → PROCESSING → FINAL_RESULT',
    verifies: 'sweep 四步收敛',
    events: [
      think('让我分析'),
      think('这个任务需要'),
      think('首先制定计划', true),
      processing('终端执行 ls -la', 'EXECUTING', 'tc-1', undefined, {
        input: { command: 'ls -la' },
      }),
      processing('终端执行 ls -la', 'FINISHED', 'tc-1', undefined, {
        input: { command: 'ls -la' },
      }),
      chat('好的，我来'),
      chat('帮你完成这个任务。'),
      chat('已执行完毕。', true),
      finalResult(true, '好的，我来帮你完成这个任务。已执行完毕。'),
    ],
  },
  {
    id: 'RAW_JSX_REF',
    label: '未围栏 JSX 安全渲染',
    description: '历史消息与流式正文包含 React ref，混排普通 Markdown',
    verifies: '两种渲染线保留 JSX 原文且不触发 V2 回退',
    initialMessages: [
      { id: 'jsx-history-user', role: 'USER', type: 'CHAT', text: '历史消息' },
      {
        id: 'jsx-history-answer',
        role: 'ASSISTANT',
        type: 'CHAT',
        status: 'complete',
        text: '历史 JSX：\n\n<input ref={historyInputRef} />',
      },
    ],
    events: [
      chat('正文 **加粗**\n\n<input ref={file'),
      chat('InputRef} />', true),
      finalResult(true, '正文 **加粗**\n\n<input ref={fileInputRef} />'),
    ],
  },
  {
    id: 'NORMAL_MULTI_STEP',
    label: '多步输出轮次',
    description: '步骤1消息(Complete) → 步骤2消息(Complete) → FINAL_RESULT',
    verifies: '轮次边界 findCurrentRoundStart',
    events: [
      chat('步骤1开始', false, 'step-1'),
      chat('步骤1完成', true, 'step-1'),
      chat('步骤2开始', false, 'step-2'),
      chat('步骤2完成', true, 'step-2'),
      chat('步骤3执行中', false, 'step-3'),
      chat('步骤3完成', true, 'step-3'),
      finalResult(true, '三个步骤全部完成。'),
    ],
  },
  {
    id: 'ERROR_MID_STREAM',
    label: '流中 ERROR 后流继续',
    description: 'MESSAGE → ERROR → MESSAGE 续 → FINAL_RESULT（1678724 场景）',
    verifies: 'ERROR 同权清算 + 门打开防护',
    events: [
      think('开始执行'),
      think('正在处理', true),
      processing('工具A', 'EXECUTING', 'tc-a'),
      errorEvent('Temporary failure'),
      processing('工具A', 'FINISHED', 'tc-a'),
      chat('虽然遇到了错误'),
      chat('但任务已完成。', true),
      finalResult(true, '虽然遇到了错误但任务已完成。'),
    ],
  },
  {
    id: 'LATE_CHUNK',
    label: '终态后迟到分片',
    description: 'FINAL_RESULT 后 200ms 迟到一条 MESSAGE',
    verifies: '终态守卫 shouldDropLateMessageChunk',
    events: [
      chat('正常内容', true),
      finalResult(true, '正常内容'),
      { ...chat('迟到的碎片'), delayMs: 200 },
    ],
  },
  {
    id: 'SUB_ONLY_RECOVERY',
    label: '仅 sub 流恢复',
    description: 'chat 静默关闭，刷新恢复后由 sub 流重放终态',
    verifies: 'sub onTerminalEvent + 占位收尾',
    transport: 'sub-only',
    events: [
      think('从恢复流重建思考过程', true),
      chat('已通过 sub 流恢复输出', true),
      finalResult(true, '已通过 sub 流恢复输出。'),
    ],
  },
  {
    id: 'NETWORK_ERROR',
    label: 'chat 网络中断',
    description: '部分 MESSAGE 后底层连接异常中断',
    verifies: 'chat onError 全量收尾',
    transport: 'network-error',
    events: [think('连接即将异常'), chat('只收到部分内容')],
  },
  {
    id: 'SUB_NETWORK_ERROR',
    label: 'sub 网络中断',
    description: '恢复流收到部分数据后异常中断',
    verifies: 'sub onStreamError 与 chat 对齐',
    transport: 'sub-only',
    events: [think('恢复中'), chat('恢复流的部分内容')],
  },
  {
    id: 'PROCESSING_STORM',
    label: '密集 PROCESSING + FINISHED 丢失',
    description:
      '多个工具 PROCESSING(EXECUTING) 部分未收到 FINISHED（1560859）',
    verifies: '事件类型白名单 + sweep processing 清理',
    events: [
      think('开始处理'),
      processing('工具1', 'EXECUTING', 'tc-1'),
      processing('工具2', 'EXECUTING', 'tc-2'),
      processing('工具3', 'EXECUTING', 'tc-3'),
      processing('工具1', 'FINISHED', 'tc-1'),
      // 工具2 和工具3 的 FINISHED 丢失
      processing('工具4', 'EXECUTING', 'tc-4'),
      processing('工具4', 'FINISHED', 'tc-4'),
      chat('处理完成', true),
      finalResult(true, '处理完成。'),
    ],
  },
  {
    id: 'PROCESSING_UNFINISHED',
    label: '单工具 FINISHED 丢失',
    description: '一个工具 PROCESSING(EXECUTING) 直接 FINAL_RESULT',
    verifies: 'sweep processing 残留清理',
    events: [
      think('执行中'),
      processing('终端执行 npm install', 'EXECUTING', 'tc-lost'),
      chat('安装完成', true),
      finalResult(true, '安装完成。'),
    ],
  },
  {
    id: 'USER_CANCEL',
    label: '用户停止',
    description: '流式中用户点击停止 → taskStatus=CANCEL',
    verifies: 'runStopConversation + 复制按钮',
    transport: 'keep-open',
    events: [
      think('开始执行'),
      chat('正在处理', false), // 保持 Loading，等用户停止
    ],
  },
  {
    id: 'TASK_CONFLICT',
    label: '任务冲突',
    description: 'FINAL_RESULT 带"正在执行任务"错误',
    verifies: '冲突型跳过清算',
    events: [
      {
        eventType: 'FINAL_RESULT',
        requestId: req('1'),
        completed: true,
        error: 'Agent正在执行任务，请等待当前任务完成后再发送新请求',
        data: {
          success: false,
          error: 'Agent正在执行任务，请等待当前任务完成后再发送新请求',
        },
      },
    ],
  },
  {
    id: 'QUESTION_TYPE',
    label: 'QUESTION 类型消息',
    description: 'QUESTION finished=true → status=null',
    verifies: 'busy 检查不误判',
    events: [
      think('需要确认'),
      {
        eventType: 'MESSAGE',
        requestId: req('1'),
        data: {
          role: 'ASSISTANT',
          type: 'QUESTION',
          text: '请选择方案',
          ext: [{ content: '方案A' }, { content: '方案B' }],
          finished: true,
        },
      },
    ],
  },
  {
    id: 'PLAN_PROCESSING',
    label: 'Plan 执行计划',
    description:
      '真实抓包任务（7 步移除 Token 功能，含 priority）逐步推进至全 completed',
    verifies: 'Plan 列表状态逐步变化 + 终态收敛',
    events: [
      think('收到，按计划移除 Token 相关功能。'),
      planSteps('plan-1', planProgress(0, false)),
      {
        ...planSteps('plan-1', planProgress(1)),
        delayMs: 1500,
      },
      {
        ...planSteps('plan-1', planProgress(3)),
        delayMs: 1500,
      },
      {
        ...planSteps('plan-1', planProgress(5)),
        delayMs: 1500,
      },
      {
        ...planSteps('plan-1', planAllCompleted(), 'FINISHED'),
        delayMs: 1500,
      },
      chat('Token 相关功能已全部移除。', true),
      finalResult(true, 'Token 相关功能已全部移除。'),
    ],
  },
  {
    id: 'EMPTY_CONVERSATION',
    label: '空会话首发',
    description: '无历史消息的会话直接发送首条消息',
    verifies: 'CREATE → COMPLETE 路径',
    events: [
      chat('这是空会话的第一条回复', true),
      finalResult(true, '这是空会话的第一条回复。'),
    ],
  },
  {
    id: 'DEEP_HISTORY',
    label: '长会话历史',
    description: '52 条历史消息后继续一轮流式输出',
    verifies: '快照合并 + 轮次边界',
    initialMessages: historyMessages,
    events: [
      chat('长历史后的新回复', true),
      finalResult(true, '长历史后的新回复。'),
    ],
  },
  {
    id: 'IDLE_POLL_TERMINAL',
    label: '轮询拿终态',
    description: '无协议终态，详情轮询在第二次读取时返回 COMPLETE',
    verifies: 'poll-snapshot 终态收敛',
    pollTerminalAfter: 2,
    events: [chat('正文已结束，等待详情终态', true)],
  },
  {
    id: 'MULTI_TOOL_ONE_MSG',
    label: '单消息多工具',
    description: '一条消息的 processingList 含多个工具调用',
    verifies: 'sweep 清理 processingList 数组',
    events: [
      processing('搜索', 'EXECUTING', 'multi-1'),
      processing('分析', 'EXECUTING', 'multi-2'),
      processing('生成', 'EXECUTING', 'multi-3'),
      processing('搜索', 'FINISHED', 'multi-1'),
      processing('生成', 'FINISHED', 'multi-3'),
      // multi-2 FINISHED 丢失
      chat('全部完成', true),
      finalResult(true, '全部完成。'),
    ],
  },
  {
    id: 'LONG_TASK_INTERLEAVED',
    label: '长任务多阶段交替',
    description:
      'THINK → 工具组 → THINK → 工具组 → 长正文（多轮思考与工具调用交替）',
    verifies: '思考按流式位置内联渲染 + 消息内被超越内容主动折叠',
    events: [
      think('第一轮思考：分析用户需求，'),
      think('需要先检索资料再动手。', true),
      processing('搜索资料', 'EXECUTING', 'lt-1'),
      processing('搜索资料', 'FINISHED', 'lt-1'),
      processing('读取文件', 'EXECUTING', 'lt-2'),
      processing('读取文件', 'FINISHED', 'lt-2'),
      think('第二轮思考：资料已就绪，'),
      think('开始整理并撰写正文。', true),
      processing('写入文件', 'EXECUTING', 'lt-3'),
      processing('写入文件', 'FINISHED', 'lt-3'),
      chat('任务已完成：'),
      chat('共执行 3 次工具调用，'),
      chat('两轮思考后输出最终结果。', true),
      finalResult(
        true,
        '任务已完成：共执行 3 次工具调用，两轮思考后输出最终结果。',
      ),
    ],
  },
  {
    id: 'COLLAPSE_SHOWCASE',
    label: '折叠效果全景演示',
    description:
      '复刻真实任务形态：多轮思考 × 工具组 × 终端执行 × 长正文——思考块与工具组被超越后逐一收起，终态只剩摘要行（建议 speed 2~5 观看流式过程）',
    verifies:
      '主动折叠完整效果：思考轮次折叠 + 工具组被超越收起 + 终端卡收起 + 手动展开保留',
    events: [
      think(
        '用户需要执行终端命令并回传输出。我先确认当前会话的执行环境：沙箱是否就绪、终端工具是否可用；随后规划调用路径——先做环境检查，再执行命令，最后组织答复。',
      ),
      think('环境检查通过后即可执行。', true),
      processing('检查执行环境', 'EXECUTING', 'cs-1'),
      processing('检查执行环境', 'FINISHED', 'cs-1'),
      processing('确认工具权限', 'EXECUTING', 'cs-2'),
      processing('确认工具权限', 'FINISHED', 'cs-2'),
      think(
        '环境检查通过。接下来读取任务的默认配置，确认工作目录与命令白名单，避免执行越权指令。',
        true,
      ),
      processing('读取默认配置', 'EXECUTING', 'cs-3'),
      processing('读取默认配置', 'FINISHED', 'cs-3'),
      processing('校验命令白名单', 'EXECUTING', 'cs-4'),
      processing('校验命令白名单', 'FINISHED', 'cs-4'),
      think('配置就绪，开始执行命令并捕获输出。', true),
      terminalOutput('cs-echo', '终端执行 echo', {
        command: 'echo demo-$((41+1))',
        content: 'demo-4',
        status: 'EXECUTING',
      }),
      terminalOutput('cs-echo', '终端执行 echo', {
        command: 'echo demo-$((41+1))',
        content: ['demo-42', '', 'real\t0m0.01s', 'user\t0m0.00s'].join('\n'),
        exitCode: 0,
      }),
      think('命令输出与预期一致，组织最终答复。', true),
      chat('命令执行完成：输出 demo-42、退出码 0。'),
      chat(
        '本次任务经历了 4 轮思考与 4 次工具调用（含 1 次终端执行），全部过程已按发生位置折叠为摘要行，点击任意「已思考」或「工具调用」行可回看细节。',
        true,
      ),
      finalResult(
        true,
        '命令执行完成：输出 demo-42、退出码 0。本次任务经历了 4 轮思考与 4 次工具调用（含 1 次终端执行），全部过程已按发生位置折叠为摘要行。',
      ),
    ].map((event) => ({ ...event, delayMs: event.delayMs ?? 400 })),
  },
  {
    id: 'TERMINAL_OUTPUT',
    label: '终端输出渲染',
    description:
      'Bash 工具的等宽输出块：流式尾部预览 → 长输出成功（exit 0）→ 失败退出码（exit 1）→ 修复重跑成功',
    verifies: 'terminal 项协议渲染 + 退出码徽标 + 单步耗时 + 展开全量',
    events: [
      think('先安装依赖，再跑测试。', true),
      terminalOutput('term-install', '终端执行 npm install', {
        command: 'npm install',
        content: 'added 120 packages in 9s',
        status: 'EXECUTING',
      }),
      terminalOutput('term-install', '终端执行 npm install', {
        command: 'npm install',
        content: [
          'npm warn deprecated querystring@0.2.0',
          'npm warn deprecated uuid@3.4.0',
          '',
          'added 312 packages, and audited 313 packages in 18s',
          '',
          '42 packages are looking for funding',
          '  run `npm fund` for details',
          '',
          'found 0 vulnerabilities',
        ].join('\n'),
        exitCode: 0,
      }),
      terminalOutput('term-test', '终端执行 npm test', {
        command: 'npm test',
        content: [
          '> vitest run',
          '',
          ' RUN  v2.1.9',
          '',
          ' ❯ src/utils/terminalOutput.test.ts (2 tests | 1 failed)',
          ' × formatDuration 分钟段格式',
          ' ✓ normalizeTerminalItems 兼容 output 别名',
          '',
          ' Test Files  1 failed (1)',
          '      Tests  1 failed | 1 passed (2)',
        ].join('\n'),
        exitCode: 1,
      }),
      terminalOutput('term-retest', '终端执行 npm test', {
        command: 'npm test -- --run',
        content: [
          ' RUN  v2.1.9',
          '',
          ' ✓ src/utils/terminalOutput.test.ts (13 tests)',
          '',
          ' Test Files  1 passed (1)',
          '      Tests  13 passed (13)',
        ].join('\n'),
        exitCode: 0,
      }),
      chat('依赖安装完成，首轮测试失败后已修复，测试全部通过。', true),
      finalResult(true, '依赖安装完成，首轮测试失败后已修复，测试全部通过。'),
    ],
  },
  {
    id: 'TERMINAL_COLLAPSE',
    label: '终态执行过程聚合',
    description:
      '多轮「正文-工具组」交错的长任务：流式中逐组折叠+正文平铺；终态聚合为单个「执行过程」折叠区，只展示最后一段正文（workbuddy 式终态）',
    verifies:
      '终态聚合：单个执行过程组（terminal 标记）+ 中间正文进折叠区 + 最终正文保留在外 + 展开可回看',
    events: [
      chat('先分析仓库结构，再制定改造方案。'),
      processing('扫描目录结构', 'EXECUTING', 'tc-1'),
      processing('扫描目录结构', 'FINISHED', 'tc-1'),
      processing('解析依赖关系', 'EXECUTING', 'tc-2'),
      processing('解析依赖关系', 'FINISHED', 'tc-2'),
      chat(
        '扫描完成：共 3 个模块、12 个文件。接下来对核心模块做逐文件分析，输出第一轮结论。',
      ),
      processing('分析核心模块', 'EXECUTING', 'tc-3'),
      processing('分析核心模块', 'FINISHED', 'tc-3'),
      chat(
        '第一轮结论：入口模块与工具模块耦合度低，可直接改造；渲染模块需先补齐类型定义。',
      ),
      processing('生成改造方案', 'EXECUTING', 'tc-4'),
      processing('生成改造方案', 'FINISHED', 'tc-4'),
      chat(
        '改造完成：入口与工具模块已完成迁移，渲染模块类型补齐，回归通过。最终建议保持现有分层并补充集成测试。',
        true,
      ),
      finalResult(
        true,
        '改造完成：入口与工具模块已完成迁移，渲染模块类型补齐，回归通过。最终建议保持现有分层并补充集成测试。',
      ),
    ],
  },
  {
    id: 'PERMISSION_REQUEST',
    label: '权限审批',
    description: '流式中 acpRequestPermission → 弹审批框 → 批准 → 流继续',
    verifies: '权限审批 UI + 恢复',
    events: [
      think('需要执行命令'),
      requestPermission('perm-1', '执行 bash 命令', {
        command: 'rm -rf /tmp/mock-cache',
      }),
      { ...processing('bash', 'FINISHED', 'perm-1'), delayMs: 2000 }, // 等审批
      chat('命令已执行', true),
      finalResult(true, '命令已执行。'),
    ],
  },
  {
    id: 'PERMISSION_DENY',
    label: '权限拒绝',
    description: '权限请求被拒绝后 agent 调整执行策略',
    verifies: '拒绝回执 + 流继续',
    events: [
      requestPermission('perm-deny', '执行 bash 命令', {
        command: 'curl https://example.com',
      }),
      { ...processing('bash', 'FAILED', 'perm-deny'), delayMs: 1500 },
      chat('权限被拒绝，已改用只读方案。', true),
      finalResult(true, '权限被拒绝，已改用只读方案。'),
    ],
  },
  {
    id: 'PERMISSION_TIMEOUT',
    label: '权限等待超时',
    description: '权限请求后保持连接，不发送后续事件',
    verifies: '未处理权限的悬挂态',
    transport: 'keep-open',
    events: [
      requestPermission('perm-timeout', '执行 bash 命令', {
        command: 'tail -f /var/log/system.log',
      }),
    ],
  },
  {
    id: 'ASK_QUESTION',
    label: 'Ask Question',
    description:
      'nuwax_ask_question → 弹问答框（标题/副标题/长描述分层展示，描述可展开全文）→ 用户选择',
    verifies: 'ask-question 交互 + 富文案分层（标题提级/副标题/描述展开全文）',
    events: [
      think('需要用户确认'),
      askQuestion(
        'ask-1',
        '清理第 1 页 3 个测试残留元素？',
        [
          {
            name: 'choice',
            title: '处理方式',
            widget: 'radio',
            required: true,
            options: [
              { value: '方案A', label: '方案A：全部清理' },
              { value: '方案B', label: '方案B：仅清理失效项' },
            ],
          },
          {
            name: 'note',
            title: '补充说明',
            widget: 'textarea',
            placeholder: '可选，填写执行注意事项',
          },
        ],
        {
          // P4 长副标题验收：超 1 行省略 + 展开/收起（对齐标题/描述的展开交互）
          subTitle:
            '第 3 轮画布填充确认：矩形 143 户型封窗报价单会挡在填满后的画布左侧，原文件在 S3 可重新取回，需先核对报价再继续生成',
          description:
            '检测到第 1 页存在 3 个测试残留元素：两个占位按钮（test-btn-01/02）与一份调试用的示例卡片。原文件在 S3 可重新拉取，删除前已生成快照可随时回滚；其中示例卡片被首页楼层配置引用，清理后需要同步移除引用关系，避免首页出现空楼层占位。预计影响范围仅限首页首屏渲染，其他页面不受影响。',
        },
      ),
      {
        ...processing('nuwax_ask_question', 'FINISHED', 'ask-1'),
        delayMs: 2000,
      },
      chat('已确认方案', true),
      finalResult(true, '已确认方案。'),
    ],
  },
  {
    id: 'ASK_QUESTION_UNANSWERED',
    label: '提问未回答',
    description: 'Ask Question 卡片出现后流保持暂停',
    verifies: '未回答时交互与流状态保持',
    transport: 'keep-open',
    events: [
      askQuestion('ask-wait', '请选择继续方式', [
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
      ]),
    ],
  },
  {
    id: 'OPENUI_RENDER',
    label: 'OpenUI 渲染',
    description:
      'RENDER_UI → 内嵌 OpenUI 数据看板：KPI 卡片行 + 折线图 + 渠道明细表',
    verifies: 'OpenUI 组件渲染（Card/Stack/LineChart/Table）',
    events: [
      renderOpenUi(
        'openui-1',
        '订单数据看板',
        [
          'root = Stack([header, kpis, chartCard, tableCard])',
          'header = CardHeader("订单月度看板", "数据截至 2026-08-25 · 演示数据")',
          'kpis = Stack([kpi1, kpi2, kpi3], "row", "m")',
          'kpi1 = Card([TextContent("订单总量", "small"), TextContent("12,480", "large-heavy")])',
          'kpi2 = Card([TextContent("环比增长", "small"), TextContent("+8.2%", "large-heavy")])',
          'kpi3 = Card([TextContent("待发货", "small"), TextContent("326", "large-heavy")])',
          'chartCard = Card([CardHeader("近 7 日订单趋势"), LineChart(["08-19", "08-20", "08-21", "08-22", "08-23", "08-24", "08-25"], [trendSeries])])',
          'trendSeries = Series("订单量", [1520, 1610, 1585, 1702, 1780, 1836, 1901])',
          'tableCard = Card([CardHeader("渠道明细"), Table([colChannel, colCount, colShare])])',
          'colChannel = Col("渠道", ["线上商城", "线下门店", "小程序", "企业团购"])',
          'colCount = Col("订单量", [5820, 3120, 2480, 1060], "number")',
          'colShare = Col("占比", ["46.6%", "25.0%", "19.9%", "8.5%"])',
        ].join('\n'),
        'EXECUTING',
      ),
      renderOpenUi(
        'openui-1',
        '订单数据看板',
        [
          'root = Stack([header, kpis, chartCard, tableCard])',
          'header = CardHeader("订单月度看板", "数据截至 2026-08-25 · 演示数据")',
          'kpis = Stack([kpi1, kpi2, kpi3], "row", "m")',
          'kpi1 = Card([TextContent("订单总量", "small"), TextContent("12,480", "large-heavy")])',
          'kpi2 = Card([TextContent("环比增长", "small"), TextContent("+8.2%", "large-heavy")])',
          'kpi3 = Card([TextContent("待发货", "small"), TextContent("326", "large-heavy")])',
          'chartCard = Card([CardHeader("近 7 日订单趋势"), LineChart(["08-19", "08-20", "08-21", "08-22", "08-23", "08-24", "08-25"], [trendSeries])])',
          'trendSeries = Series("订单量", [1520, 1610, 1585, 1702, 1780, 1836, 1901])',
          'tableCard = Card([CardHeader("渠道明细"), Table([colChannel, colCount, colShare])])',
          'colChannel = Col("渠道", ["线上商城", "线下门店", "小程序", "企业团购"])',
          'colCount = Col("订单量", [5820, 3120, 2480, 1060], "number")',
          'colShare = Col("占比", ["46.6%", "25.0%", "19.9%", "8.5%"])',
        ].join('\n'),
      ),
      chat('看板已渲染。', true),
      finalResult(true, '看板已渲染。'),
    ],
  },
  {
    id: 'OPENUI_INTERACTIVE',
    label: 'OpenUI 交互',
    description: '内嵌可提交的 OpenUI 表单：下拉选择 + 输入框 + 主次按钮',
    verifies: 'OpenUI 表单交互（Form/Select/Input/Buttons + Action 回发）',
    events: [
      renderOpenUi(
        'openui-form',
        '发布确认',
        [
          'root = Stack([header, form])',
          'header = CardHeader("发布确认", "请核对发布信息后提交")',
          'form = Form("publish", actionButtons, [scopeControl, envControl, noteControl])',
          'actionButtons = Buttons([submitBtn, cancelBtn])',
          'submitBtn = Button("确认发布", Action([@Set($submitted, true)]), "primary")',
          'cancelBtn = Button("返回修改", null, "secondary")',
          'scopeControl = FormControl("发布范围", scopeSelect, "选择本次发布包含的变更范围")',
          'scopeSelect = Select("scope", [optAll, optCode, optDoc])',
          'optAll = SelectItem("all", "全部变更")',
          'optCode = SelectItem("code", "仅代码")',
          'optDoc = SelectItem("doc", "仅文档")',
          'envControl = FormControl("目标环境", envSelect, "")',
          'envSelect = Select("env", [envProd, envGray])',
          'envProd = SelectItem("prod", "生产环境")',
          'envGray = SelectItem("gray", "灰度环境")',
          'noteControl = FormControl("发布说明", noteInput, "")',
          'noteInput = Input("note", "一句话说明本次发布内容", "text")',
        ].join('\n'),
      ),
      chat('表单已就绪，可直接在组件内操作提交。', true),
      finalResult(true, '表单已就绪，可直接在组件内操作提交。'),
    ],
  },
  {
    id: 'INTERVENTION_MIXED',
    label: '混合干预场景',
    description: '权限 + ask-question + openui + 正常分片 + 终态',
    verifies: '多干预混合终态收敛',
    events: [
      think('复杂任务开始'),
      requestPermission('mix-perm', '执行 bash 命令', {
        command: 'git push origin main',
      }),
      processing('bash', 'FINISHED', 'mix-perm'),
      askQuestion('mix-ask', '确认执行？', [
        {
          name: 'choice',
          title: '执行确认',
          widget: 'radio',
          required: true,
          options: [
            { value: '是', label: '是，立即执行' },
            { value: '否', label: '否，先检查' },
          ],
        },
      ]),
      processing('nuwax_ask_question', 'FINISHED', 'mix-ask'),
      renderOpenUi(
        'mix-openui',
        '任务状态',
        [
          'root = Card([header, statusLine])',
          'header = CardHeader("任务状态")',
          'statusLine = Stack([statusText, tagText], "row", "s")',
          'statusText = TextContent("混合干预任务已完成", "default")',
          'tagText = TextContent("`done`", "small")',
        ].join('\n'),
      ),
      chat('混合任务完成', true),
      finalResult(true, '混合任务完成。'),
    ],
  },
  {
    id: 'RENDER_SHOWCASE',
    label: '渲染类型全景展示',
    description:
      '长任务串联全部渲染类型：Plan 推进 + 11 种 process 类型 + 文件 diff + 终端输出 + OpenUI inline + group 容器 + conversation 链接 + task-result',
    verifies: '全部自定义渲染类型一次看完（含 Plan 进度/耗时/退出码徽标）',
    events: [
      think('收到需求，我先梳理发布流程。'),
      think('需要先取数、再生成报表、最后部署上线。', true),
      planSteps('rs-plan', [
        { status: 'pending', content: '拉取订单数据' },
        { status: 'pending', content: '生成报表文件' },
        { status: 'pending', content: '部署发布上线' },
      ]),
      {
        ...planSteps('rs-plan', [
          { status: 'in_progress', content: '拉取订单数据' },
          { status: 'pending', content: '生成报表文件' },
          { status: 'pending', content: '部署发布上线' },
        ]),
        delayMs: 800,
      },
      // ── 取数阶段：多类型组件 ──
      // ToolCall 按真实抓包结构（kind/rawInput/description，toolCallId 为 call_* 格式）
      typedProcess('ToolCall', '终端执行 psql 查询订单表', 'call_rs_tool', {
        kind: 'execute',
        rawInput: {
          command:
            'psql -c "SELECT COUNT(*) FROM orders WHERE created_at >= \'2026-08-01\'"',
          description: '查询本月订单总量',
        },
      }),
      typedProcess('Mcp', 'nuwax-openui MCP 准备渲染环境', 'rs-mcp'),
      typedProcess('Knowledge', '知识库检索：报表口径说明', 'rs-knowledge'),
      typedProcess('Table', '数据表：orders_2026_08', 'rs-table'),
      typedProcess('Model', '模型调用：数据摘要生成', 'rs-model'),
      chat('数据已就绪，开始生成报表文件。'),
      {
        ...planSteps('rs-plan', [
          { status: 'completed', content: '拉取订单数据' },
          { status: 'in_progress', content: '生成报表文件' },
          { status: 'pending', content: '部署发布上线' },
        ]),
        delayMs: 800,
      },
      // ── 生成阶段：更多类型 + 文件 diff ──
      typedProcess('Skill', '技能：Excel 导出', 'rs-skill'),
      typedProcess('SubAgent', '子智能体：图表配色审查', 'rs-subagent'),
      typedProcess('Workflow', '工作流：报表发布流水线', 'rs-workflow'),
      typedProcess('Plugin', '插件：图表生成', 'rs-plugin'),
      processing('编辑文件 report/index.html', 'EXECUTING', 'rs-diff-1'),
      fileDiff('rs-diff-1', '编辑文件 report/index.html', [
        {
          path: 'report/index.html',
          oldText: '<title>月度报表 v1</title>',
          newText:
            '<title>月度报表 v2</title>\n<meta name="report-version" content="2">',
        },
        {
          path: 'report/styles.css',
          oldText: '.chart { color: #333; }',
          newText: '',
        },
      ]),
      fileDiff('rs-diff-2', '新增文件 report/summary.md', [
        {
          path: 'report/summary.md',
          oldText: '',
          newText: '# 2026-08 月度报表\n\n- 订单总量 12,480（环比 +8.2%）',
        },
      ]),
      typedProcess('Page', '打开页面：报表预览', 'rs-page', {
        uri: '/home/report',
        uri_type: 'Page',
      }),
      typedProcess('Event', '事件：心跳（不渲染）', 'rs-event'),
      {
        ...planSteps('rs-plan', [
          { status: 'completed', content: '拉取订单数据' },
          { status: 'completed', content: '生成报表文件' },
          { status: 'in_progress', content: '部署发布上线' },
        ]),
        delayMs: 800,
      },
      // ── 上线阶段：终端输出 + OpenUI + 收尾标签 ──
      terminalOutput('rs-terminal', '终端执行 pnpm build', {
        command: 'pnpm build',
        content: [
          'vite v5.4.21 building for production...',
          'transforming...',
          '✓ 42 modules transformed.',
          'dist/index.html                 0.46 kB │ gzip:  0.30 kB',
          'dist/assets/index-4f2a1b.js   182.35 kB │ gzip: 58.92 kB',
          '✓ built in 2.4s',
        ].join('\n'),
        exitCode: 0,
      }),
      renderOpenUi(
        'rs-openui',
        '订单月度看板',
        [
          'root = Stack([header, kpis, pieCard])',
          'header = CardHeader("订单月度看板", "OpenUI 渲染 · 2026-08")',
          'kpis = Stack([k1, k2], "row", "m")',
          'k1 = Card([TextContent("订单总量", "small"), TextContent("12,480", "large-heavy")])',
          'k2 = Card([TextContent("环比增长", "small"), TextContent("+8.2%", "large-heavy")])',
          'pieCard = Card([CardHeader("渠道占比"), PieChart(["线上商城", "线下门店", "小程序", "企业团购"], [5820, 3120, 2480, 1060], "donut")])',
        ].join('\n'),
      ),
      {
        ...planSteps(
          'rs-plan',
          [
            { status: 'completed', content: '拉取订单数据' },
            { status: 'completed', content: '生成报表文件' },
            { status: 'completed', content: '部署发布上线' },
          ],
          'FINISHED',
        ),
        delayMs: 800,
      },
      chat('发布完成，任务执行汇总如下。'),
      chat(
        '<div><markdown-custom-process-group autocollapse="true"><div><markdown-custom-process executeId="call_rs_tool" type="ToolCall" status="FINISHED" name="步骤一：数据查询"></markdown-custom-process></div><div><markdown-custom-process executeId="rs-workflow" type="Workflow" status="FINISHED" name="步骤二：报表生成"></markdown-custom-process></div><div><markdown-custom-process executeId="rs-page" type="Page" status="FINISHED" name="步骤三：部署发布"></markdown-custom-process></div></markdown-custom-process-group></div>',
        false,
      ),
      chat(
        '参考的历史版本会话：<conversation id="123" agentid="456">查看任务详情</conversation>',
        false,
      ),
      chat(
        '<task-result><description>月度报表页面</description><file>999999/report/index.html</file></task-result>',
        false,
      ),
      chat(
        '<task-result><description>数据明细导出</description><file>999999/report/summary.md</file></task-result>',
        true,
      ),
      finalResult(
        true,
        '发布完成，任务执行汇总如下。\n参考的历史版本会话：<conversation id="123" agentid="456">查看任务详情</conversation>\n<task-result><description>月度报表页面</description><file>999999/report/index.html</file></task-result>\n<task-result><description>数据明细导出</description><file>999999/report/summary.md</file></task-result>',
      ),
    ],
  },
  {
    id: 'ASK_DUPLICATE',
    label: '重复 ask 询问',
    description:
      '真实载荷：两次同 title 不同 requestId 的 AskQuestion，六种 widget 富表单',
    verifies: 'ask 去重按 requestId + 双卡不合并 + ASK_QUESTION 判别分支',
    events: [
      think('需要补充信息。'),
      askQuestionReal(
        '13f030d0c07547fe83fd6d43b624f0e0',
        '733e52ee48a8406b8f148de386092f47',
        '补充回复',
        RICH_ASK_FIELDS,
      ),
      {
        ...processing(
          'nuwax_ask_question',
          'FINISHED',
          '733e52ee48a8406b8f148de386092f47',
        ),
        delayMs: 2000,
      },
      chat('收到第一次回复，还需要确认执行偏好。'),
      askQuestionReal(
        'ed325c9eec724bce95ca6a05974b42e6',
        '449db35f985747bf8cd1645627bc2d8c',
        '补充回复',
        RICH_ASK_FIELDS,
      ),
      {
        ...processing(
          'nuwax_ask_question',
          'FINISHED',
          '449db35f985747bf8cd1645627bc2d8c',
        ),
        delayMs: 2000,
      },
      chat('信息齐备，开始执行。', true),
      finalResult(true, '信息齐备，开始执行。'),
    ],
  },
  {
    id: 'INTERVENTION_STACK',
    label: '多干预堆叠',
    description:
      '权限（四选项 + 文件编辑类）与 ask 同时悬挂，DockPanel 堆叠 FIFO 轮转',
    verifies: '一次只处理 front 卡 + 堆叠顺序 + 审批后顶卡',
    transport: 'keep-open',
    events: [
      think('批量变更前需要多重确认。'),
      requestPermission(
        'stack-exec',
        '执行 bash 命令: npm install',
        { command: 'npm install' },
        [
          { optionId: 'allow_once', name: '允许一次', kind: 'allow_once' },
          { optionId: 'allow_always', name: '始终允许', kind: 'allow_always' },
          { optionId: 'reject_once', name: '拒绝一次', kind: 'reject_once' },
          {
            optionId: 'reject_always',
            name: '始终拒绝',
            kind: 'reject_always',
          },
        ],
        'execute',
      ),
      requestPermission(
        'stack-edit',
        '编辑文件 src/app.tsx',
        {
          file_path: 'src/app.tsx',
          old_string: 'const DEBUG = true;',
          new_string: 'const DEBUG = false;',
        },
        [
          { optionId: 'allow_once', name: '允许一次', kind: 'allow_once' },
          { optionId: 'reject', name: '拒绝', kind: 'reject_once' },
        ],
        'edit',
      ),
      askQuestion('stack-ask', '确认执行范围？', [
        {
          name: 'scope',
          title: '执行范围',
          widget: 'radio',
          required: true,
          options: [
            { value: 'full', label: '全部变更' },
            { value: 'partial', label: '仅第一个文件' },
          ],
        },
      ]),
    ],
  },
  {
    id: 'MESSAGE_QUEUE_HOLDING',
    label: '消息队列（长执行）',
    description:
      '长时间执行悬挂中连续发送消息 → 进入待发队列面板（等待/立即发送/删除/编辑/重排）',
    verifies: 'MessageQueue 面板展示与停止后 flush',
    transport: 'keep-open',
    events: [
      think('长时间批量任务开始。'),
      chat('正在处理第一批数据，预计需要较长时间……'),
      heartbeat(),
      { ...heartbeat(), delayMs: 1500 },
      { ...heartbeat(), delayMs: 1500 },
      { ...heartbeat(), delayMs: 1500 },
      chat('第一批完成，正在处理第二批……'),
      { ...heartbeat(), delayMs: 1500 },
      { ...heartbeat(), delayMs: 1500 },
    ],
  },
  {
    id: 'LATE_TOOL_UPDATE',
    label: '跨轮迟到工具输出',
    description:
      '上一轮已回答，后台命令的完成输出在下一轮到达，仍更新原工具位置',
    verifies: '按 executeId 保留工具归属、原消息完成态和下一轮正文',
    transport: 'sub-only',
    entry: 'resume',
    initialMessages: [
      {
        id: 'late-user-old',
        role: 'USER',
        messageType: 'USER',
        text: '启动后台服务',
        requestId: 'mock-req-old',
        status: 'complete',
        time: Date.now() - 60_000,
      },
      {
        id: 'late-assistant-old',
        role: 'ASSISTANT',
        messageType: 'ASSISTANT',
        status: 'complete',
        requestId: 'mock-req-old',
        text: '<div><markdown-custom-process executeId="late-server" type="ToolCall" name="node%20server.js" status="FINISHED"></markdown-custom-process></div>\n\n上一轮最终回答：服务已启动。',
        thinkingFinished: true,
        processingList: [
          {
            executeId: 'late-server',
            type: 'ToolCall',
            name: 'node server.js',
            status: 'FINISHED',
            result: {
              executeId: 'late-server',
              input: { command: 'node server.js' },
            },
          },
        ],
        time: Date.now() - 50_000,
      },
      {
        id: 'late-user-new',
        role: 'USER',
        messageType: 'USER',
        text: '继续检查新任务',
        requestId: req('1'),
        status: 'complete',
        time: Date.now() - 10_000,
      },
      {
        id: 'late-assistant-new',
        role: 'ASSISTANT',
        messageType: 'ASSISTANT',
        text: '本轮开始。',
        requestId: req('1'),
        status: 'loading',
        time: Date.now() - 5_000,
      },
    ],
    events: [
      processing('node server.js', 'FINISHED', 'late-server', undefined, {
        input: { command: 'node server.js' },
        data: '迟到的服务输出',
      }),
      processing('检查新任务', 'FINISHED', 'late-current'),
      chat('本轮最终回答：检查完成。', true),
      finalResult(true, '本轮最终回答：检查完成。'),
    ],
  },
  {
    id: 'SESSION_RESUME',
    label: '会话续接',
    description:
      'EXECUTING 半途快照 → 刷新重进 → sub 流续接剩余输出 → 轮询详情同步终态',
    verifies: '详情快照装载 + sub 续接 + 轮询状态同步',
    transport: 'sub-only',
    entry: 'resume',
    // 半途快照：详情接口返回给页面的 initialMessages（用户消息 + 执行中 assistant 中间态）
    initialMessages: [
      {
        id: 'resume-user-1',
        role: 'USER',
        messageType: 'USER',
        type: 'CHAT',
        status: 'complete',
        text: '帮我优化首页的加载速度',
        time: Date.now() - 60_000,
      },
      {
        id: 'resume-assistant-1',
        role: 'ASSISTANT',
        messageType: 'ASSISTANT',
        type: 'CHAT',
        status: 'loading',
        text: '我先对首页做一次性能审计，定位加载瓶颈。',
        thinkingFinished: true,
        processingList: [
          {
            executeId: 'resume-tool-1',
            name: '终端执行 lighthouse 审计',
            type: 'ToolCall',
            status: 'EXECUTING',
            targetId: -1,
            result: { executeId: 'resume-tool-1', startTime: Date.now() },
          },
        ],
        time: Date.now() - 30_000,
      },
    ],
    // sub 流从断点继续：完成执行中工具 → 剩余分片 → 终态
    events: [
      processing('终端执行 lighthouse 审计', 'FINISHED', 'resume-tool-1'),
      chat('审计完成，发现三个瓶颈：'),
      chat('首屏资源体积过大、图片未做压缩、关键接口串行请求。'),
      chat('对应的优化方案与预估收益已列出。', true),
      finalResult(
        true,
        '审计完成，发现三个瓶颈：首屏资源体积过大、图片未做压缩、关键接口串行请求。对应的优化方案与预估收益已列出。',
      ),
    ],
  },
  {
    id: 'HEARTBEAT_ONLY',
    label: '仅心跳（长空闲）',
    description: '流空闲期仅心跳事件，最终正常完成',
    verifies: '看门狗不误杀',
    events: [
      think('开始处理', true),
      heartbeat(),
      { ...heartbeat(), delayMs: 1000 },
      { ...heartbeat(), delayMs: 1000 },
      { ...heartbeat(), delayMs: 1000 },
      { ...heartbeat(), delayMs: 1000 },
      chat('处理完成', true),
      finalResult(true, '处理完成。'),
    ],
  },
  {
    id: 'CANCELLED_BY_BACKEND',
    label: '后端取消',
    description: 'FINAL_RESULT stop_reason=cancelled',
    verifies: 'CANCEL 终态',
    events: [
      chat('正在执行', false),
      finalResult(false, '', { stop_reason: 'cancelled', reason: 'cancelled' }),
    ],
  },
  {
    // 真实时长版 HEARTBEAT_ONLY：80s 空闲窗（20s × 4 心跳）超过 60s 看门狗
    // 阈值（fetchEventSourceConversationInfo：60s 空闲断连、5s 检查），
    // 验证心跳维活下看门狗不误杀。
    id: 'HEARTBEAT_REAL',
    label: '真实心跳（80s 空闲）',
    description: '真实时长：80s 空闲期仅心跳（间隔 20s），看门狗不应断连',
    verifies: '看门狗不误杀（真实 60s+ 空闲窗）',
    realTiming: true,
    events: [
      think('收到，开始执行需要较长时间的任务。'),
      heartbeat(),
      { ...heartbeat(), delayMs: 20_000 },
      { ...heartbeat(), delayMs: 20_000 },
      { ...heartbeat(), delayMs: 20_000 },
      { ...heartbeat(), delayMs: 20_000 },
      chat('长时间任务执行完成。', true),
      finalResult(true, '长时间任务执行完成。'),
    ],
  },
  {
    // 对齐 1654471 事故形态：FINAL_RESULT 后服务端不关连接、以心跳维活，
    // 154s 后送达迟到 MESSAGE 分片。若不补心跳，60s 看门狗会 abort 连接，
    // 迟到分片永远送不到 shouldDropLateMessageChunk 守卫——测到的只是看门狗。
    // 迟到分片带标记文本，E2E 断言其不出现在页面（守卫丢弃证据）。
    id: 'LATE_CHUNK_SLOW',
    label: '迟到分片（真实 154s）',
    description:
      '真实时长：FINAL_RESULT 后心跳维活 150s，迟到 MESSAGE 分片应被终态守卫丢弃',
    verifies: 'shouldDropLateMessageChunk（真实看门狗环境下）',
    realTiming: true,
    events: [
      chat('主体输出完成。', true),
      finalResult(true, '主体输出完成。'),
      heartbeat(),
      { ...heartbeat(), delayMs: 25_000 },
      { ...heartbeat(), delayMs: 25_000 },
      { ...heartbeat(), delayMs: 25_000 },
      { ...heartbeat(), delayMs: 25_000 },
      { ...heartbeat(), delayMs: 25_000 },
      { ...heartbeat(), delayMs: 25_000 },
      chat('[迟到分片-应被守卫丢弃]', false),
    ],
  },
  {
    id: 'RENDERER_SHOWCASE',
    label: 'V2 渲染器结构全景',
    description:
      'V2 工作轨迹渲染演示：多轮思考 × 连续工具 × 子智能体 × 中间说明 → 两级折叠轨迹 + 最终回答常显（?conversationRenderer=v2 查看）',
    verifies:
      'V2 投影结构：reasoning/tool/subagent/narration 节点顺序 + finalResult.outputText 作为最终回答 + 指标计数',
    events: [
      think(
        '用户要一份竞品分析。我先确定信息源，再用检索工具收集资料，关键结论交给子智能体复核。',
      ),
      processing('检索竞品资料', 'EXECUTING', 'rs-search'),
      processing('检索竞品资料', 'FINISHED', 'rs-search'),
      think('资料齐了，接下来抓取定价页并让子智能体复核数字。', true),
      processing('抓取定价页', 'EXECUTING', 'rs-fetch'),
      processing('抓取定价页', 'FINISHED', 'rs-fetch'),
      processing('子智能体复核数据', 'EXECUTING', 'rs-subagent', {
        type: 'SubAgent',
      }),
      processing('子智能体复核数据', 'FINISHED', 'rs-subagent', {
        type: 'SubAgent',
      }),
      chat('定价数据已复核，正在汇总。'),
      chat(
        '竞品分析完成：三家定价与功能矩阵已核对，结论以最终回答为准。',
        true,
      ),
      finalResult(
        true,
        '竞品分析完成：三家定价与功能矩阵已核对，结论以最终回答为准。',
      ),
    ].map((event) => ({ ...event, delayMs: event.delayMs ?? 150 })),
  },
  {
    id: 'V2_GROUPED_TOOL_TRACE',
    label: 'V2 三层工具分组轨迹',
    description:
      '两段被过程正文切开的连续工具组，覆盖重复读取/编辑/命令、运行转终态、失败组与单工具',
    verifies:
      '整轮轨迹 → 工具组 → 单项详情三层 disclosure；真实 kind=execute/read/edit 协议载荷；终态自动收起',
    events: [
      think('先读取相关文件和脚本，再实施修改。', true),
      protocolTool('group-read-1', '读取 renderer-v2.md', 'read', 'EXECUTING', {
        file_path: 'docs/conversation/renderer-v2.md',
        line_start: 1,
      }),
      protocolTool(
        'group-read-1',
        '读取 renderer-v2.md',
        'read',
        'FINISHED',
        { file_path: 'docs/conversation/renderer-v2.md', line_start: 1 },
        '# V2 会话渲染器\n\n当前为两层轨迹。',
      ),
      protocolTool(
        'group-read-2',
        '读取 WorkTraceDisclosure.tsx',
        'read',
        'FINISHED',
        {
          file_path:
            'src/features/conversation/presentation-v2/react/WorkTraceDisclosure.tsx',
          line_start: 1,
          line_end: 80,
        },
        'const WorkTraceDisclosure = () => { /* ... */ };',
      ),
      protocolTool(
        'group-run-1',
        '运行分组纯函数测试',
        'execute',
        'FINISHED',
        { command: 'npx vitest run tests/conversation/traceItems.test.ts' },
        [
          {
            type: 'terminal',
            command: 'npx vitest run tests/conversation/traceItems.test.ts',
            content: '✓ 11 tests passed',
            exitCode: 0,
          },
        ],
      ),
      chat('边界与分组规则已确认，开始修改组件和样式。'),
      protocolTool(
        'group-edit-1',
        '编辑 WorkTraceDisclosure.tsx',
        'edit',
        'FINISHED',
        {
          file_path:
            'src/features/conversation/presentation-v2/react/WorkTraceDisclosure.tsx',
        },
        [
          {
            type: 'diff',
            path: 'src/features/conversation/presentation-v2/react/WorkTraceDisclosure.tsx',
            oldText: 'return nodes.map(renderNode);',
            newText: 'return traceItems.map(renderTraceItem);',
          },
        ],
      ),
      protocolTool(
        'group-edit-2',
        '编辑 index.less',
        'edit',
        'FINISHED',
        {
          file_path:
            'src/features/conversation/presentation-v2/react/index.less',
        },
        [
          {
            type: 'diff',
            path: 'src/features/conversation/presentation-v2/react/index.less',
            oldText: 'border: 1px solid #f0f0f0;',
            newText: 'border-bottom: 1px solid var(--v2-color-border);',
          },
        ],
      ),
      protocolTool(
        'group-run-2',
        '运行会话合同测试',
        'execute',
        'EXECUTING',
        { command: 'npm run test:conversation' },
        [
          {
            type: 'terminal',
            command: 'npm run test:conversation',
            content: 'RUN v2.1.9 /Users/apple/workspace/nuwax',
          },
        ],
      ),
      protocolTool(
        'group-run-2',
        '运行会话合同测试',
        'execute',
        'FAILED',
        { command: 'npm run test:conversation' },
        [
          {
            type: 'terminal',
            command: 'npm run test:conversation',
            content: '1 test failed: historical trace expected expanded',
            exitCode: 1,
          },
        ],
      ),
      chat('分组渲染已完成；最后单独检查浏览器结果。'),
      protocolTool(
        'group-browser-1',
        '打开 Mock Chat 验收页',
        'browser',
        'FINISHED',
        { url: 'http://localhost:3000/mock-chat', reuse: true },
        {
          title: '会话状态机故障注入验收',
          url: 'http://localhost:3000/mock-chat',
          summary: 'V2_GROUPED_TOOL_TRACE 场景已显示。',
        },
      ),
      chat('V2 三层工具分组示例已准备完成。', true),
      finalResult(true, 'V2 三层工具分组示例已准备完成。'),
    ].map((event) => ({ ...event, delayMs: event.delayMs ?? 650 })),
  },
  {
    id: 'TOOL_RENDERING_TYPED',
    label: '工具调用类型化展开',
    description:
      '对齐参考稿逐类验收：技能、浏览器结果、终端命令/输出、文件读取、文件 Diff、搜索结果、待办计划与通用兜底',
    verifies:
      '不同工具使用各自图标和内容形态；终端严格只有参数(command)+结果(stdout)两个独立滚动区且不重复',
    events: [
      think('我先读取技能与环境，再执行命令、检查文件并更新任务清单。'),
      typedProcess('Skill', 'browser:control-in-app-browser', 'typed-skill', {
        skill_content: [
          '# Skill: control-in-app-browser',
          '',
          'Use this skill for browser and web-UI tasks: opening pages, inspecting visible state, clicking controls and taking screenshots.',
        ].join('\n'),
      }),
      typedProcess(
        'Page',
        '打开浏览器连接',
        'typed-browser',
        { browser: 'Nuwax In-app Browser', reuse: true },
        [
          '# Selected Browser',
          '— Name: Nuwax In-app Browser',
          '— Type: in-app',
          '— State: ready',
          '',
          'Reuse this browser wrapper in every fresh browser call.',
        ].join('\n'),
      ),
      terminalOutput('typed-terminal', '终端', {
        command:
          'cd /Users/apple/workspace/nuwax && rg -n "TRACE_HAIRLINE" mock/conversationScenarios.ts | head -3',
        content: [
          "39:  | 'TRACE_HAIRLINE'",
          "1605:    id: 'TRACE_HAIRLINE',",
          '场景数据读取完成。',
        ].join('\n'),
        exitCode: 0,
      }),
      typedProcess(
        'ToolCall',
        '读取 conversationScenarios.ts',
        'typed-read',
        { path: 'mock/conversationScenarios.ts', line_start: 1, line_end: 40 },
        [
          'export type MockScenarioId =',
          "  | 'NORMAL_SINGLE'",
          "  | 'TOOL_RENDERING_TYPED';",
        ].join('\n'),
      ),
      fileDiff('typed-edit', '编辑 conversationScenarios.ts', [
        {
          path: 'mock/conversationScenarios.ts',
          oldText: "| 'TRACE_HAIRLINE'",
          newText: "| 'TOOL_RENDERING_TYPED'\n| 'TRACE_HAIRLINE'",
        },
      ]),
      typedProcess(
        'Knowledge',
        '查询工具渲染规范',
        'typed-search',
        { query: '工具调用展开态 参数 结果 独立滚动' },
        {
          matches: 3,
          summary:
            '终端、Diff、Plan 使用专属形态；技能展示正文；未知工具降级为参数/结果。',
        },
      ),
      planSteps(
        'typed-todo',
        [
          { status: 'completed', content: '恢复参考图和原始要求' },
          { status: 'completed', content: '修复终端重复渲染' },
          { status: 'in_progress', content: '逐类完成浏览器验收' },
          { status: 'pending', content: '提交变更' },
        ],
        'FINISHED',
      ),
      typedProcess(
        'Plugin',
        '同步验收摘要',
        'typed-generic',
        { target: 'mock-chat', mode: 'typed-rendering' },
        { success: true, scenario: 'TOOL_RENDERING_TYPED' },
      ),
      chat('工具类型化展开示例已准备完成。', true),
      finalResult(true, '工具类型化展开示例已准备完成。'),
    ].map((event) => ({ ...event, delayMs: event.delayMs ?? 500 })),
  },
  {
    id: 'TRACE_HAIRLINE',
    label: 'hairline 工作轨迹(真实会话回放)',
    description:
      '真实会话(1561455「东的测试云电脑」nuwa-browser 全链路测试)数据回放:7 次工具调用 · 1 条消息 · 已工作 1 分 0 秒 → hairline 折叠条 + 终态自动收起(?conversationRenderer=v2 查看)',
    verifies:
      '70887be28 hairline 折叠条(无卡片边框/箭头在文字右侧/运行态仅工作时长)+ ce87ce9e2 终态自动收起;数据取自真实会话页渲染内容',
    events: [
      think(
        '测试 nuwa-browser skill 全链路:连接 → 任务空间 → 开页 → 快照 → 交互 → 截图。',
      ),
      processing('连接桌面应用(CLI 直连)', 'EXECUTING', 'nb-connect'),
      processing(
        '连接桌面应用(CLI 直连)',
        'FINISHED',
        'nb-connect',
        undefined,
        {
          input: {
            command:
              "nuwa-browser <<'EOF'\nconst task = await taskSpaces.useOrCreate('nuwa-browser 测试')\nawait browser.openOrReuseTab('https://nuwax.com', { wait: true, timeout: 20000 })\nawait page.waitForLoadState('networkidle')\nconst info = await page.info()\nconsole.log('url: ' + info.url)\nconsole.log('title: ' + info.title)\n\nawait taskSpaces.complete(task.id, { keep: false })\nEOF",
            description: '用 nuwa-browser 打开 nuwax.com 并读取标题',
          },
          data: [
            {
              type: 'terminal',
              command: "nuwa-browser <<'EOF' …",
              content:
                'IPC 连接成功(桌面应用 pid 4821,版本 0.12.3)\n任务空间 #2 已创建\n页面加载完成: nuwax.com',
              exitCode: 0,
            },
          ],
        },
      ),
      processing('任务空间 useOrCreate', 'EXECUTING', 'nb-space'),
      processing('任务空间 useOrCreate', 'FINISHED', 'nb-space', undefined, {
        input: { action: 'useOrCreate', label: 'nuwa-browser 测试' },
        data: '创建任务空间 #2(支持跨轮复用,结束时 complete 清理)',
      }),
      processing('打开网页 nuwax.com', 'EXECUTING', 'nb-open'),
      processing('打开网页 nuwax.com', 'FINISHED', 'nb-open', undefined, {
        input: { url: 'https://nuwax.com', reuse: true },
        data: {
          title: 'A女娲Nuwax - 新一代AI应用设计、开发、实践平台',
          loadMs: 1830,
          reused: false,
        },
      }),
      processing('文本快照 page.snapshot', 'EXECUTING', 'nb-snapshot'),
      processing(
        '文本快照 page.snapshot',
        'FINISHED',
        'nb-snapshot',
        undefined,
        {
          input: { mode: 'ax', maxChars: 30000 },
          data: '27705 字符 AX 树,带 [ref=N] 标注。片段:banner "A女娲Nuwax…" [ref=@1] navigation [ref=@12] link "免费开始" [ref=@154] …(共 62 链接 / 5 按钮)',
        },
      ),
      processing('JS 执行 page.evaluate', 'EXECUTING', 'nb-eval'),
      processing('JS 执行 page.evaluate', 'FINISHED', 'nb-eval', undefined, {
        input: {
          expr: '({links: document.querySelectorAll("a").length, buttons: document.querySelectorAll("button").length, lang: document.documentElement.lang})',
        },
        data: { links: 62, buttons: 5, lang: 'zh-CN' },
      }),
      processing(
        "点击交互 page.locator('@154').click",
        'EXECUTING',
        'nb-click',
      ),
      processing(
        "点击交互 page.locator('@154').click",
        'FINISHED',
        'nb-click',
        undefined,
        {
          input: { ref: '@154', expectation: '免费开始' },
          data: '点击成功,跳转到登录页 /Login(跨轮 ref 复用验证通过)',
        },
      ),
      processing('截图 page.screenshot', 'EXECUTING', 'nb-shot'),
      processing('截图 page.screenshot', 'FINISHED', 'nb-shot', undefined, {
        input: { fullPage: false, viewport: '1274x666' },
        data: '/tmp/ego-browser-shot-5638-1.png(实测返回文件路径字符串,而非 {path, bytes} 对象)',
      }),
      chat(
        "✅ nuwa-browser 测试完成,全链路正常。测试报告如下:\n\n## 测试结果总览\n\n| 测试项 | 方法 | 结果 |\n| --- | --- | --- |\n| 应用连接(IPC) | CLI 直连桌面应用 | ✅ 正常 |\n| 任务空间 | taskSpaces.useOrCreate / 跨轮复用 / complete | ✅ 创建 → 复用 → 关闭全通 |\n| 打开网页 | browser.openOrReuseTab | ✅ 加载 nuwax.com 成功 |\n| 文本快照 | page.snapshot() | ✅ 27705 字符 AX 树,带 [ref=N] 标注 |\n| 页面信息 | page.info() | ✅ 正确返回 URL / 标题 / 视口 1274x666 |\n| JS 执行 | page.evaluate() | ✅ 提取到 62 链接 / 5 按钮 / lang=zh-CN |\n| 点击交互 | page.locator('@154').click() | ✅ 点击「免费开始」成功跳转到登录页 |\n| 导航 | page.goto() 返回首页 | ✅ 正常 |\n| 截图 | page.screenshot() | ✅ 生成 PNG(实测返回文件路径字符串,而非文档暗示的对象) |",
      ),
      chat(
        '\n\n## 两个实测发现(与文档略有出入)\n\n1. `page.screenshot()` 返回值是**文件路径字符串**(如 `/tmp/ego-browser-shot-5638-1.png`),不是 `{path, bytes}` 对象 —— 用的时候直接拿返回值当路径读即可。\n2. **跨轮 ref 有效**:上一轮快照里的 `@154` 在下一轮 heredoc 中仍可点击成功,比文档说的「refs 仅在下次快照前有效」更宽松(同一页面未变化时)。\n\n任务空间已按规范用 `taskSpaces.complete(2, { keep: false })` 清理干净,无残留标签页。这个 skill 可以放心用了 —— 需要抓数据、自动化操作网页、或者批量采集(ego.collect)随时说。',
        true,
      ),
      finalResult(
        true,
        "✅ nuwa-browser 测试完成,全链路正常。测试报告如下:\n\n## 测试结果总览\n\n| 测试项 | 方法 | 结果 |\n| --- | --- | --- |\n| 应用连接(IPC) | CLI 直连桌面应用 | ✅ 正常 |\n| 任务空间 | taskSpaces.useOrCreate / 跨轮复用 / complete | ✅ 创建 → 复用 → 关闭全通 |\n| 打开网页 | browser.openOrReuseTab | ✅ 加载 nuwax.com 成功 |\n| 文本快照 | page.snapshot() | ✅ 27705 字符 AX 树,带 [ref=N] 标注 |\n| 页面信息 | page.info() | ✅ 正确返回 URL / 标题 / 视口 1274x666 |\n| JS 执行 | page.evaluate() | ✅ 提取到 62 链接 / 5 按钮 / lang=zh-CN |\n| 点击交互 | page.locator('@154').click() | ✅ 点击「免费开始」成功跳转到登录页 |\n| 导航 | page.goto() 返回首页 | ✅ 正常 |\n| 截图 | page.screenshot() | ✅ 生成 PNG(实测返回文件路径字符串,而非文档暗示的对象) |\n\n## 两个实测发现(与文档略有出入)\n\n1. `page.screenshot()` 返回值是**文件路径字符串**(如 `/tmp/ego-browser-shot-5638-1.png`),不是 `{path, bytes}` 对象 —— 用的时候直接拿返回值当路径读即可。\n2. **跨轮 ref 有效**:上一轮快照里的 `@154` 在下一轮 heredoc 中仍可点击成功,比文档说的「refs 仅在下次快照前有效」更宽松(同一页面未变化时)。\n\n任务空间已按规范用 `taskSpaces.complete(2, { keep: false })` 清理干净,无残留标签页。这个 skill 可以放心用了 —— 需要抓数据、自动化操作网页、或者批量采集(ego.collect)随时说。",
        {
          startTime: Date.now() - 60_000,
          endTime: Date.now(),
        },
      ),
    ].map((event) => ({ ...event, delayMs: event.delayMs ?? 700 })),
  },
];

/** 根据 id 查找场景 */
export function getScenario(id: string): MockScenario | undefined {
  return MOCK_SCENARIOS.find((s) => s.id === id);
}
