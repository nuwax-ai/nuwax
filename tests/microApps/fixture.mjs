import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runCommand } from '../../scripts/sync-micro-apps.mjs';

export function runFixtureCommand(command, args, options = {}) {
  const env = { ...(options.env ?? process.env) };
  // cwd 不能隔离 GIT_DIR / GIT_INDEX_FILE 等重定向；测试也不读取用户 Git 配置。
  for (const key of Object.keys(env))
    if (key.startsWith('GIT_')) delete env[key];
  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_TERMINAL_PROMPT: '0',
    LC_ALL: 'C',
  });
  return runCommand(command, args, { ...options, env });
}

// 测试建仓时随命令传入身份与本地选项，避免每个临时仓库反复启动 git config。
export const git = (cwd, args) =>
  runFixtureCommand(
    'git',
    [
      '-c',
      'user.name=Micro App Fixture',
      '-c',
      'user.email=fixture@example.invalid',
      '-c',
      'commit.gpgsign=false',
      '-c',
      'core.hooksPath=/dev/null',
      ...args,
    ],
    { cwd, capture: true },
  );

export async function createMicroAppFixture(
  t,
  { projectDir = '', ownWorkspace = false } = {},
) {
  const temporary = await fs.mkdtemp(
    path.join(os.tmpdir(), 'micro-app-build-'),
  );
  t.after(() => fs.rm(temporary, { recursive: true, force: true }));
  const upstream = path.join(temporary, 'upstream');
  const root = path.join(temporary, 'host');
  await fs.mkdir(upstream);
  await fs.mkdir(root);
  await git(upstream, ['init', '-b', 'main']);
  const project = path.join(upstream, projectDir);
  await fs.mkdir(project, { recursive: true });
  await fs.writeFile(path.join(project, 'source.txt'), 'fixed main\n');
  await fs.writeFile(
    path.join(project, 'pnpm-lock.yaml'),
    "lockfileVersion: '9.0'\n",
  );
  await fs.writeFile(
    path.join(project, 'package.json'),
    '{"scripts":{"build":"fixture"}}\n',
  );
  if (ownWorkspace)
    await fs.writeFile(
      path.join(project, 'pnpm-workspace.yaml'),
      "packages:\n  - '.'\n",
    );
  await git(upstream, ['add', '.']);
  await git(upstream, ['commit', '-m', 'fixture']);
  const pin = await git(upstream, ['rev-parse', 'HEAD']);
  await git(root, ['init', '-b', 'fixture']);
  await git(root, [
    '-c',
    'protocol.file.allow=always',
    'submodule',
    'add',
    '-b',
    'main',
    upstream,
    'submodules/child',
  ]);
  const adapterRoot = path.join(root, 'micro-frontends/fixture');
  await fs.mkdir(path.join(adapterRoot, 'overlay'), { recursive: true });
  const patchPath = projectDir ? `${projectDir}/source.txt` : 'source.txt';
  await fs.writeFile(
    path.join(adapterRoot, 'adapter.patch'),
    `diff --git a/${patchPath} b/${patchPath}\n--- a/${patchPath}\n+++ b/${patchPath}\n@@ -1 +1 @@\n-fixed main\n+adapted fixed main\n`,
  );
  await fs.writeFile(
    path.join(adapterRoot, 'overlay/marker.txt'),
    'adapter overlay\n',
  );
  const adapter = {
    appName: 'nuwax-repo-web',
    sourceDir: 'submodules/child',
    branch: 'main',
    pin,
    patch: 'adapter.patch',
    overlay: 'overlay',
    entry: '/micro-apps/repo/index.html',
    assetBase: '/micro-apps/repo/',
    businessBase: '/repo',
    ...(projectDir ? { projectDir } : {}),
  };
  await fs.writeFile(
    path.join(adapterRoot, 'adapter.json'),
    JSON.stringify(adapter),
  );
  await fs.writeFile(
    path.join(root, 'micro-frontends/apps.json'),
    JSON.stringify([
      { id: 'repo', adapter: 'micro-frontends/fixture/adapter.json' },
    ]),
  );
  await fs.writeFile(
    path.join(root, 'package.json'),
    JSON.stringify({
      packageManager: 'pnpm@10.27.0',
      dependencies: { qiankun: '2.10.17-beta.0' },
      devDependencies: { '@tiny-codes/vite-plugin-qiankun': '2.4.0' },
    }),
  );
  const destination = path.join(root, 'public/micro-apps');
  return {
    root,
    upstream,
    pin,
    adapter,
    adapterRoot,
    destination,
    projectDir,
    source: path.join(root, 'submodules/child'),
  };
}
