import type { MenuItemDto } from '@/types/interfaces/menu';
import { MenuEnabledEnum } from '@/types/menuPermission/menu-manage';
import { findMicroAppRoute, resolveMicroAppMenuPath } from './microAppRoutes';

/** 与实际消息微应用接管策略同源，避免给通知中心或外链显示 IM 角标。 */
export function isImMenu(menu: MenuItemDto): boolean {
  const path = resolveMicroAppMenuPath(menu);
  return path !== null && findMicroAppRoute(path)?.name === 'nuwax-im-web';
}

/** 菜单及其祖先均启用时，才允许伙伴后台接入。 */
export function containsEnabledImMenu(menus: readonly MenuItemDto[]): boolean {
  return menus.some(
    (menu) =>
      menu.status === MenuEnabledEnum.Enabled &&
      (isImMenu(menu) ||
        (!!menu.children && containsEnabledImMenu(menu.children))),
  );
}
