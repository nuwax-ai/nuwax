import { cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/services/i18nRuntime', () => ({ dict: (key: string) => key }));
vi.mock('@/components/MarkdownRenderer/index.less', () => ({
  default: new Proxy({}, { get: (_target, key) => String(key) }),
}));
vi.mock('@/components/MarkdownRenderer/ds-markdown.css', () => ({}));
vi.mock('ds-markdown/katex.css', () => ({}));
vi.mock('@/components/MarkdownCustomProcess', () => ({ default: () => null }));
vi.mock('@/components/MarkdownCustomProcessGroup', () => ({
  default: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}));
vi.mock('@/components/MarkdownCustomThink', () => ({ default: () => null }));
vi.mock('@/components/MarkdownRenderer/TaskResult', () => ({
  default: ({ children }: React.PropsWithChildren) => (
    <span data-testid="task-result">{children}</span>
  ),
}));
vi.mock('umi', () => ({
  history: { push: vi.fn() },
  useModel: () => ({ isAppSidebarMode: false }),
}));

import MarkdownRenderer, {
  PureMarkdownRenderer,
} from '@/components/MarkdownRenderer';
import MarkdownRenderBoundary from '@/components/MarkdownRenderer/MarkdownRenderBoundary';
import useMarkdownRender from '@/hooks/useMarkdownRender';

const jsxTag = '<input type="file" ref={fileInputRef} />';

const StreamingAnswer = ({ answer }: { answer: string }) => {
  const { markdownRef, messageIdRef } = useMarkdownRender({
    id: 'stream',
    answer,
    thinking: '',
  });
  return (
    <MarkdownRenderer
      id={messageIdRef.current}
      answer={answer}
      markdownRef={markdownRef}
    />
  );
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Markdown 原始 JSX 安全渲染', () => {
  it('短 JSX 与围栏外的 JSX 保留原始标签，正常 HTML 和业务标签仍可用', async () => {
    const markdown = `正常 **粗体**\n\n\`\`\`js\nconst n = 1;\n\`\`\`\n\n${jsxTag}\n\n<div>正常 HTML</div>\n\n<task-result>产物</task-result>`;
    const { container, getByTestId } = render(
      <PureMarkdownRenderer id="history" disableTyping>
        {markdown}
      </PureMarkdownRenderer>,
    );
    await waitFor(() => expect(container.textContent).toContain(jsxTag));
    expect(container.querySelector('strong')?.textContent).toBe('粗体');
    expect(container.textContent).toContain('const n = 1;');
    expect(container.textContent).toContain('正常 HTML');
    expect(getByTestId('task-result').textContent).toBe('产物');
    expect(
      container.querySelector('[data-testid="markdown-render-fallback"]'),
    ).toBeNull();
  });

  it('流式增量到达 JSX 属性时不抛错、不丢失标签', async () => {
    const { container, rerender } = render(
      <StreamingAnswer answer="开始\n\n" />,
    );
    rerender(<StreamingAnswer answer={`开始\n\n${jsxTag}`} />);
    await waitFor(() => expect(container.textContent).toContain(jsxTag));
    expect(
      container.querySelector('[data-testid="markdown-render-fallback"]'),
    ).toBeNull();
  });

  it('共用渲染器对大段源码保留原文，流式增量不反复切换渲染模式', async () => {
    const source = [
      "import React from 'react';",
      ...Array.from(
        { length: 120 },
        (_, index) => `const C${index} = () => <div>示例内容 ${index}</div>;`,
      ),
    ].join('\n');
    const { container, rerender } = render(<StreamingAnswer answer={source} />);
    expect(
      container.querySelector('[data-testid="markdown-large-source"]')
        ?.textContent,
    ).toBe(source);
    const next = `${source}\n\`\`\`\n`;
    rerender(<StreamingAnswer answer={next} />);
    expect(
      container.querySelector('[data-testid="markdown-large-source"]')
        ?.textContent,
    ).toBe(next);

    rerender(
      <PureMarkdownRenderer id="detail" disableTyping>
        {source}
      </PureMarkdownRenderer>,
    );
    expect(
      container.querySelector('[data-testid="markdown-large-source"]')
        ?.textContent,
    ).toBe(source);
  });

  it('单条内容发生其他渲染错误时保留原文并允许更换消息后恢复', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Problem = ({ fail }: { fail: boolean }) => {
      if (fail) throw new Error('broken markdown');
      return <span>正常消息</span>;
    };
    const { getByTestId, getByText, rerender } = render(
      <MarkdownRenderBoundary source={jsxTag} resetKey="one">
        <Problem fail />
      </MarkdownRenderBoundary>,
    );
    expect(getByTestId('markdown-render-fallback').textContent).toBe(jsxTag);
    rerender(
      <MarkdownRenderBoundary source="正常消息" resetKey="two">
        <Problem fail={false} />
      </MarkdownRenderBoundary>,
    );
    expect(getByText('正常消息')).toBeTruthy();
  });
});
