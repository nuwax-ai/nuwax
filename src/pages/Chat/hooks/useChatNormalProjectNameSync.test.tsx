/**
 * 首页日常办公选个人电脑目录后，隐式常规项目应用文件夹名命名；
 * 会话标题仍由原自动命名链路处理，本 hook 不得改会话。
 */
import type { ConversationInfo } from '@/types/interfaces/conversationInfo';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatNormalProjectNameSync } from './useChatNormalProjectNameSync';

const {
  mockGetById,
  mockUpdate,
  mockFetchGeneratedMetadata,
  mockEmitProjectChanged,
} = vi.hoisted(() => ({
  mockGetById: vi.fn(),
  mockUpdate: vi.fn(),
  mockFetchGeneratedMetadata: vi.fn(),
  mockEmitProjectChanged: vi.fn(),
}));

vi.mock('@/services/userProjectApp', () => ({
  apiNormalProjectGetById: (...args: unknown[]) => mockGetById(...args),
  apiNormalProjectUpdate: (...args: unknown[]) => mockUpdate(...args),
}));

vi.mock('@/utils/generatedMetadata', () => ({
  fetchGeneratedMetadata: (...args: unknown[]) =>
    mockFetchGeneratedMetadata(...args),
}));

vi.mock('@/utils/directorySyncEvents', () => ({
  emitProjectChanged: (...args: unknown[]) => mockEmitProjectChanged(...args),
}));

vi.mock('umi', () => ({
  useRequest: (
    service: (...args: unknown[]) => Promise<unknown>,
    options?: {
      onSuccess?: (data: unknown) => void;
      onError?: () => void;
    },
  ) => ({
    run: async (...args: unknown[]) => {
      try {
        const result = (await service(...args)) as { data?: unknown };
        options?.onSuccess?.(result?.data ?? result);
      } catch {
        options?.onError?.();
      }
    },
  }),
}));

const unnamedProject = {
  projectId: 88,
  name: '未命名项目',
  nameDefined: false,
  fileWorkspacePath: '/Users/admin/code/tianxuan',
};

const conversation = (
  overrides: Partial<ConversationInfo> = {},
): ConversationInfo =>
  ({
    id: '1001',
    topic: 'uni-app-x 豆包风格',
    devTargetType: 'NormalProject',
    devTargetId: '88',
    devSpaceId: 7,
    fileWorkspacePath: '/Users/admin/code/tianxuan',
    ...overrides,
  } as ConversationInfo);

describe('useChatNormalProjectNameSync 工作目录命名', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetById.mockResolvedValue({
      code: '0000',
      data: unnamedProject,
    });
    mockUpdate.mockResolvedValue({
      code: '0000',
      data: { ...unnamedProject, name: 'tianxuan', nameDefined: true },
    });
    mockFetchGeneratedMetadata.mockResolvedValue({
      name: '豆包风格页面',
      description: 'desc',
      iconUrl: 'icon',
    });
  });

  it('已选工作目录时用文件夹名更新项目名，且不走 generate-info', async () => {
    renderHook(() =>
      useChatNormalProjectNameSync({
        conversationInfo: conversation(),
        prompt: '把页面改成豆包风格',
        navigationAction: 'PUSH',
      }),
    );

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith({
        id: 88,
        name: 'tianxuan',
      });
    });
    expect(mockFetchGeneratedMetadata).not.toHaveBeenCalled();
    expect(mockEmitProjectChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        patch: { name: 'tianxuan' },
        reason: 'auto-metadata',
      }),
    );
  });

  it('用户已命名时不覆盖项目名', async () => {
    mockGetById.mockResolvedValue({
      code: '0000',
      data: { ...unnamedProject, name: '我的项目', nameDefined: true },
    });

    renderHook(() =>
      useChatNormalProjectNameSync({
        conversationInfo: conversation(),
        prompt: '把页面改成豆包风格',
        navigationAction: 'PUSH',
      }),
    );

    await waitFor(() => {
      expect(mockGetById).toHaveBeenCalled();
    });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('未选工作目录时仍按 Prompt 生成项目名', async () => {
    mockGetById.mockResolvedValue({
      code: '0000',
      data: { ...unnamedProject, fileWorkspacePath: null },
    });

    renderHook(() =>
      useChatNormalProjectNameSync({
        conversationInfo: conversation({
          fileWorkspacePath: null,
          workspacePath: undefined,
        }),
        prompt: '把页面改成豆包风格',
        navigationAction: 'PUSH',
      }),
    );

    await waitFor(() => {
      expect(mockFetchGeneratedMetadata).toHaveBeenCalledWith(
        '把页面改成豆包风格',
      );
    });
    expect(mockUpdate).toHaveBeenCalledWith({
      id: 88,
      name: '豆包风格页面',
      description: 'desc',
      icon: 'icon',
    });
  });
});
