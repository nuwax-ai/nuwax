import SvgIcon from '@/components/base/SvgIcon';
import CreditsPurchaseModal from '@/components/business-component/CreditsBalance/CreditsPurchaseModal';
import { XProTable } from '@/components/ProComponents';
import WorkspaceLayout from '@/components/WorkspaceLayout';
import { SUCCESS_CODE } from '@/constants/codes.constants';
import { dict } from '@/services/i18nRuntime';
import {
  apiGetUserCredits,
  apiListCreditRecords,
} from '@/services/subscriptionService';
import type { CreditRecordInfo } from '@/types/interfaces/subscription';
import { CreditRecordTypeEnum } from '@/types/interfaces/subscription';
import { formatDateTime } from '@/utils/dateUtils';
import type { ProColumns } from '@ant-design/pro-components';
import { Button, Tag } from 'antd';
import React, { useEffect, useMemo, useState } from 'react';
import { useRequest } from 'umi';

const MOCK_CREDIT_RECORDS: CreditRecordInfo[] = [
  {
    id: 1,
    recordType: CreditRecordTypeEnum.Recharge,
    description: '购买 500 积分包',
    amount: 500,
    balance: 500,
    createdAt: '2026-04-10T08:00:00Z',
  },
  {
    id: 2,
    recordType: CreditRecordTypeEnum.Consume,
    description: 'AI 智能体使用 - 代码助手',
    amount: -50,
    balance: 450,
    createdAt: '2026-04-12T10:30:00Z',
  },
  {
    id: 3,
    recordType: CreditRecordTypeEnum.Consume,
    description: 'AI 智能体使用 - 数据分析师',
    amount: -30,
    balance: 420,
    createdAt: '2026-04-14T14:00:00Z',
  },
  {
    id: 4,
    recordType: CreditRecordTypeEnum.Consume,
    description: 'AI 智能体使用 - 代码助手',
    amount: -70,
    balance: 350,
    createdAt: '2026-04-18T09:20:00Z',
  },
];

const CreditRecords: React.FC = () => {
  const [balance, setBalance] = useState<number>(350);
  const [purchaseOpen, setPurchaseOpen] = useState(false);

  const recordTypeConfig = useMemo(
    () => ({
      [CreditRecordTypeEnum.Recharge]: {
        color: 'success',
        label: dict('PC.Pages.MorePage.CreditRecords.typeRecharge'),
      },
      [CreditRecordTypeEnum.Consume]: {
        color: 'error',
        label: dict('PC.Pages.MorePage.CreditRecords.typeConsume'),
      },
      [CreditRecordTypeEnum.Refund]: {
        color: 'processing',
        label: dict('PC.Pages.MorePage.CreditRecords.typeRefund'),
      },
    }),
    [],
  );

  const { run: fetchCredits } = useRequest(apiGetUserCredits, {
    manual: true,
    onSuccess: (res) => {
      if (res?.data) setBalance(res.data.balance);
    },
  });

  useEffect(() => {
    fetchCredits();
  }, []);

  const columns: ProColumns<CreditRecordInfo>[] = [
    {
      title: dict('PC.Pages.MorePage.CreditRecords.colType'),
      dataIndex: 'recordType',
      key: 'recordType',
      render: (_, record) => {
        const config = recordTypeConfig[record.recordType];
        return <Tag color={config?.color}>{config?.label}</Tag>;
      },
      valueEnum: {
        [CreditRecordTypeEnum.Recharge]: {
          text: dict('PC.Pages.MorePage.CreditRecords.typeRecharge'),
        },
        [CreditRecordTypeEnum.Consume]: {
          text: dict('PC.Pages.MorePage.CreditRecords.typeConsume'),
        },
        [CreditRecordTypeEnum.Refund]: {
          text: dict('PC.Pages.MorePage.CreditRecords.typeRefund'),
        },
      },
    },
    {
      title: dict('PC.Pages.MorePage.CreditRecords.colDescription'),
      dataIndex: 'description',
      key: 'description',
      ellipsis: true,
    },
    {
      title: dict('PC.Pages.MorePage.CreditRecords.colAmount'),
      dataIndex: 'amount',
      key: 'amount',
      search: false,
      render: (_, record) => {
        const isPositive = record.amount > 0;
        return (
          <span
            style={{
              color: isPositive ? '#52c41a' : '#ff4d4f',
              fontWeight: 500,
            }}
          >
            {isPositive ? `+${record.amount}` : String(record.amount)}
          </span>
        );
      },
    },
    {
      title: dict('PC.Pages.MorePage.CreditRecords.colBalance'),
      dataIndex: 'balance',
      key: 'balance',
      search: false,
    },
    {
      title: dict('PC.Pages.MorePage.CreditRecords.colCreatedAt'),
      dataIndex: 'createdAt',
      key: 'createdAt',
      search: false,
      render: (val) => formatDateTime(val),
    },
  ];

  return (
    <WorkspaceLayout title={dict('PC.Pages.MorePage.CreditRecords.pageTitle')}>
      {/* 余额卡片 */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '24px 32px',
          borderRadius: 8,
          marginBottom: 16,
          background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
          color: '#fff',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <SvgIcon name="icons-nav-credits" style={{ fontSize: 32 }} />
          <div>
            <div style={{ fontSize: 14, opacity: 0.85 }}>
              {dict('PC.Pages.MorePage.CreditRecords.currentBalance')}
            </div>
            <div style={{ fontSize: 36, fontWeight: 700, lineHeight: 1.2 }}>
              {balance.toLocaleString()}
            </div>
          </div>
        </div>
        <Button type="primary" ghost onClick={() => setPurchaseOpen(true)}>
          {dict('PC.Pages.MorePage.CreditRecords.buyCredits')}
        </Button>
      </div>

      <XProTable<CreditRecordInfo>
        rowKey="id"
        columns={columns}
        request={async (params) => {
          try {
            const res = await apiListCreditRecords({
              recordType: params.recordType as CreditRecordTypeEnum,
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
            data: MOCK_CREDIT_RECORDS,
            total: MOCK_CREDIT_RECORDS.length,
            success: true,
          };
        }}
      />

      <CreditsPurchaseModal
        open={purchaseOpen}
        onCancel={() => setPurchaseOpen(false)}
        onSuccess={fetchCredits}
      />
    </WorkspaceLayout>
  );
};

export default CreditRecords;
