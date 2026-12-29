import WorkspaceLayout from '@/components/WorkspaceLayout';
import { SUCCESS_CODE } from '@/constants/codes.constants';
import useCommercialEdition from '@/hooks/useCommercialEdition';
import { dict } from '@/services/i18nRuntime';
import {
  apiCreateSandboxUserConfig,
  apiDeleteSandboxUserConfig,
  apiGetSandboxUserConfigList,
  apiToggleSandboxConfig,
  apiUpdateSandboxUserConfig,
} from '@/services/systemManage';
import { EventTypeEnum } from '@/types/enums/event';
import { SandboxConfigItem as SandboxItem } from '@/types/interfaces/systemManage';
import { copyTextToClipboard } from '@/utils/clipboard';
import eventBus from '@/utils/eventBus';
import {
  CloudOutlined,
  CloudServerOutlined,
  DeleteOutlined,
  DesktopOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  KeyOutlined,
  LaptopOutlined,
  MessageOutlined,
  PlusOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import {
  Button,
  Card,
  Col,
  Empty,
  Modal,
  Row,
  Segmented,
  Skeleton,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import classNames from 'classnames';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { history, useLocation } from 'umi';
import styles from './index.less';

const { confirm } = Modal;
const cx = classNames.bind(styles);

import { ENABLE_CLOUD_COMPUTER } from './cloudComputerFlag';
import CloudComputerBanner from './components/CloudComputerBanner';
import CloudComputerManage from './components/CloudComputerManage';
import EditComputerModal from './components/EditComputerModal';
import { useCloudComputers } from './useCloudComputers';

/**
 * 按名称和描述挑选卡片封面图标，贴近设计稿中的台式机 / 笔记本 / 服务器。
 * @param item 个人电脑配置
 * @returns 对应的图标节点
 */
const getComputerCoverIcon = (item: SandboxItem): React.ReactNode => {
  const text = `${item.name} ${item.description || ''}`.toLowerCase();
  if (
    /server|服务器|伺服器|docker/.test(text) ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(item.name.trim())
  ) {
    return <CloudServerOutlined />;
  }
  if (/macbook|laptop|笔记本|筆記本|book/.test(text)) {
    return <LaptopOutlined />;
  }
  return <DesktopOutlined />;
};

/**
 * 我的电脑管理页面
 */
const MyComputerManage: React.FC = () => {
  const [filter, setFilter] = useState<
    'all' | 'online' | 'offline' | 'deactivated'
  >('all');
  const [list, setList] = useState<SandboxItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<'computers' | 'cloud'>('computers');
  const location = useLocation();
  const { workCommercialEdition } = useCommercialEdition();
  const requestGeneration = useRef(0);
  const cloudComputers = useCloudComputers(location, ENABLE_CLOUD_COMPUTER);

  const fetchList = async (silent = false) => {
    const generation = ++requestGeneration.current;
    if (!silent) setLoading(true);
    try {
      const res = await apiGetSandboxUserConfigList();
      if (
        generation === requestGeneration.current &&
        res.code === SUCCESS_CODE
      ) {
        setList(res.data || []);
      }
    } catch (error) {
      console.error('[myComputer] load failed', error);
    } finally {
      // 静默刷新若取代了首屏请求，也要把 loading 关掉，否则会一直停在骨架屏
      if (generation === requestGeneration.current) {
        setLoading(false);
      }
    }
  };

  const fetchListRef = useRef(fetchList);
  fetchListRef.current = fetchList;

  useEffect(() => {
    const handleSandboxOnline = () => void fetchListRef.current(true);
    eventBus.on(EventTypeEnum.SandboxOnline, handleSandboxOnline);
    // 再次点击左侧「我的电脑」时路由不变、组件不卸载，需要从云电脑管理切回列表
    setView('computers');
    // 进入页面查询一次个人电脑列表，之后只在上线事件、手动刷新或操作成功后更新
    void fetchList();
    return () => {
      eventBus.off(EventTypeEnum.SandboxOnline, handleSandboxOnline);
      // 路由切换或卸载后，旧响应不能覆盖新列表。
      requestGeneration.current += 1;
    };
  }, [location]);

  const filteredData = useMemo(() => {
    if (filter === 'online')
      return list.filter((item) => item.online && item.isActive);
    if (filter === 'offline')
      return list.filter((item) => !item.online && item.isActive);
    if (filter === 'deactivated') return list.filter((item) => !item.isActive);
    return list;
  }, [filter, list]);

  const counts = useMemo(
    () => ({
      all: list.length,
      online: list.filter((item) => item.isActive && item.online).length,
      offline: list.filter((item) => item.isActive && !item.online).length,
      deactivated: list.filter((item) => !item.isActive).length,
    }),
    [list],
  );

  const filterOptions = useMemo(
    () => [
      {
        value: 'all' as const,
        label: (
          <>
            {dict('PC.Pages.MyComputerManage.filterAll')}
            <span className={styles['tab-count']}>{counts.all}</span>
          </>
        ),
      },
      {
        value: 'online' as const,
        label: (
          <>
            {dict('PC.Pages.MyComputerManage.filterOnline')}
            <span className={styles['tab-count']}>{counts.online}</span>
          </>
        ),
      },
      {
        value: 'offline' as const,
        label: (
          <>
            {dict('PC.Pages.MyComputerManage.filterOffline')}
            <span className={styles['tab-count']}>{counts.offline}</span>
          </>
        ),
      },
      {
        value: 'deactivated' as const,
        label: (
          <>
            {dict('PC.Pages.MyComputerManage.filterDeactivated')}
            <span className={styles['tab-count']}>{counts.deactivated}</span>
          </>
        ),
      },
    ],
    [counts],
  );

  // 切换在线/离线状态
  const [toggleLoadingId, setToggleLoadingId] = useState<number | null>(null);

  const handleToggleStatus = async (id: number, checked: boolean) => {
    setToggleLoadingId(id);
    try {
      const res = await apiToggleSandboxConfig(id);
      if (res.code === SUCCESS_CODE) {
        message.success(
          dict(
            checked
              ? 'PC.Toast.MyComputerManage.enabled'
              : 'PC.Toast.MyComputerManage.disabled',
          ),
        );
        fetchList();
      }
    } catch (error) {
      message.error(dict('PC.Toast.MyComputerManage.operationFailed'));
    } finally {
      setToggleLoadingId(null);
    }
  };

  const handleDelete = (id: number) => {
    confirm({
      title: dict('PC.Pages.MyComputerManage.deleteConfirmTitle'),
      icon: <ExclamationCircleOutlined />,
      content: dict('PC.Pages.MyComputerManage.deleteConfirmContent'),
      okText: dict('PC.Common.Global.confirm'),
      okType: 'danger',
      cancelText: dict('PC.Common.Global.cancel'),
      onOk: async () => {
        const res = await apiDeleteSandboxUserConfig(id);
        if (res.code === SUCCESS_CODE) {
          message.success(dict('PC.Toast.Global.deletedSuccessfully'));
          fetchList();
        }
      },
    });
  };

  // 处理重命名
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [currentEditItem, setCurrentEditItem] = useState<SandboxItem | null>(
    null,
  );

  const handleEdit = (item: SandboxItem) => {
    setCurrentEditItem(item);
    setEditModalOpen(true);
  };

  const handleEditSubmit = async (values: {
    name: string;
    description: string;
    maxAgentCount?: number;
  }) => {
    try {
      if (currentEditItem) {
        const res = await apiUpdateSandboxUserConfig({
          id: currentEditItem.id,
          name: values.name,
          description: values.description,
          maxAgentCount: values.maxAgentCount,
        });
        if (res.code === SUCCESS_CODE) {
          message.success(
            dict('PC.Toast.MyComputerManage.modifiedSuccessfully'),
          );
          setEditModalOpen(false);
          fetchList();
        }
      } else {
        const res = await apiCreateSandboxUserConfig({
          name: values.name,
          description: values.description,
          maxAgentCount: values.maxAgentCount,
        });
        if (res.code === SUCCESS_CODE) {
          message.success(
            dict('PC.Toast.MyComputerManage.createdSuccessfully'),
          );
          setEditModalOpen(false);
          fetchList();
        }
      }
    } catch (error) {
      console.error(error);
      message.error(
        dict(
          currentEditItem
            ? 'PC.Toast.MyComputerManage.modifyFailed'
            : 'PC.Toast.MyComputerManage.createFailed',
        ),
      );
    }
  };

  if (ENABLE_CLOUD_COMPUTER && view === 'cloud') {
    return (
      <CloudComputerManage
        onBack={() => setView('computers')}
        cacheReady={cloudComputers.ready}
        cachedComputers={cloudComputers.computers}
        cachedResources={cloudComputers.resourcesBySandboxId}
        cachedResourcesLoading={cloudComputers.resourcesLoading}
        onResourcesLoaded={cloudComputers.rememberResources}
      />
    );
  }

  return (
    <WorkspaceLayout
      title={dict('PC.Pages.MyComputerManage.pageTitle')}
      leftSlot={
        <Segmented
          value={filter}
          options={filterOptions}
          onChange={(value) =>
            setFilter(value as 'all' | 'online' | 'offline' | 'deactivated')
          }
        />
      }
      rightSlot={
        <Space size={8}>
          {ENABLE_CLOUD_COMPUTER && (
            <Button icon={<CloudOutlined />} onClick={() => setView('cloud')}>
              {dict('PC.Pages.MyComputerManage.cloudComputerManage')}
            </Button>
          )}
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              setCurrentEditItem(null);
              setEditModalOpen(true);
            }}
          >
            {dict('PC.Pages.MyComputerManage.addComputer')}
          </Button>
        </Space>
      }
    >
      {ENABLE_CLOUD_COMPUTER && (
        <CloudComputerBanner
          loading={cloudComputers.loading}
          computer={cloudComputers.bannerComputer}
          onOpenFileManage={() => setView('cloud')}
        />
      )}
      {/* 临时关闭在线统计条
      <div className={styles['status-bar']}>
        <div className={styles['status-bar-left']}>
          <span className={styles['status-dot']} />
          <span>
            {dict(
              'PC.Pages.MyComputerManage.onlineSummary',
              counts.online,
              counts.all,
            )}
          </span>
        </div>
        <span className={styles['status-bar-right']}>
          {dict('PC.Pages.MyComputerManage.allDevices')}
        </span>
      </div>
      */}
      {loading ? (
        <Row gutter={[24, 24]}>
          {[1, 2, 3, 4].map((item) => (
            <Col xs={24} sm={12} md={8} lg={8} xl={8} xxl={6} key={item}>
              <Card className={styles['computer-card']}>
                <div
                  className={styles['cover-wrapper']}
                  style={{ backgroundColor: '#fff' }}
                >
                  <Skeleton.Image
                    active
                    style={{ width: '100%', height: '100%' }}
                  />
                </div>
                <div className={styles['card-body']} style={{ marginTop: 24 }}>
                  <div className={styles['card-info']}>
                    <Skeleton
                      active
                      paragraph={{ rows: 1 }}
                      title={{ width: '60%' }}
                    />
                  </div>
                  <div className={styles['card-actions']}>
                    <Skeleton.Button
                      active
                      block
                      style={{ height: 32, marginBottom: 0 }}
                    />
                  </div>
                </div>
              </Card>
            </Col>
          ))}
        </Row>
      ) : filteredData.length > 0 ? (
        <Row gutter={[24, 24]}>
          {filteredData.map((item) => (
            <Col xs={24} sm={12} md={8} lg={8} xl={8} xxl={6} key={item.id}>
              <Card
                className={styles['computer-card']}
                cover={
                  <div
                    className={cx(styles['cover-wrapper'], {
                      [styles['cover-offline']]: !item.online || !item.isActive,
                    })}
                  >
                    <div className={styles['placeholder-cover']}>
                      {getComputerCoverIcon(item)}
                    </div>
                    <Tag
                      className={cx(styles['status-tag'], {
                        [styles['deactivated-tag']]: !item.isActive,
                        [styles['online-tag']]: item.isActive && item.online,
                        [styles['offline-tag']]: item.isActive && !item.online,
                      })}
                    >
                      {!item.isActive
                        ? dict('PC.Pages.MyComputerManage.statusDeactivated')
                        : item.online
                        ? dict('PC.Pages.MyComputerManage.statusOnline')
                        : dict('PC.Pages.MyComputerManage.statusOffline')}
                    </Tag>
                  </div>
                }
              >
                <div className={styles['card-body']}>
                  <div className={styles['card-info']}>
                    <div className={styles['card-title-line']}>
                      <Space className={styles['name-space']}>
                        <Typography.Text
                          strong
                          className={styles['card-name']}
                          ellipsis={{ tooltip: item.name }}
                        >
                          {item.name}
                        </Typography.Text>
                      </Space>
                    </div>
                    <Typography.Text
                      type="secondary"
                      className={styles['card-desc']}
                      ellipsis={{ tooltip: item.description }}
                    >
                      {item.description}
                    </Typography.Text>
                  </div>

                  <div className={styles['card-actions']}>
                    <Space size={8}>
                      <Tooltip
                        title={
                          item.isActive
                            ? dict(
                                'PC.Pages.MyComputerManage.deactivateTooltip',
                              )
                            : ''
                        }
                      >
                        <Switch
                          loading={toggleLoadingId === item.id}
                          checked={item.isActive}
                          size="small"
                          onChange={(checked) =>
                            handleToggleStatus(item.id, checked)
                          }
                        />
                      </Tooltip>
                    </Space>
                    <Space size={8}>
                      <Tooltip
                        title={dict('PC.Pages.MyComputerManage.refreshTooltip')}
                      >
                        <Button
                          icon={<ReloadOutlined />}
                          onClick={() => {
                            void fetchList(true);
                          }}
                          className="action-btn"
                        />
                      </Tooltip>
                      <Tooltip
                        title={dict('PC.Pages.MyComputerManage.sessionTooltip')}
                      >
                        <Button
                          icon={<MessageOutlined />}
                          disabled={!item.agentId}
                          onClick={() => {
                            if (!item.agentId) return;
                            // work 授权走站内伙伴会话；其余版本沿用后端重定向
                            if (workCommercialEdition) {
                              history.push(
                                `/instant-message?agentId=${encodeURIComponent(
                                  String(item.agentId),
                                )}`,
                              );
                            } else {
                              window.location.href = `/api/sandbox/config/redirect/${item.id}`;
                            }
                          }}
                          className="action-btn"
                        />
                      </Tooltip>
                      {item.configKey && (
                        <Tooltip
                          title={dict(
                            'PC.Pages.MyComputerManage.connectionKeyTooltip',
                          )}
                        >
                          <Button
                            icon={<KeyOutlined />}
                            onClick={() => {
                              copyTextToClipboard(item.configKey || '', () => {
                                message.success(
                                  dict(
                                    'PC.Toast.MyComputerManage.connectionKeyCopied',
                                  ),
                                );
                              });
                            }}
                            className={classNames(
                              'action-btn',
                              styles['link-key-btn'],
                            )}
                          />
                        </Tooltip>
                      )}
                      <Tooltip
                        title={dict('PC.Pages.MyComputerManage.editTooltip')}
                      >
                        <Button
                          className="action-btn edit-btn"
                          icon={<EditOutlined />}
                          onClick={() => handleEdit(item)}
                        />
                      </Tooltip>
                      <Tooltip title={dict('PC.Common.Global.delete')}>
                        <Button
                          className="action-btn delete-btn"
                          icon={<DeleteOutlined />}
                          onClick={() => handleDelete(item.id)}
                        />
                      </Tooltip>
                    </Space>
                  </div>
                </div>
              </Card>
            </Col>
          ))}
        </Row>
      ) : (
        !loading && (
          <div style={{ padding: '300px 0' }}>
            <Empty
              description={dict(
                'PC.Pages.MyComputerManage.emptyComputerConfig',
              )}
            />
          </div>
        )
      )}
      <EditComputerModal
        open={editModalOpen}
        initialData={currentEditItem}
        onOpenChange={setEditModalOpen}
        onFinish={handleEditSubmit}
      />
    </WorkspaceLayout>
  );
};

export default MyComputerManage;
