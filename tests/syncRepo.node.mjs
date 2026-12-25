import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const script = fileURLToPath(
  new URL('../scripts/sync_repo.sh', import.meta.url),
);
// 历史重写时从全部历史里去掉的三类路径
const removed = [
  'dist',
  'copilotkit-poc/node_modules',
  'public/converted/test.pptx',
];

// 每个场景使用独立的本地 bare 远端，不读取用户配置。远端历史重写用 git 底层命令模拟：
// 去掉被删路径、丢掉变空的提交，作者和时间原样保留，与真实重写同一套规则，不依赖 git-filter-repo。
function environment(extra = {}) {
  const base = { ...process.env };
  for (const key of Object.keys(base))
    if (key.startsWith('GIT_')) delete base[key];
  return {
    ...base,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_TERMINAL_PROMPT: '0',
    LC_ALL: 'C',
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'protocol.file.allow',
    GIT_CONFIG_VALUE_0: 'always',
    GIT_AUTHOR_NAME: 'Tester',
    GIT_AUTHOR_EMAIL: 'tester@example.com',
    GIT_COMMITTER_NAME: 'Tester',
    GIT_COMMITTER_EMAIL: 'tester@example.com',
    ...extra,
  };
}

async function run(cwd, command, args, extra = {}) {
  return execute(command, args, {
    cwd,
    env: environment(extra),
    timeout: 60_000,
    maxBuffer: 8 * 1024 * 1024,
  });
}

// 需要从标准输入喂内容的 git 命令；失败时把 git 的报错带出来
function runInput(cwd, args, input, extra = {}) {
  try {
    return execFileSync('git', args, {
      cwd,
      env: environment(extra),
      input,
      encoding: 'utf8',
    }).trim();
  } catch (error) {
    throw new Error(`git ${args.join(' ')} 失败：${error.stderr}`);
  }
}

async function git(cwd, args, extra) {
  return (await run(cwd, 'git', args, extra)).stdout.trim();
}

// 运行被测脚本；退出码非 0 时同样返回输出，不抛错
async function sync(cwd, args = []) {
  try {
    const { stdout, stderr } = await run(cwd, 'bash', [script, ...args]);
    return { code: 0, stdout, stderr, out: stdout + stderr };
  } catch (error) {
    const stdout = String(error.stdout ?? '');
    const stderr = String(error.stderr ?? '');
    return { code: error.code, stdout, stderr, out: stdout + stderr };
  }
}

async function put(cwd, name, content) {
  await fs.mkdir(path.dirname(path.join(cwd, name)), { recursive: true });
  await fs.writeFile(path.join(cwd, name), content);
}

// 在 $1 里提交全部改动，作者时间和提交时间都指定为 $2
async function commitAt(cwd, message, time) {
  await git(cwd, ['add', '-A']);
  const stamp = `${time} +0000`;
  await run(cwd, 'git', ['commit', '-q', '-m', message], {
    GIT_AUTHOR_DATE: stamp,
    GIT_COMMITTER_DATE: stamp,
  });
  return git(cwd, ['rev-parse', 'HEAD']);
}

// 两个提交去掉被删路径后文件树是否完全一致
async function sameTree(cwd, a, b) {
  try {
    await git(cwd, [
      'diff',
      '--quiet',
      '--no-renames',
      a,
      b,
      '--',
      '.',
      ...removed.map((name) => `:(exclude)${name}`),
    ]);
    return true;
  } catch {
    return false;
  }
}

// 模拟远端历史重写：远端 repo 上除 skip 以外的分支和标签全部重写，原位替换。
// 新提交在有工作区的 seed 里生成（整理文件树要用索引），再强推到远端。
async function rewrite(repo, seed, skip = []) {
  const rows = (
    await git(repo, [
      'for-each-ref',
      '--format=%(objectname) %(objecttype) %(refname)',
    ])
  )
    .split('\n')
    .map((line) => line.split(' '))
    .filter(([, , ref]) => !skip.includes(ref));
  const index = path.join(seed, 'rewrite-index');
  const strip = async (tree) => {
    await run(seed, 'git', ['read-tree', tree], { GIT_INDEX_FILE: index });
    const files = (
      await run(seed, 'git', ['ls-files', '-z', '--', ...removed], {
        GIT_INDEX_FILE: index,
      })
    ).stdout;
    if (files.length)
      runInput(
        seed,
        ['update-index', '-z', '--force-remove', '--stdin'],
        files,
        {
          GIT_INDEX_FILE: index,
        },
      );
    return (
      await run(seed, 'git', ['write-tree'], { GIT_INDEX_FILE: index })
    ).stdout.trim();
  };
  const person = (line) => {
    const [, name, email, time, zone] = line.match(
      /^(.*) <([^>]*)> (\d+) ([+-]\d{4})$/,
    );
    return { NAME: name, EMAIL: email, DATE: `${time} ${zone}` };
  };
  const image = new Map();
  const parentsOf = new Map();
  const commits = (
    await git(seed, ['rev-list', '--topo-order', '--reverse', '--all'])
  ).split('\n');
  for (const sha of commits) {
    const raw = (await run(seed, 'git', ['cat-file', 'commit', sha])).stdout;
    const [header, ...message] = raw.split('\n\n');
    const fields = {};
    const parents = [];
    for (const line of header.split('\n')) {
      const [key, ...value] = line.split(' ');
      if (key === 'parent') parents.push(value[0]);
      else if (!(key in fields)) fields[key] = value.join(' ');
    }
    const tree = await strip(fields.tree);
    const kept = [...new Set(parents.map((p) => image.get(p)).filter(Boolean))];
    const parentTree = kept.length
      ? await git(seed, ['rev-parse', `${kept[0]}^{tree}`])
      : '';
    parentsOf.set(sha, parents);
    if (tree === parentTree) {
      image.set(sha, null); // 变空的提交被整体删除
      continue;
    }
    const author = person(fields.author);
    const committer = person(fields.committer);
    image.set(
      sha,
      runInput(
        seed,
        ['commit-tree', tree, ...kept.flatMap((p) => ['-p', p])],
        message.join('\n\n'),
        {
          GIT_AUTHOR_NAME: author.NAME,
          GIT_AUTHOR_EMAIL: author.EMAIL,
          GIT_AUTHOR_DATE: author.DATE,
          GIT_COMMITTER_NAME: committer.NAME,
          GIT_COMMITTER_EMAIL: committer.EMAIL,
          GIT_COMMITTER_DATE: committer.DATE,
        },
      ),
    );
  }
  // 顶端被整体删除的分支，指向它往上第一个保留下来的提交
  const surviving = (sha) => {
    let cursor = sha;
    while (!image.get(cursor)) [cursor] = parentsOf.get(cursor);
    return image.get(cursor);
  };
  for (const [sha, type, ref] of rows) {
    let next;
    if (type === 'tag') {
      const raw = (await run(seed, 'git', ['cat-file', 'tag', sha])).stdout;
      next = runInput(
        seed,
        ['mktag'],
        raw.replace(
          /^object [0-9a-f]+/,
          `object ${surviving(raw.match(/^object ([0-9a-f]+)/)[1])}`,
        ),
      );
    } else next = surviving(sha);
    if (next !== sha)
      await git(seed, ['push', '-q', '--force', repo, `${next}:${ref}`]);
  }
  await fs.rm(index, { force: true });
}

/*
 * 造一个「重写前」的小仓库，结构照着真实仓库里影响迁移的几种情况来：
 *   main：init → one → two（和 gamma 线上的 two 是一对孪生提交）→ three → untrack dist（重写后变空）
 *   alpha / beta：从 one 切出，各有一个互为孪生的提交（两条线都不在主干上）
 *   gamma：从 one 切出，带 main 上那个提交的孪生提交
 *   dev、feat-2026.1.1（版本分支）、feat/x（只有 GitHub 样远端有）、test（只有内网样远端有，不参与重写）
 *   附注标签 v1、轻量标签 v0
 * 三个远端：gl（内网样，克隆后叫 origin）、gh（GitHub 样）、fork（个人 fork，保持旧历史）。
 */
async function build(t, { fork = true } = {}) {
  const root = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), 'sync-repo-')),
  );
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dir = {
    seed: path.join(root, 'seed'),
    gl: path.join(root, 'gl.git'),
    gh: path.join(root, 'gh.git'),
    fork: path.join(root, 'fork.git'),
    work: path.join(root, 'work'),
  };
  const { seed } = dir;
  let clock = 1_700_000_000;
  const next = () => (clock += 100);
  await git(root, ['init', '-q', '-b', 'main', seed]);
  await put(seed, 'README.md', 'readme\n');
  await put(seed, 'src/app.ts', 'app\n');
  await put(seed, 'dist/a.js', 'a\n');
  await commitAt(seed, 'init', next());
  await put(seed, 'src/one.ts', 'one\n');
  await put(seed, 'dist/b.js', 'b\n');
  const one = await commitAt(seed, 'feat: one', next());

  const twinTime = next();
  await put(seed, 'src/two.ts', 'two\n');
  const mainTwin = await commitAt(seed, 'feat: two', twinTime);
  await put(seed, 'src/three.ts', 'three\n');
  const three = await commitAt(seed, 'feat: three', next());
  await fs.rm(path.join(seed, 'dist'), { recursive: true });
  await commitAt(seed, 'chore: untrack dist', next());

  await git(seed, ['checkout', '-q', '-b', 'gamma', one]);
  await put(seed, 'src/two.ts', 'two\n');
  const gammaTwin = await commitAt(seed, 'feat: two (gamma)', twinTime);
  await put(seed, 'src/gamma.ts', 'gamma\n');
  await commitAt(seed, 'feat: gamma only', next());

  const otherTime = next();
  await git(seed, ['checkout', '-q', '-b', 'alpha', one]);
  await put(seed, 'src/twin.ts', 'twin\n');
  await put(seed, 'dist/c.js', 'c\n');
  const alphaTwin = await commitAt(seed, 'feat: twin (alpha)', otherTime);
  await put(seed, 'src/alpha.ts', 'alpha\n');
  const alphaTip = await commitAt(seed, 'feat: alpha only', next());
  await git(seed, ['checkout', '-q', '-b', 'beta', one]);
  await put(seed, 'src/twin.ts', 'twin\n');
  await put(seed, 'dist/c.js', 'c\n');
  await commitAt(seed, 'feat: twin (beta)', otherTime);
  await put(seed, 'src/beta.ts', 'beta\n');
  await commitAt(seed, 'feat: beta only', next());

  await git(seed, ['checkout', '-q', '-b', 'dev', three]);
  await put(seed, 'src/dev.ts', 'dev\n');
  const devTip = await commitAt(seed, 'feat: dev', next());
  await git(seed, ['checkout', '-q', '-b', 'feat-2026.1.1', mainTwin]);
  await put(seed, 'src/version.ts', 'version\n');
  const versionTip = await commitAt(seed, 'feat: version work', next());
  await git(seed, ['checkout', '-q', '-b', 'feat/x', three]);
  await put(seed, 'src/remote-x.ts', 'x\n');
  const remoteX = await commitAt(seed, 'feat: remote x', next());
  await git(seed, ['checkout', '-q', '-b', 'test', three]);
  await put(seed, 'dist/x.js', 'x\n');
  await put(seed, 'src/test-only.ts', 't\n');
  const testTip = await commitAt(seed, 'test: build output', next());
  await git(seed, ['tag', '-a', 'v1', '-m', 'release v1', three]);
  await git(seed, ['tag', 'v0', one]);

  const shared = ['main', 'dev', 'feat-2026.1.1', 'alpha'];
  const publish = (remote, branches, tags) =>
    Promise.all([
      ...branches.map((name) =>
        git(seed, ['push', '-q', remote, `${name}:refs/heads/${name}`]),
      ),
      ...tags.map((name) =>
        git(seed, [
          'push',
          '-q',
          remote,
          `refs/tags/${name}:refs/tags/${name}`,
        ]),
      ),
    ]);
  for (const remote of [dir.gl, dir.gh])
    await git(root, ['init', '-q', '--bare', '-b', 'main', remote]);
  await publish(dir.gl, [...shared, 'test'], ['v1', 'v0']);
  await publish(dir.gh, [...shared, 'feat/x', 'beta', 'gamma'], ['v1', 'v0']);
  if (fork) await git(root, ['clone', '-q', '--bare', dir.gl, dir.fork]);

  await git(root, ['clone', '-q', dir.gl, dir.work]);
  await git(dir.work, ['remote', 'add', 'github', dir.gh]);
  await git(dir.work, ['fetch', '-q', 'github']);
  if (fork) {
    await git(dir.work, ['remote', 'add', 'fork', dir.fork]);
    await git(dir.work, ['fetch', '-q', 'fork']);
  }
  const old = {
    one,
    three,
    mainTwin,
    gammaTwin,
    alphaTwin,
    alphaTip,
    devTip,
    versionTip,
    remoteX,
    testTip,
  };
  const w = (args) => git(dir.work, args);
  // 两个仓库各自重写一遍（结果相同），先后进行，因为共用 seed 里的临时索引
  const rewriteRemotes = async () => {
    await rewrite(dir.gl, dir.seed, ['refs/heads/test']);
    await rewrite(dir.gh, dir.seed);
  };
  const backups = async () => {
    const refs = await w([
      'for-each-ref',
      '--format=%(refname)',
      'refs/sync-backup/',
    ]);
    return refs ? refs.split('\n').length : 0;
  };
  return { ...dir, root, old, w, rewriteRemotes, backups };
}

test('远端名不固定时照样迁移：origin 是内网、github 是 GitHub', async (t) => {
  const f = await build(t);
  const { w, old } = f;
  // 当前分支：版本分支上两个本地提交（一个同时改 src 和 dist，一个只改 dist），外加未提交的改动
  await w(['checkout', '-q', '-b', 'feat/x', 'origin/feat-2026.1.1']);
  await put(f.work, 'src/local.ts', 'local\n');
  await put(f.work, 'dist/local.js', 'l\n');
  const localCommit = await commitAt(
    f.work,
    'feat: local src and dist',
    1_800_000_000,
  );
  await put(f.work, 'dist/a.js', 'changed\n');
  await commitAt(f.work, 'chore: local dist only', 1_800_000_100);
  const oldX = await w(['rev-parse', 'HEAD']);
  await w(['branch', 'dev', 'origin/dev~1']);
  await w(['checkout', '-q', '-b', 'alpha', 'github/alpha']);
  await put(f.work, 'src/alpha-local.ts', 'a\n');
  const oldAlpha = await commitAt(f.work, 'feat: alpha local', 1_800_000_200);
  // 从 gamma 线上那个孪生提交切出来、没有上游：应接到主干一侧的同内容提交上
  await w(['checkout', '-q', '-b', 'feat/twin', old.gammaTwin]);
  await put(f.work, 'src/twin-local.ts', 't\n');
  const oldTwin = await commitAt(f.work, 'feat: twin local', 1_800_000_300);
  await w(['checkout', '-q', 'feat/x']);
  await put(f.work, 'README.md', 'readme\n<!-- wip -->\n');
  await put(f.work, 'notes.txt', 'wip\n');
  await put(f.work, 'dist/a.js', 'wip\n');
  const untouched = {
    test: await w(['rev-parse', 'origin/test']),
    forkMain: await w(['rev-parse', 'fork/main']),
    v1: await w(['rev-parse', 'v1']),
  };
  await f.rewriteRemotes();

  // 演练：列出全部要动的分支，但什么都不改
  const dry = await sync(f.work, ['--dry-run']);
  assert.equal(dry.code, 0, dry.out);
  assert.match(dry.out, /远端历史被重写过（github origin）/);
  for (const name of ['feat/x', 'main', 'dev', 'alpha', 'feat/twin'])
    assert.match(dry.out, new RegExp(`${name}: 旧 [0-9a-f]+ →`), dry.out);
  assert.equal(await w(['rev-parse', 'feat/x']), oldX);
  assert.equal(await w(['rev-parse', 'v1']), untouched.v1);
  assert.equal(await f.backups(), 0);

  const first = await sync(f.work);
  assert.equal(first.code, 0, first.out);
  assert.doesNotMatch(first.out, /⚠️/);
  assert.equal(await f.backups(), 5);

  // 当前分支：只剩 1 个本地提交（只改 dist 的那个变空被去掉），dist 没有被带回来，未提交的改动都在
  const local = (
    await w(['log', '--format=%h %s', 'origin/feat-2026.1.1..feat/x'])
  ).split('\n');
  assert.equal(local.length, 1, local.join('\n'));
  assert.match(local[0], /feat: local src and dist/);
  assert.equal(
    await w(['log', '-1', '--format=%an %ae %at %ct', 'feat/x']),
    await w(['log', '-1', '--format=%an %ae %at %ct', localCommit]),
    '复制过去的提交保留作者和时间',
  );
  assert.equal(
    await w(['ls-tree', '-r', '--name-only', 'HEAD', '--', ...removed]),
    '',
  );
  assert.equal(await sameTree(f.work, oldX, 'feat/x'), true);
  assert.equal(
    (await fs.readFile(path.join(f.work, 'README.md'), 'utf8')).includes('wip'),
    true,
  );
  assert.equal(
    await fs.readFile(path.join(f.work, 'notes.txt'), 'utf8'),
    'wip\n',
  );
  assert.equal(await w(['status', '--short']), 'M README.md\n?? notes.txt');
  assert.equal(await w(['branch', '--show-current']), 'feat/x');
  assert.match(first.out, /feat-2026\.1\.1 已在 feat\/x 里/);

  // 其它本地分支：内容与迁移前一致，并且都接在新历史上
  assert.equal(
    await w(['rev-parse', 'main']),
    await w(['rev-parse', 'origin/main']),
  );
  assert.equal(
    await w(['rev-parse', 'dev']),
    await w(['rev-parse', 'origin/dev']),
  );
  assert.equal(await sameTree(f.work, oldAlpha, 'alpha'), true);
  assert.equal(
    await w(['rev-parse', 'alpha~1']),
    await w(['rev-parse', 'github/alpha']),
  );
  assert.equal(await sameTree(f.work, oldTwin, 'feat/twin'), true);
  assert.equal(
    await w(['rev-parse', 'feat/twin~1']),
    await w(['rev-parse', 'origin/main~1']),
  );
  for (const name of ['feat/x', 'main', 'dev', 'alpha', 'feat/twin'])
    assert.equal(
      await w(['ls-tree', '-r', '--name-only', name, '--', ...removed]),
      '',
      name,
    );

  // 标签对齐到新历史；没参与重写的内网 test 和个人 fork 原样不动
  assert.equal(await w(['cat-file', '-t', 'v1']), 'tag');
  assert.equal(
    await w(['rev-parse', 'v1^{commit}']),
    await w(['rev-parse', 'origin/main']),
  );
  assert.match(await w(['cat-file', 'tag', 'v1']), /^tag v1$/m);
  assert.equal(
    await w(['rev-parse', 'v0']),
    await w(['rev-parse', 'origin/main~2']),
  );
  assert.notEqual(await w(['rev-parse', 'v1']), untouched.v1);
  assert.equal(await w(['rev-parse', 'origin/test']), untouched.test);
  assert.equal(await w(['rev-parse', 'fork/main']), untouched.forkMain);

  // 再跑一次：什么都不会动
  const second = await sync(f.work);
  assert.equal(second.code, 0, second.out);
  assert.doesNotMatch(second.out, /: 旧 [0-9a-f]+ →/);
  assert.equal(await f.backups(), 5);
});

test('找不到重写记录时不迁移；明确加 --rewritten 才迁移', async (t) => {
  const f = await build(t, { fork: false });
  const { w, old } = f;
  await f.rewriteRemotes();
  // 自己先把远端拉到最新，再清掉远端引用的日志，并去掉克隆时带出来的本地主干分支：
  // 引用日志里没有重写前的记录，本地也没有主干分支可以当证据
  await w(['fetch', '-q', 'origin']);
  await w(['fetch', '-q', 'github']);
  await fs.rm(path.join(f.work, '.git/logs/refs/remotes'), {
    recursive: true,
    force: true,
  });
  await w(['checkout', '-q', '-b', 'feat/local', old.versionTip]);
  await w(['branch', '-q', '-D', 'main']);
  await put(f.work, 'src/local.ts', 'local\n');
  const oldX = await commitAt(f.work, 'feat: local', 1_800_000_000);

  const plain = await sync(f.work, ['--no-merge']);
  assert.equal(plain.code, 0, plain.out);
  assert.doesNotMatch(plain.out, /被重写过|⚠️/);
  assert.equal(await w(['rev-parse', 'feat/local']), oldX);
  assert.equal(await f.backups(), 0);

  const forced = await sync(f.work, ['--rewritten']);
  assert.equal(forced.code, 0, forced.out);
  assert.match(
    forced.out,
    /feat\/local: 旧 [0-9a-f]+ → 新 [0-9a-f]+（已复制 1 个提交）/,
  );
  assert.equal(
    await w(['rev-parse', 'feat/local~1']),
    await w(['rev-parse', 'origin/feat-2026.1.1']),
  );
  assert.equal(await sameTree(f.work, oldX, 'feat/local'), true);
  assert.equal(await f.backups(), 1);
});

test('定不了对应提交的分支保持原样并提示，其它分支照常迁移', async (t) => {
  const f = await build(t);
  const { w, old } = f;
  await w(['checkout', '-q', '-b', 'feat/x', 'origin/feat-2026.1.1']);
  await put(f.work, 'src/local.ts', 'local\n');
  await commitAt(f.work, 'feat: local', 1_800_000_000);
  // alpha 线上的孪生提交有两个同内容的对应提交，且都不在主干上
  await w(['checkout', '-q', '-b', 'feat/lost', old.alphaTwin]);
  await put(f.work, 'src/lost.ts', 'lost\n');
  const oldLost = await commitAt(f.work, 'feat: lost', 1_800_000_100);
  // 与远端历史完全无关的分支
  await w(['checkout', '-q', '--orphan', 'feat/orphan']);
  await fs.rm(path.join(f.work, 'src'), { recursive: true, force: true });
  await put(f.work, 'orphan.txt', 'orphan\n');
  const oldOrphan = await commitAt(f.work, 'feat: orphan', 1_800_000_200);
  await w(['checkout', '-q', 'feat/x']);
  await f.rewriteRemotes();

  const result = await sync(f.work);
  assert.equal(result.code, 1, result.out);
  assert.match(
    result.out,
    /⚠️\s+分支 feat\/lost：旧提交 [0-9a-f]+ 在新历史里有多个文件内容相同的对应提交/,
  );
  assert.match(
    result.out,
    /⚠️\s+分支 feat\/orphan：往回 2000 个提交都找不到新历史里的对应提交/,
  );
  assert.equal(await w(['rev-parse', 'feat/lost']), oldLost);
  assert.equal(await w(['rev-parse', 'feat/orphan']), oldOrphan);
  assert.equal(
    await w(['rev-parse', 'main']),
    await w(['rev-parse', 'origin/main']),
  );
  assert.equal(
    await w(['rev-parse', 'feat/x~1']),
    await w(['rev-parse', 'origin/feat-2026.1.1']),
  );
});

test('远端没被重写时只做日常同步；备份引用可以清理', async (t) => {
  const f = await build(t);
  const { seed, w, old } = f;
  await w(['branch', 'dev', 'origin/dev~1']);
  await w(['checkout', '-q', '-b', 'feat/y', 'origin/feat-2026.1.1']);
  await put(f.work, 'src/local.ts', 'local\n');
  await commitAt(f.work, 'feat: local', 1_800_000_000);
  // 远端的版本分支又往前走了一个提交
  await git(seed, ['checkout', '-q', 'feat-2026.1.1']);
  await put(seed, 'src/version-2.ts', 'v2\n');
  const remoteVersion = await commitAt(
    seed,
    'feat: version more',
    1_800_000_100,
  );
  await Promise.all(
    [f.gl, f.gh].map((remote) =>
      git(seed, ['push', '-q', remote, 'feat-2026.1.1']),
    ),
  );

  const daily = await sync(f.work);
  assert.equal(daily.code, 0, daily.out);
  assert.doesNotMatch(daily.out, /被重写过|⚠️/);
  assert.equal(
    await w(['rev-parse', 'dev']),
    await w(['rev-parse', 'origin/dev']),
  );
  assert.equal(
    await w(['merge-base', '--is-ancestor', remoteVersion, 'feat/y']).then(
      () => true,
      () => false,
    ),
    true,
  );
  assert.equal(await f.backups(), 0);

  await f.rewriteRemotes();
  const migrated = await sync(f.work);
  assert.equal(migrated.code, 0, migrated.out);
  assert.ok((await f.backups()) > 0);
  const kept = await f.backups();
  const dry = await sync(f.work, ['--prune-backups', '--dry-run']);
  assert.equal(dry.code, 0, dry.out);
  assert.equal(await f.backups(), kept);
  const pruned = await sync(f.work, ['--prune-backups']);
  assert.equal(pruned.code, 0, pruned.out);
  assert.equal(await f.backups(), 0);
  assert.equal(await w(['rev-parse', 'origin/test']), old.testTip);
});

test('当前分支与远端一致时不提示「不是快进关系」', async (t) => {
  const f = await build(t);
  const { w } = f;
  // 当前分支就是版本分支本身，和远端一模一样
  await w(['checkout', '-q', '-b', 'feat-2026.1.1', 'origin/feat-2026.1.1']);
  const before = await w(['rev-parse', 'HEAD']);

  const daily = await sync(f.work);
  assert.equal(daily.code, 0, daily.out);
  assert.doesNotMatch(daily.out, /不是快进关系/, daily.out);
  assert.equal(await w(['rev-parse', 'HEAD']), before);

  // 迁移之后当前分支仍与远端一致，同样不提示
  await f.rewriteRemotes();
  const migrated = await sync(f.work);
  assert.equal(migrated.code, 0, migrated.out);
  assert.doesNotMatch(migrated.out, /不是快进关系/, migrated.out);
  assert.equal(
    await w(['rev-parse', 'HEAD']),
    await w(['rev-parse', 'origin/feat-2026.1.1']),
  );

  // 本地确实比远端多提交时才提示
  await put(f.work, 'src/local.ts', 'local\n');
  await commitAt(f.work, 'feat: local', 1_800_000_000);
  const ahead = await sync(f.work);
  assert.match(ahead.out, /feat-2026\.1\.1 与 \S+ 不是快进关系/);
});
