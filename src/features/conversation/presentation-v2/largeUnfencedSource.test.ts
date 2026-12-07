import { isLargeUnfencedJsxSource } from '@/components/MarkdownRenderer/largeUnfencedSource';
import { describe, expect, it } from 'vitest';

const source = [
  "import React from 'react';",
  ...Array.from(
    { length: 100 },
    (_, index) =>
      `const Component${index} = () => <div className="row">示例内容 ${index}</div>;`,
  ),
  'export default Component0;',
].join('\n');

describe('大段未围栏 JSX 的渲染保护', () => {
  it('识别包含大量 JSX 的未围栏源码', () => {
    expect(isLargeUnfencedJsxSource(source)).toBe(true);
  });

  it('保留已有代码围栏和普通 Markdown 的渲染', () => {
    expect(isLargeUnfencedJsxSource(`\`\`\`tsx\n${source}\n\`\`\``)).toBe(
      false,
    );
    expect(
      isLargeUnfencedJsxSource(`示例说明\n${'普通内容\n'.repeat(1000)}`),
    ).toBe(false);
    expect(
      isLargeUnfencedJsxSource(
        'import React from "react";\nconst App = () => <div />;',
      ),
    ).toBe(false);
  });
});
