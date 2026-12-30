import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const NON_INTERNAL_REMOTE = /(?:github\.com|gitee\.com)/i;

function runGit(root, args, { allowFailure = false } = {}) {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        LC_ALL: 'C',
        GIT_TERMINAL_PROMPT: '0',
        GCM_INTERACTIVE: 'never',
      },
    }).trim();
  } catch (error) {
    if (allowFailure) return null;
    const details = String(error.stderr || error.message).trim();
    throw new Error(`git ${args.join(' ')} 失败: ${details}`);
  }
}

/** 按 gitlab 优先列出非 GitHub/Gitee 的内网远端。 */
export function listInternalRemotes(root) {
  const names = (runGit(root, ['remote']) || '')
    .split(/\s+/)
    .filter(Boolean);
  const internal = names.filter((name) => {
    const url = runGit(root, ['remote', 'get-url', name], {
      allowFailure: true,
    });
    return url && !NON_INTERNAL_REMOTE.test(url);
  });
  return internal.sort((left, right) => {
    if (left === 'gitlab') return -1;
    if (right === 'gitlab') return 1;
    return 0;
  });
}

/**
 * 找到最新的 test 分支引用。
 * 优先 fetch 内网远端（可用 NUWAX_PC_WEB_TEST_REMOTE 指定）；拉取失败或无远端时回退本地 test。
 */
export function resolveLatestTestRef(
  root,
  { env = process.env, log = () => {} } = {},
) {
  const configured = String(env.NUWAX_PC_WEB_TEST_REMOTE ?? '').trim();
  const remotes = configured ? [configured] : listInternalRemotes(root);
  if (remotes.length > 0) {
    for (const remote of remotes) {
      const fetched = runGit(
        root,
        [
          'fetch',
          '--no-tags',
          remote,
          `+refs/heads/test:refs/remotes/${remote}/test`,
        ],
        { allowFailure: true },
      );
      if (fetched !== null) {
        return {
          ref: `refs/remotes/${remote}/test`,
          source: `远端 ${remote}/test`,
        };
      }
      log(`[pc-web-artifact:publish] 拉取 ${remote}/test 失败，尝试下一个来源`);
    }
    throw new Error(
      '无法获取最新 test 分支：内网远端没有可用的 test，或拉取失败；请先确认提测已推送 test',
    );
  }
  if (
    runGit(root, ['rev-parse', '--verify', 'refs/heads/test^{commit}'], {
      allowFailure: true,
    })
  ) {
    return { ref: 'refs/heads/test', source: '本地 test 分支' };
  }
  throw new Error(
    '未找到 test 分支：请先执行 deploy_test_clean.sh 提测，或确认内网远端可拉取 test',
  );
}

function testSourceBranch(root, testRef, sourceCommit) {
  const head = runGit(root, ['rev-parse', 'HEAD'], { allowFailure: true });
  const currentBranch = runGit(
    root,
    ['symbolic-ref', '--quiet', '--short', 'HEAD'],
    { allowFailure: true },
  );
  if (head === sourceCommit && currentBranch) return currentBranch;
  const subject = runGit(root, ['show', '-s', '--format=%s', testRef], {
    allowFailure: true,
  });
  const matched = subject?.match(/^chore\(deploy\): build test from (.+)@[0-9a-f]{7,}$/);
  return matched ? matched[1] : 'test';
}

/**
 * 从指定 test 引用提取 dist 到临时目录，并返回与产物对应的源提交信息。
 * 调用方用完后必须执行 cleanup()。
 */
export function extractTestDist(root, testRef) {
  const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'nuwax-pc-web-test-dist-'),
  );
  const cleanup = () =>
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  try {
    const archive = path.join(temporaryDirectory, 'dist.tar');
    runGit(root, [
      'archive',
      '--format=tar',
      `--output=${archive}`,
      testRef,
      'dist',
    ]);
    execFileSync('tar', ['-xf', archive, '-C', temporaryDirectory], {
      stdio: 'ignore',
    });
    fs.rmSync(archive, { force: true });

    const distDir = path.join(temporaryDirectory, 'dist');
    const versionPath = path.join(distDir, 'version.json');
    if (!fs.existsSync(versionPath)) {
      throw new Error(`${testRef} 不包含 dist/version.json`);
    }
    let versionInfo;
    try {
      versionInfo = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
    } catch {
      throw new Error(`${testRef} 的 dist/version.json 不是有效 JSON`);
    }
    const distHash = String(versionInfo.gitHash ?? '').toLowerCase();
    if (!/^[0-9a-f]{7,40}$/.test(distHash)) {
      throw new Error(`${testRef} 的 dist/version.json 缺少有效 gitHash`);
    }
    const sourceCommit = (
      runGit(root, ['rev-parse', '--verify', `${distHash}^{commit}`], {
        allowFailure: true,
      }) || ''
    ).toLowerCase();
    if (!/^[0-9a-f]{40}$/.test(sourceCommit)) {
      throw new Error(`无法解析 ${testRef} 产物对应的源提交 ${distHash}`);
    }
    const ancestorOk =
      runGit(root, ['merge-base', '--is-ancestor', sourceCommit, testRef], {
        allowFailure: true,
      }) !== null;
    if (!ancestorOk) {
      throw new Error(
        `${testRef} 的 dist 源提交 ${sourceCommit.slice(0, 12)} 不在该分支历史中`,
      );
    }
    return {
      distDir,
      commit: sourceCommit,
      branch: testSourceBranch(root, testRef, sourceCommit),
      dirty: false,
      cleanup,
    };
  } catch (error) {
    cleanup();
    throw error;
  }
}

export function resolveLatestTestDist(root, options = {}) {
  const { ref, source } = resolveLatestTestRef(root, options);
  const dist = extractTestDist(root, ref);
  try {
    const head = runGit(root, ['rev-parse', 'HEAD'], {
      allowFailure: true,
    });
    if (!head) {
      throw new Error('当前无法取得 HEAD，请先检出一个本地分支');
    }
    const sourceIsAncestorOfHead =
      runGit(
        root,
        ['merge-base', '--is-ancestor', dist.commit, head],
        { allowFailure: true },
      ) !== null;
    if (!sourceIsAncestorOfHead) {
      throw new Error(
        `最新 test 分支的产物来自 ${dist.commit.slice(0, 12)}，` +
          '比当前分支更新或包含当前分支没有的提交；请先同步当前分支后再发布',
      );
    }
    return { ...dist, testRef: ref, source, head };
  } catch (error) {
    dist.cleanup();
    throw error;
  }
}
