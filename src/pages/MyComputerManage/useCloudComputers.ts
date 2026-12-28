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

/** CPU 首次查询常无基线，紧接着再查一次即可，不做定时轮询 */
const CPU_BASELINE_RETRY_MS = 800;

export interface CloudComputerBannerItem extends UserComputerDto {
  resources: SandboxPodResourcesRes | null;
}

/**
 * 我的电脑页的云电脑缓存。
 * 进入页面或再次点击「我的电脑」菜单时请求一次列表，只查第一台云电脑的资源。
 * 列表成功后结束 loading，资源回来后再补上用量。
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
    let timer: number | undefined;

    const loadResources = async (sandboxId: number) => {
      const seq = (resourceSeqRef.current[sandboxId] || 0) + 1;
      resourceSeqRef.current[sandboxId] = seq;
      try {
        const res = await getSandboxResources({
          sandboxId,
          includeProcesses: false,
        });
        if (!active || resourceSeqRef.current[sandboxId] !== seq) return null;
        if (res.code === SUCCESS_CODE && res.data) {
          setResourcesBySandboxId((prev) => {
            const previous = prev[sandboxId];
            const next = res.data as SandboxPodResourcesRes;
            // CPU 首次查询常无基线；补查的空值不能盖掉已经拿到的占用率
            if (
              next.containerCpuPercent === null &&
              previous?.containerCpuPercent !== null &&
              previous?.containerCpuPercent !== undefined
            ) {
              return {
                ...prev,
                [sandboxId]: {
                  ...next,
                  containerCpuPercent: previous.containerCpuPercent,
                },
              };
            }
            return { ...prev, [sandboxId]: next };
          });
          return res.data.containerCpuPercent ?? null;
        }
        return null;
      } catch (error) {
        console.error('[myComputer] load cloud resources failed', error);
        return null;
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
        const cloudComputers = (res.data || []).filter(
          (item) => item.scope === 'GLOBAL',
        );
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
      const cpuPercent = await loadResources(firstSandboxId);
      if (!active || cpuPercent !== null) return;
      // 仅补一次 CPU 基线，不开启周期轮询
      timer = window.setTimeout(() => {
        void loadResources(firstSandboxId);
      }, CPU_BASELINE_RETRY_MS);
    };

    void loadCloudComputers();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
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
