import agentImage from '@/assets/images/agent_image.png';
import { XModalForm } from '@/components/ProComponents';
import UploadAvatar from '@/components/UploadAvatar';
import { dict } from '@/services/i18nRuntime';
import {
  GuideBizTypeEnum,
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
import React, { useEffect, useMemo, useState } from 'react';

interface GuideConfigFormModalProps {
  open: boolean;
  /** 当前业务类型：决定表单展示哪些字段 */
  bizType: GuideBizTypeEnum;
  /** 被编辑的记录；为空时新增 */
  record?: GuideConfigItem | null;
  /** 当前业务类型的可用分类 */
  categories: GuideConfigCategory[];
  onCancel: () => void;
  /** 返回 true 关闭弹窗 */
  onFinish: (values: GuideConfigFormValues) => Promise<boolean>;
}

/**
 * 新增 / 编辑引导配置
 *
 * 字段按业务类型裁剪（后端 name / prompt 对所有类型必填）：
 * - 助理场景 / 灵感 / Bot 场景：名称 + 提示词 + 分类 + 状态
 * - 任务：任务名 + 指令模板 + 分类 + 状态
 * - 轻应用：图标（选填）+ 应用名称 + 一句话描述 + 提示词 + 分类 + 状态
 */
const GuideConfigFormModal: React.FC<GuideConfigFormModalProps> = ({
  open,
  bizType,
  record,
  categories,
  onCancel,
  onFinish,
}) => {
  const [form] = Form.useForm<GuideConfigFormValues>();
  // 图标地址（轻应用选填）：UploadAvatar 上传成功后回写，随表单一起提交
  const [iconUrl, setIconUrl] = useState<string>('');

  const isTask = bizType === GuideBizTypeEnum.Task;
  const isLightApp = bizType === GuideBizTypeEnum.LightApp;
  /** 名称对所有业务类型必填（后端校验名称非空），标签按类型区分 */
  const nameLabelKey = isTask
    ? 'PC.Pages.SystemConfigGuideConfig.taskNameLabel'
    : isLightApp
    ? 'PC.Pages.SystemConfigGuideConfig.appNameLabel'
    : 'PC.Pages.SystemConfigGuideConfig.nameLabel';
  const namePlaceholderKey = isTask
    ? 'PC.Pages.SystemConfigGuideConfig.taskNamePlaceholder'
    : isLightApp
    ? 'PC.Pages.SystemConfigGuideConfig.appNamePlaceholder'
    : 'PC.Pages.SystemConfigGuideConfig.namePlaceholder';
  const nameRequiredKey = isTask
    ? 'PC.Pages.SystemConfigGuideConfig.taskNameRequired'
    : isLightApp
    ? 'PC.Pages.SystemConfigGuideConfig.appNameRequired'
    : 'PC.Pages.SystemConfigGuideConfig.nameRequired';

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
    // 非图片地址（后端占位串）视为未设置，表单展示默认图标
    setIconUrl(
      record?.icon &&
        /^(?:https?:\/\/|\/|blob:|data:image\/)/i.test(record.icon)
        ? record.icon
        : '',
    );
    form.setFieldsValue(
      record
        ? {
            name: record.name,
            prompt: record.prompt,
            description: record.description ?? '',
            categoryId: record.categoryId ?? undefined,
            status: record.status as GuideConfigStatusEnum,
          }
        : {
            name: '',
            prompt: '',
            description: '',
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
          name: values.name?.trim(),
          prompt: values.prompt.trim(),
          description: isLightApp
            ? (values.description ?? '').trim()
            : undefined,
          icon: isLightApp ? iconUrl : undefined,
          categoryId: values.categoryId ?? 0,
          status: values.status,
        })
      }
    >
      {isLightApp && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ marginBottom: 8 }}>
            {dict('PC.Pages.SystemConfigGuideConfig.iconLabel')}
          </div>
          {/* 未上传时展示默认应用图标（同系统广场/网页应用），点击可替换 */}
          <UploadAvatar
            onUploadSuccess={setIconUrl}
            imageUrl={iconUrl}
            defaultImage={agentImage}
          />
        </div>
      )}
      {/* 名称所有业务类型必填，标签按类型区分（任务名 / 应用名称 / 名称） */}
      <ProFormText
        name="name"
        label={dict(nameLabelKey)}
        placeholder={dict(namePlaceholderKey)}
        fieldProps={{ maxLength: 100, showCount: true }}
        rules={[
          {
            required: true,
            whitespace: true,
            message: dict(nameRequiredKey),
          },
        ]}
      />
      {isLightApp && (
        <ProFormTextArea
          name="description"
          label={dict('PC.Pages.SystemConfigGuideConfig.descriptionLabel')}
          placeholder={dict(
            'PC.Pages.SystemConfigGuideConfig.descriptionPlaceholder',
          )}
          fieldProps={{
            maxLength: 500,
            showCount: true,
            autoSize: { minRows: 2, maxRows: 4 },
          }}
        />
      )}
      <ProFormTextArea
        name="prompt"
        label={dict(
          isTask
            ? 'PC.Pages.SystemConfigGuideConfig.instructionLabel'
            : 'PC.Pages.SystemConfigGuideConfig.promptLabel',
        )}
        placeholder={dict(
          isTask
            ? 'PC.Pages.SystemConfigGuideConfig.instructionPlaceholder'
            : 'PC.Pages.SystemConfigGuideConfig.promptPlaceholder',
        )}
        fieldProps={{
          maxLength: 200,
          showCount: true,
          autoSize: { minRows: 3, maxRows: 6 },
        }}
        rules={[
          {
            required: true,
            whitespace: true,
            message: dict(
              isTask
                ? 'PC.Pages.SystemConfigGuideConfig.instructionRequired'
                : 'PC.Pages.SystemConfigGuideConfig.promptRequired',
            ),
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

export default GuideConfigFormModal;
