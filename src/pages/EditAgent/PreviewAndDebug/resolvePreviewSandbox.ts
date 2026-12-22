import { resolveAutoSelection } from '@/components/ChatInputHome/ComputerTypeSelector/resolveAutoSelection';
import type { ComputerOption } from '@/components/ChatInputHome/ComputerTypeSelector/types';
import { CLOUD_SANDBOX_ID } from '@/constants/workspaceDirPolicy.constants';
import {
  isRealAgentSandboxBinding,
  resolveEffectiveSandboxId,
} from '@/utils/effectiveSandbox';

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
