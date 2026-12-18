import type { MenuItemDto } from '@/types/interfaces/menu';
import { describe, expect, it } from 'vitest';
import { relocateMyComputerToMorePage } from './menuStructure';

const buildMenu = (overrides: Partial<MenuItemDto>): MenuItemDto =>
  ({
    code: 'menu',
    name: '菜单',
    path: '/menu',
    children: [],
    ...overrides,
  } as MenuItemDto);

const myComputer = buildMenu({
  code: 'my_computer',
  name: '我的电脑',
  path: '/my-computer-manage',
});

describe('relocateMyComputerToMorePage', () => {
  it('将我的电脑从底部入口移到更多菜单历史会话下方', () => {
    const menus = [
      buildMenu({ code: 'documents' }),
      myComputer,
      buildMenu({
        code: 'more_page',
        name: '更多',
        path: '/more-page',
        children: [
          buildMenu({ code: 'api_key', path: '/more-page/api-key' }),
          buildMenu({
            code: 'history_conversation',
            path: '/more-page/history-conversation',
          }),
          buildMenu({
            code: 'my_subscriptions',
            path: '/more-page/my-subscriptions',
          }),
        ],
      }),
    ];

    const result = relocateMyComputerToMorePage(menus);
    expect(result.map((item) => item.code)).toEqual(['documents', 'more_page']);
    expect(result[1].children?.map((item) => item.code)).toEqual([
      'api_key',
      'history_conversation',
      'my_computer',
      'my_subscriptions',
    ]);
    expect(result[1].children?.[2]).toMatchObject({
      code: 'my_computer',
      name: '我的电脑',
      path: '/my-computer-manage',
    });
  });

  it('没有更多菜单时保留原底部入口', () => {
    const menus = [myComputer, buildMenu({ code: 'documents' })];
    expect(relocateMyComputerToMorePage(menus)).toBe(menus);
  });

  it('我的电脑已在更多菜单内时移除顶部重复项', () => {
    const menus = [
      myComputer,
      buildMenu({
        code: 'more_page',
        children: [buildMenu({ code: 'my_computer' })],
      }),
    ];
    const result = relocateMyComputerToMorePage(menus);
    expect(result).toHaveLength(1);
    expect(result[0].children?.map((item) => item.code)).toEqual([
      'my_computer',
    ]);
  });
});
