/** 入口地址不带内容哈希，刷新主站时必须向服务端验证是否已有新版本。 */
export const createEntryFetch = (entry: string): typeof window.fetch => {
  const entryUrl = new URL(entry, window.location.href).href;

  return (input, init) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
        ? input.href
        : input.url;
    if (new URL(url, window.location.href).href === entryUrl) {
      return window.fetch(input, { ...init, cache: 'no-cache' });
    }
    return window.fetch(input, init);
  };
};
