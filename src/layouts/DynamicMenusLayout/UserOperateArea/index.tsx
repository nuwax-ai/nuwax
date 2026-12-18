import SvgIcon from '@/components/base/SvgIcon';
import { EVENT_TYPE } from '@/constants/event.constants';
import {
  MENU_CODE_MORE_PAGE,
  USER_OPERATE_AREA,
} from '@/constants/menus.constants';
import { dict } from '@/services/i18nRuntime';
import { UserOperatorAreaEnum } from '@/types/enums/menus';
import type { UserOperateAreaItemType } from '@/types/interfaces/layouts';
import { MenuItemDto } from '@/types/interfaces/menu';
import eventBus from '@/utils/eventBus';
import { Badge, Tooltip } from 'antd';
import classNames from 'classnames';
import { cloneDeep } from 'lodash';
import React, { useEffect, useMemo } from 'react';
import { useModel } from 'umi';
import ConnectDevicePopover from '../ConnectDevicePopover';
import styles from './index.less';

const cx = classNames.bind(styles);

// 菜单栏~用户操作区域类型
export interface UserOperateAreaType {
  /** 一级菜单列表 */
  menus: MenuItemDto[];
  onClick: (item: MenuItemDto) => void;
}

/**
 * 一级菜单栏底部的用户操作区域组件
 */
const UserOperateArea: React.FC<UserOperateAreaType> = ({ menus, onClick }) => {
  const { unreadCount, runNotifyMessageUnreadCount } = useModel('layout');

  const dataSource: UserOperateAreaItemType[] = useMemo(() => {
    const _userOperateArea = cloneDeep(USER_OPERATE_AREA);
    return _userOperateArea.map((item: UserOperateAreaItemType) => {
      if (item.type === UserOperatorAreaEnum.Document) {
        item.title = dict('PC.Components.UserOperate.documents');
      }
      if (item.type === UserOperatorAreaEnum.Computer) {
        item.title = dict('PC.Components.UserOperate.myComputer');
      }
      if (item.type === UserOperatorAreaEnum.Message) {
        item.title =
          unreadCount > 0
            ? dict(
                'PC.Components.UserOperate.unreadMessageCount',
                String(unreadCount),
              )
            : dict('PC.Components.UserOperate.noUnreadMessage');
      }
      return item;
    });
  }, [unreadCount, USER_OPERATE_AREA]);

  useEffect(() => {
    // 初始化查询未读消息数量
    runNotifyMessageUnreadCount();
    // 监听新消息事件
    eventBus.on(EVENT_TYPE.NewNotifyMessage, runNotifyMessageUnreadCount);

    return () => {
      eventBus.off(EVENT_TYPE.NewNotifyMessage, runNotifyMessageUnreadCount);
    };
  }, []);

  const hasMorePageMenu = (menus || []).some(
    (item: MenuItemDto) => item.code === MENU_CODE_MORE_PAGE,
  );

  /** 多端连接入口：占原「我的电脑」图标位置（「更多」上方） */
  const renderConnectDeviceEntry = () => (
    <ConnectDevicePopover placement="right">
      <div
        className={cx(
          styles['user-icon'],
          'flex',
          'content-center',
          'items-center',
          'cursor-pointer',
        )}
        aria-label={dict('PC.Layouts.DynamicMenusLayout.ConnectDevice.title')}
      >
        <div className={cx(styles['active-icon-container'])}>
          <SvgIcon name="icons-nav-connect-device" />
        </div>
      </div>
    </ConnectDevicePopover>
  );

  return (
    <>
      {menus?.map((item: MenuItemDto, index) => (
        <React.Fragment key={item.code || index}>
          {item.code === MENU_CODE_MORE_PAGE && renderConnectDeviceEntry()}
          <Tooltip
            placement="right"
            color={'#fff'}
            styles={{
              body: { color: '#000' },
            }}
            title={item.name}
          >
            <div
              className={cx(
                styles['user-icon'],
                'flex',
                'content-center',
                'items-center',
                'cursor-pointer',
                { [styles.last]: index === dataSource.length - 1 },
              )}
              onClick={() => onClick(item)}
            >
              {item.code === 'notification' && unreadCount > 0 ? (
                <Badge count={unreadCount} size="small">
                  <div className={cx(styles['active-icon-container'])}>
                    {item.icon ? <SvgIcon name={item.icon} /> : null}
                  </div>
                </Badge>
              ) : (
                <div className={cx(styles['active-icon-container'])}>
                  <SvgIcon name={item.icon || 'icons-common-more'} />
                </div>
              )}
            </div>
          </Tooltip>
        </React.Fragment>
      ))}
      {!hasMorePageMenu && renderConnectDeviceEntry()}
    </>
  );
};

export default UserOperateArea;
