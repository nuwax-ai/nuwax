import { REDIRECT_LOGIN, USER_NO_LOGIN } from '@/constants/codes.constants';
import { USER_INFO } from '@/constants/home.constants';
import { apiUserInfo } from '@/services/account';
import { navigateToAuthUrl } from '@/utils/authNavigation';
import { clearMicroAppDevSession } from '@/utils/businessAuth';
import eventBus, { EVENT_NAMES } from '@/utils/eventBus';
import { isChatTemp, redirectToLogin } from '@/utils/router';
import { message } from 'antd';
const LOGIN_STATUS_KEY = 'userLoginStatus';
// 根容器在 model provider 外；仅订阅既有登录保存/失效入口，不另建鉴权机制。
let observedLoginStatus: boolean | null = null;
const loginStatusListeners = new Set<() => void>();
const publishLoginStatus = (status: boolean) => {
  if (observedLoginStatus === status) return;
  observedLoginStatus = status;
  loginStatusListeners.forEach((listener) => listener());
};

export const subscribeLoginStatus = (listener: () => void): (() => void) => {
  loginStatusListeners.add(listener);
  return () => {
    loginStatusListeners.delete(listener);
  };
};
// ===== 缓存管理方法 =====
/**
 * 从缓存中获取登录状态
 * @returns {boolean|null} 缓存的登录状态，如果不存在则返回null
 */
export const getLoginStatusFromCache = (): boolean | null => {
  const cachedStatus = sessionStorage.getItem(LOGIN_STATUS_KEY);
  if (cachedStatus === null) return null;
  return cachedStatus === 'true';
};

/**
 * 将登录状态保存到缓存
 * @param status 登录状态
 */
export const setLoginStatusToCache = (status: boolean): void => {
  sessionStorage.setItem(LOGIN_STATUS_KEY, status ? 'true' : 'false');
  publishLoginStatus(status);
};

/**
 * 清除登录状态缓存
 */
export const clearLoginStatusCache = (): void => {
  sessionStorage.removeItem(LOGIN_STATUS_KEY);
  publishLoginStatus(false);
};
/**
 * 用户信息服务
 * 统一管理用户信息的获取、存储和清除
 */
export class UserService {
  /**
   * 从本地存储获取用户信息
   */
  static getUserInfoFromStorage(): any {
    try {
      const userInfoStr = localStorage.getItem(USER_INFO);
      return userInfoStr ? JSON.parse(userInfoStr) : null;
    } catch (error) {
      console.error('Failed to parse local user info:', error);
      this.clearUserInfo();
      return null;
    }
  }

  /**
   * 保存用户信息到本地存储
   */
  static saveUserInfoToStorage(userInfo: any): void {
    try {
      localStorage.setItem(USER_INFO, JSON.stringify(userInfo));
      publishLoginStatus(!!userInfo);
    } catch (error) {
      console.error('Failed to save user info to local storage:', error);
    }
  }

  /**
   * 清除本地存储的用户信息
   */
  static clearUserInfo(): void {
    localStorage.removeItem(USER_INFO);
    publishLoginStatus(false);
  }

  /**
   * 从服务器获取用户信息
   */
  static async fetchUserInfoFromServer(autoJump: boolean = true): Promise<any> {
    try {
      const result = await apiUserInfo();

      if (result.code === '0000' && result.data) {
        // 保存到本地存储
        this.saveUserInfoToStorage(result.data);
        return result.data;
      } else {
        const { code, message: errorMessage } = result;
        // 服务不可用不能证明会话失效，保留资料和登录缓存供恢复后重试。
        if (code !== USER_NO_LOGIN && code !== REDIRECT_LOGIN) {
          if (errorMessage && !isChatTemp()) message.warning(errorMessage);
          throw new Error('User info request failed');
        }
        this.clearUserInfo();
        clearLoginStatusCache();

        // 如果是临时会话就不跳转
        if (isChatTemp()) {
          return null;
        }

        // 根据错误码处理不同情况
        switch (code) {
          // 用户未登录，跳转到登录页
          case USER_NO_LOGIN:
            if (autoJump) {
              redirectToLogin(-1);
            }
            break;
          // 重定向到登录页
          case REDIRECT_LOGIN:
            void navigateToAuthUrl(errorMessage, { force: true });
            break;
        }
        return null;
      }
    } catch (error) {
      console.error('Failed to fetch user info from server:', error);
      throw error;
    }
  }

  /**
   * 获取用户信息（优先从本地存储，如果没有则从服务器获取）
   */
  static async getUserInfo(): Promise<any> {
    // 先尝试从本地存储获取
    const localUserInfo = this.getUserInfoFromStorage();
    if (localUserInfo) {
      return localUserInfo;
    }

    // 本地没有，从服务器获取
    return await this.fetchUserInfoFromServer();
  }

  /**
   * 刷新用户信息（强制从服务器获取最新信息）
   */
  static async refreshUserInfo(): Promise<any> {
    return await this.fetchUserInfoFromServer();
  }

  /**
   * 检查用户是否已登录
   */
  static isLoggedIn(): boolean {
    const userInfo = this.getUserInfoFromStorage();
    return !!userInfo;
  }

  /**
   * 检查用户是否为管理员
   */
  static isAdmin(): boolean {
    const userInfo = this.getUserInfoFromStorage();
    return userInfo?.role === 'Admin';
  }

  /**
   * 用户登出
   */
  static logout(): void {
    clearMicroAppDevSession();
    eventBus.emit(EVENT_NAMES.AUTH_SESSION_CLEARED);
    this.clearUserInfo();
    // 可以在这里添加其他登出逻辑，比如清除其他缓存、跳转到登录页等
  }

  /**
   * 更新本地用户信息（部分更新）
   */
  static updateUserInfo(updates: Partial<any>): void {
    const currentUserInfo = this.getUserInfoFromStorage();
    if (currentUserInfo) {
      const updatedUserInfo = { ...currentUserInfo, ...updates };
      this.saveUserInfoToStorage(updatedUserInfo);
    }
  }
}

export const getCurrentLoginStatus = (): boolean =>
  observedLoginStatus ?? UserService.isLoggedIn();

// 导出默认实例方法（如果喜欢函数式调用）
export const userService = {
  getUserInfo: () => UserService.getUserInfo(),
  refreshUserInfo: () => UserService.refreshUserInfo(),
  getUserInfoFromStorage: () => UserService.getUserInfoFromStorage(),
  saveUserInfoToStorage: (userInfo: any) =>
    UserService.saveUserInfoToStorage(userInfo),
  clearUserInfo: () => UserService.clearUserInfo(),
  isLoggedIn: () => UserService.isLoggedIn(),
  isAdmin: () => UserService.isAdmin(),
  logout: () => UserService.logout(),
  updateUserInfo: (updates: Partial<any>) =>
    UserService.updateUserInfo(updates),
};
