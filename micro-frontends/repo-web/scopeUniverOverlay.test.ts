import { afterEach, describe, expect, it } from 'vitest';
import { scopeUniverOverlayRoot } from './overlay/src/lib/scopeUniverOverlay';

const flushMutations = () =>
  new Promise<void>((resolve) => {
    queueMicrotask(resolve);
  });

afterEach(() => {
  document.body.innerHTML = '';
});

describe('资料库表格弹层隔离', () => {
  it('只标记 Univer 弹层，不污染已有或后续创建的主站弹窗', async () => {
    const app = document.createElement('div');
    app.setAttribute('data-repo-app-scope', '');
    const sheet = document.createElement('div');
    app.append(sheet);
    const previousHostModal = document.createElement('div');
    previousHostModal.innerHTML = '<div class="ant-modal-root"></div>';
    document.body.append(app, previousHostModal);

    const scope = scopeUniverOverlayRoot(sheet);
    const univerPortal = document.createElement('div');
    univerPortal.style.minHeight = '7px';
    univerPortal.style.background = 'red';
    const hostModal = document.createElement('div');
    document.body.append(univerPortal, hostModal);
    await flushMutations();
    expect(previousHostModal).not.toHaveAttribute('data-repo-app-scope');
    expect(hostModal).not.toHaveAttribute('data-repo-app-scope');
    expect(univerPortal).not.toHaveAttribute('data-repo-app-scope');

    const popup = document.createElement('section');
    popup.className = 'univer-popup';
    univerPortal.append(popup);
    hostModal.innerHTML =
      '<div class="ant-modal-root"><button>确认</button></div>';
    await flushMutations();
    expect(univerPortal).toHaveAttribute('data-repo-app-scope');
    expect(univerPortal.style.minHeight).toBe('0');
    expect(univerPortal.style.background).toBe('transparent');
    expect(hostModal).not.toHaveAttribute('data-repo-app-scope');
    expect(
      hostModal.querySelector('button')?.closest('[data-repo-app-scope]'),
    ).toBeNull();

    scope.dispose();
    expect(univerPortal).not.toHaveAttribute('data-repo-app-scope');
    expect(univerPortal.style.minHeight).toBe('7px');
    expect(univerPortal.style.background).toBe('red');
  });

  it('识别监听前已创建的弹层，独立运行时不修改页面', () => {
    const app = document.createElement('div');
    const sheet = document.createElement('div');
    app.append(sheet);
    const portal = document.createElement('div');
    portal.innerHTML = '<section class="univer-popup"></section>';
    document.body.append(app, portal);
    scopeUniverOverlayRoot(sheet).dispose();
    expect(portal).not.toHaveAttribute('data-repo-app-scope');

    app.setAttribute('data-repo-app-scope', '');
    const scope = scopeUniverOverlayRoot(sheet);
    expect(portal).toHaveAttribute('data-repo-app-scope');
    scope.dispose();
    expect(portal).not.toHaveAttribute('data-repo-app-scope');
  });
});
