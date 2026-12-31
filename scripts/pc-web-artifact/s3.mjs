import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

export const DEFAULT_PC_WEB_S3_ENDPOINT = 'https://s3.nuwax.com:9443';
export const DEFAULT_PC_WEB_S3_BUCKET = 'nuwax-packages';
export const DEFAULT_PC_WEB_S3_PREFIX = 'nuwax-frontend';
export const DEFAULT_PC_WEB_S3_REGION = 'us-east-1';
const execFileAsync = promisify(execFile);

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

export function resolveS3Config(env = process.env) {
  const endpoint =
    String(env.NUWAX_PC_WEB_S3_ENDPOINT ?? '').trim() ||
    DEFAULT_PC_WEB_S3_ENDPOINT;
  const bucket =
    String(env.NUWAX_PC_WEB_S3_BUCKET ?? '').trim() || DEFAULT_PC_WEB_S3_BUCKET;
  const prefix = (
    String(env.NUWAX_PC_WEB_S3_PREFIX ?? '').trim() || DEFAULT_PC_WEB_S3_PREFIX
  ).replace(/^\/+|\/+$/g, '');
  const region =
    String(env.NUWAX_PC_WEB_S3_REGION ?? '').trim() || DEFAULT_PC_WEB_S3_REGION;
  let parsed;
  try {
    parsed = new URL(endpoint);
  } catch {
    throw new Error(`NUWAX_PC_WEB_S3_ENDPOINT 不是有效 URL: ${endpoint}`);
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error(`NUWAX_PC_WEB_S3_ENDPOINT 只支持 http/https: ${endpoint}`);
  }
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) {
    throw new Error(`NUWAX_PC_WEB_S3_BUCKET 不是有效 bucket 名: ${bucket}`);
  }
  if (
    !prefix ||
    prefix.split('/').some((part) => !part || part === '.' || part === '..') ||
    !/^[A-Za-z0-9._/-]+$/.test(prefix)
  ) {
    throw new Error(`NUWAX_PC_WEB_S3_PREFIX 不是有效对象前缀: ${prefix}`);
  }
  const configuredPublicBase = String(
    env.NUWAX_PC_WEB_S3_PUBLIC_BASE ?? '',
  ).trim();
  const publicBase = (
    configuredPublicBase || `${endpoint.replace(/\/+$/, '')}/${bucket}`
  ).replace(/\/+$/, '');
  try {
    new URL(publicBase);
  } catch {
    throw new Error(`NUWAX_PC_WEB_S3_PUBLIC_BASE 不是有效 URL: ${publicBase}`);
  }
  return Object.freeze({ endpoint, bucket, prefix, region, publicBase });
}

function buildAwsEnv(env) {
  const merged = {
    ...env,
    AWS_DEFAULT_REGION: env.AWS_DEFAULT_REGION || DEFAULT_PC_WEB_S3_REGION,
    AWS_PAGER: '',
  };
  if (!merged.AWS_ACCESS_KEY_ID && env.MINIO_ACCESS_KEY_ID) {
    merged.AWS_ACCESS_KEY_ID = env.MINIO_ACCESS_KEY_ID;
  }
  if (!merged.AWS_SECRET_ACCESS_KEY && env.MINIO_SECRET_ACCESS_KEY) {
    merged.AWS_SECRET_ACCESS_KEY = env.MINIO_SECRET_ACCESS_KEY;
  }
  return merged;
}

export async function runAwsCli(args, { env = process.env } = {}) {
  try {
    const { stdout } = await execFileAsync(
      'aws',
      [...args, '--no-cli-pager', '--output', 'json'],
      {
        env: buildAwsEnv(env),
        encoding: 'utf8',
        maxBuffer: 20 * 1024 * 1024,
      },
    );
    return { stdout: stdout ?? '' };
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error('未找到 aws CLI，请先安装并配置 AWS CLI');
    }
    const wrapped = new Error(
      `aws 命令失败 (${args.slice(0, 3).join(' ')}): ${String(
        error.stderr || error.message,
      ).trim()}`,
    );
    wrapped.stdout = error.stdout;
    wrapped.stderr = error.stderr;
    wrapped.code = error.code;
    throw wrapped;
  }
}

function isMissingObject(error) {
  return /NoSuchKey|NoSuchBucket|Not Found|\(404\)|The specified key does not exist|StatusCode:\s*404/i.test(
    `${error?.stderr ?? ''}\n${error?.message ?? ''}`,
  );
}

function s3BaseArgs(config) {
  return ['--endpoint-url', config.endpoint, '--region', config.region];
}

async function headObject({ config, bucket, key, runAws }) {
  try {
    const { stdout } = await runAws([
      's3api',
      'head-object',
      '--bucket',
      bucket,
      '--key',
      key,
      ...s3BaseArgs(config),
    ]);
    return JSON.parse(String(stdout || '{}'));
  } catch (error) {
    if (isMissingObject(error)) return null;
    throw error;
  }
}

async function getObjectBytes({
  config,
  bucket,
  key,
  runAws,
  temporaryDirectory = os.tmpdir(),
}) {
  fs.mkdirSync(temporaryDirectory, { recursive: true });
  const temporary = path.join(
    temporaryDirectory,
    `pc-web-artifact-get-${randomUUID()}`,
  );
  try {
    await runAws([
      's3api',
      'get-object',
      '--bucket',
      bucket,
      '--key',
      key,
      temporary,
      ...s3BaseArgs(config),
    ]);
    return fs.readFileSync(temporary);
  } catch (error) {
    if (isMissingObject(error)) return null;
    throw error;
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function expectedBase64Sha256(hex) {
  return Buffer.from(hex, 'hex').toString('base64');
}

function remoteChecksum(head) {
  return typeof head.ChecksumSHA256 === 'string'
    ? head.ChecksumSHA256.replace(/^"|"$/g, '')
    : '';
}

async function remoteObjectMatches({
  config,
  bucket,
  key,
  size,
  sha256: expected,
  runAws,
  temporaryDirectory,
}) {
  const head = await headObject({ config, bucket, key, runAws });
  if (!head) return { exists: false, matches: false };
  if (Number(head.ContentLength) !== size)
    return { exists: true, matches: false };
  const checksum = remoteChecksum(head);
  if (checksum) {
    return {
      exists: true,
      matches: checksum === expectedBase64Sha256(expected),
    };
  }
  const bytes = await getObjectBytes({
    config,
    bucket,
    key,
    runAws,
    temporaryDirectory,
  });
  return {
    exists: bytes !== null,
    matches: bytes !== null && sha256(bytes) === expected,
  };
}

async function putFileAndVerify({
  config,
  bucket,
  key,
  filePath,
  size,
  sha256: expected,
  contentType,
  cacheControl,
  runAws,
  temporaryDirectory,
}) {
  await runAws([
    's3api',
    'put-object',
    '--bucket',
    bucket,
    '--key',
    key,
    '--body',
    filePath,
    '--checksum-algorithm',
    'SHA256',
    '--content-type',
    contentType,
    '--cache-control',
    cacheControl,
    ...s3BaseArgs(config),
  ]);

  const head = await headObject({ config, bucket, key, runAws });
  if (!head) throw new Error(`上传后无法读取对象: s3://${bucket}/${key}`);
  if (Number(head.ContentLength) !== size) {
    throw new Error(`上传后对象大小不一致: s3://${bucket}/${key}`);
  }
  const checksum = remoteChecksum(head);
  if (checksum) {
    if (checksum !== expectedBase64Sha256(expected)) {
      throw new Error(`上传后 SHA-256 不一致: s3://${bucket}/${key}`);
    }
    return;
  }
  // 兼容不返回校验值的存储端：回读完整对象核对。
  const bytes = await getObjectBytes({
    config,
    bucket,
    key,
    runAws,
    temporaryDirectory,
  });
  if (bytes === null || sha256(bytes) !== expected) {
    throw new Error(`上传后回读校验失败: s3://${bucket}/${key}`);
  }
}

async function putBufferAndVerify({
  config,
  bucket,
  key,
  bytes,
  contentType,
  cacheControl,
  runAws,
  temporaryDirectory,
}) {
  fs.mkdirSync(temporaryDirectory, { recursive: true });
  const temporary = path.join(
    temporaryDirectory,
    `pc-web-artifact-put-${randomUUID()}`,
  );
  try {
    fs.writeFileSync(temporary, bytes);
    await putFileAndVerify({
      config,
      bucket,
      key,
      filePath: temporary,
      size: bytes.length,
      sha256: sha256(bytes),
      contentType,
      cacheControl,
      runAws,
      temporaryDirectory,
    });
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function buildLatestDocument(artifact, zipKey, now, publicBase) {
  return {
    schemaVersion: 1,
    updatedAt: now.toISOString(),
    latest: {
      buildId: artifact.buildId,
      commit: artifact.commit,
      branch: artifact.branch,
      dirty: artifact.dirty,
      version: artifact.versionInfo,
      zip: {
        key: zipKey,
        url: `${publicBase}/${zipKey}`,
        size: artifact.size,
        sha256: artifact.sha256,
      },
    },
  };
}

/**
 * 上传顺序固定：不可变 zip → 回读校验 → latest.json。
 * 远端同一 Build 内容一致则复用，内容不同则拒绝覆盖。
 */
export async function publishArtifact({
  artifact,
  config = resolveS3Config(),
  dryRun = false,
  runAws = runAwsCli,
  now = new Date(),
  temporaryDirectory = os.tmpdir(),
  log = () => {},
} = {}) {
  const { buildId, branch } = artifact;
  const zipKey = `${config.prefix}/builds/${buildId}/${artifact.zipName}`;
  const latestKey = `${config.prefix}/latest.json`;
  const latest = buildLatestDocument(artifact, zipKey, now, config.publicBase);
  const latestBytes = Buffer.from(`${JSON.stringify(latest, null, 2)}\n`);
  const uploads = [
    {
      key: zipKey,
      size: artifact.size,
      sha256: artifact.sha256,
      contentType: 'application/zip',
      cacheControl: 'public, max-age=31536000, immutable',
    },
    {
      key: latestKey,
      size: latestBytes.length,
      sha256: sha256(latestBytes),
      contentType: 'application/json; charset=utf-8',
      cacheControl: 'no-store, no-cache, must-revalidate, max-age=0',
    },
  ];

  if (dryRun) {
    return { dryRun: true, uploads, latest, config };
  }

  log(`[pc-web-artifact:publish] 目标 s3://${config.bucket}/${config.prefix}/`);
  for (const upload of uploads) {
    log(`  - ${upload.key} (${upload.size} bytes)`);
  }

  const common = {
    config,
    bucket: config.bucket,
    runAws,
    temporaryDirectory,
  };

  const existingZip = await remoteObjectMatches({
    ...common,
    key: zipKey,
    size: artifact.size,
    sha256: artifact.sha256,
  });
  if (existingZip.exists && !existingZip.matches) {
    throw new Error(
      `Build ${buildId} 的 zip 已存在但内容不同，拒绝覆盖: s3://${config.bucket}/${zipKey}`,
    );
  }
  if (existingZip.exists) {
    log(`[pc-web-artifact:publish] 复用已存在的 Build ${buildId}`);
  } else {
    log(`[pc-web-artifact:publish] 上传 ${zipKey}`);
    await putFileAndVerify({
      ...common,
      key: zipKey,
      filePath: artifact.zipPath,
      size: artifact.size,
      sha256: artifact.sha256,
      contentType: 'application/zip',
      cacheControl: 'public, max-age=31536000, immutable',
    });
  }

  const oldLatest = await getObjectBytes({ ...common, key: latestKey });
  try {
    log(`[pc-web-artifact:publish] 最后上传 ${latestKey}`);
    await putBufferAndVerify({
      ...common,
      key: latestKey,
      bytes: latestBytes,
      contentType: 'application/json; charset=utf-8',
      cacheControl: 'no-store, no-cache, must-revalidate, max-age=0',
    });
  } catch (error) {
    // 只在自己刚写入的内容仍留在远端时恢复旧指针，避免覆盖并发发布的新指针。
    if (oldLatest) {
      try {
        const current = await getObjectBytes({
          ...common,
          key: latestKey,
        });
        if (current !== null && sha256(current) === sha256(latestBytes)) {
          await putBufferAndVerify({
            ...common,
            key: latestKey,
            bytes: oldLatest,
            contentType: 'application/json; charset=utf-8',
            cacheControl: 'no-store, no-cache, must-revalidate, max-age=0',
          });
          log('[pc-web-artifact:publish] latest.json 更新失败，已恢复旧指针');
        }
      } catch (restoreError) {
        log(
          `[pc-web-artifact:publish] 恢复旧 latest.json 失败: ${restoreError.message}`,
        );
      }
    }
    throw error;
  }

  log(`[pc-web-artifact:publish] 完成，最新 Build: ${buildId} (${branch})`);
  return { dryRun: false, uploads, latest, config };
}
