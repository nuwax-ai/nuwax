import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);

export const fileProtocol = {
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'protocol.file.allow',
  GIT_CONFIG_VALUE_0: 'always',
};

export async function write(root, name, contents) {
  const file = path.join(root, name);
  if (contents === null) return fs.rm(file, { force: true, recursive: true });
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, contents);
}

// 只共享命令和建仓步骤。每次 init 都有独立的工作区、工具目录和两个本地裸仓库。
export function createDeployFixture({
  prefix,
  branch,
  mergeOnPull = false,
  defaults,
  excludeEnv,
  maxBuffer = 4 * 1024 * 1024,
}) {
  function run(cwd, command, args, extra = {}) {
    const env = { ...process.env };
    for (const key of Object.keys(env)) {
      if (/^(GIT_|DEPLOY_)/.test(key) || excludeEnv?.(key)) delete env[key];
    }
    return execute(command, args, {
      cwd,
      env: {
        ...env,
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_TERMINAL_PROMPT: '0',
        LC_ALL: 'C',
        ...defaults,
        ...extra,
      },
      timeout: 30_000,
      maxBuffer,
    });
  }

  async function git(cwd, ...args) {
    return (await run(cwd, 'git', args)).stdout.trim();
  }

  async function init(t) {
    const temporary = await fs.realpath(
      await fs.mkdtemp(path.join(os.tmpdir(), prefix)),
    );
    t.after(() => fs.rm(temporary, { recursive: true, force: true }));
    const root = path.join(temporary, 'source');
    const tools = path.join(temporary, 'tools');
    await fs.mkdir(root);
    await fs.mkdir(tools);
    await git(root, 'init', '-b', branch);
    // 一次追加固定的仓库级配置，保留 git init 探测出的文件系统设置。
    await fs.appendFile(
      path.join(root, '.git/config'),
      `[user]
  name = Deploy Fixture
  email = deploy@example.invalid
[commit]
  gpgsign = false
[core]
  hooksPath = /dev/null
` + (mergeOnPull ? '[pull]\n  rebase = false\n' : ''),
    );
    const remotes = {
      origin: path.join(temporary, 'origin.git'),
      gitlab: path.join(temporary, 'gitlab.git'),
    };
    return { temporary, root, tools, remotes };
  }

  async function seedRemotes(
    { root, remotes },
    branches,
    { push = branches, skipGitlabRemote = false } = {},
  ) {
    for (const name of branches) await git(root, 'branch', name);
    for (const [remote, bare] of Object.entries(remotes)) {
      await git(root, 'init', '--bare', bare);
      // 缺少 gitlab 配置时仍需有远端仓库，供脚本通过 GITLAB_REMOTE_URL 补配。
      if (remote === 'gitlab' && skipGitlabRemote) {
        await git(root, 'push', bare, ...push);
        continue;
      }
      await git(root, 'remote', 'add', remote, bare);
      // 按远端名 push 已更新本地跟踪引用，无需立即 fetch。
      await git(root, 'push', remote, ...push);
    }
  }

  function remoteHead({ root, remotes }, remote, name) {
    return git(
      root,
      '--git-dir',
      remotes[remote],
      'rev-parse',
      `refs/heads/${name}`,
    );
  }

  async function snapshot(root) {
    const index = path.resolve(
      root,
      await git(root, 'rev-parse', '--git-path', 'index'),
    );
    return {
      refs: await git(root, 'show-ref'),
      status: await git(root, 'status', '--porcelain'),
      branch: await git(root, 'branch', '--show-current'),
      index: (await fs.readFile(index)).toString('hex'),
    };
  }

  async function initUpstream({ temporary }, contents) {
    const upstream = path.join(temporary, 'micro-app');
    await fs.mkdir(upstream);
    await git(upstream, 'init', '-b', 'main');
    await fs.appendFile(
      path.join(upstream, '.git/config'),
      '[user]\n  name = Fixture\n  email = fixture@example.invalid\n',
    );
    await fs.writeFile(path.join(upstream, 'app.txt'), contents);
    await git(upstream, 'add', '.');
    await git(upstream, 'commit', '-m', 'v1');
    return upstream;
  }

  // 起始分支登记 v1，dev 前进到 v2。由各通道决定从哪个分支开始部署。
  async function setupDevSubmodule(state) {
    const { root } = state;
    const upstream = await initUpstream(state, 'v1\n');
    await fs.writeFile(path.join(upstream, 'app.txt'), 'v2\n');
    await git(upstream, 'commit', '-am', 'v2');
    const [v2, v1] = (await git(upstream, 'rev-list', 'main')).split('\n');
    const source = path.join(root, 'submodules/app');
    await run(
      root,
      'git',
      ['submodule', 'add', upstream, 'submodules/app'],
      fileProtocol,
    );
    await git(source, 'checkout', '-q', v1);
    await git(root, 'add', '.gitmodules', 'submodules/app');
    await git(root, 'commit', '-m', 'register app v1');
    await git(root, 'checkout', '-q', 'dev');
    await git(root, 'merge', '-q', branch);
    await git(source, 'checkout', '-q', v2);
    await git(root, 'add', 'submodules/app');
    await git(root, 'commit', '-m', 'dev moves app to v2');
    return v2;
  }

  return {
    run,
    git,
    init,
    seedRemotes,
    remoteHead,
    snapshot,
    initUpstream,
    setupDevSubmodule,
  };
}
