import { CategoryTypeEnum } from '@/types/enums/agent';
import { AccessControlEnum } from '@/types/enums/systemManage';
import { TaskCronInfo } from '@/types/interfaces/agentTask';
import { UpdateTimedTaskParams } from '@/types/interfaces/library';
import { ModelSaveParams } from '@/types/interfaces/model';
import type {
  Page,
  PageNum,
  RequestResponse,
} from '@/types/interfaces/request';
import type {
  AccessStatsResult,
  AddSystemUserParams,
  ApplyConnectorImportParams,
  ConnectorBindableItem,
  ConnectorBindableParams,
  ConnectorConnectionInfo,
  ConnectorImportDiff,
  ConnectorOauthAuthorizeResult,
  ConnectorOauthConfigInfo,
  ConnectorOauthDeviceAuthorizeResult,
  ConnectorOauthDevicePollResult,
  ConnectorProviderDetail,
  ConnectorProviderInfo,
  ConnectorProviderListParams,
  ConnectorProviderPageParams,
  ConnectorProviderPageResult,
  ConnectorRuntimeExecuteParams,
  ConnectorRuntimeExecuteResult,
  ConversationStatsResult,
  CreateConnectorActionParams,
  CreateConnectorConnectionParams,
  CreateConnectorProviderParams,
  DeleteConnectorActionParams,
  ExportConnectorProvidersParams,
  ModelConfigDto,
  NotifyMessageSendParams,
  PayConfigResult,
  PayConnectivityResult,
  PublishedDto,
  ResourceStatDetailParams,
  ResourceStatDTO,
  ResourceStatSummaryDTO,
  SandboxConfigItem,
  SandboxGlobalConfig,
  SandboxPodOverviewQuery,
  SandboxPodOverviewRes,
  SandboxPodStopCommand,
  SandboxPodStopRes,
  SaveConnectorOauthConfigParams,
  SaveConnectorOrderParams,
  SystemAgentListParams,
  SystemAgentPage,
  SystemDataTableListParams,
  SystemDataTablePage,
  SystemKnowledgeListParams,
  SystemKnowledgePage,
  SystemMcpListParams,
  SystemMcpPage,
  SystemPluginListParams,
  SystemPluginPage,
  SystemRevenueDetailInfo,
  SystemRevenueDetailParams,
  SystemSkillListParams,
  SystemSkillPage,
  SystemSpaceListParams,
  SystemSpacePage,
  SystemTaskListParams,
  SystemTaskPage,
  SystemUserConfig,
  SystemUserListInfo,
  SystemUserListParams,
  SystemUserOptionInfo,
  SystemWebappListParams,
  SystemWebappPage,
  SystemWorkflowListParams,
  SystemWorkflowPage,
  TenantConfigDto,
  TenantSubscriptionConfigInfo,
  ToggleConnectorActionStatusParams,
  ToggleConnectorProviderStatusParams,
  TotalStatsResult,
  UpdateSystemUserParams,
  UploadResultDto,
  UserSandBoxSelectDto,
  UserStatsResult,
  UserTokenRankDTO,
  UserTokenRankParams,
  UserTokenTrendDTO,
  UserTokenTrendParams,
} from '@/types/interfaces/systemManage';
import { parseInt64Json } from '@/utils/parseInt64Json';
import { request } from 'umi';

// 查询用户列表
export async function apiSystemUserList(
  data: SystemUserListParams,
): Promise<RequestResponse<Page<SystemUserListInfo>>> {
  return request('/api/system/user/list', {
    method: 'POST',
    data,
  });
}

/** 用户选择器保留完整 int64 ID，避免查询到舍入后的其他账号。 */
export async function apiSearchUsageUsers(
  data: SystemUserListParams,
  options?: { signal?: AbortSignal; skipErrorHandler?: boolean },
): Promise<RequestResponse<Page<SystemUserOptionInfo>>> {
  return request('/api/system/user/list', {
    method: 'POST',
    data,
    transformResponse: [parseInt64Json],
    ...options,
  });
}

// 新增用户
export async function apiAddSystemUser(
  data: AddSystemUserParams,
): Promise<RequestResponse<null>> {
  return request('/api/system/user/add', {
    method: 'POST',
    data,
  });
}

// 更新用户
export async function apiUpdateSystemUser(
  data: UpdateSystemUserParams,
): Promise<RequestResponse<null>> {
  return request(`/api/system/user/updateById/${data.id}`, {
    method: 'POST',
    data,
  });
}

// 启用用户
export async function apiEnableSystemUser(data: {
  id: number;
}): Promise<RequestResponse<null>> {
  return request(`/api/system/user/enable/${data.id}`, {
    method: 'POST',
    data,
  });
}

// 启用用户
export async function apiDisableSystemUser(data: {
  id: number;
}): Promise<RequestResponse<null>> {
  return request(`/api/system/user/disable/${data.id}`, {
    method: 'POST',
    data,
  });
}

// 删除用户
export async function apiDeleteSystemUser(data: {
  id: number;
}): Promise<RequestResponse<null>> {
  return request(`/api/system/user/delete/${data.id}`, {
    method: 'POST',
    data,
  });
}

// 查询用户列表
// 查询系统设置列表
export async function apiSystemConfigList(): Promise<
  RequestResponse<SystemUserConfig[]>
> {
  return request('/api/system/config/list', {
    method: 'POST',
  });
}
// 查询模型列表
export async function apiSystemModelList(
  accessControl?: AccessControlEnum,
): Promise<RequestResponse<ModelConfigDto[]>> {
  return request('/api/system/model/list', {
    method: 'GET',
    params: {
      accessControl,
    },
  });
}

// 更新模型排序
export async function apiSystemModelSortUpdate(
  data: {
    id: number;
    sort: number;
  }[],
): Promise<RequestResponse<null>> {
  return request('/api/system/model/sort/update', {
    method: 'POST',
    data,
  });
}

/**
 * 获取系统连接器提供方列表（非分页，返回数组）
 * 对应接口：GET /api/system/connector/providers
 */
export async function apiSystemConnectorProviderList(
  params?: ConnectorProviderListParams,
): Promise<RequestResponse<ConnectorProviderInfo[]>> {
  return request('/api/system/connector/providers', {
    method: 'GET',
    params,
  });
}

/**
 * 新增连接器提供方
 * 对应接口：POST /api/system/connector/providers
 * 入参：service 唯一标识 + 基本信息（displayName / baseUrl / category / tags 等）
 * + 认证方式 authType 及其配置 authConfig（免鉴权传空对象）
 *
 * 用于连接器列表「新增官方连接器」抽屉的「创建连接器」按钮：
 * 创建成功后由调用方刷新连接器列表（GET /api/system/connector/providers）。
 */
export async function apiSystemConnectorProviderCreate(
  data: CreateConnectorProviderParams,
): Promise<RequestResponse<null>> {
  return request('/api/system/connector/providers', {
    method: 'POST',
    data,
  });
}

/**
 * 保存连接器 OAuth App 配置
 * 对应接口：POST /api/system/connector/oauth-config
 * 入参：service + 平台公共 App 配置（clientId / clientSecret / authUrl /
 * tokenUrl / scopes）
 *
 * 创建 oauth2 + platform 模式的连接器（POST /api/system/connector/providers）
 * 成功后追加调用；clientSecret 不进创建接口，由此接口加密落库。
 */
export async function apiSystemConnectorOauthConfigSave(
  data: SaveConnectorOauthConfigParams,
): Promise<RequestResponse<null>> {
  return request('/api/system/connector/oauth-config', {
    method: 'POST',
    data,
  });
}

/**
 * 查询连接器 OAuth App 配置
 * 对应接口：GET /api/system/connector/oauth-config?service=
 *
 * - 编辑 oauth2 连接器时回填认证配置表单（scopeType / clientId / authUrl /
 *   tokenUrl / scopes）；clientSecret 不回明文，hasClientSecret 标记是否已存
 * - 管理侧 / 空间侧编辑抽屉共用
 */
export async function apiSystemConnectorOauthConfigGet(params: {
  service: string;
}): Promise<RequestResponse<ConnectorOauthConfigInfo>> {
  return request('/api/system/connector/oauth-config', {
    method: 'GET',
    params,
  });
}

/**
 * 更新连接器提供方元信息
 * 对应接口：PUT /api/system/connector/providers/{service}/meta
 * service 拼到 URL path 上；body 与创建接口一致（service / displayName /
 * authType / baseUrl / category / tags / authConfig，oauth2 时为顶层 oauthAppMode）
 *
 * 用于连接器列表「编辑」抽屉的「保存修改」按钮：保存成功后由调用方
 * 刷新连接器列表并打开详情抽屉。
 */
export async function apiSystemConnectorProviderUpdateMeta(
  data: CreateConnectorProviderParams,
): Promise<RequestResponse<null>> {
  return request(`/api/system/connector/providers/${data.service}/meta`, {
    method: 'PUT',
    data,
  });
}

/**
 * 保存连接器提供方排序（拖拽持久化）
 * 对应接口：PUT /api/system/connector/providers/order
 * 入参：按拖拽后顺序排列的 service 数组，数组索引即排序
 */
export async function apiSystemConnectorProviderOrder(
  data: SaveConnectorOrderParams,
): Promise<RequestResponse<null>> {
  return request('/api/system/connector/providers/order', {
    method: 'PUT',
    data,
  });
}

/**
 * 启用/停用连接器提供方
 * 对应接口：PUT /api/system/connector/providers/{service}?enabled={boolean}
 * service 拼到 URL path 上；enabled 作为 query 参数
 */
export async function apiSystemConnectorProviderToggleStatus(
  params: ToggleConnectorProviderStatusParams,
): Promise<RequestResponse<null>> {
  const { service, enabled } = params;
  return request(`/api/system/connector/providers/${service}`, {
    method: 'PUT',
    params: { enabled },
  });
}

/**
 * 删除连接器提供方（管理端）
 * 对应接口：DELETE /api/system/connector/providers/{service}
 * service 拼到 URL path 上；无 body
 *
 * - 其下全部工具一并删除；仍有用户连接时后端会拒绝删除（需先断开），
 *   拒绝原因走响应 message，由全局 errorHandler 统一提示
 * - 与空间侧删除（DELETE /api/connector/providers/{service}，
 *   apiConnectorProviderDelete）区分：管理端接口可删除官方目录条目
 *
 * 用于管理侧连接器列表「删除」按钮（UI 层弹 Modal.confirm 二次确认）；
 * 删除成功后由调用方刷新连接器列表。
 */
export async function apiSystemConnectorProviderDelete(
  service: string,
): Promise<RequestResponse<null>> {
  return request(`/api/system/connector/providers/${service}`, {
    method: 'DELETE',
  });
}

/**
 * 启用/停用连接器下的工具/动作
 * 对应接口：PUT /api/system/connector/actions/{id}/status?enabled={boolean}
 * id 拼到 URL path 上；enabled 作为 query 参数（Boolean）
 *
 * 用于详情抽屉工具列表中的"停用/启用"按钮：
 * - 当前 status === 'enabled' → 调 enabled=false 把它停用
 * - 当前 status !== 'enabled' → 调 enabled=true 把它启用
 */
export async function apiSystemConnectorActionToggleStatus(
  params: ToggleConnectorActionStatusParams,
): Promise<RequestResponse<null>> {
  const { id, enabled } = params;
  return request(`/api/system/connector/actions/${id}/status`, {
    method: 'PUT',
    params: { enabled },
  });
}

/**
 * 删除连接器下的工具/动作
 * 对应接口：DELETE /api/system/connector/actions/{id}
 * id 拼到 URL path 上；无 body
 *
 * 用于详情抽屉工具列表中的"删除"按钮（删除前会在 UI 层弹二次确认）。
 */
export async function apiSystemConnectorActionDelete(
  params: DeleteConnectorActionParams,
): Promise<RequestResponse<null>> {
  const { id } = params;
  return request(`/api/system/connector/actions/${id}`, {
    method: 'DELETE',
  });
}

/**
 * 新增连接器下的工具/动作
 * 对应接口：POST /api/system/connector/providers/{service}/actions
 * service 拼到 URL path 上；工具定义（actionKey / inputArgs / httpSpec 等）作为 body 提交
 *
 * 用于详情抽屉工具栏的「+ 添加工具」弹窗：
 * 创建成功后由调用方刷新工具列表与连接器列表
 * （GET /api/system/connector/providers）。
 */
export async function apiSystemConnectorActionCreate(
  params: CreateConnectorActionParams & { service: string },
): Promise<RequestResponse<null>> {
  const { service, ...data } = params;
  return request(`/api/system/connector/providers/${service}/actions`, {
    method: 'POST',
    data,
  });
}

/**
 * 更新连接器下的工具/动作
 * 对应接口：PUT /api/system/connector/providers/{service}/actions/{actionKey}
 * service / actionKey 拼到 URL path 上；body 与创建接口一致（actionKey / inputArgs / httpSpec 等）
 *
 * 用于详情抽屉工具列表的「编辑」按钮（复用「新增/编辑工具」弹窗回填后提交）。
 */
export async function apiSystemConnectorActionUpdate(
  params: CreateConnectorActionParams & { service: string },
): Promise<RequestResponse<null>> {
  const { service, ...data } = params;
  return request(
    `/api/system/connector/providers/${service}/actions/${data.actionKey}`,
    {
      method: 'PUT',
      data,
    },
  );
}

/**
 * 导出连接器提供方（POST /api/system/connector/providers/export）
 * - 不传 services：导出全部
 * - 传 services：导出所选/单行
 *
 * 返回原始响应（含 blob data + headers），由调用方处理文件名解析与下载触发。
 */
export async function apiSystemConnectorProviderExport(
  data?: ExportConnectorProvidersParams,
): Promise<any> {
  return request('/api/system/connector/providers/export', {
    method: 'POST',
    data,
    responseType: 'blob',
    getResponse: true,
    skipErrorHandler: true,
  });
}

/**
 * 预览连接器导入 diff（POST /api/connector/import）
 *
 * - 入参即导入包 JSON 内容（「导出」生成的 JSON，粘贴或选择文件带入），
 *   传解析后的对象，由 request 序列化
 * - 返回 diff 预览：importId + 四类变更计数 + items 明细，不执行导入；
 *   确认导入由后续接口引用 importId 完成
 *
 * 用于「导入官方包」抽屉的「预览导入 diff」按钮。
 */
export async function apiConnectorImport(
  data: unknown,
): Promise<RequestResponse<ConnectorImportDiff>> {
  return request('/api/connector/import', {
    method: 'POST',
    data,
  });
}

/**
 * 确认连接器导入（POST /api/connector/import/apply）
 *
 * - 入参仅 importId：引用「预览导入 diff」返回的导入会话标识，
 *   后端按预览阶段解析好的导入包执行导入
 *
 * 用于「导入官方包」抽屉的「确认导入」按钮；成功后由调用方刷新连接器列表。
 */
export async function apiConnectorImportApply(
  data: ApplyConnectorImportParams,
): Promise<RequestResponse<null>> {
  return request('/api/connector/import/apply', {
    method: 'POST',
    data,
  });
}

/**
 * 预览空间连接器导入 diff（POST /api/connector/import/space?spaceId=）
 *
 * - 与管理端预览接口（POST /api/connector/import）同构：入参为导入包 JSON
 *   （「导出」生成的 JSON，粘贴或选择文件带入），传解析后的对象；
 *   差异是导入目标是具体空间，spaceId 挂在 query 上
 * - 返回 diff 预览：importId + 四类变更计数 + items 明细，不执行导入；
 *   确认导入由后续接口引用 importId 完成
 *
 * 用于工作空间连接器页「导入」抽屉的「预览导入 diff」按钮。
 */
export async function apiConnectorSpaceImport(
  spaceId: number,
  data: unknown,
): Promise<RequestResponse<ConnectorImportDiff>> {
  return request('/api/connector/import/space', {
    method: 'POST',
    params: { spaceId },
    data,
  });
}

/**
 * 确认空间连接器导入（POST /api/connector/import/space/apply?spaceId=）
 *
 * - query 传 spaceId，body 仅 importId：引用「预览导入 diff」返回的导入会话标识，
 *   后端按预览阶段解析好的导入包在对应空间内执行导入
 *
 * 用于工作空间连接器页「导入」抽屉的「确认导入」按钮；成功后由调用方刷新列表。
 */
export async function apiConnectorSpaceImportApply(
  spaceId: number,
  data: ApplyConnectorImportParams,
): Promise<RequestResponse<null>> {
  return request('/api/connector/import/space/apply', {
    method: 'POST',
    params: { spaceId },
    data,
  });
}

/**
 * 分页获取连接器提供方列表（GET /api/connector/providers?spaceId=&pageNum=&pageSize=）
 *
 * - 与系统连接器列表接口（GET /api/system/connector/providers，非分页返回数组）不同，
 *   该接口返回分页结构，列表数据在 data.records 下
 * - 调试弹窗一次拉全量（pageNum=1 & pageSize=2000），取第一条的 service
 *   再调 GET /api/connector/providers/{service} 拉详情
 *
 * 用于「工具调试」弹窗的连接器下拉数据源。
 */
export async function apiConnectorProviderPageList(
  params: ConnectorProviderPageParams,
): Promise<RequestResponse<ConnectorProviderPageResult>> {
  return request('/api/connector/providers', {
    method: 'GET',
    params,
  });
}

/**
 * 删除连接器提供方（DELETE /api/connector/providers/{service}）
 *
 * - service 拼到 URL path 上；无 body
 * - 其下全部工具一并删除；仍有用户连接时后端会拒绝删除（需先断开），
 *   拒绝原因走响应 message，由调用方提示
 *
 * 用于工作空间连接器卡片「删除」按钮（UI 层弹 Modal.confirm 二次确认）；
 * 删除成功后由调用方刷新连接器列表。
 */
export async function apiConnectorProviderDelete(
  service: string,
): Promise<RequestResponse<null>> {
  return request(`/api/connector/providers/${service}`, {
    method: 'DELETE',
  });
}

/**
 * 导出连接器提供方（POST /api/connector/export?service=&spaceId=）
 *
 * - service / spaceId 挂 query；无 body，单条导出
 * - 与管理端导出（POST /api/system/connector/providers/export）同型：
 *   以 blob 接收原始响应并原样返回（含 blob data + headers），
 *   由调用方解析 JSON（RequestResponse 包装）后触发下载
 *
 * 用于工作空间连接器卡片「导出」按钮；下载文件名 {service}.connector.json。
 */
export async function apiConnectorProviderExport(params: {
  service: string;
  spaceId: number;
}): Promise<any> {
  const { service, spaceId } = params;
  return request('/api/connector/export', {
    method: 'POST',
    params: { service, spaceId },
    responseType: 'blob',
    getResponse: true,
    skipErrorHandler: true,
  });
}

/**
 * 启用/停用连接器提供方（POST /api/connector/providers/{service}/status?enabled={boolean}）
 *
 * - service 拼 path，enabled 挂 query；无 body
 * - 成功后由调用方刷新列表（卡片按钮文案与状态徽章随之切换）
 *
 * 用于工作空间连接器卡片「停用/启用」按钮。
 */
export async function apiConnectorProviderToggleStatus(
  service: string,
  enabled: boolean,
): Promise<RequestResponse<null>> {
  return request(`/api/connector/providers/${service}/status`, {
    method: 'POST',
    params: { enabled },
  });
}

/**
 * 新增空间连接器提供方（POST /api/connector/providers）
 *
 * - body 与管理端创建接口（POST /api/system/connector/providers）一致：
 *   service 唯一标识 + 基本信息（displayName / baseUrl / category / tags 等）
 *   + 认证方式 authType 及其配置 authConfig（免鉴权传空对象）
 * - 差异：body 需额外携带 spaceId（当前选中空间，后端必填校验，
 *   缺失时返回「spaceId 必填」）
 * - 创建成功后连接器暂无工具，需到「查看工具」里添加
 *
 * 用于工作空间连接器页「新增连接器」抽屉（复用管理端 ConnectorProviderCreateDrawer，
 * 由页面在 createProvider 注入点补上 spaceId）。
 */
export async function apiConnectorProviderCreate(
  data: CreateConnectorProviderParams & { spaceId?: number },
): Promise<RequestResponse<null>> {
  return request('/api/connector/providers', {
    method: 'POST',
    data,
  });
}

/**
 * 保存空间维度 OAuth 平台 App 共享配置（POST /api/connector/oauth/shared-config）
 *
 * - body 与管理端 oauth-config 接口一致：service + 平台公共 App 配置
 *   （clientId / clientSecret / authUrl / tokenUrl / scopes）
 * - 创建 oauth2 + platform 模式的空间连接器成功后追加调用；
 *   clientSecret 不进创建接口，由此接口加密落库
 *
 * 用于工作空间连接器页「新增连接器」抽屉（复用管理端 ConnectorProviderCreateDrawer，
 * 通过 saveOauthConfig 注入点替换管理端默认的 oauth-config 接口）。
 */
export async function apiConnectorOauthSharedConfigSave(
  data: SaveConnectorOauthConfigParams,
): Promise<RequestResponse<null>> {
  return request('/api/connector/oauth/shared-config', {
    method: 'POST',
    data,
  });
}

/**
 * 发起 OAuth 授权（GET /api/connector/oauth/authorize?service=&spaceId=）
 *
 * - 返回带 state / PKCE 的授权页地址 authorizeUrl（redirect_uri 指向后端
 *   /api/connector/oauth/callback，均由后端生成，前端原样打开即可）
 * - 前端用 window.open 新窗口打开授权页（顶级浏览上下文不受 IdP 的
 *   X-Frame-Options 限制，且能复用用户已有登录态，因此不用 iframe）；
 *   用户登录并同意后由后端回调完成 code 换 token，
 *   前端只需在授权窗口关闭后刷新连接状态
 *
 * 用于工作空间连接器详情抽屉的「发起OAuth授权」按钮（认证方式 oauth2）。
 */
export async function apiConnectorOauthAuthorize(params: {
  service: string;
  spaceId?: number | string;
}): Promise<RequestResponse<ConnectorOauthAuthorizeResult>> {
  const { service, spaceId } = params;
  return request('/api/connector/oauth/authorize', {
    method: 'GET',
    params: {
      service,
      // 只在 spaceId 是有限数时透传，避免传 undefined / NaN
      spaceId: Number.isFinite(Number(spaceId)) ? Number(spaceId) : undefined,
    },
  });
}

/**
 * 发起设备码授权（GET /api/connector/oauth/device/authorize?service=&spaceId=）
 *
 * - 扫描授权（设备码，认证方式 oauth2_device）的「去连接」按钮调用，
 *   spaceId 语义与 /api/connector/oauth/authorize 一致：空间侧传当前空间，
 *   管理侧不传（后端按管理员上下文处理）
 * - 返回轮询凭证 state、二维码内容、核对码与有效期 expiresIn；
 *   前端弹窗展示二维码并按 expiresIn 倒计时，倒计时结束或点
 *   「重新获取二维码」重新调本接口（旧 state 作废）
 */
export async function apiConnectorOauthDeviceAuthorize(params: {
  service: string;
  spaceId?: number | string;
}): Promise<RequestResponse<ConnectorOauthDeviceAuthorizeResult>> {
  const { service, spaceId } = params;
  return request('/api/connector/oauth/device/authorize', {
    method: 'GET',
    params: {
      service,
      spaceId: Number.isFinite(Number(spaceId)) ? Number(spaceId) : undefined,
    },
  });
}

/**
 * 轮询设备码授权结果（POST /api/connector/oauth/device/poll）
 *
 * - body 原样回传 authorize 返回的 state 与轮询间隔 interval（秒）
 * - 响应 data.status：authorized / already_completed 表示连接成功，
 *   其余（如 pending）视为待授权，前端按 interval 继续轮询
 */
export async function apiConnectorOauthDevicePoll(data: {
  state: string;
  interval: number;
}): Promise<RequestResponse<ConnectorOauthDevicePollResult>> {
  return request('/api/connector/oauth/device/poll', {
    method: 'POST',
    data,
  });
}

/**
 * 建立连接（POST /api/connector/connections/api-key）
 *
 * - 自定义 / API Key / Bearer 认证统一走该接口：凭证按
 *   authConfig.fields 定义的键值对放进 fields（如 clientId / apiKey / token），
 *   由后端加密落库并建立连接
 * - name 为连接名称（可选）：未填由后端默认使用连接器名称
 *
 * 用于工作空间连接器「去连接」凭据抽屉的「加密保存并建立连接」按钮；
 * 成功后由调用方关闭抽屉并刷新详情（connected 变 true）与卡片列表。
 */
export async function apiConnectorConnectionCreate(
  data: CreateConnectorConnectionParams,
): Promise<RequestResponse<null>> {
  return request('/api/connector/connections/api-key', {
    method: 'POST',
    data,
  });
}

/**
 * 连接列表（GET /api/connector/connections?spaceId=）
 *
 * - 返回当前用户（空间维度）已建立的连接列表
 * - 连接器详情页据此按 providerService 匹配出当前连接器的连接对象，
 *   取其 id 供断开连接 DELETE /api/connector/connections/{id} 寻址
 *   （连接 id ≠ 连接器 id，详情响应 provider.id 不能直接用于断开）
 */
export async function apiConnectorConnectionList(params: {
  spaceId?: number;
}): Promise<RequestResponse<ConnectorConnectionInfo[]>> {
  const { spaceId } = params;
  return request('/api/connector/connections', {
    method: 'GET',
    params: {
      // 只在 spaceId 是有限数时透传，避免传 undefined / NaN
      spaceId: Number.isFinite(Number(spaceId)) ? Number(spaceId) : undefined,
    },
  });
}

/**
 * 断开连接（DELETE /api/connector/connections/{id}）
 *
 * - id 为连接 id，取连接列表接口（GET /api/connector/connections）响应中
 *   providerService 与连接器 service 相同的连接对象（≠ 详情响应的 provider.id）
 * - 断开后详情接口的 connected 变 false，由调用方刷新详情
 *
 * 用于连接器详情页概览「连接状态」的「断开连接」按钮（Popconfirm 二次确认后调用）。
 */
export async function apiConnectorConnectionDelete(
  id: number,
): Promise<RequestResponse<null>> {
  return request(`/api/connector/connections/${id}`, {
    method: 'DELETE',
  });
}

/**
 * 切换连接器连接的启用状态（POST /api/connector/connections/{连接id}/status?enabled=）
 *
 * - id 为连接 id，取列表接口（GET /api/connector/providers）响应元素的
 *   connectionId（已连接时有值，非提供方主键 id）
 * - enabled 为目标状态：true 开启 / false 关闭
 * - 成功后由调用方就地更新卡片 connectionEnabled 驱动开关回弹
 *
 * 用于专家·技能·连接器页已连接卡片的右上角启用开关。
 */
export async function apiConnectorConnectionToggleStatus(
  connectionId: number,
  enabled: boolean,
): Promise<RequestResponse<null>> {
  return request(`/api/connector/connections/${connectionId}/status`, {
    method: 'POST',
    params: { enabled: String(enabled) },
  });
}

/**
 * 更新空间连接器提供方元信息（PUT /api/connector/providers/{service}）
 *
 * - service 拼到 URL path 上；body 与管理端 meta 更新接口（PUT
 *   /api/system/connector/providers/{service}/meta）一致
 * - service 创建后不可改，以 body 中的 service 为准
 *
 * 用于工作空间连接器卡片「编辑」抽屉（复用管理端 ConnectorProviderEditDrawer）。
 */
export async function apiConnectorProviderUpdateMeta(
  data: CreateConnectorProviderParams,
): Promise<RequestResponse<null>> {
  return request(`/api/connector/providers/${data.service}`, {
    method: 'PUT',
    data,
  });
}

/**
 * 启用/停用连接器下的工具（POST /api/connector/actions/{id}/status?enabled={boolean}）
 *
 * - id 拼 path，enabled 挂 query；无 body
 * - 与管理端（PUT /api/system/connector/actions/{id}/status）入参一致，
 *   仅 method 与路径前缀不同
 *
 * 用于工作空间连接器详情抽屉工具列表的「停用/启用」按钮。
 */
export async function apiConnectorActionToggleStatus(
  params: ToggleConnectorActionStatusParams,
): Promise<RequestResponse<null>> {
  const { id, enabled } = params;
  return request(`/api/connector/actions/${id}/status`, {
    method: 'POST',
    params: { enabled },
  });
}

/**
 * 更新空间连接器下的工具（PUT /api/connector/actions/{id}）
 *
 * - id（工具 id，详情接口 actions 列表项的 id）拼到 URL path 上
 * - body 与管理端更新接口（PUT /api/system/connector/providers/{service}/
 *   actions/{actionKey}）一致：actionKey / inputArgs / httpSpec 等；
 *   区别仅在寻址方式（管理端按 service+actionKey，空间按工具 id）
 *
 * 用于工作空间连接器详情抽屉工具列表的「编辑」按钮。
 */
export async function apiConnectorActionUpdate(
  params: CreateConnectorActionParams & { id: string | number },
): Promise<RequestResponse<null>> {
  const { id, ...data } = params;
  return request(`/api/connector/actions/${id}`, {
    method: 'PUT',
    data,
  });
}

/**
 * 新增空间连接器下的工具（POST /api/connector/providers/{service}/actions）
 *
 * - service 拼到 URL path 上；body 与管理端创建接口（POST
 *   /api/system/connector/providers/{service}/actions）一致，
 *   仅路径前缀不同
 *
 * 用于工作空间连接器详情抽屉的「+ 添加工具」弹窗。
 */
export async function apiConnectorActionCreate(
  params: CreateConnectorActionParams & { service: string },
): Promise<RequestResponse<null>> {
  const { service, ...data } = params;
  return request(`/api/connector/providers/${service}/actions`, {
    method: 'POST',
    data,
  });
}

/**
 * 删除空间连接器下的工具（DELETE /api/connector/actions/{id}）
 *
 * - id（工具 id）拼到 URL path 上；无 body
 * - 与管理端（DELETE /api/system/connector/actions/{id}）入参一致，
 *   仅路径前缀不同；删除前的二次确认由 UI 层 Popconfirm 完成
 *
 * 用于工作空间连接器详情抽屉工具列表的「删除」按钮。
 */
export async function apiConnectorActionDelete(
  params: DeleteConnectorActionParams,
): Promise<RequestResponse<null>> {
  const { id } = params;
  return request(`/api/connector/actions/${id}`, {
    method: 'DELETE',
  });
}

/**
 * 执行连接器工具调试（POST /api/connector/runtime/execute）
 *
 * - 入参：providerService（连接器下拉选中值）+ actionKey（动作下拉选中值）+
 *   args（输入参数 JSON 文本域解析出的对象）
 * - 响应 data 为执行结果体（success / message / data / errorCode / meta），
 *   无论业务成功与否均原样返回，由调试弹窗 pretty JSON 展示在「执行结果」区
 *
 * 用于「工具调试」弹窗的「执行」按钮。
 */
export async function apiConnectorRuntimeExecute(
  data: ConnectorRuntimeExecuteParams,
): Promise<RequestResponse<ConnectorRuntimeExecuteResult>> {
  return request('/api/connector/runtime/execute', {
    method: 'POST',
    data,
  });
}

/**
 * 获取连接器提供方详情（GET /api/connector/providers/{service}?spaceId=xxx&includeDisabled=xxx）
 *
 * - service 拼到 URL path 上
 * - spaceId 作为 query 参数；不传或无效值会被后端忽略
 * - includeDisabled 控制是否同时返回已停用的工具；默认 true（详情抽屉需要展示全部工具）
 *
 * 用于"查看"按钮侧滑抽屉展示该提供方的基础信息及工具列表。
 */
export async function apiSystemConnectorProviderDetail(params: {
  service: string;
  spaceId?: number | string;
  includeDisabled?: boolean;
}): Promise<RequestResponse<ConnectorProviderDetail>> {
  const { service, spaceId, includeDisabled } = params;
  return request(`/api/connector/providers/${service}`, {
    method: 'GET',
    params: {
      // 只在 spaceId 是有限数时透传，避免传 undefined / NaN
      spaceId: Number.isFinite(Number(spaceId)) ? Number(spaceId) : undefined,
      // 默认传 true —— 详情抽屉需要展示已停用的工具（"已停用" tag + "启用" 按钮）
      includeDisabled: includeDisabled ?? true,
    },
  });
}

/**
 * 获取可绑定的插件/工作流列表（GET /api/connector/bindable?type=plugin|workflow&spaceId=xxx）
 *
 * 用于「新增工具」弹窗执行类型 = 绑定插件 / 绑定工作流时：
 * 按当前空间筛选可绑定项（仅已发布）；切换空间、切换执行类型或点「刷新列表」时重新调用。
 */
export async function apiConnectorBindable(
  params: ConnectorBindableParams,
): Promise<RequestResponse<ConnectorBindableItem[]>> {
  const { type, spaceId } = params;
  return request('/api/connector/bindable', {
    method: 'GET',
    params: {
      type,
      // 只在 spaceId 是有限数时透传，避免传 undefined / NaN
      spaceId: Number.isFinite(Number(spaceId)) ? Number(spaceId) : undefined,
    },
  });
}

// 添加或更新模型配置接口
export async function apiSystemModelSave(
  data: ModelSaveParams,
): Promise<RequestResponse<null>> {
  return request('/api/system/model/save', {
    method: 'POST',
    data,
  });
}
// 删除全局模型
export async function apiSystemModelDelete(data: {
  id: number;
}): Promise<RequestResponse<null>> {
  return request(`/api/system/model/${data.id}/delete`, {
    method: 'GET',
  });
}
// 开启/关闭模型管控
export async function apiSystemModelAccessControl(
  modelId: number,
  status: number,
): Promise<RequestResponse<null>> {
  return request(`/api/system/model/${modelId}/accessControl/${status}`, {
    method: 'POST',
  });
}
// 查询可选模型列表
export async function apiUseableModelList(): Promise<
  RequestResponse<ModelConfigDto[]>
> {
  return request('/api/model/list', {
    method: 'POST',
    data: {},
  });
}
// 查询可选择的智能体列表
export async function apiSystemAgentList(
  kw: string,
): Promise<RequestResponse<PublishedDto[]>> {
  return request('/api/system/publish/agent/list', {
    method: 'POST',
    data: { kw },
  });
}
// 上传文件
export async function apiSystemUploadFile(
  file: File,
): Promise<RequestResponse<UploadResultDto>> {
  const formData = new FormData();
  formData.append('file', file);
  return request('/api/file/upload', {
    method: 'POST',
    data: formData,
  });
}

// 更新主题配置
export async function apiSystemConfigUpdate(
  data: TenantConfigDto,
): Promise<RequestResponse<any>> {
  return request('/api/system/config/update-theme', {
    method: 'POST',
    data,
  });
}

// 更新配置信息
export async function apiSystemSubscriptionConfigSave(
  data: TenantSubscriptionConfigInfo,
): Promise<RequestResponse<null>> {
  return request('/api/system/config/save', {
    method: 'POST',
    data,
  });
}

export async function apiQueryPayConfig(): Promise<
  RequestResponse<PayConfigResult>
> {
  return request('/api/system/pay/config/query', {
    method: 'POST',
  });
}

export async function apiCheckPayConnectivity(): Promise<
  RequestResponse<PayConnectivityResult>
> {
  return request('/api/system/pay/config/check-connectivity', {
    method: 'POST',
  });
}

// 发送通知消息
export async function apiSystemNotifyMessageSend(
  data: NotifyMessageSendParams,
): Promise<RequestResponse<null>> {
  return request('/api/system/user/notify/message/send', {
    method: 'POST',
    data,
  });
}

// 查询工作空间列表
export async function apiSystemResourceSpaceList(
  data: SystemSpaceListParams,
): Promise<RequestResponse<SystemSpacePage>> {
  return request('/api/system/resource/space/list', {
    method: 'POST',
    data,
  });
}

// 删除工作空间
export async function apiSystemResourceSpaceDelete(data: {
  id: number;
}): Promise<RequestResponse<null>> {
  return request(`/api/system/resource/space/delete/${data.id}`, {
    method: 'POST',
  });
}

// 查询智能体列表
export async function apiSystemResourceAgentList(
  data: SystemAgentListParams,
): Promise<RequestResponse<SystemAgentPage>> {
  return request('/api/system/resource/agent/list', {
    method: 'POST',
    data,
  });
}

// 删除智能体
export async function apiSystemResourceAgentDelete(data: {
  id: number;
}): Promise<RequestResponse<null>> {
  return request(`/api/system/resource/agent/delete/${data.id}`, {
    method: 'POST',
  });
}

// 查询网页应用列表
export async function apiSystemResourceWebappList(
  data: SystemWebappListParams,
): Promise<RequestResponse<SystemWebappPage>> {
  return request('/api/system/resource/page/list', {
    method: 'POST',
    data,
  });
}

// 删除网页应用
export async function apiSystemResourceWebappDelete(data: {
  id: number;
}): Promise<RequestResponse<null>> {
  return request(`/api/system/resource/page/delete/${data.id}`, {
    method: 'POST',
  });
}

// 查询知识库列表
export async function apiSystemResourceKnowledgeList(
  data: SystemKnowledgeListParams,
): Promise<RequestResponse<SystemKnowledgePage>> {
  return request('/api/system/resource/knowledge/list', {
    method: 'POST',
    data,
  });
}

// 删除知识库
export async function apiSystemResourceKnowledgeDelete(data: {
  id: number;
}): Promise<RequestResponse<null>> {
  return request(`/api/system/resource/knowledge/delete/${data.id}`, {
    method: 'POST',
  });
}

// 更新知识库管控状态
export async function apiSystemResourceKnowledgeAccessControl(
  id: number,
  status: number,
): Promise<RequestResponse<null>> {
  return request(`/api/system/resource/knowledge/access/${id}/${status}`, {
    method: 'POST',
  });
}

// 查询数据表列表
export async function apiSystemResourceDataTableList(
  data: SystemDataTableListParams,
): Promise<RequestResponse<SystemDataTablePage>> {
  return request('/api/system/resource/table/list', {
    method: 'POST',
    data,
  });
}

// 删除数据表
export async function apiSystemResourceDataTableDelete(data: {
  id: number;
}): Promise<RequestResponse<null>> {
  return request(`/api/system/resource/table/delete/${data.id}`, {
    method: 'POST',
  });
}

// 查询工作流列表
export async function apiSystemResourceWorkflowList(
  data: SystemWorkflowListParams,
): Promise<RequestResponse<SystemWorkflowPage>> {
  return request('/api/system/resource/workflow/list', {
    method: 'POST',
    data,
  });
}

// 删除工作流
export async function apiSystemResourceWorkflowDelete(data: {
  id: number;
}): Promise<RequestResponse<null>> {
  return request(`/api/system/resource/workflow/delete/${data.id}`, {
    method: 'POST',
  });
}

// 查询插件列表
export async function apiSystemResourcePluginList(
  data: SystemPluginListParams,
): Promise<RequestResponse<SystemPluginPage>> {
  return request('/api/system/resource/plugin/list', {
    method: 'POST',
    data,
  });
}

// 删除插件
export async function apiSystemResourcePluginDelete(data: {
  id: number;
}): Promise<RequestResponse<null>> {
  return request(`/api/system/resource/plugin/delete/${data.id}`, {
    method: 'POST',
  });
}

/**
 * 查询 MCP 列表
 */
export async function apiSystemResourceMcpList(
  data: SystemMcpListParams,
): Promise<RequestResponse<SystemMcpPage>> {
  return request('/api/system/resource/mcp/list', {
    method: 'POST',
    data,
  });
}

/**
 * 删除 MCP
 */
export async function apiSystemResourceMcpDelete(data: {
  id: number;
}): Promise<RequestResponse<null>> {
  return request(`/api/system/resource/mcp/delete/${data.id}`, {
    method: 'POST',
  });
}

/**
 * 查询技能列表
 */
export async function apiSystemResourceSkillList(
  data: SystemSkillListParams,
): Promise<RequestResponse<SystemSkillPage>> {
  return request('/api/system/resource/skill/list', {
    method: 'POST',
    data,
  });
}

/**
 * 删除技能
 */
export async function apiSystemResourceSkillDelete(data: {
  id: number;
}): Promise<RequestResponse<null>> {
  return request(`/api/system/resource/skill/delete/${data.id}`, {
    method: 'POST',
  });
}

/**
 * 查询访问统计数据
 */
export async function apiGetAccessStats(): Promise<
  RequestResponse<AccessStatsResult>
> {
  return request('/api/system/request/stats', {
    method: 'GET',
  });
}

/**
 * 查询用户统计数据
 */
export async function apiGetUserStats(): Promise<
  RequestResponse<UserStatsResult>
> {
  return request('/api/system/user/stats', {
    method: 'GET',
  });
}

/**
 * 获取资源概览统计数据
 */
export async function apiGetTotalStats(): Promise<
  RequestResponse<TotalStatsResult>
> {
  return request('/api/system/stats/resources/total', {
    method: 'GET',
  });
}

/**
 * 获取会话统计数据
 */
export async function apiGetConversationStats(): Promise<
  RequestResponse<ConversationStatsResult>
> {
  return request('/api/system/stats/conversations', {
    method: 'GET',
  });
}

/**
 * 查询任务列表
 */
export async function apiSystemTaskList(
  data: SystemTaskListParams,
): Promise<RequestResponse<SystemTaskPage>> {
  return request('/api/system/task/list', {
    method: 'POST',
    data,
  });
}
/**
 * 更新任务
 */
export async function apiSystemTaskUpdate(
  data: UpdateTimedTaskParams,
): Promise<RequestResponse<null>> {
  return request('/api/system/task/update', {
    method: 'POST',
    data,
  });
}

/**
 * 手动执行任务
 */
export async function apiSystemTaskExecute(
  id: number,
): Promise<RequestResponse<null>> {
  return request(`/api/system/task/execute/${id}`, {
    method: 'POST',
  });
}
/**
 * 启用任务
 */
export async function apiSystemTaskEnable(
  id: number,
): Promise<RequestResponse<null>> {
  return request(`/api/system/task/enable/${id}`, {
    method: 'POST',
  });
}

/**
 * 停用任务
 */
export async function apiSystemTaskCancel(
  id: number,
): Promise<RequestResponse<null>> {
  return request(`/api/system/task/cancel/${id}`, {
    method: 'POST',
  });
}
/**
 * 删除任务
 */
export async function apiSystemTaskDelete(
  id: number,
): Promise<RequestResponse<null>> {
  return request(`/api/system/task/delete/${id}`, {
    method: 'POST',
  });
}

/**
 * 可选定时范围 - 系统任务
 */
export async function apiSystemTaskCronList(): Promise<
  RequestResponse<TaskCronInfo[]>
> {
  return request('/api/system/task/cron/list', {
    method: 'GET',
  });
}

/**
 * 查询沙盒全局配置
 */
export async function apiGetSandboxGlobalConfig(): Promise<
  RequestResponse<SandboxGlobalConfig>
> {
  return request('/api/system/sandbox/config/global', {
    method: 'POST',
  });
}

/**
 * 更新沙盒全局配置
 */
export async function apiUpdateSandboxGlobalConfig(
  data: SandboxGlobalConfig,
): Promise<RequestResponse<null>> {
  return request('/api/system/sandbox/config/global/update', {
    method: 'POST',
    data,
  });
}
/**
 * 查询沙盒列表
 */
export async function apiGetSandboxConfigList(): Promise<
  RequestResponse<SandboxConfigItem[]>
> {
  return request('/api/system/sandbox/config/global/list', {
    method: 'GET',
  });
}

/**
 * 创建沙盒配置
 */
export async function apiCreateSandboxConfig(
  data: Partial<SandboxConfigItem>,
): Promise<RequestResponse<null>> {
  return request('/api/system/sandbox/config/create', {
    method: 'POST',
    data,
  });
}

/**
 * 更新沙盒配置
 */
export async function apiUpdateSandboxConfig(
  data: Partial<SandboxConfigItem>,
): Promise<RequestResponse<null>> {
  return request('/api/system/sandbox/config/update', {
    method: 'POST',
    data,
  });
}

/**
 * 删除沙盒配置
 */
export async function apiDeleteSandboxConfig(
  id: number | string,
): Promise<RequestResponse<null>> {
  return request(`/api/system/sandbox/config/delete/${id}`, {
    method: 'POST',
  });
}
/**
 * 查询用户沙盒列表
 */
export async function apiGetSandboxUserConfigList(): Promise<
  RequestResponse<SandboxConfigItem[]>
> {
  return request('/api/sandbox/config/list', {
    method: 'GET',
  });
}
/**
 * 启用/禁用沙盒配置
 */
export async function apiToggleSandboxConfig(
  id: number | string,
): Promise<RequestResponse<null>> {
  return request(`/api/sandbox/config/toggle/${id}`, {
    method: 'POST',
  });
}
/**
 * 启用/停用沙盒配置（系统管理）
 */
export async function apiToggleSystemSandboxConfig(
  id: number | string,
): Promise<RequestResponse<null>> {
  return request(`/api/system/sandbox/config/toggle/${id}`, {
    method: 'POST',
  });
}
/**
 * 删除用户沙盒配置
 */
export async function apiDeleteSandboxUserConfig(
  id: number | string,
): Promise<RequestResponse<null>> {
  return request(`/api/sandbox/config/delete/${id}`, {
    method: 'POST',
  });
}
/**
 * 更新用户沙盒配置
 */
export async function apiUpdateSandboxUserConfig(data: {
  id: number;
  name: string;
  description?: string;
  maxAgentCount?: number;
}): Promise<RequestResponse<null>> {
  return request('/api/sandbox/config/update', {
    method: 'POST',
    data,
  });
}

/**
 * 创建个人电脑（客户端配置）
 */
export async function apiCreateSandboxUserConfig(data: {
  name: string;
  description?: string;
  maxAgentCount?: number;
}): Promise<RequestResponse<null>> {
  return request('/api/sandbox/config/create', {
    method: 'POST',
    data,
  });
}

/**
 * 查询用户可选择的沙盒配置列表（用于电脑选择器）
 * 返回可选沙盒列表及各智能体的已选沙盒信息
 */
export async function apiGetUserSelectableSandboxList(): Promise<
  RequestResponse<UserSandBoxSelectDto>
> {
  return request('/api/sandbox/config/select/list', {
    method: 'GET',
  });
}

/**
 * 保存用户对某个智能体的沙盒选择
 * @param agentId 智能体ID
 * @param sandboxId 选择的沙盒配置ID，'-1' 表示云电脑
 */
export async function apiSaveSelectedSandbox(
  agentId: number,
  sandboxId: string,
): Promise<RequestResponse<null>> {
  return request(`/api/sandbox/config/selected/${agentId}/${sandboxId}`, {
    method: 'POST',
  });
}

/**
 * 查询分类列表
 */
export async function apiSystemCategoryList(params: {
  type: CategoryTypeEnum;
}): Promise<RequestResponse<any[]>> {
  return request('/api/system/category/list', {
    method: 'GET',
    params,
  });
}

/**
 * 创建分类
 */
export async function apiSystemCategoryCreate(data: {
  name: string;
  code: string;
  description: string;
  icon?: string;
  type: CategoryTypeEnum | string;
}): Promise<RequestResponse<any>> {
  return request('/api/system/category/create', {
    method: 'POST',
    data,
  });
}

/**
 * 更新分类
 */
export async function apiSystemCategoryUpdate(data: {
  id: string | number;
  name: string;
  code: string;
  description: string;
  icon?: string;
  type: CategoryTypeEnum | string;
}): Promise<RequestResponse<null>> {
  return request('/api/system/category/update', {
    method: 'POST',
    data,
  });
}

/**
 * 删除分类
 */
export async function apiSystemCategoryDelete(data: {
  id: string | number;
}): Promise<RequestResponse<null>> {
  return request(`/api/system/category/delete/${data.id}`, {
    method: 'POST',
  });
}
/**
 * 沙盒连通性测试
 */
export async function apiTestSandboxConnectivity(
  id: number | string,
): Promise<RequestResponse<null>> {
  return request(`/api/system/sandbox/config/test/${id}`, {
    method: 'GET',
  });
}

/**
 * 管理端 Pod 概览：查询指定沙箱对应 rcoder 上的规格、健康、用量与事件。
 * summary 为全量汇总，不受过滤参数影响。
 */
export async function apiGetSandboxPodOverview(
  params: SandboxPodOverviewQuery,
): Promise<RequestResponse<SandboxPodOverviewRes>> {
  return request('/api/system/sandbox/config/pod/overview', {
    method: 'GET',
    params,
  });
}

/**
 * 管理端停止并销毁容器：K8s 删 STS + Service，PVC 保留；Docker 删容器。
 * 容器不存在时幂等成功。409 / ERR_OPERATION_IN_PROGRESS 由请求层抛出，data 带持有者信息。
 */
export async function apiStopSandboxPod(
  data: SandboxPodStopCommand,
): Promise<RequestResponse<SandboxPodStopRes>> {
  return request('/api/system/sandbox/config/pod/stop', {
    method: 'POST',
    data,
  });
}

/**
 * 查询收益明细
 */
export async function apiSystemRevenueDetail(
  params: SystemRevenueDetailParams,
): Promise<RequestResponse<Page<SystemRevenueDetailInfo>>> {
  return request('/api/system/bill/revenue/detail', {
    method: 'GET',
    params,
  });
}

/**
 * 获取资源统计汇总
 */
export async function apiGetResourceStatSummary(
  params?: {
    userId?: number | string;
    dtStart?: string;
    dtEnd?: string;
  },
  options?: { signal?: AbortSignal; skipErrorHandler?: boolean },
): Promise<RequestResponse<ResourceStatSummaryDTO>> {
  return request('/api/system/bill/resource-stat/summary', {
    method: 'GET',
    params,
    ...options,
  });
}

/**
 * 获取资源统计明细
 */
export async function apiGetResourceStatDetail(
  params: ResourceStatDetailParams,
  options?: { signal?: AbortSignal; skipErrorHandler?: boolean },
): Promise<RequestResponse<PageNum<ResourceStatDTO>>> {
  return request('/api/system/bill/resource-stat/detail', {
    method: 'GET',
    params,
    ...options,
  });
}

/** 用户 Token 消耗排名（服务端排序、分页） */
export async function apiGetUserTokenRank(
  params: UserTokenRankParams,
  options?: { signal?: AbortSignal; skipErrorHandler?: boolean },
): Promise<RequestResponse<PageNum<UserTokenRankDTO>>> {
  return request('/api/system/bill/resource-stat/user-rank', {
    method: 'GET',
    params,
    transformResponse: [parseInt64Json],
    ...options,
  });
}

export async function apiGetUserTokenTrend(
  params: UserTokenTrendParams,
  options?: { signal?: AbortSignal; skipErrorHandler?: boolean },
): Promise<RequestResponse<UserTokenTrendDTO[]>> {
  return request('/api/system/bill/resource-stat/user-trend', {
    method: 'GET',
    params,
    transformResponse: [parseInt64Json],
    ...options,
  });
}

/** 获取当前用户资源统计汇总 */
export async function apiGetMyResourceStatSummary(params?: {
  dtStart?: string;
  dtEnd?: string;
}): Promise<RequestResponse<ResourceStatSummaryDTO>> {
  return request('/api/bill/resource-stat/my-summary', {
    method: 'GET',
    params: { ...params, type: 'CONSUMPTION' },
  });
}

/**
 * 获取当前用户资源统计明细
 */
export async function apiGetMyResourceStatDetail(params: {
  dtStart?: string;
  dtEnd?: string;
  pageNum?: number;
  pageSize?: number;
}): Promise<RequestResponse<PageNum<ResourceStatDTO>>> {
  return request('/api/bill/resource-stat/my', {
    method: 'GET',
    params: { ...params, type: 'CONSUMPTION' },
  });
}
