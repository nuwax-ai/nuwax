import AppStartup from '@/components/business-component/AppStartup';
import NoPermissionPage from '@/pages/403';
import {
  getAppStartupDiagnostic,
  recordAppStartupFailure,
  type AppStartupDiagnostic,
} from '@/services/appStartupDiagnostics';
import {
  getLoginStatusFromCache,
  setLoginStatusToCache,
  UserService,
} from '@/services/userService';
import { isRoutePathHidden } from '@/utils/permission';
import React, { useEffect, useState } from 'react';
import { Outlet, useLocation, useModel } from 'umi';

/**
 * 带加载状态的鉴权组件
 * 在页面加载前验证用户登录状态，展示loading
 * 使用sessionStorage缓存登录状态，避免重复验证
 */
const AuthWithLoading: React.FC = () => {
  // ===== 状态定义 =====
  // 初始化阶段已确认的登录态在首帧生效，避免等待 effect 时再闪一个加载页。
  const [loading, setLoading] = useState(
    () => getLoginStatusFromCache() !== true,
  );
  const [failed, setFailed] = useState(false);
  const [diagnostic, setDiagnostic] = useState<AppStartupDiagnostic>();
  const location = useLocation();
  const { tenantConfigInfo, runTenantConfig } = useModel('tenantConfigInfo');

  // 首次渲染/刷新页面时，自动触发租户配置获取，确保即使是不包含主 Layout 的独立布局页面刷新后也能拉取到最新的租户控制状态
  useEffect(() => {
    runTenantConfig();
  }, []);

  // 排除不需要验证的页面路径
  const excludedPaths = [
    '/login',
    '/verify-code',
    '/set-password',
    '/chat-temp',
  ];

  const isExcludedPath = excludedPaths.some((path) =>
    location.pathname.includes(path),
  );

  // ===== 副作用 =====
  useEffect(() => {
    if (isExcludedPath) return;
    setFailed(false);
    setDiagnostic(undefined);
    if (getLoginStatusFromCache() === true) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const checkLoginStatus = async () => {
      try {
        // 认证错误由服务层按错误码导航，避免覆盖 4011 的 SSO 目标。
        const data = await UserService.fetchUserInfoFromServer();
        if (cancelled) return;
        if (data) {
          setLoginStatusToCache(true);
          setLoading(false);
          return;
        }
      } catch (error) {
        if (cancelled) return;
        const failure = recordAppStartupFailure(error, 'auth');
        setDiagnostic(getAppStartupDiagnostic(failure));
        setFailed(true);
      }
    };

    void checkLoginStatus();
    return () => {
      cancelled = true;
    };
  }, [
    location.pathname,
    location.search,
    location.hash,
    location.key,
    isExcludedPath,
  ]);

  // ===== 渲染逻辑 =====
  // 如果是排除的页面，直接渲染内容
  if (isExcludedPath) {
    return <Outlet />;
  }

  // 如果还在加载中，显示loading
  if (loading || failed) {
    return <AppStartup failed={failed} diagnostic={diagnostic} />;
  }

  // 校验当前访问路径是否由于租户配置限制而被隐藏
  if (isRoutePathHidden(location.pathname, tenantConfigInfo)) {
    return <NoPermissionPage />;
  }

  // 根据登录状态决定渲染内容或重定向
  return <Outlet />;
};

export default AuthWithLoading;
