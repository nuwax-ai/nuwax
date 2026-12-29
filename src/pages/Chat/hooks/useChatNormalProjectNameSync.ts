import { SUCCESS_CODE } from '@/constants/codes.constants';
import {
  apiNormalProjectGetById,
  apiNormalProjectUpdate,
} from '@/services/userProjectApp';
import { AgentComponentTypeEnum } from '@/types/enums/agent';
import type { ConversationInfo } from '@/types/interfaces/conversationInfo';
import type { RequestResponse } from '@/types/interfaces/request';
import type { UserNormalProjectInfo } from '@/types/interfaces/userProject';
import { emitProjectChanged } from '@/utils/directorySyncEvents';
import { fetchGeneratedMetadata } from '@/utils/generatedMetadata';
import {
  isProjectNameDefined,
  resolveProjectNameFromWorkspacePath,
} from '@/utils/workspaceProjectName';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRequest } from 'umi';

export interface UseChatNormalProjectNameSyncOptions {
  /** 当前会话详情 */
  conversationInfo?: ConversationInfo | null;
  /** 创建跳转携带的首条 Prompt，用于 generate-info */
  prompt?: string;
  /** 会话实例创建时的导航动作，避免常驻页读取之后其他页面的动作。 */
  navigationAction?: string;
}

/** umi useRequest 默认解包 data；少数路径仍可能拿到完整响应。 */
const pickNormalProjectInfo = (
  result?: UserNormalProjectInfo | RequestResponse<UserNormalProjectInfo>,
): UserNormalProjectInfo | undefined => {
  if (!result) {
    return undefined;
  }
  if ('projectId' in result && result.projectId) {
    return result;
  }
  if ('data' in result) {
    return result.data;
  }
  return undefined;
};

/**
 * 常规项目会话在 Chat 宿主下的项目命名。
 *
 * - 会话绑定了个人电脑自定义目录时，用文件夹名作为项目名；
 * - 未选目录且 nameDefined 未置位时，仍用 Prompt 调 generate-info 补全名称/图标/描述；
 * - 用户已改过名则不再覆盖。会话标题自动命名不在本 hook 处理。
 */
export const useChatNormalProjectNameSync = ({
  conversationInfo,
  prompt,
  navigationAction,
}: UseChatNormalProjectNameSyncOptions): void => {
  const normalProjectId = useMemo(() => {
    if (
      !conversationInfo?.id ||
      conversationInfo.devTargetType !== AgentComponentTypeEnum.NormalProject ||
      !conversationInfo.devTargetId
    ) {
      return undefined;
    }
    const parsed = Number(conversationInfo.devTargetId);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  }, [conversationInfo]);

  // 常规项目详情
  const [normalProjectInfo, setNormalProjectInfo] =
    useState<UserNormalProjectInfo | null>(null);
  // 常规项目详情是否已获取
  const [normalProjectInfoFetched, setNormalProjectInfoFetched] =
    useState(false);

  // 按ID查询常规项目详情
  const { run: runGetNormalProjectInfo } = useRequest(apiNormalProjectGetById, {
    manual: true,
    onSuccess: (
      result: UserNormalProjectInfo | RequestResponse<UserNormalProjectInfo>,
    ) => {
      setNormalProjectInfo(pickNormalProjectInfo(result) ?? null);
      setNormalProjectInfoFetched(true);
    },
    onError: () => {
      setNormalProjectInfoFetched(true);
    },
  });

  useEffect(() => {
    if (!normalProjectId) {
      setNormalProjectInfo(null);
      setNormalProjectInfoFetched(false);
      return;
    }
    setNormalProjectInfoFetched(false);
    runGetNormalProjectInfo(normalProjectId);
  }, [normalProjectId, runGetNormalProjectInfo]);

  const metadataSyncRef = useRef<number | null>(null);

  useEffect(() => {
    // 重置元数据同步状态
    metadataSyncRef.current = null;
  }, [normalProjectId, conversationInfo?.id]);

  const workspaceFolderName = useMemo(
    () =>
      resolveProjectNameFromWorkspacePath(
        conversationInfo?.fileWorkspacePath ||
          conversationInfo?.workspacePath ||
          normalProjectInfo?.fileWorkspacePath ||
          normalProjectInfo?.workspacePath,
      ),
    [
      conversationInfo?.fileWorkspacePath,
      conversationInfo?.workspacePath,
      normalProjectInfo?.fileWorkspacePath,
      normalProjectInfo?.workspacePath,
    ],
  );

  useEffect(() => {
    if (
      !normalProjectId ||
      !normalProjectInfoFetched ||
      !conversationInfo?.id ||
      !workspaceFolderName ||
      isProjectNameDefined(normalProjectInfo?.nameDefined) ||
      normalProjectInfo?.name === workspaceFolderName
    ) {
      return;
    }

    if (metadataSyncRef.current === normalProjectId) {
      return;
    }
    metadataSyncRef.current = normalProjectId;

    const syncFolderName = async () => {
      try {
        const result = await apiNormalProjectUpdate({
          id: normalProjectId,
          name: workspaceFolderName,
        });

        if (result?.code !== SUCCESS_CODE) {
          metadataSyncRef.current = null;
          return;
        }

        emitProjectChanged({
          operation: 'updated',
          project: {
            projectId: String(normalProjectId),
            projectType: AgentComponentTypeEnum.NormalProject,
            ...(conversationInfo.devSpaceId
              ? { spaceId: String(conversationInfo.devSpaceId) }
              : {}),
          },
          patch: {
            name: workspaceFolderName,
          },
          origin: 'chat',
          reason: 'auto-metadata',
        });
        runGetNormalProjectInfo(normalProjectId);
      } catch (error) {
        metadataSyncRef.current = null;
        console.error(
          'Failed to sync normal project name from workspace folder:',
          error,
        );
      }
    };

    void syncFolderName();
  }, [
    conversationInfo?.devSpaceId,
    conversationInfo?.id,
    normalProjectId,
    normalProjectInfo?.name,
    normalProjectInfo?.nameDefined,
    normalProjectInfoFetched,
    runGetNormalProjectInfo,
    workspaceFolderName,
  ]);

  useEffect(() => {
    if (
      !normalProjectId ||
      !normalProjectInfoFetched ||
      isProjectNameDefined(normalProjectInfo?.nameDefined) ||
      !conversationInfo?.id ||
      // 已选工作目录时项目名固定为文件夹名，不再用 Prompt 生成项目名
      workspaceFolderName
    ) {
      return;
    }

    const trimmedPrompt = prompt?.trim();
    // 与 AppDevPro 一致：仅 Prompt 创建 PUSH 跳转时补全元数据
    if (navigationAction !== 'PUSH' || !trimmedPrompt) {
      return;
    }

    // 如果当前正在同步元数据，则直接返回
    if (metadataSyncRef.current === normalProjectId) {
      return;
    }
    // 设置当前正在同步元数据
    metadataSyncRef.current = normalProjectId;

    // 同步元数据
    const syncMetadata = async () => {
      try {
        const meta = await fetchGeneratedMetadata(trimmedPrompt);
        // 如果生成元数据失败，则重置元数据同步状态
        if (!meta) {
          metadataSyncRef.current = null;
          return;
        }

        // 更新常规项目详情
        const result = await apiNormalProjectUpdate({
          id: normalProjectId,
          name: meta.name?.trim() || undefined,
          description: meta.description?.trim() || undefined,
          icon: meta.iconUrl?.trim() || undefined,
        });

        if (result?.code !== SUCCESS_CODE) {
          metadataSyncRef.current = null;
          return;
        }

        // 触发项目变更事件
        emitProjectChanged({
          operation: 'updated',
          project: {
            projectId: String(normalProjectId),
            projectType: AgentComponentTypeEnum.NormalProject,
            ...(conversationInfo.devSpaceId
              ? { spaceId: String(conversationInfo.devSpaceId) }
              : {}),
          },
          patch: {
            name: meta.name?.trim() || undefined,
            description: meta.description?.trim() || undefined,
            icon: meta.iconUrl?.trim() || undefined,
          },
          origin: 'chat',
          reason: 'auto-metadata',
        });
        // 重新获取常规项目详情
        runGetNormalProjectInfo(normalProjectId);
      } catch (error) {
        // 重置元数据同步状态
        metadataSyncRef.current = null;
        console.error(
          'Failed to sync normal project metadata from chat:',
          error,
        );
      }
    };

    void syncMetadata();
  }, [
    conversationInfo?.devSpaceId,
    conversationInfo?.id,
    normalProjectId,
    normalProjectInfo?.nameDefined,
    normalProjectInfoFetched,
    prompt,
    navigationAction,
    runGetNormalProjectInfo,
    workspaceFolderName,
  ]);
};
