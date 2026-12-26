# 多语言贡献指南

## 新增或修改文案

- 页面和组件显式调用 `t()`，例如 `t('PC.Common.Global.confirm')`。存量 `dict()` 仍可用，页面没有 DOM 自动翻译。键名与缩写见[工程规范](../engineering-conventions.md#3-i18n-规范)。同一语义复用已有键，含义不同的操作或占位提示分开维护。
- 在 `src/locales/i18n/` 同步维护 `zh-CN`、`zh-TW`、`zh-HK`、`en-US`、`ja-JP`。保持 Agent、Workflow、Plugin、Skill、Knowledge Base、Data Table 等术语一致，用 `{0}`、`{1}` 标注动态参数，允许译文调整词序。
- 后端返回的成品文案直接展示，约定为翻译键的字段才交给 `t()`。接口字段变化在服务层适配。旧 `System.*` 和格式错误的键会原样显示，同一键只报错一次。内部日志无需进入词典。

## 新增语言流程

1. 新增 `src/locales/<locale>.ts` 和 `src/locales/i18n/<locale>.ts`，分别供 Umi 和业务运行时使用。
2. 在 [i18n/index.ts](../../src/locales/i18n/index.ts) 注册本地词典和语言匹配规则。管理端导入默认值也来自这里的 `I18N_LOCAL_IMPORT_DEFAULTS`，通过 `getI18nImportDefaults()` 读取。
3. 在 [i18n.constants.ts](../../src/constants/i18n.constants.ts) 和 [i18nRuntime.ts](../../src/services/i18nRuntime.ts) 补齐本地回退映射，在 [i18nAdapters.ts](../../src/utils/i18nAdapters.ts) 登记 Ant Design、dayjs、Umi 的适配和回退顺序。

## 运行时与兼容约束

- 首屏 `initI18n()` 显式向 `GET /api/i18n/query` 传入 `lang` 和 `side=PC`，兼容直接返回词典和 `data` 包装。默认简体中文，本机显式选择优先，账号语言补位规则见 [i18nLangPolicy.ts](../../src/services/i18nLangPolicy.ts)。请求层透传 `Accept-Language`。
- 查询失败时切回本地简体中文。查询成功但缺键时，依次查当前语言、英文、简体中文的本地词典，仍缺则显示键名。接口显式返回空白值时直接显示键名。
- 登录页和设置页从 `GET /api/i18n/lang/list` 选取已启用语言，应用词典成功后刷新，失败则提示并留在当前页。设置页还通过 `saveUserLang()` 调用 `apiUserUpdate`，账号保存失败不阻断本机切换。
- 业务判断使用枚举或原始值，例如 API Key 到期时间按日期有效性和零时间判断。旧版 Antv-X6 的 `commonNode` 还要识别已落库的中文兜底分支提示，迁移存量数据前保留 `OTHER_BRANCH_HINT_ZH`。
- 解析外部文本时保留已有兼容逻辑。AppDev 的 `ToolCallProcess` 识别「总计」和 `total`，`ManualComponentItem` 用当前语言和英文关键词匹配网络、思考图标。

## 验证命令

| 入口 | 检查范围 |
| --- | --- |
| `npm run i18n:check` | 检查 Git 暂存和未暂存 diff 的新增行，发现硬编码中文、旧 `System.*` 或格式错误的 `dict()` 字面量键时失败。未跟踪文件不在扫描范围内。 |
| `npm run i18n:report` | 对 pages、components、layouts、hooks、models、services 按模块统计上述三类命中，覆盖写入 `.cache/i18n/inventory.md`，按需生成，无需提交。 |
| `pnpm exec vitest run src/services/i18nLangPolicy.test.ts` | 修改默认语言、显式选择或账号同步策略时验证语言优先级。涉及类型时按[测试策略](../testing-strategy.md)运行分域 `pnpm run typecheck`。 |

两项扫描都将同目录 `*.test.*`、`*.spec.*` 的用例名和模拟数据视作测试文本，仅检查其中的翻译键。扫描不检查译文覆盖率。新增键需逐语言核对译文并走查相关页面。对比平台词典或预览补译见[脚本索引](../../scripts/README.md#i18n)。普通翻译调整无需全量 Vitest 或全库 tsc。

## 待办

- 按最新报告复核用户可见文案，排除日志等误报。继续检查 Antv-X6、AppDev hooks、文件树等处的提示，切换语言后走查聊天和编辑器，确认用户内容保持原样。
- 补齐 `t()` 字面量键检查。当前扫描只校验 `dict()`，且要求至少一段业务域，未覆盖运行时允许的 `Constants`、`Routes`、`Utils`，需对照 `I18N_KEY_REGEX` 复核误报。
- 管理端导入本地默认词典的界面接入待确认。若后端提供专用语言保存接口，只需替换 [saveUserLang](../../src/services/i18n.ts) 的实现。
