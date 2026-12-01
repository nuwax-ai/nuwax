import { TaskUiStateContext } from '@/features/conversation/react/taskUiStateContext';
import { t } from '@/services/i18nRuntime';
import { QuestionCircleOutlined } from '@ant-design/icons';
import { Button, Form, Steps, Tag, Typography } from 'antd';
import classNames from 'classnames';
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useInterventionEscapeKey } from '../hooks/useInterventionEscapeKey';
import type {
  McpAskInteraction,
  McpAskRespondPayload,
} from '../types/mcpAskIntervention';
import {
  mcpAskDraftKey,
  readMcpAskDraft,
  saveMcpAskDraft,
} from '../utils/mcpAskDraft';
import {
  extractMcpAskFormAttachments,
  hydrateMcpAskFormValues,
  normalizeMcpAskFormData,
} from '../utils/normalizeMcpAskFormData';
import {
  getInteractionSteps,
  getSkipLabel,
  isSkipAllowed,
  isWizardPresentation,
  parseInteractionFields,
} from '../utils/parseMcpAskSchema';
import styles from './index.less';
import McpAskFormField from './McpAskFormField';

const { Paragraph, Text } = Typography;

interface McpAskQuestionCardProps {
  interaction: McpAskInteraction;
  dockShellClassName?: string;
  keyboardShortcutsEnabled?: boolean;
  onRespond?: (payload: McpAskRespondPayload) => void | Promise<void>;
}

const McpAskQuestionCard: React.FC<McpAskQuestionCardProps> = ({
  interaction,
  dockShellClassName,
  keyboardShortcutsEnabled = true,
  onRespond,
}) => {
  const [form] = Form.useForm<Record<string, unknown>>();
  const [currentStep, setCurrentStep] = useState(0);
  const initializedFormKeyRef = useRef<string | undefined>(undefined);
  const { input, toolCallId } = interaction;
  const ui = input.ui;
  const draftScope = useContext(TaskUiStateContext)?.askDraft;
  const draftKey =
    draftScope &&
    !draftScope.expired &&
    onRespond &&
    (interaction.responseStatus === undefined ||
      interaction.responseStatus === 'pending')
      ? mcpAskDraftKey(draftScope.key, interaction)
      : undefined;
  const cardRef = useRef<HTMLDivElement>(null);

  const submitLock = useRef(false);
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const isSubmitting =
    localSubmitting || interaction.responseStatus === 'submitting';
  const isSubmitted = interaction.responseStatus === 'submitted';
  const isCancelled = interaction.responseStatus === 'cancelled';
  const isSkipped = interaction.responseStatus === 'skipped';
  const isFailed = interaction.responseStatus === 'failed';
  const disabled =
    isSubmitting || isSubmitted || isCancelled || isSkipped || !onRespond;

  const steps = useMemo(() => getInteractionSteps(ui), [ui]);
  const isWizard = isWizardPresentation(ui);
  const allowSkip = isSkipAllowed(ui);
  const skipLabel =
    getSkipLabel(ui) || t('PC.Components.McpAskQuestionCard.skip');

  const activeStep = steps[currentStep];
  const visibleFields = useMemo(() => {
    if (isWizard && steps.length > 1) {
      return parseInteractionFields(ui, activeStep?.fields);
    }
    return parseInteractionFields(ui);
  }, [ui, isWizard, steps.length, activeStep?.fields]);
  const isLastStep = currentStep >= steps.length - 1;

  const title = input.title || ui.title;
  const subTitle = input.subTitle || ui.subTitle;
  const description = input.description || ui.description;
  useEffect(() => {
    // 会话补偿刷新会用同一条 Ask 的服务端快照替换 interaction。
    // 该快照只包含 schema 默认值，不能覆盖用户尚未提交的本地编辑。
    const initializationKey = JSON.stringify([
      draftScope?.key,
      input.requestId,
      input.revision,
    ]);
    if (initializedFormKeyRef.current === initializationKey) {
      return;
    }

    const fieldInitials = (ui.fields ?? []).reduce<Record<string, unknown>>(
      (acc, f) =>
        f.initialValue !== undefined
          ? { ...acc, [f.name]: f.initialValue }
          : acc,
      {},
    );
    if (initializedFormKeyRef.current) form.resetFields();
    const draft = draftKey ? readMcpAskDraft(draftKey, ui) : undefined;
    const initial = {
      ...fieldInitials,
      ...interaction.formData,
      ...draft?.fields,
    };
    form.setFieldsValue(
      hydrateMcpAskFormValues(initial, ui) as Parameters<
        typeof form.setFieldsValue
      >[0],
    );
    const restoredStep = steps.findIndex((step) => step.id === draft?.stepId);
    setCurrentStep(Math.max(restoredStep, 0));
    initializedFormKeyRef.current = initializationKey;
  }, [
    form,
    ui,
    steps,
    draftKey,
    draftScope?.key,
    interaction.formData,
    input.requestId,
    input.revision,
  ]);

  const buildPayload = (
    action: McpAskRespondPayload['action'],
    formData?: Record<string, unknown>,
    files?: McpAskRespondPayload['files'],
  ): McpAskRespondPayload => ({
    interventionId: input.requestId,
    toolCallId,
    revision: input.revision,
    source: 'mcp_ask',
    protocol: 'mcp',
    action,
    formData,
    files,
    answeredAt: Date.now(),
    answeredBy: { kind: 'web' },
  });

  const validateStepFields = async (stepIndex: number) => {
    const step = steps[stepIndex];
    if (!step?.fields?.length) {
      return;
    }
    await form.validateFields(step.fields);
  };

  const changeStep = (next: number) => {
    setCurrentStep(next);
    if (draftKey) saveMcpAskDraft(draftKey, ui, {}, steps[next]?.id);
  };

  const handleNext = async () => {
    try {
      await validateStepFields(currentStep);
      changeStep(Math.min(currentStep + 1, steps.length - 1));
    } catch (errorInfo: any) {
      if (errorInfo?.errorFields?.length > 0) {
        form.scrollToField(errorInfo.errorFields[0].name, {
          block: 'center',
          behavior: 'smooth',
        });
      }
    }
  };

  const handlePrev = () => {
    changeStep(Math.max(currentStep - 1, 0));
  };

  const handleSubmit = async () => {
    if (disabled || submitLock.current) return;
    submitLock.current = true;
    setLocalSubmitting(true);
    try {
      if (isWizard) {
        for (let i = 0; i < steps.length; i += 1) {
          await validateStepFields(i);
        }
      } else {
        await form.validateFields();
      }
      const rawValues = form.getFieldsValue(true);
      const files = extractMcpAskFormAttachments(rawValues, ui);
      const values = normalizeMcpAskFormData(rawValues, ui);
      await onRespond?.(buildPayload('submit', values, files));
    } catch (errorInfo: any) {
      if (errorInfo?.errorFields?.length > 0) {
        form.scrollToField(errorInfo.errorFields[0].name, {
          block: 'center',
          behavior: 'smooth',
        });
      }
    } finally {
      submitLock.current = false;
      setLocalSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      if (
        e.target instanceof HTMLElement &&
        (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'BUTTON')
      ) {
        return;
      }
      e.preventDefault();
      void handleSubmit();
    }
  };

  // 卡片弹出后自动获取焦点
  useEffect(() => {
    if (!disabled && keyboardShortcutsEnabled) {
      cardRef.current?.focus();
    }
  }, [disabled, keyboardShortcutsEnabled]);

  const handleCancel = useCallback(() => {
    void Promise.resolve()
      .then(() =>
        onRespond?.({
          interventionId: input.requestId,
          toolCallId,
          revision: input.revision,
          source: 'mcp_ask',
          protocol: 'mcp',
          action: 'cancel',
          answeredAt: Date.now(),
          answeredBy: { kind: 'web' },
        }),
      )
      .catch((error) => console.error('[mcpAsk] cancel failed', error));
  }, [onRespond, input.requestId, input.revision, toolCallId]);

  useInterventionEscapeKey({
    enabled: !disabled && keyboardShortcutsEnabled,
    onEscape: handleCancel,
    respectFormFieldFocus: false,
  });

  const handleSkip = () => {
    void Promise.resolve()
      .then(() => onRespond?.(buildPayload('skip')))
      .catch((error) => console.error('[mcpAsk] skip failed', error));
  };

  const stepItems = steps.map((step) => ({
    title: step.title,
  }));

  const renderStatusTag = () => {
    if (isSubmitted) {
      return (
        <Tag color="success" className={styles.statusTag}>
          {t('PC.Components.McpAskQuestionCard.submitted')}
        </Tag>
      );
    }
    if (isSkipped) {
      return (
        <Tag className={styles.statusTag}>
          {t('PC.Components.McpAskQuestionCard.skipped')}
        </Tag>
      );
    }
    if (isCancelled) {
      return (
        <Tag className={styles.statusTag}>
          {t('PC.Components.McpAskQuestionCard.cancelled')}
        </Tag>
      );
    }
    return null;
  };

  return (
    <div
      ref={cardRef}
      className={classNames(styles.shell, dockShellClassName)}
      role="region"
      aria-label={title}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
    >
      <header className={styles.header}>
        <div className={styles.iconWrap} aria-hidden>
          <QuestionCircleOutlined />
        </div>
        <div className={styles.headerMain}>
          <span className={styles.eyebrow}>
            {t('PC.Components.McpAskQuestionCard.eyebrow')}
          </span>
          <Paragraph
            strong
            className={styles.title}
            ellipsis={{
              rows: 2,
              // 'collapsible' 才支持展开后再收起；旧写法 expand:'expanded' 是无效 prop（antd 5 EllipsisConfig 无此字段）
              expandable: 'collapsible',
              symbol: (expanded) =>
                expanded
                  ? t('PC.Components.McpAskQuestionCard.titleCollapse')
                  : t('PC.Components.McpAskQuestionCard.titleExpand'),
            }}
          >
            {title}
          </Paragraph>
          {subTitle ? (
            <Paragraph
              type="secondary"
              className={styles.subTitle}
              ellipsis={{
                rows: 1,
                expandable: 'collapsible',
                symbol: (expanded) =>
                  expanded
                    ? t('PC.Components.McpAskQuestionCard.titleCollapse')
                    : t('PC.Components.McpAskQuestionCard.titleExpand'),
              }}
            >
              {subTitle}
            </Paragraph>
          ) : null}
          {description ? (
            <Paragraph
              type="secondary"
              className={styles.desc}
              ellipsis={{
                rows: 2,
                expandable: 'collapsible',
                symbol: (expanded) =>
                  expanded
                    ? t('PC.Components.McpAskQuestionCard.collapseDesc')
                    : t('PC.Components.McpAskQuestionCard.expandDesc'),
              }}
            >
              {description}
            </Paragraph>
          ) : null}
        </div>
        {renderStatusTag()}
      </header>

      {isWizard && steps.length > 1 ? (
        <div className={styles.wizardBlock}>
          <Steps
            className={styles.steps}
            size="small"
            current={currentStep}
            items={stepItems}
          />
          {activeStep?.description ? (
            <div className={styles.stepCallout}>
              <Text type="secondary" className={styles.stepCalloutText}>
                {activeStep.description}
              </Text>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className={styles.formSurface}>
        <Form
          form={form}
          onValuesChange={(changed) => {
            if (draftKey)
              saveMcpAskDraft(draftKey, ui, changed, activeStep?.id);
          }}
          layout="vertical"
          className={styles.form}
          disabled={disabled}
          requiredMark="optional"
          scrollToFirstError
        >
          {visibleFields.map((field) => (
            <McpAskFormField
              key={field.name}
              field={field}
              disabled={disabled}
            />
          ))}
        </Form>
      </div>

      {!isSubmitted && !isCancelled && !isSkipped ? (
        <footer className={styles.footer}>
          {isWizard && steps.length > 1 ? (
            <Text type="secondary" className={styles.stepMeta}>
              {t(
                'PC.Components.McpAskQuestionCard.stepOf',
                String(currentStep + 1),
                String(steps.length),
              )}
            </Text>
          ) : (
            <span />
          )}
          <div className={styles.footerActions}>
            {isWizard && currentStep > 0 ? (
              <Button
                className={styles['cancel-btn']}
                disabled={disabled}
                onClick={handlePrev}
              >
                {t('PC.Components.McpAskQuestionCard.prevStep')}
              </Button>
            ) : null}
            <Button
              className={styles['cancel-btn']}
              disabled={disabled}
              onClick={handleCancel}
              title={t('PC.Components.McpAskQuestionCard.cancelShortcutHint')}
            >
              <span className={styles.buttonLabel}>
                {ui.cancelLabel || t('PC.Common.Global.cancel')}
                <kbd className={styles.shortcut}>Esc</kbd>
              </span>
            </Button>
            {allowSkip ? (
              <Button
                className={styles['cancel-btn']}
                disabled={disabled}
                onClick={handleSkip}
              >
                {skipLabel}
              </Button>
            ) : null}
            {isWizard && !isLastStep ? (
              <Button
                className={styles['submit-btn']}
                disabled={disabled}
                onClick={() => void handleNext()}
              >
                {t('PC.Components.McpAskQuestionCard.nextStep')}
              </Button>
            ) : (
              <Button
                className={styles['submit-btn']}
                loading={isSubmitting}
                disabled={disabled}
                onClick={() => void handleSubmit()}
              >
                <span className={styles.buttonLabel}>
                  {ui.submitLabel || t('PC.Common.Global.confirm')}
                  <kbd className={styles.shortcut}>↵</kbd>
                </span>
              </Button>
            )}
          </div>
        </footer>
      ) : null}

      {isFailed && interaction.errorMessage ? (
        <Text type="danger" className={styles.error}>
          {interaction.errorMessage}
        </Text>
      ) : null}
    </div>
  );
};

export default McpAskQuestionCard;
