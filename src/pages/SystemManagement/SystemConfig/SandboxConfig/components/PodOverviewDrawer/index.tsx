import StatMetricCardList from '@/components/business-component/StatMetricCard';
import { ENABLE_SANDBOX_POD_OVERVIEW } from '@/constants/cloudComputer.constants';
import {
  SUCCESS_CODE,
  USERAPP_OPERATION_IN_PROGRESS,
} from '@/constants/codes.constants';
import { t } from '@/services/i18nRuntime';
import {
  apiGetSandboxPodOverview,
  apiStopSandboxPod,
} from '@/services/systemManage';
import type {
  SandboxPodOverviewPod,
  SandboxPodOverviewQuery,
  SandboxPodOverviewRes,
  SandboxPodStopCommand,
} from '@/types/interfaces/systemManage';
import { formatInteger } from '@/utils/numberFormat';
import { ReloadOutlined } from '@ant-design/icons';
import {
  Alert,
  Button,
  Descriptions,
  Drawer,
  Empty,
  Input,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import styles from './index.less';

const SERVICE_TYPE_OPTIONS = [
  'computer-agent-runner',
  'computer-normal-project',
  'userapp',
  'web-agent-runner',
];

interface PodOverviewDrawerProps {
  open: boolean;
  sandboxId?: number;
  sandboxName?: string;
  /** 有沙盒修改权限时才允许停止容器 */
  canStop?: boolean;
  onClose: () => void;
}

interface FilterState {
  search: string;
  serviceType?: string;
  userId: string;
  appId: string;
  projectId: string;
  includeSidecars: boolean;
}

const EMPTY_FILTERS: FilterState = {
  search: '',
  serviceType: undefined,
  userId: '',
  appId: '',
  projectId: '',
  includeSidecars: false,
};

const formatTime = (value?: string) =>
  value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '-';

const displayText = (value?: string | number | null) =>
  value === undefined || value === null || value === '' ? '-' : String(value);

/** 用量数值保留有限位小数，避免 metrics 原始浮点直接铺在页面上 */
const displayMetric = (value?: number | null, digits = 2) => {
  if (value === undefined || value === null || Number.isNaN(value)) {
    return '-';
  }
  return Number(value).toLocaleString(undefined, {
    maximumFractionDigits: digits,
  });
};

const hasMetricValue = (value?: number | null) =>
  value !== null && value !== undefined;

const hasMetricsUsage = (usage?: SandboxPodOverviewPod['usage']) =>
  !!usage &&
  (hasMetricValue(usage.cpuCores) ||
    hasMetricValue(usage.cpuPercent) ||
    hasMetricValue(usage.memUsedMb) ||
    hasMetricValue(usage.memLimitMb) ||
    hasMetricValue(usage.processCount) ||
    !!usage.source ||
    !!usage.window);

const identityText = (value?: string | number | null) =>
  value === undefined || value === null ? '' : String(value).trim();

/** userapp 未标明阶段时按开发容器停；名称带 prod 则走生产 scale-to-0 */
const inferAppStage = (pod: SandboxPodOverviewPod) => {
  const name = (pod.name || '').toLowerCase();
  return name.includes('prod') ? 'prod' : 'dev';
};

/**
 * 从概览身份拼停止请求。userId 为文档必填；缺身份的平台 Pod 不能停。
 */
const buildStopCommand = (
  sandboxId: number,
  pod: SandboxPodOverviewPod,
): SandboxPodStopCommand | null => {
  const userId = identityText(pod.identity?.userId);
  if (!sandboxId || !userId) {
    return null;
  }
  const serviceType = identityText(pod.identity?.serviceType) || undefined;
  const command: SandboxPodStopCommand = {
    sandboxId,
    userId,
    serviceType,
    projectId: identityText(pod.identity?.projectId) || undefined,
    appId: identityText(pod.identity?.appId) || undefined,
  };
  if (serviceType === 'userapp') {
    command.appStage = inferAppStage(pod);
  }
  return command;
};

const formatStopHolder = (data: unknown) => {
  if (data === undefined || data === null || data === '') {
    return '';
  }
  if (typeof data === 'string') {
    return data;
  }
  try {
    return JSON.stringify(data);
  } catch (error) {
    console.error('Failed to stringify pod stop holder:', error);
    return '';
  }
};

/**
 * 管理端沙盒 Pod 概览抽屉。
 * 打开后按 sandboxId 拉取 rcoder 实例上的规格、健康、用量与事件，供排障使用。
 */
const PodOverviewDrawer: React.FC<PodOverviewDrawerProps> = ({
  open,
  sandboxId,
  sandboxName,
  canStop = false,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [overview, setOverview] = useState<SandboxPodOverviewRes | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [stoppingKey, setStoppingKey] = useState('');
  const requestSeqRef = useRef(0);

  const buildQuery = useCallback(
    (nextFilters: FilterState): SandboxPodOverviewQuery | null => {
      if (!sandboxId) {
        return null;
      }
      return {
        sandboxId,
        search: nextFilters.search.trim() || undefined,
        serviceType: nextFilters.serviceType,
        userId: nextFilters.userId.trim() || undefined,
        appId: nextFilters.appId.trim() || undefined,
        projectId: nextFilters.projectId.trim() || undefined,
        includeSidecars: nextFilters.includeSidecars || undefined,
      };
    },
    [sandboxId],
  );

  const fetchOverview = useCallback(
    async (nextFilters: FilterState) => {
      const query = buildQuery(nextFilters);
      if (!ENABLE_SANDBOX_POD_OVERVIEW || !query) {
        return;
      }
      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      setLoading(true);
      try {
        const res = await apiGetSandboxPodOverview(query);
        if (requestSeqRef.current !== seq) {
          return;
        }
        if (res.code === SUCCESS_CODE) {
          setOverview(res.data || null);
          setErrorMessage('');
        } else {
          setOverview(null);
          setErrorMessage(
            res.message ||
              t('PC.Pages.SystemConfigSandboxConfig.podOverviewLoadFailed'),
          );
        }
      } catch (error) {
        if (requestSeqRef.current !== seq) {
          return;
        }
        console.error('Failed to load sandbox pod overview:', error);
        setOverview(null);
        setErrorMessage(
          t('PC.Pages.SystemConfigSandboxConfig.podOverviewLoadFailed'),
        );
      } finally {
        if (requestSeqRef.current === seq) {
          setLoading(false);
        }
      }
    },
    [buildQuery],
  );

  useEffect(() => {
    if (!ENABLE_SANDBOX_POD_OVERVIEW || !open) {
      requestSeqRef.current += 1;
      setOverview(null);
      setErrorMessage('');
      setFilters(EMPTY_FILTERS);
      setLoading(false);
      return;
    }
    setStoppingKey('');
    fetchOverview(EMPTY_FILTERS);
  }, [open, sandboxId, fetchOverview]);

  const handleQuery = useCallback(() => {
    fetchOverview(filters);
  }, [fetchOverview, filters]);

  const handleReset = useCallback(() => {
    setFilters(EMPTY_FILTERS);
    fetchOverview(EMPTY_FILTERS);
  }, [fetchOverview]);

  const handleStopPod = useCallback(
    (record: SandboxPodOverviewPod) => {
      if (!ENABLE_SANDBOX_POD_OVERVIEW || !canStop || !sandboxId) {
        return;
      }
      const command = buildStopCommand(sandboxId, record);
      if (!command) {
        message.warning(
          t('PC.Pages.SystemConfigSandboxConfig.podOverviewStopUnavailable'),
        );
        return;
      }
      const rowKey = record.podUid || record.name || command.userId;
      const stageHint =
        command.serviceType === 'userapp'
          ? ` (${t(
              command.appStage === 'prod'
                ? 'PC.Pages.SystemConfigSandboxConfig.podOverviewAppStageProd'
                : 'PC.Pages.SystemConfigSandboxConfig.podOverviewAppStageDev',
            )})`
          : '';
      Modal.confirm({
        title: t(
          'PC.Pages.SystemConfigSandboxConfig.podOverviewStopConfirmTitle',
        ),
        content: t(
          'PC.Pages.SystemConfigSandboxConfig.podOverviewStopConfirmContent',
          `${record.name || command.userId}${stageHint}`,
        ),
        okText: t('PC.Common.Global.confirm'),
        cancelText: t('PC.Common.Global.cancel'),
        okButtonProps: { danger: true },
        onOk: async () => {
          setStoppingKey(rowKey);
          try {
            const res = await apiStopSandboxPod(command);
            if (res.code === SUCCESS_CODE) {
              message.success(
                res.data?.wasExisting === false
                  ? t(
                      'PC.Pages.SystemConfigSandboxConfig.podOverviewStopAlreadyGone',
                    )
                  : t(
                      'PC.Pages.SystemConfigSandboxConfig.podOverviewStopSuccess',
                    ),
              );
              await fetchOverview(filters);
              return;
            }
            message.error(
              res.message ||
                t('PC.Pages.SystemConfigSandboxConfig.podOverviewStopFailed'),
            );
          } catch (error: any) {
            console.error('Failed to stop sandbox pod:', error);
            if (error?.info?.code === USERAPP_OPERATION_IN_PROGRESS) {
              const holder = formatStopHolder(error.info?.data);
              message.warning(
                t(
                  'PC.Pages.SystemConfigSandboxConfig.podOverviewStopBusy',
                  holder
                    ? t(
                        'PC.Pages.SystemConfigSandboxConfig.podOverviewStopHolder',
                        holder,
                      )
                    : '',
                ),
              );
            }
          } finally {
            setStoppingKey('');
          }
        },
      });
    },
    [canStop, fetchOverview, filters, sandboxId],
  );

  const summaryItems = useMemo(() => {
    const summary = overview?.summary;
    return [
      {
        key: 'pods',
        label: t('PC.Pages.SystemConfigSandboxConfig.podOverviewSummaryPods'),
        value: formatInteger(summary?.pods ?? 0),
      },
      {
        key: 'running',
        label: t(
          'PC.Pages.SystemConfigSandboxConfig.podOverviewSummaryRunning',
        ),
        value: formatInteger(summary?.running ?? 0),
      },
      {
        key: 'notReady',
        label: t(
          'PC.Pages.SystemConfigSandboxConfig.podOverviewSummaryNotReady',
        ),
        value: formatInteger(summary?.notReady ?? 0),
        highlight: (summary?.notReady ?? 0) > 0,
        highlightColor: '#fa8c16',
      },
      {
        key: 'restarted',
        label: t(
          'PC.Pages.SystemConfigSandboxConfig.podOverviewSummaryRestarted',
        ),
        value: formatInteger(summary?.restarted ?? 0),
      },
      {
        key: 'oom',
        label: t('PC.Pages.SystemConfigSandboxConfig.podOverviewSummaryOom'),
        value: formatInteger(summary?.oomKilledLast ?? 0),
        highlight: (summary?.oomKilledLast ?? 0) > 0,
        highlightColor: '#ff4d4f',
      },
      {
        key: 'warning',
        label: t(
          'PC.Pages.SystemConfigSandboxConfig.podOverviewSummaryWarning',
        ),
        value: formatInteger(summary?.withWarningEvents ?? 0),
        highlight: (summary?.withWarningEvents ?? 0) > 0,
        highlightColor: '#faad14',
      },
    ];
  }, [overview?.summary]);

  const columns: ColumnsType<SandboxPodOverviewPod> = useMemo(
    () => [
      {
        title: t('PC.Pages.SystemConfigSandboxConfig.podOverviewColumnName'),
        dataIndex: 'name',
        width: 220,
        ellipsis: true,
        render: (value: string) => displayText(value),
      },
      {
        title: t('PC.Pages.SystemConfigSandboxConfig.podOverviewColumnPhase'),
        dataIndex: 'phase',
        width: 110,
        render: (value: string) => <Tag>{displayText(value)}</Tag>,
      },
      {
        title: t('PC.Pages.SystemConfigSandboxConfig.podOverviewColumnReady'),
        dataIndex: 'ready',
        width: 90,
        render: (ready: boolean) => (
          <Tag color={ready ? 'success' : 'warning'}>
            {ready
              ? t('PC.Pages.SystemConfigSandboxConfig.podOverviewReady')
              : t('PC.Pages.SystemConfigSandboxConfig.podOverviewNotReady')}
          </Tag>
        ),
      },
      {
        title: t(
          'PC.Pages.SystemConfigSandboxConfig.podOverviewColumnServiceType',
        ),
        width: 180,
        ellipsis: true,
        render: (_, record) => displayText(record.identity?.serviceType),
      },
      {
        title: t(
          'PC.Pages.SystemConfigSandboxConfig.podOverviewColumnIdentity',
        ),
        width: 180,
        ellipsis: true,
        render: (_, record) =>
          displayText(
            record.identity?.userId ||
              record.identity?.appId ||
              record.identity?.projectId ||
              record.identity?.podId,
          ),
      },
      {
        title: t(
          'PC.Pages.SystemConfigSandboxConfig.podOverviewColumnRestarts',
        ),
        width: 90,
        render: (_, record) => displayText(record.health?.restartCount ?? 0),
      },
      {
        title: t('PC.Pages.SystemConfigSandboxConfig.podOverviewColumnNode'),
        dataIndex: 'node',
        width: 140,
        ellipsis: true,
        render: (value: string) => displayText(value),
      },
      {
        title: t('PC.Pages.SystemConfigSandboxConfig.podOverviewColumnIp'),
        dataIndex: 'ip',
        width: 130,
        render: (value: string) => displayText(value),
      },
      {
        title: t('PC.Pages.SystemConfigSandboxConfig.podOverviewColumnAction'),
        key: 'action',
        width: 110,
        fixed: 'right',
        render: (_, record) => {
          const command = sandboxId
            ? buildStopCommand(sandboxId, record)
            : null;
          const rowKey = record.podUid || record.name || '';
          const disabled = !canStop || !command;
          return (
            <Tooltip
              title={
                command
                  ? t('PC.Pages.SystemConfigSandboxConfig.podOverviewStop')
                  : t(
                      'PC.Pages.SystemConfigSandboxConfig.podOverviewStopUnavailable',
                    )
              }
            >
              <Button
                type="link"
                danger
                size="small"
                disabled={disabled}
                loading={!!rowKey && stoppingKey === rowKey}
                onClick={() => handleStopPod(record)}
              >
                {t('PC.Pages.SystemConfigSandboxConfig.podOverviewStop')}
              </Button>
            </Tooltip>
          );
        },
      },
    ],
    [canStop, handleStopPod, sandboxId, stoppingKey],
  );

  const renderExpanded = useCallback((record: SandboxPodOverviewPod) => {
    const spec = record.spec;
    const health = record.health;
    const usage = record.usage;
    const events = record.events || [];
    return (
      <div className={styles.detail}>
        <div>
          <div className={styles.sectionTitle}>
            {t('PC.Pages.SystemConfigSandboxConfig.podOverviewSpec')}
          </div>
          <div className={styles.detailGrid}>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>
                {t('PC.Pages.SystemConfigSandboxConfig.podOverviewCpuRequest')}
              </span>
              {displayText(spec?.cpuRequestCores)}
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>
                {t('PC.Pages.SystemConfigSandboxConfig.podOverviewCpuLimit')}
              </span>
              {displayText(spec?.cpuLimitCores)}
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>
                {t('PC.Pages.SystemConfigSandboxConfig.podOverviewMemRequest')}
              </span>
              {displayText(spec?.memRequestMb)}
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>
                {t('PC.Pages.SystemConfigSandboxConfig.podOverviewMemLimit')}
              </span>
              {displayText(spec?.memLimitMb)}
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>
                {t('PC.Pages.SystemConfigSandboxConfig.podOverviewEphemeral')}
              </span>
              {displayText(spec?.ephemeralStorageLimitMb)}
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>
                {t('PC.Pages.SystemConfigSandboxConfig.podOverviewWorkload')}
              </span>
              {displayText(
                [record.workload?.kind, record.workload?.name]
                  .filter(Boolean)
                  .join(' / '),
              )}
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>
                {t('PC.Pages.SystemConfigSandboxConfig.podOverviewCreatedAt')}
              </span>
              {formatTime(record.createdAt)}
            </div>
          </div>
        </div>

        <div>
          <div className={styles.sectionTitle}>
            {t('PC.Pages.SystemConfigSandboxConfig.podOverviewHealth')}
          </div>
          <div className={styles.detailGrid}>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>
                {t(
                  'PC.Pages.SystemConfigSandboxConfig.podOverviewRestartCount',
                )}
              </span>
              {displayText(health?.restartCount ?? 0)}
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>
                {t(
                  'PC.Pages.SystemConfigSandboxConfig.podOverviewWaitingReason',
                )}
              </span>
              {displayText(health?.waitingReason)}
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>
                {t(
                  'PC.Pages.SystemConfigSandboxConfig.podOverviewLastTermination',
                )}
              </span>
              {displayText(health?.lastTermination?.reason)}
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>
                {t('PC.Pages.SystemConfigSandboxConfig.podOverviewOom')}
              </span>
              {health?.lastTermination?.isOom
                ? t('PC.Common.Global.yes')
                : t('PC.Common.Global.no')}
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>
                {t('PC.Pages.SystemConfigSandboxConfig.podOverviewExitCode')}
              </span>
              {displayText(health?.lastTermination?.exitCode)}
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>
                {t(
                  'PC.Pages.SystemConfigSandboxConfig.podOverviewHealthDetail',
                )}
              </span>
              {displayText(health?.detail)}
            </div>
          </div>
        </div>

        <div>
          <div className={styles.sectionTitle}>
            {t('PC.Pages.SystemConfigSandboxConfig.podOverviewUsage')}
          </div>
          {hasMetricsUsage(usage) ? (
            <div className={styles.detailGrid}>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>
                  {t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewUsageCpuCores',
                  )}
                </span>
                {displayMetric(usage?.cpuCores, 4)}
              </div>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>
                  {t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewUsageCpuPercent',
                  )}
                </span>
                {usage?.cpuPercent === null || usage?.cpuPercent === undefined
                  ? '-'
                  : `${displayMetric(usage.cpuPercent, 2)}%${
                      usage.cpuPercentBasis ? ` (${usage.cpuPercentBasis})` : ''
                    }`}
              </div>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>
                  {t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewUsageMemUsed',
                  )}
                </span>
                {displayMetric(usage?.memUsedMb, 0)}
              </div>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>
                  {t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewUsageMemLimit',
                  )}
                </span>
                {displayMetric(usage?.memLimitMb, 0)}
              </div>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>
                  {t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewUsageProcessCount',
                  )}
                </span>
                {displayText(usage?.processCount)}
              </div>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>
                  {t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewUsageSource',
                  )}
                </span>
                {displayText(usage?.source)}
              </div>
              <div className={styles.detailItem}>
                <span className={styles.detailLabel}>
                  {t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewUsageWindow',
                  )}
                </span>
                {displayText(usage?.window)}
              </div>
            </div>
          ) : (
            <Descriptions size="small" column={2}>
              <Descriptions.Item
                label={t(
                  'PC.Pages.SystemConfigSandboxConfig.podOverviewUsageNow',
                )}
              >
                {displayText(usage?.usage)}
              </Descriptions.Item>
              <Descriptions.Item
                label={t(
                  'PC.Pages.SystemConfigSandboxConfig.podOverviewUsageLimit',
                )}
              >
                {displayText(usage?.limit)}
              </Descriptions.Item>
              <Descriptions.Item
                label={t(
                  'PC.Pages.SystemConfigSandboxConfig.podOverviewUsageDesc',
                )}
                span={2}
              >
                {displayText(usage?.description)}
              </Descriptions.Item>
            </Descriptions>
          )}
        </div>

        {(spec?.containers?.length || 0) > 0 && (
          <div>
            <div className={styles.sectionTitle}>
              {t('PC.Pages.SystemConfigSandboxConfig.podOverviewContainers')}
            </div>
            <Table
              size="small"
              pagination={false}
              rowKey={(item, index) => item.name || String(index)}
              dataSource={spec?.containers}
              columns={[
                {
                  title: t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewColumnName',
                  ),
                  dataIndex: 'name',
                  render: (value: string) => displayText(value),
                },
                {
                  title: t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewCpuRequest',
                  ),
                  dataIndex: 'cpuRequestCores',
                  render: (value: number) => displayText(value),
                },
                {
                  title: t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewCpuLimit',
                  ),
                  dataIndex: 'cpuLimitCores',
                  render: (value: number) => displayText(value),
                },
                {
                  title: t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewMemRequest',
                  ),
                  dataIndex: 'memRequestMb',
                  render: (value: number) => displayText(value),
                },
                {
                  title: t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewMemLimit',
                  ),
                  dataIndex: 'memLimitMb',
                  render: (value: number) => displayText(value),
                },
              ]}
            />
          </div>
        )}

        {(spec?.volumes?.length || 0) > 0 && (
          <div>
            <div className={styles.sectionTitle}>
              {t('PC.Pages.SystemConfigSandboxConfig.podOverviewVolumes')}
            </div>
            <Table
              size="small"
              pagination={false}
              rowKey={(item, index) => item.name || String(index)}
              dataSource={spec?.volumes}
              columns={[
                {
                  title: t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewVolumeType',
                  ),
                  dataIndex: 'type',
                  render: (value: string) => displayText(value),
                },
                {
                  title: t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewColumnName',
                  ),
                  dataIndex: 'name',
                  render: (value: string) => displayText(value),
                },
                {
                  title: t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewMountPath',
                  ),
                  dataIndex: 'mountPath',
                  render: (value: string) => displayText(value),
                },
                {
                  title: t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewCapacity',
                  ),
                  dataIndex: 'capacityMb',
                  render: (value: number | null) => displayText(value),
                },
                {
                  title: t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewHostPath',
                  ),
                  dataIndex: 'hostPath',
                  render: (value: string) => displayText(value),
                },
              ]}
            />
          </div>
        )}

        <div>
          <div className={styles.sectionTitle}>
            {t('PC.Pages.SystemConfigSandboxConfig.podOverviewEvents')}
          </div>
          {events.length === 0 ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={t(
                'PC.Pages.SystemConfigSandboxConfig.podOverviewNoEvents',
              )}
            />
          ) : (
            <Table
              size="small"
              pagination={false}
              rowKey={(item, index) =>
                `${item.reason || 'event'}-${item.timestamp || index}`
              }
              dataSource={events}
              columns={[
                {
                  title: t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewEventType',
                  ),
                  dataIndex: 'type',
                  width: 90,
                  render: (value: string) => (
                    <span
                      className={
                        value === 'Warning' ? styles.eventWarning : undefined
                      }
                    >
                      {displayText(value)}
                    </span>
                  ),
                },
                {
                  title: t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewEventReason',
                  ),
                  dataIndex: 'reason',
                  width: 140,
                  render: (value: string) => displayText(value),
                },
                {
                  title: t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewEventMessage',
                  ),
                  dataIndex: 'message',
                  ellipsis: true,
                  render: (value: string) => displayText(value),
                },
                {
                  title: t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewEventTime',
                  ),
                  dataIndex: 'timestamp',
                  width: 170,
                  render: (value: string) => formatTime(value),
                },
                {
                  title: t(
                    'PC.Pages.SystemConfigSandboxConfig.podOverviewEventCount',
                  ),
                  dataIndex: 'count',
                  width: 70,
                  render: (value: number) => displayText(value),
                },
              ]}
            />
          )}
        </div>
      </div>
    );
  }, []);

  return (
    <Drawer
      className={styles.drawer}
      title={t(
        'PC.Pages.SystemConfigSandboxConfig.podOverviewTitle',
        sandboxName || '',
      )}
      width={960}
      open={open}
      onClose={onClose}
      destroyOnClose
      extra={
        <Button
          icon={<ReloadOutlined />}
          onClick={handleQuery}
          loading={loading}
        >
          {t('PC.Common.Global.refresh')}
        </Button>
      }
    >
      <div className={styles.content}>
        <div className={styles.meta}>
          <span>
            {t('PC.Pages.SystemConfigSandboxConfig.podOverviewSource')}：
            {displayText(overview?.source)}
          </span>
          <span>
            {t('PC.Pages.SystemConfigSandboxConfig.podOverviewNamespace')}：
            {displayText(overview?.namespace)}
          </span>
          <span>
            {t('PC.Pages.SystemConfigSandboxConfig.podOverviewGeneratedAt')}：
            {formatTime(overview?.generatedAt)}
          </span>
          {(overview?.cacheAgeSeconds ?? 0) > 0 && (
            <span>
              {t(
                'PC.Pages.SystemConfigSandboxConfig.podOverviewCacheAge',
                String(overview?.cacheAgeSeconds),
              )}
            </span>
          )}
        </div>

        {errorMessage && <Alert type="error" showIcon message={errorMessage} />}

        {(overview?.degraded || []).map((item, index) => (
          <Alert
            key={`${item.section || 'degraded'}-${index}`}
            type="warning"
            showIcon
            message={t(
              'PC.Pages.SystemConfigSandboxConfig.podOverviewDegraded',
              item.section || '-',
            )}
            description={item.detail || item.reason}
          />
        ))}

        {/* summary 为全量汇总，不受下方过滤影响 */}
        <StatMetricCardList
          items={summaryItems}
          loading={loading && !overview}
          minColumnWidth={140}
        />

        <div className={styles.filters}>
          <Input
            className={styles.searchItem}
            allowClear
            value={filters.search}
            placeholder={t(
              'PC.Pages.SystemConfigSandboxConfig.podOverviewSearchPlaceholder',
            )}
            onChange={(event) =>
              setFilters((prev) => ({ ...prev, search: event.target.value }))
            }
            onPressEnter={handleQuery}
          />
          <Select
            className={styles.filterItem}
            allowClear
            value={filters.serviceType}
            placeholder={t(
              'PC.Pages.SystemConfigSandboxConfig.podOverviewServiceType',
            )}
            options={SERVICE_TYPE_OPTIONS.map((value) => ({
              value,
              label: value,
            }))}
            onChange={(value) =>
              setFilters((prev) => ({ ...prev, serviceType: value }))
            }
          />
          <Input
            className={styles.filterItem}
            allowClear
            value={filters.userId}
            placeholder={t(
              'PC.Pages.SystemConfigSandboxConfig.podOverviewUserId',
            )}
            onChange={(event) =>
              setFilters((prev) => ({ ...prev, userId: event.target.value }))
            }
            onPressEnter={handleQuery}
          />
          <Input
            className={styles.filterItem}
            allowClear
            value={filters.appId}
            placeholder={t(
              'PC.Pages.SystemConfigSandboxConfig.podOverviewAppId',
            )}
            onChange={(event) =>
              setFilters((prev) => ({ ...prev, appId: event.target.value }))
            }
            onPressEnter={handleQuery}
          />
          <Input
            className={styles.filterItem}
            allowClear
            value={filters.projectId}
            placeholder={t(
              'PC.Pages.SystemConfigSandboxConfig.podOverviewProjectId',
            )}
            onChange={(event) =>
              setFilters((prev) => ({ ...prev, projectId: event.target.value }))
            }
            onPressEnter={handleQuery}
          />
          <label className={styles.sidecarSwitch}>
            <Switch
              checked={filters.includeSidecars}
              onChange={(checked) =>
                setFilters((prev) => ({ ...prev, includeSidecars: checked }))
              }
            />
            {t('PC.Pages.SystemConfigSandboxConfig.podOverviewIncludeSidecars')}
          </label>
          <Space>
            <Button type="primary" onClick={handleQuery} loading={loading}>
              {t('PC.Common.Global.query')}
            </Button>
            <Button onClick={handleReset}>{t('PC.Common.Global.reset')}</Button>
          </Space>
        </div>

        <Table<SandboxPodOverviewPod>
          rowKey={(record, index) =>
            record.podUid || record.name || String(index)
          }
          loading={loading}
          columns={columns}
          dataSource={overview?.pods || []}
          pagination={false}
          scroll={{ x: 1250 }}
          expandable={{ expandedRowRender: renderExpanded }}
          locale={{
            emptyText: (
              <Empty
                description={t(
                  'PC.Pages.SystemConfigSandboxConfig.podOverviewEmpty',
                )}
              />
            ),
          }}
        />
      </div>
    </Drawer>
  );
};

export default PodOverviewDrawer;
