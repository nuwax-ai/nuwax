import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

export interface VirtualRowsRange {
  start: number;
  end: number;
}

export interface GetVirtualRowsRangeParams {
  itemCount: number;
  rowHeight: number;
  /** 列表容器顶部相对视口位置 */
  listTop: number;
  /** 可见视口顶部相对视口位置 */
  viewportTop: number;
  /** 可见视口底部相对视口位置 */
  viewportBottom: number;
  overscan?: number;
}

/**
 * 固定行高列表的可见行区间计算。
 * 返回 [start, end) 下标区间，供虚拟列表只挂载视口内及上下缓冲区行。
 */
export const getVirtualRowsRange = ({
  itemCount,
  rowHeight,
  listTop,
  viewportTop,
  viewportBottom,
  overscan = 8,
}: GetVirtualRowsRangeParams): VirtualRowsRange => {
  if (itemCount <= 0 || rowHeight <= 0) {
    return { start: 0, end: 0 };
  }
  const startPx = viewportTop - listTop;
  const endPx = viewportBottom - listTop;
  const start = Math.max(
    0,
    Math.floor(startPx / rowHeight) - Math.max(0, overscan),
  );
  const end = Math.min(
    itemCount,
    Math.ceil(Math.max(endPx, 0) / rowHeight) + Math.max(0, overscan),
  );
  return { start, end: Math.max(start, end) };
};

export interface UseVirtualRowsOptions {
  itemCount: number;
  /** 单行固定高度，需与样式保持一致 */
  rowHeight: number;
  /** 滚动容器 */
  scrollContainerRef: RefObject<HTMLElement | null>;
  /** 数据列表容器（用于计算列表相对滚动容器的位置） */
  listContainerRef: RefObject<HTMLElement | null>;
  /** 超过该行数才启用虚拟滚动，默认 80 */
  threshold?: number;
  /** 视口上下缓冲区行数，默认 8 */
  overscan?: number;
  /** 首次/尺寸未知时至少挂载的行数，默认 40 */
  initialVisibleRows?: number;
  /** 列表当前是否挂载（如加载中会卸载列表时传 false，挂载后重建监听） */
  active?: boolean;
}

/**
 * 通用固定行高虚拟列表切片 Hook。
 * 仅跟踪当前应挂载的行区间；总占位高度由调用方按 itemCount * rowHeight 设置。
 */
export const useVirtualRows = ({
  itemCount,
  rowHeight,
  scrollContainerRef,
  listContainerRef,
  threshold = 80,
  overscan = 8,
  initialVisibleRows = 40,
  active = true,
}: UseVirtualRowsOptions) => {
  const enabled = itemCount > threshold && rowHeight > 0;
  const shouldVirtualize = enabled && active;
  const [range, setRange] = useState<VirtualRowsRange>(() => ({
    start: 0,
    end: Math.min(itemCount, initialVisibleRows),
  }));
  const frameRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (!shouldVirtualize) return;
    const scrollContainer = scrollContainerRef.current;
    const listContainer = listContainerRef.current;
    if (!scrollContainer || !listContainer) return;

    let disposed = false;
    const update = () => {
      if (disposed) return;
      const containerRect = scrollContainer.getBoundingClientRect();
      const listRect = listContainer.getBoundingClientRect();
      const next = getVirtualRowsRange({
        itemCount,
        rowHeight,
        listTop: listRect.top,
        viewportTop: containerRect.top,
        viewportBottom: containerRect.bottom,
        overscan,
      });
      setRange((prev) =>
        prev.start === next.start && prev.end === next.end ? prev : next,
      );
    };

    const schedule = () => {
      if (
        frameRef.current !== null ||
        typeof requestAnimationFrame !== 'function'
      ) {
        if (typeof requestAnimationFrame !== 'function') update();
        return;
      }
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        update();
      });
    };

    update();
    scrollContainer.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(schedule);
    observer?.observe(scrollContainer);
    observer?.observe(listContainer);

    return () => {
      disposed = true;
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      scrollContainer.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer?.disconnect();
    };
  }, [
    shouldVirtualize,
    itemCount,
    rowHeight,
    scrollContainerRef,
    listContainerRef,
    overscan,
  ]);

  if (!enabled) {
    return {
      enabled: false,
      start: 0,
      end: itemCount,
    };
  }

  const start = Math.min(range.start, itemCount);
  const fallbackEnd = Math.min(itemCount, initialVisibleRows);
  const rawEnd = range.end > 0 ? range.end : fallbackEnd;
  const end = Math.min(Math.max(rawEnd, start), itemCount);
  return { enabled: true, start, end };
};
