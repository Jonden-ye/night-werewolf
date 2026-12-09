import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { request as nodeRequest } from 'node:http';
import { Duplex } from 'node:stream';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
import WebSocket from 'ws';

const dataDir = mkdtempSync(join(tmpdir(), 'werewolf-v3-browser-'));
const shots = process.env.SHOT_DIR || join(process.cwd(), 'shots', 'v3-round4');
mkdirSync(shots, { recursive: true });

// Managed Windows runners can deny loopback TCP. In-process mode exercises the same
// Express and ws handlers using paired streams and Playwright's browser interception.
const inProcess = process.argv.includes('--in-process');
let origin;
let child;
let server;
const peers = new Set();
const bridgeSockets = new Set();

if (inProcess) {
  process.env.DATA_DIR = dataDir;
  process.env.DEV_PLAY = '0';
  ({ server } = await import('../index.js'));
  origin = 'http://werewolf.test';
} else {
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const { port } = finder.address();
  await new Promise((resolve) => finder.close(resolve));
  origin = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, DEV_PLAY: '0' },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
}

let browser;
let observer;
try {
  if (!inProcess) {
    await until(async () => (await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(500) }).catch(() => null))?.ok);
  }
  browser = await chromium.launch({
    channel: process.env.CHROMIUM_CHANNEL || 'chrome',
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });

  const errors = [];
  const playerAudioRequests = [];

  const config = {
    mode: 'beginner',
    playerCount: 6,
    roleCounts: { wolf: 2, villager: 2, seer: 1, witch: 1, hunter: 0, idiot: 0, guard: 0 },
    winCondition: 'city',
    sheriffEnabled: true,
    selfDestructEnabled: false,
  };
  const created = await request('/api/rooms', { body: { nickname: '测试法官', name: 'V3 第四轮音频验收', config } });
  const { code, token: judgeToken } = created.body;
  assert.equal(created.body.view.flow, 'offline-v3');
  const roomUrl = `/api/rooms/${code}`;
  const roomPage = `${origin}/room/${code}`;
  const game = async (token = judgeToken) => (await request(roomUrl, { token })).body.view.game;
  const action = (token, type, payload) => request(`${roomUrl}/action`, { token, body: { type, payload } });

  const judge = await pageFor(judgeToken, { trackPlayerAudio: false });
  await judge.goto(roomPage);
  await judge.getByText('实时同步', { exact: true }).waitFor();

  const players = [];
  for (let seat = 1; seat <= 6; seat++) {
    const page = await pageFor(null, { trackPlayerAudio: true });
    await page.goto(`${origin}/join?code=${code}`);
    await page.getByLabel('你的昵称').fill(`玩家${seat}`);
    await page.getByRole('button', { name: '加入房间', exact: true }).click();
    await page.getByText('实时同步', { exact: true }).waitFor();
    const token = await page.evaluate((value) => localStorage.getItem(`night-werewolf.token.${value}`), code);
    assert.ok(token);
    players.push({ page, token, seat });
  }

  // --- A01: 大厅启用声音、试听欢迎词、播放古堡序章 BGM ---
  const button = (label, root = judge) => root.getByRole('button', { name: label, exact: true });
  await button('播放古堡序章').click();
  await until(async () => (await judge.evaluate(() => window.__directorAudio?.bgmStatus)) === 'playing');
  assert.equal(await judge.evaluate(() => window.__directorAudio?.activeBgmId), 'lobby');
  await judge.screenshot({ path: join(shots, 'v3-r4-lobby-audio.png') });

  // 开局发牌，验证大厅已启动的古堡序章无缝延续到发牌阶段
  await button('开始游戏并随机发牌').click();
  await until(async () => (await game())?.phase === 'DEALING');
  assert.equal(await judge.evaluate(() => window.__directorAudio?.bgmStatus), 'playing');
  assert.equal(await judge.evaluate(() => window.__directorAudio?.activeBgmId), 'lobby');

  const roles = (await game()).judge.players;
  const wolves = roles.filter((p) => p.role === 'wolf').map((p) => p.seat);
  const wolf1 = wolves[0];
  const wolf2 = wolves[1];
  const villager = roles.find((p) => p.role === 'villager').seat;
  const player = players.find(({ seat }) => seat === villager);
  await player.page.goto(origin + '/join?code=000000');
  assert.equal(await player.page.getByRole('link', { name: /^继续房间/ }).count(), 0);
  await player.page.evaluate((code) => localStorage.setItem('night-werewolf.recent-room',
    JSON.stringify({ code, at: Date.now() - 31 * 60_000 })), code);
  await player.page.goto(origin);
  await player.page.getByRole('heading', { name: '暗夜狼人', exact: true }).waitFor();
  assert.equal(await player.page.getByRole('link', { name: /^继续房间/ }).count(), 0);
  for (const path of [`/join?code=${code}`, '/', '/join']) {
    await player.page.goto(origin + path);
    await player.page.getByRole('link', { name: `继续房间 ${code} · ${villager} 号` }).click({ timeout: 5000 });
    await player.page.locator('.chip').filter({ hasText: '实时同步' }).waitFor();
    assert.equal(await player.page.evaluate((code) => localStorage.getItem(`night-werewolf.token.${code}`), code), player.token);
  }
  assert.equal((await game(player.token)).myRole, 'villager');
  assert.equal((await game(player.token)).judge, undefined);
  assert.equal(await player.page.evaluate(() => window.__directorAudio), undefined);

  await button('确认看牌完成 · 开始夜晚').click();
  await until(async () => (await game()).phase === 'NIGHT_BEGIN');
  await player.page.getByRole('heading', { name: /夜幕降临/ }).waitFor();

  const received = [];
  observer = openSocket(`${origin.replace(/^http/, 'ws')}/ws?code=${code}&token=${player.token}`);
  observer.on('message', (raw) => received.push(JSON.parse(String(raw))));
  await until(() => received.some((message) => message.type === 'state'));
  const originalNight = await game(player.token);
  assert.equal(originalNight.phase, 'NIGHT_WAIT');
  assert.equal((await action(player.token, 'advance')).status, 400);
  assert.equal((await action(player.token, 'audio.claim', { deviceId: 'hack' })).status, 400);

  // --- A05: 切换夜间背景音乐「暗夜降临」，调节独立音量 ---
  const nightSceneBtn = judge.getByRole('region', { name: '背景音乐控制' }).getByRole('button', { name: '播放本环节配乐 · 暗夜降临' });
  await nightSceneBtn.click();
  await until(async () => {
    const st = await judge.evaluate(() => window.__directorAudio);
    return st?.activeBgmId === 'night' && st?.bgmStatus === 'playing';
  });
  // 等待淡入完成（420ms）后检查基础音量 0.20
  await sleep(520);
  const baseBgmVol = await judge.evaluate(() => window.__directorAudio?.effectiveBgmVolume ?? 0);
  assert.ok(Math.abs(baseBgmVol - 0.2) < 0.03, `期望基础 BGM 音量约 0.20，实际 ${baseBgmVol}`);

  // --- A02 / A03 / A06: 真实 MP3 播放、自动压低 BGM (Ducking)、防抢播、暂停/继续/重播/停止 ---
  await button('播放语音').click();
  await judge.getByText('播放中', { exact: true }).waitFor();
  await sleep(240);
  const duckedState = await judge.evaluate(() => window.__directorAudio);
  assert.equal(duckedState.bgmDucked, true);
  assert.ok(duckedState.effectiveBgmVolume <= 0.06, `播报期间 BGM 应压低至 ~0.05，实际 ${duckedState.effectiveBgmVolume}`);

  // 播报中主播放键已禁用；即使通过固定台词库抽屉或连点也不会重叠
  assert.equal(await button('播放语音').isDisabled(), true);
  assert.equal(duckedState.maxConcurrentVoice, 1);

  await button('暂停').click();
  await judge.getByText('已暂停', { exact: true }).waitFor();
  await sleep(500);
  assert.equal(await judge.evaluate(() => window.__directorAudio?.bgmDucked), false);

  await button('继续').click();
  await judge.getByText('播放中', { exact: true }).waitFor();
  await button('重播').click();
  await until(async () => (await judge.evaluate(() => window.__directorAudio?.voiceStatus)) === 'playing');
  assert.equal(await judge.evaluate(() => window.__directorAudio?.maxConcurrentVoice), 1);

  await button('停止').click();
  await judge.getByText('就绪', { exact: true }).waitFor();
  await sleep(520);
  const recoveredVol = await judge.evaluate(() => window.__directorAudio?.effectiveBgmVolume ?? 0);
  assert.ok(Math.abs(recoveredVol - 0.2) < 0.03, `语音停止后 BGM 应平滑恢复至 ~0.20，实际 ${recoveredVol}`);
  await button('播放语音').click();
  await judge.getByText('播放中', { exact: true }).waitFor();
  await judge.getByText('就绪', { exact: true }).waitFor();
  await until(async () => judge.evaluate(() => {
    const audio = window.__directorAudio;
    return audio?.bgmStatus === 'playing' && !audio.bgmDucked && Math.abs(audio.effectiveBgmVolume - 0.2) < 0.03;
  }));
  assert.equal((await game()).phase, 'NIGHT_BEGIN');

  // --- A10: 第二台法官设备进入同房间，单设备独占与显式接管，且夜间玩家零额外 WS 帧 ---
  const framesBeforeTakeover = received.filter((m) => m.type === 'state').length;
  const judge2 = await pageFor(judgeToken, { trackPlayerAudio: false });
  await judge2.goto(roomPage);
  await judge2.getByText(/独占输出/).waitFor();
  assert.equal(await button('播放语音', judge2).isDisabled(), true);
  await judge2.screenshot({ path: join(shots, 'v3-r4-takeover-muted.png') });

  // judge2 显式接管 -> judge (设备1) 立即自动停止 BGM 并静音
  await judge2.getByRole('button', { name: '接管本机播放' }).first().click();
  await until(async () => (await judge.evaluate(() => window.__directorAudio?.bgmStatus)) === 'idle');
  await judge.getByText(/独占输出/).waitFor();
  assert.equal(received.filter((m) => m.type === 'state').length, framesBeforeTakeover);

  // 主设备 judge 重新接管回来并关闭 judge2
  await judge.getByRole('button', { name: '接管本机播放' }).first().click();
  await until(async () => (await judge.evaluate(() => window.__directorAudio?.unlocked)) === true);
  await judge2.close();

  // --- A04 & A07: 停止/暂停 BGM 后，真实 MP3 语音自然播完（真实 onend 事件）不唤醒已停音乐、不自动推进阶段 ---
  await button('确认闭眼 · 进入夜间行动').click();
  await until(async () => (await game()).phase === 'NIGHT_WEREWOLF');
  await nightSceneBtn.click();
  await until(async () => (await judge.evaluate(() => window.__directorAudio?.bgmStatus)) === 'playing');
  await judge.screenshot({ path: join(shots, 'v3-r4-director-audio.png') });

  await button('停止音乐').click();
  assert.equal(await judge.evaluate(() => window.__directorAudio?.bgmStatus), 'idle');

  // 点击衔接台词「播报：狼人闭眼」（1.62s 真实 MP3），等待真实播放完毕 onend！
  await button('播报：狼人闭眼').click();
  await judge.getByText('播放中', { exact: true }).waitFor();
  await until(async () => (await judge.evaluate(() => window.__directorAudio?.voiceStatus)) === 'idle', 6000);
  // 真实音频播完后：阶段绝不自动推进，已停止的 BGM 绝不意外恢复！
  assert.equal((await game()).phase, 'NIGHT_WEREWOLF');
  assert.equal(await judge.evaluate(() => window.__directorAudio?.bgmStatus), 'idle');

  // 紧急静音验证
  await nightSceneBtn.click();
  await until(async () => (await judge.evaluate(() => window.__directorAudio?.bgmStatus)) === 'playing');
  await button('紧急静音').click();
  assert.equal(await judge.evaluate(() => window.__directorAudio?.emergencyMuted), true);
  assert.equal(await judge.evaluate(() => window.__directorAudio?.bgmStatus), 'idle');
  await button('解除静音').click();
  assert.equal(await judge.evaluate(() => window.__directorAudio?.bgmStatus), 'idle');

  // 记录狼刀并验证刷新后不自动播放旧台词
  for (const seat of wolves) {
    const wolfPage = players.find((p) => p.seat === seat).page;
    await wolfPage.locator('.action-panel .seat.selectable').filter({ hasText: `玩家${villager}` }).click();
    await button(`确认袭击 ${villager} 号`, wolfPage).click();
  }
  await until(async () => (await game()).judge.night.wolfTarget === villager);
  await judge.reload();
  await judge.getByText(/已记录 · 选择/).waitFor();
  assert.equal(await judge.evaluate(() => window.__directorAudio?.voiceStatus), 'idle');
  assert.equal(await judge.evaluate(() => window.__directorAudio?.bgmStatus), 'idle');

  async function playPhaseVoice(id) {
    await button('播放语音').click();
    await until(() => judge.evaluate(expected => window.__directorAudio?.activeVoiceId === expected && window.__directorAudio.voiceStatus === 'playing', id));
    await until(() => judge.evaluate(() => window.__directorAudio?.voiceStatus === 'idle'), 25000);
  }

  // 女巫睁眼必须播完，随后由法官记录用药。
  await button('确认进入下一阶段').click();
  await until(async () => (await game()).phase === 'NIGHT_WITCH');
  const witchPage = players.find((p) => p.seat === roles.find((r) => r.role === 'witch').seat).page;
  await witchPage.getByText(`今晚被袭击的是 ${villager} 号`, { exact: true }).waitFor();
  assert.equal(await judge.locator('[aria-current=step]').innerText(), '2 · 女巫睁眼（当前）');
  await playPhaseVoice('witch_open');
  assert.equal((await game()).phase, 'NIGHT_WITCH');
  await judge.getByLabel('选择女巫行动').selectOption('save');
  await judge.getByLabel('行动目标座位').selectOption(String(villager));
  await button('确认记录').click();
  await until(async () => (await game()).judge.night.witch?.action === 'save');

  // --- A08 (2): 预言家环节模拟音频 404 -> 触发真实 loaderror 降级提示，不阻塞记录与推进 ---
  await button('确认进入下一阶段').click();
  await until(async () => (await game()).phase === 'NIGHT_SEER');
  await judge.evaluate(() => {
    window.__audioUrlOverride = { seer_open: '/assets/audio/voice/__missing_404__.mp3' };
  });
  await button('播放语音').click();
  await judge.getByText('声音不可用，请照屏幕台词口述。').waitFor();
  await judge.screenshot({ path: join(shots, 'v3-r4-audio-404-fallback.png') });
  await judge.evaluate(() => {
    delete window.__audioUrlOverride;
  });
  await judge.getByLabel('行动目标座位').selectOption(String(wolf1));
  await button('确认记录').click();
  await judge.getByText(/狼人（仅法官可见）/).waitFor();

  // 结算第 1 夜（平安夜）并测试天亮「昨夜平安无事」衔接台词
  await button('确认进入下一阶段').click();
  await judge.getByRole('region', { name: '夜间结算草稿' }).waitFor();
  await button('确认结算并公布天亮').click();
  await until(async () => (await game(player.token)).phase === 'DAY_ANNOUNCEMENT');
  await button('播报：平安夜').click();
  await until(async () => (await judge.evaluate(() => window.__directorAudio?.voiceStatus)) === 'idle', 6000);

  // 第 1 天白天：无倒计时发言 -> 手机投票放逐 wolf1
  await button('确认进入下一阶段').click();
  await until(async () => (await game()).phase === 'SHERIFF_ELECTION_SIGNUP');
  async function judgeAction(type, payload = {}) {
    const state = await game();
    const reply = await action(judgeToken, type, { gameId: state.gameId, version: state.stateVersion, ...payload });
    assert.equal(reply.status, 200, reply.body.error);
  }
  await judgeAction('sheriff.signup', { seat: villager });
  await judgeAction('advance');
  await judgeAction('speech.next');
  await judgeAction('advance');
  const electionBallot = (await game()).ballotId;
  for (const voter of players.filter((p) => p.seat !== villager)) {
    assert.equal((await action(voter.token, 'sheriff.vote', { target: villager, ballotId: electionBallot })).status, 200);
  }
  await judgeAction('advance');
  await button(`警左 · 从 ${villager % 6 + 1} 号开始`, player.page).click();
  await until(async () => (await game()).phase === 'DAY_SPEECH');
  assert.equal((await game()).speechOrder.at(-1), villager);
  assert.equal(await judge.getByRole('button', { name: '播放本环节配乐 · 黎明曙光' }).isVisible(), true);
  await playPhaseVoice('day_speech');
  assert.equal((await game()).speechIndex, 0);
  assert.equal(await judge.locator('[role=timer]').count(), 0);
  for (let count = 0; count < 6; count++) {
    await button('确认本位发言结束').click();
    await until(async () => (await game()).speechIndex === count + 1);
    if (count === 0) {
      const nextSeat = (await game()).currentSpeaker;
      await playPhaseVoice(`speak_${nextSeat}`);
    }
  }
  await button('确认开启放逐投票').click();
  await until(async () => (await game()).phase === 'VOTING');

  await Promise.all(players.map(async ({ page, seat }) => {
    await page.getByRole('button', { name: '弃票', exact: true }).waitFor();
    if (seat === wolf1) await page.getByRole('button', { name: '弃票', exact: true }).click();
    else {
      await page.locator('.action-panel .seat.selectable').filter({ hasText: `玩家${wolf1}` }).click();
      await page.getByRole('button', { name: `投给 ${wolf1} 号`, exact: true }).click();
    }
  }));
  await until(async () => (await game()).progress?.voted === 6);
  assert.equal((await game(player.token)).publishedVotes.length, 1);
  assert.equal((await game(player.token)).vote.ballots, null);
  // 全员投完仅待确认，不自动推进
  assert.equal((await game(player.token)).phase, 'VOTING');
  await button('确认公布放逐票型').click();
  await until(async () => (await game(player.token)).vote?.revealed);
  for (const page of [player.page, judge]) {
    const published = page.getByRole('region', { name: '已公布票型' });
    for (const { seat } of players) {
      await published.getByText(seat === wolf1 ? `${seat} 号弃票` : `${seat} 号投给 ${wolf1} 号${seat === villager ? '（警长 1.5 票）' : ''}`, { exact: true }).waitFor();
    }
  }
  await button('确认处理放逐结果').click();
  await until(async () => !(await game()).aliveSeats.includes(wolf1));
  await button('确认遗言结束').click();
  await until(async () => (await game()).phase === 'NEXT_NIGHT');

  // --- 继续打完第 2 夜至整局胜负确认、凯旋音乐、战报公开与再来一局 ---
  await button('确认进入下一夜').click();
  await until(async () => (await game()).phase === 'NIGHT_BEGIN');
  await button('确认闭眼 · 进入夜间行动').click();
  await until(async () => (await game()).phase === 'NIGHT_WEREWOLF');
  // 孤狼 wolf2 空刀
  await button('选择空刀', players.find((p) => p.seat === wolf2).page).click();
  await until(async () => (await game()).judge.night.records?.wolf?.action === 'pass');
  await button('确认进入下一阶段').click();
  await until(async () => (await game()).phase === 'NIGHT_WITCH');
  // 女巫毒杀最后一名狼人 wolf2 -> 结算后进入 WIN_REVIEW
  assert.equal((await game(players.find((p) => p.page === witchPage).token)).myTask, null);
  await judge.getByLabel('选择女巫行动').selectOption('poison');
  await judge.getByLabel('行动目标座位').selectOption(String(wolf2));
  await button('确认记录').click();
  await until(async () => (await game()).judge.night.witch?.action === 'poison');
  await button('确认进入下一阶段').click();
  await until(async () => (await game()).phase === 'NIGHT_SEER');
  await button('确认放弃').click();
  await button('确认进入下一阶段').click();
  await judge.getByRole('region', { name: '夜间结算草稿' }).waitFor();
  await button('确认结算并公布天亮').click();
  await until(async () => (await game()).phase === 'DAY_ANNOUNCEMENT');
  await button('确认进入下一阶段').click();
  await until(async () => (await game()).phase === 'WIN_REVIEW');

  // 确认前普通玩家仍未看到胜负与身份
  assert.equal((await game(player.token)).winner, null);
  assert.equal((await game(player.token)).revealedRoles, undefined);

  await button('确认公布结局').click();
  await until(async () => (await game(player.token)).phase === 'GAME_OVER');
  assert.equal((await game(player.token)).winner, 'good');
  assert.equal((await game(player.token)).revealedRoles.length, 6);

  // 终局播放「好人凯旋」BGM 与「游戏结束，好人阵营获得胜利。」真实配音
  await judge.getByRole('region', { name: '背景音乐控制' }).getByRole('button', { name: /好人凯旋/ }).click();
  await until(async () => (await judge.evaluate(() => window.__directorAudio?.activeBgmId)) === 'good_win');
  await button('播放语音').click();
  await judge.getByText('播放中', { exact: true }).waitFor();
  await judge.screenshot({ path: join(shots, 'v3-r4-victory-audio.png') });
  await until(async () => (await judge.evaluate(() => window.__directorAudio?.voiceStatus)) === 'idle', 8000);

  // 再来一局重回大厅，验证语音自动清零、玩家全程零公共音频请求
  await button('再来一局').click();
  await until(async () => (await request(roomUrl, { token: judgeToken })).body.view.status === 'lobby');
  assert.equal(playerAudioRequests.length, 0, `玩家手机端不应请求任何公共音频资源，实际请求：${playerAudioRequests.join(', ')}`);
  assert.equal(await judge.evaluate(() => window.__directorAudio?.maxConcurrentVoice), 1);
  assert.deepEqual(errors, []);

  console.log('PASS：真人法官 + 6 手机会话整局通关 + Howler 三轨真实 MP3 播放/压低混音/防抢播/404 降级与女巫、白天播报/多法官设备独占接管/玩家零音频');
  console.log(`截图目录：${shots}`);

  async function pageFor(token, { trackPlayerAudio = false } = {}) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    if (inProcess) await bridge(context);
    if (token) {
      await context.addInitScript(({ code, token }) => localStorage.setItem(`night-werewolf.token.${code}`, token), { code, token });
    }
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    if (trackPlayerAudio) {
      page.on('request', (req) => {
        if (req.url().includes('/assets/audio/')) playerAudioRequests.push(req.url());
      });
    }
    return page;
  }
} finally {
  observer?.terminate();
  for (const socket of bridgeSockets) socket.terminate();
  try {
    await browser?.close();
  } finally {
    for (const peer of peers) peer.destroy();
    child?.kill();
  }
}

async function request(pathname, { token, body } = {}) {
  if (inProcess) {
    const response = await inMemoryRequest(origin + pathname, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', ...(token ? { 'x-token': token } : {}) },
      body: body ? Buffer.from(JSON.stringify(body)) : undefined,
    });
    return { status: response.status, body: JSON.parse(response.body.toString()) };
  }
  const response = await fetch(origin + pathname, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token ? { 'x-token': token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json() };
}

function connect() {
  let client;
  let serverSide;
  function createSide(otherSide) {
    const side = new Duplex({
      read() {},
      write(chunk, _encoding, callback) {
        otherSide().push(chunk);
        callback();
      },
      final(callback) {
        otherSide().push(null);
        callback();
      },
    });
    peers.add(side);
    side.once('close', () => {
      peers.delete(side);
      otherSide().destroy();
    });
    return side;
  }
  client = createSide(() => serverSide);
  serverSide = createSide(() => client);
  server.emit('connection', serverSide);
  return client;
}

function inMemoryRequest(url, { method, headers, body }) {
  const forwarded = Object.fromEntries(Object.entries(headers).filter(([name]) => !['connection', 'accept-encoding'].includes(name)));
  if (body) forwarded['content-length'] = String(body.length);
  return new Promise((resolve, reject) => {
    const req = nodeRequest(url, { method, headers: forwarded, createConnection: connect }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }));
      response.on('error', reject);
    });
    req.on('error', reject);
    req.end(body);
  });
}

function openSocket(url) {
  return new WebSocket(url, inProcess ? { createConnection: connect } : {});
}

async function bridge(context) {
  await context.route(`${origin}/**`, async (route) => {
    const req = route.request();
    const reply = await inMemoryRequest(req.url(), {
      method: req.method(),
      headers: req.headers(),
      body: req.postDataBuffer(),
    });
    const headers = Object.fromEntries(
      Object.entries(reply.headers)
        .filter(([key]) => !['connection', 'keep-alive', 'transfer-encoding'].includes(key))
        .map(([key, value]) => [key, String(value)]),
    );
    await route.fulfill({ ...reply, headers });
  });
  await context.routeWebSocket(/^ws:\/\/werewolf\.test\/ws\?/, (route) => {
    const socket = openSocket(route.url());
    bridgeSockets.add(socket);
    socket.once('close', () => bridgeSockets.delete(socket));
    socket.on('message', (message) => route.send(String(message)));
    socket.on('close', () => route.close());
    socket.on('error', () => route.close());
    route.onMessage((message) => socket.send(message));
    route.onClose(() => socket.terminate());
  });
}

async function until(check, maxWait = 7000) {
  const end = Date.now() + maxWait;
  while (Date.now() < end) {
    if (await check()) return;
    await sleep(45);
  }
  throw new Error('等待状态超时');
}
