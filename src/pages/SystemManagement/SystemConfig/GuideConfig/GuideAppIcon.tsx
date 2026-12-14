import agentImage from '@/assets/images/agent_image.png';
import { useAuthProtectedImageSrc } from '@/hooks/useAuthProtectedImageSrc';
import React, { useEffect, useState } from 'react';
import styles from './index.less';

interface GuideAppIconProps {
  /** 图标地址；为空、非图片地址或加载失败时回退默认应用图标 */
  icon?: string;
  name: string;
}

/**
 * 是否为可直接渲染的图片地址（http(s) / 站点相对路径 / blob / data 图）
 *
 * 后端未设置图标时可能回传占位串（如名称首字），这类值不能当图片用。
 */
const isImageUrl = (value?: string): boolean =>
  !!value && /^(?:https?:\/\/|\/|blob:|data:image\/)/i.test(value);

/** 图标加载失败时切默认图（组件内保持状态，避免失败地址反复请求） */
const AppIcon: React.FC<{ src: string; name: string }> = ({ src, name }) => {
  const [currentSrc, setCurrentSrc] = useState<string>(src);

  useEffect(() => {
    setCurrentSrc(src);
  }, [src]);

  return (
    <img
      className={styles['app-icon']}
      src={currentSrc}
      alt={name}
      onError={() => setCurrentSrc(agentImage)}
    />
  );
};

/**
 * 轻应用「应用名称」单元格：图标 + 名称
 *
 * 图标可能是受保护文件地址，统一走 useAuthProtectedImageSrc 解析；
 * 无图标（含后端占位串）或加载失败时回退系统广场/网页应用同款默认图标。
 */
const GuideAppIcon: React.FC<GuideAppIconProps> = ({ icon, name }) => {
  const { displaySrc } = useAuthProtectedImageSrc(icon);

  return (
    <span className={styles['app-name']}>
      <AppIcon
        src={isImageUrl(displaySrc) ? displaySrc : agentImage}
        name={name}
      />
      <span className={styles['app-name-text']} title={name}>
        {name}
      </span>
    </span>
  );
};

export default GuideAppIcon;
