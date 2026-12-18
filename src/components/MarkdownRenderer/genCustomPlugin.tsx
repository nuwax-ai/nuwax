/* eslint-disable react-hooks/rules-of-hooks */
import { dict } from '@/services/i18nRuntime';
import { Button } from 'antd';
import classNames from 'classnames';
import { CodeBlockActions, useThemeState } from 'ds-markdown';
import { createBuildInPlugin } from 'ds-markdown/plugins';
import { history, useModel } from 'umi';
import MarkdownCustomProcess from '../MarkdownCustomProcess';
import MarkdownCustomProcessGroup from '../MarkdownCustomProcessGroup';
import MarkdownCustomThink from '../MarkdownCustomThink';
import styles from './index.less';
import OptimizedImage from './OptimizedImage';
import rehypeRawSafeRefs from './rehypeRawSafeRefs';
import remarkFixCjkAutolinks from './remarkFixCjkAutolinks';
import TaskResult from './TaskResult';
import { extractTableToMarkdown } from './utils';
const cx = classNames.bind(styles);

interface ConversationDetailLinkProps {
  conversationId?: string | number;
  agentId?: string | number;
}

const ConversationDetailLink: React.FC<ConversationDetailLinkProps> = ({
  conversationId,
  agentId,
}) => {
  const { isAppSidebarMode } = useModel('useOpenApp');
  const targetConversationId = Number(conversationId);
  const targetAgentId = Number(agentId);

  if (!targetConversationId || !targetAgentId) {
    return null;
  }

  return (
    <Button
      type="link"
      size="small"
      style={{ paddingInline: 4, verticalAlign: 'baseline' }}
      onClick={() =>
        history.push(
          isAppSidebarMode
            ? `/app/chat/${targetAgentId}/${targetConversationId}`
            : `/home/chat/${targetConversationId}/${targetAgentId}`,
        )
      }
    >
      {dict('PC.Components.MarkdownRenderer.viewTaskDetails')}
    </Button>
  );
};

// 用插件机制传递自定义components
export default (
  conversationId: string | number = '',
  collapseProcessGroups = false,
  autoCollapseEnabled = true,
) => {
  return createBuildInPlugin({
    remarkPlugin: remarkFixCjkAutolinks,
    rehypePlugin: [rehypeRawSafeRefs],
    components: {
      style: () => null, // 禁用 style 标签渲染，防止样式污染
      script: () => null, // 禁用 script 标签，增强安全性
      iframe: () => null, // srcdoc runs scripts in the app origin
      frame: () => null,
      object: () => null,
      embed: () => null,
      html: ({ children }: any) => <>{children}</>, // 处理可能存在的 html 标签包裹
      conversation: (props: any) => {
        const properties = props.node?.properties || {};
        const targetConversationId =
          props.id ??
          props.conversationId ??
          properties.id ??
          properties.conversationId;
        const targetAgentId =
          props.agentid ??
          props.agentId ??
          properties.agentid ??
          properties.agentId;

        return (
          <ConversationDetailLink
            conversationId={targetConversationId}
            agentId={targetAgentId}
          />
        );
      },
      // 确保使用一致的组件名称格式
      'markdown-custom-process': (props: any) => {
        const node = props.node;
        const properties = node?.properties || {};

        // 终极安全提取：同时兼容 props 根级和 node.properties 下的驼峰及全小写命名
        const actualExecuteId =
          props.executeid ||
          props.executeId ||
          properties.executeid ||
          properties.executeId;
        const actualType = props.type || properties.type;
        const actualStatus = props.status || properties.status;
        const actualName = props.name || properties.name;

        const {
          end: { offset: endOffset },
          start: { offset: startOffset },
        } = node?.position || {};
        const processKey = `${startOffset}-${endOffset}-process`;

        return (
          <MarkdownCustomProcess
            conversationId={conversationId}
            key={processKey}
            dataKey={processKey}
            type={actualType}
            status={actualStatus}
            executeId={actualExecuteId}
            name={(() => {
              try {
                return decodeURIComponent(actualName || '');
              } catch {
                // Handle malformed URI sequences gracefully
                return actualName || '';
              }
            })()}
          />
        );
      },
      'markdown-custom-process-group': ({ children, ...props }: any) => {
        const properties = props.node?.properties || {};
        const autoCollapse =
          props.autocollapse ??
          props.autoCollapse ??
          properties.autocollapse ??
          properties.autoCollapse;
        const terminal = props.terminal ?? properties.terminal;

        return (
          <MarkdownCustomProcessGroup
            autoCollapse={
              autoCollapseEnabled &&
              String(autoCollapse).toLowerCase() === 'true'
            }
            defaultCollapsed={collapseProcessGroups}
            terminal={String(terminal).toLowerCase() === 'true'}
          >
            {children}
          </MarkdownCustomProcessGroup>
        );
      },
      // 思考块按流式位置内联渲染：content 为 URL 编码的思考文本，
      // status/autoCollapse 属性语义与工具调用组一致
      'markdown-custom-think': ({ ...props }: any) => {
        const node = props.node;
        const properties = node?.properties || {};
        const autoCollapse =
          props.autocollapse ??
          props.autoCollapse ??
          properties.autocollapse ??
          properties.autoCollapse;
        const status = props.status ?? properties.status;
        const rawContent = props.content ?? properties.content ?? '';

        let content = rawContent;
        try {
          content = decodeURIComponent(rawContent);
        } catch {
          // 容忍非法编码序列，原样展示
        }

        const {
          end: { offset: endOffset },
          start: { offset: startOffset },
        } = node?.position || {};
        const thinkKey = `${startOffset}-${endOffset}-think`;

        return (
          <MarkdownCustomThink
            key={thinkKey}
            content={content}
            status={status}
            autoCollapse={String(autoCollapse).toLowerCase() === 'true'}
            defaultCollapsed={collapseProcessGroups}
          />
        );
      },
      table: ({ children, node }: any) => {
        const { theme, codeBlock: { headerActions = false } = {} } =
          useThemeState();
        const {
          end: { offset: endOffset },
          start: { offset: startOffset },
        } = node?.position || {};
        const listKey = `${startOffset}-${endOffset}-list`;

        // 通过表格反向提取内容并转为 markdown 文档文本格式
        const tableMDContent = extractTableToMarkdown(children);

        return (
          <div key={listKey} data-key={listKey} style={{ display: 'block' }}>
            <div className={styles['table-wrapper']}>
              <div className={`md-code-block md-code-block-${theme}`}>
                {headerActions && (
                  <div className="md-code-block-banner-wrap">
                    <div className="md-code-block-banner md-code-block-banner-lite">
                      <>
                        <div className="md-code-block-language">
                          {dict(
                            'PC.Components.MarkdownRenderer.tableCodeBlock',
                          )}
                        </div>
                        <CodeBlockActions
                          language="markdown"
                          codeContent={tableMDContent}
                        />
                      </>
                    </div>
                  </div>
                )}
                <div className="md-code-block-content scrollbar">
                  <table className={cx(styles['markdown-table'])}>
                    {children}
                  </table>
                </div>
              </div>
            </div>
          </div>
        );
      },
      img: ({ src, alt, title, node }: any) => {
        if (!src) return null;
        const {
          end: { offset: endOffset },
          start: { offset: startOffset },
        } = node?.position || {};
        const imageKey = `${startOffset}-${endOffset}-img`;
        return (
          <OptimizedImage
            key={imageKey}
            dataKey={imageKey}
            containerClassNames={styles['markdown-image-container']}
            src={src}
            alt={alt}
            title={title}
          />
        );
      },
      // 支持自定义 task-result 标签
      'task-result': ({ children, node }: any) => {
        return (
          <TaskResult node={node} conversationId={conversationId}>
            {children}
          </TaskResult>
        );
      },
      // 支持自定义 agent-info 标签
      'agent-info': ({ children, ...props }: any) => {
        const node = props.node;
        const properties = node?.properties || {};
        const name = props.name || properties.name || '';
        const icon = props.icon || properties.icon || '';
        const hasIcon = icon && icon !== 'null';
        return (
          <>
            <div className={cx(styles['agent-info-container'])}>
              {hasIcon && (
                <img
                  className={cx(styles['agent-info-icon'])}
                  src={icon}
                  alt=""
                />
              )}
              {name && (
                <span className={cx(styles['agent-info-name'])}>{name}</span>
              )}
            </div>
            {children}
          </>
        );
      },
      p: ({ children }: any) => {
        return <div className={styles['markdown-paragraph']}>{children}</div>;
      },
    },
    id: Symbol('custom-plugin'),
    type: 'custom',
  });
};
