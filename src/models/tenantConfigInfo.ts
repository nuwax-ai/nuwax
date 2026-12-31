import { TENANT_CONFIG_INFO } from '@/constants/home.constants';
import { STORAGE_KEYS } from '@/constants/theme.constants';
import { apiTenantConfig } from '@/services/account';
import { syncTenantPartnerAvailability } from '@/services/imEventBridge';
import { unifiedThemeService } from '@/services/unifiedThemeService';
import type { TenantConfigInfo } from '@/types/interfaces/login';
import { initializeWithFallback } from '@/utils/styleInitializer';
import { useCallback, useEffect, useState } from 'react';
import { useRequest } from 'umi';

// Umi 防抖请求的内部拒绝无法从 run 捕获。请求层已提示失败，统一按空配置处理。
const fetchTenantConfig = () => apiTenantConfig().catch(() => ({ data: null }));

const setFavicon = (faviconUrl?: string) => {
  const links = document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]');
  const link = links[0] || document.createElement('link');
  links.forEach((existingLink) => {
    if (existingLink !== link) existingLink.remove();
  });
  link.rel = 'icon';
  // 配置支持多种图片格式，不固定声明为 ICO。
  link.removeAttribute('type');
  // 空配置也要清除旧图标，同时阻止浏览器请求默认 favicon。
  link.href = faviconUrl || 'data:,';
  if (!link.isConnected) document.head.appendChild(link);
};

export default () => {
  const [loadEnd, setLoadEnd] = useState<boolean>(false);
  const [tenantConfigInfo, setTenantConfigInfo] = useState<TenantConfigInfo>();

  // 只记录服务端请求结果，本地缓存不能证明验证码配置仍有效。
  const [lastConfigFetch, setLastConfigFetch] = useState<{
    at: number;
    ok: boolean;
  }>();

  // 租户配置信息查询接口
  const { run: runTenantConfig, loading } = useRequest(fetchTenantConfig, {
    manual: true,
    debounceInterval: 300,
    onSuccess: async (result: TenantConfigInfo | null) => {
      setLoadEnd(true);

      if (!result) {
        syncTenantPartnerAvailability(null);
        setLastConfigFetch({ at: Date.now(), ok: false });
        console.warn('Tenant configuration interface returned empty data');
        await initializeWithFallback('租户配置为空');
        return;
      }

      setTenantConfigInfo(result);
      syncTenantPartnerAvailability(result);
      setLastConfigFetch({ at: Date.now(), ok: true });
      localStorage.setItem(TENANT_CONFIG_INFO, JSON.stringify(result));
      if (result.authType !== null) {
        localStorage.setItem('AUTH_TYPE', result.authType.toString());
      }

      // 设置页面标题和图标
      const { siteName, siteDescription, faviconUrl } = result;
      document.title = siteDescription
        ? `${siteName} - ${siteDescription}`
        : siteName;
      setFavicon(faviconUrl);

      // 租户信息保存到localStorage后，重新初始化统一主题服务
      // 让它重新读取包含templateConfig的租户配置
      // console.log('租户配置保存完成，重新初始化统一主题服务');
      // 统一主题服务会自动加载配置，不需要手动调用
      // unifiedThemeService.loadConfiguration();

      const hasUserSwitchTheme = localStorage.getItem(
        STORAGE_KEYS.HAS_USER_SWITCH_THEME,
      );
      const hasLocalThemeConfig = localStorage.getItem(
        STORAGE_KEYS.USER_THEME_CONFIG,
      );
      if (result.templateConfig && !hasUserSwitchTheme) {
        try {
          const templateConfig = JSON.parse(result.templateConfig);
          const currentData = unifiedThemeService.getCurrentData();
          await unifiedThemeService.updateData(
            {
              ...currentData,
              ...templateConfig,
            },
            {
              immediate: true,
            },
          );
          // console.log('已同步租户主题配置（本地无配置）:', templateConfig);
        } catch (error) {
          console.warn('Failed to sync tenant theme color:', error);
        }
      } else if (hasLocalThemeConfig) {
        console.log(
          'Local theme configuration detected, skipping tenant configuration sync',
        );
        unifiedThemeService.updateData(null, { immediate: true });
      }
    },
  });

  // 从缓存中获取租户配置信息，设置页面title
  const setTitle = () => {
    const tenantConfigInfoString = localStorage.getItem(TENANT_CONFIG_INFO);
    if (!!tenantConfigInfoString) {
      const tenantConfigInfo = JSON.parse(tenantConfigInfoString);
      const { siteName, siteDescription } = tenantConfigInfo;
      document.title = siteDescription
        ? `${siteName} - ${siteDescription}`
        : siteName;
    }
  };

  //初始化 从本地缓存里取出租户配置信息
  const initTenantConfigInfo = useCallback(() => {
    const tenantConfigInfoString = localStorage.getItem(TENANT_CONFIG_INFO);
    if (!!tenantConfigInfoString) {
      const tenantConfigInfo = JSON.parse(tenantConfigInfoString);
      setTenantConfigInfo(tenantConfigInfo);
      syncTenantPartnerAvailability(tenantConfigInfo);
      setFavicon(tenantConfigInfo.faviconUrl);
    }
  }, [setTenantConfigInfo]);

  useEffect(() => {
    //初始化
    initTenantConfigInfo();
  }, []);

  return {
    loadEnd,
    loading,
    tenantConfigInfo,
    runTenantConfig,
    lastConfigFetch,
    setTitle,
  };
};
