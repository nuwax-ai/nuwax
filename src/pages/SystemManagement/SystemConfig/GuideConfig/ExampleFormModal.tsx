import { XModalForm } from '@/components/ProComponents';
import { dict } from '@/services/i18nRuntime';
import {
  GuideConfigStatusEnum,
  type GuideConfigCategory,
  type GuideConfigFormValues,
  type GuideConfigItem,
} from '@/types/interfaces/guideConfig';
import { InfoCircleOutlined } from '@ant-design/icons';
import {
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { Form, Switch, Tooltip } from 'antd';
import React, { useEffect, useMemo } from 'react';

interface ExampleFormModalProps {
  open: boolean;
  /** 被编辑的示例；为空时新增 */
  record?: GuideConfigItem | null;
  /** 当前业务类型的可用分类 */
  categories: GuideConfigCategory[];
  onCancel: () => void;
  /** 返回 true 关闭弹窗 */
  onFinish: (values: GuideConfigFormValues) => Promise<boolean>;
}

/**
 * 新增 / 编辑引导示例
 *
 * 名称仅用于管理端与 App 端识别，列表不单独展示；提示词是 App 端点选后填入输入框的内容。
 */
const ExampleFormModal: React.FC<ExampleFormModalProps> = ({
  open,
  record,
  categories,
  onCancel,
  onFinish,
}) => {
  const [form] = Form.useForm<GuideConfigFormValues>();

  const categoryOptions = useMemo(
    () =>
      categories.map((category) => ({
        label: category.name,
        value: category.id,
      })),
    [categories],
  );

  useEffect(() => {
    if (!open) return;
    form.setFieldsValue(
      record
        ? {
            name: record.name,
            prompt: record.prompt,
            categoryId: record.categoryId ?? undefined,
            status: record.status as GuideConfigStatusEnum,
          }
        : {
            name: '',
            prompt: '',
            categoryId: undefined,
            status: GuideConfigStatusEnum.Enabled,
          },
    );
  }, [open, record, form]);

  return (
    <XModalForm<GuideConfigFormValues>
      title={dict(
        record
          ? 'PC.Pages.SystemConfigGuideConfig.editTitle'
          : 'PC.Pages.SystemConfigGuideConfig.addTitle',
      )}
      open={open}
      form={form}
      width={520}
      isKeyPressSubmit={false}
      modalProps={{ destroyOnHidden: true, onCancel }}
      onFinish={async (values) =>
        onFinish({
          name: values.name.trim(),
          prompt: values.prompt.trim(),
          categoryId: values.categoryId ?? 0,
          status: values.status,
        })
      }
    >
      <ProFormText
        name="name"
        label={dict('PC.Pages.SystemConfigGuideConfig.nameLabel')}
        placeholder={dict('PC.Pages.SystemConfigGuideConfig.namePlaceholder')}
        fieldProps={{ maxLength: 100, showCount: true }}
        rules={[
          {
            required: true,
            whitespace: true,
            message: dict('PC.Pages.SystemConfigGuideConfig.nameRequired'),
          },
        ]}
      />
      <ProFormTextArea
        name="prompt"
        label={dict('PC.Pages.SystemConfigGuideConfig.promptLabel')}
        placeholder={dict('PC.Pages.SystemConfigGuideConfig.promptPlaceholder')}
        fieldProps={{
          maxLength: 200,
          showCount: true,
          autoSize: { minRows: 3, maxRows: 6 },
        }}
        rules={[
          {
            required: true,
            whitespace: true,
            message: dict('PC.Pages.SystemConfigGuideConfig.promptRequired'),
          },
        ]}
      />
      <ProFormSelect
        name="categoryId"
        label={dict('PC.Pages.SystemConfigGuideConfig.categoryLabel')}
        placeholder={dict(
          'PC.Pages.SystemConfigGuideConfig.categoryPlaceholder',
        )}
        options={categoryOptions}
        allowClear
      />
      <Form.Item
        name="status"
        label={
          <span
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            {dict('PC.Pages.SystemConfigGuideConfig.statusLabel')}
            <Tooltip title={dict('PC.Pages.SystemConfigGuideConfig.statusTip')}>
              <InfoCircleOutlined style={{ color: '#86909c' }} />
            </Tooltip>
          </span>
        }
        valuePropName="checked"
        getValueProps={(value: number) => ({
          checked: value === GuideConfigStatusEnum.Enabled,
        })}
        normalize={(checked: boolean) =>
          checked
            ? GuideConfigStatusEnum.Enabled
            : GuideConfigStatusEnum.Disabled
        }
      >
        <Switch
          checkedChildren={dict('PC.Common.Global.enable')}
          unCheckedChildren={dict('PC.Common.Global.disable')}
        />
      </Form.Item>
    </XModalForm>
  );
};

export default ExampleFormModal;
