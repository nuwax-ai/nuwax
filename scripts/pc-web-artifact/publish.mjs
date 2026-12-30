#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createArtifact } from './artifact.mjs';
import { resolveLatestTestDist } from './dist-source.mjs';
import { publishArtifact, resolveS3Config } from './s3.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));

const USAGE = `用法:
  node scripts/pc-web-artifact/publish.mjs [选项]

默认流程：从最新 test 分支读取 dist → 生成 zip → 上传 S3 → 校验后更新 latest.json

选项:
  --build     先从零执行 npm run build:prod:m，再打包发布当前工作区产物
  --no-build  兼容旧参数，等同默认不构建（不能与 --build 同时使用）
  --no-s3     只生成本地 zip，不访问 S3
  --dry-run   打印 S3 上传计划，不访问 S3
  --help, -h  显示帮助`;

export function parsePublishArguments(argv) {
  const options = {
    help: false,
    build: false,
    explicitNoBuild: false,
    noS3: false,
    dryRun: false,
  };
  for (const argument of argv) {
    if (argument === '--help' || argument === '-h') {
      options.help = true;
    } else if (argument === '--') {
      // pnpm 会把分隔符 `--` 原样传给脚本，npm 会吞掉；两者都接受。
      continue;
    } else if (argument === '--build') {
      options.build = true;
    } else if (argument === '--no-build') {
      // 兼容旧用法：默认已不构建，显式传入仍按不构建处理。
      options.explicitNoBuild = true;
    } else if (argument === '--no-s3') {
      options.noS3 = true;
    } else if (argument === '--dry-run') {
      options.dryRun = true;
    } else {
      throw new Error(`未知参数: ${argument}\n\n${USAGE}`);
    }
  }
  if (options.build && options.explicitNoBuild) {
    throw new Error('--build 不能与 --no-build 同时使用');
  }
  if (options.noS3 && options.dryRun) {
    throw new Error('--no-s3 不能与 --dry-run 同时使用');
  }
  delete options.explicitNoBuild;
  return options;
}

function runBuild(root) {
  console.log('[pc-web-artifact:publish] 执行 npm run build:prod:m');
  const result = spawnSync('npm', ['run', 'build:prod:m'], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`生产构建失败，退出码 ${result.status ?? 'unknown'}`);
  }
}

async function main() {
  const options = parsePublishArguments(process.argv.slice(2));
  if (options.help) {
    console.log(USAGE);
    return;
  }
  let artifact;
  if (options.build) {
    runBuild(ROOT);
    artifact = createArtifact({ root: ROOT });
  } else {
    const source = resolveLatestTestDist(ROOT, {
      log: (message) => console.log(message),
    });
    try {
      console.log(
        `[pc-web-artifact:publish] 已从${source.source}读取 dist（源提交 ${source.commit.slice(0, 12)}）`,
      );
      artifact = createArtifact({
        root: ROOT,
        distDir: source.distDir,
        commit: source.commit,
        branch: source.branch,
        dirty: source.dirty,
      });
    } finally {
      source.cleanup();
    }
  }
  console.log(
    `[pc-web-artifact:publish] 已生成 Build ${artifact.buildId} (${artifact.branch})`,
  );
  console.log(
    `[pc-web-artifact:publish] zip: ${artifact.zipPath} (${artifact.size} bytes)`,
  );
  if (options.noS3) return;

  const config = resolveS3Config();
  const result = await publishArtifact({
    artifact,
    config,
    dryRun: options.dryRun,
    log: (message) => console.log(message),
  });
  if (result.dryRun) {
    console.log(
      `[pc-web-artifact:publish] dry-run：不访问 S3；目标 s3://${config.bucket}/${config.prefix}/`,
    );
    for (const upload of result.uploads) {
      console.log(`  - ${upload.key} (${upload.size} bytes)`);
    }
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(`[pc-web-artifact:publish] 失败: ${error.message}`);
    process.exitCode = 1;
  });
}
