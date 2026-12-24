import Loading from '@/components/custom/Loading';
import { t } from '@/services/i18nRuntime';
import {
  apiGetRoleBoundMenuList,
  apiRoleBindMenu,
} from '@/services/menuPermission/roleManage';
import {
  apiGetGroupMenuList,
  apiGroupBindMenu,
} from '@/services/menuPermission/userGroupManage';
import {
  MenuBindTypeEnum,
  type MenuNodeInfo,
} from '@/types/menuPermission/menu-manage';
import {
  ResourceBindTypeEnum,
  type ResourceTreeNode,
} from '@/types/menuPermission/permission-resources';
import { Button, Modal, message } from 'antd';
import classNames from 'classnames';
import React, { useEffect, useMemo, useState } from 'react';
import { useRequest } from 'umi';
import MenuPermissionTree from './MenuPermissionTree';
import styles from './index.less';

const cx = classNames.bind(styles);

interface MenuPermissionModalProps {
  /** 是否打开 */
  open: boolean;
  targetId: number;
  name: string;
  /** 类型：角色、用户组 */
  type?: 'role' | 'userGroup';
  /** 关闭回调 */
  onClose: () => void;
  /** 成功回调 */
  onSuccess?: () => void;
}

/**
 * 菜单权限抽屉组件
 * 用于配置角色的菜单权限
 */
const MenuPermissionModal: React.FC<MenuPermissionModalProps> = ({
  open,
  targetId,
  name,
  type = 'role',
  onClose,
  onSuccess,
}) => {
  const [selectedMenuIds, setSelectedMenuIds] = useState<React.Key[]>([]);
  // 管理资源码的选中状态：key 为菜单ID，value 为该菜单关联的资源码ID列表
  const [selectedResourceIds, setSelectedResourceIds] = useState<
    Map<React.Key, React.Key[]>
  >(new Map());
  // 初始资源码选中状态（从接口数据中提取，用于回显）
  const [initialResourceIds, setInitialResourceIds] = useState<
    Map<React.Key, React.Key[]>
  >(new Map());

  // 根据类型选择不同的API
  const apiKey =
    type === 'role' ? apiGetRoleBoundMenuList : apiGetGroupMenuList;

  // 根据类型选择不同的绑定菜单API
  const bindMenuApi = type === 'role' ? apiRoleBindMenu : apiGroupBindMenu;

  // 初始化选中的菜单ID
  const getSelectedMenuIds = (menus: MenuNodeInfo[]): React.Key[] => {
    const ids: React.Key[] = [];
    menus?.forEach((menu) => {
      // 如果菜单已绑定，添加到选中列表
      if (menu.menuBindType === MenuBindTypeEnum.AllBound) {
        // 全部绑定
        ids.push(menu.id);
      }
      // 递归处理子菜单
      if (menu.children && menu.children.length > 0) {
        ids.push(...getSelectedMenuIds(menu.children));
      }
    });
    return ids;
  };

  /**
   * 从资源树中提取已绑定的资源ID（根据resourceBindType判断）
   */
  const extractBoundResourceIds = (
    resources: ResourceTreeNode[],
  ): React.Key[] => {
    const ids: React.Key[] = [];
    resources.forEach((resource) => {
      // 如果资源已绑定（AllBound 或 PartiallyBound），则添加到列表
      if (resource.resourceBindType === ResourceBindTypeEnum.AllBound) {
        ids.push(resource.id);
      }
      // 递归处理子节点
      if (resource.children && resource.children.length > 0) {
        ids.push(...extractBoundResourceIds(resource.children));
      }
    });
    return ids;
  };

  /**
   * 从菜单树中提取初始资源码选中状态
   * 资源权限与菜单自身的绑定类型相互独立，只要接口返回了已绑定的资源就需要回显
   */
  const extractInitialResourceIds = (
    menus: MenuNodeInfo[],
  ): Map<React.Key, React.Key[]> => {
    const resourceIdsMap = new Map<React.Key, React.Key[]>();

    const processMenuTree = (menuList: MenuNodeInfo[]) => {
      menuList.forEach((menu) => {
        if (menu.resourceTree && menu.resourceTree.length > 0) {
          resourceIdsMap.set(
            menu.id,
            extractBoundResourceIds(menu.resourceTree),
          );
        } else if (menu.menuBindType === MenuBindTypeEnum.Unbound) {
          resourceIdsMap.set(menu.id, []);
        }

        // 递归处理子菜单
        if (menu.children && menu.children.length > 0) {
          processMenuTree(menu.children);
        }
      });
    };

    processMenuTree(menus);
    return resourceIdsMap;
  };

  // 查询目标已绑定的菜单
  const {
    run: runGetMenuList,
    data: menuTree,
    loading: getMenuLoading,
  } = useRequest(apiKey, {
    manual: true,
    onSuccess: (data: MenuNodeInfo[]) => {
      setSelectedMenuIds(getSelectedMenuIds(data));
      // 从接口数据中提取初始资源码选中状态
      const initialResourceIdsMap = extractInitialResourceIds(data);
      setInitialResourceIds(initialResourceIdsMap);
      // 设置初始资源码选中状态
      setSelectedResourceIds(initialResourceIdsMap);
    },
  });

  // 目标绑定菜单（全量覆盖）
  const { run: runBindMenu, loading: bindMenuLoading } = useRequest(
    bindMenuApi,
    {
      manual: true,
      debounceInterval: 300,
      onSuccess: () => {
        message.success(t('PC.Pages.SystemMenuPermissionModal.saveSuccess'));
        onSuccess?.();
      },
    },
  );

  useEffect(() => {
    if (open && targetId) {
      // 查询目标已绑定的菜单
      runGetMenuList(targetId);
    } else {
      // 重置状态
      setSelectedMenuIds([]);
      setSelectedResourceIds(new Map());
      setInitialResourceIds(new Map());
    }
  }, [open, targetId]);

  // 用户组需要过滤掉生态市场和系统管理这两个菜单
  const filterMenuTree = useMemo(() => {
    if (!menuTree) return [];

    // 角色：不做过滤，直接返回完整菜单树
    if (type === 'role') {
      return menuTree;
    }

    // 用户组：过滤掉 code 为 'system_manage' 的菜单
    const filterMenus = (menus: MenuNodeInfo[]): MenuNodeInfo[] => {
      return menus
        .filter((menu) => menu.code !== 'system_manage')
        .map((menu) => ({
          ...menu,
          children: menu.children ? filterMenus(menu.children) : undefined,
        }));
    };

    return filterMenus(menuTree);
  }, [menuTree, type]);

  /**
   * 根据资源码选中状态构建资源树
   */
  const buildResourceTree = (
    resources: ResourceTreeNode[],
    selectedResourceIds: React.Key[],
  ): ResourceTreeNode[] => {
    return resources.map((resource) => {
      const isResourceSelected = selectedResourceIds.includes(resource.id);
      const hasChildren = resource.children && resource.children.length > 0;

      let resourceBindType = ResourceBindTypeEnum.Unbound; // 未绑定
      let children: ResourceTreeNode[] | undefined;

      if (hasChildren) {
        // 递归处理子节点
        children = buildResourceTree(resource.children!, selectedResourceIds);

        // 检查子节点的绑定状态
        const allChildrenSelected = children?.every(
          (child) => child.resourceBindType === ResourceBindTypeEnum.AllBound,
        );
        const someChildrenSelected = children?.some(
          (child) =>
            child.resourceBindType === ResourceBindTypeEnum.AllBound ||
            child.resourceBindType === ResourceBindTypeEnum.PartiallyBound,
        );

        if (isResourceSelected && allChildrenSelected) {
          // 当前节点选中且所有子节点都是全部绑定
          resourceBindType = ResourceBindTypeEnum.AllBound; // 全部绑定
        } else if (isResourceSelected || someChildrenSelected) {
          // 当前节点选中或部分子节点绑定
          resourceBindType = ResourceBindTypeEnum.PartiallyBound; // 部分绑定
        } else {
          // 当前节点未选中且没有子节点绑定
          resourceBindType = ResourceBindTypeEnum.Unbound;
        }
      } else {
        // 叶子节点：选中则为全部绑定，未选中则为未绑定
        resourceBindType = isResourceSelected
          ? ResourceBindTypeEnum.AllBound
          : ResourceBindTypeEnum.Unbound;
      }

      return {
        ...resource,
        resourceBindType,
        children,
      };
    });
  };

  // 构建菜单树结构（需要根据选中的菜单ID构建）
  const buildMenuTree = (
    menus: MenuNodeInfo[],
    selectedIds: React.Key[],
  ): MenuNodeInfo[] => {
    return menus.map((menu) => {
      const isSelected = selectedIds.includes(menu.id);
      const hasChildren = menu.children && menu.children.length > 0;

      // 构建资源树：根据资源码选中状态构建
      let resourceTree: ResourceTreeNode[] | undefined;
      let hasBoundResource = false;
      if (menu.resourceTree && menu.resourceTree.length > 0) {
        const menuSelectedResourceIds = selectedResourceIds.get(menu.id) || [];
        resourceTree = buildResourceTree(
          menu.resourceTree,
          menuSelectedResourceIds,
        );
        hasBoundResource = resourceTree.some(
          (resource) =>
            resource.resourceBindType !== ResourceBindTypeEnum.Unbound,
        );
      }

      let menuBindType = MenuBindTypeEnum.Unbound; // 未绑定
      let children: MenuNodeInfo[] | undefined;

      if (hasChildren) {
        // 递归处理子节点
        children = buildMenuTree(menu.children!, selectedIds);

        // 检查子节点的绑定状态
        const allChildrenSelected = children?.every(
          (child) => child.menuBindType === MenuBindTypeEnum.AllBound,
        );
        const someChildrenSelected = children?.some(
          (child) =>
            child.menuBindType === MenuBindTypeEnum.AllBound ||
            child.menuBindType === MenuBindTypeEnum.PartiallyBound,
        );

        if (isSelected && allChildrenSelected) {
          // 当前节点选中且所有子节点都是全部绑定
          menuBindType = MenuBindTypeEnum.AllBound; // 全部绑定
        } else if (isSelected || someChildrenSelected || hasBoundResource) {
          // 当前节点选中、部分子节点绑定或自身存在已绑定资源
          menuBindType = MenuBindTypeEnum.PartiallyBound; // 部分绑定
        } else {
          // 当前节点未选中且没有子节点或资源绑定
          menuBindType = MenuBindTypeEnum.Unbound;
        }
      } else {
        // 叶子节点：选中则为全部绑定，仅绑定了部分资源时为部分绑定，否则未绑定
        if (isSelected) {
          menuBindType = MenuBindTypeEnum.AllBound;
        } else if (hasBoundResource) {
          menuBindType = MenuBindTypeEnum.PartiallyBound;
        } else {
          menuBindType = MenuBindTypeEnum.Unbound;
        }
      }

      return {
        id: menu.id,
        name: menu.name,
        menuBindType,
        children,
        resourceTree,
      };
    });
  };

  // 处理保存
  const handleSave = () => {
    if (!targetId || !filterMenuTree) return;

    // 构建资源树结构
    const updatedMenuTree = buildMenuTree(filterMenuTree, selectedMenuIds);

    // 根据类型选择不同的ID
    const id = type === 'role' ? 'roleId' : 'groupId';
    // 构建绑定菜单参数
    const bindMenuParams = {
      [id]: targetId,
      menuTree: updatedMenuTree,
    };

    runBindMenu(bindMenuParams);
  };

  // 判断是否没有菜单数据
  const hasNoMenuData =
    !getMenuLoading && (!filterMenuTree || filterMenuTree.length === 0);

  return (
    <Modal
      open={open}
      width={600}
      onCancel={onClose}
      title={t('PC.Pages.SystemMenuPermissionModal.titleWithName', name)}
      onOk={handleSave}
      okButtonProps={{ loading: bindMenuLoading }}
      className={cx(styles.menuPermissionModal)}
      destroyOnHidden={true}
      okText={t('PC.Common.Global.confirm')}
      cancelText={t('PC.Common.Global.cancel')}
      footer={
        hasNoMenuData
          ? [
              <Button key="cancel" onClick={onClose}>
                {t('PC.Common.Global.cancel')}
              </Button>,
            ]
          : undefined // 使用默认 footer（包含确认和取消按钮）
      }
    >
      {/* 弹窗内容 */}
      <div className={cx(styles.content)}>
        {getMenuLoading ? (
          <div
            className={cx('flex', 'items-center', 'content-center', 'h-full')}
          >
            <Loading />
          </div>
        ) : filterMenuTree && filterMenuTree.length > 0 ? (
          <MenuPermissionTree
            menuTree={filterMenuTree}
            selectedKeys={selectedMenuIds}
            onSelect={setSelectedMenuIds}
            onResourceChange={setSelectedResourceIds}
            initialResourceIds={initialResourceIds}
          />
        ) : (
          <div className={cx(styles.empty)}>
            {t('PC.Pages.SystemMenuPermissionModal.emptyMenuData')}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default MenuPermissionModal;
