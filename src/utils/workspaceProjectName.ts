/**
 * 从个人电脑工作目录路径解析隐式常规项目名称。
 * 首页选中文件夹后后端会建项目；项目名取最后一级目录，会话标题仍走原自动命名。
 */

/** 去掉首尾空白和末尾分隔符，便于取最后一级目录名。 */
const normalizeWorkspacePath = (workspacePath?: string | null): string =>
  (workspacePath || '').trim().replace(/[\\/]+$/, '');

/**
 * 取出工作目录最后一级文件夹名。
 *
 * @param workspacePath 个人电脑上选中的绝对路径，如 `/Users/admin/code/tianxuan`
 * @returns 文件夹名；路径为空、根目录或盘符时返回 undefined
 */
export const resolveProjectNameFromWorkspacePath = (
  workspacePath?: string | null,
): string | undefined => {
  const normalized = normalizeWorkspacePath(workspacePath);
  if (!normalized) {
    return undefined;
  }

  const segments = normalized.split(/[\\/]/).filter(Boolean);
  const folderName = segments[segments.length - 1]?.trim();
  // `C:` / `/` 不能当项目名
  if (!folderName || /^[a-zA-Z]:$/.test(folderName)) {
    return undefined;
  }
  return folderName;
};

/**
 * 项目名称是否已被用户定义。
 * 兼容 boolean 与 0/1；只有明确为真才阻止自动命名。
 */
export const isProjectNameDefined = (nameDefined: unknown): boolean =>
  nameDefined === true || nameDefined === 1;
