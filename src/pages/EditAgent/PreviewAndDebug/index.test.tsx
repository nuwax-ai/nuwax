import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PreviewAndDebug from './index';

const h = vi.hoisted(() => ({
  create: vi.fn(),
  send: vi.fn(),
  refresh: vi.fn(),
  selection: vi.fn(),
  runtimeSend: vi.fn(),
  runtimeEnabled: false,
  runtimeMessages: [] as any[],
  model: {} as Record<string, unknown>,
  computers: {} as Record<string, unknown>,
}));

vi.mock('umi', () => ({
  useLocation: () => ({ search: '' }),
  useModel: (name: string) =>
    name === 'conversationInfo'
      ? h.model
      : {
          pagePreviewData: null,
          hidePagePreview: vi.fn(),
          showPagePreview: vi.fn(),
        },
  useRequest: () => ({}),
}));
vi.mock('@/components/business-component', () => ({
  UnifiedChatSession: (props: any) => (
    <div>
      <output data-testid="computer">{props.selectedComputerId}</output>
      <button onClick={() => void props.onClear()}>清空</button>
      <button
        onClick={async () => {
          if (!props.beforeSend || (await props.beforeSend()))
            props.onSendMessage('hello');
        }}
      >
        发送
      </button>
    </div>
  ),
}));
vi.mock(
  '@/components/ChatInputHome/ComputerTypeSelector/useComputerList',
  () => ({
    useComputerList: () => h.computers,
  }),
);
vi.mock('@/hooks/useConversation', () => ({
  default: () => ({ runAsyncConversationCreate: h.create }),
}));
vi.mock('@/hooks/useMessageEventDelegate', () => ({ default: () => {} }));
vi.mock('@/hooks/useSelectedComponent', () => ({
  default: () => ({
    selectedComponentList: [],
    handleSelectComponent: vi.fn(),
    initSelectedComponentList: vi.fn(),
  }),
}));
vi.mock('@/pages/Chat/hooks/useAutoPreviewFile', () => ({
  useAutoPreviewFile: () => ({ handleAutoPreviewLastFile: vi.fn() }),
}));
vi.mock('@/features/conversation/react/useConversationRuntimeSession', () => ({
  useConversationRuntimeSession: () =>
    h.runtimeEnabled
      ? {
          conversationProps: { onSendMessage: h.runtimeSend },
          messageList: h.runtimeMessages,
        }
      : null,
}));
vi.mock('@/services/agentConfig', () => ({ apiAgentConfigInfo: vi.fn() }));
vi.mock('@/services/i18nRuntime', () => ({ dict: (key: string) => key }));
vi.mock('@/utils/common', () => ({ arraysContainSameItems: () => true }));
vi.mock('./PreviewAndDebugHeader', () => ({ default: () => null }));
vi.mock('./index.less', () => ({ default: {} }));

const noop = vi.fn();
const renderPreview = () =>
  render(
    <PreviewAndDebug
      agentId={7}
      agentConfigInfo={
        { id: 7, type: 'TaskAgent', name: '测试', devConversationId: 1 } as any
      }
      onAgentConfigInfo={noop}
      onPressDebug={noop}
      onChangeSelectedComputerId={h.selection}
    />,
  );

beforeEach(() => {
  vi.clearAllMocks();
  h.runtimeEnabled = false;
  h.runtimeMessages = [];
  const f = vi.fn();
  h.model = {
    conversationInfo: { id: 1, sandboxServerId: '-1', agent: {} },
    messageList: [],
    setMessageList: vi.fn(),
    resetInit: f,
    setIsLoadingOtherInterface: f,
    runAsync: vi.fn().mockResolvedValue({ data: {} }),
    setFinalResult: f,
    handleClearSideEffect: f,
    setIsMoreMessage: f,
    clearFilePanelInfo: f,
    setIsLoadingConversation: f,
    onMessageSend: h.send,
    closePreviewView: f,
    requiredNameList: [],
    manualComponents: [],
    refreshGitListRef: { current: null },
    messageViewRef: { current: null },
    allowAutoScrollRef: { current: true },
    scrollTimeoutRef: { current: null },
  };
  h.computers = {
    rawComputerList: [{ id: '435', name: '个人电脑' }],
    agentSelectedMap: {},
    initialized: true,
    refresh: h.refresh,
  };
  h.create.mockResolvedValue({ success: false });
});
afterEach(() => vi.clearAllMocks());

describe('预览默认电脑与刷子', () => {
  it('空会话使用可用个人电脑发送', async () => {
    renderPreview();
    await waitFor(() =>
      expect(screen.getByTestId('computer')).toHaveTextContent('435'),
    );
    await waitFor(() => expect(h.selection).toHaveBeenCalledWith('435'));
    fireEvent.click(screen.getByText('发送'));
    await waitFor(() =>
      expect(h.send).toHaveBeenCalledWith(
        expect.objectContaining({ id: 1, sandboxId: '435' }),
      ),
    );
  });

  it('历史消息锁定旧云会话时，刷子使用当前可用个人电脑创建新会话', async () => {
    h.model.messageList = [{ id: 'message-1', role: 'USER' }];
    renderPreview();
    await waitFor(() =>
      expect(screen.getByTestId('computer')).toHaveTextContent('-1'),
    );
    expect(h.selection).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('清空'));
    await waitFor(() =>
      expect(h.create).toHaveBeenCalledWith(
        expect.objectContaining({ agentId: 7, devMode: true, sandboxId: 435 }),
      ),
    );
  });

  it('电脑列表尚未就绪时不发消息或创建云会话，允许刷新重试', async () => {
    h.computers.initialized = false;
    h.computers.rawComputerList = [];
    renderPreview();
    fireEvent.click(screen.getByText('发送'));
    fireEvent.click(screen.getByText('清空'));
    await waitFor(() => expect(h.refresh).toHaveBeenCalled());
    expect(h.send).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
  });

  it('V2 发送后列表发生变化时保留当前会话电脑，刷子仍可切到个人电脑', async () => {
    h.runtimeEnabled = true;
    h.computers.rawComputerList = [{ id: '-1', name: '云电脑' }];
    const view = renderPreview();
    await waitFor(() =>
      expect(screen.getByTestId('computer')).toHaveTextContent('-1'),
    );
    fireEvent.click(screen.getByText('发送'));
    await waitFor(() => expect(h.runtimeSend).toHaveBeenCalledWith('hello'));

    h.computers.rawComputerList = [{ id: '435', name: '个人电脑' }];
    view.rerender(
      <PreviewAndDebug
        agentId={7}
        agentConfigInfo={
          {
            id: 7,
            type: 'TaskAgent',
            name: '测试',
            devConversationId: 1,
          } as any
        }
        onAgentConfigInfo={noop}
        onPressDebug={noop}
        onChangeSelectedComputerId={h.selection}
      />,
    );
    expect(screen.getByTestId('computer')).toHaveTextContent('-1');
    fireEvent.click(screen.getByText('清空'));
    await waitFor(() =>
      expect(h.create).toHaveBeenCalledWith(
        expect.objectContaining({ sandboxId: 435 }),
      ),
    );
  });

  it('云端选项存在但后端未配置时，刷子直接用在线个人电脑创建', async () => {
    h.runtimeEnabled = true;
    h.runtimeMessages = [
      { role: 'USER', text: '你好' },
      {
        role: 'ASSISTANT',
        finalResult: { success: false, error: 'Agent computer not configured' },
      },
    ];
    h.computers.rawComputerList = [
      { id: '-1', name: '云电脑' },
      { id: '403', name: '在线个人电脑' },
    ];
    renderPreview();
    await waitFor(() =>
      expect(screen.getByTestId('computer')).toHaveTextContent('-1'),
    );
    fireEvent.click(screen.getByText('清空'));
    await waitFor(() =>
      expect(h.create).toHaveBeenCalledWith(
        expect.objectContaining({ agentId: 7, sandboxId: 403 }),
      ),
    );
  });

  it('云端未配置且有可用个人电脑时重试创建', async () => {
    h.runtimeEnabled = true;
    h.computers.rawComputerList = [
      { id: '-1', name: '云电脑' },
      { id: '403', name: '在线个人电脑' },
    ];
    h.create
      .mockRejectedValueOnce({
        info: { message: 'Agent computer not configured' },
      })
      .mockResolvedValueOnce({ success: false });
    renderPreview();
    fireEvent.click(screen.getByText('清空'));
    await waitFor(() => expect(h.create).toHaveBeenCalledTimes(2));
    expect(h.create.mock.calls.map(([params]) => params.sandboxId)).toEqual([
      -1, 403,
    ]);
  });

  it('其他创建错误不重试、不清理旧会话', async () => {
    h.runtimeEnabled = true;
    h.computers.rawComputerList = [
      { id: '-1', name: '云电脑' },
      { id: '403', name: '在线个人电脑' },
    ];
    h.create.mockRejectedValueOnce({ info: { message: '无权限' } });
    renderPreview();
    fireEvent.click(screen.getByText('清空'));
    await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
    expect(h.create.mock.calls[0][0].sandboxId).toBe(-1);
    expect(h.model.setMessageList).not.toHaveBeenCalled();
  });

  it('返回失败信封时也可恢复，并同步新的电脑选择', async () => {
    h.runtimeEnabled = true;
    h.computers.rawComputerList = [
      { id: '-1', name: '云电脑' },
      { id: '403', name: '在线个人电脑' },
    ];
    h.create
      .mockResolvedValueOnce({
        success: false,
        message: 'Agent computer not configured',
      })
      .mockResolvedValueOnce({ success: true, data: { id: 2, agent: {} } });
    renderPreview();
    fireEvent.click(screen.getByText('清空'));
    await waitFor(() => expect(h.selection).toHaveBeenCalledWith('403'));
    expect(h.create.mock.calls.map(([params]) => params.sandboxId)).toEqual([
      -1, 403,
    ]);
  });
});
