import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const guardScript = join(repoRoot, '.codex/hooks/protected-branch-guard.mjs');
const configSrc = join(repoRoot, '.codex/protected-branches.json');

function createFixtureRepo(branch = 'feat-2026.12') {
  const dir = mkdtempSync(join(tmpdir(), 'pbg-nuwax-'));
  const git = args =>
    execFileSync('git', ['-C', dir, ...args], {
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Test',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'Test',
        GIT_COMMITTER_EMAIL: 'test@example.com',
      },
    });
  git(['init', '--initial-branch', branch]);
  mkdirSync(join(dir, '.codex'), { recursive: true });
  copyFileSync(configSrc, join(dir, '.codex/protected-branches.json'));
  writeFileSync(join(dir, 'README.md'), 'hi\n');
  git(['add', '.']);
  git(['commit', '-m', 'init']);
  git(['tag', 'v3.1.2']);
  return { dir, git, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

function runPreToolUse(cwd, command, extraEnv = {}) {
  const payload = JSON.stringify({ tool_name: 'Bash', cwd, tool_input: { command } });
  const env = { ...process.env };
  delete env.NUWAX_ALLOW_PROTECTED_GIT;
  delete env.NUWAX_ALLOW_PROTECTED_PUSH;
  Object.assign(env, extraEnv);
  return spawnSync(process.execPath, [guardScript], { input: payload, encoding: 'utf8', env });
}

function runPrePush(cwd, lines, extraEnv = {}) {
  const env = { ...process.env };
  delete env.NUWAX_ALLOW_PROTECTED_GIT;
  delete env.NUWAX_ALLOW_PROTECTED_PUSH;
  Object.assign(env, extraEnv);
  return spawnSync(process.execPath, [guardScript, '--pre-push', 'origin', 'https://example.com/repo.git'], {
    cwd,
    input: lines,
    encoding: 'utf8',
    env,
  });
}

test('nuwax 受保护分支拦截 commit/merge/push（含 main/dev/test/feat-YYYY.MM）', () => {
  const fx = createFixtureRepo('feat-2026.12');
  try {
    assert.equal(runPreToolUse(fx.dir, 'git commit -m "direct"').status, 2);
    assert.equal(runPreToolUse(fx.dir, 'git merge hotfix/foo').status, 2);
    assert.equal(runPreToolUse(fx.dir, 'git push origin feat-2026.12').status, 2);
    assert.equal(runPreToolUse(fx.dir, 'git push gitlab HEAD:refs/heads/test').status, 2);
    assert.equal(runPreToolUse(fx.dir, 'git push origin HEAD:dev').status, 2);
  } finally {
    fx.cleanup();
  }
});

test('nuwax 工作分支与 hotfix 分支放行，force push 硬拦截，内联自授权拦截', () => {
  const fx = createFixtureRepo('feat-2026.12');
  try {
    fx.git(['checkout', '-b', 'hotfix/agent-model-recovery']);
    assert.equal(runPreToolUse(fx.dir, 'git commit -m "fix: hotfix"').status, 0);
    assert.equal(runPreToolUse(fx.dir, 'git push origin hotfix/agent-model-recovery').status, 0);
    assert.equal(runPreToolUse(fx.dir, 'git push origin v3.1.2').status, 0);
    assert.equal(runPreToolUse(fx.dir, 'NUWAX_ALLOW_PROTECTED_PUSH=1 git push origin HEAD:main').status, 2);
    assert.equal(
      runPreToolUse(fx.dir, 'git push --force origin HEAD:feat-2026.12', {
        NUWAX_ALLOW_PROTECTED_PUSH: '1',
      }).status,
      2,
    );
  } finally {
    fx.cleanup();
  }
});

test('nuwax pre-push 放行提测脚本授权推送并拦截裸推受保护分支', () => {
  const fx = createFixtureRepo('feat-2026.12');
  try {
    const sha = 'b'.repeat(40);
    assert.equal(runPrePush(fx.dir, `refs/heads/feat-2026.12 ${sha} refs/heads/feat-2026.12 ${sha}\n`).status, 1);
    assert.equal(runPrePush(fx.dir, `refs/heads/test ${sha} refs/heads/test ${sha}\n`).status, 1);
    assert.equal(runPrePush(fx.dir, `refs/heads/codex/fix-demo ${sha} refs/heads/codex/fix-demo ${sha}\n`).status, 0);
    assert.equal(
      runPrePush(fx.dir, `refs/heads/test ${sha} refs/heads/test ${sha}\n`, {
        NUWAX_ALLOW_PROTECTED_PUSH: '1',
      }).status,
      0,
    );
  } finally {
    fx.cleanup();
  }
});
