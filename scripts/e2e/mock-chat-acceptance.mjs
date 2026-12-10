/**
 * /mock-chat 断言型 + 交互型全场景回归套件（ego-browser 驱动，无登录态依赖）
 *
 * 用法：
 *   1. 启动 dev server（npm run dev，默认 localhost:3000）
 *   2. npm run e2e:mock-chat
 *      等价于 ego-browser nodejs < scripts/e2e/mock-chat-acceptance.mjs（经
 *      ego-run.mjs 桥接 env）
 *
 * 过滤/门控变量（经 scripts/e2e/ego-run.mjs 桥接——ego-browser 沙箱不透传 env）：
 *   E2E_SCENARIOS=NORMAL_SINGLE,SESSION_RESUME   只跑指定场景（逗号分隔）
 *   E2E_LINE=legacy|runtime|both                  只跑指定轨（默认 both）
 *   E2E_RENDERER=v1|v2|both                       只跑指定渲染线（默认 both；
 *                                                 断言型场景跑满 2 数据线 × 2 渲染线
 *                                                 四组合；交互型按用例声明的渲染线）
 *   E2E_TIMEOUT=30                                单场景收尾超时秒数（默认 30）
 *   E2E_SPEED=0.05                                场景回放速度（默认 0.05 瞬间档）
 *   E2E_REAL_TIMING=1                             追加真实时长子集（60~154s/场景）
 *   E2E_ASK_RESPONSE=1                            R3 回应驱动 Ask 专项（runtime/V2）
 *   E2E_TASK_SPACE_ID=4 E2E_PAGE_LABEL=p1          复用已有 TaskSpace/Page，不关闭共享空间
 *
 * 设计（docs/conversation/mock-optimization-plan.md M2/M3）：
 *   - 断言单源：页面算（window.__MOCK_CHAT_ASSERTIONS__），本脚本只读；
 *   - 单标签串行：mock server 的场景状态是模块级单例，并行多 tab 会互相覆盖；
 *   - 收尾门控：先确认「已开流」（emittedCount>0 且 messageCount>0）再判收，
 *     防止无 FINAL_RESULT 场景在开播前断言 t=0 全真的误收；终态场景额外等
 *     emittedCount ≥ scriptLength（回放完毕），防迟到事件未发完提前收尾；
 *   - 非空转证明：全程未见活跃态（sawActive）即视为断言空转，判失败；
 *   - console 观测：收尾断言零 [Conv:Status] 级 console.error；
 *   - 交互型（M3）：干预卡双击审批 / ask 填表提交 / 堆叠逐卡 / 队列面板，
 *     交互等待窗靠 speed 放大（如 PERMISSION_REQUEST 用 speed=5 → 10s 窗）。
 */

import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** 读取 ego-run.mjs 落盘的 E2E_* 变量（见该文件说明） */
const loadE2eEnv = () => {
  try {
    const file = join(tmpdir(), 'ego-e2e-env.json');
    if (!existsSync(file)) return {};
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
};
const E2E = loadE2eEnv();

const APP_BASE = E2E.E2E_BASE_URL || 'http://localhost:3000';
const PAGE_PATH = '/mock-chat';
const SPEED = E2E.E2E_SPEED || '0.05'; // 瞬间档：压缩脚本内延迟
const TIMEOUT_SEC = Number(E2E.E2E_TIMEOUT) || 30;
/** 无终态场景的稳定窗口：事件/消息/断言快照持续不变视为悬挂收敛 */
const STABLE_WINDOW_MS = 3000;
/** 真实时长场景（HEARTBEAT_REAL ~80s / LATE_CHUNK_SLOW ~154s）的收尾预算 */
const REAL_TIMING_TIMEOUT_SEC = 360;
/** 已知真实行为差异（mock-optimization-plan.md 风险表）：不算失败但醒目报告。
 * interactive: true 仅匹配交互型用例（断言型快照层不受该缺口影响照常跑） */
const KNOWN_ISSUES = [
  // SESSION_RESUME × runtime 已修（2026-09-19）：终态后到达的轮询快照可能带
  // 滞后的 EXECUTING 消息（服务端 messageList 落库晚于 taskStatus），reconcile
  // 稳定 ID 覆盖把已收敛 processing 盖回——session 记录已确认终态，applySnapshot
  // 归并后按终态重收敛（tests/conversation/sessionSnapshotTerminalGuard.test.ts）。
  // KNOWN-FAIL 条目删除，恢复真断言。
  // v1 终端卡展开断链（2026-09-19 全量矩阵复测发现，既有失败非新回归）：
  // 终端卡标题/exit 徽标正常（terminalItem.command/exitCode 在），但
  // terminalItem.content 为空 → 展开按钮不渲染、点击标题落到文件树兜底，
  // `[class*="terminal-output"]` 恒 0。MarkdownCustomProcess 自 9 月初未改，
  // 断链在数据链（PROCESSING → processingList detail 形态），终端域专项排查。
  {
    scenario: 'TERMINAL_OUTPUT',
    line: 'legacy',
    interactive: true,
    reason:
      'v1 终端卡展开断链：terminalItem.content 空、点击无展开（数据链既有失败，终端域另行立项）',
  },
  {
    scenario: 'TERMINAL_OUTPUT',
    line: 'runtime',
    interactive: true,
    reason: 'v1 终端卡展开断链（同 legacy，两轨一致）——终端域另行立项',
  },
  // runtime 轨干预 dock / OpenUI 渲染缺口已修（2974cb2a2 的 interventionAdapter
  // 把 processInterventionSsePatch 接进 runtime session——applier 写的
  // acpPermissionInteractions / mcpAskInteractions 正是 useActiveInterventionQueue
  // 的派生源，dock 自动出卡；OpenUI 另加 V2 渲染层 OpenUiTraceNode 常显挂载）。
  // PERMISSION_REQUEST / ASK_QUESTION / INTERVENTION_STACK / OPENUI_* 的 runtime
  // 用例均已复测恢复真断言（2026-09-19）。
  // 终态守卫在 154s 真实时长（心跳维活）场景未丢弃迟到分片（两轨一致，
  // 消息列表渲染了迟到文本）——压缩版 LATE_CHUNK 的断言只查 EXECUTING 残留
  // 从未验证守卫证据，M3 真实时长首次暴露。初步定位：shouldDropLateMessageChunk
  // 的 messageIdRefCurrent 非空分支或消息 status 判定在终态后放行。终态收敛线
  // 专项修复，修后移除本条目。
  {
    scenario: 'LATE_CHUNK_SLOW',
    line: 'legacy',
    reason:
      '终态守卫未丢弃 154s 迟到分片（两轨一致，真实 bug 首次暴露）——终态收敛线专项修复',
  },
  {
    scenario: 'LATE_CHUNK_SLOW',
    line: 'runtime',
    reason:
      '终态守卫未丢弃 154s 迟到分片（同 legacy，两轨一致）——终态收敛线专项修复',
  },
];

// ---------- 前置探测：dev server / mock 层未就绪时给出清晰指引 ----------
{
  const { default: http } = await import('node:http');
  const probeOnce = () =>
    new Promise((resolve) => {
      // 编译期响应可能超过单次预算，给 8s 并在失败后重试
      const req = http.get(APP_BASE, { timeout: 8000 }, (res) => {
        res.resume();
        resolve(true);
      });
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
    });
  let reachable = false;
  for (let attempt = 0; attempt < 3 && !reachable; attempt++) {
    reachable = await probeOnce();
    if (!reachable)
      await new Promise((r) => {
        setTimeout(r, 5000);
      });
  }
  if (!reachable) {
    cliLog(
      `❌ dev server 未启动或编译未完成（${APP_BASE} 不可达）。\n` +
        `   请先运行: npm run dev（等待首次 Compiled 完成后再跑套件）\n` +
        `   或通过环境变量指定已运行的地址: E2E_BASE_URL=http://<host:port> npm run e2e:mock-chat`,
    );
    throw new Error('dev server unreachable');
  }
}

// ---------- 场景清单（元数据单点在 mock 服务端） ----------
const scenariosResponse = await fetch(
  `${APP_BASE}/api/mock/conversation/scenarios`,
).then((r) => r.json());
if (!Array.isArray(scenariosResponse?.data) || !scenariosResponse.data.length) {
  throw new Error(
    'GET /api/mock/conversation/scenarios 未返回场景清单——mock 层未就绪，请重启 dev server 或 touch mock/conversationMock.ts',
  );
}
const allScenarios = scenariosResponse.data;

/** R3 专项使用当前 ego-browser TaskSpace/Page API。实际回应必须经卡片用户
 * 操作发出；不调用私有 hook、不直接向 mock 提交答案。单独运行以免无回应的
 * 挂起场景进入旧定时回放矩阵。也支持仅过滤 CHATBOT_ASK_* 的快捷入口。 */
const selectedIds = E2E.E2E_SCENARIOS?.split(',').map((id) => id.trim());
if (selectedIds?.length) {
  const selectedScenarios = selectedIds.map((id) =>
    allScenarios.find((meta) => meta.id === id),
  );
  const missing = selectedIds.filter((_, index) => !selectedScenarios[index]);
  if (missing.length) {
    throw new Error(`E2E_SCENARIOS 含未知场景: ${missing.join(', ')}`);
  }
  if (
    selectedScenarios.some((meta) => meta.responseDriven) &&
    selectedScenarios.some((meta) => !meta.responseDriven)
  ) {
    throw new Error(
      '回应驱动 Ask 专项与定时回放场景需分别运行，不能静默跳过指定场景',
    );
  }
}
const responseDrivenOnly =
  E2E.E2E_ASK_RESPONSE === '1' ||
  (selectedIds?.length &&
    selectedIds.every((id) =>
      allScenarios.some((meta) => meta.id === id && meta.responseDriven),
    ));

const runResponseDrivenAskSuite = async () => {
  const sharedSpace = Number(E2E.E2E_TASK_SPACE_ID) || null;
  const askTask = await taskSpace(
    sharedSpace || 'mock ask response acceptance',
  );
  const page = askTask.page(E2E.E2E_PAGE_LABEL || 'p1');
  console.log({
    taskSpaceId: askTask.spaceId,
    page: page.label,
    suite: 'R3 Ask response',
  });
  const outcomes = [];
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const read = () =>
    page.evaluate(() => window.__MOCK_CHAT_ASSERTIONS__ || null);
  const navigate = async (scenario, restore = false) => {
    check(
      allScenarios.some(
        (meta) =>
          meta.id === scenario &&
          meta.responseDriven &&
          meta.agentType === 'ChatBot',
      ),
      `${scenario} 未加载，请重启 mock 服务或触碰 mock/conversationMock.ts`,
    );
    const params = new URLSearchParams({
      scenario,
      conversationRuntime: '1',
      conversationRenderer: 'v2',
      lang: 'zh-CN',
      agentMode: 'ask',
      autoplay: restore ? '0' : '1',
      restore: restore ? '1' : '0',
    });
    await page.goto(`${APP_BASE}${PAGE_PATH}?${params}`);
  };
  const pending = async (requestId) => {
    await page.waitForFunction(
      (id) => {
        const s = window.__MOCK_CHAT_ASSERTIONS__;
        return (
          s?.agentType === 'ChatBot' &&
          s?.askState?.waiting &&
          s.askState.currentRequestId === id &&
          document.querySelector('[data-agent-intervention-dock]')
        );
      },
      requestId,
      { timeout: TIMEOUT_SEC * 1000 },
    );
    console.log(await page.snapshot());
    const snapshot = await read();
    check(!snapshot.hasFinalResult, '未回应不得提前输出 FINAL_RESULT');
    return snapshot;
  };
  const stillPending = async (requestId, answered = []) => {
    // 负向证明有意跨过旧脚本自动收尾时间；60 秒边界由状态机单测覆盖。
    await page.waitForTimeout(2500);
    const snapshot = await read();
    check(
      snapshot?.askState?.waiting &&
        snapshot.askState.currentRequestId === requestId,
      '等待期间问题提前退出待答',
    );
    check(
      JSON.stringify(snapshot.askState.answeredRequestIds) ===
        JSON.stringify(answered),
      '等待期间擅自消费用户回应',
    );
    check(!snapshot.hasFinalResult, '等待期间擅自续跑出结果');
  };
  const clickDock = (text) =>
    page.click(
      `loc=css:[data-agent-intervention-dock] button:has-text("${text}")`,
    );
  const submit = async () => {
    await page.click(
      'loc=css:[data-agent-intervention-dock] .ant-radio-wrapper:has-text("方案A")',
    );
    await clickDock('确认');
  };
  const completed = async (action = 'submit', ids = ['mock-chatbot-ask-1']) => {
    await page.waitForFunction(
      () => {
        const s = window.__MOCK_CHAT_ASSERTIONS__;
        if (s?.lastError) throw new Error(s.lastError);
        return (
          s &&
          !s.askState?.waiting &&
          s.hasFinalResult &&
          s.serverTaskStatus === 'COMPLETE' &&
          s.assertions.every((assertion) => assertion.passed)
        );
      },
      undefined,
      { timeout: TIMEOUT_SEC * 1000 },
    );
    await page.waitForFunction(
      () => {
        const s = window.__MOCK_CHAT_ASSERTIONS__;
        return (
          !document.querySelector('[data-agent-intervention-dock]') &&
          s?.messageTexts?.some((text) => text.includes('问答已收到回应')) &&
          [
            ...document.querySelectorAll('[data-testid="v2-final-answer"]'),
          ].some((answer) => answer.textContent.includes('问答已收到回应'))
        );
      },
      undefined,
      { timeout: TIMEOUT_SEC * 1000 },
    );
    const snapshot = await read();
    check(
      JSON.stringify(snapshot.askState.answeredRequestIds) ===
        JSON.stringify(ids),
      '回应的 requestId 不匹配',
    );
    check(
      snapshot.askState.responses.at(-1)?.action === action,
      '卡片实际回应动作不匹配',
    );
    check(
      snapshot.assertions.every((assertion) => assertion.passed),
      '完成后会话状态断言未全通过',
    );
    check(
      !snapshot.consoleErrors.some((error) => error.includes('[Conv:Status]')),
      '会话状态有 console.error',
    );
    return snapshot;
  };
  const cases = [
    {
      scenario: 'CHATBOT_ASK_REQUIRED',
      name: '短问答不显示无效折叠按钮，正常提交',
      run: async () => {
        await navigate('CHATBOT_ASK_REQUIRED');
        await pending('mock-chatbot-ask-1');
        const layout = await page.evaluate(() => {
          const dock = document.querySelector('[data-agent-intervention-dock]');
          const card = dock.querySelector('[role="region"]');
          const input = document.querySelector(
            '[class*="chat-input-container"]',
          );
          return {
            cardHeight: card.getBoundingClientRect().height,
            inputHeight: input.offsetHeight,
            toggle: !!dock.querySelector('button[class*="collapseButton"]'),
          };
        });
        check(
          layout.cardHeight <= layout.inputHeight + 71 && !layout.toggle,
          `短问答不应显示折叠入口：${JSON.stringify(layout)}`,
        );
        await submit();
        await completed();
      },
    },
    {
      scenario: 'CHATBOT_ASK_REQUIRED',
      name: '必答等待、禁止跳过、空值校验、刷新恢复、提交后结果、已答刷新不重放',
      run: async () => {
        await navigate('CHATBOT_ASK_REQUIRED');
        await pending('mock-chatbot-ask-1');
        const allowSkip = await page.evaluate(() =>
          [
            ...document.querySelectorAll(
              '[data-agent-intervention-dock] button',
            ),
          ].some((button) => button.textContent.includes('跳过此问')),
        );
        check(!allowSkip, 'allowSkip=false 时不能显示跳过按钮');
        await clickDock('确认');
        await stillPending('mock-chatbot-ask-1');
        await navigate('CHATBOT_ASK_REQUIRED', true);
        await pending('mock-chatbot-ask-1');
        await submit();
        const before = await completed();
        await navigate('CHATBOT_ASK_REQUIRED', true);
        const after = await completed();
        check(
          after.askState.responses.length === before.askState.responses.length,
          '已答刷新重复发送回应',
        );
        check(
          after.emittedCount === before.emittedCount,
          '已答刷新重复回放事件',
        );
      },
    },
    {
      scenario: 'CHATBOT_ASK_REQUIRED',
      name: '取消按钮结束本题待答，正常完成会话',
      run: async () => {
        await navigate('CHATBOT_ASK_REQUIRED');
        await pending('mock-chatbot-ask-1');
        await clickDock('取消此问');
        await completed('cancel');
      },
    },
    {
      scenario: 'CHATBOT_ASK_REQUIRED',
      name: 'Esc 结束本题待答，正常完成会话',
      run: async () => {
        await navigate('CHATBOT_ASK_REQUIRED');
        await pending('mock-chatbot-ask-1');
        await page.focus('[data-agent-intervention-dock]');
        await page.keyboard.press('Escape');
        await completed('cancel');
      },
    },
    {
      scenario: 'CHATBOT_ASK_SKIPPABLE',
      name: '允许跳过并继续同会话',
      run: async () => {
        await navigate('CHATBOT_ASK_SKIPPABLE');
        await pending('mock-chatbot-ask-1');
        await clickDock('跳过此问');
        await completed('skip');
      },
    },
    {
      scenario: 'CHATBOT_ASK_SEQUENTIAL',
      name: '同标题不同 requestId 逐题作答、第二题刷新恢复、全部已答不重放',
      run: async () => {
        await navigate('CHATBOT_ASK_SEQUENTIAL');
        await pending('mock-chatbot-ask-1');
        await submit();
        await pending('mock-chatbot-ask-2');
        await stillPending('mock-chatbot-ask-2', ['mock-chatbot-ask-1']);
        await navigate('CHATBOT_ASK_SEQUENTIAL', true);
        await pending('mock-chatbot-ask-2');
        await submit();
        const ids = ['mock-chatbot-ask-1', 'mock-chatbot-ask-2'];
        await completed('submit', ids);
        await navigate('CHATBOT_ASK_SEQUENTIAL', true);
        await completed('submit', ids);
      },
    },
    {
      scenario: 'CHATBOT_ASK_SEQUENTIAL',
      name: '取消首题仍继续第二题、刷新恢复后可提交',
      run: async () => {
        await navigate('CHATBOT_ASK_SEQUENTIAL');
        await pending('mock-chatbot-ask-1');
        await clickDock('取消此问');
        await pending('mock-chatbot-ask-2');
        await stillPending('mock-chatbot-ask-2', ['mock-chatbot-ask-1']);
        await navigate('CHATBOT_ASK_SEQUENTIAL', true);
        await pending('mock-chatbot-ask-2');
        await submit();
        const snapshot = await completed('submit', [
          'mock-chatbot-ask-1',
          'mock-chatbot-ask-2',
        ]);
        check(
          JSON.stringify(
            snapshot.askState.responses.map(({ action }) => action),
          ) === JSON.stringify(['cancel', 'submit']),
          '取消首题后第二题回应未正确关联',
        );
      },
    },
    {
      scenario: 'CHATBOT_ASK_LONG',
      name: 'NW-511 长表单在 768 和 1080 高度可滚动、折叠并提交',
      run: async () => {
        try {
          for (const [width, height] of [
            [1366, 768],
            [1920, 1080],
          ]) {
            await page.cdp('Emulation.setDeviceMetricsOverride', {
              width,
              height,
              deviceScaleFactor: 1,
              mobile: false,
            });
            await navigate('CHATBOT_ASK_LONG');
            await pending('mock-chatbot-ask-1');
            // mock 页额外有工具栏；滚动外层页模拟实际会话占满窗口。
            await page.evaluate(() =>
              window.scrollTo(0, document.body.scrollHeight),
            );
            await page.waitForTimeout(250);
            const initial = await page.evaluate(() => {
              const dock = document.querySelector(
                '[data-agent-intervention-dock]',
              );
              const card = dock.querySelector('[role="region"]');
              const surface = card.querySelector('[class*="formSurface"]');
              const rect = surface.getBoundingClientRect();
              const confirm = [...dock.querySelectorAll('button')].find(
                (button) => button.textContent.includes('确认'),
              );
              const buttonRect = confirm.getBoundingClientRect();
              return {
                scrollable: surface.scrollHeight > surface.clientHeight,
                point: { x: rect.left + 20, y: rect.top + 120 },
                buttonVisible:
                  buttonRect.top >= 0 && buttonRect.bottom <= innerHeight,
              };
            });
            check(
              initial.scrollable && initial.buttonVisible,
              `${height} 高度表单或提交按钮不可达: ${JSON.stringify(initial)}`,
            );
            await page.mouse.move(initial.point.x, initial.point.y);
            await page.mouse.wheel(0, 1800);
            await page.waitForTimeout(300);
            const lastVisible = await page.evaluate(() => {
              const surface = document.querySelector(
                '[data-agent-intervention-dock] [class*="formSurface"]',
              );
              const field = surface.querySelector(
                'textarea[placeholder="补充说明8"]',
              );
              const outer = surface.getBoundingClientRect();
              const inner = field.getBoundingClientRect();
              return (
                surface.scrollTop > 0 &&
                inner.top >= outer.top &&
                inner.bottom <= outer.bottom
              );
            });
            check(lastVisible, `${height} 高度鼠标滚动无法到达末项`);
            await page.fill(
              'loc=css:textarea[placeholder="补充说明8"]',
              '长表单末项',
            );
            await clickDock('收起');
            await clickDock('展开');
            const restored = await page.evaluate(
              () =>
                document.querySelector('textarea[placeholder="补充说明8"]')
                  .value,
            );
            check(restored === '长表单末项', `${height} 高度折叠后丢失输入`);
            await submit();
            const result = await completed();
            check(
              result.askState.responses.at(-1)?.text.includes('长表单末项'),
              `${height} 高度提交缺失末项`,
            );
          }
        } finally {
          await page.cdp('Emulation.clearDeviceMetricsOverride');
        }
      },
    },
  ].filter(
    (test) => !selectedIds?.length || selectedIds.includes(test.scenario),
  );
  check(cases.length > 0, '没有匹配的 R3 Ask 用例');
  for (const test of cases) {
    try {
      await test.run();
      outcomes.push({ name: test.name, ok: true });
      console.log(`PASS ${test.name}`);
    } catch (error) {
      outcomes.push({ name: test.name, ok: false, error: String(error) });
      console.log(`FAIL ${test.name}: ${error}`);
      console.log(await page.snapshot());
    }
  }
  console.log(
    JSON.stringify(
      {
        suite: 'R3 Ask response',
        passed: outcomes.filter((item) => item.ok).length,
        failed: outcomes.filter((item) => !item.ok).length,
        outcomes,
      },
      null,
      2,
    ),
  );
  if (outcomes.some((item) => !item.ok))
    throw new Error('R3 Ask response E2E failed');
  if (!sharedSpace) await askTask.finish({ keep: [] });
};

if (responseDrivenOnly) {
  await runResponseDrivenAskSuite();
  process.exit(0);
}

// ---------- 断言与报告 ----------
const results = [];
const knownFails = [];
const fail = (name, error) =>
  results.push({ name, ok: false, error: String(error).slice(0, 500) });

const expect = (condition, message) => {
  if (!condition) throw new Error(message);
};

/**
 * ego 调用（js/click/doubleClick 等）无内建超时，页面导航窗口期的
 * evaluate 可能永久 pending——统一包超时兜底，防单次挂起卡死整套
 */
const withTimeout = (promise, ms, label) =>
  Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(
        () => reject(new Error(`ego 调用超时（${label}，${ms}ms）`)),
        ms,
      );
    }),
  ]);

const pageJs = (code, label = 'js') => withTimeout(js(code), 10000, label);

/** ego 的 wait() 也走串行通道——同受队列堵塞影响，包超时兜底 */
const pause = (seconds) =>
  withTimeout(wait(seconds), 15000, `wait ${seconds}s`);

/** 轨归属决定性探针（选择器放宽为属性包含，避免 CSS module 哈希脆弱） */
const probeLine = async () => {
  // 输入区随会话详情加载延迟挂载，首屏 1s 内可能不存在——先等元素
  await withTimeout(
    waitForElement('[class*="mention-editor"]', { timeout: 15000 }),
    20000,
    'waitForElement editor',
  ).catch(() => {});
  return pageJs(String.raw`(() => {
    const editor = document.querySelector('[class*="mention-editor"]');
    if (!editor) return 'NO_EDITOR';
    const fiberKey = Object.keys(editor).find(k => k.startsWith('__reactFiber$'));
    if (!fiberKey) return 'NO_FIBER';
    let node = editor[fiberKey];
    for (let i = 0; i < 60 && node; i++) {
      const props = node.memoizedProps;
      if (props && typeof props.onSendMessage === 'function') {
        return props.onSendMessage.toString().includes('session.send')
          ? 'RUNTIME' : 'LEGACY';
      }
      node = node.return;
    }
    return 'UNKNOWN';
  })()`);
};

const readSnapshot = async () =>
  pageJs(String.raw`window.__MOCK_CHAT_ASSERTIONS__ || null`, 'readSnapshot');

/**
 * 收尾判定（带开流门控）：
 * - 门控：playing 且 emittedCount>0 且 messageCount>0（开播前断言 t=0 全真防误收）
 * - 终态场景（hasFinalResult）：等 FINAL_RESULT 已发 且 断言全绿 且 回放完毕
 *   （emittedCount ≥ scriptLength，防 LATE_CHUNK 类迟到事件未发完提前收尾）
 * - 无终态场景（悬挂/错误收尾）：等断言全绿 且 状态快照稳定 STABLE_WINDOW_MS
 */
const waitForSettled = async (meta, timeoutSec = TIMEOUT_SEC) => {
  const deadline = Date.now() + timeoutSec * 1000;
  let lastFingerprint = '';
  let stableSince = 0;
  let lastSnapshot = null;

  while (Date.now() < deadline) {
    await pause(0.5);
    const snapshot = await readSnapshot();
    if (!snapshot || !snapshot.playing) continue;
    lastSnapshot = snapshot;

    const started = snapshot.emittedCount > 0 && snapshot.messageCount > 0;
    if (!started) continue;

    const allPassed = snapshot.assertions.every((a) => a.passed);
    // 回放完毕：优先 mock 的 replaySettled（续连轮只发终态时 emitted 计数
    // 永远到不了 scriptLength）；快照字段缺失时退回计数比较（兼容）
    const replayDone =
      snapshot.replaySettled === undefined
        ? !snapshot.scriptLength ||
          snapshot.emittedCount >= snapshot.scriptLength
        : snapshot.replaySettled;
    if (meta.hasFinalResult) {
      if (allPassed && snapshot.hasFinalResult && replayDone) return snapshot;
      continue;
    }

    const fingerprint = JSON.stringify([
      snapshot.emittedCount,
      snapshot.messageCount,
      snapshot.streamActive,
      allPassed,
    ]);
    if (fingerprint !== lastFingerprint) {
      lastFingerprint = fingerprint;
      stableSince = Date.now();
      continue;
    }
    if (!stableSince) stableSince = Date.now();
    if (Date.now() - stableSince >= STABLE_WINDOW_MS && allPassed) {
      return snapshot;
    }
  }

  const detail = lastSnapshot
    ? `（最终快照：messages=${lastSnapshot.messageCount} emitted=${lastSnapshot.emittedCount}/${lastSnapshot.scriptLength} ` +
      `hasFinalResult=${lastSnapshot.hasFinalResult} active=${lastSnapshot.streamActive}；` +
      lastSnapshot.assertions
        .filter((a) => !a.passed)
        .map((a) => `红断言「${a.label}」`)
        .join('、') +
      (lastSnapshot.lastError ? `；页面错误：${lastSnapshot.lastError}` : '') +
      '）'
    : '（页面断言快照始终未出现——页面可能未进入播放态）';
  throw new Error(
    `场景 ${meta.id} 未在 ${timeoutSec}s 内收尾${detail}`.slice(0, 500),
  );
};

/** console 观测（M3）：会话路径零 [Conv:Status] 级 console.error */
const checkConsole = (snapshot) => {
  const convErrors = (snapshot.consoleErrors || []).filter((e) =>
    e.includes('Conv:Status'),
  );
  expect(
    convErrors.length === 0,
    `[Conv:Status] 级 console.error ×${convErrors.length}，首条：${(
      convErrors[0] || ''
    ).slice(0, 180)}`,
  );
};

// ---------- 交互 helpers（M3） ----------
const E2E_ATTR = 'data-e2e-target';

/** 按文本给目标元素打临时标记属性，转成稳定选择器供 click/doubleClick 用 */
const markByText = async (selector, text) =>
  pageJs(
    `(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find(e => (e.textContent || '').includes(${JSON.stringify(text)}));
    if (!el) return false;
    el.setAttribute('${E2E_ATTR}', '1');
    return true;
  })()`,
  );

const clearMark = async () =>
  pageJs(
    `document.querySelectorAll('[${E2E_ATTR}]').forEach(e => e.removeAttribute('${E2E_ATTR}'))`,
  );

const clickText = async (selector, text, label) => {
  const marked = await markByText(selector, text);
  if (!marked) throw new Error(`未找到元素：${selector} 含「${text}」`);
  await withTimeout(
    click(`[${E2E_ATTR}]`, { label: label || `click ${text}` }),
    15000,
    `click ${text}`,
  );
  await clearMark();
};

const doubleClickText = async (selector, text, label) => {
  const marked = await markByText(selector, text);
  if (!marked) throw new Error(`未找到元素：${selector} 含「${text}」`);
  await withTimeout(
    doubleClick(`[${E2E_ATTR}]`, { label: label || `dblclick ${text}` }),
    15000,
    `dblclick ${text}`,
  );
  await clearMark();
};

const textVisible = async (text) =>
  pageJs(
    `document.body.textContent.includes(${JSON.stringify(text)})`,
    'textVisible',
  );

const waitForText = async (text, timeoutSec = 6) => {
  const deadline = Date.now() + timeoutSec * 1000;
  while (Date.now() < deadline) {
    if (await textVisible(text)) return;
    await pause(0.5);
  }
  throw new Error(`等待文本「${text}」超时（${timeoutSec}s）`);
};

const waitForTextGone = async (text, timeoutSec = 6) => {
  const deadline = Date.now() + timeoutSec * 1000;
  while (Date.now() < deadline) {
    if (!(await textVisible(text))) return;
    await pause(0.5);
  }
  throw new Error(`等待文本「${text}」消失超时（${timeoutSec}s）`);
};

// ---------- 交互驱动（M3） ----------
const DOCK = '[data-agent-intervention-dock]';

/**
 * 干预卡处理生效断言。生效形态（实测）：
 * - 卡片直接移除/堆叠重排（单卡场景 dock 清空；堆叠场景 front 卡消失）
 * - 部分形态保留「已提交」Tag
 * DockPanel 只给 front 卡渲染完整 role 结构（back 卡为迷你预览），故用
 * dock 内容签名（卡片 aria-label 集合）变化而非卡片计数判定
 */
const dockSignature = async () =>
  pageJs(String.raw`(() => {
    const dock = document.querySelector('[data-agent-intervention-dock]');
    if (!dock) return '';
    return [...dock.querySelectorAll('[aria-label]')]
      .map(e => e.getAttribute('aria-label'))
      .filter(l => l && !l.startsWith('arrow'))
      .sort().join('|');
  })()`);

const waitForCardHandled = async (baselineSignature, timeoutSec = 6) => {
  const deadline = Date.now() + timeoutSec * 1000;
  while (Date.now() < deadline) {
    const signature = await dockSignature();
    const submitted = await textVisible('已提交');
    if (signature !== baselineSignature || submitted) return signature;
    await pause(0.5);
  }
  throw new Error(
    `干预卡处理后未生效（dock 签名未变化，基线「${baselineSignature.slice(
      0,
      120,
    )}」）`,
  );
};

/**
 * 权限卡快捷键提交：useAcpPermissionShortcuts（数字 1/2/3 选中选项、Enter
 * 提交，window 级 capture）。键盘路径不依赖元素点击稳定性——doubleClick
 * 在卡片重渲染窗口会永久 pending 并堵塞 ego 串行队列（实测），权限交互
 * 统一走键盘
 */
const submitPermissionViaKeyboard = async (label) => {
  await withTimeout(pressKey('1'), 10000, `${label} 按键 1 选中允许一次`);
  await pause(0.2);
  await withTimeout(pressKey('Enter'), 10000, `${label} 按键 Enter 提交`);
};

/** 权限卡：快捷键「1 + Enter」允许一次 → 断言处理生效 */
const drivePermissionAllow = async () => {
  await withTimeout(
    waitForElement(DOCK, { timeout: 10000 }),
    15000,
    'waitForDock',
  ).catch(() => {});
  const permissionHasFold = JSON.parse(
    await pageJs(
      String.raw`JSON.stringify(!!document.querySelector('[data-agent-intervention-dock] button[class*="collapseButton"]'))`,
    ),
  );
  expect(!permissionHasFold, '权限审批不应显示折叠按钮');
  const baseline = await dockSignature();
  await submitPermissionViaKeyboard('权限卡');
  await waitForCardHandled(baseline);
};

/** ask 卡：点 radio 选方案 → 点「确认」提交（Enter 在 radio 焦点下不触发卡提交，实测） */
const driveAskSubmit = async () => {
  await withTimeout(
    waitForElement(`${DOCK} [role="region"]`, { timeout: 10000 }),
    15000,
    'waitForAskRegion',
  ).catch(() => {});

  const initialFold = JSON.parse(
    await pageJs(String.raw`(() => {
    const dock = document.querySelector('[data-agent-intervention-dock]');
    const card = dock.querySelector('[role="region"]');
    const input = document.querySelector('[class*="chat-input-container"]');
    const button = dock.querySelector('button[class*="collapseButton"]');
    return JSON.stringify({
      visible: !!button,
      card: card.getBoundingClientRect().toJSON(),
      inputHeight: input.offsetHeight,
      button: button?.getBoundingClientRect().toJSON(),
    });
  })()`),
  );
  expect(
    initialFold.visible &&
      initialFold.card.height > initialFold.inputHeight + 71,
    `长问答应有节省高度的折叠入口：${JSON.stringify(initialFold)}`,
  );
  await pageJs(
    String.raw`document.querySelector('[data-agent-intervention-dock] button[class*="collapseButton"]').click()`,
  );
  await pause(0.3);
  const folded = JSON.parse(
    await pageJs(String.raw`(() => {
    const dock = document.querySelector('[data-agent-intervention-dock]');
    const card = dock.querySelector('[role="region"]').getBoundingClientRect();
    const button = dock.querySelector('button[class*="collapseButton"]').getBoundingClientRect();
    return JSON.stringify({ card: card.toJSON(), button: button.toJSON() });
  })()`),
  );
  expect(
    Math.abs(folded.card.height - initialFold.inputHeight - 70) <= 2 &&
      Math.abs(folded.card.width - initialFold.card.width) <= 1 &&
      Math.abs(
        folded.button.right -
          folded.card.right -
          (initialFold.button.right - initialFold.card.right),
      ) <= 1 &&
      Math.abs(
        folded.button.top -
          folded.card.top -
          (initialFold.button.top - initialFold.card.top),
      ) <= 1,
    `收起应保持宽度与按钮位置，并节省高度：${JSON.stringify(folded)}`,
  );
  await pageJs(
    String.raw`document.querySelector('[class*="chat-input-container"]').style.minHeight = '500px'`,
  );
  await pause(0.5);
  const afterInputGrowth = JSON.parse(
    await pageJs(String.raw`(() => {
    const dock = document.querySelector('[data-agent-intervention-dock]');
    return JSON.stringify({ hasButton: !!dock.querySelector('button[class*="collapseButton"]'), collapsed: [...dock.classList].some(c => c.includes('collapsed')) });
  })()`),
  );
  expect(
    !afterInputGrowth.hasButton && !afterInputGrowth.collapsed,
    `输入框变高后应自动展开并隐藏折叠按钮：${JSON.stringify(afterInputGrowth)}`,
  );
  await pageJs(
    String.raw`document.querySelector('[class*="chat-input-container"]').style.removeProperty('min-height')`,
  );
  await pause(0.5);
  const restoredFold = JSON.parse(
    await pageJs(
      String.raw`JSON.stringify(!!document.querySelector('[data-agent-intervention-dock] button[class*="collapseButton"][aria-expanded="true"]'))`,
    ),
  );
  expect(restoredFold, '输入框恢复后，长问答应重新显示折叠入口');

  // 富文案分层断言：标题提级 / 副标题 / 长描述默认 2 行截断 + 可展开全文
  const rich = await pageJs(
    String.raw`(() => {
      const region = document.querySelector('[data-agent-intervention-dock] [role="region"]');
      if (!region) return JSON.stringify({ error: 'no region' });
      const desc = region.querySelector('[class*="headerMain"] [class*="desc"]');
      const toggle = desc?.querySelector('button.ant-typography-expand');
      const before = toggle?.previousElementSibling?.getBoundingClientRect();
      const toggleRect = toggle?.getBoundingClientRect();
      return JSON.stringify({
        hasTitle: region.textContent.includes('清理第 1 页 3 个测试残留元素'),
        hasSubTitle: region.textContent.includes('第 3 轮画布填充确认'),
        hasDescHead: region.textContent.includes('检测到第 1 页存在 3 个测试残留元素'),
        hasExpandBtn: !!toggle,
        atLineEnd: !!before && !!toggleRect && Math.abs(before.bottom - toggleRect.bottom) < 3,
        twoLines: desc && desc.clientHeight <= parseFloat(getComputedStyle(desc).lineHeight) * 2 + 2,
      });
    })()`,
    'ask rich text probe',
  );
  const richParsed = JSON.parse(rich);
  expect(
    richParsed.hasTitle && richParsed.hasSubTitle && richParsed.hasDescHead,
    `ask 卡应分层渲染标题/副标题/描述：${rich}`,
  );
  expect(
    richParsed.hasExpandBtn && richParsed.twoLines && richParsed.atLineEnd,
    `长描述应默认显示两行，展开入口位于末行：${rich}`,
  );

  await pageJs(
    String.raw`document.querySelector('[data-agent-intervention-dock] [class*="subTitle"] button[aria-label="展开"]').click()`,
    'expand subtitle',
  );
  await pause(0.3);
  const subtitle = JSON.parse(
    await pageJs(String.raw`(() => {
    const card = document.querySelector('[data-agent-intervention-dock] [role="region"]');
    const header = card.querySelector('header');
    const subtitle = header.querySelector('[class*="subTitle"]');
    const cardRect = card.getBoundingClientRect();
    const subtitleRect = subtitle.getBoundingClientRect();
    return JSON.stringify({
      fullText: subtitle.innerText.includes('需先核对报价再继续生成'),
      withinCard: subtitleRect.top >= cardRect.top && subtitleRect.bottom <= cardRect.bottom,
      notClipped: subtitle.scrollHeight <= subtitle.clientHeight + 1,
      headerOverflow: getComputedStyle(header).overflowY,
    });
  })()`),
  );
  expect(
    subtitle.fullText &&
      subtitle.withinCard &&
      subtitle.notClipped &&
      !['auto', 'scroll'].includes(subtitle.headerOverflow),
    `展开副标题应完整显示，标题区不出现滚动条：${JSON.stringify(subtitle)}`,
  );

  // 点击「展开全文」→ 描述完整展开（无溢出），按钮切换为「收起」
  await pageJs(
    String.raw`document.querySelector('[data-agent-intervention-dock] [class*="headerMain"] [class*="desc"] button.ant-typography-expand').click()`,
    'expand desc',
  );
  await pause(0.3);
  const expanded = await pageJs(
    String.raw`(() => {
      const region = document.querySelector('[data-agent-intervention-dock] [role="region"]');
      const desc = region.querySelector('[class*="headerMain"] [class*="desc"]');
      return JSON.stringify({
        hasCollapse: !!desc.querySelector('button.ant-typography-collapse'),
        fullyVisible: Math.abs(desc.scrollHeight - desc.clientHeight) < 4,
        descEndVisible: desc.textContent.includes('其他页面不受影响'),
      });
    })()`,
    'desc expanded',
  );
  const expandedParsed = JSON.parse(expanded);
  expect(
    expandedParsed.hasCollapse &&
      expandedParsed.fullyVisible &&
      expandedParsed.descEndVisible,
    `展开后应显示描述全文（无溢出）：${expanded}`,
  );

  await pageJs(
    String.raw`document.querySelector('[data-agent-intervention-dock] [class*="headerMain"] [class*="desc"] button.ant-typography-collapse').click()`,
    'collapse desc',
  );
  const descCollapsed = JSON.parse(
    await pageJs(
      String.raw`JSON.stringify(!!document.querySelector('[data-agent-intervention-dock] [class*="headerMain"] [class*="desc"] button.ant-typography-expand'))`,
    ),
  );
  expect(descCollapsed, '收起后应恢复描述的展开入口');

  const baseline = await dockSignature();
  await clickText('.ant-radio-wrapper', '方案A', '选择方案A');
  await pause(0.2);
  await clickText('[role="region"] button', '确认', '提交问答表单');
  await waitForCardHandled(baseline);
};

/**
 * 堆叠逐卡 FIFO（场景 3 张卡：权限 ×2 + ask ×1）：循环处理 front 可交互卡
 * （权限卡快捷键允许；ask 卡选 radio + 确认），直到 dock 清空。
 * 实测一次 Enter 可能连续提交两张权限卡（第一张关闭瞬间第二张转 front，
 * 全局快捷键重复命中）——处理轮数与卡片数非 1:1，以 dock 清空为成功判定
 */
const driveInterventionStack = async () => {
  // dock 必须真实出现过（runtime 桥接缺失时 dock 恒无，循环会把「无 dock」
  // 误判为 EMPTY 假绿——先验证存在再进入清空循环）
  await withTimeout(
    waitForElement(DOCK, { timeout: 10000 }),
    15000,
    'waitForDock',
  );
  for (let round = 0; round < 8; round++) {
    const state = await pageJs(String.raw`(() => {
      const dock = document.querySelector('[data-agent-intervention-dock]');
      if (!dock || !dock.textContent.trim()) return 'EMPTY';
      if ([...dock.querySelectorAll('button')].some(b => !b.disabled && b.textContent.includes('允许一次'))) return 'PERMISSION';
      if (dock.querySelector('.ant-radio-wrapper')) return 'ASK';
      return 'PENDING';
    })()`);
    if (state === 'EMPTY') return; // 全部卡片处理完毕（dock 清空）
    if (state === 'PENDING') {
      await pause(1); // 卡片轮转间隙
      continue;
    }
    const baseline = await dockSignature();
    if (state === 'PERMISSION') {
      await submitPermissionViaKeyboard(`堆叠权限卡（第 ${round + 1} 轮）`);
    } else {
      await clickText('.ant-radio-wrapper', '全部变更', '选择执行范围');
      await pause(0.2);
      await clickText('[role="region"] button', '确认', '提交执行范围');
    }
    await waitForCardHandled(baseline);
    await pause(0.5);
  }
  throw new Error('堆叠卡 8 轮内未清空（FIFO 轮转异常）');
};

/**
 * 队列：流式执行中连发 2 条（第一条执行中 → 后续排队）→ 断言「待发送」
 * 面板出现 → 「清空全部」→ 断言面板消失
 */
const driveQueueHolding = async () => {
  for (let i = 0; i < 20; i++) {
    const snapshot = await readSnapshot();
    if (snapshot && snapshot.emittedCount > 0) break;
    await pause(0.5);
  }
  await withTimeout(
    click('[class*="mention-editor"]', { label: '聚焦输入框' }),
    15000,
    '聚焦输入框',
  );
  await pause(0.3);
  await withTimeout(typeText('E2E 排队消息 2'), 15000, '输入排队消息 2');
  await withTimeout(pressKey('Enter'), 15000, '回车发送 2');
  await pause(0.6);
  await withTimeout(typeText('E2E 排队消息 3'), 15000, '输入排队消息 3');
  await withTimeout(pressKey('Enter'), 15000, '回车发送 3');
  await waitForText('待发送', 10);
  await clickText('button', '清空全部', '清空待发送队列');
  await waitForTextGone('待发送', 10);
};

/** OpenUI 容器挂载：断言数据看板组件证据（KPI/图表/表格文本 + 容器节点 + 图表 svg） */
const driveOpenuiRender = async () => {
  await waitForText('订单总量', 15);
  await waitForText('渠道明细', 15);
  const probe = await pageJs(
    String.raw`(() => {
      const bodyText = document.body.textContent;
      return JSON.stringify({
        kpiValue: bodyText.includes('12,480'),
        trendTitle: bodyText.includes('近 7 日订单趋势'),
        tableRow: bodyText.includes('线上商城') && bodyText.includes('企业团购'),
        chartSvg: document.querySelectorAll('svg[class*="recharts"], svg.recharts-surface').length,
        openuiNodes: document.querySelectorAll('[class*="openui"], [class*="open-ui"], iframe').length,
      });
    })()`,
    'openui dashboard probe',
  );
  const parsed = JSON.parse(probe);
  expect(parsed.kpiValue, `KPI 数值应渲染：${probe}`);
  expect(parsed.trendTitle, `图表卡片标题应渲染：${probe}`);
  expect(parsed.tableRow, `数据表行应渲染：${probe}`);
  expect(parsed.chartSvg >= 1, `折线图应渲染为 svg（recharts）：${probe}`);
  expect(
    parsed.openuiNodes > 0,
    `未见 OpenUI 容器节点（openui/iframe 选择器 ×0）`,
  );
};

/** OpenUI 表单交互：断言表单控件渲染，点击主按钮后回发动作消息（消息数增加） */
const driveOpenUiInteractiveProbe = async () => {
  await waitForReplaySettled();
  await waitForRenderStable();
  const probe = await pageJs(
    String.raw`(() => {
      const bodyText = document.body.textContent;
      return JSON.stringify({
        formTitle: bodyText.includes('发布确认'),
        scopeField: bodyText.includes('发布范围'),
        envField: bodyText.includes('目标环境'),
        noteField: bodyText.includes('发布说明'),
        submitBtn: [...document.querySelectorAll('button')].filter(
          (b) => (b.textContent || '').trim() === '确认发布',
        ).length,
        messageCount: window.__MOCK_CHAT_ASSERTIONS__?.messageCount ?? 0,
      });
    })()`,
    'openui form probe',
  );
  const parsed = JSON.parse(probe);
  expect(parsed.formTitle, `表单标题应渲染：${probe}`);
  expect(
    parsed.scopeField && parsed.envField && parsed.noteField,
    `三个表单字段应渲染：${probe}`,
  );
  expect(parsed.submitBtn >= 1, `提交按钮应渲染：${probe}`);

  // 填写发布说明后点击提交 → 动作经 rawSend 回发并触发新一轮回放。
  // mock 回放会快速重置消息数，高频轮询捕获任一瞬时发送证据
  // （消息数增加 / 回放重启 playing）。
  await pageJs(
    String.raw`(() => {
      const input = document.querySelector('input[placeholder*="一句话说明"]');
      if (input) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        input.focus();
        setter.call(input, 'E2E 演示提交');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const btn = [...document.querySelectorAll('button')].find(
        (b) => (b.textContent || '').trim() === '确认发布',
      );
      if (btn) btn.click();
      return btn ? 'CLICKED' : 'NO_BTN';
    })()`,
    'fill and submit',
  );
  let sent = false;
  let lastInfo = '';
  for (let i = 0; i < 20 && !sent; i++) {
    await pause(0.3);
    const snap = await readSnapshot();
    if (!snap) continue;
    lastInfo = JSON.stringify({
      count: snap.messageCount,
      playing: snap.playing,
      emitted: snap.emittedCount,
    });
    if (snap.messageCount > parsed.messageCount || snap.playing === true) {
      sent = true;
    }
  }
  expect(
    sent,
    `点击提交后应回发动作消息（轮询未见发送证据，基线 ${parsed.messageCount}，末态 ${lastInfo}）`,
  );
};

/**
 * 渲染探针通用前置：等回放收尾（replaySettled + FINAL 已到）再断言 DOM 终态。
 * 渲染探针与交互驱动不同——不操作页面，只读形态；speed 用瞬间档即可。
 */
const waitForReplaySettled = async (timeoutSec = 30) => {
  const deadline = Date.now() + timeoutSec * 1000;
  while (Date.now() < deadline) {
    const snapshot = await readSnapshot();
    if (snapshot && snapshot.replaySettled && snapshot.hasFinalResult) {
      return snapshot;
    }
    await pause(0.3);
  }
  throw new Error(
    '渲染探针等待回放收尾超时（replaySettled/hasFinalResult 未满足）',
  );
};

/**
 * 渲染稳定窗：replaySettled 只代表服务端事件发完，大消息（如 RENDER_SHOWCASE）
 * 的 MarkdownCMD clear+全量重推需要时间消化；等思考/过程/分组三类节点计数在
 * 稳定窗内不再变化后再断言。文本断言用 textContent（innerText 会排除折叠
 * 容器内的内容，可见性由折叠行为的组件单测覆盖）。
 */
const waitForRenderStable = async (timeoutSec = 25) => {
  const signature = () =>
    pageJs(
      String.raw`JSON.stringify([
        document.querySelectorAll('[class*="think-header"]').length,
        document.querySelectorAll('[class*="markdown-custom-process-group"]').length,
        document.querySelectorAll('[class*="markdown-custom-process"]').length,
      ])`,
      'render signature',
    ).catch(() => '');
  const deadline = Date.now() + timeoutSec * 1000;
  let last = '';
  let stableSince = 0;
  while (Date.now() < deadline) {
    const current = await signature();
    if (current === last) {
      if (!stableSince) stableSince = Date.now();
      if (Date.now() - stableSince >= 1500) return;
    } else {
      last = current;
      stableSince = 0;
    }
    await pause(0.3);
  }
};

/**
 * 思考内联渲染探针（LONG_TASK_INTERLEAVED，双轨）：
 * 终态断言思考块按轮次成块、旧顶部思考区退场、工具组存在、终态全收起。
 * 活动思考块的实时展开态由组件单测覆盖（mock 事件连发快于 DOM 采样步长）。
 */
const driveThinkRenderProbe = async () => {
  await waitForReplaySettled();
  await waitForRenderStable();
  const probe = await pageJs(
    String.raw`(() => {
      const headers = [...document.querySelectorAll('[class*="think-header"]')];
      return JSON.stringify({
        thinkCount: headers.length,
        allThought: headers.every((h) => (h.textContent || '').includes('已思考')),
        legacyHeader: !!document.querySelector('[class*="thinking-header"]'),
        groupCount: document.querySelectorAll('[class*="markdown-custom-process-group"]').length,
        expandedCount: [...document.querySelectorAll('[class*="think-content"]')].filter(
          (c) => c.className.includes('is-expanded'),
        ).length,
        contentOk: [...document.querySelectorAll('[class*="think-content-inner"]')].some(
          (c) => (c.textContent || '').includes('第一轮思考'),
        ),
      });
    })()`,
    'think render probe',
  );
  const parsed = JSON.parse(probe);
  expect(
    parsed.thinkCount === 2,
    `期望 2 个思考块（两轮思考），实际 ${parsed.thinkCount}`,
  );
  expect(parsed.allThought, `思考块标题应全部为「已思考」：${probe}`);
  expect(!parsed.legacyHeader, '旧顶部思考区（thinking-header）不应出现');
  expect(parsed.groupCount >= 1, `应存在工具调用组，实际 ${parsed.groupCount}`);
  expect(
    parsed.expandedCount === 0,
    `终态后思考块应全部收起，实际展开 ${parsed.expandedCount} 个`,
  );
  expect(parsed.contentOk, '思考内容解码异常（未见「第一轮思考」文本）');
};

/**
 * 渲染类型全景探针（RENDER_SHOWCASE，双轨）：
 * Plan 步骤与进度、diff 标题、工具组、耗时徽标、终端输出、task-result、
 * conversation 链接逐一断言；OpenUI inline 断言仅 legacy 轨执行
 * （runtime 轨投影未接 OpenUI applier，已知缺口）。
 */
const driveRenderShowcaseProbe = async () => {
  await waitForReplaySettled();
  await waitForRenderStable();
  const probe = await pageJs(
    String.raw`(() => {
      const bodyText = document.body.textContent;
      return JSON.stringify({
        planStepText: bodyText.includes('部署发布上线'),
        planFirstStep: bodyText.includes('拉取订单数据'),
        planProgress: bodyText.includes('3/3'),
        diffTitle: bodyText.includes('report/index.html'),
        groupCount: document.querySelectorAll('[class*="markdown-custom-process-group"]').length,
        groupLabel: bodyText.includes('工具调用'),
        durationText: /(^|[^0-9])(1\.8s|2\.4s|3\.2s|6s)([^0-9]|$)/.test(bodyText),
        terminalCmd: bodyText.includes('$ pnpm build'),
        exitOkBadge: bodyText.includes('exit 0'),
        taskResultText: bodyText.includes('月度报表页面'),
        conversationLink: bodyText.includes('查看任务详情'),
        thinkCount: document.querySelectorAll('[class*="think-header"]').length,
      });
    })()`,
    'render showcase probe',
  );
  const parsed = JSON.parse(probe);
  expect(
    parsed.planStepText && parsed.planFirstStep,
    `Plan 步骤应渲染：${probe}`,
  );
  expect(parsed.planProgress, `Plan 进度摘要（3/3）应渲染：${probe}`);
  expect(parsed.diffTitle, '文件 diff 标题（report/index.html）应渲染');
  expect(
    parsed.groupCount >= 1 && parsed.groupLabel,
    `工具调用组应渲染：${probe}`,
  );
  expect(parsed.durationText, `工具耗时徽标应渲染：${probe}`);
  expect(
    parsed.terminalCmd && parsed.exitOkBadge,
    `终端输出卡片应渲染（命令行 + exit 徽标）：${probe}`,
  );
  expect(parsed.taskResultText, 'task-result 行应渲染');
  expect(parsed.conversationLink, 'conversation 链接应渲染');
  expect(parsed.thinkCount >= 1, `思考块应渲染：${probe}`);

  const line = await probeLine();
  if (line === 'LEGACY') {
    await waitForText('订单月度看板', 15);
    const pieProbe = await pageJs(
      String.raw`(() => JSON.stringify({
        kpi: document.body.textContent.includes('12,480'),
        pieTitle: document.body.textContent.includes('渠道占比'),
        chartSvg: document.querySelectorAll('svg[class*="recharts"], svg.recharts-surface').length,
      }))()`,
      'showcase openui probe',
    );
    const pie = JSON.parse(pieProbe);
    expect(pie.kpi && pie.pieTitle, `看板 KPI/饼图标题应渲染：${pieProbe}`);
    expect(pie.chartSvg >= 1, `饼图应渲染为 svg（recharts）：${pieProbe}`);
  }
};

/**
 * 终端输出探针（TERMINAL_OUTPUT，双轨）：
 * 命令行标题、退出码徽标（0 绿 / 1 红）、耗时徽标、点击展开全量输出。
 */
const driveTerminalOutputProbe = async () => {
  await waitForReplaySettled();
  await waitForRenderStable();
  const probe = await pageJs(
    String.raw`(() => {
      const bodyText = document.body.textContent;
      return JSON.stringify({
        installCmd: bodyText.includes('$ npm install'),
        exitOk: bodyText.includes('exit 0'),
        exitErr: bodyText.includes('exit 1'),
        testCmd: bodyText.includes('$ npm test'),
        finalText: bodyText.includes('测试全部通过'),
        collapsedOutputHidden: !bodyText.includes('found 0 vulnerabilities'),
      });
    })()`,
    'terminal output probe',
  );
  const parsed = JSON.parse(probe);
  expect(parsed.installCmd, '命令行标题应渲染（$ npm install）');
  expect(parsed.testCmd, '命令行标题应渲染（$ npm test）');
  expect(parsed.exitOk, 'exit 0 徽标应渲染');
  expect(parsed.exitErr, 'exit 1 徽标应渲染');
  expect(parsed.finalText, '终态正文应渲染');
  expect(
    parsed.collapsedOutputHidden,
    `终态下未展开的终端输出不应露出全文：${probe}`,
  );

  // 点击第一个终端卡片标题 → 展开全量输出块
  const terminalTitles = await pageJs(
    String.raw`(() => {
      const titles = [...document.querySelectorAll(
        '[class*="process-title"][class*="is-terminal"]',
      )];
      if (!titles.length) return 0;
      titles[0].click();
      return titles.length;
    })()`,
    'click terminal title',
  );
  await pause(0.4);
  const fullBlockCount = await pageJs(
    String.raw`document.querySelectorAll('[class*="terminal-output"]').length`,
    'terminal full blocks',
  );
  expect(
    Number(terminalTitles) >= 3,
    `应有 ≥3 个终端卡片（install/test/retest），实际 ${terminalTitles}`,
  );
  expect(
    Number(fullBlockCount) >= 1,
    `点击展开后应出现终端输出块，实际 ${fullBlockCount}`,
  );
};

/**
 * 折叠效果全景探针（COLLAPSE_SHOWCASE，双轨）：
 * 复刻真实任务形态的汇总演示——4 轮思考 + 2 个工具组 + 1 张终端卡全部收起为
 * 摘要行、终端收起不漏全文、点击展开可回看。
 */
const driveCollapseShowcaseProbe = async () => {
  await waitForReplaySettled();
  await waitForRenderStable();
  const probe = await pageJs(
    String.raw`(() => {
      const bodyText = document.body.textContent;
      const thinkHeaders = [...document.querySelectorAll('[class*="think-header"]')];
      return JSON.stringify({
        thinkCount: thinkHeaders.length,
        thinkAllThought: thinkHeaders.every((h) => (h.textContent || '').includes('已思考')),
        thinkExpanded: [...document.querySelectorAll('[class*="think-content"]')].filter(
          (c) => c.className.includes('is-expanded'),
        ).length,
        groups: document.querySelectorAll('[class*="markdown-custom-process-group"]').length,
        groupLabel: bodyText.includes('执行过程'),
        terminalCmd: bodyText.includes('$ echo demo-$((41+1))'),
        exitOk: bodyText.includes('exit 0'),
        terminalLeak: bodyText.includes('real\t0m0.01s'),
        bodyFinal: bodyText.includes('折叠为摘要行'),
      });
    })()`,
    'collapse showcase probe',
  );
  const parsed = JSON.parse(probe);
  expect(parsed.thinkCount >= 4, `应有 ≥4 个思考块（4 轮思考）：${probe}`);
  expect(parsed.thinkAllThought, `思考块应全部为「已思考」摘要态：${probe}`);
  expect(
    parsed.thinkExpanded === 0,
    `终态思考块应全部收起，实际展开 ${parsed.thinkExpanded} 个`,
  );
  // 终态聚合（collapseTerminalProcesses）：全部组/思考/中间正文收拢为单个「执行过程」组
  expect(
    parsed.groups === 1,
    `终态应聚合为单个执行过程组，实际 ${parsed.groups} 个：${probe}`,
  );
  expect(parsed.groupLabel, '聚合组摘要行（执行过程）应渲染');
  expect(
    parsed.terminalCmd && parsed.exitOk,
    `终端卡应渲染（命令行 + exit 徽标）：${probe}`,
  );
  expect(
    !parsed.terminalLeak,
    `终端收起时不应露出全量输出（real 0m0.01s 标记行）：${probe}`,
  );
  expect(parsed.bodyFinal, '终态正文应渲染');

  // 点击终端卡标题展开 → 标记行可见
  await pageJs(
    String.raw`[...document.querySelectorAll('[class*="process-title"][class*="is-terminal"]')][0].click()`,
    'click terminal title',
  );
  await pause(0.4);
  const expanded = await pageJs(
    String.raw`document.body.textContent.includes('real\t0m0.01s')`,
    'terminal expanded',
  );
  expect(expanded === true, '点击终端卡后应展开露出全量输出');
};

/**
 * 终态执行过程聚合探针（TERMINAL_COLLAPSE，双轨）：
 * 多轮「正文-工具组」交错长任务终态后，前面的中间正文/工具组聚合为
 * 单个「执行过程」折叠区（收起），只展示最后一段正文；展开可回看中间正文。
 */
const driveTerminalCollapseProbe = async () => {
  await waitForReplaySettled();
  await waitForRenderStable();
  const probe = await pageJs(
    String.raw`(() => {
      const bodyText = document.body.textContent;
      const groups = [...document.querySelectorAll(
        '[class*="markdown-custom-process-group"]',
      )];
      const expandedContents = [...document.querySelectorAll(
        '[class*="group-content"]',
      )].filter((c) => (c.className || '').includes('is-expanded'));
      return JSON.stringify({
        groupCount: groups.length,
        hasExecutionLabel: bodyText.includes('执行过程'),
        midTextInDom: bodyText.includes('第一轮结论'),
        finalTextVisible: bodyText.includes('改造完成：入口与工具模块'),
        expandedCount: expandedContents.length,
      });
    })()`,
    'terminal collapse probe',
  );
  const parsed = JSON.parse(probe);
  expect(
    parsed.groupCount === 1,
    `终态应聚合为单个执行过程组，实际 ${parsed.groupCount} 个：${probe}`,
  );
  expect(parsed.hasExecutionLabel, `聚合组标题（执行过程）应渲染：${probe}`);
  expect(parsed.midTextInDom, `中间正文应保留在折叠区 DOM 内：${probe}`);
  expect(parsed.finalTextVisible, `最终正文应保留在折叠区外可见：${probe}`);
  expect(
    parsed.expandedCount === 0,
    `终态聚合组应默认收起，实际展开 ${parsed.expandedCount} 个：${probe}`,
  );

  // 点击聚合组 header 展开 → 中间正文可见
  await pageJs(
    String.raw`[...document.querySelectorAll('[class*="group-header"]')][0].click()`,
    'click execution group header',
  );
  await pause(0.5);
  const expanded = await pageJs(
    String.raw`(() => {
      const expandedContents = [...document.querySelectorAll(
        '[class*="group-content"]',
      )].filter((c) => (c.className || '').includes('is-expanded'));
      return JSON.stringify({
        expandedCount: expandedContents.length,
        midTextVisible: expandedContents.some((c) =>
          (c.textContent || '').includes('第一轮结论'),
        ),
      });
    })()`,
    'execution group expanded',
  );
  const expandedParsed = JSON.parse(expanded);
  expect(expandedParsed.expandedCount >= 1, `点击聚合组后应展开：${expanded}`);
  expect(expandedParsed.midTextVisible, `展开后中间正文应可见：${expanded}`);
};

/**
 * 交互型用例：speed 放大留出点击窗口（delayMs × speed = 等待窗）；
 * 干预类走 ask 模式（审批 DockPanel 的业务门禁——会话框开启审批才出现）；
 * 渲染探针（×RenderProbe）speed 用瞬间档，收尾后只读断言终态 DOM。
 */
/**
 * V2 渲染器轨迹探针（RENDERER_SHOWCASE · conversationRenderer=v2）：
 * 外层折叠头存在且可展开 → 节点按类别渲染（含 SubAgent）→
 * 最终回答常显于轨迹外。终态 balanced 默认收起，先手动展开再探。
 */
const driveRendererTraceV2Probe = async () => {
  await waitForReplaySettled();
  await waitForRenderStable();
  const initial = await pageJs(
    String.raw`(() => {
      const toggle = document.querySelector('[data-testid="v2-trace-toggle"]');
      return JSON.stringify({
        hasToggle: !!toggle,
        expanded: toggle ? toggle.getAttribute('aria-expanded') : '',
        hasAnswer: !!document.querySelector('[data-testid="v2-final-answer"]'),
        answerText: (document.querySelector('[data-testid="v2-final-answer"]') || {}).textContent || '',
      });
    })()`,
    'v2 trace initial probe',
  );
  const initialParsed = JSON.parse(initial);
  expect(initialParsed.hasToggle, `V2 轨迹折叠头应存在：${initial}`);
  expect(
    initialParsed.expanded === 'false',
    `终态 balanced 默认收起，实际 ${initialParsed.expanded}：${initial}`,
  );
  expect(initialParsed.hasAnswer, '最终回答区应常显');

  await pageJs(
    String.raw`document.querySelector('[data-testid="v2-trace-toggle"]').click()`,
    'v2 trace expand',
  );
  await pause(0.3);
  const expanded = await pageJs(
    String.raw`(() => {
      const kinds = [...document.querySelectorAll('[data-node-kind]')].map(
        (n) => n.getAttribute('data-node-kind'),
      );
      return JSON.stringify({
        expanded: document.querySelector('[data-testid="v2-trace-toggle"]').getAttribute('aria-expanded'),
        kinds,
        hasSubagent: kinds.includes('subagent'),
        hasReasoning: kinds.includes('reasoning'),
        hasNarration: !!document.querySelector('[data-testid="v2-narration"]'),
        toolRows: kinds.filter((k) => k === 'tool').length,
      });
    })()`,
    'v2 trace expanded probe',
  );
  const expandedParsed = JSON.parse(expanded);
  expect(expandedParsed.expanded === 'true', `点击后轨迹应展开：${expanded}`);
  expect(expandedParsed.hasSubagent, `应含 SubAgent 节点：${expanded}`);
  expect(expandedParsed.hasReasoning, `应含思考节点：${expanded}`);
  expect(
    expandedParsed.toolRows >= 2,
    `工具节点应 ≥2（检索/抓取）：${expanded}`,
  );

  // 最终回答文本（finalResult.outputText）在折叠区外常显
  const answer = await pageJs(
    String.raw`document.querySelector('[data-testid="v2-final-answer"]').textContent`,
    'v2 answer text',
  );
  expect(
    String(answer).includes('竞品分析完成'),
    `最终回答应含 outputText 内容：${answer}`,
  );
};

/** V2 三层 disclosure、类型化详情与无卡片嵌套的真实 DOM 验收。 */
const driveGroupedToolTraceV2Probe = async () => {
  await waitForReplaySettled();
  await waitForRenderStable();
  const initial = await pageJs(
    String.raw`(() => {
      const trace = document.querySelector('[data-testid="v2-trace-toggle"]');
      return JSON.stringify({
        traceExpanded: trace?.getAttribute('aria-expanded'),
        answer: document.querySelector('[data-testid="v2-final-answer"]')?.textContent || '',
      });
    })()`,
    'grouped trace initial',
  );
  const initialParsed = JSON.parse(initial);
  expect(
    initialParsed.traceExpanded === 'false',
    `终态整轮轨迹应自动收起：${initial}`,
  );
  expect(
    initialParsed.answer.includes('V2 三层工具分组示例已准备完成'),
    `最终回答应常显：${initial}`,
  );

  await pageJs(
    String.raw`document.querySelector('[data-testid="v2-trace-toggle"]').click()`,
    'expand grouped trace',
  );
  await pause(0.3);
  const grouped = await pageJs(
    String.raw`(() => {
      const groups = [...document.querySelectorAll('[data-tool-group-id]')];
      const standalone = document.querySelector('[data-node-id="group-browser-1"]');
      return JSON.stringify({
        groupCount: groups.length,
        ids: groups.map((group) => group.getAttribute('data-tool-group-id')),
        expanded: groups.map((group) => group.querySelector(':scope > button')?.getAttribute('aria-expanded')),
        titles: groups.map((group) => group.querySelector(':scope > button')?.textContent || ''),
        hasStandaloneBrowser: !!standalone,
      });
    })()`,
    'grouped trace structure',
  );
  const groupedParsed = JSON.parse(grouped);
  expect(groupedParsed.groupCount === 2, `应有两段工具组：${grouped}`);
  expect(
    groupedParsed.expanded.every((value) => value === 'false'),
    `终态历史组应默认收起：${grouped}`,
  );
  expect(
    groupedParsed.titles[0].includes('读取了文件') &&
      groupedParsed.titles[0].includes('运行了命令'),
    `首组标题应按类型汇总：${grouped}`,
  );
  expect(groupedParsed.hasStandaloneBrowser, `单工具不应套组：${grouped}`);

  await pageJs(
    String.raw`document.querySelector('[data-tool-group-id="tool-group:group-read-1"] > button').click()`,
    'expand first tool group',
  );
  await pause(0.2);
  const rows = await pageJs(
    String.raw`(() => JSON.stringify(
      [...document.querySelectorAll('[data-tool-group-id="tool-group:group-read-1"] [data-node-id]')]
        .map((node) => node.getAttribute('data-node-id'))
    ))()`,
    'group child order',
  );
  expect(
    JSON.stringify(JSON.parse(rows)) ===
      JSON.stringify(['group-read-1', 'group-read-2', 'group-run-1']),
    `组内应逐条保序且不去重：${rows}`,
  );

  await pageJs(
    String.raw`document.querySelector('[data-node-id="group-run-1"] button').click()`,
    'expand terminal detail',
  );
  await pause(0.2);
  const detail = await pageJs(
    String.raw`(() => {
      const detail = document.querySelector('[data-node-id="group-run-1"] [data-tool-detail-kind="terminal"]');
      return JSON.stringify({
        hasDetail: !!detail,
        text: detail?.textContent || '',
        hasLegacyParams: !!detail?.querySelector('[class*="params-response-view"], [class*="markdown-custom-process"]'),
      });
    })()`,
    'terminal typed detail',
  );
  const detailParsed = JSON.parse(detail);
  expect(detailParsed.hasDetail, `终端应有类型化详情：${detail}`);
  expect(
    detailParsed.text.includes('Shell'),
    `终端详情应显示 Shell：${detail}`,
  );
  expect(!detailParsed.hasLegacyParams, `不得嵌套旧参数卡：${detail}`);
};

const driveRawJsxProbe = async () => {
  await waitForReplaySettled();
  await waitForRenderStable();
  const probe = await pageJs(
    String.raw`JSON.stringify({
      history: document.body.textContent.includes('<input ref={historyInputRef} />'),
      streamed: document.body.textContent.includes('<input ref={fileInputRef} />'),
      bold: [...document.querySelectorAll('strong')].some((node) => node.textContent === '加粗'),
      v2Fallback: !!document.querySelector('[data-v2-fallback="v1"]'),
      markdownFallback: !!document.querySelector('[data-testid="markdown-render-fallback"]'),
    })`,
    'raw JSX probe',
  );
  const result = JSON.parse(probe);
  expect(
    result.history && result.streamed,
    `历史或流式 JSX 原文缺失：${probe}`,
  );
  expect(result.bold, `普通 Markdown 应继续渲染：${probe}`);
  expect(
    !result.v2Fallback && !result.markdownFallback,
    `不应触发渲染回退：${probe}`,
  );
};

const INTERACTIVE_CASES = [
  {
    id: 'RAW_JSX_REF',
    speed: 0.25,
    drive: driveRawJsxProbe,
    renderers: ['v1', 'v2'],
  },
  // dock/输入区驱动：渲染无关，双渲染线都跑
  {
    id: 'PERMISSION_REQUEST',
    speed: 5,
    drive: drivePermissionAllow,
    agentMode: 'ask',
    renderers: ['v1', 'v2'],
  },
  {
    id: 'ASK_QUESTION',
    speed: 5,
    drive: driveAskSubmit,
    agentMode: 'ask',
    renderers: ['v1', 'v2'],
  },
  {
    id: 'INTERVENTION_STACK',
    speed: 0.25,
    drive: driveInterventionStack,
    agentMode: 'ask',
    renderers: ['v1', 'v2'],
  },
  {
    id: 'MESSAGE_QUEUE_HOLDING',
    speed: 0.25,
    drive: driveQueueHolding,
    renderers: ['v1', 'v2'],
  },
  // V1 DOM 探针（think-header/process-group 等）：仅 v1
  // OpenUI 双渲染断言：V1（MarkdownCustomProcess 挂载）与 V2（OpenUiTraceNode
  // 常显挂载）都应渲染出看板/表单与动作回发。
  {
    id: 'OPENUI_RENDER',
    speed: 0.05,
    drive: driveOpenuiRender,
    renderers: ['v1', 'v2'],
  },
  {
    id: 'OPENUI_INTERACTIVE',
    speed: 0.05,
    drive: driveOpenUiInteractiveProbe,
    renderers: ['v1', 'v2'],
  },
  { id: 'LONG_TASK_INTERLEAVED', speed: 0.05, drive: driveThinkRenderProbe },
  { id: 'RENDER_SHOWCASE', speed: 0.05, drive: driveRenderShowcaseProbe },
  { id: 'TERMINAL_OUTPUT', speed: 0.05, drive: driveTerminalOutputProbe },
  { id: 'COLLAPSE_SHOWCASE', speed: 0.05, drive: driveCollapseShowcaseProbe },
  { id: 'TERMINAL_COLLAPSE', speed: 0.05, drive: driveTerminalCollapseProbe },
  // V2 轨迹探针（V2 DOM）：仅 v2
  {
    id: 'RENDERER_SHOWCASE',
    speed: 0.05,
    drive: driveRendererTraceV2Probe,
    renderers: ['v2'],
  },
  {
    id: 'V2_GROUPED_TOOL_TRACE',
    speed: 0.05,
    drive: driveGroupedToolTraceV2Probe,
    renderers: ['v2'],
  },
];

// ---------- 过滤 ----------
const interactiveIds = new Set(INTERACTIVE_CASES.map((c) => c.id));
const scenarioFilter = E2E.E2E_SCENARIOS
  ? new Set(E2E.E2E_SCENARIOS.split(',').map((s) => s.trim()))
  : null;
const lineFilter = E2E.E2E_LINE || 'both';
if (!['legacy', 'runtime', 'both'].includes(lineFilter)) {
  throw new Error(`E2E_LINE 仅支持 legacy|runtime|both，收到: ${lineFilter}`);
}
const lines = lineFilter === 'both' ? ['legacy', 'runtime'] : [lineFilter];
// 渲染线（V2 双线重构）：断言型场景断言为状态化（非 DOM 化），V1/V2 通用；
// 交互型用例按 renderers 声明（V1 DOM 探针类仅 v1，dock/输入区驱动类双渲染）。
const rendererFilter = E2E.E2E_RENDERER || 'both';
if (!['v1', 'v2', 'both'].includes(rendererFilter)) {
  throw new Error(`E2E_RENDERER 仅支持 v1|v2|both，收到: ${rendererFilter}`);
}
const renderers = rendererFilter === 'both' ? ['v1', 'v2'] : [rendererFilter];
// MESSAGE_QUEUE_HOLDING 无 autoplay 断言型意义（单发不排队），仅交互段覆盖
const scenarios = allScenarios.filter(
  (meta) =>
    !meta.responseDriven &&
    meta.id !== 'MESSAGE_QUEUE_HOLDING' &&
    !meta.realTiming &&
    (!scenarioFilter || scenarioFilter.has(meta.id)),
);
const interactiveCases = INTERACTIVE_CASES.filter(
  (testCase) => !scenarioFilter || scenarioFilter.has(testCase.id),
);
// ---------- 通用 case 执行 ----------
const runCase = async (
  meta,
  line,
  { speed = SPEED, timeoutSec, drive, agentMode, renderer = 'v1' } = {},
) => {
  const url =
    `${APP_BASE}${PAGE_PATH}?scenario=${encodeURIComponent(meta.id)}` +
    `&speed=${speed}&autoplay=1&conversationRuntime=${
      line === 'runtime' ? 1 : 0
    }` +
    `&conversationRenderer=${renderer}` +
    `&lang=zh-CN` +
    (agentMode ? `&agentMode=${agentMode}` : '');
  await withTimeout(gotoAndWait(url, { timeout: 40 }), 60000, 'gotoAndWait');
  await pause(1);

  const probed = await probeLine();
  expect(
    probed === (line === 'runtime' ? 'RUNTIME' : 'LEGACY'),
    `轨归属探针期望 ${line.toUpperCase()}，实际 ${probed}`,
  );

  // 交互驱动先于收尾判定：审批/填表需在场景等待窗内完成，交互后流继续
  if (drive) await drive();

  const snapshot = await waitForSettled(meta, timeoutSec);
  expect(
    snapshot.scenarioId === meta.id,
    `断言快照场景不符：期望 ${meta.id}，实际 ${snapshot.scenarioId}`,
  );
  expect(
    snapshot.line === line,
    `断言快照轨不符：期望 ${line}，实际 ${snapshot.line}`,
  );
  expect(
    snapshot.renderer === renderer,
    `断言快照渲染线不符：期望 ${renderer}，实际 ${snapshot.renderer}`,
  );
  expect(
    snapshot.sawActive,
    '疑似断言空转：全程未见流式活跃态（sawActive=false）',
  );
  checkConsole(snapshot);
  return snapshot;
};

const runNamedCase = async (name, meta, line, options = {}) => {
  try {
    const snapshot = await runCase(meta, line, options);
    cliLog(`✅ ${name}（messages=${snapshot.messageCount}）`);
    results.push({ name, ok: true });
  } catch (error) {
    const isInteractive = name.includes('交互');
    const known = KNOWN_ISSUES.find(
      (k) =>
        k.scenario === meta.id &&
        k.line === line &&
        Boolean(k.interactive) === isInteractive,
    );
    if (known) {
      cliLog(`⚠️  KNOWN-FAIL ${name} — ${known.reason}`);
      knownFails.push({ name, reason: known.reason, error: String(error) });
    } else {
      cliLog(`❌ ${name} — ${String(error).slice(0, 220)}`);
      fail(name, error);
    }
  }
};

// ---------- 单标签串行矩阵 ----------
cliLog(
  `断言型 ${scenarios.length}/${allScenarios.length} 场景 × 轨 ${lines.join(
    '/',
  )} × 渲染线 ${renderers.join('/')}，` +
    `交互型 ${interactiveCases.length} 用例，speed=${SPEED}，超时 ${TIMEOUT_SEC}s` +
    (E2E.E2E_REAL_TIMING === '1' ? '，含真实时长子集' : ''),
);

// ego-browser 的 tab 按 task space 隔离：套件独占一个空间，跑完即焚
// ego-browser 注入的全局命令（非 React hook）
// eslint-disable-next-line react-hooks/rules-of-hooks
const task = await useOrCreateTaskSpace('mock chat e2e acceptance');
await openOrReuseTab(APP_BASE, { wait: true, timeout: 40 });

// 文案语言由每个 case URL 的 &lang=zh-CN 钉死（查询模式请求按
// Accept-Language 识别语种，Agent 浏览器为 en-US 会被下发英文词典）。
// 注意：不清理登录残留——SESSION_RESUME 的 sub 续接流依赖本地会话态。

let index = 0;
const interactiveRuns = interactiveCases.reduce((sum, testCase) => {
  const caseRenderers = (testCase.renderers ?? ['v1']).filter((r) =>
    renderers.includes(r),
  );
  return sum + caseRenderers.length * lines.length;
}, 0);
const total =
  scenarios.length * lines.length * renderers.length + interactiveRuns;

// 断言型矩阵：数据线 × 渲染线四组合
for (const meta of scenarios) {
  for (const line of lines) {
    for (const renderer of renderers) {
      index += 1;
      await runNamedCase(
        `[${index}/${total}] ${meta.id} · ${line} · ${renderer}`,
        meta,
        line,
        { renderer },
      );
    }
  }
}

// 交互型用例（M3）：goto → 交互驱动 → 收尾判定；渲染线按用例声明与过滤器交集
for (const line of lines) {
  for (const testCase of interactiveCases) {
    for (const renderer of (testCase.renderers ?? ['v1']).filter((r) =>
      renderers.includes(r),
    )) {
      index += 1;
      await runNamedCase(
        `[${index}/${total}] ${testCase.id} · ${line} · ${renderer} · 交互`,
        allScenarios.find((meta) => meta.id === testCase.id),
        line,
        {
          speed: testCase.speed,
          drive: testCase.drive,
          agentMode: testCase.agentMode,
          renderer,
        },
      );
    }
  }
}

// 真实时长子集（M3）：默认不跑，E2E_REAL_TIMING=1 时以真实速度追加
if (E2E.E2E_REAL_TIMING === '1') {
  const realTimingScenarios = allScenarios.filter((meta) => meta.realTiming);
  for (const meta of realTimingScenarios) {
    for (const line of lines) {
      index += 1;
      await runNamedCase(
        `[${index}] ${meta.id} · ${line} · 真实时长`,
        meta,
        line,
        { speed: 1, timeoutSec: REAL_TIMING_TIMEOUT_SEC },
      );
      // LATE_CHUNK_SLOW 守卫证据：迟到分片不得上屏（终态守卫丢弃）。
      // 限定消息列表区域——mock 页右侧「SSE 事件」面板会展示服务端发出的
      // 全部事件文本（含迟到分片），查整个 body 会误报
      if (meta.id === 'LATE_CHUNK_SLOW') {
        const leaked = await pageJs(
          String.raw`(() => {
            const items = [...document.querySelectorAll(
              '[class*="message-item"], [class*="chat-message"], [data-message-id]'
            )];
            return items.some(el => el.textContent.includes('迟到分片'));
          })()`,
          '守卫证据消息区探查',
        );
        try {
          expect(
            !leaked,
            '迟到分片未被终态守卫丢弃（消息列表出现「迟到分片」文本）',
          );
          cliLog(
            `✅ [${index}] LATE_CHUNK_SLOW 守卫证据 · ${line}（迟到分片已丢弃）`,
          );
          results.push({
            name: `[${index}] LATE_CHUNK_SLOW 守卫证据 · ${line}`,
            ok: true,
          });
        } catch (error) {
          const known = KNOWN_ISSUES.find(
            (k) => k.scenario === 'LATE_CHUNK_SLOW' && k.line === line,
          );
          if (known) {
            cliLog(
              `⚠️  KNOWN-FAIL [${index}] LATE_CHUNK_SLOW 守卫证据 · ${line} — ${known.reason}`,
            );
            knownFails.push({
              name: `[${index}] LATE_CHUNK_SLOW 守卫证据 · ${line}`,
              reason: known.reason,
              error: String(error),
            });
          } else {
            cliLog(
              `❌ [${index}] LATE_CHUNK_SLOW 守卫证据 · ${line} — ${error}`,
            );
            fail(`[${index}] LATE_CHUNK_SLOW 守卫证据 · ${line}`, error);
          }
        }
      }
    }
  }
} else {
  const skipped = allScenarios.filter((meta) => meta.realTiming).length;
  if (skipped) {
    cliLog(`⏭️  真实时长场景 ×${skipped} 已跳过（E2E_REAL_TIMING=1 启用）`);
  }
}

// ---------- 汇总 ----------
const passed = results.filter((r) => r.ok).length;
const failed = results.filter((r) => !r.ok);
cliLog('\n========== Mock 场景矩阵汇总 ==========');
for (const r of results) {
  if (!r.ok) cliLog(`FAIL  ${r.name}  ← ${r.error}`);
}
for (const k of knownFails) {
  cliLog(`KNOWN-FAIL  ${k.name}  ← ${k.reason}`);
}
cliLog(
  `共 ${results.length + knownFails.length} 项，通过 ${passed}，失败 ${
    failed.length
  }，已知差异 ${knownFails.length}`,
);

await completeTaskSpace(task.id, { keep: false });

if (failed.length > 0) {
  throw new Error(`Mock E2E 矩阵失败 ${failed.length} 项`);
}
