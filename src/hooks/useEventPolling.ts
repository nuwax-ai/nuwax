import {
  APP_VERSION,
  GLOBAL_POLLING_INTERVAL,
} from '@/constants/home.constants';
import {
  apiClearEvent,
  apiCollectEvent,
  ApiCollectEventResponse,
} from '@/services/event';
import {
  getHostVisibility,
  subscribeHostVisibility,
} from '@/services/hostVisibility';
import { dict } from '@/services/i18nRuntime';
import { imRealtimeChannelState } from '@/services/imEventBridge';
import {
  getCurrentLoginStatus,
  subscribeLoginStatus,
} from '@/services/userService';
import eventBus from '@/utils/eventBus';
import { isDesktopHost, isShellWindow } from '@/utils/hostBridge';
import { ExclamationCircleFilled } from '@ant-design/icons';
import { Modal } from 'antd';
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { useRequest } from 'umi';

// 未开启伙伴时使用 5s；已开启伙伴时始终保持 30s（IM WS 断连由信道健康巡检自愈重连，不主动退回 5s）。
const EVENT_POLLING_INTERVAL_FAST = GLOBAL_POLLING_INTERVAL;
const EVENT_POLLING_INTERVAL_WITH_IM = 30_000;

export default function useEventPolling(): React.ReactElement | null {
  // 使用 Modal.useModal() 获取 modal 实例，支持动态主题
  const [modal, contextHolder] = Modal.useModal();

  const { partnerEnabled } = useSyncExternalStore(
    imRealtimeChannelState.subscribe,
    imRealtimeChannelState.getSnapshot,
    imRealtimeChannelState.getSnapshot,
  );
  const pollingInterval = partnerEnabled
    ? EVENT_POLLING_INTERVAL_WITH_IM
    : EVENT_POLLING_INTERVAL_FAST;
  const pollingIntervalRef = useRef(pollingInterval);
  pollingIntervalRef.current = pollingInterval;
  const mountedPollingIntervalRef = useRef(pollingInterval);
  const prevPollingIntervalRef = useRef(pollingInterval);
  const prevIntervalGenerationRef = useRef(0);

  // 使用ref记录当前是否正在处理事件，避免并发处理
  const processingRef = useRef<symbol | null>(null);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(false);
  const generationRef = useRef(0);
  const pollingRef = useRef<{ run: () => void; cancel: () => void } | null>(
    null,
  );
  const hasExecutedRef = useRef(false);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearRestartTimer = () => {
    if (restartTimerRef.current !== null) clearTimeout(restartTimerRef.current);
    restartTimerRef.current = null;
  };
  // 仅主业务窗口后台持续轮询；独立窗口和浏览器保留原有可见性策略。
  const backgroundPolling = isDesktopHost() && !isShellWindow();
  const canPoll = () =>
    mountedRef.current &&
    getCurrentLoginStatus() &&
    (backgroundPolling || (getHostVisibility() && !document.hidden));
  // 使用ref记录是否已经显示过版本更新弹窗，确保弹窗唯一性
  const versionModalShownRef = useRef<boolean>(false);
  // 使用ref记录当前版本号
  const currentVersionRef = useRef<string | null>(null);

  /**
   * 检查版本更新
   * @param newVersion 新版本号
   */
  const checkVersionUpdate = (newVersion: string | undefined) => {
    // 如果没有版本号，跳过检查
    if (!newVersion) {
      return;
    }

    // 获取存储的版本号（使用 sessionStorage，仅在当前会话有效）
    const storedVersion = sessionStorage.getItem(APP_VERSION);

    // 如果是第一次获取版本号，保存并跳过检查
    if (!storedVersion) {
      sessionStorage.setItem(APP_VERSION, newVersion);
      currentVersionRef.current = newVersion;
      return;
    }

    // 如果版本号一致，更新当前版本引用并返回
    if (storedVersion === newVersion) {
      currentVersionRef.current = newVersion;
      return;
    }

    // 版本号不一致，需要检查是否应该显示弹窗
    // 如果当前版本引用和新区本号一致，说明已经提示过这个版本，不再重复显示
    if (
      currentVersionRef.current === newVersion &&
      versionModalShownRef.current
    ) {
      return;
    }

    // 如果版本号再次更新（比如从 1.0.3 更新到 1.0.4），重置弹窗标记，允许再次提示
    if (
      currentVersionRef.current !== newVersion &&
      versionModalShownRef.current
    ) {
      versionModalShownRef.current = false;
    }

    // 标记已显示弹窗，确保唯一性
    versionModalShownRef.current = true;
    // 更新当前版本引用
    currentVersionRef.current = newVersion;

    // 处理取消逻辑（点击取消或点击遮罩都执行此逻辑）
    const handleCancel = () => {
      // 用户点击取消或点击遮罩，更新存储的版本号但不刷新页面
      // 更新 sessionStorage，这样下次轮询时不会再次提示同一版本
      sessionStorage.setItem(APP_VERSION, newVersion);
      currentVersionRef.current = newVersion;
      // 不重置弹窗标记，保持本次会话中不再重复显示
      // 如果版本号再次更新（比如从 1.0.3 更新到 1.0.4），会再次提示
    };

    // 显示版本更新提示（居中显示）
    modal.confirm({
      title: dict('PC.Hooks.UseEventPolling.newVersionFound'),
      icon: React.createElement(ExclamationCircleFilled),
      content: dict('PC.Hooks.UseEventPolling.updatePrompt', newVersion),
      okText: dict('PC.Hooks.UseEventPolling.update'),
      cancelText: dict('PC.Common.Global.cancel'),
      centered: true, // 弹窗居中显示
      maskClosable: true, // 允许点击遮罩关闭，点击遮罩时会触发 onCancel
      onOk: () => {
        // 用户点击更新，重新加载页面
        // 更新存储的版本号（使用 sessionStorage）
        sessionStorage.setItem(APP_VERSION, newVersion);
        // 重新加载页面
        window.location.reload();
      },
      onCancel: handleCancel, // 点击取消或点击遮罩关闭时执行
    });
  };

  // 当前 Umi 的轮询计时器不会消费拒绝；失败仅结束本轮，由下一轮重试。
  const { run: startPolling, cancel: stopPolling } = useRequest(
    () => {
      inFlightRef.current = true;
      return apiCollectEvent()
        .catch(() => undefined)
        .finally(() => {
          inFlightRef.current = false;
        });
    },
    {
      manual: true,
      loading: false,
      pollingInterval,
      pollingWhenHidden: backgroundPolling,
      // 轮询错误重试次数。如果设置为 -1，则无限次
      pollingErrorRetryCount: -1,
      onSuccess: async (data: ApiCollectEventResponse) => {
        if (!canPoll()) return;
        // 检查版本更新（优先处理，不阻塞事件处理）
        if (data?.version) {
          checkVersionUpdate(data.version);
        }

        // 如果已经在处理事件，则跳过本次回调
        if (processingRef.current) {
          console.log('Skipping duplicate event processing');
          return;
        }

        if (data?.hasEvent) {
          const owner = Symbol('event-processing');
          const generation = generationRef.current;
          try {
            // 标记开始处理事件
            processingRef.current = owner;

            // 停止轮询，避免在处理过程中重复调用
            pollingRef.current?.cancel();

            // 遍历所有事件，发布到 eventBus
            for (const event of data.eventList) {
              eventBus.emit(event.type, event.event);
            }

            // 事件处理完后清除
            await apiClearEvent();
          } catch (error) {
            console.error('Error processing event:', error);
          } finally {
            if (processingRef.current === owner) {
              processingRef.current = null;
              // clear 迟到响应不得复活已登出或卸载的实例。
              if (generation === generationRef.current && canPoll()) {
                clearRestartTimer();
                restartTimerRef.current = setTimeout(() => {
                  restartTimerRef.current = null;
                  if (generation === generationRef.current && canPoll()) {
                    hasExecutedRef.current = true;
                    pollingRef.current?.run();
                  }
                }, pollingIntervalRef.current);
              }
            }
          }
        } else if (
          pollingIntervalRef.current !== mountedPollingIntervalRef.current
        ) {
          // @ahooksjs/use-request@2.8.15 会将首次 config.pollingInterval 冻结在 run 闭包中；
          // 周期已变化时，取消其旧定时器并改由 restartTimerRef 按最新周期续排。
          const generation = generationRef.current;
          pollingRef.current?.cancel();
          clearRestartTimer();
          restartTimerRef.current = setTimeout(() => {
            restartTimerRef.current = null;
            if (generation === generationRef.current && canPoll()) {
              hasExecutedRef.current = true;
              pollingRef.current?.run();
            }
          }, pollingIntervalRef.current);
        }
      },
      onError: () => {},
    },
  );
  pollingRef.current = { run: startPolling, cancel: stopPolling };

  // 伙伴启用状态变化时动态切换轮询周期（IM WS 断连不退回 5s，由信道健康巡检自愈）：
  // 降级（30s→5s）立即补拉并切快；升级（5s→30s）重排到 30s 后。
  // 请求在途时不 cancel，避免丢弃已发出的 batch 回包，由 onSuccess 按最新周期接管续排。
  useEffect(() => {
    const prevInterval = prevPollingIntervalRef.current;
    const prevGeneration = prevIntervalGenerationRef.current;
    if (prevInterval === pollingInterval) {
      prevIntervalGenerationRef.current = generationRef.current;
      return;
    }
    prevPollingIntervalRef.current = pollingInterval;
    prevIntervalGenerationRef.current = generationRef.current;
    if (
      !canPoll() ||
      processingRef.current ||
      inFlightRef.current ||
      prevGeneration !== generationRef.current
    ) {
      return;
    }
    clearRestartTimer();
    if (hasExecutedRef.current) pollingRef.current?.cancel();
    if (pollingInterval < prevInterval) {
      hasExecutedRef.current = true;
      pollingRef.current?.run();
    } else {
      const generation = generationRef.current;
      restartTimerRef.current = setTimeout(() => {
        restartTimerRef.current = null;
        if (generation === generationRef.current && canPoll()) {
          hasExecutedRef.current = true;
          pollingRef.current?.run();
        }
      }, pollingInterval);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollingInterval]);

  // 主窗口锁屏或隐藏时仍需处理事件；其他页面继续按可见性暂停。
  useEffect(() => {
    mountedRef.current = true;
    const synchronize = () => {
      if (canPoll()) {
        if (!processingRef.current && restartTimerRef.current === null) {
          hasExecutedRef.current = true;
          pollingRef.current?.run();
        }
      } else {
        clearRestartTimer();
        if (hasExecutedRef.current) pollingRef.current?.cancel();
      }
    };
    const unsubscribeLogin = subscribeLoginStatus(() => {
      if (!getCurrentLoginStatus()) {
        generationRef.current += 1;
        processingRef.current = null;
      }
      synchronize();
    });
    const unsubscribeHost = backgroundPolling
      ? () => {}
      : subscribeHostVisibility(synchronize);
    if (!backgroundPolling)
      document.addEventListener('visibilitychange', synchronize);
    synchronize();
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
      processingRef.current = null;
      clearRestartTimer();
      unsubscribeLogin();
      unsubscribeHost();
      document.removeEventListener('visibilitychange', synchronize);
      if (hasExecutedRef.current) pollingRef.current?.cancel();
    };
    // Umi useRequest 的返回方法可能随请求状态换引用；订阅归属挂载实例，方法经 ref 取最新。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 返回 contextHolder，需要在组件中渲染
  return contextHolder;
}
