// 真实链路冒烟测试：通过 HTTP 接口建一间 6 人局并开局，然后用 jsdom 分别渲染
// 「玩家端」和「法官总控台」，检查页面能挂载、能拿到真实的房间/游戏数据、无运行时异常。
// 前置：服务端已运行（默认 http://127.0.0.1:8790），且已 npm run build。
// 运行：node scripts/flow-smoke.mjs [baseUrl]
import { JSDOM, VirtualConsole } from 'jsdom';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = process.argv[2] || 'http://127.0.0.1:8790';
const bundleUrl = pathToFileURL(path.join(root, 'dist', 'app.js')).href;

const BEGINNER = {
  mode: 'beginner',
  playerCount: 6,
  roleCounts: { wolf: 2, villager: 2, seer: 1, witch: 1, hunter: 0, idiot: 0, guard: 0 },
  winCondition: 'city',
  sheriffEnabled: false,
  selfDestructEnabled: false,
};

async function call(pathname, { token, body } = {}) {
  const res = await fetch(base + pathname, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token ? { 'x-token': token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) throw new Error(`${pathname} 失败：${json.error || res.status}`);
  return json;
}

const problems = [];
function check(name, ok, detail = '') {
  console.log(`${ok ? '  ok' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) problems.push(name);
}

async function mountApp({ code, token, path: route, label, mustContain }) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (err) => {
    const msg = String(err.message || err);
    if (!msg.includes('Not implemented')) errors.push(msg);
  });
  virtualConsole.on('error', (...args) => errors.push(args.join(' ')));

  const dom = new JSDOM(`<!doctype html><html lang="zh-CN"><body><div id="root"></div></body></html>`, {
    url: base + route,
    pretendToBeVisual: true,
    virtualConsole,
  });
  const { window } = dom;
  window.localStorage.setItem(`night-werewolf.token.${code}`, token);
  window.scrollTo = () => {};
  window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  for (const key of [
    'window', 'document', 'navigator', 'location', 'history', 'localStorage', 'sessionStorage',
    'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLAnchorElement', 'Node', 'Element',
    'MutationObserver',
    'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'DOMRect', 'SVGElement', 'matchMedia', 'scrollTo',
  ]) {
    if (window[key] === undefined) continue;
    const value = typeof window[key] === 'function' ? window[key].bind(window) : window[key];
    try {
      Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
    } catch {
      /* 只读全局，忽略 */
    }
  }

  await import(`${bundleUrl}?${label}`);
  await new Promise((r) => setTimeout(r, 900));

  const rootEl = window.document.getElementById('root');
  const text = rootEl?.textContent ?? '';
  const missing = mustContain.filter((word) => !text.includes(word));
  return { text, missing, errors, buttons: window.document.querySelectorAll('button').length, html: rootEl?.innerHTML ?? '' };
}

async function main() {
  console.log(`目标服务：${base}`);
  const health = await call('/api/health');
  check('服务健康检查通过', health.ok === true, `房间数 ${health.rooms}`);

  const created = await call('/api/rooms', { body: { name: '流程冒烟局', nickname: '法官', asJudge: true, config: BEGINNER } });
  const code = created.code;
  check('创建房间成功', /^\d{6}$/.test(code), `房号 ${code}`);
  const judgeToken = created.token;

  const players = [];
  for (let i = 1; i <= 6; i += 1) {
    const joined = await call(`/api/rooms/${code}/join`, { body: { nickname: `玩家${i}` } });
    players.push(joined);
  }
  check('6 名玩家全部加入', players.length === 6);

  const lobby = await call(`/api/rooms/${code}`, { token: judgeToken });
  check('法官看到 6 个座位', lobby.view?.seatsFilled === 6, `canStart=${lobby.view?.canStart}`);
  check('人齐后可以开始', lobby.view?.canStart === true);

  const start = await call(`/api/rooms/${code}/action`, { token: judgeToken, body: { type: 'start' } });
  check('开局成功', start.ok === true);

  const judgeView = await call(`/api/rooms/${code}`, { token: judgeToken });
  check('进入游戏后状态为 playing', judgeView.view?.game != null, `phase=${judgeView.view?.game?.phase}`);

  const playerOne = await call(`/api/rooms/${code}`, { token: players[0].token });
  const myRole = playerOne.view?.game?.myRole;
  check('玩家能拿到自己的身份', typeof myRole === 'string', `1 号身份 ${myRole}`);
  check('玩家视图不含他人身份字段', !JSON.stringify(playerOne.view).includes('"camp":"wolf"') || myRole === 'wolf');

  const playerRender = await mountApp({
    code,
    token: players[0].token,
    path: `/room/${code}`,
    label: 'player',
    mustContain: ['玩家座位', '号', '阶段'],
  });
  check('玩家端页面挂载成功', playerRender.html.length > 800, `root ${playerRender.html.length} 字符`);
  check('玩家端显示真实对局信息', playerRender.missing.length === 0, playerRender.missing.join('、') || '关键词齐全');
  check('玩家端无运行时异常', playerRender.errors.length === 0, playerRender.errors.slice(0, 3).join(' | '));

  const judgeRender = await mountApp({
    code,
    token: judgeToken,
    path: `/room/${code}`,
    label: 'judge',
    mustContain: ['法官总控台', '夜间行动', '玩家'],
  });
  check('法官总控台挂载成功', judgeRender.html.length > 800, `root ${judgeRender.html.length} 字符`);
  check('法官台显示真实面板', judgeRender.missing.length === 0, judgeRender.missing.join('、') || '关键词齐全');
  check('法官台无运行时异常', judgeRender.errors.length === 0, judgeRender.errors.slice(0, 3).join(' | '));

  // 清理测试房间
  await fetch(`${base}/api/rooms/${code}/action`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-token': judgeToken },
    body: JSON.stringify({ type: 'delete' }),
  }).catch(() => {});

  console.log(`\n${problems.length ? `${problems.length} 项未通过：${problems.join('、')}` : '全部通过'}`);
  process.exit(problems.length ? 1 : 0);
}

main().catch((err) => {
  console.error('冒烟测试异常：', err.message);
  process.exit(1);
});
