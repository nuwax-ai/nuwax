import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createArtifact,
  sha256File,
} from '../scripts/pc-web-artifact/artifact.mjs';
import { downloadLatest } from '../scripts/pc-web-artifact/download.mjs';
import { parsePublishArguments } from '../scripts/pc-web-artifact/publish.mjs';
import {
  publishArtifact,
  resolveS3Config,
} from '../scripts/pc-web-artifact/s3.mjs';
import { resolveLatestTestDist } from '../scripts/pc-web-artifact/dist-source.mjs';

const OBJECT_PREFIX = 'nuwax-frontend/';
const latestKey = `${OBJECT_PREFIX}latest.json`;

function createRepository(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nuwax-pc-web-artifact-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (args) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: '/dev/null',
        LC_ALL: 'C',
      },
    }).trim();
  git(['init', '-b', 'main']);
  git(['config', 'user.name', 'Dist Fixture']);
  git(['config', 'user.email', 'fixture@example.invalid']);
  git(['config', 'core.hooksPath', '/dev/null']);
  fs.writeFileSync(path.join(root, '.gitignore'), 'dist/\n');
  fs.writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({ name: 'fixture-web', version: '9.8.7' }),
  );
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'src/app.txt'), 'first version\n');
  git(['add', '.']);
  git(['-c', 'commit.gpgsign=false', 'commit', '-m', 'fixture']);
  const commit = git(['rev-parse', 'HEAD']);
  const dist = path.join(root, 'dist');
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
  fs.writeFileSync(
    path.join(dist, 'index.html'),
    '<!doctype html><div>你好</div>\n',
  );
  fs.writeFileSync(path.join(dist, 'assets/app.js'), 'console.log(42);\n');
  fs.mkdirSync(path.join(dist, 'm'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'm/index.html'), '<div>mobile h5</div>\n');
  fs.writeFileSync(path.join(dist, '.DS_Store'), 'skip me');
  fs.writeFileSync(
    path.join(dist, 'version.json'),
    `${JSON.stringify(
      {
        name: 'fixture-web',
        version: '9.8.7',
        gitHash: commit.slice(0, 7),
        buildAt: '2026-12-28T00:00:00.000Z',
      },
      null,
      2,
    )}\n`,
  );
  return { root, commit, git, dist };
}

function fakeAws() {
  const objects = new Map();
  const operations = [];
  let failOperation = null;

  const runAws = async (args) => {
    const operation = args[1];
    const flags = {};
    const positionals = [];
    for (let index = 2; index < args.length; index += 1) {
      const token = args[index];
      if (token.startsWith('--')) {
        flags[token.slice(2)] = args[index + 1];
        index += 1;
      } else {
        positionals.push(token);
      }
    }
    const key = flags.key;
    operations.push({ operation, key });
    if (operation === 'put-object') {
      if (failOperation?.(operation, key, flags)) {
        throw new Error(`simulated failure on ${operation} ${key}`);
      }
      objects.set(key, fs.readFileSync(flags.body));
      return { stdout: '{}' };
    }
    if (operation === 'head-object') {
      const bytes = objects.get(key);
      if (!bytes) {
        const error = new Error('Not Found');
        error.stderr =
          'An error occurred (404) when calling the HeadObject operation: Not Found';
        throw error;
      }
      return {
        stdout: JSON.stringify({
          ContentLength: bytes.length,
          ChecksumSHA256: createHash('sha256').update(bytes).digest('base64'),
        }),
      };
    }
    if (operation === 'get-object') {
      const bytes = objects.get(key);
      if (!bytes) {
        const error = new Error('The specified key does not exist.');
        error.stderr =
          'An error occurred (NoSuchKey) when calling the GetObject operation';
        throw error;
      }
      fs.writeFileSync(positionals.at(-1), bytes);
      return { stdout: '{}' };
    }
    throw new Error(`unexpected operation ${operation}`);
  };

  return {
    objects,
    operations,
    runAws,
    setFailure(callback) {
      failOperation = callback;
    },
  };
}

test('zip 根目录是 dist 内容，不含 .DS_Store，且相同 dist 产物字节一致', (t) => {
  const fixture = createRepository(t);
  const first = createArtifact({
    root: fixture.root,
    outDir: path.join(fixture.root, 'out-a'),
  });
  const second = createArtifact({
    root: fixture.root,
    outDir: path.join(fixture.root, 'out-b'),
  });

  assert.equal(first.buildId, fixture.commit.slice(0, 12));
  assert.equal(first.commit, fixture.commit);
  assert.equal(first.appVersion, '9.8.7');
  assert.equal(first.branch, 'main');
  assert.equal(first.dirty, false);
  assert.equal(
    first.zipName,
    `nuwax-pc-web-${fixture.commit.slice(0, 12)}.zip`,
  );
  assert.equal(sha256File(first.zipPath), sha256File(second.zipPath));
  assert.equal(first.sha256, sha256File(first.zipPath));

  const entries = execFileSync('unzip', ['-Z1', first.zipPath], {
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
    .sort();
  assert.deepEqual(entries, [
    'assets/app.js',
    'index.html',
    'm/index.html',
    'version.json',
  ]);
  assert.equal(
    execFileSync('unzip', ['-t', first.zipPath], {
      encoding: 'utf8',
    }).includes('No errors'),
    true,
  );

  const extracted = path.join(fixture.root, 'extracted');
  fs.mkdirSync(extracted);
  execFileSync('unzip', ['-q', first.zipPath, '-d', extracted]);
  assert.equal(
    fs.readFileSync(path.join(extracted, 'index.html'), 'utf8'),
    fs.readFileSync(path.join(fixture.dist, 'index.html'), 'utf8'),
  );
  assert.equal(fs.existsSync(path.join(extracted, '.DS_Store')), false);
});

test('缺少 dist/m 移动端 H5 产物时拒绝打包', (t) => {
  const fixture = createRepository(t);
  fs.rmSync(path.join(fixture.dist, 'm'), { recursive: true, force: true });
  assert.throws(
    () =>
      createArtifact({
        root: fixture.root,
        outDir: path.join(fixture.root, 'out'),
      }),
    /dist\/m\/index\.html 不存在或为空/,
  );
});

test('来源不匹配和 detached HEAD 阻断，工作区脏只记录标记', (t) => {
  const stale = createRepository(t);
  fs.writeFileSync(
    path.join(stale.dist, 'version.json'),
    `${JSON.stringify({ version: '9.8.7', gitHash: '0000000' })}\n`,
  );
  assert.throws(
    () =>
      createArtifact({
        root: stale.root,
        outDir: path.join(stale.root, 'out'),
      }),
    /与当前分支 HEAD/,
  );

  const dirty = createRepository(t);
  fs.writeFileSync(
    path.join(dirty.root, 'src/app.txt'),
    'changed but not committed\n',
  );
  const artifact = createArtifact({
    root: dirty.root,
    outDir: path.join(dirty.root, 'out'),
  });
  assert.equal(artifact.dirty, true);
  assert.ok(fs.existsSync(artifact.zipPath));

  const detached = createRepository(t);
  detached.git(['checkout', '--detach']);
  assert.throws(
    () =>
      createArtifact({
        root: detached.root,
        outDir: path.join(detached.root, 'out'),
      }),
    /detached HEAD/,
  );
});

function publishTestBranch(fixture, sourceCommit) {
  const version = JSON.parse(
    fs.readFileSync(path.join(fixture.dist, 'version.json'), 'utf8'),
  );
  fs.writeFileSync(
    path.join(fixture.dist, 'version.json'),
    `${JSON.stringify({ ...version, gitHash: sourceCommit.slice(0, 12) }, null, 2)}\n`,
  );
  fixture.git(['checkout', '-b', 'test']);
  fixture.git(['add', '-f', 'dist']);
  fixture.git([
    '-c',
    'commit.gpgsign=false',
    'commit',
    '--no-verify',
    '-m',
    `chore(deploy): build test from main@${sourceCommit.slice(0, 9)}`,
  ]);
}

test('默认只要存在 test 分支就提取 dist，不校验是否比当前分支更新', (t) => {
  const fixture = createRepository(t);
  assert.throws(
    () => resolveLatestTestDist(fixture.root, { env: {} }),
    /未找到 test 分支/,
  );

  publishTestBranch(fixture, fixture.commit);
  fixture.git(['checkout', 'main']);
  fs.rmSync(fixture.dist, { recursive: true, force: true });
  const resolved = resolveLatestTestDist(fixture.root, { env: {} });
  try {
    assert.equal(resolved.commit, fixture.commit);
    assert.equal(resolved.branch, 'main');
    assert.equal(resolved.dirty, false);
    assert.match(resolved.testCommit, /^[0-9a-f]{40}$/);
    assert.match(resolved.testCommitAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(
      fs.readFileSync(path.join(resolved.distDir, 'index.html'), 'utf8'),
      '<!doctype html><div>你好</div>\n',
    );
    assert.equal(
      fs.readFileSync(path.join(resolved.distDir, 'm/index.html'), 'utf8'),
      '<div>mobile h5</div>\n',
    );
  } finally {
    resolved.cleanup();
  }

  // test 产物来自比当前分支更新的提交时也允许发布。
  fixture.git(['checkout', '-b', 'ahead']);
  fs.writeFileSync(path.join(fixture.root, 'src/app.txt'), 'newer\n');
  fixture.git(['add', '.']);
  fixture.git(['-c', 'commit.gpgsign=false', 'commit', '-m', 'newer']);
  const newer = fixture.git(['rev-parse', 'HEAD']);
  fixture.git(['checkout', '-B', 'test']);
  fs.mkdirSync(fixture.dist, { recursive: true });
  fs.writeFileSync(
    path.join(fixture.dist, 'index.html'),
    '<!doctype html><div>newer</div>\n',
  );
  fs.mkdirSync(path.join(fixture.dist, 'm'), { recursive: true });
  fs.writeFileSync(path.join(fixture.dist, 'm/index.html'), 'newer m\n');
  fs.writeFileSync(
    path.join(fixture.dist, 'version.json'),
    `${JSON.stringify({ name: 'fixture-web', version: '9.8.7', gitHash: newer.slice(0, 12) }, null, 2)}\n`,
  );
  fixture.git(['add', '-f', 'dist']);
  fixture.git([
    '-c',
    'commit.gpgsign=false',
    'commit',
    '--no-verify',
    '-m',
    `chore(deploy): build test from main@${newer.slice(0, 9)}`,
  ]);
  fixture.git(['checkout', 'main']);
  const newerDist = resolveLatestTestDist(fixture.root, { env: {} });
  try {
    assert.equal(newerDist.commit, newer);
    assert.equal(
      fs.readFileSync(path.join(newerDist.distDir, 'm/index.html'), 'utf8'),
      'newer m\n',
    );
  } finally {
    newerDist.cleanup();
  }
});

test('origin 指向内网 GitLab 时直接从 origin 拉取最新 test', (t) => {
  const fixture = createRepository(t);
  publishTestBranch(fixture, fixture.commit);
  const remote = path.join(fixture.root, 'origin.git');
  execFileSync('git', ['init', '--bare', remote], {
    encoding: 'utf8',
    stdio: 'pipe',
  });
  fixture.git(['remote', 'add', 'origin', remote]);
  fixture.git(['push', 'origin', 'refs/heads/test:refs/heads/test']);
  fixture.git(['checkout', 'main']);
  fixture.git(['branch', '-D', 'test']);
  fs.rmSync(fixture.dist, { recursive: true, force: true });

  const resolved = resolveLatestTestDist(fixture.root, { env: {} });
  try {
    assert.equal(resolved.testRef, 'refs/remotes/origin/test');
    assert.equal(resolved.commit, fixture.commit);
    assert.equal(resolved.branch, 'main');
    assert.equal(
      fs.readFileSync(path.join(resolved.distDir, 'm/index.html'), 'utf8'),
      '<div>mobile h5</div>\n',
    );
  } finally {
    resolved.cleanup();
  }
});

test('S3 默认配置复用 nuwax-packages 并隔离到 nuwax-frontend 前缀', () => {
  const config = resolveS3Config({});
  assert.equal(config.endpoint, 'https://s3.nuwax.com:9443');
  assert.equal(config.bucket, 'nuwax-packages');
  assert.equal(config.prefix, 'nuwax-frontend');
  assert.equal(config.region, 'us-east-1');
  assert.equal(config.publicBase, 'https://s3.nuwax.com:9443/nuwax-packages');
  const overridden = resolveS3Config({
    NUWAX_PC_WEB_S3_ENDPOINT: 'http://127.0.0.1:9000',
    NUWAX_PC_WEB_S3_BUCKET: 'local-bucket',
    NUWAX_PC_WEB_S3_PREFIX: 'custom/prefix',
  });
  assert.equal(overridden.endpoint, 'http://127.0.0.1:9000');
  assert.equal(overridden.bucket, 'local-bucket');
  assert.equal(overridden.prefix, 'custom/prefix');
});

test('publish 先上传版本包，最后才上传全局 latest.json', async (t) => {
  const fixture = createRepository(t);
  const artifact = createArtifact({
    root: fixture.root,
    outDir: path.join(fixture.root, 'out'),
  });
  const fake = fakeAws();
  const config = resolveS3Config({});
  const result = await publishArtifact({
    artifact,
    config,
    runAws: fake.runAws,
    now: new Date('2026-12-28T12:00:00.000Z'),
    temporaryDirectory: path.join(fixture.root, 'tmp'),
  });

  const { buildId } = artifact;
  const zipKey = `${OBJECT_PREFIX}builds/${buildId}/nuwax-pc-web-${buildId}.zip`;
  assert.deepEqual([...fake.objects.keys()].sort(), [zipKey, latestKey].sort());

  const latest = JSON.parse(fake.objects.get(latestKey).toString('utf8'));
  assert.equal(latest.latest.buildId, buildId);
  assert.equal(latest.latest.branch, 'main');
  assert.equal(latest.latest.dirty, false);
  assert.deepEqual(latest.latest.version, artifact.versionInfo);
  assert.deepEqual(latest.latest.version, {
    name: 'fixture-web',
    version: '9.8.7',
    gitHash: fixture.commit.slice(0, 7),
    buildAt: '2026-12-28T00:00:00.000Z',
  });
  assert.equal(latest.latest.appVersion, undefined);
  assert.equal(latest.latest.zip.key, zipKey);
  assert.equal(
    latest.latest.zip.url,
    `https://s3.nuwax.com:9443/nuwax-packages/${zipKey}`,
  );
  assert.equal(latest.latest.zip.sha256, artifact.sha256);
  assert.equal(latest.latest.manifest, undefined);
  assert.equal(result.dryRun, false);

  const puts = fake.operations
    .map((entry, index) => ({ ...entry, index }))
    .filter((entry) => entry.operation === 'put-object');
  const zipPut = puts.find((entry) => entry.key === zipKey);
  const latestPut = puts.find((entry) => entry.key === latestKey);
  assert.ok(zipPut.index < latestPut.index);
});

test('同 Build 幂等复用；内容变化拒绝覆盖；上传失败不写 latest', async (t) => {
  const fixture = createRepository(t);
  const config = resolveS3Config({});
  const temporaryDirectory = path.join(fixture.root, 'tmp');
  const artifact = createArtifact({
    root: fixture.root,
    outDir: path.join(fixture.root, 'out-1'),
  });
  const fake = fakeAws();
  await publishArtifact({
    artifact,
    config,
    runAws: fake.runAws,
    now: new Date('2026-12-28T12:00:00.000Z'),
    temporaryDirectory,
  });
  const { buildId } = artifact;
  const zipKey = `${OBJECT_PREFIX}builds/${buildId}/nuwax-pc-web-${buildId}.zip`;
  const countPuts = (key) =>
    fake.operations.filter(
      (entry) => entry.operation === 'put-object' && entry.key === key,
    ).length;
  const zipPuts = countPuts(zipKey);
  const firstLatest = fake.objects.get(latestKey);

  await publishArtifact({
    artifact,
    config,
    runAws: fake.runAws,
    now: new Date('2026-12-28T12:05:00.000Z'),
    temporaryDirectory,
  });
  assert.equal(countPuts(zipKey), zipPuts);
  assert.notDeepEqual(fake.objects.get(latestKey), firstLatest);

  fs.writeFileSync(
    path.join(fixture.dist, 'index.html'),
    '<!doctype html><div>changed</div>\n',
  );
  const changed = createArtifact({
    root: fixture.root,
    outDir: path.join(fixture.root, 'out-2'),
  });
  assert.equal(changed.buildId, buildId);
  assert.notEqual(changed.sha256, artifact.sha256);
  const beforeRejectLatest = fake.objects.get(latestKey);
  await assert.rejects(
    publishArtifact({
      artifact: changed,
      config,
      runAws: fake.runAws,
      temporaryDirectory,
    }),
    /拒绝覆盖/,
  );
  assert.deepEqual(fake.objects.get(latestKey), beforeRejectLatest);

  const failingFake = fakeAws();
  failingFake.setFailure(
    (operation, key) => operation === 'put-object' && key.endsWith('.zip'),
  );
  await assert.rejects(
    publishArtifact({
      artifact,
      config,
      runAws: failingFake.runAws,
      temporaryDirectory,
    }),
    /simulated failure/,
  );
  assert.equal(failingFake.objects.has(latestKey), false);
});

test('latest.json 写后校验失败时恢复旧指针', async (t) => {
  const fixture = createRepository(t);
  const config = resolveS3Config({});
  const temporaryDirectory = path.join(fixture.root, 'tmp');
  const first = createArtifact({
    root: fixture.root,
    outDir: path.join(fixture.root, 'out-1'),
  });
  const fake = fakeAws();
  await publishArtifact({
    artifact: first,
    config,
    runAws: fake.runAws,
    now: new Date('2026-12-28T12:00:00.000Z'),
    temporaryDirectory,
  });
  const oldLatest = fake.objects.get(latestKey);

  fs.writeFileSync(path.join(fixture.root, 'src/app.txt'), 'second commit\n');
  fixture.git(['add', '.']);
  fixture.git(['-c', 'commit.gpgsign=false', 'commit', '-m', 'second']);
  const commit = fixture.git(['rev-parse', 'HEAD']);
  fs.writeFileSync(
    path.join(fixture.dist, 'version.json'),
    `${JSON.stringify(
      {
        name: 'fixture-web',
        version: '9.8.7',
        gitHash: commit.slice(0, 7),
        buildAt: '2026-12-28T01:00:00.000Z',
      },
      null,
      2,
    )}\n`,
  );
  fs.writeFileSync(
    path.join(fixture.dist, 'index.html'),
    '<div>second</div>\n',
  );
  const second = createArtifact({
    root: fixture.root,
    outDir: path.join(fixture.root, 'out-2'),
  });

  let armed = false;
  let failed = false;
  const runAws = async (args) => {
    const operation = args[1];
    const key = args[args.indexOf('--key') + 1];
    if (operation === 'put-object' && key === latestKey) armed = true;
    if (armed && !failed && operation === 'head-object' && key === latestKey) {
      failed = true;
      throw new Error('simulated latest verify failure');
    }
    return fake.runAws(args);
  };

  await assert.rejects(
    publishArtifact({
      artifact: second,
      config,
      runAws,
      now: new Date('2026-12-28T13:00:00.000Z'),
      temporaryDirectory,
    }),
    /simulated latest verify failure/,
  );
  assert.equal(failed, true);
  assert.deepEqual(fake.objects.get(latestKey), oldLatest);
  assert.equal(
    JSON.parse(fake.objects.get(latestKey).toString('utf8')).latest.buildId,
    first.buildId,
  );
  assert.ok(
    fake.objects.has(
      `${OBJECT_PREFIX}builds/${second.buildId}/nuwax-pc-web-${second.buildId}.zip`,
    ),
  );
});

test('publish --dry-run 不访问 S3，只返回上传计划', async (t) => {
  const fixture = createRepository(t);
  const artifact = createArtifact({
    root: fixture.root,
    outDir: path.join(fixture.root, 'out'),
  });
  let called = false;
  const result = await publishArtifact({
    artifact,
    dryRun: true,
    runAws: async () => {
      called = true;
      throw new Error('should not be called');
    },
    now: new Date('2026-12-28T12:00:00.000Z'),
  });
  assert.equal(called, false);
  assert.equal(result.dryRun, true);
  assert.equal(result.uploads.length, 2);
  assert.equal(result.latest.latest.buildId, artifact.buildId);
  assert.equal(fs.existsSync(path.join(artifact.outDir, 'latest.json')), false);
});

test('使用方无需 S3 登录，按 latest.json 下载并校验 zip', async (t) => {
  const fixture = createRepository(t);
  const artifact = createArtifact({
    root: fixture.root,
    outDir: path.join(fixture.root, 'out'),
  });
  const zipBytes = fs.readFileSync(artifact.zipPath);
  const zipKey = `${OBJECT_PREFIX}builds/${artifact.buildId}/${artifact.zipName}`;
  const zipUrl = `https://example.invalid/nuwax-packages/${zipKey}`;
  const latestUrl =
    'https://example.invalid/nuwax-packages/nuwax-frontend/latest.json';
  const latest = {
    schemaVersion: 1,
    updatedAt: '2026-12-28T12:00:00.000Z',
    latest: {
      buildId: artifact.buildId,
      commit: artifact.commit,
      branch: artifact.branch,
      version: artifact.versionInfo,
      zip: {
        key: zipKey,
        url: zipUrl,
        size: zipBytes.length,
        sha256: artifact.sha256,
      },
    },
  };
  let authorizationSeen = false;
  const fetchImpl = async (url, options) => {
    if (options?.headers?.authorization) authorizationSeen = true;
    if (url === latestUrl) {
      return new Response(JSON.stringify(latest), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url === zipUrl) {
      return new Response(zipBytes, {
        status: 200,
        headers: { 'content-type': 'application/zip' },
      });
    }
    return new Response('missing', { status: 404 });
  };
  const outDir = path.join(fixture.root, 'downloads');
  const result = await downloadLatest({
    latestUrl,
    outDir,
    fetchImpl,
  });
  assert.equal(authorizationSeen, false);
  assert.equal(result.buildId, artifact.buildId);
  assert.equal(result.path, path.join(outDir, artifact.zipName));
  assert.deepEqual(fs.readFileSync(result.path), zipBytes);
});

test('下载文件校验失败时不保留目标 zip', async (t) => {
  const fixture = createRepository(t);
  const artifact = createArtifact({
    root: fixture.root,
    outDir: path.join(fixture.root, 'out'),
  });
  const zipBytes = fs.readFileSync(artifact.zipPath);
  const zipKey = `${OBJECT_PREFIX}builds/${artifact.buildId}/${artifact.zipName}`;
  const latestUrl = 'https://example.invalid/latest.json';
  const document = {
    latest: {
      buildId: artifact.buildId,
      zip: {
        key: zipKey,
        url: `https://example.invalid/${zipKey}`,
        size: zipBytes.length,
        sha256: '0'.repeat(64),
      },
    },
  };
  const fetchImpl = async (url) =>
    url === latestUrl
      ? new Response(JSON.stringify(document), { status: 200 })
      : new Response(zipBytes, { status: 200 });
  const outDir = path.join(fixture.root, 'downloads');
  await assert.rejects(
    downloadLatest({ latestUrl, outDir, fetchImpl }),
    /SHA-256 不一致/,
  );
  assert.equal(fs.existsSync(path.join(outDir, artifact.zipName)), false);
  assert.deepEqual(fs.readdirSync(outDir), []);
});

test('CLI 默认不构建，--build 才从零构建，同时接受 -- 分隔符', () => {
  assert.deepEqual(parsePublishArguments(['--no-s3']), {
    help: false,
    build: false,
    noS3: true,
    dryRun: false,
  });
  assert.deepEqual(parsePublishArguments(['--', '--no-s3']), {
    help: false,
    build: false,
    noS3: true,
    dryRun: false,
  });
  assert.equal(parsePublishArguments([]).build, false);
  assert.equal(parsePublishArguments(['--build']).build, true);
  assert.equal(parsePublishArguments(['--no-build']).build, false);
  assert.equal(parsePublishArguments(['--help']).help, true);
  assert.throws(() => parsePublishArguments(['publish']), /未知参数/);
  assert.throws(
    () => parsePublishArguments(['--build', '--no-build']),
    /不能与 --no-build 同时使用/,
  );
  assert.throws(
    () => parsePublishArguments(['--no-s3', '--dry-run']),
    /不能与 --dry-run/,
  );
});
