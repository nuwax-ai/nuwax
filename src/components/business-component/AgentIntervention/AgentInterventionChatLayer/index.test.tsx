import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import AgentInterventionChatLayer from './index';

// vitest 不会把 .less 当作 CSS modules 处理，mock 成 className 代理（同 tests/interventionDock 惯例）
vi.mock('./AgentInterventionChatLayer.less', () => ({
  default: new Proxy({}, { get: (_, key) => String(key) }),
}));

vi.mock('../McpAskQuestionCard', () => ({
  default: ({ interaction, keyboardShortcutsEnabled }: any) => (
    <div role="region" data-testid="ask-card">
      <input
        aria-label="问答输入"
        data-shortcuts={String(keyboardShortcutsEnabled)}
      />
      <button type="button">ask:{interaction.input.requestId}</button>
    </div>
  ),
}));
vi.mock('./DockPanel.less', () => ({
  default: new Proxy({}, { get: () => 'cls' }),
}));

vi.mock('@/services/i18nRuntime', () => ({
  getCurrentLang: () => 'zh-CN',
  dict: (key: string) => key,
  t: (key: string) =>
    ((
      {
        'PC.Components.AgentInterventionChatLayer.dialogLabel':
          '待处理的智能体请求',
        'PC.Components.AgentInterventionChatLayer.collapse': '收起',
        'PC.Components.AgentInterventionChatLayer.expand': '展开',
        'PC.Components.AgentInterventionChatLayer.pendingLabel':
          '待处理的智能体请求',
      } as Record<string, string>
    )[key] ?? key),
}));

vi.mock('../AcpPermissionCard', () => ({
  __esModule: true,
  default: ({ interaction, keyboardShortcutsEnabled }: any) => (
    <div>
      <input
        aria-label="测试输入"
        data-shortcuts={String(keyboardShortcutsEnabled)}
      />
      <button type="button">acp:{interaction.intervention.id}</button>
    </div>
  ),
}));

const createInteraction = (id: string, createdAt: number) => ({
  intervention: {
    id,
    createdAt,
    acp: {
      request: {
        toolCall: {
          toolCallId: `${id}-call`,
          rawInput: null,
        },
      },
    },
  },
  responseStatus: 'pending',
});

const createAsk = (id: string, triggeredAt: number) => ({
  toolCallId: `${id}-call`,
  triggeredAt,
  responseStatus: 'pending',
  input: {
    requestId: id,
    revision: 1,
    title: '测试',
    ui: { title: '测试', fields: [] },
  },
});

const renderWithOneIntervention = () =>
  render(
    <AgentInterventionChatLayer
      messageList={
        [
          {
            id: 'assistant-1',
            index: 1,
            acpPermissionInteractions: [createInteraction('itv-1', 100)],
          },
        ] as any
      }
      onRespondAcpPermission={vi.fn()}
      onRespondMcpAsk={vi.fn()}
    />,
  );

describe('AgentInterventionChatLayer', () => {
  it('renders nothing when no pending interventions', () => {
    const { container } = render(
      <AgentInterventionChatLayer
        messageList={[]}
        onRespondAcpPermission={vi.fn()}
        onRespondMcpAsk={vi.fn()}
      />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('shows stacked approvals and a remaining-count badge when more than two are pending', () => {
    render(
      <AgentInterventionChatLayer
        messageList={
          [
            {
              id: 'assistant-1',
              index: 1,
              acpPermissionInteractions: [createInteraction('itv-1', 100)],
            },
            {
              id: 'assistant-2',
              index: 2,
              acpPermissionInteractions: [createInteraction('itv-2', 200)],
            },
            {
              id: 'assistant-3',
              index: 3,
              acpPermissionInteractions: [createInteraction('itv-3', 300)],
            },
          ] as any
        }
        onRespondAcpPermission={vi.fn()}
        onRespondMcpAsk={vi.fn()}
      />,
    );

    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('acp:itv-1')).toBeInTheDocument();
    expect(screen.getByText('acp:itv-2')).toBeInTheDocument();
    expect(screen.getByText('acp:itv-3')).toBeInTheDocument();
  });

  it('有干预时渲染为模态对话框并自动聚焦卡片（aria 语义 + 焦点进入）', () => {
    renderWithOneIntervention();

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-label', '待处理的智能体请求');
    expect(screen.queryByRole('button', { name: '收起' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText('测试输入'));
  });

  it('Tab / Shift+Tab 在对话框内循环，不逃到底下被遮住的内容', () => {
    renderWithOneIntervention();

    const first = screen.getByLabelText('测试输入');
    const last = screen.getByText('acp:itv-1');
    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('干预消失后焦点还原到打开前的元素', () => {
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();

    const { unmount } = renderWithOneIntervention();
    expect(document.activeElement).toBe(screen.getByLabelText('测试输入'));

    unmount();
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });

  it('收起只压缩高度，卡片、输入和快捷键保持可用', () => {
    const onRespond = vi.fn();
    render(
      <AgentInterventionChatLayer
        messageList={
          [
            {
              id: 'a',
              index: 1,
              mcpAskInteractions: [
                createAsk('ask-1', 100),
                createAsk('ask-2', 200),
              ],
            },
          ] as any
        }
        onRespondAcpPermission={onRespond}
        onRespondMcpAsk={vi.fn()}
      />,
    );
    const input = screen.getAllByLabelText('问答输入')[0];
    expect(
      screen
        .getByRole('button', { name: '收起' })
        .querySelector('[data-icon="down"]'),
    ).toBeInTheDocument();
    fireEvent.change(input, { target: { value: '未提交的内容' } });
    fireEvent.click(screen.getByText('收起'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /展开/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(
      screen
        .getByRole('button', { name: /展开/ })
        .querySelector('[data-icon="up"]'),
    ).toBeInTheDocument();
    expect(input).toBeVisible();
    expect(input).toHaveAttribute('data-shortcuts', 'true');
    expect(onRespond).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('展开'));
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    expect(input).toHaveValue('未提交的内容');
    expect(input).toHaveAttribute('data-shortcuts', 'true');
  });

  it('问答收起后切换到权限审批或另一条问答，不继承折叠状态', () => {
    const props = { onRespondAcpPermission: vi.fn(), onRespondMcpAsk: vi.fn() };
    const messages = (asks: any[], approvals: any[]) =>
      [
        {
          id: 'a',
          index: 1,
          mcpAskInteractions: asks,
          acpPermissionInteractions: approvals,
        },
      ] as any;
    const { rerender } = render(
      <AgentInterventionChatLayer
        {...props}
        messageList={messages(
          [createAsk('ask-1', 100), createAsk('ask-2', 300)],
          [createInteraction('itv-1', 200)],
        )}
      />,
    );
    fireEvent.click(screen.getByText('收起'));
    expect(screen.getByRole('dialog')).toHaveClass('collapsed');
    rerender(
      <AgentInterventionChatLayer
        {...props}
        messageList={messages(
          [createAsk('ask-2', 300)],
          [createInteraction('itv-1', 200)],
        )}
      />,
    );
    expect(screen.queryByRole('button', { name: '展开' })).toBeNull();
    expect(screen.queryByRole('button', { name: '收起' })).toBeNull();
    expect(screen.getByRole('dialog')).not.toHaveClass('collapsed');
    rerender(
      <AgentInterventionChatLayer
        {...props}
        messageList={messages([createAsk('ask-2', 300)], [])}
      />,
    );
    expect(screen.getByRole('button', { name: '收起' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByRole('dialog')).not.toHaveClass('collapsed');
  });

  it('输入框变高使收起不再节省空间时，恢复展开并隐藏按钮', () => {
    let inputHeight = 100;
    let resize: (() => void) | undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resize = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ height: 250 } as DOMRect);
    const heightSpy = vi
      .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
      .mockImplementation(() => inputHeight);
    const inputRef = React.createRef<HTMLDivElement>();
    try {
      render(
        <>
          <div ref={inputRef} />
          <AgentInterventionChatLayer
            chatInputContainerRef={inputRef}
            messageList={
              [
                {
                  id: 'a',
                  index: 1,
                  mcpAskInteractions: [createAsk('ask-1', 100)],
                },
              ] as any
            }
            onRespondAcpPermission={vi.fn()}
            onRespondMcpAsk={vi.fn()}
          />
        </>,
      );
      fireEvent.click(screen.getByText('收起'));
      expect(screen.getByRole('dialog')).toHaveClass('collapsed');
      inputHeight = 200;
      act(() => resize?.());
      expect(screen.queryByRole('button', { name: '展开' })).toBeNull();
      expect(screen.getByRole('dialog')).not.toHaveClass('collapsed');
      inputHeight = 100;
      act(() => resize?.());
      expect(screen.getByRole('button', { name: '收起' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
    } finally {
      rectSpy.mockRestore();
      heightSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
