import { SUCCESS_CODE } from '@/constants/codes.constants';
import type {
  SandboxPodResourcesRes,
  UserComputerDto,
} from '@/services/sandboxResources';
import {
  getMyComputers,
  getSandboxResources,
} from '@/services/sandboxResources';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface CloudComputerBannerItem extends UserComputerDto {
  resources: SandboxPodResourcesRes | null;
}

/** 我的电脑页只展示在线的云电脑，个人电脑和离线项排除 */
export const isOnlineGlobalComputer = (item: UserComputerDto): boolean =>
  item.scope === 'GLOBAL' && item.online === true;

/**
 * 我的电脑页的云电脑缓存。
 * 进入页面或再次点击「我的电脑」菜单时请求一次列表，只查第一台在线云电脑的资源。
 * 资源接口只查一次，失败或 CPU 为空都不补查。列表成功后结束 loading，资源回来后再补上用量。
 * @param refreshKey 路由 location，变化时重新查询
 * @param enabled 是否开启云电脑查询；关闭时不请求接口
 * @returns 列表、资源缓存和首台云电脑展示数据
 */
export const useCloudComputers = (refreshKey: unknown, enabled = true) => {
  const [loading, setLoading] = useState(enabled);
  const [ready, setReady] = useState(!enabled);
  const [computers, setComputers] = useState<UserComputerDto[]>([]);
  const [resourcesBySandboxId, setResourcesBySandboxId] = useState<
    Record<number, SandboxPodResourcesRes>
  >({});
  const [resourcesLoading, setResourcesLoading] = useState(false);
  const resourceSeqRef = useRef<Record<number, number>>({});

  useEffect(() => {
    // 开关关闭时跳过 my-computers 和 resources，避免进入我的电脑仍发云电脑请求
    if (!enabled) {
      setLoading(false);
      setReady(true);
      setComputers([]);
      setResourcesBySandboxId({});
      setResourcesLoading(false);
      return;
    }

    let active = true;

    const loadResources = async (sandboxId: number) => {
      const seq = (resourceSeqRef.current[sandboxId] || 0) + 1;
      resourceSeqRef.current[sandboxId] = seq;
      try {
        const res = await getSandboxResources({
          sandboxId,
          includeProcesses: false,
        });
        if (!active || resourceSeqRef.current[sandboxId] !== seq) return;
        if (res.code === SUCCESS_CODE && res.data) {
          setResourcesBySandboxId((prev) => ({
            ...prev,
            [sandboxId]: res.data as SandboxPodResourcesRes,
          }));
        }
      } catch (error) {
        console.error('[myComputer] load cloud resources failed', error);
      } finally {
        if (active && resourceSeqRef.current[sandboxId] === seq) {
          setResourcesLoading(false);
        }
      }
    };

    const loadCloudComputers = async () => {
      setLoading(true);
      setReady(false);
      setResourcesBySandboxId({});
      setResourcesLoading(false);
      let firstSandboxId: number | null = null;
      try {
        const res = await getMyComputers();
        if (!active) return;
        if (res.code !== SUCCESS_CODE) {
          setComputers([]);
          return;
        }
        const cloudComputers = (res.data || []).filter(isOnlineGlobalComputer);
        setComputers(cloudComputers);
        firstSandboxId = cloudComputers[0]?.sandboxId ?? null;
      } catch (error) {
        if (active) {
          console.error('[myComputer] load cloud computers failed', error);
          setComputers([]);
        }
      } finally {
        if (active) {
          setLoading(false);
          setReady(true);
        }
      }
      if (!active || firstSandboxId === null) return;
      setResourcesLoading(true);
      await loadResources(firstSandboxId);
    };

    void loadCloudComputers();
    return () => {
      active = false;
    };
  }, [refreshKey, enabled]);

  const firstComputer = computers[0] || null;
  const bannerComputer: CloudComputerBannerItem | null = firstComputer
    ? {
        ...firstComputer,
        resources: resourcesBySandboxId[firstComputer.sandboxId] || null,
      }
    : null;

  /** 云电脑管理页补查到的资源写回缓存，避免来回切换时重复请求 */
  const rememberResources = useCallback(
    (sandboxId: number, resources: SandboxPodResourcesRes) => {
      setResourcesBySandboxId((prev) => ({ ...prev, [sandboxId]: resources }));
    },
    [],
  );

  return {
    loading,
    ready,
    computers,
    resourcesBySandboxId,
    resourcesLoading,
    bannerComputer,
    rememberResources,
  };
};
