import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const page = readFileSync('public/static/aliyun-captcha.html', 'utf8');
async function openPage(round: string, mini = false) {
  const send = vi.fn();
  const later: (() => void)[] = [];
  let accept!: (value: string) => void;
  const window = {
    location: { search: '?captchaPrefix=p&captchaSceneId=s' + round },
    initAliyunCaptcha: (opts: { success: typeof accept }) => {
      accept = opts.success;
    },
    wx: { miniProgram: { postMessage: send, navigateBack: vi.fn() } },
    uni: {} as { webView?: { postMessage: typeof send } },
  };
  const context = {
    window,
    URLSearchParams,
    navigator: { userAgent: mini ? 'miniProgram' : 'iPhone' },
    document: { readyState: 'complete', getElementById: () => ({ style: {} }) },
    setTimeout: (fn: () => void) => later.push(fn),
  };
  for (const [, script] of page.matchAll(
    /<script[^>]*>([\s\S]*?)<\/script>/g,
  )) {
    if (script.trim()) runInNewContext(script, context);
  }
  await Promise.resolve();
  return { window, accept, send, later };
}

describe('App 滑块消息', () => {
  it('桥延迟就绪时仍回传初始化时的轮次，成功只通知一次', async () => {
    const { window, accept, send, later } = await openPage(
      '&captchaRound=1234-1',
    );
    accept('first');
    window.location.search = '?captchaRound=1234-2';
    window.uni.webView = { postMessage: send };
    later[0]();
    accept('second');
    expect(send.mock.calls).toEqual([
      [{ data: { captchaVerifyParam: 'first', captchaRound: '1234-1' } }],
    ]);
  });

  it('旧 App 保持原消息格式，小程序仍走微信桥', async () => {
    const app = await openPage('&t=1');
    app.window.uni.webView = { postMessage: app.send };
    app.accept('app');
    expect(app.send).toHaveBeenCalledWith({
      data: { captchaVerifyParam: 'app' },
    });
    const wechat = await openPage('&captchaRound=1234-1', true);
    wechat.accept('wx');
    expect(wechat.send).toHaveBeenCalledWith({ data: 'wx' });
    expect(wechat.window.wx.miniProgram.navigateBack).toHaveBeenCalledOnce();
  });
});
