import React from 'react';

type Props = {
  children: React.ReactNode;
  source: string;
  resetKey: string;
};

/** 单条消息解析失败时保留原文，避免把整个会话切回另一套渲染器。 */
export default class MarkdownRenderBoundary extends React.Component<
  Props,
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('[MarkdownRenderer] rendering failed', error);
  }

  componentDidUpdate(previous: Props) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  render() {
    return this.state.failed ? (
      <pre
        data-testid="markdown-render-fallback"
        style={{ overflow: 'auto', whiteSpace: 'pre-wrap' }}
      >
        {this.props.source}
      </pre>
    ) : (
      this.props.children
    );
  }
}
