import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { writeZip } from './zip.mjs';

export const BUILD_ID_LENGTH = 12;
const EXCLUDED_NAMES = new Set(['.DS_Store']);

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

export function sha256File(filePath) {
  return sha256(fs.readFileSync(filePath));
}

function git(root, args) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function listFiles(directory, prefix = []) {
  const entries = fs
    .readdirSync(directory, { withFileTypes: true })
    .sort((left, right) => left.name.localeCompare(right.name));
  const files = [];
  for (const entry of entries) {
    if (EXCLUDED_NAMES.has(entry.name)) continue;
    const absolutePath = path.join(directory, entry.name);
    const nameParts = [...prefix, entry.name];
    const stat = fs.lstatSync(absolutePath);
    if (stat.isSymbolicLink()) {
      throw new Error(`dist 不允许包含符号链接: ${nameParts.join('/')}`);
    }
    if (stat.isDirectory()) {
      files.push(...listFiles(absolutePath, nameParts));
    } else if (stat.isFile()) {
      const contents = fs.readFileSync(absolutePath);
      files.push({
        name: nameParts.join('/'),
        absolutePath,
        size: contents.length,
        sha256: sha256(contents),
      });
    } else {
      throw new Error(`dist 包含不支持的文件类型: ${nameParts.join('/')}`);
    }
  }
  return files;
}

/** 校验并打包 PC Web 的 dist；产物按 HEAD commit 命名，不访问 S3。 */
export function createArtifact({
  root,
  distDir = path.join(root, 'dist'),
  outDir = path.join(root, 'artifacts/pc-web'),
  commit: providedCommit,
  branch: providedBranch,
  dirty: providedDirty,
} = {}) {
  const commit = (
    providedCommit ?? git(root, ['rev-parse', 'HEAD'])
  ).toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(commit))
    throw new Error('无法取得当前 HEAD commit');

  let branch = providedBranch ?? null;
  if (!branch) {
    try {
      branch = git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']) || null;
    } catch {
      branch = null;
    }
  }
  if (!branch) throw new Error('当前是 detached HEAD，请在分支上执行');

  // 工作区允许有未提交改动，dirty 会写入 latest.json 供使用方识别。
  const dirty =
    providedDirty !== undefined
      ? Boolean(providedDirty)
      : Boolean(
          git(root, [
            'status',
            '--porcelain',
            '--untracked-files=no',
            '--ignore-submodules=none',
          ]),
        );

  const indexFile = path.join(distDir, 'index.html');
  if (
    !fs.existsSync(indexFile) ||
    !fs.statSync(indexFile).isFile() ||
    fs.statSync(indexFile).size === 0
  ) {
    throw new Error('dist/index.html 不存在或为空，请先构建生产产物');
  }

  const mobileIndexFile = path.join(distDir, 'm/index.html');
  if (
    !fs.existsSync(mobileIndexFile) ||
    !fs.statSync(mobileIndexFile).isFile() ||
    fs.statSync(mobileIndexFile).size === 0
  ) {
    throw new Error(
      'dist/m/index.html 不存在或为空，请使用 npm run build:prod:m 构建（含移动端 H5 产物）',
    );
  }

  const versionFile = path.join(distDir, 'version.json');
  if (!fs.existsSync(versionFile))
    throw new Error('dist/version.json 不存在，无法确认产物来源');
  let versionInfo;
  try {
    versionInfo = JSON.parse(fs.readFileSync(versionFile, 'utf8'));
  } catch {
    throw new Error('dist/version.json 不是有效 JSON');
  }
  const distHash = String(versionInfo.gitHash ?? '').toLowerCase();
  if (!/^[0-9a-f]{7,40}$/.test(distHash)) {
    throw new Error(
      'dist/version.json 缺少有效 gitHash，请在提交后的工作区重新构建',
    );
  }
  if (!commit.startsWith(distHash)) {
    throw new Error(
      `dist 来自 ${distHash}，与当前分支 HEAD ${commit.slice(
        0,
        BUILD_ID_LENGTH,
      )} 不一致，请重新构建`,
    );
  }

  const packageJson = JSON.parse(
    fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
  );
  const appVersion = String(packageJson.version ?? '');
  if (!appVersion) throw new Error('package.json 缺少版本号');

  const files = listFiles(distDir).sort((left, right) =>
    left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
  );
  const buildId = commit.slice(0, BUILD_ID_LENGTH);
  const zipName = `nuwax-pc-web-${buildId}.zip`;
  fs.mkdirSync(outDir, { recursive: true });
  const zipPath = path.join(outDir, zipName);
  writeZip(files, zipPath);

  return {
    buildId,
    commit,
    appVersion,
    versionInfo,
    branch,
    builtAt:
      typeof versionInfo.buildAt === 'string' ? versionInfo.buildAt : null,
    dirty,
    zipName,
    zipPath,
    size: fs.statSync(zipPath).size,
    sha256: sha256File(zipPath),
    outDir,
  };
}
