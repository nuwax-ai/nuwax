import SupplierModelNameAutoComplete from '@/components/business-component/CreateModel/SupplierModelNameAutoComplete';
import type { ModelProviderInfo } from '@/types/interfaces/model';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Form } from 'antd';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(cleanup);

const provider = {
  models: [{ id: 'model-id', name: '供应商模型' }],
} as ModelProviderInfo;

function ModelNameForm({
  onFinish,
  onPick = () => {},
}: {
  onFinish: (values: { name: string }) => void;
  onPick?: (modelId: string) => void;
}) {
  return (
    <Form onFinish={onFinish} aria-label="模型配置">
      <Form.Item
        name="name"
        rules={[{ required: true, message: '请输入模型名称' }]}
      >
        <SupplierModelNameAutoComplete
          placeholder="模型名称"
          currentProvider={provider}
          supplierNameOptionsDisplayed={[
            { value: 'model-id', label: '供应商模型' },
          ]}
          setSupplierNameOptionsFilter={() => {}}
          applySupplierModelLinkageOnDropdownPick={onPick}
          clearSupplierModelLinkedFields={() => {}}
        />
      </Form.Item>
      <button type="submit">确认</button>
    </Form>
  );
}

describe('模型名称表单', () => {
  it('输入后无需失焦即可清除必填错误并提交', async () => {
    const onFinish = vi.fn();
    render(<ModelNameForm onFinish={onFinish} />);
    const form = screen.getByRole('form', { name: '模型配置' });
    const input = screen.getByRole('combobox');
    fireEvent.submit(form);
    expect(await screen.findByText('请输入模型名称')).toBeInTheDocument();

    input.focus();
    fireEvent.change(input, { target: { value: 'mimo-v2.6-flash' } });
    await waitFor(() =>
      expect(screen.queryByText('请输入模型名称')).not.toBeInTheDocument(),
    );
    fireEvent.submit(form);
    await waitFor(() =>
      expect(onFinish).toHaveBeenCalledWith({ name: 'mimo-v2.6-flash' }),
    );
    expect(document.activeElement).toBe(input);
  });

  it('选择供应商模型后表单保存名称并触发联动', async () => {
    const onFinish = vi.fn();
    const onPick = vi.fn();
    render(<ModelNameForm onFinish={onFinish} onPick={onPick} />);
    fireEvent.mouseDown(screen.getByRole('combobox'));
    fireEvent.click(await screen.findByTitle('供应商模型'));
    expect(onPick).toHaveBeenCalledWith('model-id');
    fireEvent.submit(screen.getByRole('form', { name: '模型配置' }));
    await waitFor(() =>
      expect(onFinish).toHaveBeenCalledWith({ name: '供应商模型' }),
    );
  });

  it('清空后重新输入模型标识，失焦仍可联动', async () => {
    const onPick = vi.fn();
    render(<ModelNameForm onFinish={() => {}} onPick={onPick} />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: '临时名称' } });
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.change(input, { target: { value: 'model-id' } });
    fireEvent.blur(input);
    await waitFor(() => expect(onPick).toHaveBeenCalledWith('model-id'));
  });
});
