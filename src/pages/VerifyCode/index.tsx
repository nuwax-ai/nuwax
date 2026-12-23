import AliyunCaptcha, {
  AliyunCaptchaRef,
  CAPTCHA_SAFETY_INTERVAL_MS,
  type CaptchaVerificationContext,
} from '@/components/AliyunCaptcha';
import SvgIcon from '@/components/base/SvgIcon';
import ImageCaptcha, {
  useImageCaptcha,
} from '@/components/business-component/ImageCaptcha';
import { VERIFICATION_CODE_LEN } from '@/constants/common.constants';
import { EXPIRE_DATE, PHONE } from '@/constants/home.constants';
import useCountDown from '@/hooks/useCountDown';
import useLoginConfigRefresh from '@/hooks/useLoginConfigRefresh';
import useSendCode from '@/hooks/useSendCode';
import BasicLayout from '@/pages/Login/BasicLayout';
import { apiLoginCode } from '@/services/account';
import { dict, syncLangFromUserInfo } from '@/services/i18nRuntime';
import { UserService } from '@/services/userService';
import { SendCodeEnum } from '@/types/enums/login';
import type {
  ILoginResult,
  ImageCaptchaParams,
} from '@/types/interfaces/login';
import { CodeLogin } from '@/types/interfaces/login';
import { navigateToAuthUrl } from '@/utils/authNavigation';
import { finishBusinessLogin } from '@/utils/businessAuth';
import { getNumbersOnly } from '@/utils/common';
import { hostBridge } from '@/utils/hostBridge';
import { isLoginCodeInvalidError } from '@/utils/loginErrorHumanize';
import {
  isVerifyCodePageReload,
  navigateAfterLogin,
  replaceLoginStep,
} from '@/utils/loginNavigation';
import { useRequest } from 'ahooks';
import { Button, Input, InputRef, message, Spin } from 'antd';
import classNames from 'classnames';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { history, useLocation, useModel, useSearchParams } from 'umi';
import styles from './index.less';
import {
  clearVerifyCodeSent,
  getVerifyCodeCooldownRemaining,
  markVerifyCodeSent,
} from './sendCooldown';

const cx = classNames.bind(styles);

const loginWithCode = async (params: CodeLogin) =>
  (await apiLoginCode(params)).data;

const DefaultCode = Array(VERIFICATION_CODE_LEN).fill(null);
const VerifyCode: React.FC = () => {
  const elementId = 'aliyun-captcha-sms';
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { countDown, setCountDown, onClearTimer, handleCount } = useCountDown();
  const [codeString, setCodeString] = useState<string>('');
  const [errorString, setErrorString] = useState<string>('');
  const inputRef = useRef<InputRef | null>(null);
  const captchaRef = useRef<AliyunCaptchaRef>(null);
  const captchaState = useRef<'waiting' | 'ready' | 'failed'>('waiting');
  /** 本轮点击隐藏按钮的 performance.now()，用来等这轮验证码资源结束再 send */
  const captchaRoundAtRef = useRef(0);
  const {
    phoneOrEmail,
    areaCode,
    authType,
    captchaVerifyParam,
    captchaId,
    captchaCode,
  } = location.state;

  const { tenantConfigInfo, setTitle } = useModel('tenantConfigInfo');
  const { loadMenus } = useModel('menuModel');
  const needImageCaptcha = tenantConfigInfo?.openImageCaptcha === 1;
  // 首次发码用登录页带来的图形验证码；重发时用本页重新输入的（验证码一次性）
  const resendCaptcha = useImageCaptcha(needImageCaptcha);
  const initialCaptchaUsedRef = useRef(false);
  // 重发前已校验并取好的参数（阿里云回调异步，经 ref 传递）
  const pendingCaptchaRef = useRef<ImageCaptchaParams>({});

  const { runSendCode, sendLoading } = useSendCode();

  // ---- 登录提交锁（NW-124）：请求与成功收尾（同步会话/菜单/i18n）期间页面持续反馈并防重复提交 ----
  const [loginPending, setLoginPending] = useState<boolean>(false);
  const loginPendingRef = useRef<boolean>(false);

  const settleLoginPending = () => {
    loginPendingRef.current = false;
    setLoginPending(false);
  };

  // ---- 重发流程锁（U-DK/PC1）：从点击重发到本次发码请求结束期间禁用重发 ----
  // 覆盖阿里云滑窗 pending 期（倒计时尚未开始）与发码请求期，防连点重复发码。
  const [resendBusy, setResendBusy] = useState<boolean>(false);
  const resendBusyRef = useRef<boolean>(false);
  const resendBusyTimerRef = useRef<number | null>(null);
  // 刷新后自动拉起验证码时，保证 init 与点击间隔 ≥2s，等 SDK 资源预加载完
  const captchaDelayTimerRef = useRef<number | null>(null);

  const releaseResendBusy = useCallback(() => {
    if (resendBusyTimerRef.current !== null) {
      window.clearTimeout(resendBusyTimerRef.current);
      resendBusyTimerRef.current = null;
    }
    if (!resendBusyRef.current) return;
    resendBusyRef.current = false;
    setResendBusy(false);
  }, []);

  const acquireResendBusy = useCallback(() => {
    resendBusyRef.current = true;
    setResendBusy(true);
    // 用户放弃滑块时不会有任何回调，超时兜底解锁，避免重发按钮永久卡死
    if (resendBusyTimerRef.current !== null) {
      window.clearTimeout(resendBusyTimerRef.current);
    }
    resendBusyTimerRef.current = window.setTimeout(() => {
      resendBusyTimerRef.current = null;
      releaseResendBusy();
    }, 15_000);
  }, [releaseResendBusy]);

  const handleClick = () => {
    inputRef.current!.focus({
      preventScroll: true,
      cursor: 'end',
    });
  };

  // 失败后清空旧码并回到输入框，保留当前发布线的可重试行为。
  const resetCodeInput = () => {
    setCodeString('');
    setErrorString('');
    window.setTimeout(() => {
      inputRef.current?.focus({ preventScroll: true, cursor: 'end' });
    }, 0);
  };

  // 验证码登录
  // 使用会消费 run 拒绝的版本；旧 Umi hook 的防抖分支会额外泄漏一个内部拒绝。
  const { run: runLoginCode } = useRequest(loginWithCode, {
    manual: true,
    debounceWait: 300,
    onSuccess: async (result: ILoginResult, params: CodeLogin[]) => {
      const {
        resetPass,
        expireDate,
        token,
        redirect: responseRedirectUrl,
      } = result;
      try {
        const authResult = await finishBusinessLogin(token);
        if (authResult !== 'ready') {
          message.error(
            authResult === 'missing-dev-token'
              ? '登录接口未返回本地调试所需的 Token'
              : '客户端登录会话同步失败，请升级客户端后重试',
          );
          resetCodeInput();
          return;
        }
        localStorage.setItem(EXPIRE_DATE, expireDate);
        localStorage.setItem(PHONE, params[0].phoneOrEmail);
        try {
          const latestUserInfo = await UserService.refreshUserInfo();
          await syncLangFromUserInfo(latestUserInfo);
        } catch (error) {
          console.error(
            '[VerifyCode] Sync language after login failed:',
            error,
          );
        }
        // 登录成功后强制刷新菜单数据（可能切换了账号）
        await loadMenus(true);
        // 判断用户是否设置过密码，如果未设置过，需要弹出密码设置框让用户设置密码
        if (!resetPass) {
          replaceLoginStep(
            history,
            'set-password',
            searchParams.get('redirect'),
            { responseRedirectUrl },
          );
        } else {
          navigateAfterLogin(
            history,
            searchParams.get('redirect'),
            responseRedirectUrl,
            navigateToAuthUrl,
          );
        }
      } catch (error) {
        // useRequest 不等待异步 onSuccess；收尾失败也必须消费拒绝并允许重试。
        console.error('[VerifyCode] Login finalization failed:', error);
        resetCodeInput();
        message.error(dict('PC.Pages.Login.hostSessionSyncFailed'));
      } finally {
        // 成功路径导航离开本页；提前 return 的失败路径在此恢复提交能力
        settleLoginPending();
      }
    },
    onError: (error: any) => {
      settleLoginPending();
      resetCodeInput();
      // 验证码失效（后端原始报错如「校验参数异常」）已由请求层转成可懂 toast；
      // 页面清空已输入的码并放开重发冷却，引导重新获取后重试
      const rawMessage = error?.info?.message ?? error?.message;
      if (isLoginCodeInvalidError(rawMessage)) {
        setErrorString(dict('PC.Pages.VerifyCode.codeInvalidTip'));
        onClearTimer();
        setCountDown(0);
      }
    },
  });

  /**
   * 触发验证码登录。输入填满自动提交、回车与按钮点击共用此入口；
   * pending 期间（含成功后的长收尾）再次触发一律忽略，防止重复登录请求。
   */
  const submitLoginCode = useCallback(
    (code: string) => {
      if (loginPendingRef.current) return;
      loginPendingRef.current = true;
      setLoginPending(true);
      setErrorString('');
      runLoginCode({ code, phoneOrEmail });
    },
    [phoneOrEmail, runLoginCode],
  );

  const codes = useMemo(() => {
    const newCodes = DefaultCode.slice(0);
    // 如果codeString存在，则将codeString的值赋值给newCodes
    if (!!codeString) {
      let i = 0;
      while (i < codeString.length) {
        newCodes[i] = codeString.charAt(i);
        i++;
      }
    }
    return newCodes;
  }, [codeString]);

  const codeIndex = useMemo(() => codeString?.length || 0, [codeString]);

  // 明确 HTMLInputElement 对应的事件对象类型
  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const { value } = e.target;
      const numberString = getNumbersOnly(value) as string;
      const _codeString = numberString.substring(0, VERIFICATION_CODE_LEN);
      setCodeString(_codeString);
      if (_codeString.length < VERIFICATION_CODE_LEN && errorString) {
        setErrorString('');
      }
      // 验证码输入完毕后自动触发登录；登录 pending 或发码中不重复触发
      if (
        _codeString.length === VERIFICATION_CODE_LEN &&
        !sendLoading &&
        !loginPendingRef.current
      ) {
        // 使用setTimeout确保状态更新完成后再执行登录
        setTimeout(() => {
          submitLoginCode(_codeString);
        }, 100);
      }
    },
    [errorString, sendLoading, submitLoginCode],
  );

  // 发送验证码
  const handleSendCode = (captchaVerifyParam: string) => {
    const account = phoneOrEmail || '';
    // 刷新、从登录页反复进入、倒计时被清掉后连点，都走这里
    const remainSec = Math.ceil(getVerifyCodeCooldownRemaining(account) / 1000);
    if (remainSec > 0) {
      handleCount(remainSec);
      releaseResendBusy();
      return Promise.resolve();
    }
    markVerifyCodeSent(account);
    const imageCaptcha = initialCaptchaUsedRef.current
      ? pendingCaptchaRef.current
      : { captchaId, captchaCode };
    initialCaptchaUsedRef.current = true;
    pendingCaptchaRef.current = {};
    handleCount();
    const isPhone = authType === 1;
    const _params = {
      type: SendCodeEnum.LOGIN_OR_REGISTER,
      [isPhone ? 'phone' : 'email']: phoneOrEmail,
      ...(captchaVerifyParam && { captchaVerifyParam }),
      ...(imageCaptcha?.captchaId && {
        captchaId: imageCaptcha.captchaId,
        captchaCode: imageCaptcha.captchaCode,
      }),
    };
    // 返回 Promise，让验证码组件在请求结束后再刷新实例
    return runSendCode(_params)
      .catch((error: unknown) => {
        // 发送失败不必等满倒计时，可立即重发；图形验证码已失效，换一张
        clearVerifyCodeSent(account);
        onClearTimer();
        setCountDown(0);
        resendCaptcha.refresh();
        throw error;
      })
      .finally(() => {
        // 无论成败都解除重发锁（自动发码未持锁时为 no-op）
        releaseResendBusy();
      });
  };

  const needAliyunCaptcha = Boolean(tenantConfigInfo?.openCaptcha);

  const handlerSuccess = (value: string = '') => {
    // 自动发码和点击重发没有 Promise 接收方；失败反馈及重试状态已由发送链处理。
    void handleSendCode(value).catch(() => {});
  };

  const handleCaptchaVerify = async (
    captchaVerifyParam: string,
    { isCurrent }: CaptchaVerificationContext,
  ) => {
    // SDK 初始化时会自动回调一次（无痕令牌）。那时资源还没好，直接拿去 send 会报校验参数异常。
    // 只有页面自己点了隐藏按钮之后的那一次，才是可以发短信的验证结果。
    const armedAt = captchaRoundAtRef.current;
    if (!armedAt) {
      return { captchaResult: true, bizResult: true };
    }
    captchaRoundAtRef.current = 0;
    // 初始化安全间隔由组件保障，本轮交参后再留短暂的请求收尾时间。
    const settleRemain = 500 - (performance.now() - armedAt);
    if (settleRemain > 0) {
      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, settleRemain);
      });
    }
    if (!isCurrent()) return { captchaResult: true, bizResult: true };
    if (getVerifyCodeCooldownRemaining(phoneOrEmail || '') > 0) {
      const remainSec = Math.ceil(
        getVerifyCodeCooldownRemaining(phoneOrEmail || '') / 1000,
      );
      handleCount(remainSec);
      return { captchaResult: true, bizResult: true };
    }
    try {
      await handleSendCode(captchaVerifyParam);
    } catch {
      // 发送失败由 runSendCode 内部处理 UI 反馈
    }
    return { captchaResult: true, bizResult: true };
  };

  useEffect(() => {
    handleClick();
    // 刷新验证码页时，登录页带来的阿里云参数和图形验证码都已在首次发码时核销
    const reloaded = isVerifyCodePageReload();
    if (reloaded) {
      initialCaptchaUsedRef.current = true;
    }

    const remainSec = Math.ceil(
      getVerifyCodeCooldownRemaining(phoneOrEmail || '') / 1000,
    );
    if (remainSec > 0) {
      // 冷却未结束：接着上次的倒计时，不再发码
      handleCount(remainSec);
    } else if (!reloaded) {
      // 登录页刚完成的阿里云验证码，本页不必再等 SDK 资源，直接发短信
      handlerSuccess(captchaVerifyParam || '');
    } else if (!needAliyunCaptcha && !needImageCaptcha) {
      handlerSuccess();
    }

    // 设置页面title
    setTitle();
    // 认证页无侧栏，撤销壳顶栏「展开/收起」按钮可用态（同 Login 页；无桥 no-op）
    hostBridge.layout.setSecondMenuAvailable(false);
  }, []);

  /**
   * 点隐藏按钮启动一轮阿里云验证。
   * onReadyChange(true) 已经过实例初始化后的安全等待，再检查时间戳，避免过早提交参数。
   */
  const triggerCaptchaPopup = () => {
    const now = Date.now();
    const initAt = window.__captchaInitAt || 0;
    const gap = now - initAt;
    if (initAt > 0 && gap < CAPTCHA_SAFETY_INTERVAL_MS) {
      if (captchaDelayTimerRef.current !== null) {
        window.clearTimeout(captchaDelayTimerRef.current);
      }
      captchaDelayTimerRef.current = window.setTimeout(() => {
        captchaDelayTimerRef.current = null;
        captchaRoundAtRef.current = performance.now();
        const captchaBtn = document.getElementById(elementId);
        if (captchaBtn) {
          captchaBtn.click();
        } else {
          captchaRef.current?.show?.();
        }
      }, CAPTCHA_SAFETY_INTERVAL_MS - gap);
      return;
    }
    captchaRoundAtRef.current = performance.now();
    const captchaBtn = document.getElementById(elementId);
    if (captchaBtn) {
      captchaBtn.click();
    } else {
      captchaRef.current?.show?.();
    }
  };

  const handleVerify = () => {
    if (codeString?.length !== VERIFICATION_CODE_LEN) return;
    submitLoginCode(codeString);
  };

  const handleSendCodeInit = () => {
    if (needAliyunCaptcha) {
      // 新开启滑块或切换场景后，等新实例就绪再触发这次重发。
      if (
        captchaState.current === 'failed' ||
        !tenantConfigInfo?.captchaSceneId ||
        !tenantConfigInfo?.captchaPrefix
      ) {
        releaseResendBusy();
        message.error(dict('PC.Pages.Login.captchaError'));
        return;
      }
      if (captchaState.current !== 'ready') return;
      const remainSec = Math.ceil(
        getVerifyCodeCooldownRemaining(phoneOrEmail || '') / 1000,
      );
      if (remainSec > 0) {
        handleCount(remainSec);
        releaseResendBusy();
        return;
      }
      triggerCaptchaPopup();
    } else {
      //不需要阿里云验证码，直接执行登录/验证码逻辑
      handlerSuccess();
    }
  };

  const handleReadyChange = (ready: boolean) => {
    captchaState.current = ready ? 'ready' : 'waiting';
    if (!ready) return;
    if (resendBusyRef.current) {
      handleSendCodeInit();
      return;
    }
    if (!needAliyunCaptcha || !isVerifyCodePageReload()) return;
    if (getVerifyCodeCooldownRemaining(phoneOrEmail || '') > 0) return;
    if (!needImageCaptcha) handleSendCodeInit();
  };

  const canResend = () =>
    countDown <= 0 &&
    !resendBusyRef.current &&
    !sendLoading &&
    !loginPendingRef.current;
  const startResend = () => {
    if (!canResend()) return;
    const imageCaptcha = resendCaptcha.take();
    if (!imageCaptcha) return;
    initialCaptchaUsedRef.current = true;
    pendingCaptchaRef.current = imageCaptcha;
    acquireResendBusy();
    handleSendCodeInit();
  };

  const { refreshingConfig, refreshIfStale } = useLoginConfigRefresh(
    resendCaptcha.inputProps.ref,
    startResend,
  );

  const handleClickReSendCode = () => {
    if (canResend() && !refreshIfStale()) startResend();
  };

  const handleEnter = useCallback(
    (e: KeyboardEvent): void => {
      if (e.keyCode === 13 || e.which === 13) {
        if (codeString?.length !== VERIFICATION_CODE_LEN || sendLoading) {
          return;
        }
        // 重复回车由提交锁（loginPendingRef）挡住
        handleVerify();
      }
    },
    [codeString, sendLoading, handleVerify],
  );

  useEffect(() => {
    window.addEventListener('keyup', handleEnter);
    return () => {
      window.removeEventListener('keyup', handleEnter);
    };
  }, [handleEnter]);

  // 卸载清理重发锁的超时句柄，避免泄漏后在已卸载组件上置状态
  useEffect(() => {
    return () => {
      if (resendBusyTimerRef.current !== null) {
        window.clearTimeout(resendBusyTimerRef.current);
        resendBusyTimerRef.current = null;
      }
      if (captchaDelayTimerRef.current !== null) {
        window.clearTimeout(captchaDelayTimerRef.current);
        captchaDelayTimerRef.current = null;
      }
    };
  }, []);

  return (
    <BasicLayout>
      <div className={cx(styles.container)}>
        <div className={cx(styles.inner, 'flex', 'flex-col', 'items-center')}>
          <div className={cx(styles.back)}>
            <Button
              color="default"
              variant="filled"
              shape="circle"
              icon={<SvgIcon name="icons-nav-backward" />}
              onClick={() =>
                replaceLoginStep(history, 'login', searchParams.get('redirect'))
              }
            />
          </div>
          <h3>
            {phoneOrEmail?.includes('@')
              ? dict('PC.Pages.VerifyCode.inputEmailCode')
              : dict('PC.Pages.VerifyCode.inputSmsCode')}
          </h3>
          <p>
            {dict(
              'PC.Pages.VerifyCode.codeSentTo',
              phoneOrEmail?.includes('@')
                ? dict('PC.Pages.VerifyCode.yourEmail')
                : dict('PC.Pages.VerifyCode.yourPhone'),
              `${!phoneOrEmail?.includes('@') ? areaCode : ''} ${phoneOrEmail}`,
            )}
          </p>
          <div className={cx(styles['code-container'])}>
            {codes.map((code, index) => {
              return (
                <span
                  onClick={handleClick}
                  key={index}
                  className={cx(
                    styles['code-item'],
                    codeIndex === index && !code ? styles.active : null,
                    errorString ? styles.error : null,
                  )}
                >
                  {code}
                </span>
              );
            })}
          </div>
          {/* 提交后即时反馈（NW-124）：登录全程显示「正在登录」；验证码失效时显示引导文案 */}
          {(loginPending || errorString) && (
            <div
              className={cx(
                styles['status-line'],
                errorString && !loginPending ? styles['status-error'] : null,
              )}
            >
              {loginPending ? (
                <>
                  <Spin size="small" />
                  {dict('PC.Pages.VerifyCode.loggingIn')}
                </>
              ) : (
                errorString
              )}
            </div>
          )}
          <div className={cx(styles['count-down-container'])}>
            {countDown > 0 && (
              <span className={styles['count-down']}>
                {`${countDown}${dict('PC.Pages.VerifyCode.countdownSuffix')}`}
              </span>
            )}
            <span
              className={cx(
                styles['resend-btn'],
                countDown > 0 || refreshingConfig || resendBusy || sendLoading
                  ? null
                  : styles.active,
                'cursor-pointer',
              )}
              onClick={handleClickReSendCode}
            >
              {dict('PC.Pages.VerifyCode.resend')}
            </span>
          </div>
          {/* 重发需重新输入图形验证码（倒计时结束才显示，避免干扰输入短信码） */}
          {needImageCaptcha && countDown <= 0 && (
            <div className={cx(styles['resend-captcha'])}>
              <ImageCaptcha {...resendCaptcha.inputProps} />
            </div>
          )}
        </div>
        <Input
          ref={inputRef}
          onChange={handleChange}
          className={cx(styles.input)}
          autoComplete="off"
          value={codes.join('')}
        />
        <Button id="aliyun-captcha-sms" style={{ display: 'none' }} />
        <AliyunCaptcha
          config={tenantConfigInfo}
          onVerify={handleCaptchaVerify}
          onReadyChange={handleReadyChange}
          onInitError={() => {
            captchaState.current = 'failed';
            if (resendBusyRef.current) {
              releaseResendBusy();
              message.error(dict('PC.Pages.Login.captchaError'));
            }
          }}
          elementId="aliyun-captcha-sms"
          ref={captchaRef}
        />
      </div>
    </BasicLayout>
  );
};

export default VerifyCode;
