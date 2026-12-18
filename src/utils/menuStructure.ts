/**
 * 菜单树本地结构调整。
 */
import {
  MENU_CODE_HISTORY_CONVERSATION,
  MENU_CODE_MORE_PAGE,
  MENU_CODE_MY_COMPUTER,
} from '@/constants/menus.constants';
import type { MenuItemDto } from '@/types/interfaces/menu';

const MY_COMPUTER_PATH = '/my-computer-manage';

/**
 * 将底部独立入口「我的电脑」迁入「更多」二级菜单，紧跟「历史会话」。
 * 仅在「更多」菜单存在时迁移；否则保留原入口，避免无更多菜单时功能丢失。
 */
export function relocateMyComputerToMorePage(
  menus: MenuItemDto[],
): MenuItemDto[] {
  const myComputer = menus.find((menu) => menu.code === MENU_CODE_MY_COMPUTER);
  if (!myComputer) return menus;

  const morePage = menus.find((menu) => menu.code === MENU_CODE_MORE_PAGE);
  if (!morePage) return menus;

  const children = morePage.children || [];
  const alreadyInMorePage = children.some(
    (menu) => menu.code === MENU_CODE_MY_COMPUTER,
  );

  const nextChildren = alreadyInMorePage
    ? children
    : (() => {
        const movedItem: MenuItemDto = {
          ...myComputer,
          path: myComputer.path || MY_COMPUTER_PATH,
        };
        const historyIndex = children.findIndex(
          (menu) => menu.code === MENU_CODE_HISTORY_CONVERSATION,
        );
        const insertIndex =
          historyIndex >= 0 ? historyIndex + 1 : children.length;
        return [
          ...children.slice(0, insertIndex),
          movedItem,
          ...children.slice(insertIndex),
        ];
      })();

  return menus
    .filter((menu) => menu.code !== MENU_CODE_MY_COMPUTER)
    .map((menu) =>
      menu.code === MENU_CODE_MORE_PAGE
        ? { ...menu, children: nextChildren }
        : menu,
    );
}
