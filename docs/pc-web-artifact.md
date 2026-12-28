# PC Web 编译产物：打包、发布与下载

本流程提供一个完整的 PC Web 编译产物（`dist` 的 zip 包），供容器打包和桌面客户端打包等使用方直接消费，不再各自重建前端。

独立于现有提测和 Electron 发布流程，不改现有构建脚本，也不新增 npm 依赖。

## 发布一条命令

```bash
pnpm pc-web-artifact:publish
```

默认依次执行：

1. 运行现有 `npm run build:prod`
2. 校验 `dist` 后生成 zip
3. 上传 zip 到 S3 并回读校验
4. 最后上传全局 `latest.json`

常用选项：

```bash
pnpm pc-web-artifact:publish -- --no-build   # 不构建，直接使用现有 dist
pnpm pc-web-artifact:publish -- --no-s3      # 只构建并生成本地 zip，不访问 S3
pnpm pc-web-artifact:publish -- --dry-run    # 正常构建和打包，只打印上传计划
```

`pnpm` 会保留 `--` 分隔符，`npm run` 会吞掉，脚本两种写法都接受。

本地 zip 在 `artifacts/pc-web/nuwax-pc-web-<buildId>.zip`。zip 根目录直接是 `dist` 内容，不含 `.DS_Store`，不允许符号链接；相同输入生成相同字节。构建产物目录已加入 `.gitignore`。

## 使用方下载（无需登录 S3）

直接访问固定地址读取最新指针：

```text
https://s3.nuwax.com:9443/nuwax-packages/nuwax-frontend/latest.json
```

或使用脚本读取 `latest.json`、下载 `latest.zip.url` 指向的 zip，并校验大小和 SHA-256：

```bash
pnpm pc-web-artifact:download
# 指定保存目录或 latest.json 地址
pnpm pc-web-artifact:download -- --out ./downloads
pnpm pc-web-artifact:download -- --url https://example.com/latest.json
```

下载脚本只发普通 HTTP 请求，不需要 AWS CLI、凭证或 S3 登录。前提是 bucket 或前置代理允许匿名读取 `latest.json` 和 zip；默认保存到 `artifacts/pc-web/`。

## 约束

- Build 号取当前 HEAD commit 的前 12 位；`latest.json` 中的 `version` 原样保存 `dist/version.json`。
- 分支取当前 git 分支，记录在 `latest.json`；detached HEAD 直接报错。
- 要求 `dist/index.html` 存在，且 `dist/version.json.gitHash` 匹配当前 HEAD。
- 允许工作区存在未提交改动，`latest.json` 会用 `dirty: true` 标记；建议正式发布前提交源码。
- 同一 Build 的远端 zip 已存在且 SHA-256 相同则复用；内容不同则拒绝覆盖。`dist/version.json` 含 `buildAt`，同一 commit 重新构建可能产生不同字节，需要新提交或删除远端旧 Build。

## S3 位置

默认复用 `nuwax-packages` bucket，并隔离在 `nuwax-frontend` 前缀下；endpoint `https://s3.nuwax.com:9443`、region `us-east-1`：

```text
s3://nuwax-packages/nuwax-frontend/builds/<buildId>/nuwax-pc-web-<buildId>.zip
s3://nuwax-packages/nuwax-frontend/latest.json
```

可用环境变量覆盖：

- `NUWAX_PC_WEB_S3_ENDPOINT`
- `NUWAX_PC_WEB_S3_BUCKET`
- `NUWAX_PC_WEB_S3_PREFIX`
- `NUWAX_PC_WEB_S3_REGION`
- `NUWAX_PC_WEB_S3_PUBLIC_BASE`：对外访问的 bucket 根地址，默认 `${endpoint}/${bucket}`

上传凭证沿用 AWS CLI 的常规来源，或使用已有的 `MINIO_ACCESS_KEY_ID` / `MINIO_SECRET_ACCESS_KEY`；只在调用 AWS CLI 时映射给子进程，不落盘、不打印。上传脚本不修改 bucket policy/ACL；下载脚本不需要凭证。

发布顺序固定为 zip → 回读校验 → `latest.json`。zip 或校验失败不会更新指针；`latest.json` 写后校验失败时，仅在远端仍指向本次内容时恢复旧指针。不自动删除历史 Build。

## latest.json

```json
{
  "schemaVersion": 1,
  "updatedAt": "2026-12-28T12:00:00.000Z",
  "latest": {
    "buildId": "a1b2c3d4e5f6",
    "commit": "完整的 40 位 commit",
    "branch": "main",
    "dirty": false,
    "version": {
      "name": "nuwax-frontend",
      "version": "3.4.1",
      "gitHash": "a1b2c3d4e5f6",
      "buildAt": "2026-12-28T00:00:00.000Z"
    },
    "zip": {
      "key": "nuwax-frontend/builds/a1b2c3d4e5f6/nuwax-pc-web-a1b2c3d4e5f6.zip",
      "url": "https://s3.nuwax.com:9443/nuwax-packages/nuwax-frontend/builds/a1b2c3d4e5f6/nuwax-pc-web-a1b2c3d4e5f6.zip",
      "size": 123456,
      "sha256": "zip 文件 SHA-256"
    }
  }
}
```

`latest.json` 是全局唯一最新；zip 使用长期缓存，`latest.json` 使用 `no-store, no-cache, must-revalidate, max-age=0`。

## 验证

```bash
node --test tests/pcWebArtifact.node.mjs
```

测试使用临时 git 仓库、内存 S3 替身和 fetch 替身，不访问真实 S3。

## 代码结构

- `scripts/pc-web-artifact/artifact.mjs`：校验并生成 PC Web 产物 zip
- `scripts/pc-web-artifact/zip.mjs`：无额外依赖的 ZIP 写入
- `scripts/pc-web-artifact/s3.mjs`：S3 上传、校验与 `latest.json`
- `scripts/pc-web-artifact/publish.mjs`：发布命令入口
- `scripts/pc-web-artifact/download.mjs`：使用方下载入口
