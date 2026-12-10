import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

interface CreditInsufficientSnapshot {
  visible: boolean;
  pageBannerClaimed: boolean;
  dismissed: boolean;
}

interface CreditInsufficientScopeApi {
  snapshot: CreditInsufficientSnapshot;
  retainSession: () => () => void;
  retainPageBanner: () => () => void;
  dismiss: () => void;
}

const CreditInsufficientContext =
  createContext<CreditInsufficientScopeApi | null>(null);

/**
 * 积分不足提示的页面作用域。
 * 缓存页面会同时挂着多个会话，不能用全局开关，否则别的会话也会冒出提示。
 */
export const CreditInsufficientProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const sessionHits = useRef(0);
  const pageBannerClaims = useRef(0);
  // 关闭只作用于当前这一轮提示：条件消失（余额恢复/会话卸载）即重置，
  // 下次再出现积分不足时重新提示，不会因为一次关闭永久失声。
  const dismissed = useRef(false);
  const [snapshot, setSnapshot] = useState<CreditInsufficientSnapshot>({
    visible: false,
    pageBannerClaimed: false,
    dismissed: false,
  });

  const api = useMemo<CreditInsufficientScopeApi>(() => {
    const publish = () => {
      const next = {
        visible: sessionHits.current > 0 && !dismissed.current,
        pageBannerClaimed: pageBannerClaims.current > 0,
        dismissed: dismissed.current,
      };
      setSnapshot((prev) =>
        prev.visible === next.visible &&
        prev.pageBannerClaimed === next.pageBannerClaimed &&
        prev.dismissed === next.dismissed
          ? prev
          : next,
      );
    };
    return {
      snapshot,
      retainSession: () => {
        sessionHits.current += 1;
        if (sessionHits.current === 1) {
          // 新一轮提示开始，清掉上一轮留下的关闭状态
          dismissed.current = false;
        }
        publish();
        return () => {
          if (sessionHits.current > 0) {
            sessionHits.current -= 1;
          }
          if (sessionHits.current === 0) {
            dismissed.current = false;
          }
          publish();
        };
      },
      retainPageBanner: () => {
        pageBannerClaims.current += 1;
        publish();
        return () => {
          pageBannerClaims.current -= 1;
          publish();
        };
      },
      dismiss: () => {
        dismissed.current = true;
        publish();
      },
    };
    // snapshot 只给读取方用，登记方法必须稳定
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo(() => ({ ...api, snapshot }), [api, snapshot]);

  return (
    <CreditInsufficientContext.Provider value={value}>
      {children}
    </CreditInsufficientContext.Provider>
  );
};

/** 已有页面级作用域时直接复用，否则在会话外包一层 */
export const CreditInsufficientScope: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const parent = useContext(CreditInsufficientContext);
  if (parent) {
    return <>{children}</>;
  }
  return <CreditInsufficientProvider>{children}</CreditInsufficientProvider>;
};

export function useCreditInsufficientSnapshot() {
  return (
    useContext(CreditInsufficientContext)?.snapshot ?? {
      visible: false,
      pageBannerClaimed: false,
      dismissed: false,
    }
  );
}

/** 用户点击关闭图标：当前这一轮提示统一收起（顶部条与输入框上方两条同时关闭） */
export function useDismissCreditInsufficient() {
  return useContext(CreditInsufficientContext)?.dismiss;
}

/** 当前会话消息里出现积分扣减失败时登记；卸载或条件消失时撤销 */
export function useReportCreditInsufficient(active: boolean) {
  const retainSession = useContext(CreditInsufficientContext)?.retainSession;
  useLayoutEffect(() => {
    if (!active || !retainSession) {
      return;
    }
    return retainSession();
  }, [active, retainSession]);
}

/** 页面自己渲染顶部条后调用，避免会话区再渲染一条 */
export function useClaimCreditInsufficientPageBanner() {
  const retainPageBanner = useContext(
    CreditInsufficientContext,
  )?.retainPageBanner;
  useLayoutEffect(() => {
    if (!retainPageBanner) {
      return;
    }
    return retainPageBanner();
  }, [retainPageBanner]);
}
