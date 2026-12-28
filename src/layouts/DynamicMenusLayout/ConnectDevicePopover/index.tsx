/**
 * 多端连接入口浮层：展示移动端与桌面端下载链接及对应二维码。
 * 触发按钮由调用方（侧栏底部图标/经典布局操作区）按各自样式提供。
 */
import CopyIconButton from '@/components/base/CopyIconButton';
import { dict } from '@/services/i18nRuntime';
import { logoGeometry, qrBrandOverlayDataUrl } from '@/utils/qrBrand';
import type { PopoverProps } from 'antd';
import { Popover, Segmented, Typography } from 'antd';
import classNames from 'classnames';
import { QRCodeCanvas } from 'qrcode.react';
import React, { useEffect, useState } from 'react';
import { useModel } from 'umi';
import styles from './index.less';

const cx = classNames.bind(styles);

type DownloadPlatform = 'mobile' | 'desktop';

/** 与 IM 群二维码一致：按 640px 画布绘制、按 176px 展示，保证截图/打印清晰 */
const QR_CANVAS_SIZE = 640;
const QR_DISPLAY_SIZE = 176;
/** 中心白底板在 640 画布上的边长 */
const QR_PLATE_SIZE = logoGeometry(QR_CANVAS_SIZE).plateSize;

interface ConnectDevicePopoverProps {
  children: React.ReactNode;
  placement?: PopoverProps['placement'];
}

const DOWNLOAD_PLATFORMS: Array<{
  value: DownloadPlatform;
  labelKey: string;
  captionKey: string;
  urlKey: string;
}> = [
  {
    value: 'mobile',
    labelKey: 'PC.Layouts.DynamicMenusLayout.ConnectDevice.mobile',
    captionKey: 'PC.Layouts.DynamicMenusLayout.ConnectDevice.mobileCaption',
    urlKey: 'PC.Layouts.DynamicMenusLayout.ConnectDevice.mobileUrl',
  },
  {
    value: 'desktop',
    labelKey: 'PC.Layouts.DynamicMenusLayout.ConnectDevice.desktop',
    captionKey: 'PC.Layouts.DynamicMenusLayout.ConnectDevice.desktopCaption',
    urlKey: 'PC.Layouts.DynamicMenusLayout.ConnectDevice.desktopUrl',
  },
];

const ConnectDeviceContent: React.FC = () => {
  const [platform, setPlatform] = useState<DownloadPlatform>('mobile');
  const [overlaySrc, setOverlaySrc] = useState<string | null>(null);
  const { tenantConfigInfo } = useModel('tenantConfigInfo');
  const logoSrc = tenantConfigInfo?.siteLogo?.trim();

  // 预加载站点 logo 并合成为「白底板 + 圆角 logo」overlay，失败则降级为无 logo。
  useEffect(() => {
    setOverlaySrc(null);
    if (!logoSrc) return undefined;
    let alive = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!alive) return;
      setOverlaySrc(qrBrandOverlayDataUrl(img, QR_PLATE_SIZE));
    };
    img.onerror = () => undefined;
    img.src = logoSrc;
    return () => {
      alive = false;
    };
  }, [logoSrc]);

  const options = DOWNLOAD_PLATFORMS.map((item) => ({
    label: dict(item.labelKey),
    value: item.value,
  }));

  const current =
    DOWNLOAD_PLATFORMS.find((item) => item.value === platform) ||
    DOWNLOAD_PLATFORMS[0];
  const url = dict(current.urlKey);

  return (
    <div className={cx(styles.content)}>
      <div className={cx(styles.title)}>
        {dict('PC.Layouts.DynamicMenusLayout.ConnectDevice.title')}
      </div>
      <Segmented
        block
        className={cx(styles.segmented)}
        value={platform}
        options={options}
        onChange={(value) => setPlatform(value as DownloadPlatform)}
      />
      <div className={cx(styles['qr-wrapper'])}>
        <QRCodeCanvas
          value={url}
          size={QR_CANVAS_SIZE}
          style={{ width: QR_DISPLAY_SIZE, height: QR_DISPLAY_SIZE }}
          level={overlaySrc ? 'H' : 'M'}
          marginSize={1}
          imageSettings={
            overlaySrc
              ? {
                  src: overlaySrc,
                  width: QR_PLATE_SIZE,
                  height: QR_PLATE_SIZE,
                  excavate: false,
                }
              : undefined
          }
          bgColor="#FFFFFF"
          fgColor="#000000"
          title={dict('PC.Layouts.DynamicMenusLayout.ConnectDevice.title')}
        />
      </div>
      <div className={cx(styles.caption)}>{dict(current.captionKey)}</div>
      <div className={cx(styles.divider)} />
      <div className={cx(styles['link-label'])}>
        {dict('PC.Layouts.DynamicMenusLayout.ConnectDevice.linkLabel')}
      </div>
      <div className={cx(styles['link-row'])}>
        <Typography.Link
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className={cx(styles.link)}
          title={url}
        >
          {url}
        </Typography.Link>
        <CopyIconButton
          text={url}
          tooltipTitle={dict(
            'PC.Layouts.DynamicMenusLayout.ConnectDevice.copyLink',
          )}
        />
      </div>
    </div>
  );
};

const ConnectDevicePopover: React.FC<ConnectDevicePopoverProps> = ({
  children,
  placement = 'topLeft',
}) => (
  <Popover
    placement={placement}
    trigger="hover"
    arrow={false}
    mouseEnterDelay={0.15}
    mouseLeaveDelay={0.15}
    styles={{ body: { padding: 0 } }}
    content={<ConnectDeviceContent />}
  >
    {children}
  </Popover>
);

export default ConnectDevicePopover;
