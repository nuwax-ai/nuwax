import {
  AGENT_NOT_EXIST,
  AGENT_SERVICE_RUNNING,
  REDIRECT_LOGIN,
  SANDBOX_TEST_ERROR,
  SUCCESS_CODE,
  USER_NO_LOGIN,
  USERAPP_OPERATION_IN_PROGRESS,
} from '@/constants/codes.constants';
import { I18N_STORAGE_KEYS } from '@/constants/i18n.constants';
import { dict } from '@/services/i18nRuntime';
import type { RequestResponse } from '@/types/interfaces/request';
import { navigateToAuthUrl } from '@/utils/authNavigation';
import { clearStoragePreservingUserPrefs } from '@/utils/authStorageCleanup';
import {
  clearMicroAppDevSession,
  getBusinessRequestAuth,
} from '@/utils/businessAuth';
import eventBus, { EVENT_NAMES } from '@/utils/eventBus';
import { hostBridge } from '@/utils/hostBridge';
import { isConversationMockPage } from '@/utils/isConversationMockPage';
import {
  humanizeLoginError,
  isLoginCodeInvalidError,
} from '@/utils/loginErrorHumanize';
import { redirectToLogin } from '@/utils/router';
import { RequestConfig } from '@@/plugin-request/request';
import { message, Modal } from 'antd';
import React from 'react';
import { recheckDesktopSession } from './desktopSessionRecheck';
import { clearLoginStatusCache } from './userService';

/**
 * 错误消息去重缓存
 * 用于避免短时间内重复显示相同的错误消息
 * key 为错误消息内容，value 为时间戳
 */
const errorMessageCache = new Map<string, number>();

// 错误消息去重的时间窗口（毫秒），默认 2 秒
const ERROR_MESSAGE_DEBOUNCE_TIME = 2000;

/**
 * 检查错误消息是否应该显示
 * 如果相同的错误消息在短时间内已经显示过，则返回 false
 * @param errorMessage 错误消息内容
 * @returns 是否应该显示错误消息
 */
const shouldShowErrorMessage = (errorMessage: string): boolean => {
  const now = Date.now();
  const cachedTimestamp = errorMessageCache.get(errorMessage);

  // 如果缓存中没有该消息，或者缓存已过期，则应该显示
  if (!cachedTimestamp || now - cachedTimestamp > ERROR_MESSAGE_DEBOUNCE_TIME) {
    // 更新缓存
    errorMessageCache.set(errorMessage, now);
    return true;
  }

  // 在时间窗口内已经显示过相同的错误消息，不重复显示
  return false;
};

/**
 * 清理过期的错误消息缓存
 * 定期清理，避免内存泄漏
 */
const cleanExpiredErrorCache = () => {
  const now = Date.now();
  for (const [message, timestamp] of errorMessageCache.entries()) {
    if (now - timestamp > ERROR_MESSAGE_DEBOUNCE_TIME) {
      errorMessageCache.delete(message);
    }
  }
};

const isAnonymousLoginStep = (): boolean =>
  typeof window !== 'undefined' &&
  /^\/(?:login|verify-code)(?:\/|$)/i.test(window.location.pathname);

// 响应拦截器抛出的同一个错误会再次交给 Umi 的同步 errorHandler。
const recheckedErrors = new WeakSet<object>();
const deferDesktopExpiry = (error: unknown, expire: () => void): boolean => {
  const key = typeof error === 'object' && error !== null ? error : null;
  if (key && recheckedErrors.has(key)) return true;
  if (!recheckDesktopSession(expire)) return false;
  if (key) recheckedErrors.add(key);
  return true;
};

// 每 5 秒清理一次过期缓存
setInterval(cleanExpiredErrorCache, 5000);

/**
 * 判断请求是否为不需要显示错误消息的API
 * @param url 请求URL
 * @returns 是否应该隐藏错误提示
 */
const beSilentRequestList = (url: string): boolean => {
  // 查询会话详情：/api/agent/conversation/{conversationId}，不含 update/list 等固定路径
  const isConversationDetailRequest =
    /\/api\/agent\/conversation\/\d+(?:\?|$)/.test(url);

  // 不展示错误消息的API路径列表
  const list = [
    '/api/notify/event/collect/batch', // 事件轮询
    '/api/notify/event/clear', // 事件清除
    '/api/user/getLoginInfo', // 获取登录信息
    '/api/custom-page/keepalive', // 开发页面保活
    '/api/custom-page/start-dev', // 开发页面启动
    '/api/custom-page/restart-dev', // 开发页面重启
    '/api/custom-page/get-dev-log', // 开发页面获取日志
    '/api/computer/logs', // 获取沙盒日志
    '/api/userapp/logs/query', // 网站应用日志
    '/api/userapp/logs/sources/query', // 网站应用日志来源
    '/api/userapp/tasks/active', // 网站应用进行中任务轮询
    '/api/computer/pod/keepalive', // 远程桌面容器保活
    '/api/computer/pod/vnc-status', // 远程桌面容器检查启动状态
    '/api/computer/pod/ensure', // 远程桌面容器触发重启
    '/api/computer/static/file-list', // 刷新文件列表接口
    '/api/git/status', // Git status
    '/api/agent/generate-info', // AI 生成图标/元数据，失败由业务层静默处理
    // 可以在此添加其他不需要显示错误消息的API
  ];
  return isConversationDetailRequest || list.some((api) => url.includes(api));
};

/**
 * 错误抛出函数
 * 将API错误包装成标准格式的错误对象
 */
const errorThrower = (res: RequestResponse<null>) => {
  const {
    code,
    displayCode,
    message: errorMessage,
    data,
    debugInfo,
    success,
    tid,
  } = res;
  if (!success) {
    const error: any = new Error(errorMessage);
    error.name = 'BizError';
    error.info = {
      code,
      displayCode,
      message: errorMessage,
      data,
      debugInfo,
      tid,
    };
    return error; // 返回错误对象，而不是直接抛出
  }
};

/**
 * 全局错误处理器
 * 处理所有请求的错误情况，并显示适当的错误消息
 * Umi catch 同步调用此处理器；失败分支须抛出原错误，避免遗留被忽略的 rejected Promise。
 */
const errorHandler = (error: any, opts: any) => {
  if (!error) {
    return;
  }
  // 被动轮询只保留失败结果供下一轮重试，不清会话、跳登录或弹提示。
  if (
    error?.config?.silentPolling === true ||
    opts?.silentPolling === true ||
    opts?.config?.silentPolling === true
  ) {
    return;
  }
  // 请求方明确自行处理错误时，不弹全局网络提示；认证失效仍走统一登出。
  if (
    (error?.config?.skipErrorHandler || opts?.skipErrorHandler) &&
    ![USER_NO_LOGIN, REDIRECT_LOGIN].includes(error?.info?.code) &&
    error?.response?.status !== 401
  ) {
    return;
  }
  // 检查是否为不需要显示错误消息的请求
  const url = error?.config?.url || opts?.config?.url;
  const isSilentRequest = url && beSilentRequestList(url);

  if (
    isSilentRequest &&
    ![USER_NO_LOGIN, REDIRECT_LOGIN].includes(error?.info?.code) &&
    error?.response?.status !== 401
  ) {
    return;
  }

  // 已有操作进行中（多为其他页签已发起同一操作）：不论哪个接口、
  // 本处理器被第几次调用，都不弹全局提示。错误仍抛给上层，
  // 面板等该展示的地方不受影响。
  // 放在 BizError / HTTP 分支之前统一判断，两种错误形态都能认到 code。
  const bizCode = error?.info?.code ?? error?.response?.data?.code;
  if (bizCode === USERAPP_OPERATION_IN_PROGRESS) {
    throw error;
  }

  if (error.name === 'BizError') {
    // 处理业务错误
    const errorInfo: RequestResponse<null> | undefined = error.info;
    if (errorInfo) {
      const { code, message: errorMessage } = errorInfo;

      // 阿里云无痕拒绝交给 SDK 升级为滑块，同一轮登录不提前弹出失败提示。
      if (
        (error?.config?.captchaErrorHandled === true ||
          opts?.config?.captchaErrorHandled === true ||
          opts?.captchaErrorHandled === true) &&
        ![USER_NO_LOGIN, REDIRECT_LOGIN].includes(code) &&
        url?.includes('/api/user/passwordLogin') &&
        isLoginCodeInvalidError(errorMessage)
      )
        throw error;
      // 已经有后台Agent服务正在运行
      if (code === AGENT_SERVICE_RUNNING) {
        throw error;
      }

      // 根据错误码处理不同情况
      switch (code) {
        // 用户未登录，跳转到登录页
        case USER_NO_LOGIN:
          if (isConversationMockPage()) {
            return;
          }
          // 登录和验证码步骤仍会发全局通知等请求。它们的未登录响应不能
          // 再次导航，否则页面重新挂载会清掉表单并退回密码登录。
          if (isAnonymousLoginStep()) return;
          {
            const expire = () => {
              clearStoragePreservingUserPrefs();
              void hostBridge.auth.clear({
                source: 'web-request',
                reason: 'business-code',
                requestUrl: url,
                method: error?.config?.method ?? opts?.config?.method,
                status: error?.response?.status ?? opts?.responseStatus,
                code,
              });
              clearLoginStatusCache();
              redirectToLogin(-1);
            };
            // 保留失败结果供调用方处理，不把误报当成功响应。
            if (deferDesktopExpiry(error, expire)) throw error;
            expire();
          }
          break;

        // 重定向到登录页
        case REDIRECT_LOGIN:
          if (isConversationMockPage()) {
            return;
          }
          if (isAnonymousLoginStep()) return;
          {
            const expire = () => {
              clearMicroAppDevSession();
              eventBus.emit(EVENT_NAMES.AUTH_SESSION_CLEARED);
              clearLoginStatusCache();
              void hostBridge.auth.clear({
                source: 'web-request',
                reason: 'business-code',
                requestUrl: url,
                method: error?.config?.method ?? opts?.config?.method,
                status: error?.response?.status ?? opts?.responseStatus,
                code,
              });
              void navigateToAuthUrl(errorMessage);
            };
            if (deferDesktopExpiry(error, expire)) throw error;
            expire();
          }
          break;

        // 智能体不存在或已下架
        case AGENT_NOT_EXIST:
          if (shouldShowErrorMessage(errorMessage)) {
            message.warning(errorMessage);
          }
          throw error;

        // 沙箱测试异常
        case SANDBOX_TEST_ERROR:
          // Modal 类型的错误提示通常需要显示，但也可以加入去重逻辑
          if (shouldShowErrorMessage(errorMessage)) {
            Modal.warning({
              content: React.createElement('div', {
                dangerouslySetInnerHTML: { __html: errorMessage },
              }),
            });
          }

          throw error;

        // 默认错误处理
        default: {
          // 登录链路验证码失效类报错（如「校验参数异常」）对用户不可理解，
          // 转成引导重发的提示；其余接口保持后端原文案。
          const humanizedTip = humanizeLoginError(url, errorMessage);
          // 只有当请求不在过滤列表中才显示错误消息
          // 使用去重机制避免短时间内重复显示相同的错误消息
          if (shouldShowErrorMessage(humanizedTip ?? errorMessage)) {
            message.warning(humanizedTip ? dict(humanizedTip) : errorMessage);
          }
          // 透传原始错误，确保上层能够拿到 code/message/tid 等完整上下文。
          throw error;
        }
      }
    }
  } else if (error.response) {
    // 处理HTTP错误
    const auth = url ? getBusinessRequestAuth(url) : null;
    if (
      error.response.status === 401 &&
      auth &&
      (auth.credentials === 'include' || !!auth.headers.Authorization)
    ) {
      if (isAnonymousLoginStep()) throw error;
      const expire = () => {
        clearStoragePreservingUserPrefs();
        void hostBridge.auth.clear({
          source: 'web-request',
          reason: 'http-401',
          requestUrl: url,
          method: error?.config?.method ?? opts?.config?.method,
          status: error.response.status,
          code: error.response.data?.code,
        });
        clearLoginStatusCache();
        redirectToLogin(-1);
      };
      if (!deferDesktopExpiry(error, expire)) expire();
      throw error;
    }
    // message.error(`Request error ${error.response.status}`);
    const networkErrorMsg = dict('PC.Toast.Global.networkError');
    if (shouldShowErrorMessage(networkErrorMsg)) {
      message.error(networkErrorMsg);
    }
    throw error;
  } else if (error.request) {
    // 处理请求超时
    const timeoutErrorMsg = dict('PC.Toast.Global.serverTimeout');
    if (shouldShowErrorMessage(timeoutErrorMsg)) {
      message.error(timeoutErrorMsg);
    }
    throw error;
  } else {
    // 处理网络错误
    const networkErrorMsg = dict('PC.Toast.Global.serverUnreachable');
    if (shouldShowErrorMessage(networkErrorMsg)) {
      message.error(networkErrorMsg);
    }
    throw error;
  }
};

/**
 * 请求拦截器列表
 * 对所有请求进行预处理
 */
const requestInterceptors = [
  // 添加基础URL
  (url: string, options: any) => {
    // 调用方显式传入绝对地址时保持原样；Mock 页用它绕过远端 BASE_URL。
    const newUrl = /^https?:\/\//.test(url) ? url : process.env.BASE_URL + url;
    const auth = getBusinessRequestAuth(newUrl);
    return {
      url: newUrl,
      options: {
        ...options,
        credentials: auth.credentials,
        // Umi 使用 Axios/XHR，cookie 开关须映射为 withCredentials。
        withCredentials: auth.credentials === 'include',
        headers: { ...options.headers, ...auth.headers },
      },
    };
  },

  // 添加认证头和通用头信息
  (config: any) => {
    // FormData 上传不需要设置 Content-Type，浏览器会自动设置 multipart/form-data; boundary=...
    if (config.data instanceof FormData) {
      config.headers['Accept'] = 'application/json, text/plain, */*';
    } else if (config.data instanceof URLSearchParams) {
      // 表单提交（application/x-www-form-urlencoded），由 axios 序列化键值对
      config.headers['Content-Type'] =
        'application/x-www-form-urlencoded;charset=UTF-8';
      config.headers['Accept'] = 'application/json, text/plain, */*';
    } else {
      // 添加通用头信息
      config.headers['Content-Type'] = 'application/json';
      config.headers['Accept'] = 'application/json, text/plain, */*';
    }
    const browserLang =
      typeof navigator !== 'undefined' && navigator.language
        ? navigator.language.toLowerCase()
        : '';
    const lang =
      localStorage.getItem(I18N_STORAGE_KEYS.ACTIVE_LANG) || browserLang;
    if (lang) {
      config.headers['Accept-Language'] = lang;
    }

    return { ...config };
  },
];

/**
 * 响应拦截器列表
 * 对所有响应进行预处理
 */
const responseInterceptors = [
  async (response: any) => {
    // 拦截响应数据，进行错误处理
    const { data = {} as any, config } = response;

    /**
     * 如果响应数据是字符串，直接返回响应对象(用于直接通过fetchContentFromUrl获取的内容)
     * 如果响应数据是对象，但是没有code属性，直接返回响应对象(用于直接通过fetchContentFromUrl获取的内容)
     */
    if (typeof data !== 'object' || (typeof data === 'object' && !data.code)) {
      return response;
    }

    // 如果响应类型是blob，直接返回响应对象
    if (config?.responseType === 'blob') {
      return response;
    }

    // 当响应码不是成功时，进行错误处理
    if (data.code !== SUCCESS_CODE) {
      if (config?.silentPolling === true) {
        // 仍以失败结束本轮，避免 useRequest 把错误 envelope 当成功数据广播。
        const error = errorThrower({ ...data, success: false });
        error.config = config;
        throw error;
      }
      if (config?.skipErrorHandler) return response; // 跳过错误处理
      const error = errorThrower?.(data);

      if (error) {
        if (config?.captchaErrorHandled) error.config = config;
        // 如果errorThrower返回了错误对象，使用errorHandler处理它
        return (
          errorHandler?.(error, { config, responseStatus: response.status }) ||
          response
        );
      }
    }

    return response;
  },
];

export const request: RequestConfig = {
  errorConfig: {
    errorThrower,
    errorHandler,
  },
  requestInterceptors,
  responseInterceptors,
};
