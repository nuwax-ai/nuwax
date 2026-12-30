import type { RequestResponse } from '@/types/interfaces/request';
import { request } from 'umi';

/** 查询沙箱容器资源用量参数 */
export interface GetSandboxResourcesParams {
  /** 沙箱 id */
  sandboxId: number;
  /** 是否带进程明细（processes / agents），默认 false；面板轮询传 false */
  includeProcesses?: boolean;
}

/** 进程角色分组：infra | platform | workload */
export type SandboxProcessGroupName = 'infra' | 'platform' | 'workload';

/** agent 执行状态 */
export type SandboxAgentStatus = 'Processing' | 'Idle' | 'Terminating';

/** 容器族：ComputerAgentRunner（云电脑）/ ComputerNormalProject / Userapp / UserappBuilder / WebAgentRunner */
export type SandboxServiceType =
  | 'ComputerAgentRunner'
  | 'ComputerNormalProject'
  | 'Userapp'
  | 'UserappBuilder'
  | 'WebAgentRunner';

/** 工作区磁盘 */
export interface SandboxDisk {
  /** 文件系统总量（字节） */
  totalBytes: number;
  /** 已用（字节；与容器内 df /home/user 的 Used 一致） */
  usedBytes: number;
  /** 普通用户还能写入的空间（字节；不等于总量减已用，差的是保留块） */
  availableBytes: number;
  /** 已用占总量比例（百分数，一位小数；与 df 使用率一致） */
  usedPercent: number;
  /** 申请空间（字节）：K8s 为 PVC 容量，仅展示；Docker Compose 为 null */
  provisionedBytes: number | null;
  /** 来源：volume（K8s per-agent 卷）/ host（Docker Compose 宿主机文件系统）等 */
  source: string;
  /** 采样时间（ISO-8601） */
  sampledAt: string;
}

/** 进程角色分组内存聚合 */
export interface SandboxProcessGroups {
  /** 桌面 / 系统（字节，永不淘汰） */
  infraRssBytes: number;
  /** 平台服务 claude/MCP/file-server（字节，永不淘汰） */
  platformRssBytes: number;
  /** 会话工作负载（字节，看门狗可淘汰范围） */
  workloadRssBytes: number;
}

/** 容器内单进程明细 */
export interface SandboxProcess {
  /** 进程 ID（容器 pid namespace） */
  pid: number;
  /** 进程名（内核 comm） */
  comm: string;
  /** 角色分组：infra | platform | workload */
  group: SandboxProcessGroupName;
  /** RSS（MB） */
  rssMb: number;
  /** 累计 CPU 时间（秒；前端按采样差分得 CPU%） */
  cpuSeconds: number;
  /** 命令行前缀（≤120 字符） */
  argsHead: string;
}

/** 容器内 agent 执行的进程组聚合 */
export interface SandboxAgent {
  /** 所属 project */
  projectId: string;
  /** 当前执行的会话 ID（可空） */
  sessionId?: string | null;
  /** 执行状态 */
  status: SandboxAgentStatus;
  /** 进程组内进程数 */
  processCount: number;
  /** 进程组 RSS 合计（MB，含 MCP 子进程） */
  rssMb: number;
  /** 累计 CPU 秒 */
  cpuSeconds: number;
  /** 跟踪唯一标识 */
  tid: string;
}

/** 沙箱容器资源用量 */
export interface SandboxPodResourcesRes {
  /** 容器是否存活（存在且运行中） */
  alive: boolean;
  /** agent_runner 进程存活时长（秒） */
  uptimeSeconds: number;
  /** 容器 ID */
  containerId: string;
  /** 容器名称 */
  containerName: string;
  /** 实际解析到的容器族 */
  serviceType: SandboxServiceType;
  /** Pod ID（可空） */
  podId?: string | null;
  /** 用户 ID（可空） */
  userId?: string | null;
  /** 整容器 CPU 使用率（百分数，多核可超 100；首次查询无基线 / 采集降级时为 null） */
  containerCpuPercent: number | null;
  /** 容器 CPU 核数限额（未设限为 null） */
  containerCpuLimitCores: number | null;
  /** 整容器内存占用（MB） */
  containerMemoryMb: number | null;
  /** 容器内存限额（MB，未设限为 null） */
  containerMemoryLimitMb: number | null;
  /** 进程总数 */
  processCount: number | null;
  /** 工作区磁盘（采集降级时为 null） */
  disk: SandboxDisk | null;
  /** 进程角色分组内存聚合（采集降级时为 null） */
  processGroups: SandboxProcessGroups | null;
  /** 容器内单进程明细（仅 includeProcesses=true 返回） */
  processes?: SandboxProcess[] | null;
  /** 容器内 agent 执行的进程组聚合（仅 includeProcesses=true 返回） */
  agents?: SandboxAgent[] | null;
}

/**
 * 查询沙箱容器资源用量（CPU - 内存 - 磁盘）
 * CPU 使用率首次查询无基线时为 null（紧接着再查即有值）；
 * 采集降级时资源字段为 null，不报错。
 */
export async function getSandboxResources(
  params: GetSandboxResourcesParams,
): Promise<RequestResponse<SandboxPodResourcesRes>> {
  return request('/api/sandbox-files/resources', {
    method: 'GET',
    params,
  });
}

/** 上传同名冲突策略 */
export type SandboxFileConflictPolicy = 'reject' | 'overwrite' | 'rename';

/** 上传单个文件结果 */
export interface SandboxFileBatchItem {
  /** 源条目相对路径（上传时为落盘后的相对路径，失败为 null） */
  path: string | null;
  /** 文件名（仅上传） */
  name?: string;
  /** 是否成功 */
  success: boolean;
  /** 字节数（仅上传） */
  size?: number;
  /** 落盘 / 移动后的相对路径（成功时） */
  targetPath?: string;
  /** 是否覆盖了同名条目 */
  overwritten?: boolean;
  /** 是否因同名自动改名 */
  renamed?: boolean;
  /** 失败业务码（EEXIST / ENOENT / PROTECTED / ILLEGAL_PATH / EISDIR / CYCLE / TOO_LARGE …） */
  code?: string;
  /** 失败原因 */
  error?: string;
}

/** 批量操作结果 */
export interface SandboxFileBatchRes {
  /** 批量操作单条结果（移动 / 复制 / 删除 / 上传） */
  results: SandboxFileBatchItem[];
  /** 成功条数 */
  succeeded: number;
  /** 失败条数 */
  failed: number;
}

/** 上传沙箱文件参数（multipart/form-data） */
export interface UploadSandboxFilesParams {
  /** 沙箱 id */
  sandboxId: number;
  /**
   * 目标目录相对路径（空串=根）；不传时 relativePaths 相对管理根目录。
   * 与 relativePaths 的写法二选一，不要混用，混用会多出一层目录。
   */
  path?: string;
  /**
   * 与 files 同序的落盘路径，传数组时自动序列化为 JSON 数组字符串（协议要求）。
   * 每项取值：文件夹上传用 file.webkitRelativePath（含所选文件夹名作首段），
   * 普通多选用 file.name。数量须与 files 一致。
   */
  relativePaths?: string[] | string;
  /** 同名冲突策略；不传取服务端配置 */
  conflictPolicy?: SandboxFileConflictPolicy;
  /** 待上传文件，字段名 files 重复传 */
  files: File[];
}

/**
 * 上传文件（multipart）
 * 逐文件返回结果，失败项带 code / error；整体参数非法时返回错误。
 */
export async function uploadSandboxFiles(
  params: UploadSandboxFilesParams,
): Promise<RequestResponse<SandboxFileBatchRes>> {
  const { sandboxId, path, relativePaths, conflictPolicy, files } = params;
  const formData = new FormData();

  formData.append('sandboxId', String(sandboxId));
  if (path !== undefined) {
    formData.append('path', path);
  }
  if (relativePaths !== undefined) {
    formData.append(
      'relativePaths',
      Array.isArray(relativePaths)
        ? JSON.stringify(relativePaths)
        : relativePaths,
    );
  }
  if (conflictPolicy) {
    formData.append('conflictPolicy', conflictPolicy);
  }
  files.forEach((file) => {
    formData.append('files', file);
  });

  return request('/api/sandbox-files/upload', {
    method: 'POST',
    data: formData,
    // 失败提示由调用方统一处理，避免全局网络错误与业务提示重复弹出
    skipErrorHandler: true,
  });
}

/** 纯数字目录对应的会话 */
export interface SandboxFileConversationRes {
  /** 会话 id */
  id: number;
  /** 会话所属智能体 id */
  agentId: number;
  /** 会话标题 */
  topic: string;
}

/** 沙箱文件条目（目录 / 文件 / 符号链接） */
export interface SandboxFileEntryRes {
  /** 条目名 */
  name: string;
  /** 相对管理根目录的路径（分隔符 /；后续接口的 path 直接回传此值） */
  path: string;
  /** 是否目录（符号链接按目标类型判定） */
  isDir: boolean;
  /** 是否符号链接（悬空链接 isDir=false、size/mtimeMs 为 null） */
  isSymlink: boolean;
  /** 文件字节数；目录为 null */
  size: number | null;
  /** 修改时间（毫秒时间戳，可带小数） */
  mtimeMs: number | null;
  /** 小写扩展名（不含点）；目录为 null */
  extension: string | null;
  /** MIME 类型（.mp4 显式为 video/mp4）；目录为 null */
  mimeType: string | null;
  /** 目录子项数（与列表可见性口径一致，上限 1000 表示 ≥1000）；文件为 null，受保护目录为 null；搜索结果不带此字段 */
  childCount?: number | null;
  /** 是否隐藏项（. 开头） */
  isHidden: boolean;
  /** 是否受保护条目（harness 内部目录，不可读不可改） */
  isProtected: boolean;
  /** 纯数字目录对应的会话；其他条目或无对应会话时为空 */
  conversation?: SandboxFileConversationRes | null;
}

/** 重命名参数（同目录重命名，文件 / 目录通用；跨目录移动走 move） */
export interface RenameSandboxFileParams {
  /** 沙箱 id（云沙箱 scope=GLOBAL 或本人个人沙箱） */
  sandboxId?: number;
  /** 现有条目相对路径 */
  path?: string;
  /** 新名字（仅名字，跨目录移动走 move） */
  newName?: string;
}

/**
 * 同目录重命名，文件 / 目录通用；newName 仅名字（跨目录移动走 move）；目标重名 EEXIST
 */
export async function renameSandboxFile(
  params: RenameSandboxFileParams,
): Promise<RequestResponse<SandboxFileEntryRes>> {
  return request('/api/sandbox-files/rename', {
    method: 'POST',
    data: params,
    // 失败提示由调用方统一处理，避免全局网络错误与业务提示重复弹出
    skipErrorHandler: true,
  });
}

/** 移动 / 复制到目标目录参数 */
export interface SandboxFileTransferReq {
  /** 沙箱 id（云沙箱 scope=GLOBAL 或本人个人沙箱） */
  sandboxId?: number;
  /** 源条目相对路径数组，单次最多 1000 条 */
  paths?: string[];
  /** 目标目录相对路径（须已存在，空为管理根目录） */
  destDir?: string;
  /** 同名冲突策略：reject 拒绝（默认，取 file-server 配置）| overwrite 覆盖 | rename 自动改名 */
  conflictPolicy?: SandboxFileConflictPolicy;
}

/**
 * 移动到 destDir（须已存在），逐项返回结果（源与目标相同 / 移入自身子树 CYCLE）；
 * 同名冲突按 conflictPolicy；单次最多 1000 条
 */
export async function moveSandboxFiles(
  params: SandboxFileTransferReq,
): Promise<RequestResponse<SandboxFileBatchRes>> {
  return request('/api/sandbox-files/move', {
    method: 'POST',
    data: params,
    // 失败提示由调用方统一处理，避免全局网络错误与业务提示重复弹出
    skipErrorHandler: true,
  });
}

/** 新建目录参数 */
export interface SandboxFileCreateReq {
  /** 沙箱 id（云沙箱 scope=GLOBAL 或本人个人沙箱） */
  sandboxId?: number;
  /** 父目录相对路径（空为管理根目录，分隔符 /，来自 list 返回的 path） */
  parentPath?: string;
  /** 名称（支持中文等任意合法文件名，不含路径分隔符） */
  name?: string;
}

/**
 * 在 parentPath 下新建一层目录（父目录须存在）；
 * 重名 EEXIST、受保护名 PROTECTED；Windows 保留名 / 尾部点空格 INVALID_PARAM
 */
export async function createSandboxDirectory(
  params: SandboxFileCreateReq,
): Promise<RequestResponse<SandboxFileEntryRes>> {
  return request('/api/sandbox-files/mkdir', {
    method: 'POST',
    data: params,
    // 失败提示由调用方统一处理，避免全局网络错误与业务提示重复弹出
    skipErrorHandler: true,
  });
}

/** 多选下载（打包 zip）表单参数 */
export interface SandboxFileDownloadMultiForm {
  /** 沙箱 id */
  sandboxId: number;
  /**
   * 顶层条目相对路径（文件 / 目录），传数组时自动序列化为 JSON 数组字符串（协议要求）。
   * 单次最多 1000 条。
   */
  paths: string[] | string;
  /** zip 文件名（可空，默认首个条目名 + 等N项） */
  zipName?: string;
}

/**
 * 多选下载（打包 zip），application/x-www-form-urlencoded 表单提交。
 * 返回原始 blob 响应（含 headers），由调用方解析 Content-Disposition 并触发下载；
 * 体积超过 maxDownloadBytes 或条目数超过 20 万返回 400 TOO_LARGE。
 */
export async function downloadSandboxFiles(
  params: SandboxFileDownloadMultiForm,
): Promise<any> {
  const { sandboxId, paths, zipName } = params;
  const formData = new URLSearchParams();
  formData.append('sandboxId', String(sandboxId));
  formData.append(
    'paths',
    Array.isArray(paths) ? JSON.stringify(paths) : paths,
  );
  if (zipName) {
    formData.append('zipName', zipName);
  }

  return request('/api/sandbox-files/download-multi', {
    method: 'POST',
    data: formData,
    responseType: 'blob',
    getResponse: true,
    skipErrorHandler: true,
  });
}

/** 批量条目路径参数 */
export interface SandboxFilePathsReq {
  /** 沙箱 id（云沙箱 scope=GLOBAL 或本人个人沙箱） */
  sandboxId?: number;
  /** 条目相对路径数组，单次最多 1000 条 */
  paths?: string[];
}

/**
 * 批量删除（直接删除，不进回收站），逐项返回结果；单次最多 1000 条。
 * 受保护条目 PROTECTED、管理根目录 ROOT_FORBIDDEN；前端调用前务必二次确认。
 */
export async function deleteSandboxFiles(
  params: SandboxFilePathsReq,
): Promise<RequestResponse<SandboxFileBatchRes>> {
  return request('/api/sandbox-files/delete', {
    method: 'POST',
    data: params,
    // 失败提示由调用方统一处理，避免全局网络错误与业务提示重复弹出
    skipErrorHandler: true,
  });
}

/**
 * 复制到 destDir（须已存在），逐项返回结果（复制进自身子树 CYCLE）；
 * 同名冲突按 conflictPolicy；单次最多 1000 条
 */
export async function copySandboxFiles(
  params: SandboxFileTransferReq,
): Promise<RequestResponse<SandboxFileBatchRes>> {
  return request('/api/sandbox-files/copy', {
    method: 'POST',
    data: params,
    // 失败提示由调用方统一处理，避免全局网络错误与业务提示重复弹出
    skipErrorHandler: true,
  });
}

/**
 * 构造沙箱静态文件访问 URL（内联返回，支持 Range / 视频拖动；登录态走 ticket cookie）。
 * 路径按段编码（空格、中文、#、? 等），保留字面 +；目录返回 404。
 * 注意不要直接拼字符串绕过编码：每段使用 encodeURIComponent，服务端按段解码。
 */
export function getSandboxFileStaticUrl(
  sandboxId: number,
  path: string,
  baseUrl: string = process.env.BASE_URL || '',
): string {
  const normalizedPath = path.replace(/^\/+|\/+$/g, '');
  const encodedPath = normalizedPath
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const suffix = encodedPath ? `/${encodedPath}` : '';
  return `${baseUrl}/api/sandbox-files/static/${sandboxId}${suffix}`;
}

/** 查询单条目元数据参数 */
export interface GetSandboxFileStatParams {
  /** 沙箱 id */
  sandboxId: number;
  /** 条目相对路径（空串=管理根目录；直接回传 list 返回的 path，分隔符 /） */
  path: string;
  /** 是否包含隐藏项，默认 false（影响目录 childCount 口径） */
  showHidden?: boolean;
}

/**
 * 单条目元数据（上传后回显 / 局部刷新）；
 * path 为空串返回管理根目录自身（path 为空串、isProtected=true）
 */
export async function getSandboxFileStat(
  params: GetSandboxFileStatParams,
): Promise<RequestResponse<SandboxFileEntryRes>> {
  return request('/api/sandbox-files/stat', {
    method: 'GET',
    params,
  });
}

/** 命中类型过滤 */
export type SandboxFileSearchType = 'all' | 'dir' | 'file';

/** 搜索查询参数 */
export interface SandboxFileSearchQuery {
  /** 沙箱 id（云沙箱 scope=GLOBAL 或本人个人沙箱） */
  sandboxId: number;
  /** 起始目录相对路径（空为管理根目录） */
  path?: string;
  /** 关键词（名称大小写不敏感子串匹配，至少 1 个字符） */
  kw: string;
  /** 命中类型过滤：all（默认）| dir | file */
  type?: SandboxFileSearchType;
  /** 最多返回条目数，缺省 200，上限 1000 */
  limit?: number;
  /** 最多访问条目数，缺省 20000；触顶即 truncated=true */
  maxVisit?: number;
  /** 搜索耗时上限（毫秒），缺省 3000，上限 15000；到期停止扫描并可能返回已截断结果 */
  timeoutMs?: number;
}

/** 搜索响应 */
export interface SandboxFileSearchRes {
  /** 搜索起始目录 */
  path: string;
  /** 关键词（trim 后回显） */
  kw: string;
  /** 命中的文件条目（不带 childCount） */
  entries: SandboxFileEntryRes[];
  /** 是否触顶截断（limit / maxVisit / timeoutMs 任一触顶为 true） */
  truncated: boolean;
  /** 实际访问的条目数 */
  visited: number;
  /** 服务端耗时（毫秒） */
  elapsedMs: number;
}

/**
 * 搜索文件：按名称大小写不敏感子串匹配，从 path 起递归；
 * 跳过隐藏与受保护条目；有界（limit / maxVisit / timeoutMs 任一触顶 truncated=true）
 */
export async function searchSandboxFiles(
  params: SandboxFileSearchQuery,
): Promise<RequestResponse<SandboxFileSearchRes>> {
  return request('/api/sandbox-files/search', {
    method: 'GET',
    params,
  });
}

/** 目录内可见条目计数（不受 type / limit 影响） */
export interface SandboxFileCountsRes {
  /** 全部可见条目数 */
  total: number;
  /** 文件夹数 */
  dirs: number;
  /** 文件数 */
  files: number;
}

/** 列表查询参数 */
export interface SandboxFileListQuery {
  /** 沙箱 id */
  sandboxId: number;
  /** 目录相对路径（空为管理根目录，分隔符 /，来自 list 返回的 path） */
  path?: string;
  /** 返回条目类型过滤：all（默认）| dir | file；非法值按 400 拒绝 */
  type?: SandboxFileSearchType;
  /** 是否包含隐藏项（. 开头），默认 false；受保护条目会带 isProtected 返回 */
  showHidden?: boolean;
  /** 最多返回条目数（类型过滤后截取，超出 truncated=true）；不传取 file-server 配置上限 */
  limit?: number;
}

/** 列出目录响应 */
export interface SandboxFileListRes {
  /** 本次列出的目录（相对根，根为空串） */
  path: string;
  /** 目录条目（目录在前、名称自然排序） */
  entries: SandboxFileEntryRes[];
  /** 目录内可见条目计数（不受 type / limit 影响） */
  counts: SandboxFileCountsRes;
  /** 是否因 limit 截断（true 时 entries 少于 counts 中对应类型的数量） */
  truncated: boolean;
  /** 实际返回条目数 */
  returned: number;
  /** 本次生效的 limit */
  limit: number;
  /** 目录是否存在（false 表示根目录或目标目录不存在，返回空列表） */
  exists: boolean;
}

/**
 * 列出目录一层子项：目录在前、名称自然排序（数字 < 中文拼音 < 英文）；
 * 一次返回完整元数据（大小 / 修改时间 / 类型 / 子项数）与 counts。
 * 隐藏项（. 开头）默认不返回，showHidden=true 时返回并带 isHidden；
 * 受保护条目带 isProtected=true（不可读不可改）；
 * type 过滤与 limit 截断只影响 entries，counts 始终统计目录内全部可见条目。
 */
export async function listSandboxFiles(
  params: SandboxFileListQuery,
): Promise<RequestResponse<SandboxFileListRes>> {
  return request('/api/sandbox-files/list', {
    method: 'GET',
    params,
  });
}

/** 单文件 / 目录下载 URL 参数 */
export interface SandboxFileDownloadUrlOptions {
  /** inline=在线预览（不设 Content-Disposition）；其余 / 不传=附件下载 */
  disposition?: string;
  /** 基础地址，默认取 process.env.BASE_URL */
  baseUrl?: string;
}

/**
 * 构造单文件 / 目录下载 URL。
 * - 文件：流式返回，支持 Range（206）供视频 / 图片在线预览与断点续传；默认 disposition=attachment（带 RFC 5987 文件名），inline 不带。
 * - 目录：打包 zip 流（跳过受保护条目与目录内符号链接；超限返回 400 TOO_LARGE）。
 * - 错误（ENOENT / PROTECTED / ILLEGAL_PATH）以 JSON 信封返回对应状态码。
 * - 根目录本身不可下载。
 * Range / If-None-Match / If-Modified-Since 需通过请求头传递，不在此拼接。
 */
export function getSandboxFileDownloadUrl(
  sandboxId: number,
  path: string,
  options?: SandboxFileDownloadUrlOptions,
): string {
  const baseUrl = options?.baseUrl ?? (process.env.BASE_URL || '');
  const searchParams = new URLSearchParams();
  searchParams.append('sandboxId', String(sandboxId));
  searchParams.append('path', path);
  if (options?.disposition) {
    searchParams.append('disposition', options.disposition);
  }
  return `${baseUrl}/api/sandbox-files/download?${searchParams.toString()}`;
}

/** 沙箱文件管理模块配置 */
export interface SandboxFileConfigRes {
  /** 管理根目录名（basename，作面包屑根标签；不暴露绝对路径） */
  rootName: string;
  /** 单文件上传上限（字节） */
  maxUploadBytes: number;
  /** 单次上传文件数上限（文件夹上传计文件夹内文件总数） */
  maxUploadCount: number;
  /** 目录 / 多选打包下载总大小上限（字节） */
  maxDownloadBytes: number;
  /** 同名冲突默认策略：reject | overwrite | rename */
  conflictPolicy: SandboxFileConflictPolicy;
  /** 受保护条目名（不可读不可改，showHidden 时可见） */
  protectedEntries: string[];
  /** 单层列表最多返回条目数 */
  listMaxEntries: number;
}

/**
 * 查询沙箱文件管理模块配置（上限 / 冲突策略 / 根目录名），
 * 供前端提示与预校验（如上传前比对 maxUploadBytes）
 */
export async function getSandboxFileConfig(params: {
  sandboxId: number;
}): Promise<RequestResponse<SandboxFileConfigRes>> {
  return request('/api/sandbox-files/config', {
    method: 'GET',
    params,
  });
}

/** 我的电脑项（云电脑 + 个人电脑） */
export interface UserComputerDto {
  /** 沙箱 id */
  sandboxId: number;
  /** 名称 */
  name: string;
  /** 类型：GLOBAL=云电脑（租户共享配置，按用户分配容器）；USER=个人电脑 */
  scope: 'GLOBAL' | 'USER';
  /** 是否在线（个人电脑按客户端心跳；云电脑配置启用即视为在线，容器按需创建） */
  online: boolean;
  /** 描述 */
  description: string;
}

/**
 * 我的电脑列表（云电脑 + 个人电脑）。
 * 租户内启用的云沙箱（scope=GLOBAL，按用户分配容器）+ 本人个人电脑（scope=USER），
 * 含在线状态；云电脑排在前、个人电脑在后
 */
export async function getMyComputers(): Promise<
  RequestResponse<UserComputerDto[]>
> {
  return request('/api/sandbox/config/my-computers', {
    method: 'GET',
  });
}
