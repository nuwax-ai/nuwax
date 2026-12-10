# 多语言治理全量扫描报告（SAAS 2026-04-10）

- 生成时间：2026-12-10T08:33:59.419Z
- 扫描范围：src/pages, src/components, src/layouts, src/hooks, src/models, src/services
- 规则：hardcoded 中文字符串 / legacy `System.*` key / invalid `dict()` key 格式

## 汇总

- 总问题数：3140
- hardcoded 中文：3092
- legacy System key：0
- invalid dict key：48

## 按模块统计

| 模块 | hardcoded 中文 | legacyKey | invalidKey | 总计 |
| --- | --: | --: | --: | --: |
| src/components/business-component | 718 | 0 | 2 | 720 |
| src/layouts/DynamicMenusLayout | 478 | 0 | 14 | 492 |
| src/pages/Antv-X6 | 272 | 0 | 0 | 272 |
| src/services | 221 | 0 | 0 | 221 |
| src/components/MarkdownRenderer | 210 | 0 | 0 | 210 |
| src/components/ChatInputHome | 203 | 0 | 0 | 203 |
| src/components/KnowledgeGraph | 153 | 0 | 0 | 153 |
| src/hooks | 123 | 0 | 0 | 123 |
| src/pages/Chat | 99 | 0 | 0 | 99 |
| src/models | 99 | 0 | 0 | 99 |
| src/pages/ExpertSkillConnector | 56 | 0 | 0 | 56 |
| src/pages/SpaceResource | 53 | 0 | 0 | 53 |
| src/pages/SystemManagement | 29 | 0 | 18 | 47 |
| src/pages/SpaceKnowledge | 38 | 0 | 0 | 38 |
| src/components/ProfileSetupGuide | 36 | 0 | 0 | 36 |
| src/pages/AppDevPro | 33 | 0 | 1 | 34 |
| src/components/ChatView | 26 | 0 | 0 | 26 |
| src/pages/ChatTemp | 21 | 0 | 0 | 21 |
| src/pages/VerifyCode | 18 | 0 | 0 | 18 |
| src/layouts/MicroAppHost | 18 | 0 | 0 | 18 |
| src/pages/SpaceCreateProject | 17 | 0 | 0 | 17 |
| src/layouts/fullscreenWorkbenchPaths.test.ts | 16 | 0 | 0 | 16 |
| src/pages/ConversationAgent | 14 | 0 | 0 | 14 |
| src/layouts/Message | 13 | 0 | 0 | 13 |
| src/pages/SpacePluginTool | 12 | 0 | 0 | 12 |
| src/layouts/SidebarShell | 12 | 0 | 0 | 12 |
| src/components/MarkdownCustomProcess | 11 | 0 | 0 | 11 |
| src/pages/MyComputerManage | 10 | 0 | 0 | 10 |
| src/pages/DesktopShellPreview | 9 | 0 | 0 | 9 |
| src/pages/EditAgent | 7 | 0 | 0 | 7 |
| src/components/ProComponents | 2 | 0 | 4 | 6 |
| src/components/PublishComponentModal | 6 | 0 | 0 | 6 |
| src/components/TiptapVariableInput | 6 | 0 | 0 | 6 |
| src/pages/AppDev | 5 | 0 | 0 | 5 |
| src/pages/SpaceKnowledgeOriginalText | 5 | 0 | 0 | 5 |
| src/components/CodeViewer | 5 | 0 | 0 | 5 |
| src/components/SelectComponent | 5 | 0 | 0 | 5 |
| src/pages/Login | 4 | 0 | 0 | 4 |
| src/pages/MorePage | 2 | 0 | 2 | 4 |
| src/pages/SetPassword | 4 | 0 | 0 | 4 |
| src/pages/SpaceDevelop | 3 | 0 | 0 | 3 |
| src/components/MarkdownCustomPlanDoc | 3 | 0 | 0 | 3 |
| src/layouts/Setting | 0 | 0 | 3 | 3 |
| src/pages/GlobalModelManage | 2 | 0 | 0 | 2 |
| src/pages/IMChannel | 2 | 0 | 0 | 2 |
| src/pages/SpaceProjectManage | 0 | 0 | 2 | 2 |
| src/pages/SpaceTable | 2 | 0 | 0 | 2 |
| src/components/AgentSidebar | 2 | 0 | 0 | 2 |
| src/components/TestRun | 2 | 0 | 0 | 2 |
| src/pages/Home | 1 | 0 | 0 | 1 |
| src/pages/OpenIframePage | 1 | 0 | 0 | 1 |
| src/pages/SpaceInvite | 0 | 0 | 1 | 1 |
| src/pages/SpacePageDevelop | 1 | 0 | 0 | 1 |
| src/pages/TeamSetting | 0 | 0 | 1 | 1 |
| src/components/NoMoreDivider | 1 | 0 | 0 | 1 |
| src/components/Skill | 1 | 0 | 0 | 1 |
| src/layouts/HoverMenu | 1 | 0 | 0 | 1 |
| src/layouts/workbenchHistoryBase.test.ts | 1 | 0 | 0 | 1 |

## src/components/business-component

- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:8 -> `权限审批`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:9 -> `安全确认`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:10 -> `已提交`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:12 -> `允许一次`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:13 -> `始终允许`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:14 -> `拒绝`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:16 -> `是，并绕过所有权限`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:17 -> `是，并使用 auto 模式`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:19 -> `是，并自动接受编辑`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:20 -> `是，手动逐项审批编辑`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:21 -> `否，继续完善计划`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:23 -> `批准，退出计划模式并开始实施。`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:25 -> `如需修改计划，请输入修改意见后提交`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:26 -> `确认`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:73 -> `执行 bash 命令`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:77 -> `允许一次`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:78 -> `始终允许`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:79 -> `拒绝一次`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:80 -> `始终拒绝`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:104 -> `允许一次`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:105 -> `始终允许`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:106 -> `拒绝`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:107 -> `始终拒绝`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:121 -> `允许一次`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:123 -> `允许一次`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:141 -> `已提交`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:215 -> `批准，退出计划模式并开始实施。`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:217 -> `如需修改计划，请输入修改意见后提交`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:219 -> `是，并使用 auto 模式`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:220 -> `是，手动逐项审批编辑`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:221 -> `否，继续完善计划`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:268 -> `批准，退出计划模式并开始实施。`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:312 -> `如需修改计划，请输入修改意见后提交`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:313 -> `把第 2 步拆细`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:315 -> `确认`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:318 -> `把第 2 步拆细`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:334 -> `切换`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:341 -> `Mode A（引擎语义）`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:346 -> `Mode B（引擎语义）`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:359 -> `Mode A（引擎语义）`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:360 -> `Mode B（引擎语义）`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:368 -> `网络错误`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:375 -> `网络错误`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:402 -> `安全确认`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:405 -> `switch_mode（ExitPlanMode）审批直接渲染计划文档全文（不依赖 PROCESSING 翻译链）`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:421 -> `# 满江红三页 PPT 制作计划\n\n## Context\n宋代宣纸美学`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:429 -> `是，并绕过所有权限`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AcpPermissionCard/index.test.tsx:434 -> `否，继续完善计划`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:15 -> `问答输入`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:33 -> `待处理的智能体请求`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:34 -> `收起`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:35 -> `展开`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:37 -> `待处理的智能体请求`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:47 -> `测试输入`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:78 -> `测试`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:79 -> `测试`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:145 -> `有干预时渲染为模态对话框并自动聚焦卡片（aria 语义 + 焦点进入）`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:150 -> `待处理的智能体请求`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:151 -> `收起`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:152 -> `测试输入`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:155 -> `Tab / Shift+Tab 在对话框内循环，不逃到底下被遮住的内容`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:158 -> `测试输入`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:167 -> `干预消失后焦点还原到打开前的元素`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:173 -> `测试输入`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:180 -> `收起只压缩高度，卡片、输入和快捷键保持可用`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:200 -> `问答输入`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:203 -> `收起`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:206 -> `未提交的内容`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:207 -> `收起`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:221 -> `展开`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:223 -> `未提交的内容`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:227 -> `问答收起后切换到权限审批或另一条问答，不继承折叠状态`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:247 -> `收起`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:258 -> `展开`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:259 -> `收起`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:267 -> `收起`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:274 -> `输入框变高使收起不再节省空间时，恢复展开并隐藏按钮`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:314 -> `收起`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:318 -> `展开`
- [hardcoded_chinese] src/components/business-component/AgentIntervention/AgentInterventionChatLayer/index.test.tsx:322 -> `收起`
- ... 省略 640 条

## src/layouts/DynamicMenusLayout

- [hardcoded_chinese] src/layouts/DynamicMenusLayout/DynamicSecondMenu/index.tsx:701 -> `成员与设置`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/DynamicSecondMenu/index.tsx:701 -> `成员与设置`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/SidebarNavHomeSection.test.tsx:73 -> `style3 侧栏切回同步`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/SidebarNavHomeSection.test.tsx:92 -> `路由在挂载后 30 秒内切换时，节流到期仍刷新静止的项目和任务列表`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/SidebarNavHomeSection.test.tsx:108 -> `静止页签仅切回焦点时维持零请求`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/SidebarNavHomeSection.test.tsx:117 -> `全部展开状态变化时切换按钮图标，点击仍交由项目面板处理`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/SidebarNavHomeSection.test.tsx:134 -> `路由待刷新期间页签变隐藏，重新可见后仍按路由触发刷新`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/SidebarNavHomeSection.test.tsx:155 -> `任务首屏未撑出滚动区时可通过查看更多取得下一页`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/SidebarNavHomeSection.test.tsx:174 -> `任务加载中、无数据或已到末页时不展示查看更多`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/SidebarNavHomeSection.test.tsx:227 -> `挂载时沿用上次收起的项目分组，展开后清掉偏好`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/SidebarNavHomeSection.test.tsx:243 -> `收起任务分组后重新挂载仍保持收起`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/SidebarNavHomeSection.test.tsx:267 -> `项目授权刷新时，任务吸顶偏移随项目标题显隐同步更新`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/collapsePreference.test.ts:14 -> `首页分组收起偏好`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/collapsePreference.test.ts:19 -> `没有记录时分组默认展开`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/collapsePreference.test.ts:24 -> `收起落盘，展开时清掉记录`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/collapsePreference.test.ts:33 -> `项目行默认收起，展开偏好及全部收起可往返`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/collapsePreference.test.ts:54 -> `兼容旧版收起集合，坏数据回退默认收起`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ConversationItem/index.tooltip.test.tsx:57 -> `生命周期验收任务`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ConversationItem/index.tooltip.test.tsx:71 -> `任务置顶提示生命周期`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ConversationItem/index.tooltip.test.tsx:77 -> `外部置顶状态改变时，旧 hover 提示立即失效，重新移入仍能显示`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ConversationItem/index.tooltip.test.tsx:89 -> `请求期间关闭旧提示，失败恢复按钮且不泄漏 hover 状态`
- [invalid_dict_key] src/layouts/DynamicMenusLayout/NewHomeSection/components/ConversationItem/index.tsx:134 -> `PC.Constants.Menus.newChat`
- [invalid_dict_key] src/layouts/DynamicMenusLayout/NewHomeSection/components/ConversationItem/index.tsx:176 -> `PC.Constants.Menus.newChat`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/childrenProbe.test.ts:26 -> `会话${c.id}`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/childrenProbe.test.ts:38 -> `项目${id}`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/childrenProbe.test.ts:44 -> `无差异：全部命中且指纹一致，零重拉零跃迁`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/childrenProbe.test.ts:57 -> `EXECUTING→终态：记入跃迁清单并标记所属项目重拉`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/childrenProbe.test.ts:70 -> `modified 变化：非执行中会话也标记所属项目重拉`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/childrenProbe.test.ts:81 -> `已加载会话从探针中消失：忽略（两接口 universe 结构性不一致，实测项目 29）`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/childrenProbe.test.ts:88 -> `新会话归属命中已加载项目：只标记该项目重拉`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/childrenProbe.test.ts:102 -> `新会话归属在面板范围外（第 2 页/归档项目）：忽略不触发兜底`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/childrenProbe.test.ts:116 -> `归属按「类型+id」复合键：同 id 跨项目类型撞车不误归属（NormalProject:94 ≠ UserApp:94）`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/childrenProbe.test.ts:130 -> `无归属新会话：全部项目已加载时判定未知（全量兜底）`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/childrenProbe.test.ts:140 -> `无归属新会话：存在未加载项目时豁免判定（可能属于它们）`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/childrenProbe.test.ts:150 -> `回包满页：truncated 置真（可能截断，比对不可靠）`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:109 -> `会话${id}`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:122 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:133 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:137 -> `项目二`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:188 -> `ProjectPanel 选中关系`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:209 -> `无历史偏好时默认收起，手动展开后重新挂载保留状态`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:222 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:223 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:224 -> `项目二`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:227 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:228 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:229 -> `项目二`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:239 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:240 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:241 -> `项目二`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:244 -> `项目二`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:247 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:248 -> `项目二`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:251 -> `旧版收起记录在操作和重新挂载后仍保留原有展开状态`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:258 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:259 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:260 -> `项目二`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:262 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:268 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:269 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:270 -> `项目二`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:273 -> `单个项目和全部项目切换时上报可见项目的整体展开状态`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:285 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:290 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:299 -> `各项目独立展开，关闭项目、全部折叠或重新挂载后恢复最近 5 条`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:310 -> `会话12`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:311 -> `会话21`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:312 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:313 -> `项目二`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:324 -> `会话12`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:325 -> `会话11`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:326 -> `会话10`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:327 -> `会话9`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:328 -> `会话8`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:352 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:354 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:377 -> `会话12`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:378 -> `项目一`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:385 -> `当前打开的旧会话保留选中定位，切换会话保持展开数量`
- [hardcoded_chinese] src/layouts/DynamicMenusLayout/NewHomeSection/components/ProjectPanel/index.selection.test.tsx:396 -> `会话12`
- ... 省略 412 条

## src/pages/Antv-X6

- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/createdPicker.test.ts:23 -> `非 AgentFlow 时保持原 tabs`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/createdPicker.test.ts:33 -> `AgentFlow 添加工作流节点仅展示工作流 Tab`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/createdPicker.test.ts:43 -> `AgentFlow 添加智能体节点仅展示智能体 Tab`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/createdPicker.test.ts:54 -> `优先识别合法 subType`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/createdPicker.test.ts:62 -> `无效 subType 时回退 targetSubType / agentType`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/createdPicker.test.ts:82 -> `TaskAgent 无 subType 时视为 General`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/createdPicker.test.ts:89 -> `仅 ChatBot / General / Custom 可被 AgentFlow 智能体节点选中`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeConnect.test.ts:46 -> `RouteDecision 任意出口端口走分支路径`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeConnect.test.ts:55 -> `HumanInteraction options 端口走分支路径`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeConnect.test.ts:69 -> `HumanInteraction 文本模式走普通边路径`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeConnect.test.ts:78 -> `HumanInteraction 表单模式 -out 端口走普通边路径`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeConnect.test.ts:100 -> `HumanInteraction SELECT 但 options 为空时 -out 走普通边路径`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeConnect.test.ts:111 -> `RouteDecision 路由端口从 intentConfigs 移除目标`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeConnect.test.ts:130 -> `RouteDecision default 端口从 defaultNextNodeIds 移除目标`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeConnect.test.ts:149 -> `HumanInteraction options 端口从 options 移除目标`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeConnect.test.ts:170 -> `非分支端口返回 null`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeConnect.test.ts:180 -> `HumanInteraction 文本模式 disconnect 返回 null（应走 proxy.deleteEdge）`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeSync.test.ts:56 -> `findGraphEdgesBetween 按 cellId 匹配`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeSync.test.ts:73 -> `purgeEdgeBetween 同步删除 proxy 与画布`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeSync.test.ts:90 -> `purgeNodeIncidentEdges 清理 proxy 与画布关联边`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeSync.test.ts:111 -> `removeEdgeFromDataModel：HumanInteraction SELECT 选项边走 updateNode`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeSync.test.ts:134 -> `removeEdgeFromDataModel：普通边走 deleteEdge`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeSync.test.ts:152 -> `removeEdgeFromDataModel：画布有 sourcePort 但 proxy 边无 port 时优先不带 port 删除`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeSync.test.ts:174 -> `removeEdgeFromDataModel：不带 port 失败且提供了 sourcePort 时再精确匹配`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/edgeSync.test.ts:196 -> `purgeEdgeBetween 传入 sourceNode 时清理 HumanInteraction 分支边`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/middleNodeEdgeCleanup.test.ts:13 -> `删除与节点相关的入边和出边`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/middleNodeEdgeCleanup.test.ts:34 -> `支持 excludeEdgeIds`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:28 -> `RouteDecision / HumanInteraction 需要映射`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:33 -> `其它类型不需要映射`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:54 -> `其它类型原样返回`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:61 -> `null/undefined 返回空串`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:67 -> `serializeNodeForBackend (出参)`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:68 -> `RouteDecision 节点改写为 IntentRecognition，保留 nodeConfig`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:77 -> `HumanInteraction 节点改写为 QA，保留 nodeConfig`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:87 -> `非映射节点不变（保持引用相等）`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:93 -> `normalizeLoadedNode (入参·按 flow 上下文)`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:112 -> `Workflow：IntentRecognition / QA 保持不变`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:127 -> `非映射后端类型在任何 flow 下都不变`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:139 -> `normalizeLoadedNodes (批量)`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:140 -> `AgentFlow：IntentRecognition/QA 分别还原为 RouteDecision/HumanInteraction`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:158 -> `Workflow：IntentRecognition / QA 全部保持`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:172 -> `null/undefined 入参返回空数组`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:178 -> `遗留默认文案修正 (defaults)`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:181 -> `路由决策`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:182 -> `AI 决策走哪条分支`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:183 -> `意图识别`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:184 -> `意图识别描述`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:187 -> `询问用户`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:188 -> `向用户提问并获取回复`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:189 -> `问答`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:190 -> `问答描述`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:194 -> `AgentFlow：意图识别默认文案 → 路由决策默认文案`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:197 -> `意图识别`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:198 -> `意图识别描述`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:202 -> `路由决策`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:203 -> `AI 决策走哪条分支`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:206 -> `AgentFlow：问答默认文案 → 询问用户默认文案`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:209 -> `问答`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:210 -> `问答描述`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:214 -> `询问用户`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:215 -> `向用户提问并获取回复`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:218 -> `AgentFlow：空名 → 前端默认名`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:221 -> `路由决策`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:225 -> `询问用户`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:229 -> `AgentFlow：用户自定义名/描述不被覆盖`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:232 -> `我的提问`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:233 -> `自定义说明`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:236 -> `我的提问`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:237 -> `自定义说明`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:240 -> `不传 defaults 时只改 type，不动文案`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:243 -> `问答`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:244 -> `问答描述`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:248 -> `问答`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:249 -> `问答描述`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:253 -> `往返一致性`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:254 -> `RouteDecision: 出参序列化 → AgentFlow 入参还原 → 类型一致`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:266 -> `HumanInteraction: 出参序列化 → AgentFlow 入参还原 → 类型一致`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:269 -> `订单号?`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/nodeTypeMapping.test.ts:275 -> `订单号?`
- [hardcoded_chinese] src/pages/Antv-X6/v3/agentFlow/**tests**/qaConfigAdapter.test.ts:21 -> `normalize: 补全 answerType 与 formArgs 默认值`
- ... 省略 192 条

## src/services

- [hardcoded_chinese] src/services/backgroundPolling.test.ts:11 -> `只有后台积分查询携带全静默选项，主动查询仍保留普通鉴权处理`
- [hardcoded_chinese] src/services/backgroundPolling.test.ts:23 -> `batch 及后台事件清除均显式静默`
- [hardcoded_chinese] src/services/brandTheme.test.ts:60 -> `brandTheme · nuwaclaw 桌面专属主题适配`
- [hardcoded_chinese] src/services/brandTheme.test.ts:92 -> `浏览器（无桥）+ 无显式定制默认态 → 女娲主题生效并写入默认配置（2026-09-04 起浏览器同步客户端默认）`
- [hardcoded_chinese] src/services/brandTheme.test.ts:111 -> `浏览器（无桥）+ 显式选「纯色」+ 浅色 → 灰白生效（双端一致），不写默认、主色跟随用户`
- [hardcoded_chinese] src/services/brandTheme.test.ts:132 -> `nuwaclaw（有桥）+ 无用户/租户配置 → 生效：写入女娲主题为正式默认配置 + 叠加亮色布局变量`
- [hardcoded_chinese] src/services/brandTheme.test.ts:182 -> `nuwaclaw + 显式选「纯色」背景 + 自定义主色 → 生效：灰白跟随背景维度，主色不绑架（切换失效修复主用例）`
- [hardcoded_chinese] src/services/brandTheme.test.ts:215 -> `nuwaclaw + 显式选图片背景（任意主色）→ 让位：不吞 applyToDOM 刚写入的背景图 url`
- [hardcoded_chinese] src/services/brandTheme.test.ts:243 -> `nuwaclaw + 用户显式选「女娲蓝」+ 纯色背景 + 浅色 → 生效（注册进主题切换维度的正式选项）`
- [hardcoded_chinese] src/services/brandTheme.test.ts:268 -> `nuwaclaw + 纯色背景但切深色布局 → 让位；GLOBAL_SETTINGS 仅语言不构成显式定制`
- [hardcoded_chinese] src/services/brandTheme.test.ts:294 -> `浏览器深色 %s → 灰白覆盖让位时保留通用层刚写入的白色导航变量`
- [hardcoded_chinese] src/services/brandTheme.test.ts:340 -> `nuwaclaw + 用户层为租户模板回声（值全等）→ 不算显式定制，女娲主题生效`
- [hardcoded_chinese] src/services/brandTheme.test.ts:374 -> `nuwaclaw + 用户层偏离租户默认（真定制）→ 让位`
- [hardcoded_chinese] src/services/brandTheme.test.ts:404 -> `nuwaclaw + 回声色大小写差异（#5147FF vs #5147ff）→ 仍视为全等回声，生效`
- [hardcoded_chinese] src/services/brandTheme.test.ts:423 -> `nuwax + 租户配置损坏（templateConfig 非法 JSON）→ 回声基准回落平台出厂默认，出厂值不算显式`
- [hardcoded_chinese] src/services/brandTheme.test.ts:442 -> `nuwaclaw + 仅租户 themeConfig.default*（无 templateConfig）→ 仍作为默认值参与回声比对`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:144 -> `匿名登录步骤的全局认证错误处理`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:145 -> `显式后台轮询全静默`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:147 -> `业务错误 %s 保持失败且不提示、不清会话、不导航`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:164 -> `HTTP %s 仍交给轮询重试且无全局副作用`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:176 -> `网络错误仍被消费为失败，成功响应保持原数据`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:214 -> `请求拦截器的 Axios cookie 策略`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:215 -> `include 开启 withCredentials 并保留认证头和调用方选项`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:247 -> `%s 关闭 withCredentials，覆盖调用方的 cookie 开关`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:271 -> `相对地址仍按 BASE_URL 拼接后判断认证方式`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:285 -> `%s 保留当前登录步骤`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:288 -> `%s 不因 4010/4011 重新导航或登出`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:299 -> `HTTP 401 保留步骤且仍拒绝失败请求`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:312 -> `%s 仍执行认证失效处理`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:315 -> `%s 的 4010 清会话并回登录页`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:334 -> `%s 的 4011 清宿主会话并使用认证跳转`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:347 -> `HTTP 401 清会话并回登录页`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:371 -> `%s 仍提示发送验证码的非认证失败`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:379 -> `发送过于频繁`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:383 -> `发送过于频繁`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:385 -> `发送过于频繁`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:390 -> `操作进行中（ERR_OPERATION_IN_PROGRESS）不弹全局提示`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:392 -> `%s 对四个 start / restart 接口的 ERR_OPERATION_IN_PROGRESS 只抛错不提示`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:405 -> `应用存在未完成的操作`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:411 -> `应用存在未完成的操作`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:420 -> `第几次调用、opts 里有没有请求信息，都不提示`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:423 -> `应用存在未完成的操作`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:433 -> `%s 对其他接口的 ERR_OPERATION_IN_PROGRESS 同样不提示`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:440 -> `应用存在未完成的操作`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:449 -> `%s 对 start / restart 接口的其他业务失败仍提示`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:456 -> `重启失败`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:459 -> `重启失败`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:464 -> `登录链路验证码失效报错的人话化（NW-049）`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:466 -> `%s 将发码接口的「校验参数异常」转为引导重发的提示`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:473 -> `校验参数异常`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:477 -> `校验参数异常`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:480 -> `校验参数异常`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:488 -> `%s 将验证码登录接口的「校验参数异常」转为引导重新获取的提示`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:495 -> `校验参数异常`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:499 -> `校验参数异常`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:501 -> `校验参数异常`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:509 -> `%s 对非登录发码链路接口的同类报错保持原文案`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:516 -> `校验参数异常`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:520 -> `校验参数异常`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:522 -> `校验参数异常`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:527 -> `阿里云登录校验由 SDK 接管`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:529 -> `校验参数异常`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:530 -> `用户不存在或密码错误`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:531 -> `实际 Axios 链路对%s保留拒绝且按需提示`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:545 -> `失败请求向调用方保留原始错误`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:546 -> `业务权限拒绝保留 code、message、tid 和原错误对象`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:549 -> `您没有此空间数据的访问权限！`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:562 -> `您没有此空间数据的访问权限！`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:574 -> `业务失败 %s 仍抛出同一个错误对象`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:577 -> `业务请求失败`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:593 -> `HTTP、超时和网络失败保留原始错误 %j`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:599 -> `Axios 响应链拒绝业务失败 %s`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:604 -> `应用请求失败`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:611 -> `应用请求失败`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:620 -> `普通 Axios HTTP %s 拒绝原错误且不清会话或跳登录`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:633 -> `保留原有静默和调用方自处理策略`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:634 -> `request interceptor 透传 skipErrorHandler 到响应 config`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:643 -> `skipErrorHandler 仍返回业务失败响应，由调用方解析 envelope`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:645 -> `无权限`
- [hardcoded_chinese] src/services/common.authFlow.test.ts:656 -> `静默接口的非认证失败仍返回响应且不弹提示`
- ... 省略 141 条

## src/components/MarkdownRenderer

- [hardcoded_chinese] src/components/MarkdownRenderer/TaskResult/index.test.tsx:28 -> `女娲Nuwax AIOS的架构思考与生态实践_赵宇.pptx`
- [hardcoded_chinese] src/components/MarkdownRenderer/TaskResult/index.test.tsx:29 -> `女娲Nuwax AIOS的架构思考与生态实践_赵宇.pdf`
- [hardcoded_chinese] src/components/MarkdownRenderer/TaskResult/index.test.tsx:38 -> `单个 file 仍用 description 作为一行，点击打开该文件`
- [hardcoded_chinese] src/components/MarkdownRenderer/TaskResult/index.test.tsx:46 -> `月度报表页面`
- [hardcoded_chinese] src/components/MarkdownRenderer/TaskResult/index.test.tsx:59 -> `多个 file 分行展示文件名，点击各自打开，不再拼成一条路径`
- [hardcoded_chinese] src/components/MarkdownRenderer/TaskResult/index.test.tsx:73 -> `删除第4页三条小点后的CNCC2026演示文稿（PPTX与PDF）`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/getMarkdownLocale.test.ts:16 -> `复制`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/getMarkdownLocale.test.ts:17 -> `已复制`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/getMarkdownLocale.test.ts:18 -> `下载`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/getMarkdownLocale.test.ts:19 -> `图表`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/getMarkdownLocale.test.ts:20 -> `代码`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/getMarkdownLocale.test.ts:21 -> `缩小`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/getMarkdownLocale.test.ts:22 -> `放大`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/getMarkdownLocale.test.ts:35 -> `正确映射 codeBlock 和 mermaid 的多语言文本`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/getMarkdownLocale.test.ts:40 -> `复制`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/getMarkdownLocale.test.ts:41 -> `已复制`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/getMarkdownLocale.test.ts:42 -> `下载`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/getMarkdownLocale.test.ts:43 -> `图表`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/getMarkdownLocale.test.ts:44 -> `代码`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/listLayout.test.tsx:29 -> `真实 Markdown 渲染链路的列表边界`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/listLayout.test.tsx:31 -> `- 项目一\n- 项目二`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/listLayout.test.tsx:32 -> `1. 项目一\n2. 项目二`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/listLayout.test.tsx:33 -> `残留 HTML 包装后的 %s 在流式与终态正文中保持列表`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/listLayout.test.tsx:34 -> `<div>补充说明：\n${items}\n</div>`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/listLayout.test.tsx:55 -> `项目一`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/listLayout.test.tsx:55 -> `项目二`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:34 -> `将中文句号及后续正文移出裸 URL 链接`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:35 -> `已打开 https://www.baidu.com。需要我做什么操作？`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:38 -> `https://www.baidu.com。需要我做什么操作？`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:44 -> `已打开 `
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:55 -> `。需要我做什么操作？`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:59 -> `没有中文边界时保留完整路径、查询参数和锚点`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:61 -> `结果：${url}`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:72 -> `将不带协议地址后的中文标点和正文移出链接`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:73 -> `www.nuwax.com，当前可免费使用`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:74 -> `官网是 ${displayText}`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:77 -> `http://www.nuwax.com，当前可免费使用`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:84 -> `官网是 `
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:90 -> `，当前可免费使用`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:94 -> `将域名后的数字参考文献尾标移出链接`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:95 -> `www.nuwax.com[1]，更多内容`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:96 -> `参考地址：${displayText}`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:99 -> `http://www.nuwax.com[1]，更多内容`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:106 -> `参考地址：`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:112 -> `[1]，更多内容`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:116 -> `不会把国际化域名截断成不完整协议`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:117 -> `https://百度.com`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:118 -> `结果：${url}`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:129 -> `不改写显式 Markdown 链接`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:130 -> `https://example.com/中文路径`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/remarkFixCjkAutolinks.test.ts:131 -> `[查看页面](${url})`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:21 -> `HTML 包装后的列表边界`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:23 -> `- 项目一\n- 项目二`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:24 -> `1. 项目一\n2. 项目二`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:25 -> `3. 项目一\n4. 项目二`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:26 -> `包装内的列表不被当作纯 HTML 文本：%s`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:28 -> `<div>补充说明：\n${items}\n</div>`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:31 -> `围栏中的 HTML 与列表示例保持原样`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:32 -> `html\n<div>说明\n- 字面示例\n</div>\n`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:42 -> `空输入返回空串`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:46 -> `无定界符文本原样返回`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:47 -> `hello world，没有数学公式`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:51 -> `替换行内定界符 \\( \\) 为 $...$`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:52 -> `公式 \\(a + b\\) 结束`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:53 -> `公式 $a + b$ 结束`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:57 -> `替换块级定界符 \\[ \\] 为 $$...$$`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:58 -> `块 \\[\\int_0^1 x\\,dx\\] 尾`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:59 -> `块 $$\\int_0^1 x\\,dx$$ 尾`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:63 -> `base64 data URL 原样还原，不被当作定界符扫描`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:65 -> `前缀 ![img](${url}) 后缀`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:69 -> `单个 data URL 内部即便含有形似定界符的片段也不被替换`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:78 -> `多个 data URL 共存：每个都完整还原，互不吞并（验证 \\s 被移除）`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:79 -> `URL1 + 空格 + URL2 的 data 前缀`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:91 -> `data URL 与数学公式混合：两边各得其所`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:93 -> `![img](${url}) 然后 \\(c = a + b\\)`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:94 -> `![img](${url}) 然后 $c = a + b$`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:97 -> `反引号包住的 $...$ 公式会去掉反引号`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:99 -> `平方和\n2.`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:101 -> `1. $a^2 + b^2 = c^2$ 平方和\n\n2. $\\frac{1}{2} + \\frac{1}{3} = \\frac{5}{6}$ 分式`
- [hardcoded_chinese] src/components/MarkdownRenderer/**tests**/utils.test.ts:105 -> `表格中反引号包住的 $...$ 也会拆开以便渲染`
- ... 省略 130 条

## src/components/ChatInputHome

- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/hooks/useCapabilityCategories.ts:5 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/hooks/useCapabilityCategories.ts:6 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/hooks/useCapabilityCategories.ts:7 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/hooks/useCapabilityCategories.ts:8 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/hooks/useCapabilityCategories.ts:9 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/hooks/useCapabilityCategories.ts:26 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/hooks/useCapabilityCategories.ts:50 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/hooks/useCapabilityCategories.ts:74 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/hooks/useCapabilityCategories.ts:88 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/hooks/useCapabilityCategories.ts:90 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/index.tsx:235 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/index.tsx:236 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/index.tsx:245 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/index.tsx:254 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/index.tsx:269 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/index.tsx:438 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/CapabilityModal/types.ts:85 -> `全部`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:40 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:41 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:42 -> `其他电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:84 -> `电脑列表刷新与选择保护`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:85 -> `无云电脑时，新建默认选择本机并在菜单中排首位`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:101 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:107 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:107 -> `其他电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:110 -> `本机身份晚到只调整列表，不抢走已选电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:114 -> `其他电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:122 -> `其他电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:128 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:128 -> `其他电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:132 -> `只有个人电脑时自动同步默认电脑，无须手选且不保存临时值（记忆=%j）`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:145 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:158 -> `启动刷新后仅剩个人电脑时，默认云端值随列表更新，无须手选`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:173 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:177 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:187 -> `不读取 Agent 记忆时，项目电脑离线回落云端必须同步真实选择，不保存临时值`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:209 -> `项目电脑可用时不采用其他 Agent 记忆，后续列表暂缺也不自动切换`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:222 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:229 -> `每次打开下拉重新获取候选，慢刷新期间保留当前名称`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:236 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:238 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:240 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:241 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:242 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:246 -> `手选优先于在途旧响应的其他电脑记忆`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:260 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:261 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:272 -> `暂时只有云端不切走已有个人电脑，也不持久化 -1`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:285 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:286 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:292 -> `等待中的个人电脑记忆回来后恢复旧记忆，不保存临时云端`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:305 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:306 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:316 -> `明确点击当前云端也优先于稍后恢复的个人电脑记忆，不重复保存`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:330 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:331 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:340 -> `同一 agent 刷新不抢当前选择，切换 agent 仍应用自己的记忆`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:357 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:375 -> `刷新后当前电脑暂缺时保留已知名称，空列表仍可展开重拉`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:381 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:385 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:387 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:388 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:389 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:393 -> `切回手选过的 agent 恢复其手选，旧服务端记忆不顶替`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:406 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:407 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:435 -> `跨 agent 切回暂缺手选目标，回来时遵循最新手选（期间改选云端=%s）`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:450 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:451 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:460 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:461 -> `其他电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:467 -> `其他电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:468 -> `其他电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:484 -> `其他电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:485 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:492 -> `云端电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:492 -> `其他电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:494 -> `我的电脑`
- [hardcoded_chinese] src/components/ChatInputHome/ComputerTypeSelector/index.test.tsx:513 -> `只读模式忽略后台记忆并禁用手选`
- ... 省略 123 条

## src/components/KnowledgeGraph

- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:33 -> `文档导入`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:34 -> `手动添加`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:35 -> `API导入`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:36 -> `其他`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:41 -> `包含`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:42 -> `关联`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:43 -> `属于`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:44 -> `引用`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:45 -> `依赖`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:46 -> `其他`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:61 -> `请输入图谱对象`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:65 -> `请选择图谱关系`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:69 -> `请输入图谱对象值`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:96 -> `手动添加图谱节点`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:109 -> `手动添加`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:125 -> `请输入图谱对象名称`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:138 -> `请选择或输入图谱关系`
- [hardcoded_chinese] src/components/KnowledgeGraph/AddNodeModal.tsx:157 -> `请输入图谱对象值`
- [hardcoded_chinese] src/components/KnowledgeGraph/BatchImportModal.tsx:66 -> `图谱节点导入模板.csv`
- [hardcoded_chinese] src/components/KnowledgeGraph/BatchImportModal.tsx:71 -> `模板下载成功`
- [hardcoded_chinese] src/components/KnowledgeGraph/BatchImportModal.tsx:85 -> `请上传正确的文件类型`
- [hardcoded_chinese] src/components/KnowledgeGraph/BatchImportModal.tsx:93 -> `请上传 PDF、TXT、DOC、DOCX、MD、JSON、JPG、PNG、GIF、WEBP、SVG、HEIC、MP4、MKV、MOV、WEBM、MP3、AAC、WAV、FLAC、OGG、OPUS 类型文件!`
- [hardcoded_chinese] src/components/KnowledgeGraph/BatchImportModal.tsx:99 -> `文件大小不能超过100MB!`
- [hardcoded_chinese] src/components/KnowledgeGraph/BatchImportModal.tsx:123 -> `请先上传文件`
- [hardcoded_chinese] src/components/KnowledgeGraph/BatchImportModal.tsx:127 -> `最多可上传 300 个文件`
- [hardcoded_chinese] src/components/KnowledgeGraph/BatchImportModal.tsx:136 -> `导入成功`
- [hardcoded_chinese] src/components/KnowledgeGraph/BatchImportModal.tsx:148 -> `批量导入图谱节点`
- [hardcoded_chinese] src/components/KnowledgeGraph/BatchImportModal.tsx:154 -> `下载导入模板`
- [hardcoded_chinese] src/components/KnowledgeGraph/EditModal.tsx:39 -> `标签不能为空`
- [hardcoded_chinese] src/components/KnowledgeGraph/EditModal.tsx:53 -> `确认删除`
- [hardcoded_chinese] src/components/KnowledgeGraph/EditModal.tsx:54 -> `删除后数据将无法恢复，确定要删除吗？`
- [hardcoded_chinese] src/components/KnowledgeGraph/EditModal.tsx:55 -> `确定`
- [hardcoded_chinese] src/components/KnowledgeGraph/EditModal.tsx:56 -> `取消`
- [hardcoded_chinese] src/components/KnowledgeGraph/EditModal.tsx:66 -> `编辑节点`
- [hardcoded_chinese] src/components/KnowledgeGraph/EditModal.tsx:66 -> `编辑关系`
- [hardcoded_chinese] src/components/KnowledgeGraph/EditModal.tsx:79 -> `请输入标签`
- [hardcoded_chinese] src/components/KnowledgeGraph/EditModal.tsx:88 -> `请输入详细内容`
- [hardcoded_chinese] src/components/KnowledgeGraph/SearchBar.tsx:33 -> `搜索对象或内容...`
- [hardcoded_chinese] src/components/KnowledgeGraph/Toolbar.tsx:30 -> `放大`
- [hardcoded_chinese] src/components/KnowledgeGraph/Toolbar.tsx:33 -> `缩小`
- [hardcoded_chinese] src/components/KnowledgeGraph/Toolbar.tsx:36 -> `适应画布`
- [hardcoded_chinese] src/components/KnowledgeGraph/Toolbar.tsx:39 -> `重置`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:10 -> `人工智能`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:12 -> `应用领域`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:12 -> `自然语言处理`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:13 -> `应用领域`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:13 -> `计算机视觉`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:14 -> `应用领域`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:14 -> `语音识别`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:15 -> `核心技术`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:15 -> `深度学习`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:16 -> `核心技术`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:16 -> `机器学习`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:17 -> `编程语言`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:21 -> `深度学习`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:23 -> `框架`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:24 -> `框架`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:25 -> `应用`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:25 -> `图像识别`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:26 -> `应用`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:26 -> `文本生成`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:30 -> `自然语言处理`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:32 -> `任务`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:32 -> `文本分类`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:33 -> `任务`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:33 -> `情感分析`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:34 -> `任务`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:34 -> `机器翻译`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:35 -> `模型`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:36 -> `模型`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:44 -> `前端开发`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:46 -> `框架`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:47 -> `框架`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:48 -> `框架`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:49 -> `构建工具`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:50 -> `构建工具`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:51 -> `语言`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:52 -> `语言`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:58 -> `特点`
- [hardcoded_chinese] src/components/KnowledgeGraph/data/docGraphData.ts:58 -> `组件化开发`
- ... 省略 73 条

## src/hooks

- [hardcoded_chinese] src/hooks/useAppDevInitialAutoSend.test.ts:35 -> `消费四类入口共用的首条消息上下文，并带附件、技能、组件和模型发送`
- [hardcoded_chinese] src/hooks/useAppDevInitialAutoSend.test.ts:169 -> `会话正在加载或没有权限时不自动发送，也不清理上下文`
- [hardcoded_chinese] src/hooks/useAppDevInitialAutoSend.test.ts:199 -> `首页只传 id 和 type 的工具仍随网页应用首条消息发送`
- [hardcoded_chinese] src/hooks/useAppDevInitialAutoSend.test.ts:201 -> `创建网页应用`
- [hardcoded_chinese] src/hooks/useAppDevInitialAutoSend.test.ts:222 -> `创建网页应用`
- [hardcoded_chinese] src/hooks/useAuthProtectedImageSrc.test.ts:27 -> `开发鉴权图片等待带凭据的请求完成，卸载后释放 blob`
- [hardcoded_chinese] src/hooks/useAuthProtectedImageSrc.test.ts:43 -> `Cookie 环境和公开地址保留原 URL，不额外请求`
- [hardcoded_chinese] src/hooks/useAuthProtectedImageSrc.test.ts:57 -> `切换来源后迟到的图片只能释放，不能覆盖新图片`
- [hardcoded_chinese] src/hooks/useAuthProtectedImageSrc.test.ts:80 -> `拒绝被消费并清除 loading，换图后可以恢复`
- [hardcoded_chinese] src/hooks/useConnectorConnect.ts:17 -> `全部`
- [hardcoded_chinese] src/hooks/useConnectorConnect.ts:57 -> `全部`
- [hardcoded_chinese] src/hooks/useConnectorConnect.ts:128 -> `粘贴 API Key`
- [hardcoded_chinese] src/hooks/useConnectorConnect.ts:138 -> `粘贴 Token`
- [hardcoded_chinese] src/hooks/useConnectorConnect.ts:252 -> `获取授权地址失败`
- [hardcoded_chinese] src/hooks/useConnectorConnect.ts:258 -> `授权窗口被浏览器拦截，请允许弹窗后重试`
- [hardcoded_chinese] src/hooks/useConnectorConnect.ts:274 -> `连接成功`
- [hardcoded_chinese] src/hooks/useConnectorConnect.ts:306 -> `全部`
- [hardcoded_chinese] src/hooks/useConnectorConnect.ts:316 -> `连接成功`
- [hardcoded_chinese] src/hooks/useConnectorConnect.ts:342 -> `凭证字段缺失，无法建立连接`
- [hardcoded_chinese] src/hooks/useConnectorConnect.ts:413 -> `连接 id 缺失，无法断开连接`
- [hardcoded_chinese] src/hooks/useConnectorConnect.ts:419 -> `已断开连接`
- [hardcoded_chinese] src/hooks/useConversationActiveState.ts:23 -> `主会话 /`
- [hardcoded_chinese] src/hooks/useConversationActiveState.ts:109 -> `哪个变化导致的`
- [hardcoded_chinese] src/hooks/useConversationMentionFiles.ts:30 -> `会话文件列表加载失败`
- [hardcoded_chinese] src/hooks/useConversationStopRequest.test.ts:5 -> `V1 停止请求等待`
- [hardcoded_chinese] src/hooks/useConversationStopRequest.test.ts:6 -> `成功等待终态、重复点击去重，终态或切页清除等待`
- [hardcoded_chinese] src/hooks/useConversationStopRequest.test.ts:24 -> `旧会话失败与误传旧 ID 不影响当前停止`
- [hardcoded_chinese] src/hooks/useConversationStopRequest.test.ts:55 -> `失败后解除锁允许重试`
- [hardcoded_chinese] src/hooks/useConversationTerminalFinalizer.ts:160 -> `ERROR 降级`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:30 -> `useInitProjectMetadata 常驻页面路由隔离`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:34 -> `当前 B 页面 prompt`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:36 -> `当前 B 页面 prompt`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:38 -> `生成名称`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:41 -> `隐藏 A 不初始化；激活后只使用 A 固定的入页 prompt`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:43 -> `A 入页 prompt`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:47 -> `B 入页 prompt`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:73 -> `B 入页 prompt`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:80 -> `B 入页 prompt`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:80 -> `A 入页 prompt`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:83 -> `快照 state 为空时不回退读取当前页面 prompt，且遵守固定 action`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:96 -> `不可执行`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:107 -> `普通页面不传快照时沿用当前路由逻辑`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:119 -> `当前 B 页面 prompt`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:123 -> `requirePushAction 为 false 时不要求 PUSH，有 prompt 即可生成`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:132 -> `首页创建 prompt`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:140 -> `首页创建 prompt`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:143 -> `默认仍要求 PUSH，POP 即使有 prompt 也不生成`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:150 -> `不可执行`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:161 -> `目标 id 晚到且导航已不是 PUSH 时，仍使用进页时记下的 prompt`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:163 -> `首页创建 prompt`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:165 -> `首页创建 prompt`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:187 -> `首页创建 prompt`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:190 -> `shouldInit 为 false 时即使不要求 PUSH 也不生成`
- [hardcoded_chinese] src/hooks/useInitProjectMetadata.test.tsx:199 -> `已命名项目`
- [hardcoded_chinese] src/hooks/useInitialConversationAutoSend.test.ts:61 -> `useInitialConversationAutoSend（bug 2477：V2 直发与 V1 回退二分）`
- [hardcoded_chinese] src/hooks/useInitialConversationAutoSend.test.ts:67 -> `runtimeSession 存在时直发 runtime store（乐观轮次与渲染同线），不再走 model 线`
- [hardcoded_chinese] src/hooks/useInitialConversationAutoSend.test.ts:98 -> `runtimeSession 缺省（flag 关）时回落 V1 onMessageSend 原路径`
- [hardcoded_chinese] src/hooks/useInitialConversationAutoSend.test.ts:120 -> `快照已有用户消息（非开场白）时不发送`
- [hardcoded_chinese] src/hooks/useInitialConversationAutoSend.test.ts:144 -> `同一会话只自动发送一次（effect 重跑防重）`
- [hardcoded_chinese] src/hooks/useInitialConversationAutoSend.test.ts:165 -> `预查询失败时仍以空快照放行发送（sandboxId 走兜底链）`
- [hardcoded_chinese] src/hooks/useInitialConversationAutoSend.test.ts:184 -> `A 预查询迟到时不得在 B 已发送后向共用 runtime 发送 A`
- [hardcoded_chinese] src/hooks/useInitialConversationAutoSend.test.ts:214 -> `%s 入口卸载后预查询返回，不得后台自动发送`
- [hardcoded_chinese] src/hooks/useInitialConversationAutoSend.test.ts:236 -> `A→B→A 时只允许第二次进入 A 的预查询触发首发`
- [hardcoded_chinese] src/hooks/useInitialConversationAutoSend.test.ts:266 -> `同会话查询期间回调引用变化，不取消或重复首发`
- [hardcoded_chinese] src/hooks/useInitialConversationAutoSend.test.ts:287 -> `StrictMode 清理并重放 effect 后仍恰好首发一次`
- [hardcoded_chinese] src/hooks/useInitialConversationAutoSend.test.ts:306 -> `useInitialConversationAutoSend 跨挂载去重`
- [hardcoded_chinese] src/hooks/useInitialConversationAutoSend.test.ts:313 -> `两个实例同时进同一会话，只发送一次`
- [hardcoded_chinese] src/hooks/useInitialConversationAutoSend.test.ts:341 -> `已经发出后重新挂载，详情仍为空也不再发`
- [hardcoded_chinese] src/hooks/useInitialConversationAutoSend.test.ts:369 -> `查询尚未发出就卸载，重新挂载仍然会发`
- [hardcoded_chinese] src/hooks/useMarkdownRender.test.ts:37 -> `按 answer 增量推送新增内容`
- [hardcoded_chinese] src/hooks/useMarkdownRender.test.ts:62 -> `answer 不是旧内容前缀时全量清空后重推 thinking 和 answer`
- [hardcoded_chinese] src/hooks/useMarkdownRender.test.ts:86 -> `高频 answer 更新不会取消已安排的刷新`
- [hardcoded_chinese] src/hooks/useMarkdownRender.test.ts:108 -> `chunk 间隔小于一帧时仍按帧推送最新内容`
- [hardcoded_chinese] src/hooks/useMarkdownRender.test.ts:117 -> `你`
- [hardcoded_chinese] src/hooks/useMarkdownRender.test.ts:124 -> `你好`
- [hardcoded_chinese] src/hooks/useMarkdownRender.test.ts:128 -> `你好`
- [hardcoded_chinese] src/hooks/useMarkdownRender.test.ts:131 -> `卸载后取消延迟推送，且不再调用 MarkdownCMD.clear`
- [hardcoded_chinese] src/hooks/useMarkdownRender.test.ts:149 -> `message id 和内容同时变化时，清空旧渲染状态后推送新消息完整内容`
- [hardcoded_chinese] src/hooks/useMarkdownRender.test.ts:176 -> `非增量替换不等待下一帧，立即清空旧内容并推送新正文`
- [hardcoded_chinese] src/hooks/useMarkdownRender.test.ts:179 -> `旧回答`
- ... 省略 43 条

## src/pages/Chat

- [hardcoded_chinese] src/pages/Chat/hooks/useChatFiles.test.tsx:45 -> `文件编辑自动保存回执`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatFiles.test.tsx:46 -> `500ms等待期间授权换代，旧草稿不得通过最新文件树写入新工作区`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatFiles.test.tsx:60 -> `授权换代取消旧队列，重新编辑可以保存到明确的新来源`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatFiles.test.tsx:77 -> `附属 Git 状态刷新失败不能改变已经成功的写入回执`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatFiles.test.tsx:90 -> `返回本次实际写入完成的 Promise，不能把 debounce 的空返回值当成失败`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatFiles.test.tsx:102 -> `快速编辑两个文件都提交，不因共享 debounce 丢弃前一个文件`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatFiles.test.tsx:111 -> `切换会话取消尚未投递的旧保存，不写入旧会话或新会话`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatFiles.ts:59 -> `刷新文件变更状态失败`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatFiles.ts:62 -> `刷新文件变更状态失败`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatSandbox.test.tsx:9 -> `历史会话电脑恢复`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatSandbox.test.tsx:10 -> `会话绑定优先于智能体的云端记忆和页面手动状态`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatSandbox.test.tsx:28 -> `详情刚返回时按本会话绑定发送，旧会话快照不参与当前会话`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatSandbox.test.tsx:51 -> `会话未绑定电脑时仍可手动选择`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatSandbox.test.tsx:67 -> `清空后创建的空会话可改选电脑，发送时沿用选择`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatVariables.test.tsx:6 -> `会话变量恢复`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatVariables.test.tsx:7 -> `重开会话时允许带选填项的已保存变量继续发送，缺值时保持可编辑`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatVariables.test.tsx:21 -> `小明`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatVariables.test.tsx:28 -> `小明`
- [hardcoded_chinese] src/pages/Chat/hooks/useChatVariables.test.tsx:31 -> `小明`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:172 -> `内容-${id}`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:592 -> `/backend/文件目录`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:593 -> `本机文件上下文只使用后端 fileWorkspacePath（%s），不借用执行目录或旧字段`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:615 -> `终端按任务保存：A 隐藏释放连接，B 首次关闭，返回 A 恢复打开`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:660 -> `常驻页隐藏后恢复终端，手动关闭与淘汰重建都保持关闭`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:700 -> `ChatPage：将路由 params 转为数字传给 ChatCore，并渲染主区域`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:712 -> `PC style3 路由只注册常驻渲染器，不在 Outlet 重复挂载会话`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:732 -> `PC style3 独立 /app/chat 会话仍在 Outlet 渲染（query=%s）`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:750 -> `PC style3 无效会话 id 仍走原路由页面兜底`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:758 -> `隐藏页不挂载共享会话模型，重新激活时再按固定 id 加载`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:772 -> `旧页详情回包到达时不再发送首条消息`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:789 -> `离开前待发的消息`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:800 -> `旧页卸载时不清空已经由其他会话接管的共享模型`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:812 -> `客户端实例切出再切回时保留固定路由与已挂载会话`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:819 -> `本会话消息`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:829 -> `其他会话消息`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:838 -> `同 key 后续 state 不应重发`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:851 -> `隐藏桌面会话时卸载 VNC 视图并释放独占标记，切回恢复`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:903 -> `隐藏页的详情状态更新会同步整页缓存执行优先级`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:942 -> `隐藏页关闭详情弹窗入口，切回仍保留本页展开状态`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:968 -> `后台会话详情到达时不改写开放应用全局弹窗与智能体详情`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:998 -> `真实局部 Provider 下 A/B 消息互不覆盖，淘汰 A 不清理 B`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1025 -> `内容-100`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1039 -> `内容-100`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1040 -> `内容-101`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1060 -> `内容-101`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1066 -> `刷子创建新会话后，返回常驻原会话可继续查看历史消息`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1088 -> `内容-100`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1111 -> `内容-100`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1116 -> `A/B 固定各自的 URL 渲染偏好，隐藏期间全局 query 变化不串页`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1183 -> `runtime 首条自动发送：openSuggest=%s 时建议开关=%s`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1203 -> `首条消息`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1208 -> `杭州`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1210 -> `资料`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1220 -> `首条消息`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1223 -> `杭州`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1229 -> `资料`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1237 -> `loadingConversation=true 时展示 Loading，不渲染 LeftContent`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1278 -> `加载完成后优先用 conversationInfo.agent 作为 effectiveAgent`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1296 -> `无 conversationInfo.agent 时回退 agentDetail`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1326 -> `showSidebar=false 时不下发智能体详情入口且弹窗不可见`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1344 -> `showSidebar=true 时弹窗默认关闭，入口回调可打开`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1371 -> `资料库或 Page 预览在顶部图标下方的内容区展开`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1373 -> `页面预览`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1397 -> `enableResizable=true 仍渲染会话主区`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1411 -> `enableResizable=false 仍渲染会话主区`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1427 -> `刷新时账号模型尚未初始化，按本机关闭偏好决定是否自动打开历史画作（已关闭：%s）`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1493 -> `A→B→A 时按会话恢复各自工作区视图`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1557 -> `new_chat 时用 manualComponents 初始化默认选中组件`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1629 -> `工作区外文件独立预览的退出链路`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1662 -> `点击文件预览入口，面板从独立预览回到文件树`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1674 -> `点击终端入口退出独立预览（终端挂在文件树面板内）`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1686 -> `点击智能体电脑入口退出独立预览（云电脑渲染在面板预览区）`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1698 -> `独立预览头部的返回入口可退出预览`
- [hardcoded_chinese] src/pages/Chat/index.test.tsx:1710 -> `触发链路选中工作区文件（TaskResult / markdown 链接）时退出独立预览`
- [hardcoded_chinese] src/pages/Chat/index.tsx:268 -> `串`
- [hardcoded_chinese] src/pages/Chat/index.tsx:2395 -> `会话文件列表加载失败`
- [hardcoded_chinese] src/pages/Chat/utils/fileDataSource.test.ts:13 -> `filterDirectoryLevel（全量扁平列表裁当前层）`
- [hardcoded_chinese] src/pages/Chat/utils/fileDataSource.test.ts:22 -> `根层级：直接子文件直取、非空子目录从深层路径合成、空目录条目保留`
- [hardcoded_chinese] src/pages/Chat/utils/fileDataSource.test.ts:31 -> `子目录层级：直接子文件 + 合成的更深层目录`
- [hardcoded_chinese] src/pages/Chat/utils/fileDataSource.test.ts:40 -> `前缀不匹配的路径不进入结果（docs2 不等于 docs）`
- ... 省略 19 条

## src/models

- [hardcoded_chinese] src/models/autoErrorHandling.ts:170 -> `[AutoErrorHandling] 📊 自动重试次数: ${newCount}`
- [hardcoded_chinese] src/models/conversationAgent.ts:386 -> `问答`
- [hardcoded_chinese] src/models/conversationAgent.ts:685 -> `Agent正在执行任务，请等待当前任务完成后再发送新请求`
- [hardcoded_chinese] src/models/conversationAgent.ts:688 -> `正在执行任务`
- [hardcoded_chinese] src/models/conversationAgent.ts:689 -> `正在执行任务`
- [hardcoded_chinese] src/models/conversationAgent.ts:736 -> `用户主动取消任务`
- [hardcoded_chinese] src/models/conversationInfo.ts:1080 -> `问答`
- [hardcoded_chinese] src/models/conversationInfo.ts:1586 -> `Agent正在执行任务，请等待当前任务完成后再发送新请求`
- [hardcoded_chinese] src/models/conversationInfo.ts:1589 -> `正在执行任务`
- [hardcoded_chinese] src/models/conversationInfo.ts:1590 -> `正在执行任务`
- [hardcoded_chinese] src/models/conversationInfo.ts:1639 -> `用户主动取消任务`
- [hardcoded_chinese] src/models/conversationInfo.ts:2114 -> `发送后会话开始状态`
- [hardcoded_chinese] src/models/conversationInfo.ts:2116 -> `发送后保活`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:156 -> `尾部消息变化时未变化消息保留原对象引用（bug 2486 执行期整树重渲染）`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:169 -> `流式输出前半段`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:175 -> `流式输出前半段+新增`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:185 -> `流式输出前半段+新增`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:213 -> `这里是通用智能体~~~`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:228 -> `流式中的快照无思考时保留本地已渲染思考（正文仍以快照为准）`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:233 -> `流式正文`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:234 -> `本地流式渲染的第一轮思考`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:244 -> `流式正文（快照版）`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:251 -> `流式正文（快照版）`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:252 -> `本地流式渲染的第一轮思考`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:256 -> `流式中的快照携带思考时仍以快照为准`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:261 -> `流式正文`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:262 -> `本地思考`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:270 -> `快照思考`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:276 -> `快照思考`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:463 -> `被`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:492 -> `你好，请简单介绍一下你自己`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:497 -> `你好！我是基于 LangGraph 工作流图运行的智能助手`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:658 -> `部分输出`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:662 -> `恢复快照能补齐未收到协议终态的本地 %s 消息（正文 %s）`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:680 -> `服务端完整回答`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:682 -> `服务端完整回答`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:696 -> `滞后快照`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:698 -> `服务端完整回答`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:703 -> `短旧快照 status=%s 不截断中断回答，后到终稿仍能恢复`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:710 -> `本地已经接收的较完整回答`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:711 -> `仅流式携带的思考`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:712 -> `思考块`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:725 -> `本地已经`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:741 -> `终稿`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:742 -> `终稿`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:747 -> `终稿`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:757 -> `同消息ID但请求身份冲突的终稿不能覆盖本地中断轮`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:763 -> `本轮中断正文`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:769 -> `其他轮正文`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:777 -> `恢复中的残缺快照不能覆盖本地中断前内容`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:782 -> `中断前输出`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:793 -> `中断前输出`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:977 -> `findCurrentRoundStart 轮次边界`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:978 -> `空列表/undefined 返回 0`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:984 -> `无 USER 消息时返回 0（全列表视为当前轮）`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:992 -> `最后一条 USER 之后有消息 → 返回 USER 下一条索引`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:994 -> `问`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:995 -> `步1`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:996 -> `步2`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:1001 -> `多轮对话 → 返回最后一条 USER 的下一条（不是第一条）`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:1003 -> `第1轮`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:1004 -> `回答1`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:1005 -> `第2轮`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:1006 -> `步1`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:1007 -> `步2`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:1012 -> `USER 是末条（刚发送无回复）→ 返回列表长度`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:1014 -> `前轮`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:1015 -> `新消息`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:1021 -> `shouldDropLateMessageChunk 终态守卫`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:1027 -> `我来`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:1029 -> `轮终态后迟到分片（消息终态 + messageIdRef 已被 FINAL_RESULT 清空）→ 丢弃`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:1036 -> `多步输出中间步边界（messageIdRef 非空）→ 放行`
- [hardcoded_chinese] src/models/conversationInfoMessageList.test.ts:1046 -> `轮初/流式中（消息未终态）→ 放行（即使 messageIdRef 为空，如 THINK 首分片）`
- [hardcoded_chinese] src/models/openedAppTabs.test.ts:19 -> `应用`
- [hardcoded_chinese] src/models/openedAppTabs.test.ts:28 -> `新标签按打开顺序追加（双时间戳写入）`
- [hardcoded_chinese] src/models/openedAppTabs.test.ts:31 -> `网页应用`
- [hardcoded_chinese] src/models/openedAppTabs.test.ts:37 -> `网页应用`
- [hardcoded_chinese] src/models/openedAppTabs.test.ts:43 -> `重复打开原位保留且仅刷新 lastActiveAt（显示序不变）`
- [hardcoded_chinese] src/models/openedAppTabs.test.ts:47 -> `旧名`
- [hardcoded_chinese] src/models/openedAppTabs.test.ts:55 -> `新名`
- ... 省略 19 条

## src/pages/ExpertSkillConnector

- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/components/ResourceCard/index.tsx:197 -> `已连接`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/components/ResourceCard/index.tsx:197 -> `未连接`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:55 -> `useResourceCategories（U-BH4 其他置底）`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:56 -> `系统广场维度：「其他」在接口下发中间时被置底，其余保持原序`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:59 -> `商业服务`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:60 -> `其他`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:61 -> `文本创作`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:70 -> `商业服务`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:71 -> `文本创作`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:72 -> `其他`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:76 -> `key 为 Other（大小写/空白归一）同样置底`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:84 -> `教育`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:96 -> `无「其他」分类时顺序与接口下发一致`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:99 -> `代码助手`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:100 -> `教育`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:109 -> `代码助手`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:110 -> `教育`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:114 -> `团队空间维度：空间名即使叫「其他」也不重排（置底仅适用内容分类）`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:117 -> `其他空间`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:118 -> `公司团队`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:125 -> `其他空间`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:126 -> `公司团队`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.test.tsx:130 -> `接口失败时降级为仅「全部」`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.ts:4 -> `已连接的`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.ts:4 -> `我启用的`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.ts:9 -> `全部`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.ts:26 -> `全部`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.ts:34 -> `其他`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.ts:94 -> `全部`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceCategories.ts:95 -> `已连接的`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceList.ts:130 -> `全部`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceList.ts:177 -> `本页取满`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceList.ts:312 -> `全部`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceList.ts:352 -> `已连接的`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceList.ts:365 -> `已连接的`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceList.ts:432 -> `全部`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceList.ts:443 -> `已连接的`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/hooks/useResourceList.ts:559 -> `我启用的`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/index.tsx:84 -> `我启用的`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/index.tsx:451 -> `已连接的`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/index.tsx:679 -> `全部`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceAggregation/index.tsx:688 -> `更多`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceToolbar/index.tsx:3 -> `已连接的`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceToolbar/index.tsx:4 -> `更多`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceToolbar/index.tsx:24 -> `更多`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceToolbar/index.tsx:30 -> `全部`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceToolbar/index.tsx:40 -> `更多`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceToolbar/index.tsx:64 -> `已连接的`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceToolbar/index.tsx:73 -> `我启用的`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceToolbar/index.tsx:85 -> `更多`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceToolbar/index.tsx:85 -> `更多`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/components/ResourceToolbar/index.tsx:102 -> `更多`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/constants.ts:42 -> `更多`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/constants.ts:43 -> `更多`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/types.ts:71 -> `全部`
- [hardcoded_chinese] src/pages/ExpertSkillConnector/types.ts:115 -> `全部`

## src/pages/SpaceResource

- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:42 -> `免费版`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:43 -> `适合轻度使用，体验基础智能体功能`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:46 -> `50次/日`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:53 -> `标准版`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:54 -> `适合个人开发者日常使用，性价比之选`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:57 -> `500次/日`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:64 -> `专业版`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:65 -> `适合专业开发者，更多调用和高级模型`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:68 -> `2000次/日`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:75 -> `企业版`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:76 -> `适合团队使用，不限调用和专属资源`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:79 -> `不限`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:86 -> `季度标准`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:87 -> `按季度付费，享受标准版全部能力`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:90 -> `500次/日`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:97 -> `年度专业`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:98 -> `按年付费优惠，专业版能力全覆盖`
- [hardcoded_chinese] src/pages/SpaceResource/AgentSubscriptions/index.tsx:101 -> `2000次/日`
- [hardcoded_chinese] src/pages/SpaceResource/Pricing/ModelPricingTab/ModelPricingModal/index.tsx:65 -> `可为`
- [hardcoded_chinese] src/pages/SpaceResource/Pricing/ModelPricingTab/index.tsx:98 -> `走`
- [hardcoded_chinese] src/pages/SpaceResource/Pricing/ToolPricingTab/index.tsx:89 -> `；删除：`
- [hardcoded_chinese] src/pages/SpaceResource/Pricing/ToolPricingTab/index.tsx:89 -> `；表单：`
- [hardcoded_chinese] src/pages/SpaceResource/Pricing/ToolPricingTab/index.tsx:349 -> `由接口`
- [hardcoded_chinese] src/pages/SpaceResource/Pricing/ToolPricingTab/index.tsx:349 -> ` 过滤；`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:29 -> `基础版`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:30 -> `适合个人开发者入门使用，包含核心功能，性价比之选`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:31 -> `月`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:40 -> `专业版`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:41 -> `适合专业开发者，更多调用次数和高级功能`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:42 -> `月`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:51 -> `企业版`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:52 -> `适合团队使用，无限调用和专属技术支持`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:53 -> `月`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:62 -> `AI工具订阅`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:63 -> `仅限功能使用，模型调用按量计费，灵活搭配`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:64 -> `月`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:73 -> `代码助手包`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:74 -> `代码生成、审查、重构等开发工具专用订阅`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:75 -> `月`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:84 -> `旗舰定制版`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:85 -> `全功能包含，包干价，不限调用次数`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:86 -> `年`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:109 -> `月`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:109 -> `季`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:109 -> `年`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:109 -> `月`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:143 -> `月`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:685 -> `月`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:685 -> `季`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:685 -> `年`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:688 -> `月`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:694 -> `季`
- [hardcoded_chinese] src/pages/SpaceResource/SubscriptionSettings/index.tsx:700 -> `年`

## src/pages/SystemManagement

- [hardcoded_chinese] src/pages/SystemManagement/ConnectorManage/ConnectorProviderEditDrawer/index.tsx:78 -> `位置:名称`
- [hardcoded_chinese] src/pages/SystemManagement/ConnectorManage/ConnectorProviderEditDrawer/index.tsx:85 -> `位置:名称`
- [hardcoded_chinese] src/pages/SystemManagement/ConnectorManage/components/ConnectorActionCreateModal/index.tsx:500 -> `添加行`
- [hardcoded_chinese] src/pages/SystemManagement/ConnectorManage/components/ConnectorActionCreateModal/index.tsx:702 -> `]，之后每层再拼一个 `
- [hardcoded_chinese] src/pages/SystemManagement/ConnectorManage/components/ConnectorAuthConfigSection/index.tsx:224 -> `位置:名称`
- [hardcoded_chinese] src/pages/SystemManagement/ConnectorManage/index.tsx:58 -> `连接器管理`
- [hardcoded_chinese] src/pages/SystemManagement/ConnectorManage/index.tsx:108 -> `新增官方连接器`
- [hardcoded_chinese] src/pages/SystemManagement/ConnectorManage/index.tsx:112 -> `导入官方包`
- [hardcoded_chinese] src/pages/SystemManagement/ConnectorManage/index.tsx:231 -> `导出`
- [hardcoded_chinese] src/pages/SystemManagement/ConnectorManage/index.tsx:770 -> `已选择 X 项`
- [invalid_dict_key] src/pages/SystemManagement/ModelMonitor/UserTokenTrend.tsx:79 -> `PC.Pages.ModelMonitor.${key}`
- [invalid_dict_key] src/pages/SystemManagement/ModelMonitor/userTokenColumns.ts:17 -> `PC.Pages.ModelMonitor.${label}`
- [invalid_dict_key] src/pages/SystemManagement/OAuth2ScopeAudit/index.tsx:55 -> `PC.Pages.SystemOAuth2ScopeAudit.${key}`
- [invalid_dict_key] src/pages/SystemManagement/OAuth2ScopeAudit/index.tsx:246 -> `PC.Routes.oauth2ScopeAudit`
- [invalid_dict_key] src/pages/SystemManagement/PaymentEarnings/Config/index.tsx:201 -> `PC.Routes.paymentConfig`
- [invalid_dict_key] src/pages/SystemManagement/PaymentEarnings/DevPayment/index.tsx:119 -> `PC.Routes.devPaymentInfo`
- [hardcoded_chinese] src/pages/SystemManagement/PaymentEarnings/EarningsDetail/index.tsx:76 -> `请选择日期`
- [invalid_dict_key] src/pages/SystemManagement/PaymentEarnings/EarningsStats/index.tsx:36 -> `PC.Routes.devEarningsStats`
- [invalid_dict_key] src/pages/SystemManagement/PaymentEarnings/MerchantInfo/index.tsx:545 -> `PC.Routes.paymentMerchantInfo`
- [invalid_dict_key] src/pages/SystemManagement/PaymentEarnings/Orders/index.tsx:160 -> `PC.Routes.paymentOrders`
- [hardcoded_chinese] src/pages/SystemManagement/PaymentEarnings/Withdrawal/components/PendingWithdrawalTable/index.tsx:181 -> `支付宝`
- [hardcoded_chinese] src/pages/SystemManagement/PaymentEarnings/Withdrawal/components/PendingWithdrawalTable/index.tsx:181 -> `银行卡`
- [hardcoded_chinese] src/pages/SystemManagement/PaymentEarnings/Withdrawal/index.tsx:17 -> `的兼容重定向至`
- [invalid_dict_key] src/pages/SystemManagement/PaymentEarnings/Withdrawal/index.tsx:65 -> `PC.Routes.devWithdrawal`
- [invalid_dict_key] src/pages/SystemManagement/SubscriptionCredits/BasicConfig/index.tsx:80 -> `PC.Routes.subsBasicConfig`
- [invalid_dict_key] src/pages/SystemManagement/SubscriptionCredits/CreditPackages/index.tsx:261 -> `PC.Routes.creditsPackages`
- [invalid_dict_key] src/pages/SystemManagement/SubscriptionCredits/CreditRecords/index.tsx:388 -> `PC.Routes.creditsRecordsQuery`
- [invalid_dict_key] src/pages/SystemManagement/SubscriptionCredits/Orders/index.tsx:278 -> `PC.Routes.subsOrders`
- [invalid_dict_key] src/pages/SystemManagement/SubscriptionCredits/Plans/index.tsx:378 -> `PC.Routes.subsPlans`
- [invalid_dict_key] src/pages/SystemManagement/SubscriptionCredits/UserCredits/index.tsx:256 -> `PC.Routes.userCreditsQuery`
- [invalid_dict_key] src/pages/SystemManagement/SystemConfig/AuthMethod/index.tsx:297 -> `PC.Routes.authMethodConfig`
- [hardcoded_chinese] src/pages/SystemManagement/SystemConfig/AuthMethod/utils.test.ts:17 -> ` 企业统一认证`
- [hardcoded_chinese] src/pages/SystemManagement/SystemConfig/AuthMethod/utils.test.ts:24 -> `CAS 只带 casConfig，字段映射去掉空值，名称去空白`
- [hardcoded_chinese] src/pages/SystemManagement/SystemConfig/AuthMethod/utils.test.ts:34 -> `企业统一认证`
- [hardcoded_chinese] src/pages/SystemManagement/SystemConfig/AuthMethod/utils.test.ts:45 -> `CAS 映射全空时不传 fieldMapping`
- [hardcoded_chinese] src/pages/SystemManagement/SystemConfig/AuthMethod/utils.test.ts:56 -> `OAuth2 非自定义提供方不带 CUSTOM 字段；secret 为空或掩码时不传`
- [hardcoded_chinese] src/pages/SystemManagement/SystemConfig/AuthMethod/utils.test.ts:71 -> `企业统一认证`
- [hardcoded_chinese] src/pages/SystemManagement/SystemConfig/AuthMethod/utils.test.ts:83 -> `企业微信带 agentId`
- [hardcoded_chinese] src/pages/SystemManagement/SystemConfig/AuthMethod/utils.test.ts:100 -> `自定义提供方带端点、PKCE、凭证方式与非空映射`
- [hardcoded_chinese] src/pages/SystemManagement/SystemConfig/AuthMethod/utils.test.ts:129 -> `微信只带 wechatConfig；appSecret 掩码不传`
- [hardcoded_chinese] src/pages/SystemManagement/SystemConfig/AuthMethod/utils.test.ts:151 -> `GitHub 登录`
- [hardcoded_chinese] src/pages/SystemManagement/SystemConfig/AuthMethod/utils.test.ts:160 -> `OAuth2 回显不回填掩码 secret`
- [hardcoded_chinese] src/pages/SystemManagement/SystemConfig/AuthMethod/utils.test.ts:173 -> `GitHub 登录`
- [hardcoded_chinese] src/pages/SystemManagement/SystemConfig/AuthMethod/utils.test.ts:183 -> `CAS 回显服务地址与映射`
- [hardcoded_chinese] src/pages/SystemManagement/SystemConfig/AuthMethod/utils.test.ts:201 -> `自定义 OAuth2 映射缺省时回显默认映射，保存后原样回传`
- [hardcoded_chinese] src/pages/SystemManagement/SystemConfig/AuthMethod/utils.test.ts:215 -> `微信回显形态与 AppID`
- [invalid_dict_key] src/pages/SystemManagement/SystemConfig/SensitiveWord/index.tsx:282 -> `PC.Routes.sensitiveWordConfig`

## src/pages/SpaceKnowledge

- [hardcoded_chinese] src/pages/SpaceKnowledge/DocWrap/DocItem/index.tsx:37 -> `分析中`
- [hardcoded_chinese] src/pages/SpaceKnowledge/DocWrap/DocItem/index.tsx:38 -> `分段生成中`
- [hardcoded_chinese] src/pages/SpaceKnowledge/DocWrap/DocItem/index.tsx:62 -> `构建中`
- [hardcoded_chinese] src/pages/SpaceKnowledge/DocWrap/DocItem/index.tsx:88 -> `文档/QA问答`
- [hardcoded_chinese] src/pages/SpaceKnowledge/GraphDocTable/index.tsx:224 -> `确定要关闭图谱吗？`
- [hardcoded_chinese] src/pages/SpaceKnowledge/GraphDocTable/index.tsx:228 -> `确定`
- [hardcoded_chinese] src/pages/SpaceKnowledge/GraphDocTable/index.tsx:229 -> `取消`
- [hardcoded_chinese] src/pages/SpaceKnowledge/GraphDocTable/index.tsx:231 -> `关闭图谱`
- [hardcoded_chinese] src/pages/SpaceKnowledge/KnowledgeAccuracyTest/index.tsx:388 -> `尝试修改测试范围，被阻止:`
- [hardcoded_chinese] src/pages/SpaceKnowledge/LocalCustomDocModal/index.tsx:279 -> `分段标识符`
- [hardcoded_chinese] src/pages/SpaceKnowledge/LocalCustomDocModal/index.tsx:285 -> `分段标识符`
- [hardcoded_chinese] src/pages/SpaceKnowledge/QaBatchModal/index.tsx:74 -> `上传失败，请检查文件格式是否正确`
- [hardcoded_chinese] src/pages/SpaceKnowledge/QaBatchModal/index.tsx:77 -> `上传文件出错:`
- [hardcoded_chinese] src/pages/SpaceKnowledge/QaBatchModal/index.tsx:100 -> `仅支持Excel文件(.xlsx/.xls)`
- [hardcoded_chinese] src/pages/SpaceKnowledge/QaBatchModal/index.tsx:107 -> `文件大小不能超过10MB`
- [hardcoded_chinese] src/pages/SpaceKnowledge/QaBatchModal/index.tsx:125 -> `请上传文件`
- [hardcoded_chinese] src/pages/SpaceKnowledge/QaBatchModal/index.tsx:134 -> `批量导入成功`
- [hardcoded_chinese] src/pages/SpaceKnowledge/QaBatchModal/index.tsx:159 -> `导出失败`
- [hardcoded_chinese] src/pages/SpaceKnowledge/QaBatchModal/index.tsx:168 -> `QA批量excel模板.xlsx`
- [hardcoded_chinese] src/pages/SpaceKnowledge/QaBatchModal/index.tsx:173 -> `下载QA批量excel模板失败`
- [hardcoded_chinese] src/pages/SpaceKnowledge/QaBatchModal/index.tsx:179 -> `QA批量导入`
- [hardcoded_chinese] src/pages/SpaceKnowledge/QaBatchModal/index.tsx:185 -> `下载Excel导入模板`
- [hardcoded_chinese] src/pages/SpaceKnowledge/RawSegmentInfo/RawSegmentEditModal/index.tsx:61 -> `分段内容不能超过2000个字符`
- [hardcoded_chinese] src/pages/SpaceKnowledge/SourceDocumentComparison/hooks.ts:95 -> `加载分段失败`
- [hardcoded_chinese] src/pages/SpaceKnowledge/SourceDocumentComparison/index.tsx:44 -> `加载文档中...`
- [hardcoded_chinese] src/pages/SpaceKnowledge/SourceDocumentComparison/index.tsx:56 -> `请选择文档进行预览`
- [hardcoded_chinese] src/pages/SpaceKnowledge/index.tsx:103 -> ` 显示表格，`
- [hardcoded_chinese] src/pages/SpaceKnowledge/index.tsx:192 -> `加载知识图谱列表失败:`
- [hardcoded_chinese] src/pages/SpaceKnowledge/index.tsx:378 -> `检查知识图谱生成状态失败:`
- [hardcoded_chinese] src/pages/SpaceKnowledge/index.tsx:387 -> `生成知识图谱失败:`
- [hardcoded_chinese] src/pages/SpaceKnowledge/index.tsx:495 -> `删除文档 ${id} 失败`
- [hardcoded_chinese] src/pages/SpaceKnowledge/index.tsx:512 -> `批量删除知识图谱失败:`
- [hardcoded_chinese] src/pages/SpaceKnowledge/index.tsx:565 -> `删除知识图谱失败:`
- [hardcoded_chinese] src/pages/SpaceKnowledge/index.tsx:590 -> `查看全部知识图谱失败:`
- [hardcoded_chinese] src/pages/SpaceKnowledge/index.tsx:703 -> `QA问答更新失败`
- [hardcoded_chinese] src/pages/SpaceKnowledge/index.tsx:703 -> `添加QA问答失败`
- [hardcoded_chinese] src/pages/SpaceKnowledge/index.tsx:779 -> `添加节点数据:`
- [hardcoded_chinese] src/pages/SpaceKnowledge/index.tsx:789 -> `导入文件列表:`

## src/components/ProfileSetupGuide

- [hardcoded_chinese] src/components/ProfileSetupGuide/Gate.test.tsx:55 -> `ProfileSetupGuideGate（L2 登录门）`
- [hardcoded_chinese] src/components/ProfileSetupGuide/Gate.test.tsx:56 -> `无「刚完成登录」标记（持久会话冷启动）→ 不弹`
- [hardcoded_chinese] src/components/ProfileSetupGuide/Gate.test.tsx:65 -> `有标记 + 默认账号形态（user+数字/昵称空）→ 弹引导`
- [hardcoded_chinese] src/components/ProfileSetupGuide/Gate.test.tsx:76 -> `有标记但已设昵称 → 不弹（设置后不再弹口径）`
- [hardcoded_chinese] src/components/ProfileSetupGuide/Gate.test.tsx:77 -> `东`
- [hardcoded_chinese] src/components/ProfileSetupGuide/Gate.test.tsx:86 -> `有标记但用户信息获取失败 → 不弹不抛错（宁可不弹）`
- [hardcoded_chinese] src/components/ProfileSetupGuide/Gate.test.tsx:96 -> `标记一次性消费：弹框关闭后标记已清空`
- [hardcoded_chinese] src/components/ProfileSetupGuide/Gate.test.tsx:109 -> `未登录标记为空时 consume 返回 false`
- [hardcoded_chinese] src/components/ProfileSetupGuide/Gate.test.tsx:112 -> `登录失效后的迟到用户结果不再弹出引导`
- [hardcoded_chinese] src/components/ProfileSetupGuide/Gate.test.tsx:131 -> `StrictMode 重放 effect 不丢失刚完成登录的判定`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:86 -> `ProfileSetupGuide（L2 引导弹框）`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:87 -> `open=true 渲染标题/昵称输入/跳过/保存`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:101 -> `open=false 不渲染`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:108 -> `跳过：直接关闭，不调保存接口`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:115 -> `空昵称点保存：只关闭，不调接口（两项均可选）`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:122 -> `填昵称点保存：apiUserUpdate({nickName}) 并更新 userInfo`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:127 -> `东`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:133 -> `东`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:135 -> `东`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:140 -> `上传头像成功：立即 apiUserUpdate({avatar})`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:149 -> `头像保存后保留昵称草稿，保存昵称时保留最新头像`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:152 -> `昵称草稿`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:157 -> `昵称草稿`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:163 -> `昵称草稿`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:170 -> `保存失败保留草稿并允许重试，不泄漏拒绝`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:176 -> `待重试`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:181 -> `待重试`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:189 -> `同 ID 切换租户后丢弃旧保存结果并清除旧昵称`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:200 -> `旧租户昵称`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:216 -> `关闭重开后旧保存结果不能关闭新弹框或写回缓存`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:227 -> `旧草稿`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:240 -> `换账号后旧上传回调不能保存到新账号`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:250 -> `同账号关闭重开后旧上传回调不能写入新弹框`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:260 -> `引导卸载后旧上传回调不能继续保存资料`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:269 -> `引导卸载后在途保存结果不再写回用户缓存`
- [hardcoded_chinese] src/components/ProfileSetupGuide/index.test.tsx:280 -> `旧昵称`

## src/pages/AppDevPro

- [hardcoded_chinese] src/pages/AppDevPro/AgentConversationChatPanel/index.test.tsx:82 -> `AppDevPro AgentConversationChatPanel 双线分派`
- [hardcoded_chinese] src/pages/AppDevPro/AgentConversationChatPanel/index.test.tsx:92 -> `V1 回落：runtime 线为空时发送走旧线 onMessageSend（原行为不回归）`
- [hardcoded_chinese] src/pages/AppDevPro/AgentConversationChatPanel/index.test.tsx:122 -> `V2 线：runtimeLine prop 的 conversationProps 末尾展开覆盖（页面级外提注入，bug 2477）`
- [hardcoded_chinese] src/pages/AppDevPro/AgentConversationChatPanel/index.test.tsx:147 -> `V2 线：runtimeLine prop 为 null 时回落旧线原值（flag 关，页面透传 null）`
- [hardcoded_chinese] src/pages/AppDevPro/AgentConversationChatPanel/index.test.tsx:157 -> `向共享会话传递页面显隐态，后台执行中也暂停滚动`
- [hardcoded_chinese] src/pages/AppDevPro/AgentConversationChatPanel/index.test.tsx:167 -> `V1 回落：model 活跃态下降沿触发会话结束回调（原触发点不回归）`
- [hardcoded_chinese] src/pages/AppDevPro/AgentConversationChatPanel/index.test.tsx:191 -> `V2 线：结束沿消费 runtimeLine 生效值，model 置位点不执行（恒 false 不干扰）`
- [hardcoded_chinese] src/pages/AppDevPro/AgentConversationChatPanel/index.test.tsx:223 -> `常驻实例使用固定会话 ID 和入页状态，不跟随当前路由变化`
- [hardcoded_chinese] src/pages/AppDevPro/AgentConversationChatPanel/index.test.tsx:259 -> `Agent 与 IDE 两个并存面板只消费各自作用域的消息和发送动作`
- [invalid_dict_key] src/pages/AppDevPro/components/AppDevBuildVersionDrawer/index.tsx:143 -> `PC.Utils.Clipboard.copySuccess`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppEnvPod.lifecycle.test.tsx:24 -> `环境保活真实 React / ahooks 生命周期`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppEnvPod.lifecycle.test.tsx:37 -> `卸载后的迟到 %s 不得重新启动保活`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppEnvPod.lifecycle.test.tsx:65 -> `服务已就绪时只保活，不调用 ensure`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppEnvPod.lifecycle.test.tsx:77 -> `正常接入保留 60 秒保活，卸载后停止后续查询`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppEnvPod.lifecycle.test.tsx:99 -> `电脑重启时已有保活只补打一次，不重置 60 秒轮询`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppEnvPod.lifecycle.test.tsx:123 -> `电脑重启时还没有保活，则启动 60 秒轮询`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppEnvPod.test.tsx:35 -> `useUserAppEnvPod 常驻实例可见性`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppEnvPod.test.tsx:40 -> `隐藏时停止容器保活，拒绝新 ensure；重新激活后可恢复`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppEnvPod.test.tsx:67 -> `deferRunning 时接口成功只保持启动中，确认容器 running 后才保活`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppEnvPod.test.tsx:89 -> `ensure 回包是操作进行中时按已受理处理，不标失败`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppEnvPod.test.tsx:105 -> `ensure 抛操作进行中异常时同样按已受理处理，不标失败`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppEnvPod.test.tsx:107 -> `应用存在未完成的操作（restart）`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppEnvPod.test.tsx:123 -> `启动中可以先保活，确认 running 后不重复启动轮询`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppReadinessWatch.test.tsx:31 -> `ensure 之后的容器 running 等待`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppReadinessWatch.test.tsx:40 -> `主动探测还不是 running 时，忽略旧回包，等后续轮询`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppReadinessWatch.test.tsx:93 -> `下一次轮询才返回应用状态，当前槽位不算`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppReadinessWatch.test.tsx:141 -> `应用 ready 且 ready 为 true 后仍继续轮询当前环境`
- [hardcoded_chinese] src/pages/AppDevPro/hooks/useUserAppReadinessWatch.test.tsx:171 -> `切换环境只轮询当前侧，另一侧已保存的结果还在`
- [hardcoded_chinese] src/pages/AppDevPro/index.tsx:1975 -> `[AppDevPro] 会话结束后回到开发环境预览失败`
- [hardcoded_chinese] src/pages/AppDevPro/index.tsx:2035 -> `[AppDevPro] 会话结束后打开 task-result 失败`
- [hardcoded_chinese] src/pages/AppDevPro/index.tsx:3373 -> `[AppDevPro] 回到开发环境预览失败`
- [hardcoded_chinese] src/pages/AppDevPro/index.tsx:3467 -> `[AppDevPro] 会话结束后重新打包预览失败`
- [hardcoded_chinese] src/pages/AppDevPro/index.tsx:3513 -> `[AppDevPro] 启动前查询进行中任务失败`
- [hardcoded_chinese] src/pages/AppDevPro/index.tsx:3571 -> `[AppDevPro] 重启前查询进行中任务失败`

## src/components/ChatView

- [hardcoded_chinese] src/components/ChatView/PromptViewBottomMore/index.tsx:41 -> `替换`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:110 -> `用户消息直接渲染文本，不走 MarkdownRenderer`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:129 -> `OpenUI 恢复消息隐藏内部幂等标记`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:136 -> `用户提交了 inline 表单！`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:137 -> `name：你好`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:145 -> `用户提交了 inline 表单！ name：你好`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:152 -> `用户提交了 inline 表单！\nname：你好`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:156 -> `助手消息渲染 MarkdownRenderer：存量 think 合成为内联块并抑制旧顶部思考区`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:185 -> `流式消息 text 含内联思考标签时按流式位置透传并抑制旧思考区`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:193 -> `正文`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:195 -> `第一轮思考`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:208 -> `正文`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:211 -> `助手消息透传思考流完成状态，不以正文内容推断思考已结束`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:216 -> `正文分片已经到达`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:217 -> `思考分片仍在到达`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:230 -> `流式输出包含多轮思考时可在正在思考与已思考之间重复切换`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:235 -> `第一轮思考`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:251 -> `第一轮思考`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:266 -> `第一轮思考\n第二轮思考`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:281 -> `第一轮思考\n第二轮思考`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:293 -> `普通会话的助手消息完成后不展示调试信息`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:309 -> `智能体开发调试场景可显式开启调试信息`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:325 -> `历史消息内容不变时仍应把后到达的 conversationId 传给 MarkdownRenderer`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:348 -> `图片附件点击放大预览，非图片附件不参与预览（NW-121/U-NA12/U-DK9）`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:354 -> `看图`
- [hardcoded_chinese] src/components/ChatView/index.test.tsx:395 -> `mimeType 缺失时按文件名扩展识别图片附件（后端历史记录容错）`

## src/pages/ChatTemp

- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:250 -> `欢迎使用临时会话`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:251 -> `预设问题1`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:373 -> `挂载时 resetInit，无验证码时按已有 uid 查询会话`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:378 -> `无历史消息时展示开场白，并显示预置问题建议`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:383 -> `欢迎使用临时会话`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:386 -> `预设问题1`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:390 -> `有必填变量且未填写时 wholeDisabled=true`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:415 -> `wholeDisabled 时点击发送只提示，不建 SSE`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:443 -> `发送消息：乐观追加 user + assistant，并建立 SSE`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:478 -> `SSE MESSAGE THINK / 普通文本 / FINAL_RESULT / ERROR 合并正确`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:574 -> `SSE PROCESSING：写入 Loading；ERROR 事件置 Error`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:643 -> `SSE onError：当前消息置 Error 并 disabledConversationActive`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:673 -> `SSE onClose：末条仍 Loading 时改为 Error`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:702 -> `查询失败时调用 disabledConversationActive`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:712 -> `历史最后一条为 QUESTION 时展示 ext 建议`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:719 -> `不应显示`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:728 -> `历史建议A`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:728 -> `历史建议B`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:736 -> `历史建议A`
- [hardcoded_chinese] src/pages/ChatTemp/index.test.tsx:739 -> `历史建议B`
- [hardcoded_chinese] src/pages/ChatTemp/index.tsx:284 -> `问答`

## src/pages/VerifyCode

- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:185 -> `验证码登录页提交与重发加固`
- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:213 -> `首次登录设置密码时续接绑定目标和后端回跳，不增加历史条目`
- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:237 -> `真实防抖请求发码失败后可立即重发，不泄漏内部拒绝或误报成功`
- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:263 -> `真实防抖请求错码后清空并解锁，正确重试的请求及登录收尾各执行一次`
- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:267 -> `验证码错误`
- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:308 -> `登录收尾失败被消费，清空旧码并允许再次提交`
- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:337 -> `客户端会话同步失败仍清空旧码并解除提交锁`
- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:357 -> `输入填满自动提交一次，登录未完成时重复输入与回车不再触发第二次请求`
- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:395 -> `验证码失效类失败清空已输入码、展示引导文案并放开重发冷却（NW-049）`
- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:413 -> `校验参数异常`
- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:414 -> `校验参数异常`
- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:425 -> `重发流程进行中连点不重复触发发码（U-DK/PC1）`
- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:467 -> `从登录页进入时用本次阿里云参数发码`
- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:484 -> `刷新验证码页时不重放已核销的阿里云参数，改为重新拉起验证`
- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:516 -> `刷新且开启图形验证码时不自动发码，等用户重填后再发`
- [hardcoded_chinese] src/pages/VerifyCode/index.test.tsx:534 -> `60 秒内再次进入或刷新不再发码，并延续上次倒计时`
- [hardcoded_chinese] src/pages/VerifyCode/index.tsx:162 -> `登录接口未返回本地调试所需的 Token`
- [hardcoded_chinese] src/pages/VerifyCode/index.tsx:163 -> `客户端登录会话同步失败，请升级客户端后重试`

## src/layouts/MicroAppHost

- [hardcoded_chinese] src/layouts/MicroAppHost/background.test.tsx:65 -> `伙伴后台接收`
- [hardcoded_chinese] src/layouts/MicroAppHost/background.test.tsx:66 -> `登录后未打开伙伴也加载后台实例，通话层始终在隐藏宿主外，登出时清理`
- [hardcoded_chinese] src/layouts/MicroAppHost/background.test.tsx:99 -> `未登录或没有工作版授权时不启动伙伴后台`
- [hardcoded_chinese] src/layouts/MicroAppHost/background.test.tsx:112 -> `等待启用的伙伴菜单，撤销菜单后释放实例，恢复后重新启动`
- [hardcoded_chinese] src/layouts/MicroAppHost/index.tsx:108 -> `微应用会话同步失败`
- [hardcoded_chinese] src/layouts/MicroAppHost/index.tsx:110 -> `微应用加载已取消`
- [hardcoded_chinese] src/layouts/MicroAppHost/index.tsx:113 -> `微应用加载已取消`
- [hardcoded_chinese] src/layouts/MicroAppHost/index.tsx:131 -> `[micro-app] 认证跳转失败`
- [hardcoded_chinese] src/layouts/MicroAppHost/index.tsx:156 -> `[micro-app] 加载失败`
- [hardcoded_chinese] src/layouts/MicroAppHost/index.tsx:184 -> `[micro-app] 路由同步失败`
- [hardcoded_chinese] src/layouts/MicroAppHost/store.test.ts:4 -> `伙伴后台生命周期`
- [hardcoded_chinese] src/layouts/MicroAppHost/store.test.ts:5 -> `后台启动不抢当前页面，打开和切走后复用实例，退出后重新创建`
- [hardcoded_chinese] src/layouts/MicroAppHost/useDelegatedScrollbarScrollShow.test.tsx:34 -> `后代滚动（不冒泡的 scroll）经 capture 截获，滚动元素加 data-is-scrolling，停止后移除`
- [hardcoded_chinese] src/layouts/MicroAppHost/useDelegatedScrollbarScrollShow.test.tsx:58 -> `持续滚动时定时器不断重置，滑块保持显示`
- [hardcoded_chinese] src/layouts/MicroAppHost/useDelegatedScrollbarScrollShow.test.tsx:80 -> `多个滚动容器各自独立计时，互不拖拽显隐`
- [hardcoded_chinese] src/layouts/MicroAppHost/useDelegatedScrollbarScrollShow.test.tsx:100 -> `宿主锚点自身的 scroll 不计（宿主链不滚，属性必须落在后代上才能命中样式）`
- [hardcoded_chinese] src/layouts/MicroAppHost/useDelegatedScrollbarScrollShow.test.tsx:110 -> `卸载时清掉所有在途定时器并移除属性`
- [hardcoded_chinese] src/layouts/MicroAppHost/useDelegatedScrollbarScrollShow.test.tsx:128 -> `节点更换（key 重挂）时摘除旧监听`

## src/pages/SpaceCreateProject

- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:44 -> `帮我写个工具`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:65 -> `createProjectAndNavigate 跳转策略`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:85 -> `%s 新建后将工具和首条消息带到详情`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:90 -> `验收首条消息`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:101 -> `验收首条消息`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:106 -> `验收首条消息`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:111 -> `常规项目 → /home/chat/{conversationId}/{agentId}（不再误跳全栈 app-pro）`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:116 -> `帮我写个工具`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:120 -> `全栈项目 URL 保持不变（app-pro）`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:129 -> `智能体 URL 保持不变（agent-dev）`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:138 -> `业务失败（响应缺 targetId）不跳转`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:139 -> `目录被占用`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:149 -> `createProjectAndNavigate 目录同步事件`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:155 -> `%s 创建后发 ProjectChanged + ConversationChanged 双事件`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:180 -> `%s 不属项目目录，不发 ProjectChanged`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:186 -> `项目类但回包缺 conversationId 时只发项目事件`
- [hardcoded_chinese] src/pages/SpaceCreateProject/utils/projectCreateStrategy.test.ts:197 -> `策略未登记的类型（无跳转目标）两个事件都不发`

## src/layouts/fullscreenWorkbenchPaths.test.ts

- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:17 -> `全屏工作台路由壳策略`
- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:18 -> `识别工作台详情路径 %s`
- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:22 -> `单栏桌面端的网页应用开发详情进入 page-container 壳`
- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:39 -> `经典风格或移动端仍保持裸全屏：%o`
- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:49 -> `普通页面始终使用 page-container 且保留二级菜单`
- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:64 -> `工作台页历史栈兜底判定（shouldSeedWorkbenchHistoryBase）`
- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:66 -> `直开工作台页（历史栈只有本条）需要垫栈底：%s`
- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:73 -> `正常压栈进入（历史栈已有来源条目）不需要垫栈底：%s`
- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:80 -> `非工作台路径一律不垫栈底：%s`
- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:86 -> `历史栈长度为 0（异常兜底）按需垫栈底`
- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:93 -> `壳链条目垫栈判定（桌面壳启动链，NW-167）`
- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:95 -> `壳中间条目垫在栈前（栈长 ≥2 且路由 idx=0）仍需垫栈底：%s`
- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:106 -> `正常路由压栈进入（idx ≥1）不垫栈底`
- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:117 -> `state 无 idx（非 router 写入 / 旧环境）退化为仅按栈长判定`
- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:135 -> `栈长 ≤1 优先于 state 判定（直开场景不受 state 干扰）`
- [hardcoded_chinese] src/layouts/fullscreenWorkbenchPaths.test.ts:141 -> `非工作台路径即使 idx=0 也不垫栈底`

## src/pages/ConversationAgent

- [hardcoded_chinese] src/pages/ConversationAgent/AgentConversationChatPanel/index.test.tsx:86 -> `把后端执行态与本地流式态拆开传给 UnifiedChatSession`
- [hardcoded_chinese] src/pages/ConversationAgent/AgentConversationChatPanel/index.test.tsx:119 -> `发送消息时带上电脑、组件、模型和调试会话参数`
- [hardcoded_chinese] src/pages/ConversationAgent/AgentConversationChatPanel/index.test.tsx:145 -> `当前 URL 会话已有乐观消息时不再被详情 loading 遮挡`
- [hardcoded_chinese] src/pages/ConversationAgent/AgentConversationChatPanel/index.test.tsx:159 -> `新建智能体跳转后保留选中的工具，后续发送也使用当前选中态`
- [hardcoded_chinese] src/pages/ConversationAgent/AgentConversationChatPanel/index.test.tsx:178 -> `继续`
- [hardcoded_chinese] src/pages/ConversationAgent/AgentConversationChatPanel/index.test.tsx:184 -> `重新加载历史时把字符串 id 转数字并返回 messageList`
- [hardcoded_chinese] src/pages/ConversationAgent/AgentConversationChatPanel/index.test.tsx:196 -> `本地流式从 active 变为 inactive 时触发会话结束回调`
- [hardcoded_chinese] src/pages/ConversationAgent/AgentConversationChatPanel/index.test.tsx:219 -> `V2 线：runtimeLine prop 生效值的下降沿触发会话结束回调（model 置位点不再执行）`
- [hardcoded_chinese] src/pages/ConversationAgent/AgentConversationChatPanel/index.test.tsx:255 -> `V2 线：生效值优先于 model 值（model 恒 false 不干扰 runtime 值驱动的沿检测）`
- [hardcoded_chinese] src/pages/ConversationAgent/AgentConversationChatPanel/index.test.tsx:296 -> `URL 带 conversationId 时 @ 提及数据源首帧即下发（不等会话详情回填）`
- [hardcoded_chinese] src/pages/ConversationAgent/AgentConversationChatPanel/index.test.tsx:313 -> `常驻实例固定入页路由，其他页面导航不重置电脑与模型选择`
- [hardcoded_chinese] src/pages/ConversationAgent/ConversationAgentChatSession/index.test.tsx:38 -> `用隔离会话 hook 生成 UnifiedChatSession props，并固定 mentionPlacement=up`
- [hardcoded_chinese] src/pages/ConversationAgent/hooks/useConversationAgentChatSession.ts:217 -> `重置`
- [hardcoded_chinese] src/pages/ConversationAgent/index.tsx:872 -> `已发布`

## src/layouts/Message

- [hardcoded_chinese] src/layouts/Message/senderDisplayName.test.ts:8 -> `通知中心发送者取名（NW-094）`
- [hardcoded_chinese] src/layouts/Message/senderDisplayName.test.ts:9 -> `通讯录 displayName（备注优先）覆盖 user 开头账号名`
- [hardcoded_chinese] src/layouts/Message/senderDisplayName.test.ts:11 -> `产品大佬`
- [hardcoded_chinese] src/layouts/Message/senderDisplayName.test.ts:20 -> `产品大佬`
- [hardcoded_chinese] src/layouts/Message/senderDisplayName.test.ts:24 -> `小明`
- [hardcoded_chinese] src/layouts/Message/senderDisplayName.test.ts:27 -> `小明`
- [hardcoded_chinese] src/layouts/Message/senderDisplayName.test.ts:36 -> `通讯录不可用（映射空/未传）时逐字回退 nickName || userName`
- [hardcoded_chinese] src/layouts/Message/senderDisplayName.test.ts:39 -> `小明`
- [hardcoded_chinese] src/layouts/Message/senderDisplayName.test.ts:42 -> `小明`
- [hardcoded_chinese] src/layouts/Message/senderDisplayName.test.ts:52 -> `userId 类型差异（number/string）按字符串归一匹配`
- [hardcoded_chinese] src/layouts/Message/senderDisplayName.test.ts:54 -> `备注A`
- [hardcoded_chinese] src/layouts/Message/senderDisplayName.test.ts:58 -> `昵称`
- [hardcoded_chinese] src/layouts/Message/senderDisplayName.test.ts:61 -> `备注A`

## src/pages/SpacePluginTool

- [hardcoded_chinese] src/pages/SpacePluginTool/components/PluginChatSession/index.test.tsx:39 -> `PluginChatSession 首条消息`
- [hardcoded_chinese] src/pages/SpacePluginTool/components/PluginChatSession/index.test.tsx:46 -> `明确不选工具时不被默认工具覆盖，首条消息仍发出`
- [hardcoded_chinese] src/pages/SpacePluginTool/components/PluginChatSession/index.test.tsx:49 -> `开发插件`
- [hardcoded_chinese] src/pages/SpacePluginTool/components/PluginChatSession/index.test.tsx:73 -> `开发插件`
- [hardcoded_chinese] src/pages/SpacePluginTool/components/PluginChatSession/index.test.tsx:80 -> `V2 线：首条消息直发 runtime store（乐观轮次与渲染同线，bug 2477），不再走 model 线`
- [hardcoded_chinese] src/pages/SpacePluginTool/components/PluginChatSession/index.test.tsx:84 -> `开发插件`
- [hardcoded_chinese] src/pages/SpacePluginTool/components/PluginChatSession/index.test.tsx:106 -> `开发插件`
- [hardcoded_chinese] src/pages/SpacePluginTool/components/PluginChatSession/index.test.tsx:117 -> `PluginChatSession 结束后刷新配置`
- [hardcoded_chinese] src/pages/SpacePluginTool/components/PluginChatSession/index.test.tsx:130 -> `V2 会话结束时刷新一次，初始加载、持续执行和重复渲染均不刷新`
- [hardcoded_chinese] src/pages/SpacePluginTool/components/PluginChatSession/index.test.tsx:162 -> `V2 结束判断不受旧线的活跃状态干扰`
- [hardcoded_chinese] src/pages/SpacePluginTool/components/PluginChatSession/index.test.tsx:184 -> `V1 本地流结束后等待后台任务终态再刷新`
- [hardcoded_chinese] src/pages/SpacePluginTool/components/PluginChatSession/index.test.tsx:215 -> `切换到另一个空闲会话时不误判为上一会话结束`

## src/layouts/SidebarShell

- [hardcoded_chinese] src/layouts/SidebarShell/ClientConversationKeepAlive.test.tsx:46 -> `PC style3 整页实例宿主`
- [hardcoded_chinese] src/layouts/SidebarShell/ClientConversationKeepAlive.test.tsx:47 -> `同 app147 的 A→B→A 切换各会话仅挂载一次并保留原 DOM 实例`
- [hardcoded_chinese] src/layouts/SidebarShell/ClientConversationKeepAlive.test.tsx:91 -> `A→B→菜单→A 时复用 A 的真实 React 实例`
- [hardcoded_chinese] src/layouts/SidebarShell/ClientConversationKeepAlive.test.tsx:134 -> `style1/style2 或移动端不创建整页实例`
- [hardcoded_chinese] src/layouts/SidebarShell/ClientConversationKeepAlive.test.tsx:146 -> `离开 PC style3 时立即释放已有实例`
- [hardcoded_chinese] src/layouts/SidebarShell/clientConversationRoute.test.ts:4 -> `商业客户端整页实例路由身份`
- [hardcoded_chinese] src/layouts/SidebarShell/clientConversationRoute.test.ts:5 -> `普通会话按会话 ID 复用，并保留首条导航状态`
- [hardcoded_chinese] src/layouts/SidebarShell/clientConversationRoute.test.ts:23 -> `全栈 IDE 按项目和会话隔离`
- [hardcoded_chinese] src/layouts/SidebarShell/clientConversationRoute.test.ts:34 -> `Agent 开发页必须有有效会话，普通菜单和创建页不缓存`
- [hardcoded_chinese] src/layouts/SidebarShell/index.test.tsx:120 -> `SidebarShell variant 翻转不重挂 children`
- [hardcoded_chinese] src/layouts/SidebarShell/index.test.tsx:129 -> `page → bare → page 翻转时 children 保持挂载（bug2487）`
- [hardcoded_chinese] src/layouts/SidebarShell/index.test.tsx:170 -> `侧栏引导数据跨形态翻转只装载一次`

## src/components/MarkdownCustomProcess

- [hardcoded_chinese] src/components/MarkdownCustomProcess/TerminalOutputView.test.tsx:16 -> `preview 模式只保留尾部 6 行`
- [hardcoded_chinese] src/components/MarkdownCustomProcess/TerminalOutputView.test.tsx:24 -> `full 模式输出全量文本并去掉尾部空行`
- [hardcoded_chinese] src/components/MarkdownCustomProcess/TerminalOutputView.test.tsx:30 -> `空内容不渲染`
- [hardcoded_chinese] src/components/MarkdownCustomProcess/TerminalOutputView.test.tsx:37 -> `内容更新时 preview 滚动到底部（最新输出可见）`
- [hardcoded_chinese] src/components/MarkdownCustomProcess/TerminalOutputView.test.tsx:54 -> `full 模式超长输出截断保留尾部 500 行`
- [hardcoded_chinese] src/components/MarkdownCustomProcess/index.tsx:307 -> `暂无数据`
- [hardcoded_chinese] src/components/MarkdownCustomProcess/index.tsx:360 -> `页面预览`
- [hardcoded_chinese] src/components/MarkdownCustomProcess/index.tsx:539 -> `暂无数据`
- [hardcoded_chinese] src/components/MarkdownCustomProcess/index.tsx:545 -> `数据格式错误`
- [hardcoded_chinese] src/components/MarkdownCustomProcess/index.tsx:553 -> `页面路径不存在`
- [hardcoded_chinese] src/components/MarkdownCustomProcess/index.tsx:881 -> `复制`

## src/pages/MyComputerManage

- [hardcoded_chinese] src/pages/MyComputerManage/index.test.tsx:43 -> `刚上线的电脑`
- [hardcoded_chinese] src/pages/MyComputerManage/index.test.tsx:65 -> `work 授权时聊天按钮站内跳转伙伴会话`
- [hardcoded_chinese] src/pages/MyComputerManage/index.test.tsx:71 -> `非 work 授权时聊天按钮沿用后端重定向`
- [hardcoded_chinese] src/pages/MyComputerManage/index.test.tsx:89 -> `上线事件刷新我的电脑列表，卸载后不再请求`
- [hardcoded_chinese] src/pages/MyComputerManage/index.test.tsx:94 -> `刚上线的电脑`
- [hardcoded_chinese] src/pages/MyComputerManage/index.test.tsx:101 -> `事件后的新列表不被迟到的旧请求覆盖`
- [hardcoded_chinese] src/pages/MyComputerManage/index.test.tsx:112 -> `刚上线的电脑`
- [hardcoded_chinese] src/pages/MyComputerManage/index.test.tsx:115 -> `刷新失败保留已有电脑，下一次上线事件可以重试`
- [hardcoded_chinese] src/pages/MyComputerManage/index.test.tsx:122 -> `刚上线的电脑`
- [hardcoded_chinese] src/pages/MyComputerManage/index.test.tsx:125 -> `刚上线的电脑`

## src/pages/DesktopShellPreview

- [hardcoded_chinese] src/pages/DesktopShellPreview/index.tsx:64 -> `桌面壳预览控制台`
- [hardcoded_chinese] src/pages/DesktopShellPreview/index.tsx:81 -> `视口预设`
- [hardcoded_chinese] src/pages/DesktopShellPreview/index.tsx:91 -> `预览宽度`
- [hardcoded_chinese] src/pages/DesktopShellPreview/index.tsx:94 -> `宽`
- [hardcoded_chinese] src/pages/DesktopShellPreview/index.tsx:99 -> `预览高度`
- [hardcoded_chinese] src/pages/DesktopShellPreview/index.tsx:102 -> `高`
- [hardcoded_chinese] src/pages/DesktopShellPreview/index.tsx:113 -> `目标业务路径`
- [hardcoded_chinese] src/pages/DesktopShellPreview/index.tsx:128 -> `桌面壳预览画布`
- [hardcoded_chinese] src/pages/DesktopShellPreview/index.tsx:135 -> `桌面壳业务页面预览`

## src/pages/EditAgent

- [hardcoded_chinese] src/pages/EditAgent/AgentArrangeConfig/agentFlow/**tests**/arrangePolicy.test.ts:25 -> `仅 extra.isDeviceAgent === true 时走设备策略`
- [hardcoded_chinese] src/pages/EditAgent/AgentArrangeConfig/agentFlow/**tests**/arrangePolicy.test.ts:37 -> `自定义智能体不展示 Hook 设置`
- [hardcoded_chinese] src/pages/EditAgent/AgentArrangeConfig/agentFlow/**tests**/arrangePolicy.test.ts:44 -> `AgentFlow 不展示 Hook 设置`
- [hardcoded_chinese] src/pages/EditAgent/AgentArrangeConfig/agentFlow/**tests**/arrangePolicy.test.ts:56 -> `通用型智能体展示 Hook 设置`
- [hardcoded_chinese] src/pages/EditAgent/AgentArrangeConfig/agentFlow/**tests**/arrangePolicy.test.ts:69 -> `AgentGroup 展示组员区且不展示技能/选模型`
- [hardcoded_chinese] src/pages/EditAgent/AgentArrangeConfig/agentFlow/**tests**/arrangePolicy.test.ts:79 -> `设备智能体仅展示指定编排项`
- [hardcoded_chinese] src/pages/EditAgent/PreviewAndDebug/index.tsx:401 -> `重置`
