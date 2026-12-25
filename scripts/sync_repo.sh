#!/bin/bash
#
# scripts/sync_repo.sh —— 同步本地仓库：拉取所有远端、快进当前分支、合入最新版本分支；
# 远端历史被重写后，先把本地分支逐个迁到新历史（分支上的提交重放到新历史上，未提交的改动保留）。
#
# 用法（在仓库任意目录下运行一次即可）：
#   bash scripts/sync_repo.sh
# 当前分支上还没有这个文件时，直接用远端版本分支上的那一份（origin 换成你的远端名）：
#   bash <(git show origin/feat-2026.12.24:scripts/sync_repo.sh)
#
# 不假设远端叫什么名字：origin 指向 GitHub 还是内网 GitLab、或者另起名，都按实际配置处理。
# 只读取远端、只改本地分支指针和标签，不推送。每个被移动的分支都先在 refs/sync-backup/<时间>/ 留一份旧指针。
#
#   --dry-run            只打印将要做什么（仍会 git fetch）
#   --no-merge           不把最新版本分支合进当前分支
#   --version-branch X   指定要合入的版本分支（默认取远端上日期最新的 feat-YYYY.M.D）
#   --rewritten          脚本找不到重写记录、但远端确实重写过时，明确按「已重写」迁移（所有远端都按已重写处理）
#   --prune-backups      删除本脚本以前留下的备份引用
#
# 「远端被重写」只认硬证据：主干类分支（main / dev / feat-YYYY.M.D）的远端跟踪引用出现过非快进更新，
# 且被替掉的旧提交在新历史里有内容相同的对应提交。没有证据就不迁移，所以平时有人在功能分支上
# rebase 过也不会被误判。旧、新两段历史共用早期提交，光靠「是不是祖先」分不出来，因此用证据里的
# 新旧顶端圈出「只属于旧历史的提交」，再判断每个远端引用属于哪段历史。
#
# 找旧提交在新历史里的对应提交：按「作者邮箱 + 作者时间 + 提交时间」找到内容相同的提交，再比对文件树
# （去掉历史重写时删掉的三类路径后必须完全一致）。历史里有一批在两条线上各存一份的重复提交，光看内容
# 分不出来，依次定：
#   ① 分支对应的远端分支：旧提交在它重写前的历史里，候选里恰好一个在它现在的历史里
#   ② 主干一侧：候选里恰好一个在主干的历史里（两条线上的孪生提交文件内容完全相同，接到主干这一侧以后合并更干净）
#   ③ 沿第一父提交逐层对照
# 都定不了就不动这个分支，只提示。
#
# 迁移分支时，分支自己的提交（旧基点之上的第一父链，含合并提交）逐个复制到新基点上：文件树就是原提交的文件树
# 去掉被删路径，作者、时间、说明原样保留，复制后变空的跳过；合并提交退化成普通提交，内容就是那次合并带进来的
# 全部改动。每一步的内容都与原分支逐字节一致，所以不会冲突，分支上提交过的构建产物也不会被带回新历史。
#
# 兼容 macOS 自带的 bash 3.2，不依赖 bash 4 的特性。

set -u

DRY_RUN=0
DO_MERGE=1
FORCE_REWRITTEN=0
PRUNE_BACKUPS=0
VERSION_BRANCH=""
TAB="$(printf '\t')"
FEAT_RE='^feat-[0-9][0-9][0-9][0-9]\.[0-9]+\.[0-9]+$'
MAX_CHAIN=2000
MAX_REACH=30000
ATTENTION=0

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --no-merge) DO_MERGE=0 ;;
    --rewritten) FORCE_REWRITTEN=1 ;;
    --prune-backups) PRUNE_BACKUPS=1 ;;
    --version-branch)
      [ $# -ge 2 ] || { echo "--version-branch 后面要跟分支名" >&2; exit 2; }
      VERSION_BRANCH="$2"
      shift
      ;;
    -h | --help)
      # 脚本是普通文件时，用法说明就取文件头的注释；经管道运行（例如 bash <(git show …)）时读不到自己，用下面的简版
      if [ -f "$0" ]; then
        sed -n '3,/^$/p' "$0" | sed 's/^# \{0,1\}//'
      else
        cat <<'USAGE'
scripts/sync_repo.sh —— 同步本地仓库：拉取所有远端、快进当前分支、合入最新版本分支；
远端历史被重写后，先把本地分支逐个迁到新历史（分支上的提交按原内容复制，未提交的改动保留）。

用法：bash scripts/sync_repo.sh [--dry-run] [--no-merge] [--version-branch X] [--rewritten] [--prune-backups]
当前分支上没有这个文件时：bash <(git show origin/feat-2026.12.24:scripts/sync_repo.sh)

  --dry-run            只打印将要做什么（仍会 git fetch）
  --no-merge           不把最新版本分支合进当前分支
  --version-branch X   指定要合入的版本分支（默认取远端上日期最新的 feat-YYYY.M.D）
  --rewritten          脚本找不到重写记录、但远端确实重写过时，明确按「已重写」迁移（所有远端都按已重写处理）
  --prune-backups      删除本脚本以前留下的备份引用
USAGE
      fi
      exit 0
      ;;
    *) echo "未知参数：$1（--help 查看用法）" >&2; exit 2 ;;
  esac
  shift
done

log() { printf '%s\n' "$*"; }
warn() {
  printf '⚠️  %s\n' "$*" >&2
  ATTENTION=1
}
die() { printf '❌ %s\n' "$*" >&2; exit 1; }
# 会改动本地状态的命令都走 run()：--dry-run 时只打印
run() {
  if [ "$DRY_RUN" = 1 ]; then printf '   [演练] %s\n' "$*"; return 0; fi
  "$@"
}

TOP="$(git rev-parse --show-toplevel 2>/dev/null)" || die "这里不是 Git 仓库，请在 nuwax 仓库里运行"
cd "$TOP" || exit 1
GIT_DIR="$(git rev-parse --absolute-git-dir)"
for state in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD BISECT_LOG rebase-merge rebase-apply; do
  [ -e "$GIT_DIR/$state" ] && die "仓库正处在合并 / 变基 / 挑拣的中途（存在 ${state}），请先完成或中止"
done

TMP="$(mktemp -d "${TMPDIR:-/tmp}/nuwax-sync-repo.XXXXXX")" || die "无法创建临时目录"
cleanup() { rm -rf "${TMP}"; }
trap cleanup EXIT

if [ "$PRUNE_BACKUPS" = 1 ]; then
  count=0
  while IFS= read -r ref; do
    [ -n "$ref" ] || continue
    run git update-ref -d "$ref"
    count=$((count + 1))
  done < <(git for-each-ref --format='%(refname)' refs/sync-backup/)
  log "已删除 ${count} 个备份引用。旧历史的对象要垃圾回收后才会释放，需要回收空间时执行："
  log "    git reflog expire --expire=now --all && git gc --prune=now"
  exit 0
fi

REMOTES="$(git remote)"
[ -n "$REMOTES" ] || die "这个仓库没有配置任何远端"

# 远端引用表：提交号 \t 远端 \t 分支或标签名
remote_table() {
  local r
  for r in ${REMOTES}; do
    git for-each-ref --format="%(objectname)%09${r}%09%(refname:lstrip=3)" "refs/remotes/${r}/"
  done
}
# 主干类分支：集成分支和按日期命名的版本分支
mainline_rows() {
  awk -F'\t' -v re="${FEAT_RE}" '
    $3 == "main" || $3 == "master" || $3 == "develop" || $3 == "dev" || $3 ~ re' "$1"
}
is_mainline() { [[ "$1" =~ ^(main|master|develop|dev)$ ]] || [[ "$1" =~ ${FEAT_RE} ]]; }
is_ancestor() { git merge-base --is-ancestor "$1" "$2" >/dev/null 2>&1; }
# 本地分支在远端上的同名分支：有上游配置且上游就是普通分支时，用上游的名字
tracked_name() {
  local merge
  merge="$(git config --get "branch.${1}.merge" 2>/dev/null)"
  case "${merge}" in refs/heads/*) printf '%s\n' "${merge#refs/heads/}" ;; *) printf '%s\n' "$1" ;; esac
}

CURRENT="$(git symbolic-ref -q --short HEAD 2>/dev/null || true)"
UPSTREAM_REF=""
UP_REMOTE=""
if [ -n "${CURRENT}" ]; then
  UPSTREAM_REF="$(git rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null || true)"
  if [ -n "${UPSTREAM_REF}" ] && git rev-parse -q --verify "${UPSTREAM_REF}" >/dev/null 2>&1; then
    UP_REMOTE="${UPSTREAM_REF%%/*}"
  else
    UPSTREAM_REF=""
  fi
fi

# ---------- 1. 拉取所有远端 ----------
# 先记下主干类分支的远端引用，拉取后对比，就能看出这次拉取有没有带来「非快进」更新。
remote_table >"${TMP}/remote-refs.tsv"
mainline_rows "${TMP}/remote-refs.tsv" >"${TMP}/before.tsv"
fetched=""
for r in ${REMOTES}; do
  if git fetch --prune --quiet "${r}" 2>"${TMP}/fetch.err"; then
    fetched="${fetched} ${r}"
  else
    warn "拉取远端 ${r} 失败，先跳过：$(tail -n 1 "${TMP}/fetch.err" | cut -c1-160)"
  fi
done
[ -n "${fetched}" ] || die "所有远端都拉取失败，请检查网络或凭据后重试"
log "✅ 已拉取远端：${fetched# }"
remote_table >"${TMP}/remote-refs.tsv"

# ---------- 2. 远端历史有没有被重写 ----------
# 提交的「内容键」：作者邮箱 + 作者时间 + 提交时间。重写历史会保留这三项，所以旧提交能靠它找到对应的新提交。
# 给一批提交号分类。$1 是键表；从标准输入读提交号；输出「提交号 \t 状态」。
# SAME：本身就在键表里（已经在新历史里）；LOCAL：键表里没有内容相同的（分支上自己的提交）；
# 否则是内容相同的对应提交，可能有多个（空格分隔）。
status_of() {
  cat >"${TMP}/ids.txt"
  [ -s "${TMP}/ids.txt" ] || return 0
  git log --no-walk=unsorted --format='%H%x09%ae%x09%at%x09%ct' --stdin <"${TMP}/ids.txt" >"${TMP}/query.tsv"
  [ -s "${TMP}/query.tsv" ] || return 0
  awk -F'\t' '
    NR == FNR {
      key = tolower($2) SUBSEP $3 SUBSEP $4
      idx[key] = ((key in idx) ? idx[key] " " : "") $1
      own[$1] = 1
      next
    }
    {
      key = tolower($2) SUBSEP $3 SUBSEP $4
      n = 0; twins = ""
      if (key in idx) {
        m = split(idx[key], shas, " ")
        delete used
        for (i = 1; i <= m; i++) if (shas[i] != $1 && !(shas[i] in used)) { used[shas[i]] = 1; n++; twins = twins (n > 1 ? " " : "") shas[i] }
      }
      if ($1 in own) print $1 "\tSAME"
      else if (n > 0) print $1 "\t" twins
      else print $1 "\tLOCAL"
    }' "$1" "${TMP}/query.tsv"
}

# 历史重写时从全部历史里去掉的三类路径：构建产物、一份误提交的 node_modules、一个测试用 pptx
REMOVED_PATHS=(':(exclude)dist' ':(exclude)copilotkit-poc/node_modules' ':(exclude)public/converted/test.pptx')
# 两个提交去掉这三类路径后文件树是否完全一致。重写只删文件，所以真正的对应提交其余内容与旧提交逐字节相同；
# 历史里同一秒生成的、内容并不相同的提交靠这一步排除。
same_tree() { git diff --quiet --no-renames "$1" "$2" -- . "${REMOVED_PATHS[@]}" >/dev/null 2>&1; }

# $1 提交在 $2 键表里的对应提交：内容相同的恰好一个、并且文件树一致时输出它，否则无输出。
twin_of() {
  local found hits="" t
  found="$(printf '%s\n' "$1" | status_of "$2" | cut -f2)"
  case "${found}" in '' | SAME | LOCAL) return 0 ;; esac
  for t in ${found}; do same_tree "$1" "${t}" && hits="${hits} ${t}"; done
  hits="${hits# }"
  case "${hits}" in '' | *' '*) return 0 ;; esac
  printf '%s\n' "${hits}"
}

# $1 提交沿第一父提交往上，第一个有「文件树一致且唯一」的对应提交的提交，输出那个对应提交。
# 它本身就在键表里（这段历史没被替换）、或者找不到时无输出。分支顶端本身常是被整体删除的提交
# （只改过构建产物，重写后变空被去掉），所以要往上找。
nearest_image() { # $1 提交  $2 键表  $3 最多回溯几个提交
  local commit status
  while IFS="${TAB}" read -r commit status; do
    [ "${status}" != SAME ] || return 0
    [ "${status}" = LOCAL ] && continue
    case "${status}" in *' '*) status="$(twin_of "${commit}" "$2")" ;; esac
    [ -n "${status}" ] && printf '%s\n' "${status}"
    return 0
  done < <(git rev-list --first-parent --max-count="$3" "$1" | status_of "$2")
}

# <远端跟踪引用> 最近一次非快进更新：被改成与旧值没有祖先关系的新值。输出「旧值 新值」，没有则无输出。
# 直接读引用日志原文：每一行本身就记着这次更新前的值和更新后的值，不依赖更早的记录还在不在。
last_forced_update() {
  local log line old new lines=() i
  log="$(git rev-parse --git-path "logs/$1" 2>/dev/null)" || return 0
  [ -f "${log}" ] || return 0
  while IFS= read -r line; do lines+=("${line}"); done <"${log}"
  i=$(( ${#lines[@]} - 1 ))
  while [ "${i}" -ge 0 ]; do
    read -r old new _ <<<"${lines[$i]}"
    i=$((i - 1))
    [ -n "${new}" ] && [ "${old}" != "${new}" ] || continue
    git cat-file -e "${old}^{commit}" 2>/dev/null || continue
    is_ancestor "${old}" "${new}" && continue
    printf '%s %s\n' "${old}" "${new}"
    return 0
  done
}

# 某个远端上全部提交的键表。按远端分开建：没重写过的远端（例如个人 fork）、或者同一个远端上没参与重写的
# 分支（例如内网 test）还留着旧提交，不能让它们把旧提交说成「还在这个远端的历史里」。
remote_keys() {
  local table="${TMP}/keys-${1}.tsv"
  [ -s "${table}" ] || git log --remotes="$1" --format='%H%x09%ae%x09%at%x09%ct%x09%s' >"${table}"
  printf '%s\n' "${table}"
}

# 候选证据「旧值 → 新值」记成「旧值 新值 远端 分支名」，来自三处：这次拉取带来的非快进更新、
# 以前拉取留在引用日志里的非快进更新、以及本地主干类分支的顶端。
: >"${TMP}/pairs.tsv"
while IFS="${TAB}" read -r old r name; do
  [ -n "${old}" ] || continue
  new="$(awk -F'\t' -v r="${r}" -v n="${name}" '$2 == r && $3 == n { print $1; exit }' "${TMP}/remote-refs.tsv")"
  [ -n "${new}" ] && [ "${new}" != "${old}" ] || continue
  is_ancestor "${old}" "${new}" && continue
  printf '%s\t%s\t%s\t%s\n' "${old}" "${new}" "${r}" "${name}" >>"${TMP}/pairs.tsv"
done <"${TMP}/before.tsv"
while IFS="${TAB}" read -r sha r name; do
  awk -F'\t' -v r="${r}" -v n="${name}" '$3 == r && $4 == n' "${TMP}/pairs.tsv" | grep -q . && continue
  pair="$(last_forced_update "refs/remotes/${r}/${name}")"
  [ -n "${pair}" ] || continue
  printf '%s\t%s\t%s\t%s\n' "${pair%% *}" "${pair#* }" "${r}" "${name}" >>"${TMP}/pairs.tsv"
done < <(mainline_rows "${TMP}/remote-refs.tsv")
while IFS="${TAB}" read -r sha r name; do
  case "${name}" in main | master | develop | dev | feat-[0-9][0-9][0-9][0-9].*) ;; *) continue ;; esac
  tip="$(git rev-parse -q --verify "refs/heads/${name}" 2>/dev/null)" || continue
  # 本地顶端仍是这个远端同名分支的祖先：只是落后，不是被重写
  if is_ancestor "${tip}" "${sha}"; then continue; fi
  printf '%s\t%s\t%s\t%s\n' "${tip}" "${sha}" "${r}" "${name}" >>"${TMP}/pairs.tsv"
done <"${TMP}/remote-refs.tsv"

# 每条候选都要核实：旧值（或它往上的提交）在这个远端现在的历史里有一个文件树一致的对应提交，并且它落在新值的
# 历史里——也就是这次更新只是把同一段历史换了个写法。
: >"${TMP}/evidence.tsv"
while IFS="${TAB}" read -r old new r name; do
  [ -n "${old}" ] || continue
  image="$(nearest_image "${old}" "$(remote_keys "${r}")" 50)"
  [ -n "${image}" ] || continue
  { [ "${image}" = "${new}" ] || is_ancestor "${image}" "${new}"; } || continue
  printf '%s\t%s\t%s\n' "${old}" "${new}" "${r}" >>"${TMP}/evidence.tsv"
done <"${TMP}/pairs.tsv"

# 发生过重写的远端才是「新历史」的来源；没重写过的远端（例如个人 fork）不参与比对，免得旧提交冒充对应提交。
REWRITTEN=0
CANONICAL=" "
if [ -s "${TMP}/evidence.tsv" ]; then
  CANONICAL=" $(cut -f3 "${TMP}/evidence.tsv" | sort -u | tr '\n' ' ')"
  REWRITTEN=1
elif [ "${FORCE_REWRITTEN}" = 1 ]; then
  CANONICAL=" $(printf '%s\n' ${REMOTES} | sort -u | tr '\n' ' ')"
  REWRITTEN=1
fi
: >"${TMP}/index.tsv"
NEW_MAIN_TIPS=""

if [ "${REWRITTEN}" = 1 ]; then
  # 标签指向的提交也被重写了。普通 fetch 不改动已有的标签（只会提示 would clobber existing tag），这里强制对齐。
  for r in ${CANONICAL}; do
    run git fetch --quiet --force --tags "${r}" || warn "同步远端 ${r} 的标签失败，本地标签可能还指向旧提交"
  done

  # 用证据里的新旧顶端各圈出一段历史：O 只在旧历史里，N 只在新历史里，B 两边都有（两段共用的早期提交）。
  : >"${TMP}/sets.txt"
  if [ -s "${TMP}/evidence.tsv" ]; then
    # shellcheck disable=SC2046
    git rev-list $(cut -f1 "${TMP}/evidence.tsv" | sort -u) | sed "s/^/O${TAB}/" >>"${TMP}/sets.txt"
  fi
  new_tips="$(mainline_rows "${TMP}/remote-refs.tsv" | awk -F'\t' -v c="${CANONICAL}" 'index(c, " " $2 " ") { print $1 }')"
  if [ -s "${TMP}/evidence.tsv" ]; then
    new_tips="${new_tips} $(cut -f2 "${TMP}/evidence.tsv" | sort -u | tr '\n' ' ')"
  fi
  # shellcheck disable=SC2086
  git rev-list ${new_tips} | sed "s/^/N${TAB}/" >>"${TMP}/sets.txt"
  awk -F'\t' '
    { if (($2 in seen) && seen[$2] != $1) seen[$2] = "B"; else if (!($2 in seen)) seen[$2] = $1 }
    END { for (s in seen) print seen[s] "\t" s }' "${TMP}/sets.txt" >"${TMP}/sets-merged.txt"

  # 新历史的键表只收录「新历史里的远端引用」能到达的提交。内网 test 这类没参与重写的分支还在旧历史上：
  # 从它的顶端能走到只属于旧历史的提交（O），重写过的引用则一个也走不到。没有证据、由 --rewritten 指定时
  # 只能按内容判断：顶端还带着被删路径的引用当作旧引用。
  awk -F'\t' -v c="${CANONICAL}" 'index(c, " " $2 " ") { print $1 }' "${TMP}/remote-refs.tsv" |
    sed 's/$/^{commit}/' | xargs git rev-parse 2>/dev/null | grep -E '^[0-9a-f]{40,64}$' | sort -u >"${TMP}/tips.txt"
  : >"${TMP}/new-ref-tips.txt"
  while read -r commit; do
    if [ -s "${TMP}/evidence.tsv" ]; then
      is_old="$(git rev-list --max-count="${MAX_REACH}" "${commit}" |
        awk 'NR == FNR { if ($1 == "O") old[$2] = 1; next } ($0 in old) { print "O"; exit }' "${TMP}/sets-merged.txt" -)"
    else
      is_old="$(git ls-tree -r --name-only "${commit}" -- dist copilotkit-poc/node_modules public/converted/test.pptx 2>/dev/null | head -n 1)"
    fi
    [ -z "${is_old}" ] || continue
    printf '%s\n' "${commit}" >>"${TMP}/new-ref-tips.txt"
  done <"${TMP}/tips.txt"
  if [ -s "${TMP}/new-ref-tips.txt" ]; then
    # shellcheck disable=SC2046
    git log --format='%H%x09%ae%x09%at%x09%ct%x09%s' $(cat "${TMP}/new-ref-tips.txt") >"${TMP}/index.tsv"
  fi

  NEW_MAIN_TIPS="$({ cut -f2 "${TMP}/evidence.tsv"
    mainline_rows "${TMP}/remote-refs.tsv" | awk -F'\t' -v c="${CANONICAL}" 'index(c, " " $2 " ") { print $1 }'
  } | sort -u | tr '\n' ' ')"
fi

# ---------- 3. 远端历史被重写过：把本地分支迁到新历史 ----------
# 沿分支的第一父提交往回走，第一个「新历史里有对应提交」的提交就是旧基点，它上面的是分支自己的提交。
classify_chain() { # $1 顶端  $2 最多回溯几个提交 → NEW | NONE | 旧基点<TAB>候选（空格分隔）
  local commit status
  while IFS="${TAB}" read -r commit status; do
    case "${status}" in
      SAME) printf 'NEW\n'; return 0 ;;
      LOCAL) ;;
      *) printf '%s\t%s\n' "${commit}" "${status}"; return 0 ;;
    esac
  done < <(git rev-list --first-parent --max-count="$2" "$1" | status_of "${TMP}/index.tsv")
  printf 'NONE\n'
}
classify_branch() {
  local verdict
  verdict="$(classify_chain "$1" 80)"
  [ "${verdict}" != NONE ] || verdict="$(classify_chain "$1" "${MAX_CHAIN}")"
  printf '%s\n' "${verdict}"
}

# 规则①用到的「分支对应的远端分支」（只看历史被重写过的远端）。每行「重写前的顶端 现在的顶端」。
# 重写前的顶端取自引用日志里最近一次非快进更新，并且要核实这次更新是保内容的重写：旧顶端有一个
# 文件树一致的对应提交，且落在现在的顶端的历史里。当前分支上游所在的远端排最前。
tracked_pairs() { # $1 本地分支名
  local remote_name r sha old image
  remote_name="$(tracked_name "$1")"
  { [ -z "${UP_REMOTE}" ] || printf '%s\n' "${UP_REMOTE}"; printf '%s\n' "${REMOTES}"; } |
    awk '!seen[$0]++' |
    while read -r r; do
      case "${CANONICAL}" in *" ${r} "*) ;; *) continue ;; esac
      sha="$(awk -F'\t' -v r="${r}" -v n="${remote_name}" '$2 == r && $3 == n { print $1; exit }' "${TMP}/remote-refs.tsv")"
      [ -n "${sha}" ] || continue
      old="$(last_forced_update "refs/remotes/${r}/${remote_name}")"
      old="${old%% *}"
      [ -n "${old}" ] || continue
      image="$(nearest_image "${old}" "${TMP}/index.tsv" 50)"
      [ -n "${image}" ] || continue
      { [ "${image}" = "${sha}" ] || is_ancestor "${image}" "${sha}"; } || continue
      printf '%s %s\n' "${old}" "${sha}"
    done
}

# 规则③：沿旧提交的第一父提交往上，找到对应提交能唯一确定的一层，再逐层往下看哪个候选的第一父提交对得上。
descend_pick() { # $1 旧提交  其余为候选；输出确定下来的对应提交，定不了则无输出
  local old="$1"
  shift
  git rev-list --first-parent --max-count="${MAX_CHAIN}" "${old}" >"${TMP}/chain.txt"
  [ -s "${TMP}/chain.txt" ] || return 0
  status_of "${TMP}/index.tsv" <"${TMP}/chain.txt" >"${TMP}/chain-status.txt"
  awk -F'\t' '$2 != "SAME" && $2 != "LOCAL" { n = split($2, a, " "); for (i = 1; i <= n; i++) print a[i] }' "${TMP}/chain-status.txt" |
    sort -u >"${TMP}/chain-cands.txt"
  : >"${TMP}/cand-parents.txt"
  if [ -s "${TMP}/chain-cands.txt" ]; then
    git log --no-walk=unsorted --format='%H %P' --stdin <"${TMP}/chain-cands.txt" >"${TMP}/cand-parents.txt"
  fi
  printf '%s\n' "$@" >"${TMP}/allowed.txt"
  awk -F'\t' '
    FILENAME == ARGV[1] { first[$1] = $2; next }
    FILENAME == ARGV[2] { allowed[$0] = 1; next }
    { n++; sha[n] = $1; st[n] = $2 }
    END {
      image = ""
      for (i = 1; i <= n; i++) {
        if (st[i] == "SAME") { image = sha[i]; start = i; break }
        if (st[i] != "LOCAL" && index(st[i], " ") == 0) { image = st[i]; start = i; break }
      }
      if (image == "") exit
      for (i = start - 1; i >= 1; i--) {
        if (st[i] == "LOCAL") exit
        m = split(st[i], c, " "); pick = ""; cnt = 0
        for (j = 1; j <= m; j++) {
          if (first[c[j]] != image) continue
          if (i == 1 && !(c[j] in allowed)) continue
          pick = c[j]; cnt++
        }
        if (cnt != 1) exit
        image = pick
      }
      print image
    }' "${TMP}/cand-parents.txt" "${TMP}/allowed.txt" "${TMP}/chain-status.txt"
}

# 给一个旧提交从内容相同的候选里定出对应提交。$1 旧提交，$2 本地分支名，其余是候选；定不了则无输出。
pick_image() {
  local old="$1" name="$2"
  shift 2
  local t hits tree_ok="" pairs o n
  # 先比对文件树：对不上的不是对应提交
  for t in "$@"; do same_tree "${old}" "${t}" && tree_ok="${tree_ok} ${t}"; done
  tree_ok="${tree_ok# }"
  case "${tree_ok}" in
    '') return 0 ;;
    *' '*) ;;
    *) printf '%s\n' "${tree_ok}"; return 0 ;;
  esac
  # ① 分支对应的远端分支
  pairs="$(tracked_pairs "${name}")"
  if [ -n "${pairs}" ]; then
    while read -r o n; do
      [ -n "${o}" ] || continue
      { [ "${old}" = "${o}" ] || is_ancestor "${old}" "${o}"; } || continue
      hits=""
      for t in ${tree_ok}; do { [ "${t}" = "${n}" ] || is_ancestor "${t}" "${n}"; } && hits="${hits} ${t}"; done
      hits="${hits# }"
      case "${hits}" in
        *' '* | '') ;; # 对应提交不在这条远端分支的历史里，或者两条线都合进来了：定不了
        *) printf '%s\n' "${hits}"; return 0 ;;
      esac
    done <<<"${pairs}"
  fi
  # ② 主干一侧
  hits=""
  for t in ${tree_ok}; do
    for n in ${NEW_MAIN_TIPS}; do
      { [ "${t}" = "${n}" ] || is_ancestor "${t}" "${n}"; } && { hits="${hits} ${t}"; break; }
    done
  done
  hits="${hits# }"
  case "${hits}" in
    *' '* | '') ;;
    *) printf '%s\n' "${hits}"; return 0 ;;
  esac
  # ③ 逐层对照
  descend_pick "${old}" ${tree_ok}
}

# 一棵树去掉三类被删路径后的树对象号。同一棵树只算一次，结果记在临时文件里。
strip_tree() {
  local tree="$1" hit
  hit="$(awk -F'\t' -v t="${tree}" '$1 == t { print $2; exit }' "${TMP}/trees.tsv" 2>/dev/null)"
  if [ -z "${hit}" ]; then
    GIT_INDEX_FILE="${TMP}/strip.index" git read-tree "${tree}"
    GIT_INDEX_FILE="${TMP}/strip.index" git ls-files -z -- dist copilotkit-poc/node_modules public/converted/test.pptx |
      GIT_INDEX_FILE="${TMP}/strip.index" git update-index -z --force-remove --stdin
    hit="$(GIT_INDEX_FILE="${TMP}/strip.index" git write-tree)"
    printf '%s\t%s\n' "${tree}" "${hit}" >>"${TMP}/trees.tsv"
  fi
  printf '%s\n' "${hit}"
}

# 把分支自己的提交（$2 旧基点之上的第一父链，含合并提交）逐个复制到 $1 新基点上，输出「提交数<TAB>新顶端」。
# 每个提交的文件树是原提交的文件树去掉被删路径，其余内容（作者、提交人、时间、说明）原样保留；
# 复制后变空的提交跳过。一个都不剩时新顶端就是新基点。
transplant() { # $1 新基点  $2 旧基点  $3 分支顶端
  local new_base="$1" parent tree parent_tree new commit
  parent="${new_base}"
  parent_tree="$(git rev-parse "${new_base}^{tree}")"
  count=0
  while read -r commit; do
    tree="$(strip_tree "$(git rev-parse "${commit}^{tree}")")"
    [ "${tree}" != "${parent_tree}" ] || continue
    # 原提交只改 tree 和 parent 两类头信息；签名对新提交不再有效，一并去掉
    new="$(git cat-file commit "${commit}" |
      awk -v tree="${tree}" -v parent="${parent}" '
        !done {
          if ($0 == "") { done = 1; print ""; next }
          if ($1 == "tree") { print "tree " tree; next }
          if ($1 == "parent") { if (parent != "") print "parent " parent; parent = ""; next }
          if ($1 == "gpgsig") { skip = 1; next }
          if (skip && substr($0, 1, 1) == " ") next
          skip = 0
          print; next
        }
        { print }' | git hash-object -t commit -w --stdin)" || return 1
    parent="${new}"
    parent_tree="${tree}"
    count=$((count + 1))
  done < <(git rev-list --first-parent --reverse "${2}..${3}")
  printf '%s\t%s\n' "${count}" "${parent}"
}

# 已跟踪文件在 dist/ 下有未暂存改动时丢弃（构建产物可重新生成）；已暂存的改动不替人丢弃。
discard_dist_changes() {
  if [ -n "$(git diff --cached --name-only -- dist)" ]; then
    warn "dist/ 下有已暂存的改动，脚本不会替你丢弃。确认不要后执行 git restore --staged -- dist 再重试"
    return 1
  fi
  local n
  n="$(git diff --name-only -- dist | wc -l | tr -d ' ')"
  if [ "${n}" != 0 ]; then
    log "已丢弃 dist/ 下 ${n} 个构建产物的本地改动（重新构建即可生成）"
    run git checkout -- dist || return 1
  fi
}

backup_ref() { printf 'refs/sync-backup/%s/%s' "$1" "$2"; }

# 本地分支现在的位置。演练时取迁移后将要指向的位置（要重放提交、还定不下来的分支记成 -）。
local_tip() { # $1 本地分支名
  local planned=""
  if [ "${DRY_RUN}" = 1 ]; then
    planned="$(awk -F'\t' -v n="$1" '$1 == n { print $2; exit }' "${TMP}/planned.tsv" 2>/dev/null)"
    [ -z "${planned}" ] || { printf '%s\n' "${planned}"; return 0; }
  fi
  git rev-parse "refs/heads/$1"
}

# 算出分支该指向哪里：NEW_TIP（分支的新顶端）、BASE_OLD、BASE_NEW，REPLAYED 是复制过去的提交数。
# 无法判断时输出提示并返回 1。
resolve_move() { # $1 名称  $2 旧顶端
  local name="$1" old="$2" verdict result
  REPLAYED=0
  BASE_OLD=""
  BASE_NEW=""
  verdict="$(classify_branch "${old}")"
  case "${verdict}" in
    NEW) NEW_TIP="${old}"; return 0 ;;
    NONE)
      warn "分支 ${name}：往回 ${MAX_CHAIN} 个提交都找不到新历史里的对应提交，未处理（确认远端都配齐后重试）"
      return 1 ;;
  esac
  BASE_OLD="${verdict%%${TAB}*}"
  BASE_NEW="$(pick_image "${BASE_OLD}" "${name}" ${verdict#*${TAB}})"
  if [ -z "${BASE_NEW}" ]; then
    warn "分支 ${name}：旧提交 ${BASE_OLD:0:10} 在新历史里有多个文件内容相同的对应提交，确定不了该接到哪一个，未处理"
    return 1
  fi
  if [ "${DRY_RUN}" = 1 ]; then
    NEW_TIP="${BASE_NEW}"
    REPLAYED="$(git rev-list --count --first-parent "${BASE_OLD}..${old}")"
    return 0
  fi
  result="$(transplant "${BASE_NEW}" "${BASE_OLD}" "${old}")" || {
    warn "分支 ${name}：复制分支上的提交失败，未处理"
    return 1
  }
  REPLAYED="${result%%${TAB}*}"
  NEW_TIP="${result#*${TAB}}"
}

STAMP="$(date +%Y%m%d-%H%M%S)"
: >"${TMP}/planned.tsv"
OTHER_WORKTREES="$(git worktree list --porcelain |
  awk -v cur="${CURRENT}" '/^branch refs\/heads\// { b = $2; sub(/^refs\/heads\//, "", b); if (b != cur) print b }')"
MOVED=0

# 迁移一个没有检出的分支
migrate_branch() { # $1 名称  $2 旧顶端
  local name="$1" old="$2" new backup
  if printf '%s\n' "${OTHER_WORKTREES}" | grep -q -x -F "${name}"; then
    warn "分支 ${name}：正被另一个 worktree 检出，未处理。到那个 worktree 里运行一次本脚本即可"
    return 0
  fi
  resolve_move "${name}" "${old}" || return 0
  [ "${NEW_TIP}" != "${old}" ] || return 0
  new="${NEW_TIP}"
  if [ "${REPLAYED}" = 0 ]; then
    printf '%s\t%s\n' "${name}" "${new}" >>"${TMP}/planned.tsv"
    log "   ${name}: 旧 ${old:0:10} → 新 ${new:0:10}"
  else
    printf '%s\t-\n' "${name}" >>"${TMP}/planned.tsv"
    log "   ${name}: 旧 ${old:0:10} → $( [ "${DRY_RUN}" = 1 ] && printf '新基点 %s，复制至多' "${new:0:10}" || printf '新 %s（已复制' "${new:0:10}") ${REPLAYED} 个提交$( [ "${DRY_RUN}" = 1 ] || printf '）')"
  fi
  MOVED=$((MOVED + 1))
  [ "${DRY_RUN}" = 0 ] || return 0
  backup="$(backup_ref "${STAMP}" "${name}")"
  if ! { git show-ref -q --verify "${backup}" 2>/dev/null || git update-ref "${backup}" "${old}"; }; then
    warn "分支 ${name}：留不下备份引用，没有移动"
    return 0
  fi
  git update-ref -m 'sync_repo: 远端历史重写后迁到新历史' "refs/heads/${name}" "${new}" "${old}" 2>/dev/null ||
    warn "分支 ${name}：移动分支指针失败（期间有其他操作改动了它），未处理"
}

# 迁移当前分支：除了分支指针，还要让工作区跟着走，同时保住未提交的改动
migrate_current() {
  local old new backup
  old="$(git rev-parse "refs/heads/${CURRENT}")"
  resolve_move "${CURRENT}" "${old}" || return 0
  [ "${NEW_TIP}" != "${old}" ] || return 0
  new="${NEW_TIP}"
  if [ "${REPLAYED}" = 0 ]; then
    printf '%s\t%s\n' "${CURRENT}" "${new}" >>"${TMP}/planned.tsv"
    log "   ${CURRENT}: 旧 ${old:0:10} → 新 ${new:0:10}（未提交的改动会保留）"
  else
    printf '%s\t-\n' "${CURRENT}" >>"${TMP}/planned.tsv"
    log "   ${CURRENT}: 旧 ${old:0:10} → $( [ "${DRY_RUN}" = 1 ] && printf '新基点 %s，复制至多' "${new:0:10}" || printf '新 %s（已复制' "${new:0:10}") ${REPLAYED} 个提交$( [ "${DRY_RUN}" = 1 ] || printf '）')（未提交的改动会保留）"
  fi
  MOVED=$((MOVED + 1))
  if [ "${DRY_RUN}" = 1 ]; then
    if [ "${REPLAYED}" = 0 ]; then
      printf '   [演练] 丢弃 dist/ 下构建产物的本地改动，执行 git reset --keep %s\n' "${new:0:10}"
    else
      log "   [演练] 复制完提交后把当前分支指到新顶端（git reset --keep）"
    fi
    return 0
  fi
  backup="$(backup_ref "${STAMP}" "${CURRENT}")"
  if ! { git show-ref -q --verify "${backup}" 2>/dev/null || git update-ref "${backup}" "${old}"; }; then
    warn "当前分支 ${CURRENT}：留不下备份引用，没有移动"
    return 0
  fi
  discard_dist_changes || return 0
  if ! git reset --keep -q "${new}" 2>/dev/null; then
    warn "当前分支 ${CURRENT}：有未提交的改动与要移动的文件重叠，分支保持原样。先提交或暂存（git stash）后重试"
  fi
}

if [ "${REWRITTEN}" = 1 ]; then
  shown="${CANONICAL# }"
  log "ℹ️  远端历史被重写过（${shown% }），开始把本地分支迁到新历史"
  while IFS="${TAB}" read -r name old; do
    migrate_branch "${name}" "${old}"
  done < <(git for-each-ref --format='%(refname:short)%09%(objectname)' refs/heads/ | awk -F'\t' -v cur="${CURRENT}" '$1 != cur')
  # 当前分支放最后：移动它要同时更新工作区
  if [ -n "${CURRENT}" ]; then migrate_current; fi
  if [ "${MOVED}" != 0 ] && [ "${DRY_RUN}" = 0 ]; then
    log "   被移动分支的旧指针留在 refs/sync-backup/${STAMP}/ 下，确认无误后用 --prune-backups 清理"
  fi
fi

# ---------- 4. 同步本地分支指针 ----------
# 本地分支对应的远端分支顶端，放在 TIP_REF（远端跟踪引用）和 TIP_SHA 里；找不到时两者为空。
# 有上游配置就用上游；否则用远端上的同名分支（历史被重写过时只看被重写过的远端）。
# 同名分支在多个远端上各有一份时：值都一样就直接用；不一样则优先当前分支上游所在的远端，再取包含其它各份的那一份。
remote_branch_tip() { # $1 本地分支名
  local name="$1" merge remote r rows shas target candidate other newest
  TIP_REF=""
  TIP_SHA=""
  merge="$(git config --get "branch.${name}.merge" 2>/dev/null)"
  remote="$(git config --get "branch.${name}.remote" 2>/dev/null)"
  case "${merge}" in refs/heads/*) ;; *) merge="" ;; esac
  if [ -n "${merge}" ] && [ -n "${remote}" ] && { [ "${REWRITTEN}" = 0 ] || [[ "${CANONICAL}" == *" ${remote} "* ]]; }; then
    r="refs/remotes/${remote}/${merge#refs/heads/}"
    if git rev-parse -q --verify "${r}" >/dev/null 2>&1; then
      TIP_REF="${r}"
      TIP_SHA="$(git rev-parse "${r}^{commit}")"
      return 0
    fi
  fi
  name="$(tracked_name "${name}")"
  if [ "${REWRITTEN}" = 1 ]; then
    rows="$(awk -F'\t' -v c="${CANONICAL}" -v n="${name}" 'index(c, " " $2 " ") && $3 == n' "${TMP}/remote-refs.tsv")"
  else
    rows="$(awk -F'\t' -v n="${name}" '$3 == n' "${TMP}/remote-refs.tsv")"
  fi
  [ -n "${rows}" ] || return 0
  shas="$(printf '%s\n' "${rows}" | cut -f1 | sort -u)"
  if [ "$(printf '%s\n' "${shas}" | grep -c .)" -eq 1 ]; then
    target="${shas}"
  elif [ -n "${UP_REMOTE}" ]; then
    target="$(printf '%s\n' "${rows}" | awk -F'\t' -v r="${UP_REMOTE}" '$2 == r { print $1; exit }')"
  fi
  if [ -z "${target}" ]; then
    for candidate in ${shas}; do
      newest=1
      for other in ${shas}; do
        [ "${other}" = "${candidate}" ] && continue
        is_ancestor "${other}" "${candidate}" || newest=0
      done
      [ "${newest}" = 1 ] && { target="${candidate}"; break; }
    done
  fi
  [ -n "${target}" ] || return 0
  TIP_SHA="${target}"
  TIP_REF="$(printf '%s\n' "${rows}" | awk -F'\t' -v s="${target}" '$1 == s { print $2 "/" $3; exit }')"
}

# 落后的分支快进到远端：没被检出的直接移动分支指针，当前分支同时更新工作区
# （本地有未推送提交的分支不动，那不是「落后」）
fast_forwardable() { # $1 名称 → 是则设置 TIP_REF / TIP_SHA 并返回 0
  local old
  remote_branch_tip "$1"
  [ -n "${TIP_SHA}" ] || return 1
  old="$(local_tip "$1")"
  [ "${old}" = - ] && return 1
  [ "${old}" != "${TIP_SHA}" ] && is_ancestor "${old}" "${TIP_SHA}"
}

# 当前分支是否已经在新历史上（演练时「将要复制提交」的分支算在）
on_new_history() {
  local tip
  [ "${REWRITTEN}" = 0 ] && return 0
  tip="$(local_tip "${CURRENT}")"
  [ "${tip}" = - ] && return 0
  [ "$(classify_branch "${tip}")" = NEW ]
}

while IFS="${TAB}" read -r name old; do
  if fast_forwardable "${name}" && ! printf '%s\n' "${OTHER_WORKTREES}" | grep -q -x -F "${name}"; then
    run git update-ref -m 'sync_repo: fast-forward' "refs/heads/${name}" "${TIP_SHA}" "$(local_tip "${name}")"
    log "✅ ${name} 已快进到 ${TIP_REF}"
  fi
done < <(git for-each-ref --format='%(refname:short)%09%(objectname)' refs/heads/ | awk -F'\t' -v cur="${CURRENT}" '$1 != cur')

if [ -n "${CURRENT}" ]; then
  if fast_forwardable "${CURRENT}"; then
    if [ "${DRY_RUN}" = 1 ]; then
      discard_dist_changes
      run git merge --ff-only "${TIP_REF}"
    elif discard_dist_changes && git merge --ff-only "${TIP_REF}" >/dev/null 2>&1; then
      log "✅ ${CURRENT} 已快进到 ${TIP_REF}"
    else
      warn "${CURRENT} 快进失败：有未提交的改动与要更新的文件重叠，未处理"
    fi
  elif [ -n "${TIP_SHA}" ] && [ "$(local_tip "${CURRENT}")" != "${TIP_SHA}" ]; then
    # 与远端完全一致不是「没有自动合并」，不提示
    log "ℹ️  ${CURRENT} 与 ${TIP_REF} 不是快进关系（本地有未推送提交，或两边各有新提交），没有自动合并"
  fi

  # 版本分支：默认取远端上日期最新的 feat-YYYY.M.D
  if [ "${DO_MERGE}" = 1 ] && ! is_mainline "${CURRENT}"; then
    if [ -z "${VERSION_BRANCH}" ]; then
      VERSION_BRANCH="$(mainline_rows "${TMP}/remote-refs.tsv" | awk -F'\t' -v re="${FEAT_RE}" '$3 ~ re { print $3 }' |
        sort -t. -k1,1 -k2,2n -k3,3n | tail -n 1)"
    fi
    if [ -z "${VERSION_BRANCH}" ]; then
      log "ℹ️  远端上没有按日期命名的版本分支，未合并；需要的话用 --version-branch 指定"
    elif [ "${VERSION_BRANCH}" = "${CURRENT}" ]; then
      :
    elif ! on_new_history; then
      warn "当前分支 ${CURRENT} 还在旧历史上，没有合入 ${VERSION_BRANCH}。先按上面的提示处理它，再运行一次"
    else
      remote_branch_tip "${VERSION_BRANCH}"
      if [ -z "${TIP_SHA}" ]; then
        log "ℹ️  ${VERSION_BRANCH} 在多个远端上的提交不一致，未自动合并；先把主干同步好再运行"
      elif [ "$(local_tip "${CURRENT}")" != - ] && is_ancestor "${TIP_SHA}" "$(local_tip "${CURRENT}")"; then
        log "✅ ${VERSION_BRANCH} 已在 ${CURRENT} 里"
      elif [ "${DRY_RUN}" = 1 ]; then
        discard_dist_changes
        run git merge --no-edit --no-verify "${TIP_SHA}"
      else
        discard_dist_changes || true
        if git merge --no-edit --no-verify "${TIP_SHA}" >"${TMP}/merge.log" 2>&1; then
          log "✅ 已把 ${VERSION_BRANCH}（${TIP_SHA:0:10}）合进 ${CURRENT}"
        else
          conflicts="$(git diff --name-only --diff-filter=U)"
          if [ -z "${conflicts}" ]; then
            warn "合并 ${VERSION_BRANCH} 未进行：$(tail -n 1 "${TMP}/merge.log" | cut -c1-200)。如果是未提交的改动与要合并的文件重叠，先提交或暂存（git stash）后重试"
          elif [ -n "$(printf '%s\n' "${conflicts}" | grep -v '^dist/')" ]; then
            git merge --abort >/dev/null 2>&1
            warn "合并 ${VERSION_BRANCH} 有冲突，已退回、未合并。冲突文件："
            printf '%s\n' "${conflicts}" | sed 's/^/      /' >&2
          elif git rm -r -q -- dist && git commit -q --no-edit --no-verify; then
            # 冲突全部是 dist/ 下的「一边改了、一边删了」：主干已不再跟踪 dist，按删除处理
            log "✅ 已把 ${VERSION_BRANCH} 合进 ${CURRENT}（dist/ 下的冲突按「删除」处理）"
          else
            git merge --abort >/dev/null 2>&1
            warn "合并 ${VERSION_BRANCH} 未完成：dist/ 下的冲突没能按「删除」处理，已退回"
          fi
        fi
        # 合并成功之后，分支自己新增过的 dist 文件不会报冲突，但会继续被跟踪
        if git merge-base --is-ancestor "${TIP_SHA}" HEAD && [ -n "$(git ls-files -- dist)" ]; then
          git rm -r -q -- dist && git commit -q --no-verify -m 'chore(repo): 不再跟踪 dist 构建产物' &&
            log "✅ ${CURRENT} 里提交过的 dist 构建产物已取消跟踪"
        fi
      fi
    fi
  fi
fi

log "下一步：git submodule update --init，然后 npm run doctor"
[ "${ATTENTION}" = 0 ] || exit 1
