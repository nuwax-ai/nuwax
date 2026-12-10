import type {
  ConversationDisclosureMode,
  ConversationRendererPreset,
  ConversationRenderPreferencesV2,
} from '@/features/conversation/presentation-v2';
import {
  DEFAULT_V2_DISCLOSURE,
  DEFAULT_V2_PRESET,
  isDisclosureMode,
  isRendererPreset,
} from '@/features/conversation/presentation-v2';

export type ConversationRendererVersion = 'v1' | 'v2';

/** 发布默认值：V2 默认开启，URL 参数仅用于临时调试回退。 */
export const CONVERSATION_RENDERER_DEFAULT: ConversationRendererVersion = 'v2';

const URL_PARAM = 'conversationRenderer';
const PRESET_URL_PARAM = 'conversationPreset';
const DISCLOSURE_URL_PARAM = 'conversationDisclosure';

export const CONVERSATION_RENDERER_EVENT = 'conversation-renderer-v2-changed';
/** 桌面客户端注入配置后广播，已挂载的会话据此即时切换 */
export const CONVERSATION_HOST_CONFIG_EVENT = 'nuwax-host-config-changed';

/** 客户端（nuwax-client）通过 webview 注入的配置 */
interface HostConversationConfig {
  preset?: unknown;
  disclosure?: unknown;
}

const readHostConversationConfig = (): HostConversationConfig | undefined => {
  if (typeof window === 'undefined') return undefined;
  const host = (
    window as typeof window & {
      __NUWAX_HOST_CONFIG__?: { conversation?: HostConversationConfig };
    }
  ).__NUWAX_HOST_CONFIG__;
  return host?.conversation;
};

const LEGACY_DEBUG_STORAGE_KEYS = [
  'conversation_renderer_v2',
  'conversation_renderer_v2_preset',
  'conversation_renderer_v2_node_overrides',
  'conversation_renderer_v2_session_overrides',
  'conversation_density',
  'conversation_page_cache_capacity',
] as const;

const readUrlParam = (
  name: string,
  routeSearch?: string,
): string | undefined => {
  try {
    const match = (routeSearch ?? window.location.search).match(
      new RegExp(`[?&]${name}=([^&]*)`),
    );
    if (!match) return undefined;
    return decodeURIComponent(match[1]);
  } catch {
    return undefined;
  }
};

const readFromLocation = (
  routeSearch?: string,
): ConversationRendererVersion | undefined => {
  const value = readUrlParam(URL_PARAM, routeSearch);
  return value === 'v1' || value === 'v2' ? value : undefined;
};

export function resolveConversationRenderer(
  routeSearch?: string,
): ConversationRendererVersion {
  return readFromLocation(routeSearch) ?? CONVERSATION_RENDERER_DEFAULT;
}

/** 写入 URL 调试覆盖并广播，让已挂载的渲染 hook 即时切换。 */
export function setConversationRendererUrlOverride(
  value: ConversationRendererVersion,
): void {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set(URL_PARAM, value);
    window.history.replaceState(window.history.state, '', url);
  } catch {
    // URL/history 不可用时仅广播，渲染器回落到当前地址或 V2 默认值。
  }
  window.dispatchEvent(new CustomEvent(CONVERSATION_RENDERER_EVENT));
}

/**
 * V2 展示设置解析：URL 调试 > 客户端注入 > 构建默认。
 * 只决定 V2 的预设与折叠策略；V1 渲染线不消费该结果。
 */
export function resolveConversationDisplay(routeSearch?: string): {
  preset: ConversationRendererPreset;
  disclosure: ConversationDisclosureMode;
} {
  const host = readHostConversationConfig();
  const hostPresetRaw = host?.preset;
  const hostDisclosureRaw = host?.disclosure;
  const hostPreset = isRendererPreset(hostPresetRaw)
    ? hostPresetRaw
    : undefined;
  const hostDisclosure = isDisclosureMode(hostDisclosureRaw)
    ? hostDisclosureRaw
    : undefined;

  const urlPreset = readUrlParam(PRESET_URL_PARAM, routeSearch);
  const urlDisclosure = readUrlParam(DISCLOSURE_URL_PARAM, routeSearch);

  return {
    preset: isRendererPreset(urlPreset)
      ? urlPreset
      : hostPreset ?? DEFAULT_V2_PRESET,
    disclosure: isDisclosureMode(urlDisclosure)
      ? urlDisclosure
      : hostDisclosure ?? DEFAULT_V2_DISCLOSURE,
  };
}

/** V2 的运行展示设置；预设与折叠策略可由客户端注入或 URL 调试覆盖。 */
export function loadConversationRendererPreferences(
  routeSearch?: string,
): ConversationRenderPreferencesV2 {
  const { preset, disclosure } = resolveConversationDisplay(routeSearch);
  return { preset, nodeOverrides: {}, disclosure };
}

/** 清除旧调试面板写入的渲染、密度和缓存容量设置。 */
export function clearLegacyConversationDebugSettings(): void {
  try {
    LEGACY_DEBUG_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
  } catch {
    // ignore
  }
}
