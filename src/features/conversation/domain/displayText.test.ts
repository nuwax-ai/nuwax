import { describe, expect, it } from 'vitest';
import {
  hasVisibleDisplayText,
  stripProcessTagsDuplicatedIn,
} from './displayText';

const card = (executeId: string) =>
  `<div><markdown-custom-process executeId="${executeId}" type="Mcp" status="FINISHED"></markdown-custom-process></div>`;

describe('hasVisibleDisplayText', () => {
  it.each([
    ['', false],
    ['&#8203;', false],
    ['&#8203;<br>&#8203;', false],
    ['&#60;br&#62;', true],
    ['A', true],
  ])('%j -> %s', (input, expected) => {
    expect(hasVisibleDisplayText(input)).toBe(expected);
  });
});

describe('stripProcessTagsDuplicatedIn', () => {
  const reference = `${card('e1')}\n\n${card('e2')}`;

  it('去掉重复卡后前后各留一个空行，下一行内容的缩进保留', () => {
    expect(
      stripProcessTagsDuplicatedIn(
        `说明\n\n${card('e1')}\n\n- 列表`,
        reference,
      ),
    ).toBe('说明\n\n- 列表');
    expect(
      stripProcessTagsDuplicatedIn(
        `说明\n\n${card('e1')}\n\n    indented()`,
        reference,
      ),
    ).toBe('说明\n\n    indented()');
    // 代码块里的多空行原样保留
    const code = '```python\na = 1\n\n\n\nb = 2\n```';
    expect(
      stripProcessTagsDuplicatedIn(
        `${card('e1')}\n\n说明\n\n${code}`,
        reference,
      ),
    ).toBe(`说明\n\n${code}`);
  });

  it('卡片在开头：去掉后从下一行内容（含其缩进）开始', () => {
    expect(
      stripProcessTagsDuplicatedIn(`${card('e1')}\n\n\n    code`, reference),
    ).toBe('    code');
    expect(
      stripProcessTagsDuplicatedIn(`${card('e1')}\n\n说明`, reference),
    ).toBe('说明');
  });

  it('卡片前的代码缩进不受影响', () => {
    expect(
      stripProcessTagsDuplicatedIn(
        `    before\n\n${card('e1')}\n\nafter`,
        reference,
      ),
    ).toBe('    before\n\nafter');
  });

  it('没有命中重复卡时原样返回', () => {
    const text = `   leading\n\n${card('e9')}\n\n    code\n\n\n    more`;
    expect(stripProcessTagsDuplicatedIn(text, reference)).toBe(text);
  });

  it('本地没有的卡保留', () => {
    expect(
      stripProcessTagsDuplicatedIn(
        `${card('e1')}\n\n${card('e3')}\n\n回答`,
        reference,
      ),
    ).toBe(`${card('e3')}\n\n回答`);
  });
});
