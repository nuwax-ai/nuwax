import type { ImageCaptchaRef } from '@/components/business-component/ImageCaptcha';
import { dict } from '@/services/i18nRuntime';
import { message } from 'antd';
import { useEffect, useState, type RefObject } from 'react';
import { useModel } from 'umi';

const MAX_AGE_MS = 60_000;

// 倒计时结束才显示的图可能很新，按图片自己的加载时间判断是否换图。
function refreshStaleImage(image: ImageCaptchaRef | null) {
  const loadedAt = image?.getLoadedAt();
  if (!loadedAt || Date.now() - loadedAt < MAX_AGE_MS) return false;
  image?.refresh();
  message.info(dict('PC.Components.ImageCaptcha.required'));
  return true;
}

// 登录和重发共用一次完整的租户配置复查，等新表单与验证码组件渲染后再继续。
export default function useLoginConfigRefresh(
  imageRef: RefObject<ImageCaptchaRef>,
  onFresh: () => void,
) {
  const { lastConfigFetch, runTenantConfig } = useModel('tenantConfigInfo');
  const [pendingAt, setPendingAt] = useState<number | null>(null);
  const refreshingConfig = pendingAt !== null;
  const cancelRefresh = () => setPendingAt(null);

  useEffect(() => {
    if (
      !lastConfigFetch ||
      pendingAt === null ||
      pendingAt === lastConfigFetch.at
    )
      return;
    setPendingAt(null);
    if (!lastConfigFetch.ok) return;
    // 新开启时先等用户填写，避免图片还在加载就触发表单校验。
    const image = imageRef.current;
    if (image && (!image.getLoadedAt() || refreshStaleImage(image))) return;
    onFresh();
  }, [pendingAt, lastConfigFetch, imageRef, onFresh]);

  const refreshIfStale = () => {
    if (refreshingConfig) return true;
    if (lastConfigFetch?.ok && Date.now() - lastConfigFetch.at < MAX_AGE_MS)
      return refreshStaleImage(imageRef.current);
    setPendingAt(lastConfigFetch?.at ?? 0);
    runTenantConfig();
    return true;
  };

  return { refreshingConfig, refreshIfStale, cancelRefresh };
}
