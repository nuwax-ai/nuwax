/**
 * 连接器卡片分类文案字典
 * @description
 * 连接器列表接口的 category 存分类 key，卡片展示需按
 * /api/published/category/list 中 key=Connector 根节点的 children
 * 翻译为 label；字典缺失（历史自由文本分类）时回退原值。
 *
 * 仅团队空间维度需要单独拉取：该维度的页签字典由空间列表映射而来，
 * 不含内容分类；系统广场/已连接维度可直接复用页签字典。
 */

import { apiPublishedCategoryList } from '@/services/square';
import type { SquareCategoryInfo } from '@/types/interfaces/square';
import { useEffect, useState } from 'react';

const useConnectorCategoryLabels = (enabled: boolean) => {
  /** 分类 key → 展示文案 */
  const [labels, setLabels] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiPublishedCategoryList();
        if (cancelled) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        const connectorRoot = list.find((item) => item.key === 'Connector');
        const children: SquareCategoryInfo[] = connectorRoot?.children ?? [];
        setLabels(
          Object.fromEntries(
            children
              .filter((item) => Boolean(item?.key))
              .map((item) => [item.key, item.label || item.key]),
          ),
        );
      } catch {
        // 字典拉取失败不阻塞列表：卡片回退展示接口原值
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return labels;
};

export default useConnectorCategoryLabels;
