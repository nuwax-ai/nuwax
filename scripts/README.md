# scripts/ 脚本索引

在仓库根目录执行。脚本层离线测试用 `npm run test:scripts`，范围见[测试策略](../docs/testing-strategy.md)。新增脚本请登记入口，一次性脚本用完后删除。

## 环境与日常开发

| 脚本 | 入口 | 作用 |
| --- | --- | --- |
| `doctor.mjs` | `npm run doctor` | 只读检查工具链、子模块、pin、产物和提测配置。`predev` 自动跑 `--quick`，仅提醒 |
| `generate-version.js` | `predev` / `prebuild:*` 自动 | 生成 `src/constants/version.ts`（只含 APP_VERSION/APP_NAME，不烤 git 哈希） |
| `write-dist-version.js` | `postbuild:*` 自动 | 构建后写 `dist/version.json` 与入口 HTML 版本标记（gitHash 运行时从这里读） |
| `sync_repo.sh` | `bash scripts/sync_repo.sh` | 拉取所有远端、快进本地分支并向功能分支合入最新版本，不推送。历史重写时保留未提交改动和 `refs/sync-backup/` 旧指针。`--dry-run` 仍会 fetch，详见 `--help` |
| `sync-openui-runtime.sh` | `npm run sync:openui-runtime` | 从 `@nuwax-ai/openui-runtime` 同步 OpenUI 运行时资源到 public |
| `build-file-preview-pptx.mjs` | `npm run build:file-preview-pptx` / `check:file-preview-pptx` | 构建（或校验）打过补丁的 pptx 预览产物 |
| `pdf-character-maps.js` | `config/config.ts` 引用 | 读取 PDF.js 字符映射供离线预览 |
| `generateThemeCssVariables.js` | `node scripts/generateThemeCssVariables.js` | 由主题 token 生成 CSS 变量 |

## 微应用（子模块）

初始化、缓存与补丁冲突处理见[微应用手册](../docs/micro-apps-runbook.md)。`build:dev` 和 `build:prod` 会先升级，再构建。

| 脚本 | 入口 | 作用 |
| --- | --- | --- |
| `sync-micro-apps.mjs` | `npm run sync:micro-apps` | 按 gitlink 隔离构建到 `public/micro-apps/`，单独执行不拉取远端。`MICRO_APP_CACHE=0` 强制重建 |
| `upgrade-micro-apps.mjs` | `npm run upgrade:micro-apps -- <message\|repo\|all> [--dry-run] [--offline]` | 升级到登记分支并暂存适配，失败回滚。单应用可用 `--ref SHA`；`--offline`/`MICRO_APP_PINS_OFFLINE=1` 不访问远端，只校验已提交 pin 与补丁 |
| `pull-micro-app-pins.mjs` | `npm run pull:micro-app-pins -- [repo\|message] [--offline]` | 适配负责人刷新 pin 和补丁，失败不自动回滚。`--offline` 只校验 |

## 构建与发布

日常用 `deploy_test_clean.sh`，可加 `DRY_RUN=1` 演练。两个旧入口仅限 origin 和 gitlab 均为内网仓库。选源、质量门和恢复步骤见[提测手册](../docs/deploy-sync-test-runbook.md)。

| 脚本 | 入口 | 作用 |
| --- | --- | --- |
| `../deploy_test_clean.sh` | `bash deploy_test_clean.sh [目标分支]` | 默认当前分支。自动提交全部非 dist 改动并双推目标分支，备份后仅重建内网 test，不经过 dev |
| `deploy_sync_test.sh` | `bash scripts/deploy_sync_test.sh` | 旧全链提测，个人分支 → 版本分支 → dev → test |
| `../deploy_test.sh` | `bash deploy_test.sh` | 旧快速提测，dev → test |
| `deploy/lib.sh` | 三个提测入口共用 | 重试、冲突处理、质量门与远端检查 |
| `download-mobile-build.js` | `npm run build:m` / `build:prod:m` 尾段 | 下载 H5 产物到 `dist/m/`。默认分支见脚本 `DEFAULT_BRANCH`，可用 `MOBILE_BUILD_REPO` 和 `MOBILE_BUILD_BRANCH` 指定来源 |
| `pc-web-artifact/publish.mjs` | `pnpm pc-web-artifact:publish` | 默认从内网最新 `test` 分支读取 `dist`（须含 `dist/m/`）生成 zip 并同步 S3 与 `latest.json`，无 `test` 分支时拒绝；`--build` 才先执行 `build:prod:m`，详见 [PC Web 编译产物](../docs/pc-web-artifact.md) |
| `pc-web-artifact/download.mjs` | `pnpm pc-web-artifact:download` | 读取 `latest.json` 下载最新 zip 并校验大小和 SHA-256，无需 S3 凭证 |
| `deploy-asset-retention.mjs` | 手动调用 | 历史资源保留工具，构建与提测均不调用 |

## 质量门与检查

| 脚本 | 入口 | 作用 |
| --- | --- | --- |
| `check-types.mjs` | `npm run typecheck[:<domain>]` | 分域严格类型门，域内要求零诊断（范围见 `typecheck-domains.json`），见 [docs/typecheck-domains.md](../docs/typecheck-domains.md) |
| `check-types.test.mjs` | `npm run test:typecheck` | 类型门自身测试 |
| `a11y-audit.js` | `node scripts/a11y-audit.js` | axe-core 无障碍快照 |

## i18n

键名、词典回退和检查边界见[多语言贡献指南](../docs/ch/i18n-contributing.md)。

| 脚本 | 入口 | 作用 |
| --- | --- | --- |
| `check-hardcoded-i18n.js` | `npm run i18n:check` | 检查暂存和未暂存新增行中的硬编码中文、旧键与 `dict()` 键格式 |
| `i18n-governance-report.js` | `npm run i18n:report` | 按模块汇总三类命中，写入 `.cache/i18n/inventory.md` |
| `sync-i18n-diff.js` | `node scripts/sync-i18n-diff.js --lang <语言> --source <导出文件>` | 比对平台与本地 `PC.*`（zh-CN、en-US、zh-TW），差异写入 `.temp/i18n-platform/diff/` |
| `backfill-i18n-gaps.js` | `node scripts/backfill-i18n-gaps.js` | 按 zh-CN 预览 zh-TW、zh-HK、ja-JP 缺键，显式加 `--apply` 才写词典 |

## E2E（`e2e/`，ego-browser 驱动）

| 脚本 | 入口 | 作用 |
| --- | --- | --- |
| `conversation-acceptance.mjs` | `npm run e2e:conversation` | 会话真实页面验收（需 dev server + 登录态） |
| `history-scroll-acceptance.mjs` | `npm run e2e:history-scroll` | [历史前插和滚动](../docs/testing-strategy.md#工具与约束) |
| `file-preview-state-acceptance.mjs` | `node scripts/e2e/ego-run.mjs scripts/e2e/file-preview-state-acceptance.mjs` | 真实会话页面与只读文件夹具 |
| `mock-chat-acceptance.mjs` | `npm run e2e:mock-chat` | `/mock-chat` 全场景回归，无登录态依赖 |
| `release0930-remaining-acceptance.mjs` | `npm run e2e:release0930` | 9.30 剩余业务验收（`dev:release0930-mock`） |
| `ego-run.mjs` | 被上面 npm 脚本调用 | 把 `E2E_*` 环境变量经临时 JSON 透传进 ego-browser 沙箱 |
| `direct-web-assets-update-fixture.cjs` | 手动 | 桌面端 web 资源直更 A/B 验收夹具 |
| `render-storm-diagnosis.mjs`、`think-render-probe.mjs` | 手动 | 一次性渲染诊断探针，不进回归矩阵 |
