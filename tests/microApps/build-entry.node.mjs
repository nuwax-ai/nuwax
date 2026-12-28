import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const sourcePackage = JSON.parse(await fs.readFile('package.json', 'utf8'));

async function fixture(t) {
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), 'micro-app-build-entry-'),
  );
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'scripts'));
  const log = path.join(root, 'events.jsonl');
  const record = `const fs = require('node:fs');\nconst phase = process.argv[2];\nfs.appendFileSync(process.env.FIXTURE_LOG, JSON.stringify({phase, args: process.argv.slice(3)}) + '\\n');\nif (phase === 'upgrade' && process.env.FIXTURE_FAIL_UPGRADE === '1') process.exit(7);\n`;
  await fs.writeFile(path.join(root, 'scripts/record.cjs'), record);
  await fs.writeFile(
    path.join(root, 'scripts/generate-version.js'),
    "require('./record.cjs');\n",
  );
  await fs.writeFile(
    path.join(root, 'scripts/deploy-asset-retention.mjs'),
    "import './record.cjs';\n",
  );
  await fs.writeFile(
    path.join(root, 'scripts/download-mobile-build.js'),
    "require('./record.cjs');\n",
  );
  const scripts = {};
  for (const env of ['dev', 'prod']) {
    scripts[`prebuild:${env}`] = sourcePackage.scripts[`prebuild:${env}`];
    scripts[`build:${env}`] = `node scripts/record.cjs build-${env}`;
    scripts[`postbuild:${env}`] = `node scripts/record.cjs post-${env}`;
  }
  scripts['upgrade:micro-apps'] = 'node scripts/record.cjs upgrade';
  scripts['sync:micro-apps'] = 'node scripts/record.cjs sync';
  scripts['build:prod:m'] = sourcePackage.scripts['build:prod:m'];
  await fs.writeFile(
    path.join(root, 'package.json'),
    JSON.stringify({ scripts }),
  );
  return { root, log };
}

async function runBuild(f, manager, env, fail = false) {
  const result = spawnSync(manager, ['run', `build:${env}`], {
    cwd: f.root,
    encoding: 'utf8',
    env: {
      ...process.env,
      FIXTURE_LOG: f.log,
      FIXTURE_FAIL_UPGRADE: fail ? '1' : '0',
    },
  });
  const raw = await fs.readFile(f.log, 'utf8');
  return { result, events: raw.trim().split('\n').map(JSON.parse) };
}

for (const manager of ['npm', 'pnpm']) {
  for (const env of ['dev', 'prod']) {
    test(`${manager} ${env} 打包前检查并升级两个子模块，再构建微应用`, async (t) => {
      const f = await fixture(t);
      const { result, events } = await runBuild(f, manager, env);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(events[0].phase, 'upgrade');
      assert.deepEqual(events[0].args, ['all']);
      const upgrade = events.findIndex((event) => event.phase === 'upgrade');
      const sync = events.findIndex((event) => event.phase === 'sync');
      const build = events.findIndex((event) => event.phase === `build-${env}`);
      assert.ok(upgrade < sync && sync < build, JSON.stringify(events));
      assert.ok(
        !events.some((event) => ['snapshot', 'merge'].includes(event.phase)),
      );
    });
  }
}

test('生产打包包含移动产物时也不执行旧资源快照或合并', async (t) => {
  const f = await fixture(t);
  const { result, events } = await runBuild(f, 'npm', 'prod:m');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(events[0], { phase: 'upgrade', args: ['all'] });
  assert.ok(events.some((event) => event.phase === 'build-prod'));
  assert.ok(
    !events.some((event) => ['snapshot', 'merge'].includes(event.phase)),
  );
});

test('无法获取或升级最新微应用时中止，不能继续构建旧版本', async (t) => {
  const f = await fixture(t);
  const { result, events } = await runBuild(f, 'npm', 'prod', true);
  assert.notEqual(result.status, 0);
  assert.deepEqual(
    events.map((event) => event.phase),
    ['upgrade'],
  );
});
