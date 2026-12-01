/**
 * ProjectPanel 选中关系组件测试。
 *
 * 守卫「路由会话 → 项目分组」的三条核心行为契约：
 * - 命中项目子会话：所属项目自动展开 + 子行高亮（child-active/aria-current）
 * - 自动展开只随命中变化触发一次：用户随后手动折叠不会被强制弹回
 * - 反查结果上报（onActiveChildResolved）：命中传会话 id、未命中/无路由/归档项目传 null
 */
import { SUCCESS_CODE } from '@/constants/codes.constants';
import { COLLAPSED_PROJECT_KEYS_KEY } from '@/constants/homeLayout.constants';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EVENT_TYPE } from '@/constants/event.constants';
import { apiUserProjectPin } from '@/services/userProjectApp';
import { AgentComponentTypeEnum, TaskStatus } from '@/types/enums/agent';
import type { ConversationInfo } from '@/types/interfaces/conversationInfo';
import type { UserProjectTabItem } from '@/types/interfaces/userProject';
import {
  emitConversationChanged,
  emitProjectChanged,
} from '@/utils/directorySyncEvents';
import eventBus from '@/utils/eventBus';

// vi.hoisted：mock 工厂随静态 import 提前执行，引用的 spy 必须先于 import 初始化
const {
  pageQueryMock,
  conversationsMock,
  conversationUpdateMock,
  conversationDeleteMock,
  pinMock,
  conversationDetailMock,
  conversationListMock,
} = vi.hoisted(() => ({
  pageQueryMock: vi.fn(),
  conversationsMock: vi.fn(),
  conversationUpdateMock: vi.fn(),
  conversationDeleteMock: vi.fn(),
  pinMock: vi.fn(),
  conversationDetailMock: vi.fn(),
  conversationListMock: vi.fn(),
}));

// 可变路由参数：默认无 spaceId（/home）；个别用例改写验证「空间路由下也不传 spaceId」
const { routeParams, historyPush } = vi.hoisted(() => ({
  routeParams: { params: {} as Record<string, string | undefined> },
  historyPush: vi.fn(),
}));

vi.mock('umi', () => ({
  useParams: () => routeParams.params,
  history: { push: historyPush },
}));

vi.mock('@/services/userProjectApp', () => ({
  apiUserProjectPageQuery: pageQueryMock,
  apiUserProjectConversations: conversationsMock,
  apiUserProjectPin: vi.fn(),
  apiUserProjectArchive: vi.fn(),
  apiUserProjectCollect: vi.fn(),
  apiUserProjectUnCollect: vi.fn(),
  apiNormalProjectDelete: vi.fn(),
  apiNormalProjectUpdate: vi.fn(),
  apiUserAppDelete: vi.fn(),
  apiUserAppUpdate: vi.fn(),
}));

vi.mock('@/services/agentConfig', () => ({
  apiAgentConversationUpdate: conversationUpdateMock,
  apiAgentConversationDelete: conversationDeleteMock,
  apiAgentConversation: conversationDetailMock,
  apiAgentConversationList: conversationListMock,
}));

vi.mock('@/hooks/useHomePinnedProjectHandoff', () => ({
  default: () => ({ pin: pinMock }),
}));

vi.mock('@/services/i18nRuntime', () => ({
  dict: (key: string) => key,
  getCurrentLang: () => 'zh-CN',
}));

// vitest 下 plain .less 非 CSS Modules、默认导出 undefined（仓内既有坑）；
// 回显 key 本身，保住 [class*="child-active"] 这类按字面类名的断言
vi.mock('./index.less', () => ({
  default: new Proxy({}, { get: (_, key) => String(key) }),
}));
vi.mock('../ConversationStatusMark/index.less', () => ({
  default: new Proxy({}, { get: (_, key) => String(key) }),
}));

// SvgIcon 自身 less 同病（xagi-svg-icon 取值炸），断言不涉及图标、整体替身
vi.mock('@/components/base/SvgIcon', () => ({
  default: () => null,
}));

import ProjectPanel, { type ProjectPanelHandle } from './index';

const buildConversation = (id: number, topic = `会话${id}`) =>
  ({
    id,
    topic,
    modified: '2026-09-12T06:00:00.000+00:00',
  } as unknown as ConversationInfo);

const buildRecord = (
  overrides: Partial<UserProjectTabItem> = {},
): UserProjectTabItem => ({
  projectId: 1,
  spaceId: 100,
  projectType: AgentComponentTypeEnum.NormalProject,
  name: '项目一',
  modified: '2026-09-12 10:00:00',
  created: '2026-09-12 09:00:00',
  ...overrides,
});

/** 统一接口不随列表回包 conversations：records 只带项目行，子会话由
 * conversationsMock 按 projectId 回（懒加载链路） */
const defaultRecords = (): UserProjectTabItem[] => [
  buildRecord({
    projectId: 1,
    name: '项目一',
  }),
  buildRecord({
    projectId: 2,
    name: '项目二',
  }),
];

const defaultConversations = (): Record<number, ConversationInfo[]> => ({
  1: [buildConversation(11), buildConversation(12)],
  2: [buildConversation(21)],
});

const respondPage = (
  records: UserProjectTabItem[],
  conversations: Record<number, ConversationInfo[]> = {},
) => {
  pageQueryMock.mockResolvedValue({
    code: SUCCESS_CODE,
    data: { records, total: records.length },
  });
  conversationsMock.mockImplementation((projectId: number) =>
    Promise.resolve({
      code: SUCCESS_CODE,
      data: conversations[projectId] ?? [],
    }),
  );
};

/** 取项目行的子会话容器（hidden 属性驱动折叠态） */
const childrenContainerOf = (projectName: string) => {
  const row = screen.getByText(projectName).closest('[class*="row"]');
  expect(row).toBeTruthy();
  const project = row!.closest('[class*="project"]');
  return project!.querySelector<HTMLElement>('[class*="children"]');
};

const flush = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/** 多轮 rerender + flush：确认无 effect 依赖变化时折叠态稳定 */
async function actFlush(
  rerender: (ui: React.ReactElement) => void,
  rounds = 3,
) {
  for (let i = 0; i < rounds; i++) {
    rerender(<ProjectPanel compact activeConversationId={'11'} />);
    await act(async () => {
      await flush();
    });
  }
}

describe('ProjectPanel 选中关系', () => {
  beforeEach(() => {
    pageQueryMock.mockReset();
    conversationsMock.mockReset();
    conversationUpdateMock.mockReset();
    conversationDeleteMock.mockReset();
    pinMock.mockReset();
    conversationDetailMock.mockReset();
    // 切回核对探针默认回空列表（全部子会话「消失」→ 全量兜底），个别用例按需覆写
    conversationListMock.mockReset();
    conversationListMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: [],
    });
    // 路由参数复位为无 spaceId（/home）；空间路由用例自行改写
    routeParams.params = {};
    // 既有场景以旧版「默认展开」偏好为基线；默认收起场景单独覆盖。
    window.localStorage.clear();
    window.localStorage.setItem(COLLAPSED_PROJECT_KEYS_KEY, '[]');
  });

  it('无历史偏好时默认收起，手动展开后重新挂载保留状态', async () => {
    window.localStorage.removeItem(COLLAPSED_PROJECT_KEYS_KEY);
    respondPage(defaultRecords(), defaultConversations());
    const ref = createRef<ProjectPanelHandle>();
    const onAllExpandedChange = vi.fn();
    const first = render(
      <ProjectPanel
        ref={ref}
        compact
        onAllExpandedChange={onAllExpandedChange}
      />,
    );

    await screen.findByText('项目一');
    expect(childrenContainerOf('项目一')).toHaveAttribute('hidden');
    expect(childrenContainerOf('项目二')).toHaveAttribute('hidden');
    expect(onAllExpandedChange).toHaveBeenLastCalledWith(false);

    fireEvent.click(screen.getByText('项目一'));
    expect(childrenContainerOf('项目一')).not.toHaveAttribute('hidden');
    expect(childrenContainerOf('项目二')).toHaveAttribute('hidden');
    first.unmount();

    render(
      <ProjectPanel
        ref={ref}
        compact
        onAllExpandedChange={onAllExpandedChange}
      />,
    );
    await screen.findByText('项目一');
    expect(childrenContainerOf('项目一')).not.toHaveAttribute('hidden');
    expect(childrenContainerOf('项目二')).toHaveAttribute('hidden');

    act(() => ref.current?.toggleAll());
    expect(childrenContainerOf('项目二')).not.toHaveAttribute('hidden');
    expect(onAllExpandedChange).toHaveBeenLastCalledWith(true);
    act(() => ref.current?.toggleAll());
    expect(childrenContainerOf('项目一')).toHaveAttribute('hidden');
    expect(childrenContainerOf('项目二')).toHaveAttribute('hidden');
  });

  it('旧版收起记录在操作和重新挂载后仍保留原有展开状态', async () => {
    window.localStorage.setItem(
      COLLAPSED_PROJECT_KEYS_KEY,
      '["NormalProject:1","NormalProject:99"]',
    );
    respondPage(defaultRecords(), defaultConversations());
    const view = render(<ProjectPanel compact />);
    await screen.findByText('项目一');
    expect(childrenContainerOf('项目一')).toHaveAttribute('hidden');
    expect(childrenContainerOf('项目二')).not.toHaveAttribute('hidden');

    fireEvent.click(screen.getByText('项目一'));
    expect(
      JSON.parse(window.localStorage.getItem(COLLAPSED_PROJECT_KEYS_KEY)!),
    ).toContain('NormalProject:99');
    view.unmount();
    render(<ProjectPanel compact />);
    await screen.findByText('项目一');
    expect(childrenContainerOf('项目一')).not.toHaveAttribute('hidden');
    expect(childrenContainerOf('项目二')).not.toHaveAttribute('hidden');
  });

  it('单个项目和全部项目切换时上报可见项目的整体展开状态', async () => {
    respondPage(defaultRecords(), { 1: [], 2: [] });
    const ref = createRef<ProjectPanelHandle>();
    const onAllExpandedChange = vi.fn();
    render(
      <ProjectPanel
        ref={ref}
        compact
        onAllExpandedChange={onAllExpandedChange}
      />,
    );

    await screen.findByText('项目一');
    await waitFor(() =>
      expect(onAllExpandedChange).toHaveBeenLastCalledWith(true),
    );

    fireEvent.click(screen.getByText('项目一'));
    expect(onAllExpandedChange).toHaveBeenLastCalledWith(false);

    act(() => ref.current?.toggleAll());
    expect(onAllExpandedChange).toHaveBeenLastCalledWith(true);
    act(() => ref.current?.toggleAll());
    expect(onAllExpandedChange).toHaveBeenLastCalledWith(false);
  });

  it('各项目独立展开，关闭项目、全部折叠或重新挂载后恢复最近 5 条', async () => {
    const conversations = Array.from({ length: 12 }, (_, index) => ({
      ...buildConversation(index + 1),
      modified: `2026-09-12T06:00:${String(index + 1).padStart(2, '0')}.000Z`,
    }));
    respondPage(defaultRecords(), {
      1: conversations,
      2: Array.from({ length: 6 }, (_, index) => buildConversation(21 + index)),
    });
    const ref = createRef<ProjectPanelHandle>();
    const { rerender, unmount } = render(<ProjectPanel ref={ref} compact />);
    await screen.findByText('会话12');
    await screen.findByText('会话21');
    const first = childrenContainerOf('项目一')!;
    const second = childrenContainerOf('项目二')!;
    const names = (container: HTMLElement) =>
      [...container.querySelectorAll('[class*="child-name"]')].map(
        (element) => element.textContent,
      );
    const button = (container: HTMLElement, key: string) =>
      [...container.querySelectorAll('button')].find((element) =>
        element.textContent?.includes(`NewHomeSection.${key}`),
      )!;

    expect(names(first)).toEqual([
      '会话12',
      '会话11',
      '会话10',
      '会话9',
      '会话8',
    ]);
    expect(names(second)).toHaveLength(5);
    expect(button(first, 'expandSessions').textContent).toBe(
      'PC.Layouts.DynamicMenusLayout.NewHomeSection.expandSessions',
    );
    expect(button(first, 'collapseSessions')).toBeUndefined();

    fireEvent.click(button(first, 'expandSessions'));
    expect(names(first)).toHaveLength(10);
    expect(names(second)).toHaveLength(5);
    expect(button(first, 'expandSessions').textContent).toBe(
      'PC.Layouts.DynamicMenusLayout.NewHomeSection.expandSessions',
    );

    fireEvent.click(button(first, 'expandSessions'));
    expect(names(first)).toHaveLength(12);
    expect(button(first, 'expandSessions')).toBeUndefined();
    expect(button(first, 'collapseSessions')).toBeUndefined();
    rerender(<ProjectPanel ref={ref} compact activeConversationId="3" />);
    expect(names(first)).toHaveLength(12);
    fireEvent.click(button(second, 'expandSessions'));
    expect(names(second)).toHaveLength(6);

    fireEvent.click(screen.getByText('项目一'));
    expect(first).toHaveAttribute('hidden');
    fireEvent.click(screen.getByText('项目一'));
    expect(first).not.toHaveAttribute('hidden');
    expect(names(first)).toHaveLength(5);
    expect(names(second)).toHaveLength(6);

    fireEvent.click(button(first, 'expandSessions'));
    expect(names(first)).toHaveLength(10);
    act(() => ref.current?.toggleAll());
    expect(first).toHaveAttribute('hidden');
    expect(second).toHaveAttribute('hidden');
    act(() => ref.current?.toggleAll());
    expect(first).not.toHaveAttribute('hidden');
    expect(second).not.toHaveAttribute('hidden');
    expect(names(first)).toHaveLength(5);
    expect(names(second)).toHaveLength(5);
    expect(conversationsMock).toHaveBeenCalledTimes(2);
    // 展示排序不改写接口回包，后续事件核对仍使用完整会话集合。
    expect(conversations.map(({ id }) => id)).toEqual(
      Array.from({ length: 12 }, (_, index) => index + 1),
    );

    unmount();
    render(<ProjectPanel compact />);
    await screen.findByText('会话12');
    const reloaded = childrenContainerOf('项目一')!;
    expect(names(reloaded)).toHaveLength(5);
    expect(button(reloaded, 'expandSessions').textContent).toBe(
      'PC.Layouts.DynamicMenusLayout.NewHomeSection.expandSessions',
    );
  });

  it('当前打开的旧会话保留选中定位，切换会话保持展开数量', async () => {
    const resolved = vi.fn();
    respondPage([buildRecord()], {
      1: Array.from({ length: 12 }, (_, index) => buildConversation(index + 1)),
    });
    const { rerender } = render(
      <ProjectPanel
        activeConversationId="12"
        onActiveChildResolved={resolved}
      />,
    );
    await screen.findByText('会话12');
    const children = childrenContainerOf('项目一')!;
    expect(children.querySelectorAll('[class*="child-name"]')).toHaveLength(5);
    expect(screen.queryByText('会话5')).not.toBeInTheDocument();
    expect(
      screen.getByText('会话12').closest('[aria-current]'),
    ).toHaveAttribute('aria-current', 'page');
    await waitFor(() => expect(resolved).toHaveBeenLastCalledWith('12'));

    fireEvent.click(
      screen.getByRole('button', {
        name: /NewHomeSection.expandSessions/,
      }),
    );
    expect(children.querySelectorAll('[class*="child-name"]')).toHaveLength(10);
    expect(
      screen.queryByRole('button', {
        name: /NewHomeSection.collapseSessions/,
      }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('会话12').closest('[aria-current]')).toBeTruthy();

    rerender(
      <ProjectPanel
        activeConversationId="11"
        onActiveChildResolved={resolved}
      />,
    );
    await waitFor(() => expect(resolved).toHaveBeenLastCalledWith('11'));
    expect(children.querySelectorAll('[class*="child-name"]')).toHaveLength(10);
    expect(screen.getByText('会话11').closest('[aria-current]')).toBeTruthy();
    expect(screen.queryByText('会话12')).not.toBeInTheDocument();
  });

  it('项目新建任务透传列表中的电脑与工作目录，不额外请求项目详情', async () => {
    respondPage([
      buildRecord({
        sandboxId: 366,
        sandboxType: 'Personal',
        agentWorkspacePath: '/work/project',
        fileWorkspacePath: '/files/project',
        owner: false,
      }),
    ]);
    render(<ProjectPanel compact />);

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'PC.Layouts.DynamicMenusLayout.NewHomeSection.addConversation',
      }),
    );
    expect(pinMock).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: 1,
        projectType: AgentComponentTypeEnum.NormalProject,
        sandboxId: 366,
        sandboxType: 'Personal',
        workspacePath: '/files/project',
        owner: false,
      }),
    );
    expect(pageQueryMock).toHaveBeenCalledTimes(1);
    expect(conversationDetailMock).not.toHaveBeenCalled();
  });

  it('跨端 chat_start 后新增项目和子会话无需手动刷新即可出现', async () => {
    respondPage(defaultRecords(), defaultConversations());
    render(<ProjectPanel compact />);
    await screen.findByText('会话11');
    const callsBeforeStart = pageQueryMock.mock.calls.length;
    respondPage(
      [...defaultRecords(), buildRecord({ projectId: 3, name: '手机新项目' })],
      { ...defaultConversations(), 3: [buildConversation(31, '手机新任务')] },
    );
    act(() => eventBus.emit('chat_start', { conversationId: '31' }));
    await screen.findByText('手机新任务');
    expect(screen.getByText('手机新项目')).toBeTruthy();
    expect(pageQueryMock.mock.calls.length).toBe(callsBeforeStart + 1);
  });

  it('重复 chat_start 合并刷新既有项目子会话，卸载后不再补发', async () => {
    respondPage(defaultRecords(), defaultConversations());
    const view = render(<ProjectPanel compact />);
    await screen.findByText('会话11');
    const callsBeforeStart = pageQueryMock.mock.calls.length;
    respondPage(defaultRecords(), {
      ...defaultConversations(),
      1: [buildConversation(11), buildConversation(12), buildConversation(13)],
    });
    act(() => {
      eventBus.emit('chat_start', { conversationId: '13' });
      eventBus.emit('chat_start', { conversationId: '13' });
      eventBus.emit('chat_start', null);
    });
    await screen.findByText('会话13');
    expect(pageQueryMock.mock.calls.length).toBe(callsBeforeStart + 1);
    act(() => eventBus.emit('chat_start', { conversationId: '14' }));
    view.unmount();
    const callsAtUnmount = pageQueryMock.mock.calls.length;
    await new Promise((resolve) => {
      setTimeout(resolve, 350);
    });
    expect(pageQueryMock.mock.calls.length).toBe(callsAtUnmount);
  });

  it('chat_start 被查看更多抢占后补拉已加载范围，保留新增项目与子会话', async () => {
    const first = Array.from({ length: 20 }, (_, index) =>
      buildRecord({ projectId: index + 1, name: `跨端项目${index + 1}` }),
    );
    const second = Array.from({ length: 20 }, (_, index) =>
      buildRecord({ projectId: index + 21, name: `跨端项目${index + 21}` }),
    );
    let releaseStartedPage!: (value: unknown) => void;
    let firstPageCalls = 0;
    pageQueryMock.mockImplementation(({ current }: { current: number }) => {
      if (current === 1 && ++firstPageCalls === 2) {
        return new Promise((resolve) => {
          releaseStartedPage = resolve;
        });
      }
      return Promise.resolve({
        code: SUCCESS_CODE,
        data: {
          records:
            current === 2
              ? second
              : firstPageCalls > 2
              ? [
                  buildRecord({ projectId: 99, name: '跨端新项目' }),
                  ...first.slice(0, 19),
                ]
              : first,
          total: 40,
          current,
          pages: 2,
        },
      });
    });
    let started = false;
    conversationsMock.mockImplementation((projectId: number) =>
      Promise.resolve({
        code: SUCCESS_CODE,
        data:
          projectId === 1
            ? started
              ? [buildConversation(11), buildConversation(13, '跨端新增会话')]
              : [buildConversation(11)]
            : [],
      }),
    );
    render(<ProjectPanel compact />);
    await screen.findByText('会话11');
    act(() => eventBus.emit('chat_start', { conversationId: '13' }));
    await waitFor(() => expect(firstPageCalls).toBe(2));
    started = true;
    fireEvent.click(
      screen.getByText('PC.Components.AgentConversation.viewMore (20)'),
    );
    await screen.findByText('跨端项目40');
    await act(async () => {
      releaseStartedPage({
        code: SUCCESS_CODE,
        data: { records: first, total: 40, current: 1, pages: 2 },
      });
    });
    await screen.findByText('跨端新项目');
    await screen.findByText('跨端新增会话');
    expect(screen.getByText('跨端项目40')).toBeTruthy();
    expect(
      pageQueryMock.mock.calls.slice(3).map(([params]) => params.current),
    ).toEqual([1, 2]);
  });

  it('chat_start 子会话分批刷新在途卸载后不继续下一批', async () => {
    const records = Array.from({ length: 8 }, (_, index) =>
      buildRecord({ projectId: index + 1, name: `分批项目${index + 1}` }),
    );
    respondPage(records);
    const view = render(<ProjectPanel compact />);
    await waitFor(() => expect(conversationsMock).toHaveBeenCalledTimes(8));
    await act(async () => {
      await flush();
    });
    const releases: Array<(value: unknown) => void> = [];
    conversationsMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          releases.push(resolve);
        }),
    );
    const callsBeforeRefresh = conversationsMock.mock.calls.length;
    act(() => eventBus.emit('chat_start', null));
    await waitFor(() => expect(releases).toHaveLength(4));
    view.unmount();
    await act(async () => {
      releases.forEach((resolve) => resolve({ code: SUCCESS_CODE, data: [] }));
      await flush();
    });
    expect(conversationsMock.mock.calls.length).toBe(callsBeforeRefresh + 4);
  });

  it('chat_start 等待正在加载的分页，连续被抢占也只补拉一次', async () => {
    const records = [buildRecord()];
    respondPage(records, { 1: [buildConversation(11)] });
    const ref = createRef<ProjectPanelHandle>();
    render(<ProjectPanel ref={ref} compact />);
    await screen.findByText('会话11');
    const releases: Array<(value: unknown) => void> = [];
    pageQueryMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          releases.push(resolve);
        }),
    );
    const response = { code: SUCCESS_CODE, data: { records, total: 1 } };
    act(() => eventBus.emit('chat_start', null));
    await waitFor(() => expect(releases).toHaveLength(1));
    act(() => ref.current?.revalidateVisible());
    await act(async () => {
      releases[0](response);
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 350);
    });
    // 补拉已入队，但最新的用户刷新未结束时不再发请求抢占它。
    expect(releases).toHaveLength(2);
    await act(async () => {
      releases[1](response);
    });
    await waitFor(() => expect(releases).toHaveLength(3));
    act(() => ref.current?.revalidateVisible());
    await act(async () => {
      releases[2](response);
      releases[3](response);
      await flush();
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 650);
    });
    expect(releases).toHaveLength(4);
  });

  it('子会话重复刷新在途卸载后不补发 pending 请求', async () => {
    respondPage([buildRecord()], { 1: [buildConversation(11)] });
    const view = render(<ProjectPanel compact />);
    await screen.findByText('会话11');
    let releaseChildren!: (value: unknown) => void;
    conversationsMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseChildren = resolve;
        }),
    );
    const callsBeforeRefresh = conversationsMock.mock.calls.length;
    act(() => {
      eventBus.emit(EVENT_TYPE.RefreshConversationList, {
        conversationId: '11',
      });
      eventBus.emit(EVENT_TYPE.RefreshConversationList, {
        conversationId: '11',
      });
    });
    expect(conversationsMock.mock.calls.length).toBe(callsBeforeRefresh + 1);
    view.unmount();
    await act(async () => {
      releaseChildren({ code: SUCCESS_CODE, data: [] });
      await flush();
    });
    expect(conversationsMock.mock.calls.length).toBe(callsBeforeRefresh + 1);
  });

  it.each(['network', 'business'])(
    'chat_start 的 %s 失败不反复补拉',
    async (failure) => {
      respondPage([buildRecord()], { 1: [buildConversation(11)] });
      render(<ProjectPanel compact />);
      await screen.findByText('会话11');
      const callsBeforeStart = pageQueryMock.mock.calls.length;
      if (failure === 'network')
        pageQueryMock.mockRejectedValue(new Error('offline'));
      else pageQueryMock.mockResolvedValue({ code: 'FAIL', data: null });
      act(() => eventBus.emit('chat_start', null));
      await waitFor(() =>
        expect(pageQueryMock.mock.calls.length).toBe(callsBeforeStart + 1),
      );
      await new Promise((resolve) => {
        setTimeout(resolve, 650);
      });
      expect(pageQueryMock.mock.calls.length).toBe(callsBeforeStart + 1);
      expect(screen.getByText('会话11')).toBeTruthy();
    },
  );

  describe('首次加载恢复', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      cleanup();
      vi.useRealTimers();
    });

    const renderPanel = async (ref?: React.RefObject<ProjectPanelHandle>) => {
      const view = render(<ProjectPanel compact ref={ref} />);
      await act(async () => {});
      return view;
    };

    const finishRetries = async () => {
      for (const delay of [300, 700, 1500]) {
        await act(() => vi.advanceTimersByTimeAsync(delay));
      }
    };

    it.each(['网络异常', '业务失败', '回包缺少 records'])(
      '%s 后自动重试，不显示无项目空态',
      async (failure) => {
        respondPage(defaultRecords(), defaultConversations());
        if (failure === '网络异常') {
          pageQueryMock.mockRejectedValueOnce(new Error('network unavailable'));
        } else {
          pageQueryMock.mockResolvedValueOnce({
            code: failure === '业务失败' ? '5000' : SUCCESS_CODE,
            data: {},
          });
        }

        await renderPanel();
        expect(pageQueryMock).toHaveBeenCalledTimes(1);
        expect(
          screen.queryByText(
            'PC.Layouts.DynamicMenusLayout.NewHomeSection.noProjects',
          ),
        ).not.toBeInTheDocument();

        await act(() => vi.advanceTimersByTimeAsync(300));
        expect(screen.getByText('项目一')).toBeInTheDocument();
        expect(pageQueryMock).toHaveBeenCalledTimes(2);
      },
    );

    it('成功返回空列表时上报空态且不占位展示，不自动重试', async () => {
      respondPage([]);
      // NW-195：确认真无项目改由父层隐藏整个分组，组件不再渲染
      // 「暂无项目」占位；空态经 onEmptyStateChange 上报驱动隐藏
      const onEmptyStateChange = vi.fn();
      render(<ProjectPanel compact onEmptyStateChange={onEmptyStateChange} />);
      await act(async () => {});
      expect(
        screen.queryByText(
          'PC.Layouts.DynamicMenusLayout.NewHomeSection.noProjects',
        ),
      ).not.toBeInTheDocument();
      expect(onEmptyStateChange).toHaveBeenCalledWith(true);
      await finishRetries();
      expect(pageQueryMock).toHaveBeenCalledTimes(1);
      // 空态确认是稳定状态：重试窗口走完仍保持上报 true
      expect(onEmptyStateChange).toHaveBeenLastCalledWith(true);
    });

    it('持续失败有界结束，用户可重新加载恢复项目', async () => {
      pageQueryMock.mockRejectedValue(new Error('network unavailable'));
      await renderPanel();
      await finishRetries();
      expect(pageQueryMock).toHaveBeenCalledTimes(4);
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(
        screen.queryByText(
          'PC.Layouts.DynamicMenusLayout.NewHomeSection.noProjects',
        ),
      ).not.toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(30_000));
      expect(pageQueryMock).toHaveBeenCalledTimes(4);

      respondPage(defaultRecords(), defaultConversations());
      await act(async () => {
        fireEvent.click(
          screen.getByRole('button', {
            name: 'PC.Common.Global.refresh',
          }),
        );
      });
      expect(screen.getByText('项目一')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('等待重试时卸载，取消剩余自动请求', async () => {
      pageQueryMock.mockRejectedValue(new Error('network unavailable'));
      const view = await renderPanel();
      view.unmount();
      await finishRetries();
      expect(pageQueryMock).toHaveBeenCalledTimes(1);
    });

    it('更新的刷新已成功时，旧的首次加载失败不覆盖数据或补发重试', async () => {
      let rejectInitial!: (error: Error) => void;
      respondPage(defaultRecords(), defaultConversations());
      pageQueryMock.mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectInitial = reject;
          }),
      );
      const ref = createRef<ProjectPanelHandle>();
      await renderPanel(ref);
      await act(async () => ref.current?.revalidateVisible());
      expect(screen.getByText('项目一')).toBeInTheDocument();

      await act(async () => rejectInitial(new Error('stale request failed')));
      await finishRetries();
      expect(screen.getByText('项目一')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(pageQueryMock).toHaveBeenCalledTimes(2);
    });

    it('等待重试期间已有新刷新成功，不补发首次加载请求', async () => {
      respondPage(defaultRecords(), defaultConversations());
      pageQueryMock.mockRejectedValueOnce(new Error('network unavailable'));
      const ref = createRef<ProjectPanelHandle>();
      await renderPanel(ref);
      await act(async () => ref.current?.revalidateVisible());
      expect(screen.getByText('项目一')).toBeInTheDocument();
      await finishRetries();
      expect(pageQueryMock).toHaveBeenCalledTimes(2);
    });

    it('静默刷新失败保留已加载的项目', async () => {
      respondPage(defaultRecords(), defaultConversations());
      const ref = createRef<ProjectPanelHandle>();
      await renderPanel(ref);
      pageQueryMock.mockRejectedValue(new Error('network unavailable'));
      await act(async () => ref.current?.revalidateVisible());
      expect(screen.getByText('项目一')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await finishRetries();
      expect(pageQueryMock).toHaveBeenCalledTimes(2);
    });
  });

  it('命中项目子会话：折叠态自动展开 + 子行高亮（child-active/aria-current）', async () => {
    respondPage(defaultRecords(), defaultConversations());
    const { rerender } = render(
      <ProjectPanel compact activeConversationId={undefined} />,
    );
    await waitFor(() => expect(screen.getByText('项目一')).toBeTruthy());

    // 先手动折叠项目一，模拟「从别处带着折叠态等命中」场景
    fireEvent.click(screen.getByText('项目一'));
    await waitFor(() =>
      expect(childrenContainerOf('项目一')?.hidden).toBe(true),
    );

    // 路由进入会话 11：所属项目自动展开、子行高亮
    rerender(<ProjectPanel compact activeConversationId={'11'} />);
    await waitFor(() =>
      expect(childrenContainerOf('项目一')?.hidden).toBe(false),
    );

    const activeChild = screen
      .getAllByText('会话11')
      .find((el) => el.closest('[class*="child-active"]'));
    expect(activeChild).toBeTruthy();
    expect(
      document.querySelector('[class*="child-active"][aria-current="page"]'),
    ).toBeTruthy();
  });

  it.each([
    {
      label: '跨页重复导致去重后不足 total',
      total: 24,
      tail: [20, 21, 22, 23],
    },
    { label: '空末页且 total 陈旧', total: 25, tail: [] },
    {
      label: '末页全为重复记录',
      total: 40,
      tail: Array.from({ length: 20 }, (_, i) => i + 1),
    },
  ])('2397 $label 时停止查看更多', async ({ total, tail }) => {
    const first = Array.from({ length: 20 }, (_, i) =>
      buildRecord({
        projectId: i + 1,
        name: `分页项目${i + 1}`,
      }),
    );
    respondPage(first);
    pageQueryMock
      .mockResolvedValueOnce({
        code: SUCCESS_CODE,
        data: { records: first, total },
      })
      .mockResolvedValueOnce({
        code: SUCCESS_CODE,
        data: {
          records: tail.map((id) =>
            buildRecord({ projectId: id, name: `分页项目${id}` }),
          ),
          total,
        },
      });
    render(<ProjectPanel compact />);
    fireEvent.click(
      await screen.findByText(
        `PC.Components.AgentConversation.viewMore (${total - 20})`,
      ),
    );
    await waitFor(() => expect(pageQueryMock).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(document.querySelector('[class*="load-more-entry"]')).toBeNull(),
    );
    expect(screen.getByText('分页项目1')).toBeVisible();
  });

  it('2397 下一页请求失败仍可重试，成功末页后才关闭入口', async () => {
    const first = Array.from({ length: 20 }, (_, i) =>
      buildRecord({
        projectId: i + 1,
        name: `分页项目${i + 1}`,
      }),
    );
    respondPage(first);
    pageQueryMock
      .mockResolvedValueOnce({
        code: SUCCESS_CODE,
        data: { records: first, total: 21 },
      })
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({
        code: SUCCESS_CODE,
        data: {
          records: [buildRecord({ projectId: 21, name: '分页项目21' })],
          total: 21,
        },
      });
    render(<ProjectPanel compact />);
    fireEvent.click(
      await screen.findByText('PC.Components.AgentConversation.viewMore (1)'),
    );
    await waitFor(() => expect(pageQueryMock).toHaveBeenCalledTimes(2));
    fireEvent.click(
      await screen.findByText('PC.Components.AgentConversation.viewMore (1)'),
    );
    await screen.findByText('分页项目21');
    await waitFor(() =>
      expect(document.querySelector('[class*="load-more-entry"]')).toBeNull(),
    );
    expect(pageQueryMock.mock.calls[1][0].current).toBe(2);
    expect(pageQueryMock.mock.calls[2][0].current).toBe(2);
    expect(pageQueryMock.mock.calls[1][0].pageSize).toBe(20);
    expect(pageQueryMock.mock.calls[2][0].pageSize).toBe(20);
  });

  it.each(['{Enter}', ' '])(
    '项目查看更多可由键盘 %s 打开下一页',
    async (key) => {
      const first = Array.from({ length: 20 }, (_, i) =>
        buildRecord({ projectId: i + 1, name: `分页项目${i + 1}` }),
      );
      pageQueryMock
        .mockResolvedValueOnce({
          code: SUCCESS_CODE,
          data: { records: first, total: 21, current: 1, pages: 2 },
        })
        .mockResolvedValueOnce({
          code: SUCCESS_CODE,
          data: {
            records: [buildRecord({ projectId: 21, name: '分页项目21' })],
            total: 21,
            current: 2,
            pages: 2,
          },
        });
      const user = userEvent.setup();
      render(<ProjectPanel compact />);
      const more = await screen.findByRole('button', {
        name: 'PC.Components.AgentConversation.viewMore (1)',
      });

      more.focus();
      expect(more).toHaveFocus();
      await user.keyboard(key);
      await screen.findByText('分页项目21');
      expect(pageQueryMock.mock.calls[1][0]).toEqual(
        expect.objectContaining({ current: 2, pageSize: 20 }),
      );
    },
  );

  it('2397 优先按 current/pages 收口：末页满 20 条且 total 漂移也不残留查看更多', async () => {
    const first = Array.from({ length: 20 }, (_, i) =>
      buildRecord({ projectId: i + 1, name: `分页项目${i + 1}` }),
    );
    const second = Array.from({ length: 20 }, (_, i) =>
      buildRecord({ projectId: i + 21, name: `分页项目${i + 21}` }),
    );
    respondPage(first);
    pageQueryMock
      .mockResolvedValueOnce({
        code: SUCCESS_CODE,
        data: { records: first, total: 41, current: 1, size: 20, pages: 2 },
      })
      .mockResolvedValueOnce({
        code: SUCCESS_CODE,
        data: { records: second, total: 41, current: 2, size: 20, pages: 2 },
      });

    render(<ProjectPanel compact />);
    fireEvent.click(
      await screen.findByText('PC.Components.AgentConversation.viewMore (21)'),
    );
    await screen.findByText('分页项目40');
    await waitFor(() =>
      expect(document.querySelector('[class*="load-more-entry"]')).toBeNull(),
    );
    expect(pageQueryMock.mock.calls[1][0]).toEqual(
      expect.objectContaining({ current: 2, pageSize: 20 }),
    );
  });

  it('2397 已加载多页的静默回读仍逐页请求，不放大 pageSize', async () => {
    const first = Array.from({ length: 20 }, (_, i) =>
      buildRecord({ projectId: i + 1, name: `分页项目${i + 1}` }),
    );
    const second = Array.from({ length: 20 }, (_, i) =>
      buildRecord({ projectId: i + 21, name: `分项项目${i + 21}` }),
    );
    conversationsMock.mockResolvedValue({ code: SUCCESS_CODE, data: [] });
    pageQueryMock.mockImplementation(({ current }: { current: number }) =>
      Promise.resolve({
        code: SUCCESS_CODE,
        data: {
          records: current === 1 ? first : second,
          total: 60,
          current,
          size: 20,
          pages: 3,
        },
      }),
    );
    const ref = createRef<ProjectPanelHandle>();
    render(<ProjectPanel ref={ref} compact />);
    fireEvent.click(
      await screen.findByText('PC.Components.AgentConversation.viewMore (40)'),
    );
    await screen.findByText('分项项目40');
    const callsBeforeRefresh = pageQueryMock.mock.calls.length;

    act(() => ref.current?.revalidateVisible());
    await waitFor(() =>
      expect(pageQueryMock.mock.calls.length).toBe(callsBeforeRefresh + 2),
    );
    expect(
      pageQueryMock.mock.calls.slice(callsBeforeRefresh).map(([params]) => ({
        current: params.current,
        pageSize: params.pageSize,
      })),
    ).toEqual([
      { current: 1, pageSize: 20 },
      { current: 2, pageSize: 20 },
    ]);
  });

  it('自动展开只触发一次：命中后手动折叠不被强制弹回', async () => {
    respondPage(defaultRecords(), defaultConversations());
    const { rerender } = render(
      <ProjectPanel compact activeConversationId={'11'} />,
    );
    await waitFor(() =>
      expect(childrenContainerOf('项目一')?.hidden).toBe(false),
    );

    // 命中态下用户手动折叠
    fireEvent.click(screen.getByText('项目一'));
    await waitFor(() =>
      expect(childrenContainerOf('项目一')?.hidden).toBe(true),
    );

    // 等待并触发若干轮重渲：activeChildProjectId 未变化，展开 effect 不应再跑
    await actFlush(rerender);

    expect(childrenContainerOf('项目一')?.hidden).toBe(true);
  });

  it('反查上报契约：命中传会话 id，未命中/无路由传 null', async () => {
    respondPage(defaultRecords(), defaultConversations());
    const onResolved = vi.fn();

    const { rerender } = render(
      <ProjectPanel compact onActiveChildResolved={onResolved} />,
    );
    await waitFor(() => expect(screen.getByText('项目一')).toBeTruthy());
    expect(onResolved).toHaveBeenLastCalledWith(null);

    rerender(
      <ProjectPanel
        compact
        activeConversationId={'21'}
        onActiveChildResolved={onResolved}
      />,
    );
    await waitFor(() => expect(onResolved).toHaveBeenLastCalledWith('21'));

    rerender(
      <ProjectPanel
        compact
        activeConversationId={'99'}
        onActiveChildResolved={onResolved}
      />,
    );
    await waitFor(() => expect(onResolved).toHaveBeenLastCalledWith(null));
  });

  it('归档项目不参与反查：其下会话命中也上报 null（回落任务列表高亮）', async () => {
    respondPage([
      buildRecord({
        projectId: 1,
        name: '已归档项目',
        archived: true,
      }),
    ]);
    const onResolved = vi.fn();

    render(
      <ProjectPanel
        compact
        activeConversationId={'11'}
        onActiveChildResolved={onResolved}
      />,
    );
    await waitFor(() => expect(pageQueryMock).toHaveBeenCalledTimes(1));

    // 归档项目不进可见列表 → 反查必不命中
    await waitFor(() => expect(onResolved).toHaveBeenLastCalledWith(null));
    expect(document.querySelector('[class*="child-active"]')).toBeNull();
  });

  it('跨页面会话改名后立即补丁项目子行', async () => {
    respondPage(defaultRecords(), defaultConversations());
    render(<ProjectPanel compact />);
    await waitFor(() => expect(screen.getByText('会话11')).toBeTruthy());

    act(() => {
      emitConversationChanged({
        operation: 'updated',
        conversationId: '11',
        patch: { topic: '跨页面新标题' },
        origin: 'test',
        reason: 'rename',
      });
    });

    expect(screen.getByText('跨页面新标题')).toBeTruthy();
  });

  it('子会话请求途中收到创建事件时丢弃旧响应并补拉一次', async () => {
    pageQueryMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: { records: [buildRecord()], total: 1 },
    });
    let resolveFirst: ((value: unknown) => void) | undefined;
    conversationsMock
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce({
        code: SUCCESS_CODE,
        data: [buildConversation(11), buildConversation(13, '新建会话')],
      });

    render(<ProjectPanel compact />);
    await waitFor(() => expect(conversationsMock).toHaveBeenCalledTimes(1));

    act(() => {
      emitConversationChanged({
        operation: 'created',
        conversationId: '13',
        project: {
          projectId: '1',
          projectType: AgentComponentTypeEnum.NormalProject,
          spaceId: '100',
        },
        origin: 'test',
        reason: 'create',
      });
      resolveFirst?.({
        code: SUCCESS_CODE,
        data: [buildConversation(11, '旧响应会话')],
      });
    });

    await waitFor(() => expect(conversationsMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByText('新建会话')).toBeTruthy());
    expect(screen.queryByText('旧响应会话')).toBeNull();
  });

  it('接收带 spaceId 的新项目事件并刷新列表', async () => {
    respondPage([buildRecord()], defaultConversations());
    render(<ProjectPanel compact />);
    await waitFor(() => expect(screen.getByText('项目一')).toBeTruthy());
    pageQueryMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: {
        records: [buildRecord(), buildRecord({ projectId: 3, name: '新项目' })],
        total: 2,
      },
    });

    act(() => {
      emitProjectChanged({
        operation: 'created',
        project: {
          projectId: '3',
          projectType: AgentComponentTypeEnum.NormalProject,
          spaceId: '100',
        },
        origin: 'test',
        reason: 'create',
      });
    });

    await waitFor(() => expect(screen.getByText('新项目')).toBeTruthy());
  });

  // bug 2407 / 2413：后端列表接口对新项目有秒级可见性延迟
  // （docs/project-conversation-sync.md）。上面的用例只覆盖「第二拉就回了新行」，
  // 下面三条守的是延迟窗口内的行为——首轮回包还没有新行时不能就此永久缺失。
  describe('created 项目有界重拉（bug 2407 / 2413）', () => {
    it('首轮回包还没有新项目：重拉到行出现，无需手动刷新', async () => {
      respondPage([buildRecord()], defaultConversations());
      render(<ProjectPanel compact />);
      await waitFor(() => expect(screen.getByText('项目一')).toBeTruthy());
      const callsAfterMount = pageQueryMock.mock.calls.length;

      // 首轮（事件后第一次）仍只回旧行——模拟后端可见性延迟
      pageQueryMock.mockResolvedValue({
        code: SUCCESS_CODE,
        data: { records: [buildRecord()], total: 1 },
      });

      act(() => {
        emitProjectChanged({
          operation: 'created',
          project: {
            projectId: '3',
            projectType: AgentComponentTypeEnum.NormalProject,
            spaceId: '100',
          },
          origin: 'test',
          reason: 'create',
        });
      });

      // 立刻再拉了一轮（而不是就此放弃）
      await waitFor(() =>
        expect(pageQueryMock.mock.calls.length).toBeGreaterThan(
          callsAfterMount,
        ),
      );
      expect(screen.queryByText('新项目')).toBeNull();

      // 后端延迟过后回包带上新行 → 列表无需手动刷新即出现
      pageQueryMock.mockResolvedValue({
        code: SUCCESS_CODE,
        data: {
          records: [
            buildRecord(),
            buildRecord({ projectId: 3, name: '新项目' }),
          ],
          total: 2,
        },
      });
      await waitFor(() => expect(screen.getByText('新项目')).toBeTruthy());
    });

    it('重试窗口内后端始终不回：有界结束，不会无限请求', async () => {
      respondPage([buildRecord()], defaultConversations());
      render(<ProjectPanel compact />);
      await waitFor(() => expect(screen.getByText('项目一')).toBeTruthy());
      const callsAfterMount = pageQueryMock.mock.calls.length;
      // 窗口内始终只回旧行
      pageQueryMock.mockResolvedValue({
        code: SUCCESS_CODE,
        data: { records: [buildRecord()], total: 1 },
      });

      act(() => {
        emitProjectChanged({
          operation: 'created',
          project: {
            projectId: '3',
            projectType: AgentComponentTypeEnum.NormalProject,
            spaceId: '100',
          },
          origin: 'test',
          reason: 'create',
        });
      });

      // 挂载 1 次 + 首轮立即 1 次 + 3 次补偿 = 5，到此收敛不再增长
      await waitFor(
        () => expect(pageQueryMock.mock.calls.length).toBe(callsAfterMount + 4),
        { timeout: 5000 },
      );
      await new Promise((resolve) => {
        setTimeout(resolve, 600);
      });
      expect(pageQueryMock.mock.calls.length).toBe(callsAfterMount + 4);
      expect(screen.queryByText('新项目')).toBeNull();
    });

    it('ProjectChanged 与 ConversationChanged 双事件不触发两条并行重试链', async () => {
      respondPage([buildRecord()], defaultConversations());
      render(<ProjectPanel compact />);
      await waitFor(() => expect(screen.getByText('项目一')).toBeTruthy());
      const callsAfterMount = pageQueryMock.mock.calls.length;
      pageQueryMock.mockResolvedValue({
        code: SUCCESS_CODE,
        data: {
          records: [
            buildRecord(),
            buildRecord({ projectId: 3, name: '新项目' }),
          ],
          total: 2,
        },
      });

      act(() => {
        emitProjectChanged({
          operation: 'created',
          project: {
            projectId: '3',
            projectType: AgentComponentTypeEnum.NormalProject,
            spaceId: '100',
          },
          origin: 'test',
          reason: 'create',
        });
        emitConversationChanged({
          operation: 'created',
          conversationId: '11',
          project: {
            projectId: '3',
            projectType: AgentComponentTypeEnum.NormalProject,
            spaceId: '100',
          },
          origin: 'test',
          reason: 'create',
        });
      });

      await waitFor(() => expect(screen.getByText('新项目')).toBeTruthy());
      // 双事件去重：收敛后总请求数 = 挂载 1 + 重试链最多 1（首轮即命中）
      expect(pageQueryMock.mock.calls.length).toBe(callsAfterMount + 1);
    });
  });

  it('空间路由下也不传 spaceId 拉全量，并接收其它空间的项目事件', async () => {
    // /space/:spaceId 路由挂载（跨空间口径：queryFilter 不带 spaceId）
    routeParams.params = { spaceId: '100' };
    respondPage([buildRecord()], defaultConversations());
    render(<ProjectPanel compact />);
    await waitFor(() => expect(screen.getByText('项目一')).toBeTruthy());
    expect(pageQueryMock.mock.calls[0][0].queryFilter).not.toHaveProperty(
      'spaceId',
    );

    // 其它空间（200）新建项目的事件也实时并入列表
    pageQueryMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: {
        records: [
          buildRecord(),
          buildRecord({ projectId: 3, name: '跨空间新项目' }),
        ],
        total: 2,
      },
    });

    act(() => {
      emitProjectChanged({
        operation: 'created',
        project: {
          projectId: '3',
          projectType: AgentComponentTypeEnum.NormalProject,
          spaceId: '200',
        },
        origin: 'test',
        reason: 'create',
      });
    });

    await waitFor(() => expect(screen.getByText('跨空间新项目')).toBeTruthy());
  });

  it('项目子会话接收结束事件并刷新状态', async () => {
    respondPage([buildRecord()], {
      1: [buildConversation(11, '执行任务')],
    });
    conversationsMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: [
        {
          ...buildConversation(11, '执行任务'),
          taskStatus: TaskStatus.EXECUTING,
        },
      ],
    });
    conversationDetailMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: { taskStatus: TaskStatus.COMPLETE },
    });
    render(<ProjectPanel compact />);
    await waitFor(() =>
      expect(
        screen.getByText(
          'PC.Layouts.DynamicMenusLayout.ConversationItem.executing',
        ),
      ).toBeTruthy(),
    );

    act(() => {
      eventBus.emit(EVENT_TYPE.ChatFinished, { conversationId: '11' });
    });

    await waitFor(() =>
      expect(
        screen.queryByText(
          'PC.Layouts.DynamicMenusLayout.ConversationItem.executing',
        ),
      ).toBeNull(),
    );
  });

  it('项目子会话在途和确认后的重复终态不阻断下一轮执行状态同步', async () => {
    respondPage([buildRecord()], {
      1: [{ ...buildConversation(11), taskStatus: TaskStatus.EXECUTING }],
    });
    render(<ProjectPanel compact />);
    await waitFor(() => expect(screen.getByText('会话11')).toBeTruthy());
    const patchTerminal = () =>
      eventBus.emit(EVENT_TYPE.UpdateConversationListTaskStatus, {
        conversationId: 11,
        taskStatus: TaskStatus.COMPLETE,
      });
    // 真正发过终态补丁，留下60秒回放记录。服务端确认这一轮终态后，
    // 下一轮真实执行不应再被这份旧补丁覆盖。
    act(patchTerminal);
    expect(
      screen.queryByText(
        'PC.Layouts.DynamicMenusLayout.ConversationItem.executing',
      ),
    ).toBeNull();
    let resolveComplete!: (value: unknown) => void;
    conversationsMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveComplete = resolve;
        }),
    );
    act(() =>
      eventBus.emit(EVENT_TYPE.RefreshConversationList, { conversationId: 11 }),
    );
    await waitFor(() => expect(conversationsMock).toHaveBeenCalledTimes(2));
    await act(async () => {
      // C2与C1同值、eventId不同，不能续期C1的状态覆盖。
      patchTerminal();
      resolveComplete({
        code: SUCCESS_CODE,
        data: [{ ...buildConversation(11), taskStatus: TaskStatus.COMPLETE }],
      });
      await flush();
    });
    act(patchTerminal); // C3不能在ack后重新插回旧状态覆盖。
    expect(
      screen.queryByText(
        'PC.Layouts.DynamicMenusLayout.ConversationItem.executing',
      ),
    ).toBeNull();

    conversationsMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: [{ ...buildConversation(11), taskStatus: TaskStatus.EXECUTING }],
    });
    act(() =>
      eventBus.emit(EVENT_TYPE.RefreshConversationList, { conversationId: 11 }),
    );
    await waitFor(() =>
      expect(
        screen.getByText(
          'PC.Layouts.DynamicMenusLayout.ConversationItem.executing',
        ),
      ).toBeTruthy(),
    );

    conversationsMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: [{ ...buildConversation(11), taskStatus: TaskStatus.COMPLETE }],
    });
    act(() =>
      eventBus.emit(EVENT_TYPE.RefreshConversationList, { conversationId: 11 }),
    );
    await waitFor(() =>
      expect(
        screen.queryByText(
          'PC.Layouts.DynamicMenusLayout.ConversationItem.executing',
        ),
      ).toBeNull(),
    );
    act(patchTerminal);
    expect(
      screen.queryByText(
        'PC.Layouts.DynamicMenusLayout.ConversationItem.executing',
      ),
    ).toBeNull();
  });

  it('项目子会话在途旧执行回包不能覆盖新终态补丁', async () => {
    respondPage([buildRecord()], {
      1: [{ ...buildConversation(11), taskStatus: TaskStatus.EXECUTING }],
    });
    render(<ProjectPanel compact />);
    await waitFor(() => expect(screen.getByText('会话11')).toBeTruthy());
    let resolveRequest!: (value: unknown) => void;
    conversationsMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );
    act(() =>
      eventBus.emit(EVENT_TYPE.RefreshConversationList, { conversationId: 11 }),
    );
    act(() =>
      eventBus.emit(EVENT_TYPE.UpdateConversationListTaskStatus, {
        conversationId: 11,
        taskStatus: TaskStatus.COMPLETE,
      }),
    );
    await act(async () =>
      resolveRequest({
        code: SUCCESS_CODE,
        data: [{ ...buildConversation(11), taskStatus: TaskStatus.EXECUTING }],
      }),
    );
    expect(
      screen.queryByText(
        'PC.Layouts.DynamicMenusLayout.ConversationItem.executing',
      ),
    ).toBeNull();
    act(() =>
      eventBus.emit(EVENT_TYPE.UpdateConversationListTaskStatus, {
        conversationId: 11,
        taskStatus: TaskStatus.COMPLETE,
      }),
    );
    expect(
      screen.queryByText(
        'PC.Layouts.DynamicMenusLayout.ConversationItem.executing',
      ),
    ).toBeNull();
  });

  it('项目子会话回包仅确认旧状态时，不能消费请求期间的新状态补丁', async () => {
    respondPage([buildRecord()], {
      1: [{ ...buildConversation(11), taskStatus: TaskStatus.EXECUTING }],
    });
    render(<ProjectPanel compact />);
    await waitFor(() => expect(screen.getByText('会话11')).toBeTruthy());
    act(() =>
      emitConversationChanged({
        operation: 'updated',
        conversationId: '11',
        patch: { taskStatus: TaskStatus.COMPLETE },
        origin: 'test',
        reason: 'task-status',
      }),
    );
    let resolveRequest!: (value: unknown) => void;
    conversationsMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        }),
    );
    act(() =>
      eventBus.emit(EVENT_TYPE.RefreshConversationList, { conversationId: 11 }),
    );
    act(() =>
      emitConversationChanged({
        operation: 'updated',
        conversationId: '11',
        patch: { taskStatus: TaskStatus.FAILED },
        origin: 'test',
        reason: 'task-status',
      }),
    );
    await act(async () =>
      resolveRequest({
        code: SUCCESS_CODE,
        data: [{ ...buildConversation(11), taskStatus: TaskStatus.COMPLETE }],
      }),
    );
    expect(
      screen.getByLabelText(
        'PC.Layouts.DynamicMenusLayout.NewHomeSection.failedTask',
      ),
    ).toBeTruthy();
    conversationsMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: [{ ...buildConversation(11), taskStatus: TaskStatus.EXECUTING }],
    });
    act(() =>
      eventBus.emit(EVENT_TYPE.RefreshConversationList, { conversationId: 11 }),
    );
    await waitFor(() => expect(conversationsMock).toHaveBeenCalledTimes(3));
    await act(async () => {
      await flush();
    });
    expect(
      screen.getByLabelText(
        'PC.Layouts.DynamicMenusLayout.NewHomeSection.failedTask',
      ),
    ).toBeTruthy();
  });

  it('项目子会话确认终态只消费状态回放，保留同事件主题补丁与此前状态的收敛', async () => {
    respondPage([buildRecord()], {
      1: [{ ...buildConversation(11), taskStatus: TaskStatus.EXECUTING }],
    });
    render(<ProjectPanel compact />);
    await waitFor(() => expect(screen.getByText('会话11')).toBeTruthy());
    act(() =>
      emitConversationChanged({
        operation: 'updated',
        conversationId: '11',
        patch: { taskStatus: TaskStatus.FAILED },
        origin: 'test',
        reason: 'task-status',
      }),
    );
    act(() =>
      emitConversationChanged({
        operation: 'updated',
        conversationId: '11',
        patch: { taskStatus: TaskStatus.COMPLETE, topic: '新会话名' },
        origin: 'test',
        reason: 'task-status',
      }),
    );
    conversationsMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: [{ ...buildConversation(11), taskStatus: TaskStatus.COMPLETE }],
    });
    act(() =>
      eventBus.emit(EVENT_TYPE.RefreshConversationList, { conversationId: 11 }),
    );
    await waitFor(() => expect(conversationsMock).toHaveBeenCalledTimes(2));
    await act(async () => {
      await flush();
    });
    expect(screen.getByText('新会话名')).toBeTruthy();
    expect(
      screen.queryByLabelText(
        'PC.Layouts.DynamicMenusLayout.NewHomeSection.failedTask',
      ),
    ).toBeNull();
    conversationsMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: [{ ...buildConversation(11), taskStatus: TaskStatus.EXECUTING }],
    });
    act(() =>
      eventBus.emit(EVENT_TYPE.RefreshConversationList, { conversationId: 11 }),
    );
    await waitFor(() =>
      expect(
        screen.getByText(
          'PC.Layouts.DynamicMenusLayout.ConversationItem.executing',
        ),
      ).toBeTruthy(),
    );
    expect(screen.getByText('新会话名')).toBeTruthy();
  });

  it('返回单栏时核对项目和已展开子会话，发现跨端新增行', async () => {
    respondPage([buildRecord()], { 1: [buildConversation(11)] });
    const ref = createRef<ProjectPanelHandle>();
    render(<ProjectPanel ref={ref} compact />);
    await waitFor(() => expect(screen.getByText('会话11')).toBeTruthy());

    pageQueryMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: {
        records: [
          buildRecord(),
          buildRecord({ projectId: 3, name: '跨端项目' }),
        ],
        total: 2,
      },
    });
    conversationsMock.mockImplementation((projectId: number) =>
      Promise.resolve({
        code: SUCCESS_CODE,
        data:
          projectId === 1
            ? [buildConversation(11), buildConversation(12, '跨端会话')]
            : [],
      }),
    );
    // 探针：11 无差异；跨端新增的 12 经 devTarget 归属命中项目 1 → 只重拉项目 1
    conversationListMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: [
        buildConversation(11),
        {
          ...buildConversation(12, '跨端会话'),
          devTargetType: AgentComponentTypeEnum.NormalProject,
          devTargetId: '1',
        } as ConversationInfo,
      ],
    });

    act(() => ref.current?.revalidateVisible());

    await waitFor(() => expect(screen.getByText('跨端项目')).toBeTruthy());
    await waitFor(() => expect(screen.getByText('跨端会话')).toBeTruthy());
  });

  it('切回核对探针：无差异时不再逐项目重拉子会话', async () => {
    respondPage([buildRecord()], { 1: [buildConversation(11)] });
    const ref = createRef<ProjectPanelHandle>();
    render(<ProjectPanel ref={ref} compact />);
    await waitFor(() => expect(screen.getByText('会话11')).toBeTruthy());
    expect(conversationsMock).toHaveBeenCalledTimes(1);
    expect(ref.current?.hasExecutingChildren()).toBe(false);

    // 探针回包与已加载子会话指纹完全一致（常态切回：切走期间无变化）
    conversationListMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: [buildConversation(11)],
    });
    act(() => ref.current?.revalidateVisible());

    await waitFor(() => expect(pageQueryMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(conversationListMock).toHaveBeenCalledTimes(1));
    await act(async () => {
      await flush();
      await flush();
    });
    // 项目行重拉 + 探针各一次，子会话零重拉
    expect(conversationsMock).toHaveBeenCalledTimes(1);
  });

  it('切回核对探针：执行中→终态先 emit 本地补丁，仅重拉受影响项目', async () => {
    respondPage(
      [buildRecord({ projectId: 1 }), buildRecord({ projectId: 2 })],
      {
        1: [
          {
            ...buildConversation(11, '执行任务'),
            taskStatus: TaskStatus.EXECUTING,
          },
        ],
        2: [buildConversation(21)],
      },
    );
    const ref = createRef<ProjectPanelHandle>();
    render(<ProjectPanel ref={ref} compact />);
    await waitFor(() =>
      expect(
        screen.getByText(
          'PC.Layouts.DynamicMenusLayout.ConversationItem.executing',
        ),
      ).toBeTruthy(),
    );
    expect(ref.current?.hasExecutingChildren()).toBe(true);
    expect(conversationsMock).toHaveBeenCalledTimes(2);

    // 探针：11 已终态（21 无差异）；子会话重拉也回终态（emit 补丁与重拉双路收敛）
    conversationsMock.mockImplementation((projectId: number) =>
      Promise.resolve({
        code: SUCCESS_CODE,
        data:
          projectId === 1
            ? [
                {
                  ...buildConversation(11, '执行任务'),
                  taskStatus: TaskStatus.COMPLETE,
                },
              ]
            : [buildConversation(21)],
      }),
    );
    conversationListMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: [
        {
          ...buildConversation(11, '执行任务'),
          taskStatus: TaskStatus.COMPLETE,
        },
        buildConversation(21),
      ],
    });
    act(() => ref.current?.revalidateVisible());

    // 「执行中」标记翻新（emit 终态补丁 + 受影响项目重拉）
    await waitFor(() =>
      expect(
        screen.queryByText(
          'PC.Layouts.DynamicMenusLayout.ConversationItem.executing',
        ),
      ).toBeNull(),
    );
    expect(ref.current?.hasExecutingChildren()).toBe(false);
    // 只重拉项目 1（差异项目），项目 2 无差异不重拉
    await waitFor(() => expect(conversationsMock).toHaveBeenCalledTimes(3));
    expect(conversationsMock).toHaveBeenLastCalledWith(
      1,
      AgentComponentTypeEnum.NormalProject,
    );
  });

  it('切回核对探针：出现未加载过的会话 id 时全量兜底发现新增行', async () => {
    respondPage([buildRecord()], { 1: [buildConversation(11)] });
    const ref = createRef<ProjectPanelHandle>();
    render(<ProjectPanel ref={ref} compact />);
    await waitFor(() => expect(screen.getByText('会话11')).toBeTruthy());

    // 探针出现未知 id（切走期间新增会话，无法定位归属项目）→ 全量兜底重拉
    conversationsMock.mockImplementation(() =>
      Promise.resolve({
        code: SUCCESS_CODE,
        data: [buildConversation(11), buildConversation(12, '探针新会话')],
      }),
    );
    conversationListMock.mockResolvedValue({
      code: SUCCESS_CODE,
      data: [buildConversation(11), buildConversation(12, '探针新会话')],
    });
    act(() => ref.current?.revalidateVisible());

    await waitFor(() => expect(screen.getByText('探针新会话')).toBeTruthy());
  });

  it('项目刷新在途的改名事件不会被旧回包覆盖', async () => {
    respondPage([buildRecord()], { 1: [] });
    const ref = createRef<ProjectPanelHandle>();
    render(<ProjectPanel ref={ref} compact />);
    await waitFor(() => expect(screen.getByText('项目一')).toBeTruthy());
    let resolveRefresh: ((value: unknown) => void) | undefined;
    pageQueryMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        }),
    );

    act(() => ref.current?.revalidateVisible());
    await waitFor(() => expect(resolveRefresh).toBeDefined());
    act(() => {
      emitProjectChanged({
        operation: 'updated',
        project: {
          projectId: '1',
          projectType: AgentComponentTypeEnum.NormalProject,
          spaceId: '100',
        },
        patch: { name: '最新项目名' },
        origin: 'test',
        reason: 'rename',
      });
      resolveRefresh?.({
        code: SUCCESS_CODE,
        data: { records: [buildRecord()], total: 1 },
      });
    });

    await waitFor(() => expect(screen.getByText('最新项目名')).toBeTruthy());
    expect(screen.queryByText('项目一')).toBeNull();
  });

  it('置顶项目后本地列表立即聚拢置顶分组（无需刷新）', async () => {
    vi.mocked(apiUserProjectPin).mockResolvedValue({
      code: SUCCESS_CODE,
      data: null,
    } as never);
    // 首屏不带置顶；置顶成功后的收敛重拉回包里服务端已落置顶（读己之写）
    pageQueryMock
      .mockResolvedValueOnce({
        code: SUCCESS_CODE,
        data: {
          records: [
            buildRecord({ projectId: 1, name: '置顶甲', pinned: true }),
            buildRecord({ projectId: 2, name: '普通乙' }),
            buildRecord({ projectId: 3, name: '普通丙' }),
            buildRecord({ projectId: 4, name: '待置顶丁' }),
          ],
          total: 4,
        },
      })
      .mockResolvedValue({
        code: SUCCESS_CODE,
        data: {
          records: [
            buildRecord({ projectId: 1, name: '置顶甲', pinned: true }),
            buildRecord({ projectId: 2, name: '普通乙' }),
            buildRecord({ projectId: 3, name: '普通丙' }),
            buildRecord({ projectId: 4, name: '待置顶丁', pinned: true }),
          ],
          total: 4,
        },
      });
    render(<ProjectPanel />);
    await waitFor(() => expect(screen.getByText('待置顶丁')).toBeTruthy());

    // hover 行首槽中的置顶按钮与文件夹原位切换；直接点击后完成置顶
    const row = screen.getByText('待置顶丁').closest('[class*="row"]');
    expect(row).toBeTruthy();
    const pinButton = row!.querySelector<HTMLButtonElement>(
      'button[aria-label="PC.Components.ConversationContextMenu.pin"]',
    );
    expect(pinButton).toBeTruthy();
    await act(async () => {
      fireEvent.click(pinButton!);
    });

    // 置顶成功后本地立即重排：置顶项相邻且居前，普通项目垫后
    await waitFor(() => {
      const order = screen
        .getAllByText(/^(置顶甲|普通乙|普通丙|待置顶丁)$/)
        .map((el) => el.textContent);
      expect(order).toEqual(['置顶甲', '待置顶丁', '普通乙', '普通丙']);
    });
  });

  it('置顶回包丢失但后端已提交：收敛重拉后自动聚拢（无需手动刷新）', async () => {
    // 模拟响应链路丢失：请求 reject → 前端当作失败，不落本地标记
    vi.mocked(apiUserProjectPin).mockRejectedValue(new Error('network lost'));
    const unpinned = {
      code: SUCCESS_CODE,
      data: {
        records: [
          buildRecord({ projectId: 1, name: '已置顶甲', pinned: true }),
          buildRecord({ projectId: 2, name: '待置顶乙' }),
        ],
        total: 2,
      },
    };
    const committed = {
      code: SUCCESS_CODE,
      data: {
        records: [
          buildRecord({ projectId: 1, name: '已置顶甲', pinned: true }),
          buildRecord({ projectId: 2, name: '待置顶乙', pinned: true }),
        ],
        total: 2,
      },
    };
    // 首屏看不到置顶；toggle 失败后的收敛重拉读到后端真值（已置顶）
    pageQueryMock
      .mockResolvedValueOnce(unpinned)
      .mockResolvedValueOnce(committed);
    render(<ProjectPanel />);
    await waitFor(() => expect(screen.getByText('待置顶乙')).toBeTruthy());
    expect(
      screen
        .getByText('待置顶乙')
        .closest('[class*="row"]')
        ?.querySelector('[class*="folder-badge-pin"]'),
    ).toBeNull();

    const row = screen.getByText('待置顶乙').closest('[class*="row"]');
    await act(async () => {
      fireEvent.click(
        row!.querySelector<HTMLButtonElement>(
          'button[aria-label="PC.Components.ActionMenu.more"]',
        )!,
      );
    });
    await act(async () => {
      fireEvent.click(
        screen.getByText('PC.Components.ConversationContextMenu.pin'),
      );
    });

    // 失败路径不落乐观标记，但收敛重拉把服务端真值（已置顶、置顶排前）带回来
    await waitFor(() => {
      const order = screen
        .getAllByText(/^(已置顶甲|待置顶乙)$/)
        .map((el) => el.textContent);
      expect(order).toEqual(['已置顶甲', '待置顶乙']);
      expect(
        screen
          .getByText('待置顶乙')
          .closest('[class*="row"]')
          ?.querySelector('[class*="folder-badge-pin"]'),
      ).toBeTruthy();
    });
  });

  it('同号异类项目（projectId 跨类型撞车）：置顶互不串标记、React key 不撞', async () => {
    vi.mocked(apiUserProjectPin).mockResolvedValue({
      code: SUCCESS_CODE,
      data: null,
    } as never);
    // 两个 projectId 同为 94 的不同类型项目：UserApp「全栈九四」+ NormalProject「常规九四」
    const records = (pinnedRegular94 = false) => [
      buildRecord({
        projectId: 94,
        projectType: AgentComponentTypeEnum.UserApp,
        name: '全栈九四',
      }),
      buildRecord({
        projectId: 94,
        projectType: AgentComponentTypeEnum.NormalProject,
        name: '常规九四',
        pinned: pinnedRegular94 || undefined,
      }),
      buildRecord({ projectId: 2, name: '普通二' }),
    ];
    // 首屏无置顶；置顶后收敛重拉回包读到已提交真值（读己之写）
    pageQueryMock
      .mockResolvedValueOnce({
        code: SUCCESS_CODE,
        data: { records: records(), total: 3 },
      })
      .mockResolvedValue({
        code: SUCCESS_CODE,
        data: { records: records(true), total: 3 },
      });
    render(<ProjectPanel />);
    await waitFor(() => expect(screen.getByText('常规九四')).toBeTruthy());
    // 两行都在（复合键 React key 不互斥）
    expect(screen.getByText('全栈九四')).toBeTruthy();
    expect(screen.getByText('普通二')).toBeTruthy();

    // 置顶「常规九四」：只它亮图钉+排前，「全栈九四」不受影响
    const row = screen.getByText('常规九四').closest('[class*="row"]');
    await act(async () => {
      fireEvent.click(
        row!.querySelector<HTMLButtonElement>(
          'button[aria-label="PC.Components.ActionMenu.more"]',
        )!,
      );
    });
    await act(async () => {
      fireEvent.click(
        screen.getByText('PC.Components.ConversationContextMenu.pin'),
      );
    });
    await waitFor(() => {
      const order = screen
        .getAllByText(/^(全栈九四|常规九四|普通二)$/)
        .map((el) => el.textContent);
      expect(order).toEqual(['常规九四', '全栈九四', '普通二']);
      expect(
        screen
          .getByText('常规九四')
          .closest('[class*="row"]')
          ?.querySelector('[class*="folder-badge-pin"]'),
      ).toBeTruthy();
      expect(
        screen
          .getByText('全栈九四')
          .closest('[class*="row"]')
          ?.querySelector('[class*="folder-badge-pin"]'),
      ).toBeNull();
    });
  });

  it('跨页置顶/归档事件补丁：标记集合即时增删，零额外列表请求（bug 2475）', async () => {
    respondPage(defaultRecords(), defaultConversations());
    render(<ProjectPanel compact />);
    await waitFor(() => expect(screen.getByText('项目一')).toBeTruthy());

    // 历史会话页置顶「项目二」：事件补丁即时排前 + 亮图钉，无需手动刷新
    act(() => {
      emitProjectChanged({
        operation: 'updated',
        project: {
          projectId: '2',
          projectType: AgentComponentTypeEnum.NormalProject,
          spaceId: '100',
        },
        patch: { pinned: true },
        origin: 'test',
        reason: 'pin',
      });
    });
    expect(
      screen
        .getByText('项目二')
        .compareDocumentPosition(screen.getByText('项目一')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen
        .getByText('项目二')
        .closest('[class*="row"]')
        ?.querySelector('[class*="folder-badge-pin"]'),
    ).toBeTruthy();

    // 归档「项目二」：行即时从可见列表消失（侧栏不设归档查看入口）
    act(() => {
      emitProjectChanged({
        operation: 'updated',
        project: {
          projectId: '2',
          projectType: AgentComponentTypeEnum.NormalProject,
          spaceId: '100',
        },
        patch: { archived: true },
        origin: 'test',
        reason: 'archive',
      });
    });
    expect(screen.queryByText('项目二')).toBeNull();

    // 取消归档：行恢复可见（行仍在本地列表，补丁只需摘掉归档标记）
    act(() => {
      emitProjectChanged({
        operation: 'updated',
        project: {
          projectId: '2',
          projectType: AgentComponentTypeEnum.NormalProject,
          spaceId: '100',
        },
        patch: { archived: false },
        origin: 'test',
        reason: 'unarchive',
      });
    });
    expect(screen.getByText('项目二')).toBeTruthy();

    // 标记补丁全走本地集合收敛：除挂载首拉外不再发列表请求（无重复请求风暴；
    // 后续翻页/回流由 fetchPage 以服务端真值整体覆盖标记集合）
    expect(pageQueryMock).toHaveBeenCalledTimes(1);
  });

  it('项目详情菜单项：按类型跳对应详情页，未覆盖类型（PageApp）不展示', async () => {
    // 各类型单独挂载验证：antd Dropdown 展开过的菜单在 jsdom 不卸载，
    // 同屏多行会捞出多个同名菜单项干扰断言
    const openDetailOf = async (
      record: UserProjectTabItem,
      expectedPath: string,
    ) => {
      respondPage([record]);
      const view = render(<ProjectPanel />);
      await waitFor(() => expect(screen.getByText(record.name)).toBeTruthy());
      historyPush.mockClear();
      const row = screen.getByText(record.name).closest('[class*="row"]');
      await act(async () => {
        fireEvent.click(
          row!.querySelector<HTMLButtonElement>(
            'button[aria-label="PC.Components.ActionMenu.more"]',
          )!,
        );
      });
      await act(async () => {
        fireEvent.click(
          screen.getByText(
            'PC.Layouts.DynamicMenusLayout.NewHomeSection.projectDetail',
          ),
        );
      });
      expect(historyPush).toHaveBeenCalledWith(expectedPath);
      view.unmount();
    };

    // 跳转映射与 SpaceProjectManage 卡片点击一致，spaceId 取行数据自带
    await openDetailOf(
      buildRecord({
        projectId: 1,
        name: '常规一',
        projectType: AgentComponentTypeEnum.NormalProject,
      }),
      '/space/100/normal-project-detail/1',
    );
    await openDetailOf(
      buildRecord({
        projectId: 2,
        name: '全栈二',
        projectType: AgentComponentTypeEnum.UserApp,
      }),
      '/space/100/app-project-detail/2',
    );
    await openDetailOf(
      buildRecord({
        projectId: 3,
        name: '三方三',
        projectType: AgentComponentTypeEnum.ThirdApp,
      }),
      '/space/100/third-app-detail/3',
    );

    // PageApp 无详情页契约：菜单不出现项目详情项，也不发生跳转
    respondPage([
      buildRecord({
        projectId: 4,
        name: '网页四',
        projectType: AgentComponentTypeEnum.PageApp,
      }),
    ]);
    render(<ProjectPanel />);
    await waitFor(() => expect(screen.getByText('网页四')).toBeTruthy());
    historyPush.mockClear();
    const row = screen.getByText('网页四').closest('[class*="row"]');
    await act(async () => {
      fireEvent.click(
        row!.querySelector<HTMLButtonElement>(
          'button[aria-label="PC.Components.ActionMenu.more"]',
        )!,
      );
    });
    expect(
      screen.queryByText(
        'PC.Layouts.DynamicMenusLayout.NewHomeSection.projectDetail',
      ),
    ).toBeNull();
    expect(historyPush).not.toHaveBeenCalled();
  });
});
