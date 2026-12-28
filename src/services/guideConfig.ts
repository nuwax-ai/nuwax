import type {
  GuideBizTypeEnum,
  GuideConfigCategory,
  GuideConfigCount,
  GuideConfigCreateParams,
  GuideConfigItem,
  GuideConfigQueryFilter,
  GuideConfigSortUpdateParams,
  GuideConfigUpdateParams,
} from '@/types/interfaces/guideConfig';
import type { Page, RequestResponse } from '@/types/interfaces/request';
import { request } from 'umi';

/** 分页查询引导配置 */
export async function apiGuideConfigPage(data: {
  current: number;
  pageSize: number;
  queryFilter: GuideConfigQueryFilter;
}): Promise<RequestResponse<Page<GuideConfigItem>>> {
  return request('/api/system/guide/config/page', {
    method: 'POST',
    data,
  });
}

/** 创建引导配置 */
export async function apiGuideConfigCreate(
  data: GuideConfigCreateParams,
): Promise<RequestResponse<GuideConfigItem>> {
  return request('/api/system/guide/config/create', {
    method: 'POST',
    data,
  });
}

/** 更新引导配置（排序也走此接口，只传 id + sort） */
export async function apiGuideConfigUpdate(
  data: GuideConfigUpdateParams,
): Promise<RequestResponse<GuideConfigItem>> {
  return request('/api/system/guide/config/update', {
    method: 'POST',
    data,
  });
}

/** 批量调整引导配置顺序 */
export async function apiGuideConfigUpdateSort(
  data: GuideConfigSortUpdateParams,
): Promise<RequestResponse<null>> {
  return request('/api/system/guide/config/update-sort', {
    method: 'POST',
    data,
  });
}

/** 启用 / 禁用引导配置 */
export async function apiGuideConfigUpdateStatus(data: {
  id: number;
  status: number;
}): Promise<RequestResponse<null>> {
  return request('/api/system/guide/config/updateStatus', {
    method: 'POST',
    data,
  });
}

/** 删除引导配置 */
export async function apiGuideConfigDelete(
  id: number,
): Promise<RequestResponse<null>> {
  return request(`/api/system/guide/config/delete/${id}`, {
    method: 'POST',
  });
}

/** 按业务类型统计引导配置条数 */
export async function apiGuideConfigCount(params?: {
  status?: number;
}): Promise<RequestResponse<GuideConfigCount[]>> {
  return request('/api/system/guide/config/count', {
    method: 'GET',
    params,
  });
}

/** 查询业务类型可用的分类 */
export async function apiGuideConfigCategoryList(
  bizType: GuideBizTypeEnum,
): Promise<RequestResponse<GuideConfigCategory[]>> {
  return request('/api/guide/config/category/list', {
    method: 'GET',
    params: { bizType },
  });
}
