#!/usr/bin/env node
// 受保护分支硬拦截（同时支持 Codex/Claude/ZCode PreToolUse 与 git pre-push）。
// 策略源：目标仓根 .codex/protected-branches.json（缺失时 fail-open，不影响未接入仓库）。
// PreToolUse 协议：stdin 事件 JSON；exit 0 放行 / exit 2 阻断（stderr 返回拦截说明）。
// pre-push 协议：参数 --pre-push <remote> <url>，stdin 为 git pre-push ref 列表；exit 0 放行 / exit 1 阻断。
import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SHELL_TOOLS = new Set(['Bash', 'exec', 'exec_command', 'shell', 'shell_command']);
const ZERO_SHA = /^0{40,64}$/;

export function splitShellSegments(command) {
  const segments = [];
  let cur = '';
  let quote = null;
  let escaped = false;

  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    const next = command[i + 1];

    if (escaped) {
      cur += ch;
      escaped = false;
      continue;
    }
    if (quote === "'") {
      cur += ch;
      if (ch === "'") quote = null;
      continue;
    }
    if (ch === '\\') {
      cur += ch;
      escaped = true;
      continue;
    }
    if (quote === '"') {
      cur += ch;
      if (ch === '"') quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === ';' || ch === '\n') {
      if (cur.trim()) segments.push(cur.trim());
      cur = '';
      continue;
    }
    if ((ch === '&' && next === '&') || (ch === '|' && next === '|')) {
      if (cur.trim()) segments.push(cur.trim());
      cur = '';
      i++;
      continue;
    }
    if (ch === '|') {
      if (cur.trim()) segments.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) segments.push(cur.trim());
  return segments;
}

export function tokenizeSegment(segment) {
  const tokens = [];
  let cur = '';
  let quote = null;
  let escaped = false;
  let hasToken = false;

  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i];
    if (escaped) {
      cur += ch;
      escaped = false;
      hasToken = true;
      continue;
    }
    if (quote === "'") {
      if (ch === "'") quote = null;
      else cur += ch;
      hasToken = true;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escaped = true;
      hasToken = true;
      continue;
    }
    if (quote === '"') {
      if (ch === '"') quote = null;
      else cur += ch;
      hasToken = true;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      hasToken = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(cur);
        cur = '';
        hasToken = false;
      }
      continue;
    }
    cur += ch;
    hasToken = true;
  }
  if (hasToken) tokens.push(cur);
  return tokens;
}

export function stripLeadingEnvAndWrappers(tokens) {
  const inlineEnv = {};
  let i = 0;
  const assignRe = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;

  while (i < tokens.length) {
    const tok = tokens[i];
    const m = assignRe.exec(tok);
    if (m) {
      inlineEnv[m[1]] = m[2];
      i++;
      continue;
    }
    if (tok === 'env') {
      i++;
      while (i < tokens.length && (tokens[i].startsWith('-') || assignRe.test(tokens[i]))) {
        const em = assignRe.exec(tokens[i]);
        if (em) inlineEnv[em[1]] = em[2];
        i++;
      }
      continue;
    }
    if (tok === 'command' || tok === 'time' || tok === 'nohup') {
      i++;
      continue;
    }
    break;
  }

  return { inlineEnv, args: tokens.slice(i) };
}

export function parseGitInvocation(args, currentDir) {
  if (!args.length) return null;
  if (basename(args[0]) !== 'git') return null;

  let targetDir = currentDir;
  let i = 1;
  const globalWithValue = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env']);

  while (i < args.length) {
    const tok = args[i];
    if (!tok.startsWith('-')) break;
    if (tok === '-C' && i + 1 < args.length) {
      targetDir = resolve(targetDir, args[i + 1]);
      i += 2;
      continue;
    }
    if (tok.startsWith('-C') && tok.length > 2) {
      targetDir = resolve(targetDir, tok.slice(2));
      i++;
      continue;
    }
    if (globalWithValue.has(tok) && i + 1 < args.length) {
      i += 2;
      continue;
    }
    i++;
  }

  if (i >= args.length) return null;
  return {
    targetDir,
    subcmd: args[i],
    subArgs: args.slice(i + 1),
  };
}

function runGit(dir, gitArgs) {
  try {
    return execFileSync('git', ['-C', dir, ...gitArgs], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function isStrictlyTag(dir, name) {
  if (!name || name.startsWith('refs/')) return false;
  try {
    execFileSync('git', ['-C', dir, 'show-ref', '--verify', '--quiet', `refs/tags/${name}`], { stdio: 'ignore' });
  } catch {
    return false;
  }
  try {
    execFileSync('git', ['-C', dir, 'show-ref', '--verify', '--quiet', `refs/heads/${name}`], { stdio: 'ignore' });
    return false;
  } catch {
    return true;
  }
}

export function loadProtectedConfig(dir) {
  const repoRoot = runGit(dir, ['rev-parse', '--show-toplevel']);
  if (!repoRoot) return null;
  const cfgPath = resolve(repoRoot, '.codex', 'protected-branches.json');
  if (!existsSync(cfgPath)) return null;
  try {
    const raw = JSON.parse(readFileSync(cfgPath, 'utf8'));
    const patterns = (raw.protectedPatterns ?? []).map(p => new RegExp(p));
    return {
      repoRoot,
      repo: raw.repo ?? basename(repoRoot),
      patterns,
      envBypassCommit: raw.envBypassCommit ?? 'NUWAX_ALLOW_PROTECTED_GIT',
      envBypassPush: raw.envBypassPush ?? 'NUWAX_ALLOW_PROTECTED_PUSH',
      prRuleDoc: raw.prRuleDoc ?? 'AGENTS.md',
    };
  } catch {
    return null;
  }
}

export function isProtectedBranch(branch, patterns) {
  if (!branch) return false;
  return patterns.some(re => re.test(branch));
}

function stripHeadsPrefix(ref) {
  return ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) : ref;
}

export function parsePushTargets(subArgs, { currentBranch, localBranches, checkIsTag }) {
  let dryRun = false;
  let force = false;
  let deleteMode = false;
  let tagsFlag = false;
  let allFlag = false;
  let mirrorFlag = false;
  let afterDoubleDash = false;
  const positionals = [];
  const valueFlags = new Set(['--repo', '--receive-pack', '--exec', '-o', '--push-option']);

  for (let i = 0; i < subArgs.length; i++) {
    const tok = subArgs[i];
    if (!afterDoubleDash && tok === '--') {
      afterDoubleDash = true;
      continue;
    }
    if (!afterDoubleDash && tok.startsWith('-')) {
      if (tok === '--dry-run' || tok === '-n' || tok === '--help' || tok === '-h') dryRun = true;
      else if (
        tok === '-f' ||
        tok === '--force' ||
        tok === '--force-with-lease' ||
        tok.startsWith('--force-with-lease=') ||
        tok === '--force-if-includes'
      ) {
        force = true;
      } else if (tok === '-d' || tok === '--delete') deleteMode = true;
      else if (tok === '--tags') tagsFlag = true;
      else if (tok === '--all') allFlag = true;
      else if (tok === '--mirror') mirrorFlag = true;
      else if (valueFlags.has(tok) && i + 1 < subArgs.length) i++;
      continue;
    }
    positionals.push(tok);
  }

  if (dryRun) return { dryRun: true, force, targets: [] };

  const refspecs = positionals.length >= 2 ? positionals.slice(1) : [];
  const targets = [];

  if (allFlag || mirrorFlag) {
    for (const b of localBranches()) {
      targets.push({ branch: b, forced: force, deleted: false });
    }
    return { dryRun: false, force, targets };
  }

  if (refspecs.length === 0) {
    if (!tagsFlag && currentBranch) {
      targets.push({ branch: currentBranch, forced: force, deleted: false });
    }
    return { dryRun: false, force, targets };
  }

  for (const rawSpec of refspecs) {
    const specForced = rawSpec.startsWith('+');
    const spec = specForced ? rawSpec.slice(1) : rawSpec;
    if (!spec || spec.startsWith('refs/tags/')) continue;

    if (deleteMode) {
      if (!checkIsTag(spec)) {
        targets.push({ branch: stripHeadsPrefix(spec), forced: force || specForced, deleted: true });
      }
      continue;
    }

    if (spec.includes(':')) {
      const colonIdx = spec.indexOf(':');
      const lhs = spec.slice(0, colonIdx);
      const rhs = spec.slice(colonIdx + 1);
      if (lhs === '' && rhs) {
        // :branch -> delete remote branch
        if (!rhs.startsWith('refs/tags/') && !checkIsTag(rhs)) {
          targets.push({ branch: stripHeadsPrefix(rhs), forced: force || specForced, deleted: true });
        }
        continue;
      }
      if (rhs === '') {
        if (!lhs.startsWith('refs/tags/') && !checkIsTag(lhs)) {
          targets.push({ branch: stripHeadsPrefix(lhs), forced: force || specForced, deleted: true });
        }
        continue;
      }
      if (rhs.startsWith('refs/tags/')) continue;
      const targetBranch = rhs === 'HEAD' ? currentBranch : stripHeadsPrefix(rhs);
      if (targetBranch) {
        targets.push({ branch: targetBranch, forced: force || specForced, deleted: false });
      }
      continue;
    }

    if (spec === 'HEAD') {
      if (currentBranch) {
        targets.push({ branch: currentBranch, forced: force || specForced, deleted: false });
      }
      continue;
    }

    if (checkIsTag(spec)) continue;
    targets.push({ branch: stripHeadsPrefix(spec), forced: force || specForced, deleted: false });
  }

  return { dryRun: false, force, targets };
}

export function evaluateShellCommand(command, baseCwd, hostEnv = process.env) {
  let currentDir = baseCwd;
  const segments = splitShellSegments(command);

  for (const seg of segments) {
    const tokens = tokenizeSegment(seg);
    if (!tokens.length) continue;

    const { inlineEnv, args } = stripLeadingEnvAndWrappers(tokens);
    if (!args.length) continue;

    if (args[0] === 'cd' && args[1] && !args[1].startsWith('-')) {
      currentDir = resolve(currentDir, args[1]);
      continue;
    }

    const gitInv = parseGitInvocation(args, currentDir);
    if (!gitInv) continue;

    const { targetDir, subcmd, subArgs } = gitInv;
    if (!['commit', 'merge', 'cherry-pick', 'push'].includes(subcmd)) continue;

    const cfg = loadProtectedConfig(targetDir);
    if (!cfg) continue;

    const triedInlineBypass =
      Object.hasOwn(inlineEnv, cfg.envBypassCommit) || Object.hasOwn(inlineEnv, cfg.envBypassPush);
    const currentBranch = runGit(targetDir, ['symbolic-ref', '--quiet', '--short', 'HEAD']);

    if (subcmd === 'commit' || subcmd === 'merge' || subcmd === 'cherry-pick') {
      if (subArgs.some(a => ['--dry-run', '--abort', '--quit', '--help', '-h'].includes(a))) continue;
      if (isProtectedBranch(currentBranch, cfg.patterns)) {
        if (hostEnv[cfg.envBypassCommit] === '1') continue;
        return {
          blocked: true,
          reason:
            `[protected-branch-guard:${cfg.repo}] 禁止在受保护分支「${currentBranch}」上直接执行 git ${subcmd}。\n` +
            `· 正确做法：切出工作分支（如 codex/<type>-<slug>），提交并推送后开 GitHub PR（见 ${cfg.prRuleDoc}）。\n` +
            (triedInlineBypass
              ? `· 检测到命令内联设置绕过环境变量，agent 不得自行授权放行。\n`
              : '') +
            `· 人工授权例外（仅人执行）：在宿主终端先 export ${cfg.envBypassCommit}=1。`,
        };
      }
      continue;
    }

    if (subcmd === 'push') {
      const parsed = parsePushTargets(subArgs, {
        currentBranch,
        localBranches: () =>
          runGit(targetDir, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/'])
            .split('\n')
            .filter(Boolean),
        checkIsTag: name => isStrictlyTag(targetDir, name),
      });
      if (parsed.dryRun) continue;

      const hits = parsed.targets.filter(t => isProtectedBranch(t.branch, cfg.patterns));
      if (!hits.length) continue;

      const anyForced = parsed.force || hits.some(h => h.forced);
      const names = [...new Set(hits.map(h => h.branch))].join(', ');
      if (anyForced) {
        return {
          blocked: true,
          reason:
            `[protected-branch-guard:${cfg.repo}] 硬禁止向受保护分支（${names}）强制推送（force push），不受环境变量豁免。`,
        };
      }
      if (hostEnv[cfg.envBypassPush] === '1' || hostEnv[cfg.envBypassCommit] === '1') continue;
      return {
        blocked: true,
        reason:
          `[protected-branch-guard:${cfg.repo}] 禁止直接推送受保护分支（${names}）。\n` +
          `· 正确做法：推送工作分支（如 codex/<type>-<slug>）并开 GitHub PR 合入（见 ${cfg.prRuleDoc}）。\n` +
          (triedInlineBypass
            ? `· 检测到命令内联设置绕过环境变量，agent 不得自行授权放行。\n`
            : '') +
          `· 人工授权例外（仅人执行）：在宿主终端先 export ${cfg.envBypassPush}=1。`,
      };
    }
  }

  return { blocked: false };
}

export function evaluatePrePushStdin(stdinText, cwd, remoteName = 'origin', hostEnv = process.env) {
  const cfg = loadProtectedConfig(cwd);
  if (!cfg) return { blocked: false };

  if (hostEnv[cfg.envBypassPush] === '1' || hostEnv[cfg.envBypassCommit] === '1') {
    return { blocked: false };
  }

  const blocked = [];
  for (const rawLine of stdinText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 4) continue;
    const [, localSha, remoteRef] = parts;
    if (!remoteRef.startsWith('refs/heads/')) continue;
    const branch = remoteRef.slice('refs/heads/'.length);
    if (isProtectedBranch(branch, cfg.patterns)) {
      blocked.push({ branch, deleted: ZERO_SHA.test(localSha) });
    }
  }

  if (!blocked.length) return { blocked: false };
  const desc = blocked.map(b => (b.deleted ? `${b.branch}（删除）` : b.branch)).join(', ');
  return {
    blocked: true,
    reason:
      `❌ [pre-push:${cfg.repo}] 拒绝向远端 ${remoteName} 直接推送受保护分支：${desc}\n` +
      `   请改用工作分支（codex/<type>-<slug> 或 feat/fix 分支）推送并提 GitHub PR（见 ${cfg.prRuleDoc}）。\n` +
      `   仅人工授权的发版/提测例外可放行：NUWAX_ALLOW_PROTECTED_PUSH=1 git push ...`,
  };
}

function readStdin() {
  try {
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function main() {
  const argv = process.argv.slice(2);
  if (argv[0] === '--pre-push') {
    const remoteName = argv[1] || 'origin';
    const stdinText = readStdin();
    const res = evaluatePrePushStdin(stdinText, process.cwd(), remoteName, process.env);
    if (res.blocked) {
      console.error(res.reason);
      process.exit(1);
    }
    process.exit(0);
  }

  let ev;
  try {
    ev = JSON.parse(readStdin());
  } catch {
    process.exit(0);
  }

  const tool = ev.tool_name ?? '';
  if (!SHELL_TOOLS.has(tool)) process.exit(0);

  const command = String(ev.tool_input?.command ?? ev.tool_input?.cmd ?? '');
  if (!command) process.exit(0);

  const cwd =
    ev.cwd ||
    process.env.CODEX_PROJECT_DIR ||
    process.env.ZCODE_PROJECT_DIR ||
    process.env.CLAUDE_PROJECT_DIR ||
    process.cwd();

  const res = evaluateShellCommand(command, cwd, process.env);
  if (res.blocked) {
    console.error(res.reason);
    process.exit(2);
  }
  process.exit(0);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
