import { describe, expect, it } from 'vitest';
import { createMicroAppHostStore } from './store';

describe('伙伴后台生命周期', () => {
  it('后台启动不抢当前页面，打开和切走后复用实例，退出后重新创建', () => {
    const store = createMicroAppHostStore();
    store.activate({ name: 'nuwax-repo-web', path: '/repo/doc/1' });
    store.ensureBackground('nuwax-im-web', '/instant-message');
    const initial = store.getSnapshot();
    expect(initial.activeName).toBe('nuwax-repo-web');
    const background = initial.entries.find(
      (entry) => entry.name === 'nuwax-im-web',
    );
    expect(background).toBeDefined();
    store.ensureBackground('nuwax-im-web', '/instant-message');
    expect(store.getSnapshot()).toBe(initial);

    const active = store.activate({
      name: 'nuwax-im-web',
      path: '/instant-message',
    });
    expect(active.generation).toBe(background?.generation);
    store.deactivate('nuwax-im-web');
    expect(store.getSnapshot().entries).toContain(active);
    expect(store.getSnapshot().activeName).toBeNull();

    store.invalidateAll();
    expect(store.getSnapshot().entries).toEqual([]);
    store.ensureBackground('nuwax-im-web', '/instant-message');
    expect(store.getSnapshot().entries[0].generation).not.toBe(
      active.generation,
    );
  });
});
