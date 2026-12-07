import { afterEach, describe, expect, it } from 'vitest';
import {
  beginMessageRuntime,
  endMessageRuntime,
} from './overlay/src/hostRuntime';
import { prepareMessageMeetingStyles } from './overlay/src/meetingWindowStyles';

afterEach(() => {
  endMessageRuntime();
  document.body.replaceChildren();
});

describe('会议窗口样式适配', () => {
  it('从微应用容器复制样式并设置作用域，不复制其他应用样式', () => {
    const container = document.createElement('div');
    container.innerHTML =
      '<qiankun-head><style>[data-message-app-scope] .call-layer { display: flex }</style><link rel="stylesheet" href="/message.css"></qiankun-head><div id="root"></div>';
    const other = document.createElement('style');
    other.textContent = '.unrelated { color: red }';
    document.body.append(container, other);
    beginMessageRuntime(container.querySelector('#root')!, { container }, true);

    const target = document.implementation.createHTMLDocument('会议');
    const root = target.createElement('div');
    target.body.append(root);
    prepareMessageMeetingStyles(target, root);

    expect(target.documentElement.style.minWidth).toBe('0');
    expect(root.hasAttribute('data-message-app-scope')).toBe(true);
    expect(target.head.querySelector('style')?.textContent).toContain(
      '.call-layer',
    );
    expect(target.head.querySelector('style')?.textContent).not.toContain(
      '.unrelated',
    );
    expect(target.head.querySelector('link')?.href).toBe(
      new URL('/message.css', document.baseURI).href,
    );
    prepareMessageMeetingStyles(target, root);
    expect(target.head.querySelectorAll('link')).toHaveLength(1);
  });

  it('卸载后不再复制旧实例的样式，独立页仍设置作用域', () => {
    const container = document.createElement('div');
    container.innerHTML = '<style>.old { display: none }</style><div></div>';
    beginMessageRuntime(container.querySelector('div')!, { container }, true);
    endMessageRuntime();
    beginMessageRuntime(document.createElement('div'), {}, false);
    const target = document.implementation.createHTMLDocument('会议');
    const root = target.createElement('div');
    prepareMessageMeetingStyles(target, root);
    expect(root.hasAttribute('data-message-app-scope')).toBe(true);
    expect(target.head.querySelector('style')).toBeNull();
  });
});
