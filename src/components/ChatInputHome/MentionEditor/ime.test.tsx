import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MentionEditor from './index';

vi.mock('@/services/i18nRuntime', () => ({ t: (key: string) => key }));
vi.mock('./index.less', () => ({ default: {} }));
vi.mock('../AtResourcePopup', () => ({ default: () => null }));
vi.mock('../CapabilityModal', () => ({ default: () => null }));
vi.mock('../CapabilityModal/icons', () => ({ CAPABILITY_MENU_ICON_SVGS: {} }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('会话编辑器的输入法回车', () => {
  it('Safari 先结束组字再派发回车时只上屏，下一次回车才发送', () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const onPressEnter = vi.fn();
    const { container } = render(
      <MentionEditor
        autoFocus={false}
        onChange={onChange}
        onPaste={vi.fn()}
        onPressEnter={onPressEnter}
      />,
    );
    const editor = container.querySelector('[contenteditable="true"]')!;
    fireEvent.compositionStart(editor);
    editor.textContent = '你好';
    fireEvent.compositionEnd(editor, { data: '你好' });
    expect(onChange).toHaveBeenLastCalledWith('你好');

    const confirmingEnter = new KeyboardEvent('keydown', {
      key: 'Enter',
      keyCode: 13,
      bubbles: true,
      cancelable: true,
    });
    fireEvent(editor, confirmingEnter);
    expect(onPressEnter).not.toHaveBeenCalled();
    expect(confirmingEnter.defaultPrevented).toBe(false);

    act(() => vi.runAllTimers());
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13 });
    expect(onPressEnter).toHaveBeenCalledTimes(1);
  });

  it('组字期间及原生事件标记为输入法确认时不发送，修饰键回车仍换行', () => {
    vi.useFakeTimers();
    const onPressEnter = vi.fn();
    const { container } = render(
      <MentionEditor
        autoFocus={false}
        onPaste={vi.fn()}
        onPressEnter={onPressEnter}
      />,
    );
    const editor = container.querySelector('[contenteditable="true"]')!;
    fireEvent.compositionStart(editor);
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13 });
    fireEvent.compositionEnd(editor);
    act(() => vi.runAllTimers());
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 229 });
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13, isComposing: true });
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13, shiftKey: true });
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 13, ctrlKey: true });
    expect(onPressEnter).not.toHaveBeenCalled();
  });
});
