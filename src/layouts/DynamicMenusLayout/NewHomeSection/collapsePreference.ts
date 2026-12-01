/**
 * 首页会话域的分组收起偏好（NW-149）。
 *
 * <p>项目分组头、任务分组头以及项目行内的展开状态都记在 localStorage：
 * 用户收起后刷新页面或重开客户端仍保持收起。分组权重是「最后一次操作」，
 * 不做过期；读取失败（无痕模式、配额满、历史脏值）时项目行默认收起，
 * 不能因为读偏好把列表渲染打断。
 */

import { COLLAPSED_PROJECT_KEYS_KEY } from '@/constants/homeLayout.constants';

export {
  COLLAPSED_PROJECT_KEYS_KEY,
  PROJECT_SECTION_COLLAPSED_KEY,
  TASK_SECTION_COLLAPSED_KEY,
} from '@/constants/homeLayout.constants';

function storage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** 读取分组头收起态；没有记录或读取失败按展开处理 */
export function readCollapsedFlag(key: string): boolean {
  try {
    return storage()?.getItem(key) === '1';
  } catch {
    return false;
  }
}

/** 写入分组头收起态；展开时删除记录，避免无意义残留 */
export function writeCollapsedFlag(key: string, collapsed: boolean): void {
  try {
    const store = storage();
    if (!store) return;
    if (collapsed) store.setItem(key, '1');
    else store.removeItem(key);
  } catch {
    // 持久化失败不影响当前交互，下次进入退化为默认展开
  }
}

export interface ProjectExpansionPreference {
  /** 旧版数组只记录收起项，其他项目原来默认展开。 */
  legacyExpandedByDefault: boolean;
  keys: Set<string>;
}

export function isProjectExpanded(
  preference: ProjectExpansionPreference,
  key: string,
): boolean {
  return preference.legacyExpandedByDefault
    ? !preference.keys.has(key)
    : preference.keys.has(key);
}

/** 新版记录展开项；旧版收起集合仍按原口径读取。 */
export function readProjectExpansionPreference(): ProjectExpansionPreference {
  const fallback = (): ProjectExpansionPreference => ({
    legacyExpandedByDefault: false,
    keys: new Set(),
  });
  try {
    const raw = storage()?.getItem(COLLAPSED_PROJECT_KEYS_KEY);
    if (!raw) return fallback();
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return {
        legacyExpandedByDefault: true,
        keys: new Set(
          parsed.filter((item): item is string => typeof item === 'string'),
        ),
      };
    }
    if (
      parsed &&
      typeof parsed === 'object' &&
      'version' in parsed &&
      parsed.version === 2 &&
      'expanded' in parsed &&
      Array.isArray(parsed.expanded)
    ) {
      return {
        legacyExpandedByDefault: false,
        keys: new Set(
          parsed.expanded.filter(
            (item): item is string => typeof item === 'string',
          ),
        ),
      };
    }
    return fallback();
  } catch {
    return fallback();
  }
}

/** 空展开集合也需落盘，以区分新版默认收起与旧版收起集合。 */
export function writeProjectExpansionPreference(
  preference: ProjectExpansionPreference,
): void {
  try {
    const store = storage();
    if (!store) return;
    const keys = Array.from(preference.keys);
    store.setItem(
      COLLAPSED_PROJECT_KEYS_KEY,
      JSON.stringify(
        preference.legacyExpandedByDefault
          ? keys
          : { version: 2, expanded: keys },
      ),
    );
  } catch {
    // 写失败只丢偏好，不影响当前交互。
  }
}
