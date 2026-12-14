import { DragHandle, Row } from '@/components/base/DraggableTableRow';
import { XProTable } from '@/components/ProComponents';
import WorkspaceLayout from '@/components/WorkspaceLayout';
import { SUCCESS_CODE } from '@/constants/codes.constants';
import {
  apiGuideConfigCategoryList,
  apiGuideConfigCount,
  apiGuideConfigCreate,
  apiGuideConfigDelete,
  apiGuideConfigPage,
  apiGuideConfigUpdate,
  apiGuideConfigUpdateSort,
  apiGuideConfigUpdateStatus,
} from '@/services/guideConfig';
import { dict } from '@/services/i18nRuntime';
import {
  GuideBizTypeEnum,
  GuideConfigStatusEnum,
  type GuideConfigCategory,
  type GuideConfigCount,
  type GuideConfigFormValues,
  type GuideConfigItem,
} from '@/types/interfaces/guideConfig';
import {
  DeleteOutlined,
  EditOutlined,
  InfoCircleOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import type { DragEndEvent } from '@dnd-kit/core';
import { closestCenter, DndContext } from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import {
  arrayMove,
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {
  Button,
  Empty,
  message,
  Popconfirm,
  Space,
  Switch,
  Tabs,
  Tooltip,
} from 'antd';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import GuideAppIcon from './GuideAppIcon';
import GuideConfigFormModal from './GuideConfigFormModal';
import styles from './index.less';

/**
 * 引导配置（系统管理 › 系统配置）
 *
 * 维护 App 端各业务类型的「示例」池；App 端按批展示、点「换一换」取下一批。
 * 四个 Tab 对应四个互不影响的 bizType 池，列表列按业务类型裁剪：
 * - 助理场景 / 灵感：提示词
 * - 任务：任务名、指令模板
 * - 轻应用：应用名称（含图标）、一句话描述、提示词
 * 排序复用列表拖拽（DragHandle + Row），保存走批量排序接口。
 */

/** Tab 顺序与 App 端展示顺序一致 */
const TAB_LIST: { value: GuideBizTypeEnum; labelKey: string }[] = [
  {
    value: GuideBizTypeEnum.AssistantScene,
    labelKey: 'PC.Pages.SystemConfigGuideConfig.tabAssistantScene',
  },
  {
    value: GuideBizTypeEnum.LightApp,
    labelKey: 'PC.Pages.SystemConfigGuideConfig.tabLightApp',
  },
  {
    value: GuideBizTypeEnum.Task,
    labelKey: 'PC.Pages.SystemConfigGuideConfig.tabTask',
  },
  {
    value: GuideBizTypeEnum.Inspiration,
    labelKey: 'PC.Pages.SystemConfigGuideConfig.tabInspiration',
  },
  {
    value: GuideBizTypeEnum.BotScene,
    labelKey: 'PC.Pages.SystemConfigGuideConfig.tabBotScene',
  },
];

const GuideConfig: React.FC = () => {
  const [activeBizType, setActiveBizType] = useState<GuideBizTypeEnum>(
    GuideBizTypeEnum.AssistantScene,
  );
  const [records, setRecords] = useState<GuideConfigItem[]>([]);
  const [categories, setCategories] = useState<GuideConfigCategory[]>([]);
  const [countMap, setCountMap] = useState<Record<string, number>>({});
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [editing, setEditing] = useState<GuideConfigItem | null>(null);
  const [statusLoadingId, setStatusLoadingId] = useState<number | null>(null);
  const actionRef = useRef<ActionType>();

  const isTask = activeBizType === GuideBizTypeEnum.Task;
  const isLightApp = activeBizType === GuideBizTypeEnum.LightApp;

  /** 各业务类型的条数（Tab 角标） */
  const loadCounts = useCallback(async () => {
    try {
      const res = await apiGuideConfigCount();
      if (res.code !== SUCCESS_CODE) return;
      const nextCountMap: Record<string, number> = {};
      (res.data || []).forEach((item: GuideConfigCount) => {
        nextCountMap[item.bizType] = item.total;
      });
      setCountMap(nextCountMap);
    } catch (error) {
      console.error('[GuideConfig] query count failed', error);
    }
  }, []);

  useEffect(() => {
    loadCounts();
  }, [loadCounts]);

  /** 当前业务类型的可用分类（分类管理里对应 Guide* 分类） */
  useEffect(() => {
    setCategories([]);
    let cancelled = false;
    apiGuideConfigCategoryList(activeBizType)
      .then((res) => {
        if (cancelled || res.code !== SUCCESS_CODE) return;
        setCategories(res.data || []);
      })
      .catch((error) => {
        console.error('[GuideConfig] query category list failed', error);
      });
    return () => {
      cancelled = true;
    };
  }, [activeBizType]);

  const tabItems = useMemo(
    () =>
      TAB_LIST.map((tab) => ({
        key: tab.value,
        label: (
          <span className={styles['tab-label']}>
            {dict(tab.labelKey)}
            <span className={styles['tab-count']}>
              {countMap[tab.value] ?? 0}
            </span>
          </span>
        ),
      })),
    [countMap],
  );

  /** 分页查询 */
  const tableRequest = useCallback(
    async (params: { current?: number; pageSize?: number }) => {
      try {
        const res = await apiGuideConfigPage({
          current: params.current ?? 1,
          pageSize: params.pageSize ?? 15,
          queryFilter: {
            bizType: activeBizType,
          },
        });
        if (res.code !== SUCCESS_CODE) {
          return { data: [], total: 0, success: false };
        }
        return {
          data: res.data?.records ?? [],
          total: res.data?.total ?? 0,
          success: true,
        };
      } catch (error) {
        console.error('[GuideConfig] query page failed', error);
        return { data: [], total: 0, success: false };
      }
    },
    [activeBizType],
  );

  /**
   * 拖拽排序：本地先重排，再调用批量排序接口落库。
   *
   * sort 值沿用当前页已有的一组值按新顺序重新分配，避免与其他页数据冲突；
   * 失败时回滚展示并重新拉取列表。
   */
  const handleDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const oldIndex = records.findIndex(
      (item) => String(item.id) === String(active.id),
    );
    const newIndex = records.findIndex(
      (item) => String(item.id) === String(over.id),
    );
    if (oldIndex < 0 || newIndex < 0) return;

    const sortPool = records
      .map((item) => item.sort)
      .filter((sort): sort is number => typeof sort === 'number')
      .sort((a, b) => a - b);
    const nextRecords = arrayMove(records, oldIndex, newIndex).map(
      (item, index) => ({
        ...item,
        sort: sortPool[index] ?? item.sort,
      }),
    );

    setRecords(nextRecords);
    try {
      const res = await apiGuideConfigUpdateSort({
        items: nextRecords.map((item) => ({ id: item.id, sort: item.sort })),
      });
      if (res.code !== SUCCESS_CODE) {
        throw new Error('update sort failed');
      }
      message.success(dict('PC.Pages.SystemConfigGuideConfig.sortUpdated'));
    } catch (error) {
      console.error('[GuideConfig] update sort failed', error);
      message.error(dict('PC.Pages.SystemConfigGuideConfig.sortUpdateFailed'));
      actionRef.current?.reload();
    }
  };

  const handleToggle = async (record: GuideConfigItem, checked: boolean) => {
    setStatusLoadingId(record.id);
    try {
      const res = await apiGuideConfigUpdateStatus({
        id: record.id,
        status: checked
          ? GuideConfigStatusEnum.Enabled
          : GuideConfigStatusEnum.Disabled,
      });
      if (res.code !== SUCCESS_CODE) return;
      message.success(
        dict(
          checked
            ? 'PC.Common.Global.enableSuccess'
            : 'PC.Common.Global.disableSuccess',
        ),
      );
      actionRef.current?.reload();
    } catch {
      // 请求层已提示失败；开关仍按后端状态展示，供用户重试
    } finally {
      setStatusLoadingId(null);
    }
  };

  const handleDelete = async (record: GuideConfigItem) => {
    try {
      const res = await apiGuideConfigDelete(record.id);
      if (res.code !== SUCCESS_CODE) return;
      message.success(dict('PC.Common.Global.deleteSuccess'));
      actionRef.current?.reload();
      loadCounts();
    } catch {
      // 请求层已提示失败
    }
  };

  const handleFormFinish = async (
    values: GuideConfigFormValues,
  ): Promise<boolean> => {
    try {
      const res = editing
        ? await apiGuideConfigUpdate({
            id: editing.id,
            name: values.name,
            prompt: values.prompt,
            description: values.description,
            icon: values.icon,
            categoryId: values.categoryId ?? 0,
            status: values.status,
          })
        : await apiGuideConfigCreate({
            bizType: activeBizType,
            name: values.name,
            prompt: values.prompt,
            description: values.description,
            icon: values.icon,
            categoryId: values.categoryId ?? 0,
            status: values.status,
          });
      if (res.code !== SUCCESS_CODE) return false;
      message.success(
        dict(
          editing
            ? 'PC.Common.Global.saveSuccess'
            : 'PC.Common.Global.createSuccess',
        ),
      );
      setFormOpen(false);
      setEditing(null);
      actionRef.current?.reload();
      loadCounts();
      return true;
    } catch {
      return false;
    }
  };

  const openAdd = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (record: GuideConfigItem) => {
    setEditing(record);
    setFormOpen(true);
  };

  const columns = useMemo<ProColumns<GuideConfigItem>[]>(() => {
    /** 排序（拖拽手柄） */
    const sortColumn: ProColumns<GuideConfigItem> = {
      title: dict('PC.Pages.SystemConfigGuideConfig.columnSort'),
      key: 'dragHandle',
      width: 72,
      align: 'center',
      search: false,
      fixed: 'left',
      render: () => <DragHandle />,
    };
    /** 提示词 / 指令模板 */
    const promptColumn: ProColumns<GuideConfigItem> = {
      title: dict(
        isTask
          ? 'PC.Pages.SystemConfigGuideConfig.columnInstruction'
          : 'PC.Pages.SystemConfigGuideConfig.columnPrompt',
      ),
      dataIndex: 'prompt',
      ellipsis: true,
      search: false,
      render: (_, record) => (
        <span className={styles.prompt}>{record.prompt}</span>
      ),
    };
    /** 名称列文字（任务名 / 应用名称） */
    const nameTextColumn: ProColumns<GuideConfigItem> = {
      title: dict('PC.Pages.SystemConfigGuideConfig.columnTaskName'),
      dataIndex: 'name',
      ellipsis: true,
      search: false,
      render: (_, record) => (
        <span className={styles.prompt}>{record.name}</span>
      ),
    };
    /** 轻应用：应用名称（图标 + 名称） */
    const appNameColumn: ProColumns<GuideConfigItem> = {
      title: dict('PC.Pages.SystemConfigGuideConfig.columnAppName'),
      dataIndex: 'name',
      ellipsis: true,
      search: false,
      render: (_, record) => (
        <GuideAppIcon icon={record.icon} name={record.name} />
      ),
    };
    /** 轻应用：一句话描述 */
    const descriptionColumn: ProColumns<GuideConfigItem> = {
      title: dict('PC.Pages.SystemConfigGuideConfig.columnDescription'),
      dataIndex: 'description',
      ellipsis: true,
      search: false,
      render: (_, record) => (
        <span className={styles.description}>{record.description || '--'}</span>
      ),
    };
    const categoryColumn: ProColumns<GuideConfigItem> = {
      title: dict('PC.Pages.SystemConfigGuideConfig.columnCategory'),
      dataIndex: 'categoryName',
      search: false,
      render: (_, record) =>
        record.categoryName ? (
          <span className={styles['category-tag']}>{record.categoryName}</span>
        ) : (
          <span className={styles['category-empty']}>--</span>
        ),
    };
    const statusColumn: ProColumns<GuideConfigItem> = {
      title: (
        <span className={styles['status-title']}>
          {dict('PC.Pages.SystemConfigGuideConfig.columnStatus')}
          <Tooltip title={dict('PC.Pages.SystemConfigGuideConfig.statusTip')}>
            <InfoCircleOutlined />
          </Tooltip>
        </span>
      ),
      dataIndex: 'status',
      align: 'center',
      render: (_, record) => (
        <Switch
          checked={record.status === 1}
          checkedChildren={dict('PC.Common.Global.enable')}
          unCheckedChildren={dict('PC.Common.Global.disable')}
          loading={statusLoadingId === record.id}
          onChange={(checked) => handleToggle(record, checked)}
        />
      ),
    };
    const actionColumn: ProColumns<GuideConfigItem> = {
      title: dict('PC.Common.Global.action'),
      key: 'action',
      width: 120,
      align: 'center',
      fixed: 'right',
      render: (_, record) => (
        <Space size={4}>
          <Tooltip title={dict('PC.Common.Global.edit')}>
            <Button
              type="text"
              size="small"
              icon={<EditOutlined />}
              onClick={() => openEdit(record)}
            />
          </Tooltip>
          <Tooltip title={dict('PC.Common.Global.delete')}>
            <Popconfirm
              title={dict('PC.Pages.SystemConfigGuideConfig.deleteTitle')}
              description={dict(
                'PC.Pages.SystemConfigGuideConfig.deleteConfirm',
              )}
              okText={dict('PC.Common.Global.ok')}
              cancelText={dict('PC.Common.Global.cancel')}
              onConfirm={() => handleDelete(record)}
            >
              <Button
                type="text"
                size="small"
                danger
                icon={<DeleteOutlined />}
              />
            </Popconfirm>
          </Tooltip>
        </Space>
      ),
    };

    if (isLightApp) {
      return [
        sortColumn,
        appNameColumn,
        descriptionColumn,
        promptColumn,
        categoryColumn,
        statusColumn,
        actionColumn,
      ];
    }
    if (isTask) {
      return [
        sortColumn,
        nameTextColumn,
        promptColumn,
        categoryColumn,
        statusColumn,
        actionColumn,
      ];
    }
    // 助理场景 / 灵感 / Bot 场景：表单无名称，列表只展示提示词
    return [
      sortColumn,
      promptColumn,
      categoryColumn,
      statusColumn,
      actionColumn,
    ];
  }, [isLightApp, isTask, statusLoadingId]);

  return (
    <WorkspaceLayout title={dict('PC.Routes.guideConfig')} hideScroll>
      <div className={styles['guide-config-container']}>
        <Tabs
          className={styles.tabs}
          activeKey={activeBizType}
          items={tabItems}
          onChange={(key) => setActiveBizType(key as GuideBizTypeEnum)}
          tabBarExtraContent={
            <Button type="primary" icon={<PlusOutlined />} onClick={openAdd}>
              {dict('PC.Pages.SystemConfigGuideConfig.addConfig')}
            </Button>
          }
        />

        <div className={styles['table-card']}>
          <DndContext
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
            modifiers={[restrictToVerticalAxis]}
          >
            <SortableContext
              items={records.map((item) => String(item.id))}
              strategy={verticalListSortingStrategy}
            >
              <XProTable<GuideConfigItem>
                key={activeBizType}
                actionRef={actionRef}
                rowKey="id"
                columns={columns}
                request={tableRequest}
                dataSource={records}
                pagination={{ defaultPageSize: 15 }}
                scroll={{ x: isLightApp ? 960 : 860 }}
                search={false}
                showQueryButtons={false}
                hideToolbar
                options={false}
                components={{
                  body: {
                    row: Row,
                  },
                }}
                postData={(data: GuideConfigItem[]) => {
                  setRecords(data || []);
                  return data;
                }}
                locale={{
                  emptyText: (
                    <Empty
                      description={dict(
                        'PC.Pages.SystemConfigGuideConfig.empty',
                      )}
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                    />
                  ),
                }}
              />
            </SortableContext>
          </DndContext>
        </div>
      </div>

      <GuideConfigFormModal
        open={formOpen}
        bizType={activeBizType}
        record={editing}
        categories={categories}
        onCancel={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onFinish={handleFormFinish}
      />
    </WorkspaceLayout>
  );
};

export default GuideConfig;
