import agentImage from '@/assets/images/agent_image.png';
import CopyIconButton from '@/components/base/CopyIconButton';
import { getStartupBrand } from '@/components/business-component/AppStartup/startupBrand';
import { useAuthProtectedImageSrc } from '@/hooks/useAuthProtectedImageSrc';
import type { ConnectorProviderInfo } from '@/types/interfaces/systemManage';
import { BulbOutlined } from '@ant-design/icons';
import { Button, Modal } from 'antd';
import classNames from 'classnames';
import React, { useMemo } from 'react';

import styles from './index.less';

const cx = classNames.bind(styles);

/**
 * 连接器信息弹窗（卡片点击打开，与「连接设置」凭据弹窗相互独立）
 *
 * 结构：女娲 logo + 连接器 logo →「连接 {名称}」→ 连接器描述 →
 * 「连接」按钮 →「试试这样用」提示词列表。
 * - 未连接：点「连接」按钮交给上层按认证方式分流（凭据弹窗 / 授权窗 /
 *   免鉴权直连）
 * - 已连接：「连接」按钮禁用（read-only 查看描述与提示词）
 * - 提示词取自详情接口 prompts（字符串数组），逐条灰底卡片展示，右侧可复制
 */
export interface ConnectorInfoModalProps {
  /** 是否打开 */
  open: boolean;
  /** 连接器详情（图标 / 名称 / 描述 / prompts 来源） */
  record: ConnectorProviderInfo | null;
  /** 是否已连接（已连接时禁用「连接」按钮） */
  connected?: boolean;
  /** 连接请求中（按钮 loading 防重复点击） */
  connecting?: boolean;
  /** 关闭回调 */
  onClose: () => void;
  /** 「连接」按钮点击（上层按认证方式进入连接流程） */
  onConnect: () => void;
}

const ConnectorInfoModal: React.FC<ConnectorInfoModalProps> = ({
  open,
  record,
  connected = false,
  connecting = false,
  onClose,
  onConnect,
}) => {
  /** 连接器显示名：displayName 优先，回退 service */
  const displayName = record?.displayName || record?.service || '连接器';
  /** 连接器描述（为空不渲染该行） */
  const description = record?.description?.trim() ?? '';
  /** 使用提示词（仅保留非空字符串项） */
  const prompts = Array.isArray(record?.prompts)
    ? record.prompts.filter(
        (prompt): prompt is string =>
          typeof prompt === 'string' && !!prompt.trim(),
      )
    : [];
  /** 站点品牌 logo：租户配置优先，回退内置女娲 logo */
  const brand = useMemo(() => getStartupBrand(), []);
  /** 连接器 icon 可能是受保护文件地址，按统一 hook 解析 */
  const { displaySrc: connectorIcon } = useAuthProtectedImageSrc(record?.icon);

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={640}
      centered
      destroyOnHidden
      className={cx(styles.modal)}
    >
      <div className={cx(styles.content)}>
        {/* 双 logo：女娲 + 连接器，中间省略号 */}
        <div className={cx(styles.logos)}>
          <img
            className={cx(styles.logo)}
            src={brand.logoUrl}
            alt={brand.name}
          />
          <span className={cx(styles.dots)}>···</span>
          {/* 连接器 icon 缺失/加载失败时回退默认图标 */}
          <img
            className={cx(styles.logo)}
            src={connectorIcon || agentImage}
            alt={displayName}
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = agentImage;
            }}
          />
        </div>

        <div className={cx(styles.title)}>连接 {displayName}</div>

        {description && (
          <div className={cx(styles.description)}>{description}</div>
        )}

        <Button
          type="primary"
          className={cx(styles['connect-btn'])}
          disabled={connected}
          loading={connecting}
          onClick={onConnect}
        >
          连接
        </Button>

        {prompts.length > 0 && (
          <div className={cx(styles.prompts)}>
            <div className={cx(styles.divider)} />
            <div className={cx(styles['prompts-title'])}>
              <BulbOutlined />
              <span>试试这样用</span>
            </div>
            <div className={cx(styles['prompt-list'])}>
              {prompts.map((prompt, index) => (
                <div key={`${index}-${prompt}`} className={cx(styles.prompt)}>
                  <span className={cx(styles['prompt-text'])}>“{prompt}”</span>
                  <CopyIconButton
                    text={prompt}
                    className={cx(styles['prompt-copy'])}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

export default ConnectorInfoModal;
