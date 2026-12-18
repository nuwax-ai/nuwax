import type {
  AgentMode,
  McpAskInteraction,
} from '@/components/business-component/AgentIntervention';
import type {
  AssistantRoleEnum,
  ConversationEventTypeEnum,
  ExpandPageAreaEnum,
  HideChatAreaEnum,
  HideDesktopEnum,
  MessageModeEnum,
  MessageTypeEnum,
  TaskStatus,
  TaskTypeEnum,
} from '@/types/enums/agent';
import { AgentComponentTypeEnum } from '@/types/enums/agent';
import type { MessageStatusEnum } from '@/types/enums/common';
import { ProcessingEnum } from '@/types/enums/common';
import type { AgentTypeEnum, OpenCloseEnum } from '@/types/enums/space';
import type {
  AgentCardInfo,
  AgentManualComponentInfo,
  AgentSelectedComponentInfo,
  AgentStatisticsInfo,
  CreatorInfo,
  GuidQuestionDto,
} from '@/types/interfaces/agent';
import { CardBindConfig, CardDataInfo } from '@/types/interfaces/cardInfo';
import type {
  BindConfigWithSub,
  UploadFileInfo,
} from '@/types/interfaces/common';
import type { RcoderAcpPermissionInteraction } from './acpPermission';
import type { SelectedDocInfo } from './repo';

// 会话聊天消息
export interface ConversationChatMessage {
  attachments?: AttachmentFile[];
  ext: string;
  // 是否完成
  finished: boolean;
  // 唯一标识
  id: string;
  // 可用值:USER,ASSISTANT,SYSTEM,TOOL
  messageType: MessageTypeEnum;
  metadata: object;
  // assistant 模型回复；user 用户消息,可用值:USER,ASSISTANT,SYSTEM,FUNCTION
  role: AssistantRoleEnum;
  text: string;
  think: string;
  time: number;
  // 可用值:CHAT,GUID,QUESTION,ANSWER
  type: MessageModeEnum;
}

// 会话调用插件、工作流等的过程数据
export interface ProcessingData {
  targetId: number;
  name: string;
  type: AgentComponentTypeEnum;
  status: ProcessingEnum;
  result: {
    id: number;
    name: string;
    type: AgentComponentTypeEnum;
    success: boolean;
    error: string;
    data: unknown;
    startTime: number;
    endTime: number;
    input: {
      query: string;
    };
  };
  // 卡片绑定配置信息
  cardBindConfig: CardBindConfig;
  // 卡片数据
  cardData: CardDataInfo[] | CardDataInfo;
}

// 调试结果
export interface ExecuteResultInfo {
  data: unknown;
  error: string;
  id: number;
  icon: string;
  // 可能是字符串，也可能是object，需要根据具体情况处理
  input: unknown;
  name: string;
  startTime: number;
  endTime: number;
  success: boolean;
  type: AgentComponentTypeEnum;
  innerExecuteInfo: unknown;
  executeId: string;
  kind: unknown;
  locations: unknown;
}

// 会话聊天"FINAL_RESULT", 用于会话底部显示时间
export interface ConversationFinalResult {
  completionTokens: number;
  componentExecuteResults: ExecuteResultInfo[];
  endTime: number;
  error: string;
  /** 业务错误原因。CREDIT_INSUFFICIENT 表示积分不足，需提示增购 */
  errorReason?: string;
  outputText: string;
  promptTokens: number;
  startTime: number;
  success: boolean;
  totalTokens: number;
}

// 会话聊天响应数据
export interface ConversationChatResponse {
  completed: boolean;
  data:
    | ConversationChatMessage
    | ConversationFinalResult
    | ProcessingData
    | any;
  error: string;
  eventType: ConversationEventTypeEnum;
  requestId: string;
}

// 附加文件信息
export interface AttachmentFile {
  fileKey: string;
  // 文件URL
  fileUrl: string;
  // 文件名
  fileName: string;
  // 文件类型
  mimeType: string;
}

// 发送消息参数（组件内部使用）
export interface SendMessageParams {
  // 会话ID
  id: number;
  // 消息内容
  messageInfo: string;
  // 附件列表
  files?: UploadFileInfo[];
  // 选中的组件列表
  infos?: AgentSelectedComponentInfo[];
  // 变量参数，前端需要根据agent配置组装参数
  variableParams?: Record<string, string | number>;
  // 沙盒ID
  sandboxId?: string;
  // 是否调试模式
  debug?: boolean;
  // 是否同步会话记录，默认同步
  isSync?: boolean;
  // 会话数据
  data?: any;
  // 技能ID列表
  skillIds?: number[];
  // 选中的资料库文档列表（空间文档仓库页面）
  selectedDocs?: SelectedDocInfo[];
  // 模型ID
  modelId?: number;
  // Agent mode, 默认 yolo
  agentMode?: AgentMode;
}

// 会话参数
export interface ConversationChatParams {
  // 会话唯一标识
  conversationId: number;
  // 变量参数，前端需要根据agent配置组装参数
  variableParams?: Record<string, string | number>;
  // chat消息
  message: string;
  // 附件列表
  attachments: AttachmentFile[];
  // 是否调试模式
  debug: boolean;
  selectedComponents: AgentSelectedComponentInfo[];
  // 沙盒ID
  sandboxId?: string;
  // 技能ID列表
  skillIds?: number[];
  // 选中的资料库文档列表（空间文档仓库页面）
  selectedDocs?: SelectedDocInfo[];
  // 模型ID
  modelId?: number;
  // Agent mode, 默认 yolo
  agentMode?: AgentMode;
}

// 临时会话参数
export interface TempConversationChatParams {
  // 链接Key
  chatKey: string;
  // 会话唯一标识
  conversationUid: string;
  variableParams?: Record<string, string | number> | null;
  // chat消息
  message: string;
  // 附件列表
  attachments: AttachmentFile[];
  selectedComponents: AgentSelectedComponentInfo[];
}

// 智能体会话问题建议输入参数
export interface ConversationChatSuggestParams extends ConversationChatParams {
  // 变量参数，前端需要根据agent配置组装参数
  variableParams?: {
    [key: string]: any;
  };
}

// 创建会话输入参数
export interface ConversationCreateParams {
  // 智能体ID
  agentId: number;
  // 开发模式
  devMode: boolean;
  variables?: Record<string, string | number> | null;
  /**
   * 会话沙箱 ID（用户个人电脑或云端沙箱）。
   * 发起会话时选择了个人电脑则携带（wiki #17：选择个人电脑时可选目录）。
   * 类型（bug2443）：数字形态 id 为 number；非数字形态（新沙箱）以字符串
   * 透传，后端字段需放宽为字符串后即可放行（前端勿 Number() 转 NaN）。
   */
  sandboxId?: number | string;
  /**
   * 会话工作目录，仅当 sandboxId 为用户个人电脑（USER 类型沙箱）时生效。
   */
  workspacePath?: string;
  /** 项目外选择个人目录时，后端隐式创建常规项目的所属空间 */
  spaceId?: number;
  /**
   * 关联项目 ID（首页项目上框：已有项目下直接新建会话时携带，
   * 后端按此把会话绑定到项目，不再隐式建项目）。
   */
  projectId?: number;
  /**
   * 关联项目类型（UserApp=全栈 / NormalProject=常规）。
   * 携带 projectId 时后端必填（2026-09-12 实测缺省报「项目类型不能为空」）。
   */
  projectType?: AgentComponentTypeEnum;
  /**
   * 项目绑定的调试智能体 ID（全栈项目上框时携带，值为当前选中的
   * 全栈类智能体）。
   */
  devAgentId?: number;
}

// 消息查询过程信息
export interface ProcessingInfo {
  executeId?: string;
  cardBindConfig: AgentCardInfo;
  name: string;
  /** 执行结果；流式阶段或异常时后端可能返回 null */
  result: ExecuteResultInfo | null;
  status: ProcessingEnum;
  targetId: number;
  type: AgentComponentTypeEnum;
  // 执行消息
  executingMessage?: string;
  // 卡片数据
  cardData?: unknown;
  // 页面参数配置
  pageArgConfig?: unknown;
  // 子事件类型
  subEventType: 'OPEN_DESKTOP' | null;
}

// 消息问答扩展信息
export interface MessageQuestionExtInfo {
  uuid: string;
  index: string;
  content: string;
  nextNodeIds: string;
}

// 会话消息列表，会话列表查询时不会返回该字段值
export interface ChatMessageDto {
  // 消息ID
  id: number | string;
  // assistant 模型回复；user 用户消息,可用值:USER,ASSISTANT,SYSTEM,FUNCTION
  role: AssistantRoleEnum;
  // 可用值:CHAT,THINK,GUID,QUESTION,ANSWER
  type?: MessageModeEnum;
  // 消息内容，其中附件放在.*?标签中
  text?: string;
  // 思考内容
  think?: string;
  // 引用消息内容
  quotedText?: string;
  // 消息时间
  time: string;
  // 消息附件
  attachments?: AttachmentFile[];
  // 消息问答扩展信息
  ext?: MessageQuestionExtInfo[];
  finished?: boolean;
  // 完成原因
  finishReason?: string;
  // 执行过程输出数据
  componentExecutedList: any[];
  metadata?: unknown;
  // 可用值:USER,ASSISTANT,SYSTEM,TOOL
  messageType: MessageTypeEnum;
  // 请求ID
  requestId?: string;
}

// 会话消息信息
export interface MessageInfo extends ChatMessageDto {
  /** 乐观消息落库后仍保持不变的前端渲染标识。 */
  clientRenderKey?: string;
  /** 恢复流终稿暂贴到服务端空占位，等待同轮正式终稿。 */
  resumeFinalPendingPersistence?: boolean;
  index: number;
  // 租户ID
  tenantId: number;
  // 消息发送方类型, User、Agent,可用值:USER,AGENT
  senderType: string;
  // 消息发送方ID
  senderId: string;
  // 关联用户ID
  userId: number;
  // 关联的agentID
  agentId: number;
  // 消息状态，可选值为 loading | incomplete | complete | error
  status?: MessageStatusEnum;
  /** 思考流是否已收到结束分片；未设置时按历史消息状态兼容处理。 */
  thinkingFinished?: boolean;
  /** 思考内容按轮次分块（前端流式态），与 text 内联思考标签的轮次一一对应。 */
  thinkBlocks?: string[];
  // 自定义添加字段：chat 会话结果
  finalResult?: ConversationFinalResult;
  // 消息查询过程信息
  processingList?: ProcessingInfo[];
  // ACP 权限审批交互
  acpPermissionInteractions?: RcoderAcpPermissionInteraction[];
  /** MCP ask/question 交互（toolName: nuwax_ask_question） */
  mcpAskInteractions?: McpAskInteraction[];
}

// 查询会话信息
export interface ConversationInfo {
  // 会话ID
  id: number;
  tenantId: number;
  userId: number;
  // 会话UUID
  uid: string;
  // 智能体ID
  agentId: number;
  // 会话主题
  topic: string;
  // 会话主题是否更新
  topicUpdated: number;
  // 会话摘要，当开启长期记忆时，会对每次会话进行总结
  summary: string;
  /** 服务端会话置顶状态 */
  pinned?: boolean;
  /** 服务端会话归档状态 */
  archived?: boolean;
  /** 服务端会话收藏状态（2026-09-13 collect/unCollect 接口上线，列表回读打标） */
  collected?: boolean;
  modified: string;
  created: string;
  variables?: Record<string, string | number> | null;
  // 会话图标
  icon?: string;
  // Agent信息，已发布过的agent才有此信息
  agent: {
    type: AgentTypeEnum;
    spaceId: number;
    // 目标对象（智能体、工作流、插件）ID,可用值:Agent,Plugin,Workflow,Knowledge
    targetType: string;
    // 目标对象（智能体、工作流、插件）ID
    targetId: number;
    // 发布名称
    name: string;
    // 描述
    description: string;
    // 图标
    icon: string;
    // 可手动选择的组件列表
    manualComponents: AgentManualComponentInfo[];
    // 发布备注信息
    remark: string;
    // 智能体发布时间
    publishDate: string;
    // 智能体发布修改时间
    modified: string;
    // 智能体发布创建时间
    created: string;
    // 统计信息(智能体、插件、工作流相关的统计都在该结构里，根据实际情况取值)
    statistics: AgentStatisticsInfo;
    // 发布者信息
    publishUser: CreatorInfo;
    // 智能体分类名称
    category: string;
    // 是否开启问题建议,可用值:Open,Close
    openSuggest: OpenCloseEnum;
    // 开场白文案
    openingChatMsg: string;
    // 引导问题（弃用）
    openingGuidQuestions: string[];
    // 引导问题
    guidQuestionDtos: GuidQuestionDto[];
    // 是否开启定时任务,可用值:Open,Close
    openScheduledTask: OpenCloseEnum;
    variables: BindConfigWithSub[];
    // 分享链接
    shareLink: string;
    // 是否允许复制, 1 允许
    allowCopy: number;
    // 会话ID
    conversationId: number;
    // 是否默认展开扩展页面区域, 1 展开；0 不展开
    expandPageArea: ExpandPageAreaEnum;
    // 是否隐藏聊天区域，1 隐藏；0 不隐藏
    hideChatArea: HideChatAreaEnum;
    // 是否隐藏远程桌面，1 隐藏；0 不隐藏
    hideDesktop: HideDesktopEnum;
    // 扩展页面首页
    pageHomeIndex: string;
    // 事件绑定配置
    eventBindConfig?: {
      eventConfigs: Array<{
        name: string;
        identification: string;
        type: string;
        url?: string;
        pageId?: number;
        basePath?: string;
        pageUri?: string;
        pageUrl?: string;
        args?: BindConfigWithSub[];
        argJsonSchema?: string;
      }>;
    };
    collect: boolean;
    /** 是否有权限使用该智能体 */
    hasPermission?: boolean;
    /** 会话关联的智能体电脑是否不可用 */
    isSandboxUnavailable?: boolean;
    /** 智能体绑定的个人电脑 ID，与 AgentDetailDto.sandboxId 同源 */
    sandboxId?: string | number;
    /** 是否允许用户在对话框中选择 Agent 模式，1 允许，其他不允许 */
    allowChooseMode?: number;
    /** 是否开启版本管理，1 开启，其他不开启 */
    enableVersionControl?: number;
    /** 允许用户选择自有模型 */
    allowOtherModel?: number;
  };
  // 会话消息列表，会话列表查询时不会返回该字段值
  messageList: MessageInfo[];
  // 任务类型 可用值:Chat,TempChat,TASK,TaskCenter (会话、临时会话、任务、任务中心)
  type: TaskTypeEnum;
  // 任务ID
  taskId: string;
  // 任务状态，只针对 EXECUTING（执行中）做展示,可用值:CREATE,EXECUTING,CANCEL,COMPLETE,FAILED
  taskStatus: TaskStatus;
  taskCron: string;
  taskCronDesc: string;
  // 开发模式
  devMode: boolean;
  // 沙盒服务器ID
  sandboxServerId: string;
  // 沙盒会话ID
  sandboxSessionId: string;
  /**
   * 会话记录的工作目录（创建会话时传入，仅个人电脑沙箱生效）。
   * 兼容旧会话 DTO；文件访问目录以 fileWorkspacePath 为准。
   */
  workspacePath?: string;
  /** 后端解析的文件访问目录（文件服务视角）；旧记录可能为空。 */
  fileWorkspacePath?: string | null;
  // 已分享的URI地址，比对上了则不需要认证
  sharedUris: string[];
  /** 是否有权限使用该智能体 */
  hasPermission?: boolean;
  /** 会话关联的智能体电脑是否不可用 */
  isSandboxUnavailable?: boolean;
  /** 开发空间ID */
  devSpaceId?: number;
  /** 开发目标类型，如 Agent, PageApp, Skill, Plugin */
  devTargetType?: string;
  /** 开发目标唯一标识 */
  devTargetId?: string;
}

// 查询用户历史会话输入参数
export interface ConversationListParams {
  agentId: number | null;
  /** 归档过滤：all=全部（后端默认）；exclude=排除归档；only=仅归档。服务层缺省按 exclude 兜底（兼容旧调用点） */
  archivedFilter?: 'all' | 'exclude' | 'only';
  /** 收藏过滤：all=全部（后端默认，缺省不传）；only=仅收藏（2026-09-13 后端上线） */
  collectedFilter?: 'all' | 'only';
  /** 项目会话过滤（常规项目/网站应用，2026-09-14 后端上线，值大小写不敏感）：all=全部（默认，缺省不传）；exclude=排除项目会话；only=仅项目会话 */
  projectFilter?: 'all' | 'exclude' | 'only';
  // 上一次查询结果的会话ID
  lastId?: number | null;
  // 返回会话数量
  limit?: number;
  // 会话主题模糊查询
  topic?: string;
}

// 聊天用户信息
export interface ChatUserInfo {
  name: string;
  avatar: string;
}

// 角色信息
export interface RoleInfo {
  user?: ChatUserInfo;
  assistant: ChatUserInfo;
  system: ChatUserInfo;
}

// 聊天框组件
export interface ChatViewProps {
  className?: string;
  contentClassName?: string;
  // 消息信息
  messageInfo: MessageInfo;
  // 角色信息
  roleInfo: RoleInfo;
  // 聊天框底部样式 none: 不显示底部 home: 聊天主页底部 chat: 智能体编排页底部
  mode?: 'none' | 'home' | 'chat';
  // 会话 id
  conversationId?: string | number;
  // 是否显示状态描述
  showStatusDesc?: boolean;
  // debug 图标显隐控制
  showDebug?: boolean;
}

// 卡片信息
export interface CardInfo {
  image: string;
  title: string;
  content: string;
  // 卡片key值
  cardKey: string;
  // 跳转url
  bindLinkUrl: string;
}

// 聊天框底部更多操作组件
export interface ChatSampleBottomProps {
  messageInfo: MessageInfo;
}

// 桌面分享详情
export interface ShareFileInfo {
  id: number;
  shareKey: string;
  tenantId: number;
  userId: number;
  type: 'CONVERSATION' | 'DESKTOP' | 'MESSAGE';
  targetId: string;
  content: unknown;
  expire: string;
  modified: string;
  created: string;
}
