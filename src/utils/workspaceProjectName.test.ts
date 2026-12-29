import { describe, expect, it } from 'vitest';
import {
  isProjectNameDefined,
  resolveProjectNameFromWorkspacePath,
} from './workspaceProjectName';

describe('resolveProjectNameFromWorkspacePath', () => {
  it('取 Unix / Windows 路径的最后一级目录名', () => {
    expect(
      resolveProjectNameFromWorkspacePath('/Users/admin/code/tianxuan'),
    ).toBe('tianxuan');
    expect(
      resolveProjectNameFromWorkspacePath('C:\\Users\\admin\\code\\tianxuan'),
    ).toBe('tianxuan');
  });

  it('忽略末尾分隔符和空白', () => {
    expect(
      resolveProjectNameFromWorkspacePath('  /Users/admin/code/tianxuan/  '),
    ).toBe('tianxuan');
  });

  it('空路径、根目录和盘符不产出项目名', () => {
    expect(resolveProjectNameFromWorkspacePath('')).toBeUndefined();
    expect(resolveProjectNameFromWorkspacePath(undefined)).toBeUndefined();
    expect(resolveProjectNameFromWorkspacePath('/')).toBeUndefined();
    expect(resolveProjectNameFromWorkspacePath('C:\\')).toBeUndefined();
  });
});

describe('isProjectNameDefined', () => {
  it('仅 true / 1 视为已命名', () => {
    expect(isProjectNameDefined(true)).toBe(true);
    expect(isProjectNameDefined(1)).toBe(true);
    expect(isProjectNameDefined(false)).toBe(false);
    expect(isProjectNameDefined(0)).toBe(false);
    expect(isProjectNameDefined(undefined)).toBe(false);
  });
});
