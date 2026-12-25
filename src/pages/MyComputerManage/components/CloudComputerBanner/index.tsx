import Loading from '@/components/custom/Loading';
import { dict } from '@/services/i18nRuntime';
import type { SandboxPodResourcesRes } from '@/services/sandboxResources';
import {
  CloudOutlined,
  FolderOpenOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { Button, Progress } from 'antd';
import classNames from 'classnames';
import React from 'react';
import type { CloudComputerBannerItem } from '../../useCloudComputers';
import styles from './index.less';

const cx = classNames.bind(styles);

interface CloudComputerBannerProps {
  /** 云电脑列表尚未返回 */
  loading: boolean;
  /** 当前展示的第一台云电脑，没有则为空 */
  computer: CloudComputerBannerItem | null;
  /** 点击「文件管理」时进入云电脑管理 */
  onOpenFileManage: () => void;
}

/**
 * 去掉小数末尾多余的 0，便于容量展示。
 * @param value 原始数值
 * @param digits 最多保留的小数位
 * @returns 格式化后的数字文本
 */
const trimNumber = (value: number, digits: number): string => {
  const fixed = value.toFixed(digits);
  return fixed.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
};

/**
 * 将字节格式化为 G 文本。
 * @param bytes 字节数
 * @param digits 小数位
 * @returns 如 50G
 */
const formatGbText = (bytes: number, digits: number): string =>
  `${trimNumber(bytes / 1024 ** 3, digits)}G`;

/**
 * 将内存 MB 格式化为 G 文本。
 * @param mb 兆字节
 * @param digits 小数位
 * @returns 如 7.2G
 */
const formatMemoryGbText = (mb: number, digits: number): string =>
  `${trimNumber(mb / 1024, digits)}G`;

/**
 * 计算进度条百分比，限制在 0～100。
 * @param value 原始百分比，空值按 0
 * @returns 可用于 Progress 的百分比
 */
const clampPercent = (value: number | null | undefined): number => {
  if (value === null || value === undefined || Number.isNaN(value)) return 0;
  return Math.min(100, Math.max(0, value));
};

/**
 * 解析 CPU 展示：接口注明多核可超 100，此时按「100 = 1 核」换算占用率。
 * 下方文案只展示总核数，不展示已用核数。
 * @param resources 资源接口数据
 * @returns 百分比、限额核数
 */
const resolveCpuMetric = (
  resources: SandboxPodResourcesRes | null,
): {
  percent: number | null;
  limitCores: number | null;
} => {
  const raw = resources?.containerCpuPercent ?? null;
  const limitCores = resources?.containerCpuLimitCores ?? null;
  if (raw === null) {
    return { percent: null, limitCores };
  }
  if (raw > 100) {
    const percent =
      limitCores && limitCores > 0 ? (raw / (limitCores * 100)) * 100 : raw;
    return { percent, limitCores };
  }
  return { percent: raw, limitCores };
};

/**
 * 解析内存占用百分比。
 * @param resources 资源接口数据
 * @returns 0～100 的百分比，缺限额时返回 null
 */
const resolveMemoryPercent = (
  resources: SandboxPodResourcesRes | null,
): number | null => {
  const used = resources?.containerMemoryMb;
  const limit = resources?.containerMemoryLimitMb;
  if (used === null || used === undefined) return null;
  if (limit === null || limit === undefined || limit <= 0) return null;
  return (used / limit) * 100;
};

interface MetricBlockProps {
  label: string;
  percent: number | null;
  detail: string;
  /** 已填充进度条颜色 */
  strokeColor?: string;
  /** 整条进度条底色 */
  trailColor?: string;
}

/**
 * 云电脑条上的单项资源指标。
 * @param props.label 指标名称
 * @param props.percent 进度百分比，空则进度条为 0
 * @param props.detail 右侧用量文案
 * @param props.strokeColor 已填充进度条颜色
 * @param props.trailColor 整条进度条底色
 * @returns 指标块
 */
const MetricBlock: React.FC<MetricBlockProps> = ({
  label,
  percent,
  detail,
  strokeColor = '#1f2329',
  trailColor = '#e8eaed',
}) => (
  <div className={styles.metric}>
    <div className={styles['metric-head']}>
      <span>{label}</span>
      <span className={styles['metric-percent']}>
        {percent === null ? '--' : `${Math.round(percent)}%`}
      </span>
    </div>
    <Progress
      className={cx(styles['metric-progress'], {
        [styles['metric-progress-accent']]: strokeColor === '#b9bac6',
        [styles['metric-progress-memory']]: strokeColor === '#d99b2e',
      })}
      percent={clampPercent(percent)}
      showInfo={false}
      strokeColor={strokeColor}
      trailColor={trailColor}
      size="small"
    />
    <div className={styles['metric-detail']}>{detail}</div>
  </div>
);

/**
 * 我的电脑页顶部云电脑条。
 * 列表和资源由页面缓存提供，这里只负责展示。
 * 容器够宽时资源指标与名称同一行，不够宽时资源换到下一行。
 * @param props.loading 云电脑列表尚未返回
 * @param props.computer 第一台云电脑及资源
 * @param props.onOpenFileManage 进入云电脑管理
 * @returns 云电脑资源条；加载中先占位，没有云电脑时不渲染
 */
const CloudComputerBanner: React.FC<CloudComputerBannerProps> = ({
  loading,
  computer,
  onOpenFileManage,
}) => {
  // 云电脑列表未返回前先占位，避免下方电脑列表先渲染后再被资源条顶下去
  if (loading) {
    return (
      <div className={styles.list}>
        <div className={styles.loading}>
          <Loading />
        </div>
      </div>
    );
  }

  // 没有云电脑时不展示资源模块
  if (!computer) return null;

  return (
    <div className={styles.list}>
      {[computer].map((item) => {
        const disk = item.resources?.disk;
        const cpu = resolveCpuMetric(item.resources);
        const memoryPercent = resolveMemoryPercent(item.resources);
        const storageDetail = disk
          ? `${formatGbText(disk.usedBytes, 1)} / ${formatGbText(
              disk.totalBytes,
              0,
            )}`
          : '--';
        const cpuDetail = cpu.limitCores
          ? `${trimNumber(cpu.limitCores, 0)}核`
          : '--';
        const memoryUsed = item.resources?.containerMemoryMb;
        const memoryLimit = item.resources?.containerMemoryLimitMb;
        const memoryDetail =
          memoryUsed !== null && memoryUsed !== undefined
            ? memoryLimit
              ? `${formatMemoryGbText(memoryUsed, 1)} / ${formatMemoryGbText(
                  memoryLimit,
                  0,
                )}`
              : formatMemoryGbText(memoryUsed, 1)
            : '--';

        return (
          <div className={styles.banner} key={item.sandboxId}>
            <div className={styles.identity}>
              <div className={styles['icon-wrap']}>
                <CloudOutlined />
              </div>
              <div className={styles['identity-text']}>
                <div className={styles['name-line']}>
                  <span className={styles.name} title={item.name}>
                    {item.name}
                  </span>
                  <span
                    className={cx(styles.badge, {
                      [styles.running]: item.online,
                      [styles.offline]: !item.online,
                    })}
                  >
                    {item.online
                      ? dict('PC.Pages.MyComputerManage.cloudRunning')
                      : dict('PC.Pages.MyComputerManage.statusOffline')}
                  </span>
                </div>
                <div className={styles.spec}>
                  {`${dict('PC.Pages.MyComputerManage.cloudSystemDisk')} ${
                    item.description ||
                    (disk ? formatGbText(disk.totalBytes, 0) : '--')
                  }`}
                </div>
              </div>
            </div>
            <div className={styles.metrics}>
              <MetricBlock
                label={dict('PC.Pages.MyComputerManage.cloudStorage')}
                percent={disk ? disk.usedPercent : null}
                detail={storageDetail}
                strokeColor="#b9bac6"
                trailColor="#eeeef3"
              />
              <MetricBlock
                label={dict('PC.Pages.MyComputerManage.cloudCpu')}
                percent={cpu.percent}
                detail={cpuDetail}
                strokeColor="#b9bac6"
                trailColor="#eeeef3"
              />
              <MetricBlock
                label={dict('PC.Pages.MyComputerManage.cloudMemory')}
                percent={memoryPercent}
                detail={memoryDetail}
                strokeColor="#d99b2e"
                trailColor="#eeeef3"
              />
            </div>
            <Button
              className={styles['file-btn']}
              icon={<FolderOpenOutlined />}
              onClick={onOpenFileManage}
            >
              {dict('PC.Pages.MyComputerManage.fileManage')}
              <RightOutlined className={styles['file-btn-arrow']} />
            </Button>
          </div>
        );
      })}
    </div>
  );
};

export default CloudComputerBanner;
