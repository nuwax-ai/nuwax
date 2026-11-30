import type { MenuItemDto } from '@/types/interfaces/menu';
import { describe, expect, it } from 'vitest';
import { containsEnabledImMenu } from './imMenuPolicy';

const im = { code: 'message', path: '/instant-message', status: 1 };

describe('伙伴菜单权限', () => {
  it('只识别启用的伙伴入口及其启用的祖先', () => {
    const has = (menus: unknown[]) =>
      containsEnabledImMenu(menus as MenuItemDto[]);
    expect(has([])).toBe(false);
    expect(has([im])).toBe(true);
    expect(has([{ ...im, status: 0 }])).toBe(false);
    expect(has([{ status: 1, children: [im] }])).toBe(true);
    expect(has([{ status: 0, children: [im] }])).toBe(false);
    expect(has([{ code: 'message', path: '/notification', status: 1 }])).toBe(
      false,
    );
    expect(
      has([
        {
          code: 'message',
          path: 'https://other.example/instant-message',
          status: 1,
        },
      ]),
    ).toBe(false);
  });
});
