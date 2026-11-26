import squareBannerImage from '@/assets/images/square_banner_image2.png';
import ExpertSummonModal from '@/components/business-component/ExpertSummonModal';
import PaymentSubscriptionModal from '@/components/business-component/PaymentSubscriptionModal';
import ButtonToggle from '@/components/ButtonToggle';
import ConditionRender from '@/components/ConditionRender';
import InfiniteScrollDiv from '@/components/custom/InfiniteScrollDiv';
import Loading from '@/components/custom/Loading';
import PageCard from '@/components/PageCard';
import { TENANT_CONFIG_INFO } from '@/constants/home.constants';
import useAgentPaymentIntercept from '@/hooks/useAgentPaymentIntercept';
import useSpaceSquare from '@/hooks/useSpaceSquare';
import useSubscription from '@/hooks/useSubscription';
import { getAppTabNavPath, isAppTabLimitReached } from '@/models/openedAppTabs';
import { dict } from '@/services/i18nRuntime';
import {
  apiPublishedAgentList,
  apiPublishedAppList,
  apiPublishedAppRecentlyUsedAdd,
  apiPublishedPluginList,
  apiPublishedSkillList,
  apiPublishedTemplateList,
  apiPublishedWorkflowList,
  APP_LIST_TARGET_SUBTYPES,
  APP_LIST_TARGET_TYPES,
  type PublishedAppListParams,
} from '@/services/square';
import { AgentComponentTypeEnum } from '@/types/enums/agent';
import {
  FilterOfficialEnum,
  SquareAgentTypeEnum,
  SquareTemplateTargetTypeEnum,
} from '@/types/enums/square';
import type { TenantConfigInfo } from '@/types/interfaces/login';
import { Page } from '@/types/interfaces/request';
import {
  SquarePublishedItemInfo,
  SquarePublishedListParams,
  SquareSearchParams,
} from '@/types/interfaces/square';
import { getToolPricingPeriodLabel } from '@/utils/resourcePricing';
import { Empty, Input, message, Select, Tag } from 'antd';
import { SearchProps } from 'antd/es/input';
import classNames from 'classnames';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { history, useLocation, useModel, useRequest } from 'umi';
import styles from './index.less';
import SingleAgent from './SingleAgent';
import SingleSkill from './SingleSkill';
import SquareComponentInfo from './SquareComponentInfo';
import TemplateItem from './TemplateItem';
const cx = classNames.bind(styles);

/**
 * 广场
 */
const Square: React.FC = () => {
  const { templateList } = useModel('squareModel');
  const { tenantConfigInfo } = useModel('tenantConfigInfo');
  const { openApp, openedAppTabs } = useModel('openedAppTabs');

  // 是否开启订阅功能
  const isEnableSubscription = tenantConfigInfo?.enableSubscription !== 0;

  const templateListTabs = templateList?.map((item: any) => ({
    label: item.description,
    value: item.name,
  }));

  const location = useLocation();
  // 配置信息
  const [configInfo, setConfigInfo] = useState<TenantConfigInfo>();
  const [loading, setLoading] = useState<boolean>(false);
  // 标题
  const [title, setTitle] = useState<string>(
    dict('PC.Pages.Square.Square.agent'),
  );

  // 过滤官方标识
  const [filterOfficial, setFilterOfficial] = useState<FilterOfficialEnum>(
    FilterOfficialEnum.All,
  );
  // 过滤官方标识内容
  const FILTER_OFFICIAL = [
    {
      value: FilterOfficialEnum.All,
      label: dict('PC.Pages.Square.Square.all'),
    },
    {
      value: FilterOfficialEnum.Official,
      label: dict('PC.Pages.Square.Square.onlyOfficial', title),
    },
  ];

  // 分类名称
  const categoryNameRef = useRef<string>('');
  // 分类类型，默认智能体
  const categoryTypeRef = useRef<SquareAgentTypeEnum>(
    SquareAgentTypeEnum.Agent,
  );

  // 模板模式下，目标类型tabs激活的key
  const activeKeyRef = useRef<SquareTemplateTargetTypeEnum>();

  // 当前页码
  const [page, setPage] = useState<number>(1);
  // 是否有更多数据
  const [hasMore, setHasMore] = useState<boolean>(true);
  // 文档搜索关键词
  const [keyword, setKeyword] = useState<string>('');
  // 接口地址， 默认智能体列表(网页应用走 app/list 应用列表接口,其参数
  // targetType 为 string、其余列表接口为枚举,逆变不兼容,故 ref 参数按
  // any 放宽,各 tab 的 handleQuery 自行保证参数形状正确)
  const apiUrlRef = useRef<(data: any) => any>(apiPublishedAgentList);

  // 滚动容器与内容区域，用于自动补全加载
  const containerRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  // ===================== 付费订阅 =====================
  // 付费订阅弹窗（对齐会话页 PaymentSubscriptionModal）
  const [openPaymentModal, setOpenPaymentModal] = useState<boolean>(false);

  // 创建订阅订单 + 当前技能维度「我的订阅」
  const {
    createSubscriptionOrder,
    querySkillSubscriptionPlans,
    loadingTargetPricing,
    targetSubscriptionPlans,
    mySubscriptionInfo,
    loadingMySubscription,
  } = useSubscription();

  const {
    squareComponentList,
    setSquareComponentList,
    handleClick,
    handleToggleCollectSuccess,
  } = useSpaceSquare();

  /**
   * 复核/订阅确认后就地回写列表角标的订阅状态(按 targetId,详情口径为权威),
   * 供付费智能体拦截 hook 使用
   */
  const markAgentSubscribed = useCallback(
    (targetId: number, subscribed = true) => {
      setSquareComponentList((prev) =>
        prev.map((it) =>
          it.targetId === targetId ? { ...it, subscribed } : it,
        ),
      );
    },
    [setSquareComponentList],
  );

  // 付费智能体点击拦截(与专家&专家团页付费专家同口径):
  // 未订阅的付费智能体点卡片先按详情复核,确认后弹统一专家卡原地订阅/付费,
  // 不再直接跳详情页;订阅放行后继续原跳转
  const {
    paymentItem: agentPaymentItem,
    closePaymentModal,
    interceptAgentClick,
    handleSummonFromCard,
  } = useAgentPaymentIntercept({
    enabled: isEnableSubscription,
    onSubscribed: markAgentSubscribed,
  });

  // 获取租户配置信息

  const handleClickSkill = (item: SquarePublishedItemInfo) => {
    const { targetId, paymentRequired, subscribed } = item;

    // 如果开启订阅功能，且技能需要付费，则打开付费订阅弹窗
    if (isEnableSubscription && paymentRequired && !subscribed) {
      // 查询技能订阅计划列表以及当前技能我的订阅信息
      querySkillSubscriptionPlans(targetId);
      // 打开付费订阅弹窗
      setOpenPaymentModal(true);
    } else {
      const agentId = tenantConfigInfo?.defaultTaskAgentId;
      if (!agentId) {
        // 站点默认通用型智能体未配置
        message.warning(
          dict('PC.Pages.Square.Square.defaultAgentNotConfigured'),
        );
        return;
      }
      history.push(
        `/agent/${agentId}?skillId=${
          item.targetId
        }&skillName=${encodeURIComponent(item.name)}`,
      );
    }
  };

  // 点击技能卡片
  const handleClickSkillCard = (item: SquarePublishedItemInfo) => {
    const { targetId, targetType, paymentRequired, subscribed } = item;

    // 如果开启订阅功能，且技能需要付费，则打开付费订阅弹窗
    if (isEnableSubscription && paymentRequired && !subscribed) {
      // 查询技能订阅计划列表以及当前技能我的订阅信息
      querySkillSubscriptionPlans(targetId);
      // 打开付费订阅弹窗
      setOpenPaymentModal(true);
    } else {
      handleClick(targetId, targetType);
    }
  };

  // 查询列表成功后处理数据
  const handleSuccess = (result: Page<SquarePublishedItemInfo>) => {
    const { records, pages, current } = result;
    const data = records || [];
    setSquareComponentList((prev) => {
      return current === 1 ? data : [...prev, ...data];
    });
    // 如果当前页码大于等于总页数，则不再加载更多数据
    setHasMore(current < pages);
    // 更新页码
    setPage(current);
    setLoading(false);
  };

  // 广场-已发布列表接口
  const { run: runSquareList, cancel: cancelSquareList } = useRequest(
    (data: SquarePublishedListParams) => apiUrlRef.current(data),
    {
      manual: true,
      debounceInterval: 300,
      onSuccess: (result: Page<SquarePublishedItemInfo>) => {
        handleSuccess(result);
      },
      onError: () => {
        setLoading(false);
      },
    },
  );

  // 点击三方/网站应用上报最近使用:POST /api/published/app/recentlyUsed/add
  // (projectId=targetId、projectType=targetType),异步上报不阻塞跳转;
  // 广场无最近使用区,成功后不重拉列表(与女娲应用页同口径,网页应用不上报)
  const { run: runRecentlyUsedAdd } = useRequest(
    (app: SquarePublishedItemInfo) =>
      apiPublishedAppRecentlyUsedAdd({
        projectId: app.targetId,
        projectType: app.targetType,
      }),
    { manual: true },
  );

  /**
   * 网页应用（Agent + PageApp）点击与女娲应用页一致：
   * 标签满 5 个时提示并拦截打开；不上报最近使用；登记多开标签后打开智能体页。
   */
  const handlePageAppClick = (app: SquarePublishedItemInfo) => {
    const routePath = `/agent/${app.targetId}`;
    if (isAppTabLimitReached(openedAppTabs, routePath)) {
      message.warning(dict('PC.Pages.NuwaApps.appTabLimitReached'));
      return;
    }
    openApp({
      targetId: app.targetId,
      name: app.name,
      icon: app.icon,
      routePath,
    });
    history.push(routePath);
  };

  // 初始化配置信息
  const initValues = (params: SquareSearchParams) => {
    const { cate_type, cate_name } = params;
    // 分类类型
    categoryTypeRef.current = cate_type as SquareAgentTypeEnum;
    // 分类名称
    categoryNameRef.current = cate_name;

    // 分类类型
    switch (cate_type) {
      case SquareAgentTypeEnum.Agent:
        setTitle(dict('PC.Pages.Square.Square.agent'));
        apiUrlRef.current = apiPublishedAgentList;
        break;
      case SquareAgentTypeEnum.PageApp:
        setTitle(dict('PC.Pages.Square.Square.pageApp'));
        // 网页应用走应用列表接口:网页/全栈/三方三类应用聚合展示
        apiUrlRef.current = apiPublishedAppList;
        break;
      case SquareAgentTypeEnum.Skill:
        setTitle(dict('PC.Pages.Square.Square.skill'));
        apiUrlRef.current = apiPublishedSkillList;
        break;
      case SquareAgentTypeEnum.Plugin:
        setTitle(dict('PC.Pages.Square.Square.plugin'));
        apiUrlRef.current = apiPublishedPluginList;
        break;
      case SquareAgentTypeEnum.Workflow:
        setTitle(dict('PC.Pages.Square.Square.workflow'));
        apiUrlRef.current = apiPublishedWorkflowList;
        break;
      // 模板模式下，根据分类名称设置标题
      case SquareAgentTypeEnum.Template:
        {
          switch (cate_name) {
            case SquareTemplateTargetTypeEnum.PageApp:
              setTitle(dict('PC.Pages.Square.Square.pageApp'));
              break;
            case SquareTemplateTargetTypeEnum.ChatBot:
              setTitle(dict('PC.Pages.Square.Square.agent'));
              break;
            case SquareTemplateTargetTypeEnum.Workflow:
              setTitle(dict('PC.Pages.Square.Square.workflow'));
              break;
            case SquareTemplateTargetTypeEnum.Skill:
              setTitle(dict('PC.Pages.Square.Square.skill'));
              break;
            default:
              setTitle(dict('PC.Pages.Square.Square.template'));
              break;
          }
          apiUrlRef.current = apiPublishedTemplateList;
        }
        break;
    }
  };

  // 查询列表
  const handleQuery = (
    pageIndex: number = 1,
    kw: string = keyword,
    official: FilterOfficialEnum = filterOfficial,
  ) => {
    const data: SquarePublishedListParams &
      PublishedAppListParams & {
        category?: any;
        targetType?: any;
        targetSubType?: any;
        official?: boolean;
      } = {
      page: pageIndex,
      pageSize: 48,
      // 分类名称
      category: categoryNameRef.current,
      kw,
    };

    // 智能体
    if (categoryTypeRef.current === SquareAgentTypeEnum.Agent) {
      data.targetType = AgentComponentTypeEnum.Agent;
      // 目标子类型（查询智能体时，需要设置目标子类型, ChatBot查询的智能体包含了对话型智能体和通用型智能体）
      data.targetSubType = 'ChatBot';
    }

    // 网页应用:应用列表接口按类型/子类型集合过滤,网页/全栈/三方三类
    // 聚合(与女娲应用页同口径,不含 scope;official 仅官方筛选时统一补传)
    if (categoryTypeRef.current === SquareAgentTypeEnum.PageApp) {
      data.targetTypes = APP_LIST_TARGET_TYPES;
      data.targetSubTypes = APP_LIST_TARGET_SUBTYPES;
    }

    /**
     * 模板模式下，需要设置目标类型和目标子类型【特殊处理】
     */
    if (categoryTypeRef.current === SquareAgentTypeEnum.Template) {
      // 智能体和网页应用需要设置目标子类型
      data.category = activeKeyRef.current;

      // 如果是模板下的智能体或者网页应用
      if (
        categoryNameRef.current === SquareTemplateTargetTypeEnum.ChatBot ||
        categoryNameRef.current === SquareTemplateTargetTypeEnum.PageApp
      ) {
        data.targetType = AgentComponentTypeEnum.Agent;
        data.targetSubType = categoryNameRef.current;
      } else if (categoryNameRef.current) {
        // 工作流、技能
        data.targetType = categoryNameRef.current;
      }
    }

    // 设置过滤官方标识
    if (official === FilterOfficialEnum.Official) {
      data.official = true;
    }

    runSquareList(data);
  };

  // 滚动加载下一页
  const handleScroll = useCallback(() => {
    if (loading || !hasMore) return;
    // 下一页页码
    const nextPage = page + 1;
    // 滚动时，不改变关键词
    handleQuery(nextPage);
  }, [page, loading, hasMore, handleQuery]);

  // 初始化加载
  const effectLoadFn = () => {
    cancelSquareList();
    setPage(1);
    setHasMore(false);
    setKeyword('');
    setSquareComponentList([]);
    activeKeyRef.current = undefined;
    setLoading(true);
    // 查询列表
    handleQuery(1, '', FilterOfficialEnum.All);
  };

  useEffect(() => {
    // 配置信息
    const info = localStorage.getItem(TENANT_CONFIG_INFO);
    if (info) {
      setConfigInfo(JSON.parse(info));
    }

    // 获取url search参数
    const searchParams = new URLSearchParams(location.search);
    const cate_type = searchParams.get('cate_type') || '';
    const cate_name = searchParams.get('cate_name') || '';

    const params: SquareSearchParams = {
      cate_type,
      cate_name,
    };
    // 设置默认过滤官方标识
    setFilterOfficial(FilterOfficialEnum.All);
    initValues(params);
    effectLoadFn();
  }, [location]);

  /**
   * 检查列表内容是否填满容器，如果未填满且还有更多数据，则自动加载下一页
   */
  const checkAndAutoFill = useCallback(() => {
    if (
      !containerRef.current ||
      !contentRef.current ||
      loading ||
      !hasMore ||
      !squareComponentList ||
      squareComponentList.length === 0
    ) {
      return;
    }

    const containerHeight = containerRef.current.clientHeight;
    const contentHeight = contentRef.current.scrollHeight;

    // 如果内容没填满容器，继续加载
    if (contentHeight <= containerHeight) {
      handleScroll();
    }
  }, [loading, hasMore, squareComponentList, handleScroll]);

  // 数据更新后检查是否需要自动补充加载
  useEffect(() => {
    const timer = window.setTimeout(checkAndAutoFill, 100);
    return () => window.clearTimeout(timer);
  }, [squareComponentList, checkAndAutoFill]);

  // 窗口大小变化时重新检查
  useEffect(() => {
    const handleResize = () => {
      checkAndAutoFill();
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [checkAndAutoFill]);

  // 点击打开页面
  const handleLink = () => {
    if (configInfo?.squareBannerLinkUrl) {
      window.open(configInfo.squareBannerLinkUrl, '_blank');
    }
  };

  // 搜索
  const onSearch: SearchProps['onSearch'] = (value) => {
    cancelSquareList();
    setLoading(true);
    setSquareComponentList([]);
    setPage(1);
    setHasMore(false);
    handleQuery(1, value);
  };

  // 切换标签页 targetType: 组件类型，agent: 智能体，plugin: 插件，workflow: 工作流，template: 模板
  const handleTabClick = (targetType: React.Key) => {
    cancelSquareList();
    setLoading(true);
    setSquareComponentList([]);
    setPage(1);
    setHasMore(false);
    const _activeKey = targetType as SquareTemplateTargetTypeEnum;
    activeKeyRef.current = _activeKey;
    handleQuery(1, keyword);
  };

  // 获取订阅标签
  const getSubscribedLabel = (subscribed: boolean) => {
    return (
      <Tag
        color={subscribed ? 'success' : 'processing'}
        style={{ marginRight: 0, flexShrink: 0 }}
      >
        {subscribed
          ? dict('PC.Pages.Square.SingleAgent.subscribed')
          : dict('PC.Pages.Square.SingleAgent.paid')}
      </Tag>
    );
  };

  // 获取付费标签
  const getPaymentExtra = (
    info: SquarePublishedItemInfo,
    isPluginAndWorkflow: boolean = false,
  ) => {
    const { paymentRequired, subscribed, price } = info;
    /** 需付费时在卡片角标展示「付费 / 已订阅」 */
    const paymentExtra =
      isEnableSubscription && paymentRequired === true ? (
        isPluginAndWorkflow && price ? (
          <span className={cx(styles['price-title'])}>
            {`${dict(
              'PC.Common.Global.currencySymbol',
            )}${price}/${getToolPricingPeriodLabel(info.pricingType)}`}
          </span>
        ) : (
          getSubscribedLabel(subscribed)
        )
      ) : undefined;

    return paymentExtra;
  };

  return (
    <div className={cx(styles.container, 'h-full', 'flex', 'flex-col')}>
      <header
        className={cx(styles.header)}
        onClick={handleLink}
        style={{
          backgroundImage: `url(${
            configInfo?.squareBanner || (squareBannerImage as string)
          })`,
        }}
      >
        <h3 className={cx('text-ellipsis-2')}>
          {configInfo?.squareBannerText ||
            dict('PC.Pages.Square.Square.bannerTitle')}
        </h3>
        <p className={cx('text-ellipsis-2')}>
          {configInfo?.squareBannerSubText ||
            dict('PC.Pages.Square.Square.bannerSubtitle')}
        </p>
      </header>
      <div
        className={cx(
          'flex',
          'items-center',
          'content-between',
          styles['title-box'],
        )}
      >
        <div className={cx('flex', 'items-center', 'gap-10')}>
          <h6 className={cx(styles['theme-title'])}>{title}</h6>
          {categoryTypeRef.current === SquareAgentTypeEnum.Template &&
            categoryNameRef.current && (
              <Select
                options={templateListTabs}
                value={activeKeyRef.current}
                style={{ width: 160, marginLeft: 10 }}
                placeholder={dict('PC.Pages.Square.Square.selectCategory')}
                allowClear
                onChange={(value) => handleTabClick(value as React.Key)}
              />
            )}
          <ButtonToggle
            style={{ marginLeft: 10 }}
            options={FILTER_OFFICIAL}
            value={filterOfficial}
            onChange={(value) => {
              const val = value as FilterOfficialEnum;
              cancelSquareList();
              setFilterOfficial(val);
              setLoading(true);
              setSquareComponentList([]);
              setPage(1);
              setHasMore(false);
              handleQuery(1, keyword, val);
            }}
          />
        </div>
        <Input.Search
          className={cx(styles['search-input'])}
          key={categoryNameRef.current}
          placeholder={dict('PC.Pages.Square.Square.search')}
          allowClear
          value={keyword}
          onSearch={onSearch}
          onChange={(e) => setKeyword(e.target.value)}
        />
      </div>

      <div
        id="scrollableDiv"
        ref={containerRef}
        className="scroll-container-hide"
      >
        <InfiniteScrollDiv
          scrollableTarget="scrollableDiv"
          list={squareComponentList}
          hasMore={hasMore}
          showLoader={!loading}
          onScroll={handleScroll}
        >
          <div ref={contentRef}>
            {loading ? (
              <Loading className={cx(styles['min-height-300'])} />
            ) : squareComponentList?.length > 0 ? (
              <div className={cx(styles['list-section'])}>
                {squareComponentList.map((item, index) => {
                  /** 需付费时在卡片角标展示「付费 / 已订阅」 */
                  let paymentExtra;

                  // 智能体、技能模式下，显示订阅标签
                  if (
                    categoryTypeRef.current === SquareAgentTypeEnum.Agent ||
                    categoryTypeRef.current === SquareAgentTypeEnum.Skill
                  ) {
                    paymentExtra = getPaymentExtra(item);
                  }

                  // 智能体模式下，显示智能体、网页应用组件
                  if (
                    categoryTypeRef.current === SquareAgentTypeEnum.Agent ||
                    categoryTypeRef.current === SquareAgentTypeEnum.PageApp
                  ) {
                    // 全栈/三方应用与女娲应用页同口径:先异步上报最近使用
                    // (不阻塞跳转)再跳网站应用页,不经智能体付费拦截;
                    // 网页应用(Agent+PageApp)走原链路(不上报)
                    const handleAgentCardClick = () => {
                      if (
                        item.targetType === AgentComponentTypeEnum.UserApp ||
                        item.targetType === AgentComponentTypeEnum.ThirdApp
                      ) {
                        const routePath = `/user-app/${item.targetId}`;
                        // 三方应用主页地址:有值时随标签保存并附 query 跳转
                        const homepageUrl =
                          item.targetType === AgentComponentTypeEnum.ThirdApp
                            ? item.homepageUrl?.trim() || undefined
                            : undefined;
                        // 与女娲应用页一致:标签满 5 个时提示并拦截打开
                        if (isAppTabLimitReached(openedAppTabs, routePath)) {
                          message.warning(
                            dict('PC.Pages.NuwaApps.appTabLimitReached'),
                          );
                          return;
                        }
                        runRecentlyUsedAdd(item);
                        openApp({
                          targetId: item.targetId,
                          name: item.name,
                          icon: item.icon,
                          routePath,
                          homepageUrl,
                        });
                        history.push(
                          getAppTabNavPath({ routePath, homepageUrl }),
                        );
                        return;
                      }

                      if (
                        item.targetType === AgentComponentTypeEnum.Agent &&
                        item.targetSubType === AgentComponentTypeEnum.PageApp
                      ) {
                        handlePageAppClick(item);
                        return;
                      }

                      return interceptAgentClick(item, () =>
                        handleClick(
                          item.targetId,
                          item.targetType,
                          'square',
                          // 智能体上框展示信息（bug 2398）
                          { name: item.name, icon: item.icon },
                        ),
                      );
                    };
                    return (
                      <SingleAgent
                        key={index}
                        // 智能体 tab 卡片图标裁圆（网页应用 tab 保持方形）
                        iconShape={
                          categoryTypeRef.current === SquareAgentTypeEnum.Agent
                            ? 'circle'
                            : 'square'
                        }
                        extra={paymentExtra}
                        publishedItemInfo={item}
                        onToggleCollectSuccess={handleToggleCollectSuccess}
                        onClick={handleAgentCardClick}
                        onStartUse={handleAgentCardClick}
                      />
                    );
                  } else if (
                    // 技能模式下，显示技能组件
                    categoryTypeRef.current === SquareAgentTypeEnum.Skill
                  ) {
                    return (
                      <SingleSkill
                        showUserCount={false}
                        showConvCount={false}
                        key={index}
                        extra={paymentExtra}
                        publishedItemInfo={item}
                        onToggleCollectSuccess={handleToggleCollectSuccess}
                        onClick={() => handleClickSkillCard(item)}
                        onStartUse={() => handleClickSkill(item)}
                      />
                    );
                  }
                  // 模板模式下，根据分类名称显示不同的组件
                  else if (
                    categoryTypeRef.current === SquareAgentTypeEnum.Template
                  ) {
                    // 模板下的网页应用
                    if (
                      categoryNameRef.current ===
                      SquareTemplateTargetTypeEnum.PageApp
                    ) {
                      return (
                        <PageCard
                          key={index}
                          coverImg={item.coverImg}
                          name={item.name}
                          avatar={item.publishUser?.avatar}
                          userName={
                            item.publishUser?.nickName ||
                            item.publishUser?.userName
                          }
                          created={item.created}
                          onClick={() =>
                            handleClick(item.targetId, item.targetType)
                          }
                        />
                      );
                    } else {
                      // 模板下的智能体、工作流、技能
                      return (
                        <TemplateItem
                          key={index}
                          publishedItemInfo={item}
                          onClick={() =>
                            // 智能体条目同样走上框（bug 2398），非智能体类型分支内自行分流
                            handleClick(
                              item.targetId,
                              item.targetType,
                              'square',
                              {
                                name: item.name,
                                icon: item.icon,
                              },
                            )
                          }
                        />
                      );
                    }
                  } else {
                    const paymentExtra = getPaymentExtra(item, true);
                    // 插件、工作流
                    return (
                      <SquareComponentInfo
                        key={index}
                        extra={paymentExtra}
                        publishedItemInfo={item}
                        onToggleCollectSuccess={handleToggleCollectSuccess}
                        onClick={() =>
                          handleClick(item.targetId, item.targetType)
                        }
                      />
                    );
                  }
                })}
              </div>
            ) : (
              <div
                className={cx(
                  'flex',
                  'flex-1',
                  'items-center',
                  'content-center',
                )}
              >
                <Empty
                  className={cx(
                    styles['min-height-300'],
                    'flex',
                    'flex-col',
                    'items-center',
                    'content-center',
                  )}
                  description={dict('PC.Common.Global.emptyData')}
                />
              </div>
            )}
          </div>
        </InfiniteScrollDiv>

        <ConditionRender condition={isEnableSubscription}>
          {/* 付费订阅套餐弹窗 */}
          <PaymentSubscriptionModal
            open={openPaymentModal}
            targetType="Skill"
            loading={loadingTargetPricing || loadingMySubscription}
            plans={targetSubscriptionPlans}
            // 当前订阅信息
            currentSubscribedInfo={
              mySubscriptionInfo?.currentSubscription ?? null
            }
            onClose={() => setOpenPaymentModal(false)}
            onSubscribe={createSubscriptionOrder}
          />
        </ConditionRender>

        {/* 付费智能体统一专家卡弹窗(与专家&专家团页同款):未订阅的付费
            智能体点卡片且详情复核确认后弹出,卡内订阅+召唤自闭环;放行后
            就地更新角标并继续原跳转 */}
        <ConditionRender condition={isEnableSubscription}>
          <ExpertSummonModal
            open={!!agentPaymentItem}
            expert={
              agentPaymentItem
                ? {
                    targetId: agentPaymentItem.targetId,
                    name: agentPaymentItem.name,
                    icon: agentPaymentItem.icon,
                    description: agentPaymentItem.description,
                    // 使用人数取统计信息(无值卡内不展示)
                    userCount: agentPaymentItem.statistics?.userCount,
                    // 拦截时已按详情复核确认付费未订阅
                    paymentRequired: true,
                    subscribed: false,
                  }
                : null
            }
            onClose={closePaymentModal}
            onSummon={handleSummonFromCard}
          />
        </ConditionRender>
      </div>
    </div>
  );
};

export default Square;
