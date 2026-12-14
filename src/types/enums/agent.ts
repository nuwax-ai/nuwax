// 智能体组件模型类型枚举
export enum CategoryTypeEnum {
  // 智能体
  Agent = 'Agent',
  // 组件
  Component = 'Component',
  // 应用
  PageApp = 'PageApp',
  // 对话框智能体
  ChatBox = 'ChatBox',
  // 连接器
  Connector = 'Connector',
  // 技能
  Skill = 'Skill',
  // 助理场景（引导配置的分类池）
  GuideAssistantScene = 'GuideAssistantScene',
  // 灵感（引导配置的分类池）
  GuideInspiration = 'GuideInspiration',
  // 轻应用（引导配置的分类池）
  GuideLightApp = 'GuideLightApp',
  // 任务（引导配置的分类池）
  GuideTask = 'GuideTask',
  // Bot 场景（引导配置的分类池）
  GuideBotScene = 'GuideBotScene',
}

// 组件类型,可用值:Plugin,Workflow,Trigger,Knowledge,Variable,Database,Model,Agent,Table,Mcp,Page,Event,Skill,SubAgent,Hook
export enum AgentComponentTypeEnum {
  Plugin = 'Plugin',
  Workflow = 'Workflow',
  Knowledge = 'Knowledge',
  Variable = 'Variable',
  Table = 'Table',
  Model = 'Model',
  Agent = 'Agent',
  MCP = 'Mcp',
  Page = 'Page',
  // 应用
  PageApp = 'PageApp',
  // 网站应用
  UserApp = 'UserApp',
  // 常规项目
  NormalProject = 'NormalProject',
  // 第三方应用
  ThirdApp = 'ThirdApp',
  // 事件
  Event = 'Event',
  // 技能
  Skill = 'Skill',
  // 子智能体
  SubAgent = 'SubAgent',
  // 工具调用
  ToolCall = 'ToolCall',
  // 执行计划
  Plan = 'Plan',
  ApiKey = 'ApiKey',
  // Hook设置
  Hook = 'Hook',
}

/** Hook 状态：1 启用；0 停用 */
export enum HookStatusEnum {
  Disabled = 0,
  Enabled = 1,
}

// 用户APIKEY目标类型,可用值:Agent,Mcp,TempChat
export enum AgentApiKeyTargetEnum {
  Agent = 'Agent',
  MCP = 'Mcp',
  TempChat = 'TempChat',
}

// 值引用类型，Input 输入；Reference 变量引用,可用值:Input,Reference
export enum BindValueType {
  // 输入
  Input = 'Input',
  // 引用
  Reference = 'Reference',
}

// 输入类型 可用值:Query,Body,Header,Path,Text,Paragraph,Select,MultipleSelect,Number,AutoRecognition
export enum InputTypeEnum {
  // Http插件有用
  Query = 'Query',
  Body = 'Body',
  Header = 'Header',
  Path = 'Path',
  // 行文本
  Text = 'Text',
  // 多行段落
  Paragraph = 'Paragraph',
  // 下拉单选
  Select = 'Select',
  // 下拉多选
  MultipleSelect = 'MultipleSelect',
  // 数字
  Number = 'Number',
  // 智能识别
  AutoRecognition = 'AutoRecognition',
}

// 调用方式,可用值:AUTO,ON_DEMAND,MANUAL,MANUAL_ON_DEMAND
export enum InvokeTypeEnum {
  // 自动调用
  AUTO = 'AUTO',
  // 按需调用
  ON_DEMAND = 'ON_DEMAND',
  // 手动选择
  MANUAL = 'MANUAL',
  // 手动选择+按需调用 (技能时，代表手动选择)
  MANUAL_ON_DEMAND = 'MANUAL_ON_DEMAND',
}

// 是否默认选中，0-否，1-是
export enum DefaultSelectedEnum {
  No = 0,
  Yes = 1,
}

// 搜索策略,可用值:SEMANTIC,MIXED,FULL_TEXT
export enum SearchStrategyEnum {
  // 语义
  SEMANTIC = 'SEMANTIC',
  // 混合
  MIXED = 'MIXED',
  // 全文
  FULL_TEXT = 'FULL_TEXT',
}

// 无召回回复类型，默认、自定义,可用值:DEFAULT,CUSTOM
export enum NoneRecallReplyTypeEnum {
  // 默认
  DEFAULT = 'DEFAULT',
  // 自定义
  CUSTOM = 'CUSTOM',
}

// 会话事件类型 可用值:HEART_BEAT,PROCESSING,MESSAGE,FINAL_RESULT,ERROR
export enum ConversationEventTypeEnum {
  HEART_BEAT = 'HEART_BEAT',
  PROCESSING = 'PROCESSING',
  MESSAGE = 'MESSAGE',
  FINAL_RESULT = 'FINAL_RESULT',
  ERROR = 'ERROR',
  ACP_REQUEST_PERMISSION = 'ACP_REQUEST_PERMISSION',
}

// assistant 模型回复；user 用户消息,可用值:USER,ASSISTANT,SYSTEM,FUNCTION
export enum AssistantRoleEnum {
  USER = 'USER',
  ASSISTANT = 'ASSISTANT',
  SYSTEM = 'SYSTEM',
  FUNCTION = 'FUNCTION',
}

// 可用值:CHAT,THINK, GUID,QUESTION,ANSWER
export enum MessageModeEnum {
  CHAT = 'CHAT',
  THINK = 'THINK',
  GUID = 'GUID',
  QUESTION = 'QUESTION',
  ANSWER = 'ANSWER',
}

// 可用值:USER,ASSISTANT,SYSTEM,TOOL
export enum MessageTypeEnum {
  USER = 'USER',
  ASSISTANT = 'ASSISTANT',
  SYSTEM = 'SYSTEM',
  TOOL = 'TOOL',
}

// 智能体添加组件状态
export enum AgentAddComponentStatusEnum {
  Loading = 'Loading',
  Added = 'Added',
}

// 任务状态，只针对 EXECUTING（执行中）做展示,可用值:CREATE,EXECUTING,CANCEL,COMPLETE,FAILED
export enum TaskStatus {
  CREATE = 'CREATE',
  CANCEL = 'CANCEL',
  EXECUTING = 'EXECUTING',
  COMPLETE = 'COMPLETE',
  FAILED = 'FAILED',
}

// 可用值:Chat,TempChat,TASK,TaskCenter
export enum TaskTypeEnum {
  Chat = 'Chat',
  TempChat = 'TempChat',
  TASK = 'TASK',
  TaskCenter = 'TaskCenter',
}

// 是否允许复制,0不允许，1允许
export enum AllowCopyEnum {
  No = 0,
  Yes = 1,
}

// 仅展示模板, 0 否，1 是
export enum OnlyTemplateEnum {
  No = 0,
  Yes = 1,
}

// 是否直接输出, 0 否，1 是
export enum OutputDirectlyEnum {
  No = 0,
  Yes = 1,
}

// 是否开发模式, 1 是；0 否
export enum DevModeEnum {
  No = 0,
  Yes = 1,
}

// 选项来源类型,可用值:MANUAL,BINDING
export enum OptionDataSourceEnum {
  MANUAL = 'MANUAL',
  BINDING = 'BINDING',
}

// 更新变量类型
export enum UpdateVariablesTypeEnum {
  Delete = 'Delete',
  Drag = 'Drag',
}

// 开场白预置问题设置类型(问题类型,可用值:Question,Page,Link)
export enum GuidQuestionSetTypeEnum {
  // 问题引导
  Question = 'Question',
  // 扩展页面路径
  Page = 'Page',
  // 外链地址
  Link = 'Link',
}

// 响应动作（扩展页面打开、外部链接跳转）事件类型, Link 外链；Page 扩展页面,可用值:Link,Page
export enum EventBindResponseActionEnum {
  // 扩展页面打开
  Page = 'Page',
  // 外部链接跳转
  Link = 'Link',
}

// 事件列表枚举
export enum EventListEnum {
  // 编辑
  Edit = 'Edit',
  // 插入到系统提示词
  InsertSystemPrompt = 'InsertSystemPrompt',
  // 删除
  Delete = 'Delete',
}

// 是否默认展开扩展页面区域, 1 展开；0 不展开
export enum ExpandPageAreaEnum {
  No = 0,
  Yes = 1,
}

// 是否隐藏聊天区域, 1 隐藏；0 不隐藏
export enum HideChatAreaEnum {
  No = 0,
  Yes = 1,
}

// 是否隐藏远程桌面, 1 隐藏；0 不隐藏
export enum HideDesktopEnum {
  No = 0,
  Yes = 1,
}

// 页面是否模型可见，1 可见，0 不可见
export enum VisibleToLLMEnum {
  No = 0,
  Yes = 1,
}

// 是否为智能体页面首页，1 为默认首页，0 不为首页
export enum HomeIndexEnum {
  No = 0,
  Yes = 1,
}

// 智能体引擎类型
// 智能体引擎类型
export enum AgentEngineEnum {
  Default = 'Default', // 默认引擎 - 仅支持Anthropic协议模型
  NuwaxCli = 'NuwaxCli', // NuwaxCli引擎 - 支持所有函数调用模型
}
