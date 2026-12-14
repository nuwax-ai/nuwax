/**
 * 引导配置（系统管理 › 系统配置）
 *
 * App 端各业务类型各自维护一个互不影响的「示例」池，按批展示、点「换一换」取下一批。
 */
export enum GuideConfigStatusEnum {
  // 禁用
  Disabled = 0,
  // 启用
  Enabled = 1,
}

export enum GuideBizTypeEnum {
  // 轻应用
  LightApp = 'LightApp',
  // 任务
  Task = 'Task',
  // 灵感
  Inspiration = 'Inspiration',
  // 助理场景
  AssistantScene = 'AssistantScene',
  // Bot 场景
  BotScene = 'BotScene',
}

/** 引导配置条目 */
export interface GuideConfigItem {
  id: number;
  bizType: GuideBizTypeEnum;
  /** 名称 */
  name: string;
  /** 描述 */
  description?: string;
  /** 提示词：一条一句，点选后只填入输入框、不直接发送 */
  prompt: string;
  /** 分类 ID，为空表示未分类 */
  categoryId?: number | null;
  /** 分类名称（未分类或分类已被删除时为空） */
  categoryName?: string | null;
  /** 图标展示地址 */
  icon?: string;
  /** 是否启用：1-启用、0-禁用 */
  status: number;
  /** 排序值，越小越靠前 */
  sort: number;
  created?: string;
  modified?: string;
}

/** 分页查询过滤条件 */
export interface GuideConfigQueryFilter {
  bizType: GuideBizTypeEnum;
  /** 分类 ID；传 0 表示只看未分类的 */
  categoryId?: number;
  /** 是否启用：1-启用、0-禁用 */
  status?: number;
}

/** 创建引导配置参数 */
export interface GuideConfigCreateParams {
  bizType: GuideBizTypeEnum;
  /** 名称：任务 / 轻应用必填；灵感 / 助理场景不传（后端将改为非必传） */
  name?: string;
  prompt: string;
  description?: string;
  categoryId?: number;
  icon?: string;
  status?: number;
  sort?: number;
}

/** 更新引导配置参数 */
export interface GuideConfigUpdateParams {
  id: number;
  name?: string;
  prompt?: string;
  description?: string;
  /** 传 0 表示清空分类 */
  categoryId?: number;
  icon?: string;
  status?: number;
  sort?: number;
}

/** 批量调整顺序的单项 */
export interface GuideConfigSortItem {
  id: number;
  /** 排序值，越小越靠前；不传则不修改 */
  sort?: number;
}

/** 批量调整顺序请求 */
export interface GuideConfigSortUpdateParams {
  items: GuideConfigSortItem[];
}

/** 引导配置分类 */
export interface GuideConfigCategory {
  id: number;
  name: string;
  description?: string;
  icon?: string;
  code?: string;
  type?: string;
}

/** 按业务类型统计 */
export interface GuideConfigCount {
  bizType: GuideBizTypeEnum;
  total: number;
}

/** 新增 / 编辑表单值 */
export interface GuideConfigFormValues {
  /** 名称：仅任务 / 轻应用填写 */
  name?: string;
  prompt: string;
  /** 一句话描述（轻应用） */
  description?: string;
  /** 图标地址（轻应用，选填） */
  icon?: string;
  categoryId?: number;
  status: GuideConfigStatusEnum;
}
