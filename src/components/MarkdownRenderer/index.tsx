import { BulbOutlined, DownOutlined } from '@ant-design/icons';
import classNames from 'classnames';
// import 'highlight.js/styles/github.css';
import { dict } from '@/services/i18nRuntime';
import React, { memo, useMemo, useRef, useState } from 'react';

import styles from './index.less';

// 导入类型定义
import type { MarkdownRendererProps } from '@/types/interfaces/markdownRender';

import mermaidPlugin, {
  mermaidConfig,
} from '@/plugins/ds-markdown-mermaid-plugin';
import { MessageStatusEnum } from '@/types/enums/common';
import DsMarkdown, { ConfigProvider, MarkdownCMD } from 'ds-markdown'; // 新增：引入ds-markdown
import 'ds-markdown/katex.css';
import { katexPlugin } from 'ds-markdown/plugins'; // 新增：引入插件创建方法
import './ds-markdown.css';
import genCustomPlugin from './genCustomPlugin';
import { getMarkdownLocale, getSafeCurrentLang } from './getMarkdownLocale';
import { isLargeUnfencedJsxSource } from './largeUnfencedSource';
import MarkdownRenderBoundary from './MarkdownRenderBoundary';
import { replaceMathBracket, unwrapLatexInlineCode } from './utils';

const cx = classNames.bind(styles);
/**
 * Markdown 渲染器组件
 * 使用 ds-markdown 提供流式渲染支持
 *
 * 注意：此组件每次内容更新都会重新渲染整个 DOM 树
 * 如需增量渲染，请使用 IncrementalMarkdownRenderer 组件
 */
const MarkdownRenderer: React.FC<MarkdownRendererProps> = memo(
  ({
    id: requestId = '',
    conversationId = '',
    className,
    markdownRef,
    headerActions = true,
    disableTyping = true,
    theme = 'light',
    thinking = '',
    answer = '',
    status,
    thinkingFinished,
    collapseProcessGroups = false,
    autoCollapseEnabled = true,
  }: MarkdownRendererProps) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const hasThinking = !!thinking && thinking.trim() !== '';
    // 正文与思考流可能交错到达，不能以已有正文作为思考结束依据。
    // 对旧消息（未携带 thinkingFinished）保留原有终态兼容逻辑。
    const isThinkingFinished =
      thinkingFinished ??
      (status !== MessageStatusEnum.Incomplete &&
        status !== MessageStatusEnum.Loading);

    const containerRef = useRef<HTMLDivElement>(null);
    const plugins = useMemo(
      () => [
        mermaidPlugin,
        katexPlugin,
        genCustomPlugin(
          conversationId,
          collapseProcessGroups,
          autoCollapseEnabled,
        ),
      ],
      [conversationId, collapseProcessGroups, autoCollapseEnabled],
    );
    // 使用导入的 mermaidConfig，而不是重新创建
    const mermaidProvider = useMemo(() => mermaidConfig, []);
    const currentLang = getSafeCurrentLang();
    const markdownLocale = useMemo(() => getMarkdownLocale(), [currentLang]);
    const sourceModeRef = useRef({ id: requestId, enabled: false });
    if (sourceModeRef.current.id !== requestId) {
      sourceModeRef.current = { id: requestId, enabled: false };
    }
    // 一旦改为原文展示，当前消息保持该模式，避免流式增量中卸载后重挂
    // MarkdownCMD 导致前半段正文丢失或再次触发重解析。
    if (isLargeUnfencedJsxSource(answer)) sourceModeRef.current.enabled = true;
    const showSourceAsText = sourceModeRef.current.enabled;

    return (
      <div
        ref={containerRef}
        key={`${requestId}`}
        id={`${requestId}`}
        data-key={`${requestId}`}
        className={cx(styles['markdown-container'], className)}
      >
        <MarkdownRenderBoundary source={answer} resetKey={String(requestId)}>
          <ConfigProvider
            key={currentLang}
            locale={markdownLocale}
            mermaidConfig={mermaidProvider}
          >
            {/* 用ds-markdown替换react-markdown，传递自定义components插件 */}
            <div
              className={cx(styles['markdown-cmd-container'], {
                [styles['thinking-collapsed']]: !isExpanded,
              })}
            >
              {hasThinking && (
                <div
                  className={styles['thinking-header']}
                  onClick={() => setIsExpanded(!isExpanded)}
                >
                  <BulbOutlined className={styles['thinking-icon']} />
                  <span className={styles['thinking-title']}>
                    {!isThinkingFinished
                      ? dict('PC.Components.MarkdownRenderer.thinking')
                      : dict('PC.Components.MarkdownRenderer.thought')}
                  </span>
                  <DownOutlined
                    className={cx(styles['expand-icon'], {
                      [styles['is-expanded']]: isExpanded,
                    })}
                  />
                </div>
              )}
              {showSourceAsText ? (
                <pre
                  data-testid="markdown-large-source"
                  style={{ maxHeight: 480, overflow: 'auto' }}
                >
                  <code>{answer}</code>
                </pre>
              ) : (
                <MarkdownCMD
                  ref={markdownRef}
                  timerType="requestAnimationFrame"
                  interval={12}
                  plugins={plugins}
                  codeBlock={{ headerActions }}
                  theme={theme}
                  math={{
                    splitSymbol: 'bracket',
                    replaceMathBracket,
                  }}
                  disableTyping={disableTyping}
                />
              )}
            </div>
          </ConfigProvider>
        </MarkdownRenderBoundary>
      </div>
    );
  },
  (prevProps, nextProps) => {
    return (
      prevProps.id === nextProps.id &&
      prevProps.thinking === nextProps.thinking &&
      prevProps.answer === nextProps.answer &&
      prevProps.status === nextProps.status &&
      prevProps.thinkingFinished === nextProps.thinkingFinished &&
      prevProps.theme === nextProps.theme &&
      prevProps.collapseProcessGroups === nextProps.collapseProcessGroups &&
      prevProps.conversationId === nextProps.conversationId
    );
  },
);

const PureMarkdownRenderer = memo(
  ({
    id: requestId = '',
    className = '',
    children,
    theme = 'light',
    disableTyping = false,
    interval = 30,
    timerType = 'requestAnimationFrame',
    conversationId = '',
  }: {
    id: string;
    theme?: 'light' | 'dark';
    className?: string;
    children: string;
    disableTyping?: boolean;
    interval?: number;
    timerType?: 'requestAnimationFrame' | 'setTimeout';
    conversationId?: string | number;
  }) => {
    const plugins = useMemo(
      () => [katexPlugin, genCustomPlugin(conversationId)],
      [conversationId],
    );
    // 文件预览：拆开反引号包着的 LaTeX，再按 $ 定界符渲染
    const markdownChildren = useMemo(
      () => unwrapLatexInlineCode(children),
      [children],
    );
    const currentLang = getSafeCurrentLang();
    const markdownLocale = useMemo(() => getMarkdownLocale(), [currentLang]);
    const showSourceAsText = isLargeUnfencedJsxSource(children);
    return (
      <div
        key={`${requestId}`}
        id={`${requestId}`}
        data-key={`${requestId}`}
        className={cx(styles['markdown-container'], className)}
      >
        <MarkdownRenderBoundary source={children} resetKey={String(requestId)}>
          <ConfigProvider key={currentLang} locale={markdownLocale}>
            {showSourceAsText ? (
              <pre
                data-testid="markdown-large-source"
                style={{ maxHeight: 480, overflow: 'auto' }}
              >
                <code>{children}</code>
              </pre>
            ) : (
              <DsMarkdown
                interval={interval}
                timerType={timerType}
                disableTyping={disableTyping}
                plugins={plugins}
                codeBlock={{ headerActions: false }}
                theme={theme}
                // 文件预览 MD 通常直接写 $...$ / $$...$$，用 dollar 模式跳过括号预处理，
                // 避免误伤 $\sqrt[3]{x}$、$f'(x)$ 等含 [] / () 的公式
                math={{
                  splitSymbol: 'dollar',
                }}
              >
                {markdownChildren}
              </DsMarkdown>
            )}
          </ConfigProvider>
        </MarkdownRenderBoundary>
      </div>
    );
  },
  (prevProps, nextProps) => {
    return (
      prevProps.id === nextProps.id &&
      prevProps.theme === nextProps.theme &&
      prevProps.children === nextProps.children &&
      prevProps.disableTyping === nextProps.disableTyping &&
      prevProps.conversationId === nextProps.conversationId
    );
  },
);

export { MarkdownRenderer, PureMarkdownRenderer };
export default MarkdownRenderer;
