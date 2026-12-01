import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AgentInterventionChatLayer from './index';

// vitest 不会把 .less 当作 CSS modules 处理，mock 成 className 代理（同 tests/interventionDock 惯例）
vi.mock('./AgentInterventionChatLayer.less', () => ({
  default: new Proxy({}, { get: () => 'cls' }),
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
    // 焦点自动进入第一个可聚焦元素（卡片按钮），而非留在遮罩外的页面
    expect(document.activeElement).toBe(screen.getByText('收起'));
  });

  it('Tab / Shift+Tab 在对话框内循环，不逃到底下被遮住的内容', () => {
    renderWithOneIntervention();

    const first = screen.getByText('收起');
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
    expect(document.activeElement).toBe(screen.getByText('收起'));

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
              acpPermissionInteractions: [
                createInteraction('itv-1', 100),
                createInteraction('itv-2', 200),
              ],
            },
          ] as any
        }
        onRespondAcpPermission={onRespond}
        onRespondMcpAsk={vi.fn()}
      />,
    );
    const input = screen.getAllByLabelText('测试输入')[0];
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
});
