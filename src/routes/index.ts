import { EN_US } from '../locales/i18n/en-US';

/**
 * 路由配置会在 Umi 读取 config 时于 Node 环境直接执行。
 * 这里不能依赖运行时 i18n service，否则 pre-commit 的配置解析阶段会报模块解析错误。
 * 因此路由名称统一从本地静态词典读取，缺失时回退为 key 本身。
 */
const getRouteLabel = (key: string): string => EN_US[key] || key;
const isDevelopment =
  process.env.UMI_ENV === 'development' ||
  process.env.NODE_ENV === 'development';

const routes = [
  {
    path: '/qrlogin/:sceneId',
    component: '@/pages/QrLoginEntry',
    layout: false,
  },
  {
    path: '/invite/space/:code',
    component: '@/pages/SpaceInvite',
    layout: false,
  },
  {
    path: '/login',
    component: '@/pages/Login',
    layout: false,
  },
  {
    path: '/verify-code',
    component: '@/pages/VerifyCode',
    layout: false,
  },
  {
    path: '/set-password',
    component: '@/pages/SetPassword',
    layout: false,
  },
  {
    path: '/chat-temp/:chatKey',
    // 沉浸壳顶行退让（禅道 2429，同 /app 树）：临时会话页头部/预览关闭键
    // 不再渲染进壳工具栏带；浏览器下 wrapper 直通零影响
    component: '@/pages/ChatTemp',
    wrappers: ['@/wrappers/immersiveShellAvoid'],
    layout: false,
  },
  {
    path: '/',
    component: '@/layouts',
    wrappers: ['@/wrappers/authWithLoading'],
    layout: false,
    routes: [
      { path: '/', component: '@/pages/Index' },
      { path: '/home', component: '@/pages/Home' },
      {
        path: '/open-iframe-page/:menuCode',
        component: '@/pages/OpenIframePage',
      },
      // 稳定菜单入口及深链均由主站路由承接，微应用实例留在布局的持久宿主中。
      { path: '/repo-entry', component: '@/pages/MicroAppEntry' },
      { path: '/repo/*', component: '@/pages/MicroAppEntry' },
      { path: '/message-entry', component: '@/pages/MicroAppEntry' },
      { path: '/instant-message/*', component: '@/pages/MicroAppEntry' },
      { path: '/home/chat/:id/:agentId', component: '@/pages/Chat' },
      { path: '/my-computer-manage', component: '@/pages/MyComputerManage' },
      { path: '/agent/:agentId', component: '@/pages/AgentDetails' },
      // 网站应用页(女娲应用-网站应用卡片入口:左侧会话区 + 右侧应用域名 iframe)
      { path: '/user-app/:appId', component: '@/pages/UserApp' },
      { path: '/space', component: '@/pages/Space' },
      { path: '/space/:spaceId/develop', component: '@/pages/SpaceDevelop' },
      // 页面开发
      {
        path: '/space/:spaceId/page-develop',
        component: '@/pages/SpacePageDevelop',
      },
      // 新建项目
      {
        path: '/space/:spaceId/create-project',
        component: '@/pages/SpaceCreateProject',
      },
      // 项目管理（三类项目列表：常规项目/网页应用/网站应用）
      {
        path: '/space/:spaceId/project-manage',
        component: '@/pages/SpaceProjectManage',
      },
      // 常规项目
      {
        path: '/space/:spaceId/normal-project',
        component: '@/pages/SpaceProjectManage/NormalProject',
      },
      // 常规项目详情
      {
        path: '/space/:spaceId/normal-project-detail/:projectId',
        component: '@/pages/SpaceProjectManage/NormalProjectDetail',
      },
      // 网站应用
      {
        path: '/space/:spaceId/userapp-project',
        component: '@/pages/SpaceProjectManage/UserAppProject',
      },
      // 第三方应用接入
      {
        path: '/space/:spaceId/third-app-integration',
        component: '@/pages/SpaceProjectManage/ThirdAppIntegration',
      },
      // 三方应用详情
      {
        path: '/space/:spaceId/third-app-detail/:projectId',
        component: '@/pages/SpaceProjectManage/ThirdAppDetail',
      },
      // 应用项目详情
      {
        path: '/space/:spaceId/app-project-detail/:appId',
        component: '@/pages/SpaceProjectManage/AppProjectDetail',
      },
      // 全屏工作台页组：单栏模式（style3）下与主站同用 page-container 容器、
      // 侧栏常驻并抑制二级菜单列（由 layouts/index.tsx 依 fullscreenWorkbenchPaths
      // 判定，侧栏实例跨跳转存活）；经典风格/移动端经 SidebarShell bare 形态
      // 维持全屏现状。鉴权由根路由 authWithLoading 统一承担（子路由不再套一层，
      // 避免每次跳转闪 Loading）；immersiveShellAvoid 继续负责沉浸态顶部避让。
      {
        path: '/space/:spaceId/workflow/:workflowId',
        component: '@/pages/Antv-X6',
        wrappers: ['@/wrappers/immersiveShellAvoid'],
        layout: false,
      },
      {
        path: '/space/:spaceId/agent/:agentId',
        component: '@/pages/EditAgent',
        wrappers: ['@/wrappers/immersiveShellAvoid'],
        layout: false,
      },
      {
        path: '/space/:spaceId/app-dev/:projectId',
        component: '@/pages/AppDev',
        wrappers: ['@/wrappers/immersiveShellAvoid'],
        layout: false,
      },
      {
        path: '/space/:spaceId/app-pro/:appId/:conversationId',
        component: '@/pages/AppDevPro',
        wrappers: ['@/wrappers/immersiveShellAvoid'],
        layout: false,
      },
      {
        path: '/space/:spaceId/app-dev-design/:projectId',
        component: '@/pages/AppDevDesign',
        wrappers: ['@/wrappers/immersiveShellAvoid'],
        layout: false,
      },
      {
        path: '/space/:spaceId/agent-dev',
        component: '@/pages/ConversationAgent',
        wrappers: ['@/wrappers/immersiveShellAvoid'],
        layout: false,
      },
      // 技能管理
      {
        path: '/space/:spaceId/skill-manage',
        component: '@/pages/SpaceSkillManage',
      },
      // 任务中心
      {
        path: '/space/:spaceId/task-center',
        component: '@/pages/SpaceTaskCenter',
      },
      // IM 机器人
      {
        path: '/space/:spaceId/im-channel',
        component: '@/pages/IMChannel',
      },
      {
        path: '/space/:spaceId/skill-details/:skillId',
        component: '@/pages/SkillDetails',
      },
      // 待审核的技能详情
      {
        path: '/space/:spaceId/apply/skill-details/:skillId',
        component: '@/pages/ApplySkillDetails',
      },
      // 已发布的技能详情
      {
        path: '/space/:spaceId/published/skill-details/:skillId',
        component: '@/pages/PublishedSkillDetails',
      },
      {
        path: '/space/:spaceId/skill-details-conversation/:skillId',
        component: '@/pages/SkillDetailsConversation',
      },
      { path: '/space/:spaceId/:agentId/log', component: '@/pages/SpaceLog' },
      { path: '/space/:spaceId/library', component: '@/pages/SpaceLibrary' },
      // 组件资源子页面
      {
        path: '/space/:spaceId/plugin',
        component: '@/pages/SpaceResource/Plugin',
      },
      {
        path: '/space/:spaceId/workflow',
        component: '@/pages/SpaceResource/Workflow',
      },
      {
        path: '/space/:spaceId/knowledge',
        component: '@/pages/SpaceResource/Knowledge',
      },
      {
        path: '/space/:spaceId/storage',
        component: '@/pages/SpaceResource/Storage',
      },
      {
        path: '/space/:spaceId/model-manage',
        component: '@/pages/SpaceResource/ModelManage',
      },
      // 连接器
      {
        path: '/space/:spaceId/connector',
        component: '@/pages/SpaceResource/Connector',
      },
      // 资源定价
      {
        path: '/space/:spaceId/resource-pricing',
        component: '@/pages/SpaceResource/Pricing',
      },
      // 智能体用户订阅
      {
        path: '/space/:spaceId/agent-subscriptions',
        component: '@/pages/SpaceResource/AgentSubscriptions',
      },
      // 订阅设置
      {
        path: '/space/:spaceId/subscription-settings',
        component: '@/pages/SpaceResource/SubscriptionSettings',
      },
      // 插件、工作流、MCP日志
      {
        path: '/space/:spaceId/library-log',
        component: '@/pages/SpaceLibraryLog',
      },
      { path: '/space/:spaceId/mcp', component: '@/pages/SpaceMcpManage' },
      {
        path: '/space/:spaceId/mcp/create',
        component: '@/pages/SpaceMcpCreate',
      },
      {
        path: '/space/:spaceId/mcp/edit/:mcpId',
        component: '@/pages/SpaceMcpEdit',
      },
      {
        path: '/space/:spaceId/space-square',
        component: '@/pages/SpaceSquare',
      },
      { path: '/space/:spaceId/team', component: '@/pages/TeamSetting' },
      {
        path: '/space/:spaceId/plugin/:pluginId',
        component: '@/pages/SpacePluginTool',
      },
      {
        path: '/space/:spaceId/plugin/:pluginId/cloud-tool',
        component: '@/pages/SpacePluginCloudTool',
      },
      {
        path: '/space/:spaceId/knowledge/:knowledgeId',
        component: '@/pages/SpaceKnowledge',
      },
      {
        path: '/space/:spaceId/table/:tableId',
        component: '@/pages/SpaceTable',
      },

      { path: '/square', component: '@/pages/Square' },
      // 空间广场-插件详情
      {
        path: '/space/publish/plugin/:pluginId',
        component: '@/pages/Square/PluginDetail',
      },
      // 空间广场-工作流详情
      {
        path: '/space/publish/workflow/:workflowId',
        component: '@/pages/Square/WorkflowIdDetail',
      },
      // 空间广场-技能详情
      {
        path: '/space/publish/skill/:skillId',
        component: '@/pages/Square/SkillDetail',
      },
      // 广场-插件详情
      {
        path: '/square/publish/plugin/:pluginId',
        component: '@/pages/Square/PluginDetail',
      },
      // 广场-工作流详情
      {
        path: '/square/publish/workflow/:workflowId',
        component: '@/pages/Square/WorkflowIdDetail',
      },
      // 广场-技能详情
      {
        path: '/square/publish/skill/:skillId',
        component: '@/pages/Square/SkillDetail',
      },
      // 专家·技能·连接器框架页（左侧分类菜单 + 右侧聚合内容，组件内按路径解析）
      {
        path: '/expert-skill-connector',
        redirect: '/expert-skill-connector/expert',
      },
      {
        path: '/expert-skill-connector/expert',
        component: '@/pages/ExpertSkillConnector',
      },
      {
        path: '/expert-skill-connector/skill',
        component: '@/pages/ExpertSkillConnector',
      },
      {
        path: '/expert-skill-connector/connector',
        component: '@/pages/ExpertSkillConnector',
      },
      // 女娲应用（一级菜单入口,菜单由菜单管理后台按 path 配置）
      {
        path: '/nuwa-apps',
        component: '@/pages/NuwaApps',
      },
      {
        path: '/history-conversation',
        component: '@/pages/HistoryConversation',
      },
      {
        path: '/more-page',
        name: getRouteLabel('PC.Routes.morePage'),
        routes: [
          {
            path: 'api-key',
            name: 'API KEY',
            component: '@/pages/MorePage/ApiKey',
          },
          {
            path: 'api-key-logs',
            name: 'API Call Logs',
            component: '@/pages/MorePage/ApiKeyLogs',
            hideInMenu: true,
          },
          {
            path: 'my-subscriptions',
            name: getRouteLabel('PC.Routes.mySubscriptions'),
            component: '@/pages/MorePage/MySubscriptions',
          },
          {
            path: 'my-orders',
            name: getRouteLabel('PC.Routes.myOrders'),
            component: '@/pages/MorePage/MyOrders',
          },
          {
            path: 'my-earnings',
            name: getRouteLabel('PC.Routes.myEarnings'),
            component: '@/pages/MorePage/MyEarnings',
          },
          {
            path: 'credit-records',
            name: getRouteLabel('PC.Routes.creditRecords'),
            component: '@/pages/MorePage/CreditRecords',
            hideInMenu: true,
          },
          {
            path: 'usage-stats',
            name: getRouteLabel('PC.Routes.usageStats'),
            component: '@/pages/MorePage/UsageStats',
          },
          {
            path: 'model-permissions',
            name: getRouteLabel('PC.Routes.modelPermissions'),
            component: '@/pages/MorePage/ModelPermissions',
          },
          // 历史会话
          {
            path: 'history-conversation',
            name: getRouteLabel('PC.Routes.historyConversation'),
            component: '@/pages/HistoryConversation',
          },
        ],
      },
      // 系统管理统一管理
      {
        path: '/system',
        name: getRouteLabel('PC.Routes.systemManagement'),
        routes: [
          {
            path: 'dashboard',
            name: getRouteLabel('PC.Routes.systemOverview'),
            component: '@/pages/SystemManagement/Dashboard',
          },
          {
            path: 'task-manage',
            name: getRouteLabel('PC.Routes.taskManagement'),
            component: '@/pages/SystemManagement/TaskManage',
          },
          {
            path: 'user/manage',
            name: getRouteLabel('PC.Routes.userManagement'),
            component: '@/pages/UserManage',
          },
          {
            path: 'publish/audit',
            name: getRouteLabel('PC.Routes.publishAudit'),
            component: '@/pages/PublishAudit',
          },
          {
            path: 'oauth2/scope-audit',
            name: getRouteLabel('PC.Routes.oauth2ScopeAudit'),
            component: '@/pages/SystemManagement/OAuth2ScopeAudit',
          },
          {
            path: 'published/manage',
            name: getRouteLabel('PC.Routes.publishedManagement'),
            component: '@/pages/PublishedManage',
          },
          {
            path: 'model/manage',
            name: getRouteLabel('PC.Routes.publicModelManagement'),
            component: '@/pages/GlobalModelManage',
          },
          {
            path: 'model/pricing',
            name: getRouteLabel('PC.Pages.SpaceResourcePricing.pageTitle'),
            component: '@/pages/GlobalModelManage/Pricing',
            hideInMenu: true,
          },
          {
            path: 'model/monitor',
            name: getRouteLabel('PC.Routes.modelMonitor'),
            component: '@/pages/SystemManagement/ModelMonitor',
          },
          {
            path: 'config',
            name: getRouteLabel('PC.Routes.systemConfig'),
            routes: [
              {
                path: 'setting',
                name: getRouteLabel('PC.Routes.systemSetting'),
                component: '@/pages/SystemManagement/SystemConfig/SystemConfig',
              },
              {
                path: 'theme',
                name: getRouteLabel('PC.Routes.themeConfig'),
                component: '@/pages/SystemManagement/SystemConfig/ThemeConfig',
              },
              {
                path: 'sandbox',
                name: getRouteLabel('PC.Routes.sandboxConfig'),
                component:
                  '@/pages/SystemManagement/SystemConfig/SandboxConfig',
              },
              {
                path: 'guide',
                name: getRouteLabel('PC.Routes.guideConfig'),
                component: '@/pages/SystemManagement/SystemConfig/GuideConfig',
              },
              {
                path: 'category',
                name: getRouteLabel('PC.Routes.categoryManagement'),
                component:
                  '@/pages/SystemManagement/SystemConfig/CategoryManage',
              },
              {
                path: 'sensitive-word',
                name: getRouteLabel('PC.Routes.sensitiveWordConfig'),
                component:
                  '@/pages/SystemManagement/SystemConfig/SensitiveWord',
              },
              {
                path: 'auth-method',
                name: getRouteLabel('PC.Routes.authMethodConfig'),
                component: '@/pages/SystemManagement/SystemConfig/AuthMethod',
              },
              {
                path: 'license',
                name: getRouteLabel('PC.Routes.licenseConfig'),
                component: '@/pages/SystemManagement/SystemConfig/License',
              },
              {
                path: 'i18n-lang',
                name: getRouteLabel('PC.Routes.i18nLangManagement'),
                component: '@/pages/SystemManagement/SystemConfig/I18nManage',
              },
              {
                path: 'lang-content/:lang',
                name: getRouteLabel('PC.Routes.i18nLangContent'),
                component: '@/pages/SystemManagement/SystemConfig/LangContent',
              },
            ],
          },
          {
            path: 'content',
            name: getRouteLabel('PC.Routes.contentManagement'),
            routes: [
              {
                path: 'content-space',
                name: getRouteLabel('PC.Routes.contentSpace'),
                component: '@/pages/SystemManagement/Content/Space',
              },
              {
                path: 'content-agent',
                name: getRouteLabel('PC.Routes.contentAgent'),
                component: '@/pages/SystemManagement/Content/Agent',
              },
              {
                path: 'content-web-application',
                name: getRouteLabel('PC.Routes.contentWebApplication'),
                component: '@/pages/SystemManagement/Content/WebApplication',
              },
              {
                path: 'content-knowledge-base',
                name: getRouteLabel('PC.Routes.contentKnowledgeBase'),
                component: '@/pages/SystemManagement/Content/KnowledgeBase',
              },
              {
                path: 'content-data-table',
                name: getRouteLabel('PC.Routes.contentDataTable'),
                component: '@/pages/SystemManagement/Content/DataTable',
              },
              {
                path: 'content-workflow',
                name: getRouteLabel('PC.Routes.contentWorkflow'),
                component: '@/pages/SystemManagement/Content/Workflow',
              },
              {
                path: 'content-plugin',
                name: getRouteLabel('PC.Routes.contentPlugin'),
                component: '@/pages/SystemManagement/Content/Plugin',
              },
              {
                path: 'content-mcp',
                name: 'MCP',
                component: '@/pages/SystemManagement/Content/Mcp',
              },
              {
                path: 'content-skill',
                name: getRouteLabel('PC.Routes.contentSkill'),
                component: '@/pages/SystemManagement/Content/Skill',
              },
              {
                path: 'official-connector',
                name: getRouteLabel('PC.Routes.connectorManage'),
                component: '@/pages/SystemManagement/ConnectorManage',
              },
            ],
          },
          {
            path: 'menu-permission',
            name: getRouteLabel('PC.Routes.menuPermission'),
            routes: [
              {
                path: 'permission-resources',
                name: getRouteLabel('PC.Routes.permissionResources'),
                component:
                  '@/pages/SystemManagement/MenuPermission/PermissionResources',
              },
              {
                path: 'menu-manage',
                name: getRouteLabel('PC.Routes.menuManage'),
                component: '@/pages/SystemManagement/MenuPermission/MenuManage',
              },
              {
                path: 'role-manage',
                name: getRouteLabel('PC.Routes.roleManage'),
                component: '@/pages/SystemManagement/MenuPermission/RoleManage',
              },
              {
                path: 'user-group-manage',
                name: getRouteLabel('PC.Routes.userGroupManage'),
                component:
                  '@/pages/SystemManagement/MenuPermission/UserGroupManage',
              },
            ],
          },
          {
            path: 'payment-earnings',
            name: getRouteLabel('PC.Routes.devPaymentEarnings'),
            routes: [
              {
                path: 'config',
                name: getRouteLabel('PC.Routes.paymentConfig'),
                component: '@/pages/SystemManagement/PaymentEarnings/Config',
              },
              {
                path: 'merchant-info',
                name: getRouteLabel('PC.Routes.paymentMerchantInfo'),
                component:
                  '@/pages/SystemManagement/PaymentEarnings/MerchantInfo',
              },
              {
                path: 'dev-payment',
                name: getRouteLabel('PC.Routes.devPaymentInfo'),
                component:
                  '@/pages/SystemManagement/PaymentEarnings/DevPayment',
              },
              {
                path: 'earnings-stats',
                name: getRouteLabel('PC.Routes.devEarningsStats'),
                component:
                  '@/pages/SystemManagement/PaymentEarnings/EarningsStats',
              },
              {
                path: 'withdrawal',
                name: getRouteLabel('PC.Routes.devWithdrawal'),
                component:
                  '@/pages/SystemManagement/PaymentEarnings/Withdrawal',
              },
              {
                path: 'orders',
                name: getRouteLabel('PC.Routes.paymentOrders'),
                component: '@/pages/SystemManagement/PaymentEarnings/Orders',
              },
              {
                path: 'earnings-detail',
                name: getRouteLabel('PC.Routes.devEarningsDetail'),
                component:
                  '@/pages/SystemManagement/PaymentEarnings/EarningsDetail',
              },
            ],
          },
          {
            path: 'subscription-credits',
            name: getRouteLabel('PC.Routes.adminSubscriptionCredits'),
            routes: [
              {
                path: 'basic-config',
                name: getRouteLabel('PC.Routes.subsBasicConfig'),
                component:
                  '@/pages/SystemManagement/SubscriptionCredits/BasicConfig',
              },
              {
                path: 'plans',
                name: getRouteLabel('PC.Routes.subsPlans'),
                component: '@/pages/SystemManagement/SubscriptionCredits/Plans',
              },
              {
                path: 'credit-packages',
                name: getRouteLabel('PC.Routes.creditsPackages'),
                component:
                  '@/pages/SystemManagement/SubscriptionCredits/CreditPackages',
              },
              {
                path: 'user-credits',
                name: getRouteLabel('PC.Routes.userCreditsQuery'),
                component:
                  '@/pages/SystemManagement/SubscriptionCredits/UserCredits',
              },
              {
                path: 'credit-records',
                name: getRouteLabel('PC.Routes.creditsRecordsQuery'),
                component:
                  '@/pages/SystemManagement/SubscriptionCredits/CreditRecords',
              },
              {
                path: 'orders',
                name: getRouteLabel('PC.Routes.subsOrders'),
                component:
                  '@/pages/SystemManagement/SubscriptionCredits/Orders',
              },
            ],
          },
          {
            path: 'recommend-manage',
            name: getRouteLabel('PC.Routes.recommendManage'),
            routes: [
              {
                path: 'home',
                name: getRouteLabel('PC.Routes.homeRecommend'),
                component:
                  '@/pages/SystemManagement/RecommendManage/HomeRecommend',
              },
              {
                path: 'official',
                name: getRouteLabel('PC.Routes.officialRecommend'),
                component:
                  '@/pages/SystemManagement/RecommendManage/OfficialRecommend',
              },
              {
                path: 'chatbox',
                name: getRouteLabel('PC.Routes.chatboxRecommend'),
                component: '@/pages/SystemManagement/RecommendManage/Chatbox',
              },
            ],
          },
          {
            path: 'log-query',
            name: getRouteLabel('PC.Routes.logQuery'),
            routes: [
              // {
              //   path: 'operation-log',
              //   name: '操作日志',
              //   component: '@/pages/SystemManagement/LogQuery/OperationLog',
              // },
              {
                path: 'running-log',
                name: getRouteLabel('PC.Routes.runningLog'),
                component: '@/pages/SystemManagement/LogQuery/RunningLog',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    // 原文对照独立页面：不挂 layouts（无左侧菜单），仅保留登录鉴权；
    // 沉浸壳顶行退让（禅道 2429：无菜单独立页头部/关闭键原样渲染在壳
    // 工具栏透明带下，与 Win/Linux 窗口三键错位叠置）
    path: '/space/original-text/:segmentId/:agentId',
    component: '@/pages/SpaceKnowledgeOriginalText',
    wrappers: ['@/wrappers/authWithLoading', '@/wrappers/immersiveShellAvoid'],
    layout: false,
  },
  {
    // 女娲应用独立页组（应用详情/应用内会话/历史会话/订阅订单等）：不挂
    // layouts（自带应用侧栏）。沉浸壳顶行退让同上——整树页头/预览面板
    // 关闭键此前渲染进壳工具栏带（真机证据：页面自身 ×(x≈1235,y≈28) 与
    // 壳窗口关闭 ×(x≈1258,y≈14) 错位双叠，禅道 2429）。浏览器/独立窗口
    // 下 wrapper 直通零影响。
    path: '/app',
    component: '@/pages/OpenApp/BaseTemplate',
    wrappers: ['@/wrappers/authWithLoading', '@/wrappers/immersiveShellAvoid'],
    layout: false,
    routes: [
      {
        path: 'open-iframe-page/:agentId',
        component: '@/pages/OpenIframePage',
      },
      {
        path: ':agentId/my-subscriptions',
        component: '@/pages/OpenApp/MySubscriptions',
      },
      {
        path: ':agentId/credit-records',
        component: '@/pages/OpenApp/CreditRecords',
      },
      {
        path: ':agentId/my-orders',
        component: '@/pages/OpenApp/MyOrders',
      },
      {
        path: ':agentId/usage-stats',
        component: '@/pages/OpenApp/UsageStats',
      },
      {
        path: ':agentId',
        component: '@/pages/OpenApp/AppDetails',
      },
      {
        path: 'chat/:agentId/:id',
        component: '@/pages/Chat',
      },
      {
        path: 'history/conversation/:agentId',
        component: '@/pages/OpenApp/HistoryConversation',
      },
    ],
  },
  {
    path: '/license-expired',
    component: '@/pages/403',
    layout: false,
  },
  ...(isDevelopment
    ? [
        {
          path: '/mock-gallery/file-panel',
          component: '@/examples/FilePanelNativeDev',
          layout: false,
        },
        {
          path: '/desktop-shell-preview',
          component: '@/pages/DesktopShellPreview',
          layout: false,
        },
        {
          path: '/mock-chat',
          component: '@/examples/MockChat',
          layout: false,
        },
        {
          // /app 前缀让 useOpenApp 自动进入应用内嵌形态，验收 app 侧渲染分支
          path: '/app/mock-chat',
          component: '@/examples/MockChat',
          layout: false,
        },
        {
          // 综合验收画廊：多场景并行一次验收（仅 runtime 轨，legacy 轨走单页）
          path: '/mock-gallery',
          component: '@/examples/MockChatGallery',
          layout: false,
        },
        {
          path: '/app/mock-gallery',
          component: '@/examples/MockChatGallery',
          layout: false,
        },
      ]
    : []),
  {
    path: '/*',
    component: '@/pages/404',
    layout: false,
  },
  {
    path: '/examples',
    component: '@/examples/index',
    layout: false,
  },
  {
    path: '/examples/antd-showcase',
    component: '@/examples/AntdComponentsShowcase',
    layout: false,
  },
  {
    path: '/examples/svg-icon-showcase',
    component: '@/examples/SvgIconShowcase',
    layout: false,
  },
  {
    path: '/examples/openui-showcase',
    component: '@/examples/OpenUiShowcase',
    layout: false,
  },
  {
    path: '/examples/tiptap-variable-input-test',
    component: '@/examples/TiptapVariableInputTest/index',
    layout: false,
  },
  {
    path: '/examples/vnc-preview-demo',
    component: '@/examples/VncPreviewDemo',
    layout: false,
  },
  {
    path: '/examples/file-preview-demo',
    component: '@/examples/file-preview-demo',
    layout: false,
  },
  {
    path: '/examples/trace-structure-demo',
    component: '@/examples/TraceStructureDemo',
    layout: false,
  },
  {
    path: '/examples/empty-state-showcase',
    component: '@/examples/EmptyStateShowcase',
    layout: false,
  },
  {
    path: '/examples/sse-streaming-test',
    component: '@/examples/SSEStreamingTest',
    layout: false,
  },
  {
    path: '/examples/message-queue-demo',
    component: '@/examples/MessageQueueDemo',
    layout: false,
  },
  {
    path: '/examples/session-rendering-demo',
    component: '@/examples/SessionRenderingDemo',
    layout: false,
  },
  {
    path: '/examples/menu-permission-demo',
    component: '@/examples/MenuPermissionDemo',
    layout: false,
  },
  {
    path: '/examples/agent-intervention-demo',
    component: '@/examples/AgentInterventionDemo',
    layout: false,
  },
  {
    path: '/examples/voice-input-demo',
    component: '@/examples/VoiceInputDemo',
    layout: false,
  },
  {
    path: '/examples/mcp-ask-duplicate-demo',
    component: '@/examples/McpAskDuplicateDemo',
    layout: false,
  },
];

export default routes;
