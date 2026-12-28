#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { sha256File } from './artifact.mjs';
import { resolveS3Config } from './s3.mjs';

const USAGE = `用法:
  node scripts/pc-web-artifact/download.mjs [选项]

读取 latest.json，下载其中指向的最新 PC Web 编译产物 zip，并校验大小和 SHA-256。

选项:
  --url <地址>   latest.json 地址；默认按 S3 配置推导
  --out <目录>   保存目录，默认 artifacts/pc-web
  --help, -h     显示帮助`;

export function parseDownloadArguments(argv) {
  const options = { latestUrl: null, outDir: null };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help' || argument === '-h') return { help: true };
    if (argument === '--') continue;
    if (argument === '--url' || argument === '--out') {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`${argument} 缺少参数值`);
      }
      index += 1;
      if (argument === '--url') options.latestUrl = value;
      else options.outDir = value;
    } else {
      throw new Error(`未知参数: ${argument}\n\n${USAGE}`);
    }
  }
  return options;
}

function replaceFile(temporary, target) {
  try {
    fs.renameSync(temporary, target);
  } catch (error) {
    if (!['EEXIST', 'EPERM'].includes(error.code)) throw error;
    fs.rmSync(target, { force: true });
    fs.renameSync(temporary, target);
  }
}

export async function downloadLatest({
  latestUrl,
  outDir,
  fetchImpl = fetch,
  log = () => {},
}) {
  log(`[pc-web-artifact:download] 读取 ${latestUrl}`);
  const latestResponse = await fetchImpl(latestUrl, {
    headers: { accept: 'application/json' },
  });
  if (!latestResponse.ok) {
    throw new Error(
      `读取 latest.json 失败: HTTP ${latestResponse.status} ${latestUrl}`,
    );
  }
  const document = await latestResponse.json();
  const latest = document?.latest;
  const zip = latest?.zip;
  if (
    !latest ||
    typeof latest.buildId !== 'string' ||
    !zip ||
    typeof zip.key !== 'string' ||
    typeof zip.url !== 'string' ||
    !Number.isInteger(zip.size) ||
    zip.size < 0 ||
    !/^[0-9a-f]{64}$/.test(String(zip.sha256 ?? ''))
  ) {
    throw new Error('latest.json 缺少有效的 latest.buildId 或 latest.zip 信息');
  }

  let zipUrl;
  try {
    zipUrl = new URL(zip.url, latestUrl).href;
  } catch {
    throw new Error(`latest.zip.url 不是有效地址: ${zip.url}`);
  }
  const filename = path.posix.basename(zip.key);
  if (!/^[A-Za-z0-9._-]+\.zip$/.test(filename)) {
    throw new Error(`latest.zip.key 文件名不安全: ${zip.key}`);
  }

  fs.mkdirSync(outDir, { recursive: true });
  const target = path.join(outDir, filename);
  const temporary = `${target}.download-${process.pid}-${Date.now()}`;
  log(`[pc-web-artifact:download] 下载 Build ${latest.buildId}: ${zipUrl}`);
  try {
    const zipResponse = await fetchImpl(zipUrl);
    if (!zipResponse.ok) {
      throw new Error(`下载 zip 失败: HTTP ${zipResponse.status} ${zipUrl}`);
    }
    if (!zipResponse.body) throw new Error('下载响应没有内容');
    await pipeline(
      Readable.fromWeb(zipResponse.body),
      fs.createWriteStream(temporary, { flags: 'wx' }),
    );
    const actualSize = fs.statSync(temporary).size;
    if (actualSize !== zip.size) {
      throw new Error(
        `下载文件大小不一致: 期望 ${zip.size}，实际 ${actualSize}`,
      );
    }
    const actualSha256 = sha256File(temporary);
    if (actualSha256 !== zip.sha256) {
      throw new Error(
        `下载文件 SHA-256 不一致: 期望 ${zip.sha256}，实际 ${actualSha256}`,
      );
    }
    replaceFile(temporary, target);
  } finally {
    fs.rmSync(temporary, { force: true });
  }

  log(`[pc-web-artifact:download] 已保存 ${target} (${zip.size} bytes)`);
  return {
    path: target,
    buildId: latest.buildId,
    branch: latest.branch ?? null,
    size: zip.size,
    sha256: zip.sha256,
  };
}

async function main() {
  const options = parseDownloadArguments(process.argv.slice(2));
  if (options.help) {
    console.log(USAGE);
    return;
  }
  const config = resolveS3Config();
  const latestUrl =
    options.latestUrl || `${config.publicBase}/${config.prefix}/latest.json`;
  const outDir = options.outDir
    ? path.resolve(process.cwd(), options.outDir)
    : path.resolve(process.cwd(), 'artifacts/pc-web');
  await downloadLatest({
    latestUrl,
    outDir,
    log: (message) => console.log(message),
  });
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(`[pc-web-artifact:download] 失败: ${error.message}`);
    process.exitCode = 1;
  });
}
