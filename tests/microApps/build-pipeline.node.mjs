import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  newTypeDiagnostics,
  normalizeTypeDiagnostics,
  readMicroAppRegistry,
  runCommand,
  syncMicroApps,
} from '../../scripts/sync-micro-apps.mjs';

async function fixture(t, { projectDir = '', ownWorkspace = false } = {}) {
  const temporary = await fs.mkdtemp(
    path.join(os.tmpdir(), 'micro-app-build-'),
  );
  t.after(() => fs.rm(temporary, { recursive: true, force: true }));
  const upstream = path.join(temporary, 'upstream');
  const root = path.join(temporary, 'host');
  const git = (cwd, args) => runCommand('git', args, { cwd, capture: true });
  await fs.mkdir(upstream);
  await fs.mkdir(root);
  await git(upstream, ['init', '-b', 'main']);
  await git(upstream, ['config', 'user.name', 'Build Fixture']);
  await git(upstream, [
    'config',
    'user.email',
    'build-fixture@example.invalid',
  ]);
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
  await fs.mkdir(path.join(destination, 'repo'), { recursive: true });
  await fs.writeFile(
    path.join(destination, 'repo/stale.js'),
    'previous output',
  );
  await fs.mkdir(path.join(root, 'dist/micro-apps/repo'), { recursive: true });
  await fs.writeFile(
    path.join(root, 'dist/micro-apps/repo/stale.js'),
    'previous packaged output',
  );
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

function fakeBuild({
  failBuild = false,
  observe,
  observeInstall,
  appName = 'nuwax-repo-web',
  assetBase = '/micro-apps/repo/',
  upstreamTypes = '',
  adapterTypes = '',
  ownWorkspace = false,
} = {}) {
  return async (command, args, options) => {
    if (command !== 'corepack') return runCommand(command, args, options);
    assert.equal(args[0], 'pnpm@10.27.0');
    if (args[1] === '--version') return '10.27.0';
    if (ownWorkspace) assert.notEqual(args[1], '--ignore-workspace');
    else {
      assert.equal(args[1], '--ignore-workspace');
      args = [args[0], ...args.slice(2)];
    }
    if (args[1] === 'install') {
      assert.deepEqual(args.slice(1), ['install', '--frozen-lockfile']);
      await fs.mkdir(path.join(options.cwd, 'node_modules'), {
        recursive: true,
      });
      await observeInstall?.(options);
      return '';
    }
    if (args[1] === 'exec' && args[2] === 'tsc') {
      assert.deepEqual(args.slice(1), [
        'exec',
        'tsc',
        '-b',
        '--pretty',
        'false',
        '--force',
      ]);
      const output = options.cwd.endsWith('-main')
        ? upstreamTypes
        : adapterTypes;
      if (output) {
        const error = new Error('TypeScript diagnostics');
        error.exitCode = 1;
        error.stdout = output;
        throw error;
      }
      return '';
    }
    if (args[1] === 'exec')
      assert.deepEqual(args.slice(1), ['exec', 'vite', 'build']);
    else assert.deepEqual(args.slice(1), ['run', 'build']);
    if (failBuild) throw new Error('child build failed');
    await observe?.(options);
    await fs.mkdir(path.join(options.cwd, 'dist/assets'), { recursive: true });
    await fs.writeFile(
      path.join(options.cwd, 'dist/index.html'),
      `<script>window["${appName}"]</script><link href="${assetBase}assets/main.css">`,
    );
    await fs.writeFile(
      path.join(options.cwd, 'dist/assets/main.js'),
      'export const artifact = true;',
    );
    return '';
  };
}

test('构建使用 gitlink archive 和显式适配，保留共享 checkout dirty 文件，写来源 manifest', async (t) => {
  const f = await fixture(t);
  await fs.writeFile(
    path.join(f.source, 'source.txt'),
    'parallel dirty work\n',
  );
  const manifests = await syncMicroApps({
    root: f.root,
    execute: fakeBuild({
      observe: async ({ cwd, env }) => {
        assert.equal(
          await fs.readFile(path.join(cwd, 'source.txt'), 'utf8'),
          'adapted fixed main\n',
        );
        assert.equal(
          await fs.readFile(path.join(cwd, 'marker.txt'), 'utf8'),
          'adapter overlay\n',
        );
        assert.equal(env.NUWAX_MICRO_APP_HOST_ROOT, f.root);
        assert.notEqual(cwd, f.source);
      },
    }),
  });
  assert.equal(
    await fs.readFile(path.join(f.source, 'source.txt'), 'utf8'),
    'parallel dirty work\n',
  );
  assert.equal(manifests[0].source.commit, f.pin);
  assert.equal(manifests[0].source.branch, 'main');
  assert.match(manifests[0].adapter.sha256, /^[a-f0-9]{64}$/);
  const written = JSON.parse(
    await fs.readFile(path.join(f.destination, 'repo/version.json'), 'utf8'),
  );
  assert.equal(written.source.commit, f.pin);
  await assert.rejects(fs.access(path.join(f.destination, 'repo/stale.js')));
});

test('monorepo 只从指定前端目录 install/build，后端保持原始 archive', async (t) => {
  const f = await fixture(t, { projectDir: 'pc-web' });
  await syncMicroApps({
    root: f.root,
    execute: fakeBuild({
      observe: async ({ cwd }) => {
        assert.equal(path.basename(cwd), 'pc-web');
        assert.equal(
          await fs.readFile(path.join(cwd, 'source.txt'), 'utf8'),
          'adapted fixed main\n',
        );
      },
    }),
  });
  const manifest = JSON.parse(
    await fs.readFile(path.join(f.destination, 'repo/version.json'), 'utf8'),
  );
  assert.equal(manifest.projectDir, 'pc-web');
});

test('子应用构建失败向上抛出并删除旧产物，不能发布半成品', async (t) => {
  const f = await fixture(t);
  await assert.rejects(
    syncMicroApps({ root: f.root, execute: fakeBuild({ failBuild: true }) }),
    /child build failed/,
  );
  await assert.rejects(fs.access(f.destination));
  await assert.rejects(fs.access(path.join(f.root, 'dist/micro-apps')));
  await assert.rejects(
    fs.access(path.join(f.root, '.cache/micro-apps/.sync.lock')),
  );
});

test('开源社区版（子模块未初始化）跳过微应用构建，主包不失败且旧产物被清掉', async (t) => {
  const f = await fixture(t);
  // 模拟社区克隆：submodules/child 是空目录（git checkout 留下的占位），没有任何 git 信息
  await fs.rm(f.source, { recursive: true, force: true });
  await fs.mkdir(f.source, { recursive: true });
  const manifests = await syncMicroApps({
    root: f.root,
    execute: fakeBuild(),
  });
  assert.deepEqual(manifests, []);
  await assert.rejects(fs.access(f.destination));
  await assert.rejects(fs.access(path.join(f.root, 'dist/micro-apps')));
  await assert.rejects(
    fs.access(path.join(f.root, '.cache/micro-apps/.sync.lock')),
  );
});

test('MICRO_APP_REQUIRED=1 时子模块未初始化直接失败，内部部署链不降级', async (t) => {
  const f = await fixture(t);
  await fs.rm(f.source, { recursive: true, force: true });
  await fs.mkdir(f.source, { recursive: true });
  await assert.rejects(
    syncMicroApps({ root: f.root, execute: fakeBuild(), required: true }),
    /MICRO_APP_REQUIRED=1 已禁止跳过/,
  );
  await assert.rejects(fs.access(f.destination));
});

test('adapter pin 与 gitlink 不一致时在 install 前失败并清旧产物', async (t) => {
  const f = await fixture(t);
  await fs.writeFile(
    path.join(f.adapterRoot, 'adapter.json'),
    JSON.stringify({ ...f.adapter, pin: 'f'.repeat(40) }),
  );
  await assert.rejects(
    syncMicroApps({ root: f.root, execute: fakeBuild() }),
    /gitlink .* 与 adapter.pin .* 不一致/,
  );
  await assert.rejects(fs.access(f.destination));
});

test('业务路由与资源目录混用、monorepo目录越界和消息auth模式均拒绝', async (t) => {
  const f = await fixture(t);
  await fs.writeFile(
    path.join(f.adapterRoot, 'adapter.json'),
    JSON.stringify({ ...f.adapter, entry: '/repo/index.html' }),
  );
  await assert.rejects(readMicroAppRegistry(f.root), /契约无效/);
  await fs.writeFile(
    path.join(f.adapterRoot, 'adapter.json'),
    JSON.stringify({ ...f.adapter, projectDir: '../backend' }),
  );
  await assert.rejects(readMicroAppRegistry(f.root), /不得越出/);
  await fs.writeFile(
    path.join(f.adapterRoot, 'adapter.json'),
    JSON.stringify(f.adapter),
  );
  await fs.writeFile(
    path.join(f.root, 'micro-frontends/apps.json'),
    JSON.stringify([
      { id: 'message', adapter: 'micro-frontends/fixture/adapter.json' },
    ]),
  );
  await assert.rejects(
    readMicroAppRegistry(f.root),
    /VITE_IM_AUTH_MODE=platform/,
  );
});

test('真实 main 类型基线允许行号移动，新增类型诊断仍中止资产发布', async (t) => {
  const f = await fixture(t);
  await fs.writeFile(
    path.join(f.adapterRoot, 'adapter.json'),
    JSON.stringify({ ...f.adapter, typeCheckBaseline: true }),
  );
  const upstreamTypes =
    "src/original.ts(4,2): error TS2322: Type 'x' is not assignable to type 'number'.\n";
  const adapterTypes = upstreamTypes.replace('(4,2)', '(18,2)');
  const [manifest] = await syncMicroApps({
    root: f.root,
    execute: fakeBuild({ upstreamTypes, adapterTypes }),
  });
  assert.equal(manifest.typecheck.upstreamDiagnostics, 1);
  assert.equal(manifest.typecheck.newDiagnostics, 0);
  await assert.rejects(
    syncMicroApps({
      root: f.root,
      // 同一输入下模拟编译器输出变化，必须绕过产物缓存才能走到类型门
      useCache: false,
      execute: fakeBuild({
        upstreamTypes,
        adapterTypes: `${adapterTypes}src/adapter.ts(1,1): error TS2304: Cannot find name 'broken'.\n`,
      }),
    }),
    /适配新增 1 条类型诊断/,
  );
  await assert.rejects(fs.access(f.destination));
});

test('类型基线比较保留多行消息并检查同诊断数量，防止同码不同原因被吞', () => {
  const first = normalizeTypeDiagnostics(
    'src/a.ts(1,2): error TS2345: Incompatible callback.\n  Type number is not string.\n',
    '/app',
  );
  const shifted = normalizeTypeDiagnostics(
    'src/a.ts(30,2): error TS2345: Incompatible callback.\n  Type number is not string.\n',
    '/other',
  );
  assert.deepEqual(newTypeDiagnostics(first, shifted), []);
  assert.equal(newTypeDiagnostics(first, [...shifted, ...shifted]).length, 1);
  const changed = normalizeTypeDiagnostics(
    'src/a.ts(1,2): error TS2345: Incompatible callback.\n  Missing required field.\n',
    '/app',
  );
  assert.equal(newTypeDiagnostics(first, changed).length, 1);
});

test('消息前端环境固定为 platform 并记录在版本 manifest', async (t) => {
  const f = await fixture(t);
  const adapter = {
    ...f.adapter,
    appName: 'nuwax-im-web',
    businessBase: '/instant-message',
    entry: '/micro-apps/message/index.html',
    assetBase: '/micro-apps/message/',
    buildEnvironment: { VITE_IM_AUTH_MODE: 'platform' },
  };
  await fs.writeFile(
    path.join(f.adapterRoot, 'adapter.json'),
    JSON.stringify(adapter),
  );
  await fs.writeFile(
    path.join(f.root, 'micro-frontends/apps.json'),
    JSON.stringify([
      { id: 'message', adapter: 'micro-frontends/fixture/adapter.json' },
    ]),
  );
  const [manifest] = await syncMicroApps({
    root: f.root,
    execute: fakeBuild({
      appName: adapter.appName,
      assetBase: adapter.assetBase,
      observe: async ({ env }) => {
        assert.equal(env.VITE_IM_AUTH_MODE, 'platform');
      },
    }),
  });
  assert.equal(manifest.buildEnvironment.VITE_IM_AUTH_MODE, 'platform');
});

test('并行编辑适配源文件不会改变本次已冻结的构建输入', async (t) => {
  const f = await fixture(t);
  await syncMicroApps({
    root: f.root,
    execute: fakeBuild({
      observeInstall: async () => {
        await fs.writeFile(
          path.join(f.adapterRoot, 'overlay/marker.txt'),
          'parallel next adapter\n',
        );
      },
      observe: async ({ cwd }) => {
        assert.equal(
          await fs.readFile(path.join(cwd, 'marker.txt'), 'utf8'),
          'adapter overlay\n',
        );
      },
    }),
  });
  assert.equal(
    await fs.readFile(path.join(f.adapterRoot, 'overlay/marker.txt'), 'utf8'),
    'parallel next adapter\n',
  );
});

test('子仓自身 workspace 保留本地依赖补丁上下文，与宿主 workspace 隔离', async (t) => {
  const f = await fixture(t, { ownWorkspace: true });
  const [manifest] = await syncMicroApps({
    root: f.root,
    execute: fakeBuild({ ownWorkspace: true }),
  });
  assert.equal(manifest.workspaceMode, 'project-workspace');
});

function countingBuild(counter, options) {
  const build = fakeBuild(options);
  return async (command, args, runOptions) => {
    if (command === 'corepack' && args.includes('build')) counter.builds += 1;
    return build(command, args, runOptions);
  };
}

test('输入不变时第二次构建命中产物缓存，不再 install/build，产物与 manifest 一致', async (t) => {
  const f = await fixture(t);
  const counter = { builds: 0 };
  const [first] = await syncMicroApps({
    root: f.root,
    execute: countingBuild(counter),
  });
  assert.equal(first.cache.hit, false);
  const [second] = await syncMicroApps({
    root: f.root,
    execute: countingBuild(counter),
  });
  assert.equal(counter.builds, 1);
  assert.equal(second.cache.hit, true);
  assert.equal(second.cache.key, first.cache.key);
  assert.equal(second.source.commit, f.pin);
  assert.equal(second.adapter.sha256, first.adapter.sha256);
  assert.equal(second.builtAt, first.builtAt);
  assert.match(
    await fs.readFile(path.join(f.destination, 'repo/assets/main.js'), 'utf8'),
    /artifact/,
  );
  const written = JSON.parse(
    await fs.readFile(path.join(f.destination, 'repo/version.json'), 'utf8'),
  );
  assert.equal(written.cache.hit, true);
});

const require = createRequire(import.meta.url);
const vitestRequire = createRequire(require.resolve('vitest/package.json'));
const viteBins = [
  [
    'Vite 5',
    path.join(
      path.dirname(vitestRequire.resolve('vite/package.json')),
      'bin/vite.js',
    ),
  ],
  ['Vite 8', path.resolve('node_modules/vite/bin/vite.js')],
];
for (const [viteVersion, viteBin] of viteBins)
  test(`${viteVersion} 上游 CSS 提交变化时重建并生成新哈希，输入不变时复用缓存`, async (t) => {
    const f = await fixture(t);
    const git = (cwd, args) => runCommand('git', args, { cwd, capture: true });
    const updateStyle = async (color) => {
      await fs.writeFile(
        path.join(f.source, 'theme.css'),
        `body { color: ${color}; }\n`,
      );
      await git(f.source, ['add', 'theme.css']);
      await git(f.source, [
        '-c',
        'user.name=Build Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        'commit',
        '-m',
        `style ${color}`,
      ]);
      const pin = await git(f.source, ['rev-parse', 'HEAD']);
      await git(f.source, ['update-ref', 'refs/remotes/origin/main', pin]);
      const adapter = { ...f.adapter, pin };
      await fs.writeFile(
        path.join(f.adapterRoot, 'adapter.json'),
        JSON.stringify(adapter),
      );
      await git(f.root, [
        'add',
        'submodules/child',
        'micro-frontends/fixture/adapter.json',
      ]);
      return pin;
    };
    let builds = 0;
    const execute = fakeBuild({
      observe: async ({ cwd, env }) => {
        builds += 1;
        await fs.writeFile(
          path.join(cwd, 'index.html'),
          '<script type="module" src="/entry.js"></script>',
        );
        await fs.writeFile(
          path.join(cwd, 'entry.js'),
          "import './theme.css';\n",
        );
        await runCommand(process.execPath, [viteBin, 'build'], { cwd, env });
      },
    });
    const cssFiles = async () =>
      (await fs.readdir(path.join(f.destination, 'repo/assets'))).filter((x) =>
        x.endsWith('.css'),
      );
    const firstPin = await updateStyle('red');
    const [first] = await syncMicroApps({ root: f.root, execute });
    const firstCss = await cssFiles();
    assert.equal(firstCss.length, 1);
    const [cached] = await syncMicroApps({ root: f.root, execute });
    assert.equal(cached.cache.hit, true);
    assert.equal(builds, 1);
    const secondPin = await updateStyle('blue');
    const [second] = await syncMicroApps({ root: f.root, execute });
    const secondCss = await cssFiles();
    assert.equal(builds, 2);
    assert.notEqual(secondPin, firstPin);
    assert.equal(first.source.commit, firstPin);
    assert.equal(second.source.commit, secondPin);
    assert.equal(second.cache.hit, false);
    assert.equal(secondCss.length, 1);
    assert.notEqual(secondCss[0], firstCss[0]);
    assert.match(
      await fs.readFile(
        path.join(f.destination, 'repo/assets', secondCss[0]),
        'utf8',
      ),
      /#00f|blue/,
    );
  });

test('适配 overlay 变化或显式关闭缓存时重新构建', async (t) => {
  const f = await fixture(t);
  const counter = { builds: 0 };
  await syncMicroApps({ root: f.root, execute: countingBuild(counter) });
  await fs.writeFile(
    path.join(f.adapterRoot, 'overlay/marker.txt'),
    'adapter overlay v2\n',
  );
  const [changed] = await syncMicroApps({
    root: f.root,
    execute: countingBuild(counter),
  });
  assert.equal(counter.builds, 2);
  assert.equal(changed.cache.hit, false);
  const [forced] = await syncMicroApps({
    root: f.root,
    execute: countingBuild(counter),
    useCache: false,
  });
  assert.equal(counter.builds, 3);
  assert.equal(forced.cache.hit, false);
});

test('shell 中的 VITE_* 变量参与缓存键，变化即重建', async (t) => {
  const f = await fixture(t);
  const counter = { builds: 0 };
  await syncMicroApps({ root: f.root, execute: countingBuild(counter) });
  process.env.VITE_CACHE_FIXTURE = 'changed';
  t.after(() => delete process.env.VITE_CACHE_FIXTURE);
  await syncMicroApps({ root: f.root, execute: countingBuild(counter) });
  assert.equal(counter.builds, 2);
});

test('NODE_ENV 切换后重建，不能复用另一环境的产物', async (t) => {
  const f = await fixture(t);
  const original = process.env.NODE_ENV;
  t.after(() => {
    if (original === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = original;
  });
  const environments = [];
  const execute = fakeBuild({
    observe: ({ env }) => environments.push(env.NODE_ENV),
  });
  process.env.NODE_ENV = 'development';
  const [first] = await syncMicroApps({ root: f.root, execute });
  process.env.NODE_ENV = 'production';
  const [second] = await syncMicroApps({ root: f.root, execute });
  assert.equal(second.cache.hit, false);
  assert.notEqual(second.cache.key, first.cache.key);
  assert.deepEqual(environments, ['development', 'production']);
});

test('缓存缺文件、内容改变或元数据损坏时重建，修复后可再次命中', async (t) => {
  const cases = {
    '缺少懒加载 chunk': (entry) =>
      fs.rm(path.join(entry, 'dist/assets/lazy.js')),
    '懒加载 chunk 内容改变': (entry) =>
      fs.writeFile(path.join(entry, 'dist/assets/lazy.js'), 'corrupted'),
    混入额外文件: (entry) =>
      fs.writeFile(path.join(entry, 'dist/unexpected.js'), 'unexpected'),
    'manifest 内容改变': async (entry) => {
      const file = path.join(entry, 'manifest.json');
      const manifest = JSON.parse(await fs.readFile(file, 'utf8'));
      manifest.source.commit = 'f'.repeat(40);
      await fs.writeFile(file, JSON.stringify(manifest));
    },
    旧缓存没有完整性记录: (entry) =>
      fs.rm(path.join(entry, 'integrity.json'), { force: true }),
  };
  for (const [name, corrupt] of Object.entries(cases)) {
    await t.test(name, async (t) => {
      const f = await fixture(t);
      const counter = { builds: 0 };
      const build = countingBuild(counter);
      const execute = async (command, args, options) => {
        const result = await build(command, args, options);
        if (command === 'corepack' && args.includes('build')) {
          await fs.writeFile(
            path.join(options.cwd, 'dist/assets/main.js'),
            'import("./lazy.js")',
          );
          await fs.writeFile(
            path.join(options.cwd, 'dist/assets/lazy.js'),
            'export const lazy = true;',
          );
        }
        return result;
      };
      const [first] = await syncMicroApps({ root: f.root, execute });
      await corrupt(
        path.join(f.root, '.cache/micro-apps/artifacts/repo', first.cache.key),
      );
      const [rebuilt] = await syncMicroApps({ root: f.root, execute });
      assert.equal(rebuilt.cache.hit, false);
      assert.equal(counter.builds, 2);
      assert.equal(rebuilt.source.commit, f.pin);
      assert.equal(
        await fs.readFile(
          path.join(f.destination, 'repo/assets/lazy.js'),
          'utf8',
        ),
        'export const lazy = true;',
      );
      await assert.rejects(
        fs.access(path.join(f.destination, 'repo/unexpected.js')),
      );
      const [reused] = await syncMicroApps({ root: f.root, execute });
      assert.equal(reused.cache.hit, true);
      assert.equal(counter.builds, 2);
    });
  }
});

test('缓存每个应用只保留最近 N 份', async (t) => {
  const f = await fixture(t);
  for (const version of ['a', 'b', 'c']) {
    await fs.writeFile(
      path.join(f.adapterRoot, 'overlay/marker.txt'),
      `overlay ${version}\n`,
    );
    await syncMicroApps({ root: f.root, execute: fakeBuild(), cacheKeep: 2 });
  }
  const entries = await fs.readdir(
    path.join(f.root, '.cache/micro-apps/artifacts/repo'),
  );
  assert.equal(entries.length, 2);
});

test('缓存恢复失败回退重建，重建失败不能发布旧产物', async (t) => {
  const f = await fixture(t);
  const counter = { builds: 0 };
  const [first] = await syncMicroApps({
    root: f.root,
    execute: countingBuild(counter),
  });
  const cachedDist = path.join(
    f.root,
    '.cache/micro-apps/artifacts/repo',
    first.cache.key,
    'dist',
  );
  const copy = fs.cp;
  t.after(() => {
    fs.cp = copy;
  });
  fs.cp = async (source, ...args) => {
    if (source === cachedDist) throw new Error('fixture cache read failed');
    return copy(source, ...args);
  };
  const [rebuilt] = await syncMicroApps({
    root: f.root,
    execute: countingBuild(counter),
  });
  assert.equal(rebuilt.cache.hit, false);
  assert.equal(counter.builds, 2);
  await assert.rejects(
    syncMicroApps({ root: f.root, execute: fakeBuild({ failBuild: true }) }),
    /child build failed/,
  );
  await assert.rejects(fs.access(f.destination));
  await assert.rejects(fs.access(path.join(f.root, 'dist/micro-apps')));
});

test('adapter.patch 混入 .rej/.orig 合并残留时拒绝构建', async (t) => {
  const f = await fixture(t);
  const patch = path.join(f.adapterRoot, 'adapter.patch');
  await fs.appendFile(
    patch,
    'diff --git a/source.txt.rej b/source.txt.rej\nnew file mode 100644\n--- /dev/null\n+++ b/source.txt.rej\n@@ -0,0 +1 @@\n+leftover\n',
  );
  await assert.rejects(
    syncMicroApps({ root: f.root, execute: fakeBuild() }),
    /合并残留文件[\s\S]*source\.txt\.rej/,
  );
  await assert.rejects(fs.access(f.destination));
});
