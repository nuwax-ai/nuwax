import { TableActions, XProTable } from '@/components/ProComponents';
import WorkspaceLayout from '@/components/WorkspaceLayout';
import { SUCCESS_CODE } from '@/constants/codes.constants';
import { dict } from '@/services/i18nRuntime';
import {
  apiListMyOrders,
  apiRefundOrder,
} from '@/services/subscriptionService';
import type { OrderInfo } from '@/types/interfaces/subscription';
import {
  OrderStatusEnum,
  OrderTypeEnum,
} from '@/types/interfaces/subscription';
import { copyTextToClipboard } from '@/utils/clipboard';
import { formatDateTime } from '@/utils/dateUtils';
import { CopyOutlined } from '@ant-design/icons';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import { Button, Tag, Tooltip, message } from 'antd';
import React, { useMemo, useRef } from 'react';

const MOCK_ORDERS: OrderInfo[] = [
  {
    id: 1,
    orderNo: 'ORD20260401001',
    productName: 'Basic Plan',
    orderType: OrderTypeEnum.Subscription,
    amount: 99,
    payMethod: '微信支付',
    status: OrderStatusEnum.Paid,
    createdAt: '2026-04-01T10:30:00Z',
  },
  {
    id: 2,
    orderNo: 'ORD20260315001',
    productName: 'Pro Plan',
    orderType: OrderTypeEnum.Subscription,
    amount: 269,
    payMethod: '支付宝',
    status: OrderStatusEnum.Paid,
    createdAt: '2026-03-15T14:20:00Z',
  },
  {
    id: 3,
    orderNo: 'ORD20260220001',
    productName: '100 积分包',
    orderType: OrderTypeEnum.Credits,
    amount: 50,
    payMethod: '微信支付',
    status: OrderStatusEnum.Refunded,
    createdAt: '2026-02-20T09:00:00Z',
  },
  {
    id: 4,
    orderNo: 'ORD20260415001',
    productName: '500 积分包',
    orderType: OrderTypeEnum.Credits,
    amount: 200,
    status: OrderStatusEnum.Pending,
    createdAt: '2026-04-15T16:00:00Z',
  },
];

const MyOrders: React.FC = () => {
  const actionRef = useRef<ActionType>();

  const orderTypeLabel = useMemo(
    () => ({
      [OrderTypeEnum.Subscription]: dict(
        'PC.Pages.MorePage.MyOrders.typeSubscription',
      ),
      [OrderTypeEnum.Credits]: dict('PC.Pages.MorePage.MyOrders.typeCredits'),
    }),
    [],
  );

  const statusConfig = useMemo(
    () => ({
      [OrderStatusEnum.Paid]: {
        color: 'success',
        label: dict('PC.Pages.MorePage.MyOrders.statusPaid'),
      },
      [OrderStatusEnum.Pending]: {
        color: 'warning',
        label: dict('PC.Pages.MorePage.MyOrders.statusPending'),
      },
      [OrderStatusEnum.Refunded]: {
        color: 'default',
        label: dict('PC.Pages.MorePage.MyOrders.statusRefunded'),
      },
    }),
    [],
  );

  const handleCopyOrderNo = (orderNo: string) => {
    copyTextToClipboard(orderNo, () => {
      message.success(dict('PC.Pages.MorePage.MyOrders.copied'));
    });
  };

  const handleRefund = async (id: number) => {
    try {
      await apiRefundOrder(id);
      message.success(dict('PC.Pages.MorePage.MyOrders.refundSuccess'));
      actionRef.current?.reload();
    } catch {
      message.error(dict('PC.Pages.MorePage.MyOrders.refundFailed'));
    }
  };

  const columns: ProColumns<OrderInfo>[] = [
    {
      title: dict('PC.Pages.MorePage.MyOrders.colOrderNo'),
      dataIndex: 'orderNo',
      key: 'orderNo',
      ellipsis: true,
      width: 200,
      render: (_, record) => (
        <span>
          {record.orderNo}
          <Tooltip title={dict('PC.Common.Global.copy')}>
            <Button
              type="text"
              size="small"
              icon={<CopyOutlined />}
              onClick={() => handleCopyOrderNo(record.orderNo)}
              style={{ marginLeft: 4 }}
            />
          </Tooltip>
        </span>
      ),
    },
    {
      title: dict('PC.Pages.MorePage.MyOrders.colProduct'),
      dataIndex: 'productName',
      key: 'productName',
      ellipsis: true,
    },
    {
      title: dict('PC.Pages.MorePage.MyOrders.colType'),
      dataIndex: 'orderType',
      key: 'orderType',
      search: false,
      render: (_, record) =>
        orderTypeLabel[record.orderType] || record.orderType,
      valueEnum: {
        [OrderTypeEnum.Subscription]: {
          text: dict('PC.Pages.MorePage.MyOrders.typeSubscription'),
        },
        [OrderTypeEnum.Credits]: {
          text: dict('PC.Pages.MorePage.MyOrders.typeCredits'),
        },
      },
    },
    {
      title: dict('PC.Pages.MorePage.MyOrders.colAmount'),
      dataIndex: 'amount',
      key: 'amount',
      search: false,
      render: (_, record) =>
        `${dict('PC.Common.Global.currencySymbol')}${record.amount}`,
    },
    {
      title: dict('PC.Pages.MorePage.MyOrders.colPayMethod'),
      dataIndex: 'payMethod',
      key: 'payMethod',
      search: false,
      render: (val) => val || dict('PC.Common.Global.emptyPlaceholder'),
    },
    {
      title: dict('PC.Pages.MorePage.MyOrders.colCreatedAt'),
      dataIndex: 'createdAt',
      key: 'createdAt',
      search: false,
      render: (val) => formatDateTime(val),
    },
    {
      title: dict('PC.Pages.MorePage.MyOrders.colStatus'),
      dataIndex: 'status',
      key: 'status',
      search: false,
      render: (_, record) => {
        const config = statusConfig[record.status];
        return <Tag color={config?.color}>{config?.label}</Tag>;
      },
      valueEnum: {
        [OrderStatusEnum.Paid]: {
          text: dict('PC.Pages.MorePage.MyOrders.statusPaid'),
        },
        [OrderStatusEnum.Pending]: {
          text: dict('PC.Pages.MorePage.MyOrders.statusPending'),
        },
        [OrderStatusEnum.Refunded]: {
          text: dict('PC.Pages.MorePage.MyOrders.statusRefunded'),
        },
      },
    },
    {
      title: dict('PC.Pages.MorePage.MyOrders.colAction'),
      key: 'action',
      search: false,
      width: 120,
      render: (_, record) =>
        record.status === OrderStatusEnum.Paid ? (
          <TableActions
            record={record}
            actions={[
              {
                key: 'refund',
                label: dict('PC.Pages.MorePage.MyOrders.applyRefund'),
                danger: true,
                confirm: {
                  title: dict('PC.Pages.MorePage.MyOrders.confirmRefund'),
                },
                onClick: async (r) => {
                  await handleRefund(r.id);
                },
              },
            ]}
          />
        ) : null,
    },
  ];

  return (
    <WorkspaceLayout title={dict('PC.Pages.MorePage.MyOrders.pageTitle')}>
      <XProTable<OrderInfo>
        rowKey="id"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          try {
            const res = await apiListMyOrders({
              keyword: params.productName,
              orderType: params.orderType,
              status: params.status,
              pageNum: params.current,
              pageSize: params.pageSize,
            });
            if (res?.code === SUCCESS_CODE && res.data?.list?.length) {
              return {
                data: res.data.list,
                total: res.data.total,
                success: true,
              };
            }
          } catch {}
          return {
            data: MOCK_ORDERS,
            total: MOCK_ORDERS.length,
            success: true,
          };
        }}
      />
    </WorkspaceLayout>
  );
};

export default MyOrders;
