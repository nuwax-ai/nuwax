# nuwax 前端(nuwax-frontend)

React 18 + TypeScript + umi max;中文交流与注释。包管理器 pnpm(`pnpm-lock.yaml`,脚本 npm/pnpm 均可跑)。桌面端 nuwax-client/nuwaclaw 经 webview 复用本仓库。

## 常用命令

- 开发用 `npm run dev`，启动前的 `doctor --quick` 只提醒。完整体检用 `npm run doctor`。打包 `build:dev` / `build:prod` 会先升级并预检两个子模块登记分支的最新提交，失败即停。
- 按[测试策略](./docs/testing-strategy.md)选相关文件或脚本组。全量用 `pnpm exec vitest run`（裸 `npm test` 会进入 watch），脚本全集用 `npm run test:scripts`，分层用 `npm run lint:arch`（存量豁免见 `.dependency-cruiser-known-violations.json`）。
- 本地同步用 `bash scripts/sync_repo.sh`，可加 `--dry-run`。拉取全部远端，快进落后分支并合入最新版本分支。历史重写时保留未提交改动，迁移本地提交，旧指针留在 `refs/sync-backup/`，不推送。
- Husky 自动格式化并校验 `type(scope): subject`，发版用 `standard-version`。

## Git 远端与提交交付规范（2026-11-02）

- GitHub `origin` 是默认上游（`https://github.com/nuwax-ai/nuwax.git`），内网 GitLab 显式指定 `gitlab`（`https://git.yichamao.com/agent-platform/nuwax.git`）。版本分支按 `gh pr list --state merged --limit 5` 核实。
- **每次提交或合并均须双推**，包括个人、版本及 `dev` 分支。先 fetch 两端并保留双方提交，再 `git push origin <分支>` 和 `git push gitlab <分支>`，禁止强推。任一失败保留现场并补齐，核对两端 HEAD 一致才算完成。
- **唯一例外是带 dist 的 test，只在内网 GitLab 维护**。禁止在 GitHub、Gitee 删除或推送 test。功能、版本、dev 及主干不得跟踪 dist。
- 日常提测用 `bash deploy_test_clean.sh [目标分支]`（默认当前分支，`DRY_RUN=1` 只读）。会提交全部非 dist 改动，含已有业务修改。升级子模块、过门、构建、目标分支双推后，先核验本地恢复 bundle 再重建内网 test。同一内网仓库只推一次，成功仅留最近一份恢复文件，不建 backup 分支。构建后遇并发更新即停，禁止合并自愈。
- `deploy_test.sh` 和 `scripts/deploy_sync_test.sh` 仅供双内网克隆。任一远端指向 GitHub 时连演练也停止。旧脚本通过 `push_both_remotes` 处理并发合并并回推。隔离、配置、重试及恢复见[提测手册](./docs/deploy-sync-test-runbook.md)，网络退避期间勿手动重启。
- `src/constants/version.ts` 不写 Git 哈希，运行时从 `dist/version.json` 读取。保留 `runtimeChunk: 'single'`，构建不制作或合并旧资源快照，跨版本保留由发布端处理。

## 当前交付排除项（2026-11-02）

- 按用户决定，终端持久化、跨会话终端保活、多终端及运行实例管理暂不合入当前版本需求线 / `dev` / `test`，也不得通过客户端源码或产物 pin 带入桌面客户端 `release/*` 线（2026-11-02 起延续生效）。候选仅保留在独立历史/分支，重新纳入须用户明确授权。任务终态恢复修复（NW-081）继续保留。
- NW-317 任务正文搜索与历史消息定位按用户 2026-11-04 决定暂缓；与后端确认方案并获得用户重新纳入授权前，不合入或启用该功能。现有任务标题搜索继续保留。

## 核心业务入口

- **会话**:`src/pages/Chat/**` —— 五入口复用 UnifiedChatSession(Chat / ConversationAgent 会话面板 / EditAgent 预览调试 / 插件 / 技能);术语口径 V1=旧线(legacy 数据+V1 渲染)/V2=新线(runtime 数据+V2 渲染),默认已全 V2;调试回切 `?conversationRuntime=0` 或 `?conversationRenderer=v1`
- **智能体平台**:EditAgent(编排 + AgentFlow)、ConversationAgent、AppDev/AppDevPro(Web IDE)、SpacePluginTool(插件)
- **目录速查**:`pages/` · `components/`(base / business-component) · `hooks/` · `services/` · `models/` · `utils/` · `features/conversation/`(会话新线)

## 质量门与硬约束

- 会话逻辑或会话测试改动：`test:conversation` 必跑全绿；改变会话行为或调整保护网时，合入前过对应 E2E。仅文案、样式、纯注释和文档按影响范围验证，不机械运行完整 E2E。CI(`.github/workflows/conversation-tests.yml`)继续守门。
- tsc 全库有预存错误基线,**不作门**(改动路径零新增即可);vitest 不能 import umi 模块(含传递依赖,测试需 mock)
- 自动请求和 UI 事件发起的 Promise 必须消费拒绝；请求层已提示的业务失败不能泄漏为全局未处理异常。账号解绑、验证码发码等失败后重试路径需用真实页面验证。
- 分层依赖禁令、命名、I18n 规范见 [docs/engineering-conventions.md](./docs/engineering-conventions.md);会话模块页面层只消费 `features/conversation/react/*`

## 测试与文档减负

- 自动化优先保护会话隔离与恢复、权限鉴权、支付授权、数据读写、部署及复杂解析/图算法/并发取消。修复这些路径的缺陷需有回归证据，优先复用已有测试；普通展示、文案、样式、简单透传默认不新增单测。
- 不以用例数量或覆盖率为目标，不为每个 helper、组件或 bug 机械建测试。重复覆盖只留有独有保护价值的层；不得用 skip、排除目录或放宽断言代替清理。
- 重构可使用已有自动化、产物对比或真实页面证明行为等价，不统一要求先新增单测或“失败测试先于修复”的提交序列。提测前不重复执行脚本已有的门。
- 文档只记录当前契约、操作步骤、非显然约束与未完成事项；Props/类型不复制成表。已完成计划、验收流水和失效快照提取有效结论后删除，历史查 Git；未完成或无法确认完成的材料保留。
- 注释解释业务原因、边界和兼容陷阱；删掉代码复述、开发过程与过期 TODO。许可证、编译/类型指令必须保留。规则在本节维护，测试入口见测试策略，不在组件 README 再复制流程。

## 关键文档

- [docs/getting-started.md](./docs/getting-started.md) —— 新同事上手(环境/子模块/日常循环)
- [docs/architecture/overview.md](./docs/architecture/overview.md) —— 架构总览(目录职责/分层/已知问题);[docs/architecture/optimization-roadmap.md](./docs/architecture/optimization-roadmap.md) —— 架构优化排查表(持续维护,改代码前先看红线与分级门)
- [docs/micro-apps-runbook.md](./docs/micro-apps-runbook.md) —— 微应用子模块操作手册(初始化/升级/patch 重制/排障);[scripts/README.md](./scripts/README.md) —— 脚本索引
- [docs/testing-strategy.md](./docs/testing-strategy.md) —— 测试分层与「改什么跑什么」
- [docs/conversation/README.md](./docs/conversation/README.md) —— 会话域总入口(ADR / 维护指南 / 验收清单 / 回归方案 / 行为细节)
- [docs/engineering-conventions.md](./docs/engineering-conventions.md) —— 命名 / 分层 / I18n
- `docs/ch/` —— 专项指南(SSE 实现、Markdown 渲染器、AgentFlow 设计等)

<!-- nuwa-sdlc-kit:begin v1（安装器托管区间，勿手工增删行；本节外的 AGENTS.md 内容归仓库所有） -->

## AI SDLC 规则层（slim）

- **小修直接改**：BUG 修复、小调整按行为风险判断，改前一句话说清「改什么、为什么」，改完跑受影响测试（入口：`pnpm exec vitest run`），不生成计划/规格工件，不按文件数量升级流程。
- **复杂需求最多一份计划**：跨模块、新契约或需拍板的需求，用 `templates/plan.md` 在 `plans/` 维护一份计划（已有计划直接更新）；不建 intent/spec 链。
- **按风险投入**：已覆盖路径的小修不强制新增测试，不为走流程写文档；重构可用已有测试或产物对比证明等价。
- **合并前查一遍**：大量代码合入主干前按 `REVIEW.md` 清单检查一次整个待合并批次；日常小 commit 不要求。
- **地板（hooks 强制，agent 无关）**：秘钥/受保护路径由 `.claude/hooks/guard-paths.mjs` 拦截（`.env*`/证书/credential 类拒读写，example 豁免）；发布/破坏性命令由 `.claude/hooks/deploy-gate.mjs` 分带拦截（force push 硬禁，发布类需 `NUWACLAW_APPROVE_DEPLOY=1` 批准，带配见 `.sdlc.json` deployGate）。
- **单一事实源**：本文件是正文（根 CLAUDE.md 已存在，建议人工收敛为单行 `@AGENTS.md` 指针）；勿复制出第二份。
- **非 Claude Code agent 兼容**：hooks 在 Claude Code 与 ZCode 均强制；codex / opencode / cursor 读本文件即可，规则即全部文字，无隐藏要求。

<!-- nuwa-sdlc-kit:end -->
