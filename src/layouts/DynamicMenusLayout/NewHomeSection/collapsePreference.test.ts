import { beforeEach, describe, expect, it } from 'vitest';

import {
  COLLAPSED_PROJECT_KEYS_KEY,
  PROJECT_SECTION_COLLAPSED_KEY,
  TASK_SECTION_COLLAPSED_KEY,
  isProjectExpanded,
  readCollapsedFlag,
  readProjectExpansionPreference,
  writeCollapsedFlag,
  writeProjectExpansionPreference,
} from './collapsePreference';

describe('首页分组收起偏好', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('没有记录时分组默认展开', () => {
    expect(readCollapsedFlag(PROJECT_SECTION_COLLAPSED_KEY)).toBe(false);
    expect(readCollapsedFlag(TASK_SECTION_COLLAPSED_KEY)).toBe(false);
  });

  it('收起落盘，展开时清掉记录', () => {
    writeCollapsedFlag(PROJECT_SECTION_COLLAPSED_KEY, true);
    expect(readCollapsedFlag(PROJECT_SECTION_COLLAPSED_KEY)).toBe(true);

    writeCollapsedFlag(PROJECT_SECTION_COLLAPSED_KEY, false);
    expect(readCollapsedFlag(PROJECT_SECTION_COLLAPSED_KEY)).toBe(false);
    expect(localStorage.getItem(PROJECT_SECTION_COLLAPSED_KEY)).toBeNull();
  });

  it('项目行默认收起，展开偏好及全部收起可往返', () => {
    const initial = readProjectExpansionPreference();
    expect(isProjectExpanded(initial, '1:100')).toBe(false);
    writeProjectExpansionPreference({
      legacyExpandedByDefault: false,
      keys: new Set(['1:100']),
    });
    const saved = readProjectExpansionPreference();
    expect(isProjectExpanded(saved, '1:100')).toBe(true);
    expect(isProjectExpanded(saved, '2:200')).toBe(false);

    writeProjectExpansionPreference({
      legacyExpandedByDefault: false,
      keys: new Set(),
    });
    expect(isProjectExpanded(readProjectExpansionPreference(), '1:100')).toBe(
      false,
    );
    expect(localStorage.getItem(COLLAPSED_PROJECT_KEYS_KEY)).not.toBeNull();
  });

  it('兼容旧版收起集合，坏数据回退默认收起', () => {
    localStorage.setItem(COLLAPSED_PROJECT_KEYS_KEY, '{oops');
    expect(isProjectExpanded(readProjectExpansionPreference(), '1:100')).toBe(
      false,
    );

    localStorage.setItem(COLLAPSED_PROJECT_KEYS_KEY, '{"1:100":true}');
    expect(isProjectExpanded(readProjectExpansionPreference(), '1:100')).toBe(
      false,
    );

    localStorage.setItem(COLLAPSED_PROJECT_KEYS_KEY, '["1:100",3,null]');
    const legacy = readProjectExpansionPreference();
    expect(isProjectExpanded(legacy, '1:100')).toBe(false);
    expect(isProjectExpanded(legacy, '2:200')).toBe(true);
  });
});
