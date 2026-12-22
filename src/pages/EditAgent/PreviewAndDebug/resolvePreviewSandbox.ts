import { resolveAutoSelection } from '@/components/ChatInputHome/ComputerTypeSelector/resolveAutoSelection';
import type { ComputerOption } from '@/components/ChatInputHome/ComputerTypeSelector/types';
import { CLOUD_SANDBOX_ID } from '@/constants/workspaceDirPolicy.constants';
import { AssistantRoleEnum } from '@/types/enums/agent';
import type { MessageInfo } from '@/types/interfaces/conversationInfo';
import {
  isRealAgentSandboxBinding,
  resolveEffectiveSandboxId,
} from '@/utils/effectiveSandbox';

const CLOUD_NOT_CONFIGURED = 'Agent computer not configured';

/** 后端目前用业务错误文案表达云电脑未配置，限定精确匹配以免吞掉其他失败。 */
export function isCloudNotConfiguredError(error: unknown): boolean {
  if (typeof error === 'string') return error.trim() === CLOUD_NOT_CONFIGURED;
  if (!error || typeof error !== 'object') return false;
  const value = error as { message?: unknown; info?: { message?: unknown } };
  return isCloudNotConfiguredError(value.info?.message ?? value.message);
}

export function lastPreviewMessageHasCloudFailure(
  messages: MessageInfo[],
): boolean {
  const assistant = [...messages]
    .reverse()
    .find((item) => item.role === AssistantRoleEnum.ASSISTANT);
  return (
    assistant?.finalResult?.success === false &&
    isCloudNotConfiguredError(assistant.finalResult.error)
  );
}

/** 仅在未固定智能体、原目标为云端时，选择列表中在线的个人电脑。 */
export function resolvePreviewCloudRecovery({
  targetSandboxId,
  agentSandboxId,
  initialized,
  computers,
  agentId,
  agentSelectedMap,
}: {
  targetSandboxId: string;
  agentSandboxId?: string | number | null;
  initialized: boolean;
  computers: ComputerOption[];
  agentId?: number;
  agentSelectedMap: Record<string, string>;
}): string | undefined {
  if (
    targetSandboxId !== CLOUD_SANDBOX_ID ||
    isRealAgentSandboxBinding(agentSandboxId) ||
    !initialized
  )
    return undefined;
  const personal = computers.filter(
    (item) => item.id && item.id !== CLOUD_SANDBOX_ID,
  );
  return (
    resolveAutoSelection({
      strictAgentMemory: true,
      agentId,
      computerList: personal,
      agentSelectedMap,
    }).selectedId ?? undefined
  );
}

interface PreviewSandboxParams {
  selectedComputerId: string;
  agentSandboxId?: string | number | null;
  sessionSandboxId?: string | number | null;
  hasUserMessage: boolean;
  initialized: boolean;
  computers: ComputerOption[];
  agentId?: number;
  agentSelectedMap: Record<string, string>;
}

/** 仅在云电脑不存在时，为无绑定的新会话或刷子创建的新会话选择可用电脑。 */
export function resolvePreviewSandbox({
  selectedComputerId,
  agentSandboxId,
  sessionSandboxId,
  hasUserMessage,
  initialized,
  computers,
  agentId,
  agentSelectedMap,
}: PreviewSandboxParams) {
  const current =
    resolveEffectiveSandboxId({
      selectedComputerId,
      agentSandboxId,
      sandboxServerId: sessionSandboxId,
    }) || CLOUD_SANDBOX_ID;
  const hasAgentBinding = isRealAgentSandboxBinding(agentSandboxId);
  const hasPersonalSelection = isRealAgentSandboxBinding(selectedComputerId);
  const hasSessionBinding = isRealAgentSandboxBinding(sessionSandboxId);
  const hasCloud = computers.some(
    (computer) => computer.id === CLOUD_SANDBOX_ID,
  );
  const fallback =
    initialized &&
    !hasCloud &&
    !hasAgentBinding &&
    !hasPersonalSelection &&
    !hasSessionBinding
      ? resolveAutoSelection({
          strictAgentMemory: true,
          agentId,
          computerList: computers,
          agentSelectedMap,
        }).selectedId
      : null;

  // 已有消息的会话仍使用原绑定；刷子会创建新会话，可安全采用可用电脑。
  const active = fallback && !hasUserMessage ? fallback : current;
  const next =
    fallback ||
    resolveEffectiveSandboxId({
      selectedComputerId,
      agentSandboxId: hasAgentBinding ? agentSandboxId : undefined,
      sandboxServerId: hasSessionBinding ? sessionSandboxId : undefined,
    }) ||
    CLOUD_SANDBOX_ID;
  return { active, next };
}
