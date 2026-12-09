// 单人体验局端到端测试：AI 玩家 + AI 法官，真人玩家由脚本代打，
// 必须能从开局一路走到结算，并且结果落库。
// 运行：node server/test/demo.test.js
// 数据库目录要在 import store.js 之前确定，因此这些模块用动态 import。
process.env.DATA_DIR = process.env.DATA_DIR || 'data/test-demo';
process.env.DEMO_TICK_MS = '1000000'; // 手动驱动，不要后台定时器空转

import assert from 'node:assert/strict';

const engine = await import('../engine.js');
const { createDemoRoom, demoStep, stopLoop, stopAllLoops } = await import('../demo.js');
const { getRoom, resolveSession, roomAction } = await import('../rooms.js');
const { buildRoomView } = await import('../views.js');
const { listResults, getResult } = await import('../store.js');

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (err) {
    failures.push(`${name}: ${err.message}`);
    console.log(`  FAIL ${name}\n       ${err.message}`);
  }
}

let demo = null;
let resultIdBefore = 0;

// 模拟真人玩家：轮到自己就做一个合法动作
function playAsHuman(room, token, seat) {
  const game = room.game;
  const session = resolveSession(room.code, token);
  if (!session) return;
  const member = session.member;

  if (game.badgePending?.deadSeat === seat) {
    const reply = roomAction(room, member, 'badge.destroy');
    assert.ok(reply.ok, reply.error);
    return;
  }

  if ([engine.PHASES.DAY_SPEECH, engine.PHASES.PK_SPEECH, engine.PHASES.SHERIFF_ELECTION_SPEECH].includes(game.phase)) {
    const current = game.speech?.order?.[game.speech?.index ?? -1];
    if (current === seat) roomAction(room, member, 'speech.done');
    return;
  }
  if (game.phase === engine.PHASES.LAST_WORDS) {
    if (game.lastWordsQueue[0]?.seat === seat) roomAction(room, member, 'speech.done');
    return;
  }
  if (game.phase === engine.PHASES.SHERIFF_ELECTION_SIGNUP) {
    const decided = new Set(room.demo.signupDecided || []);
    if (!decided.has(seat)) {
      roomAction(room, member, 'sheriff.signup', { join: true });
      decided.add(seat);
      room.demo.signupDecided = [...decided];
    }
    return;
  }
  if (game.phase === engine.PHASES.HUNTER_ACTION && game.hunterQueue[0]?.seat === seat) {
    roomAction(room, member, 'hunter.pass');
    return;
  }
  const pending = engine.pendingActors(game);
  if (!pending.includes(seat)) return;

  if (game.phase === engine.PHASES.NIGHT_GUARD) {
    const target = engine.aliveSeats(game).find((s) => s !== seat && s !== game.guard.lastTarget);
    if (target) roomAction(room, member, 'night', { target });
  } else if (game.phase === engine.PHASES.NIGHT_WEREWOLF) {
    const wolves = new Set(engine.wolves(game).map((w) => w.seat));
    const target = engine.aliveSeats(game).find((s) => !wolves.has(s));
    if (target) roomAction(room, member, 'night', { target });
  } else if (game.phase === engine.PHASES.NIGHT_WITCH) {
    roomAction(room, member, 'night', { action: 'none' });
  } else if (game.phase === engine.PHASES.NIGHT_SEER) {
    const target = engine.aliveSeats(game).find((s) => s !== seat);
    if (target) roomAction(room, member, 'night', { target });
  } else if (game.phase === engine.PHASES.VOTING) {
    const cands = game.vote?.candidates;
    const pool = cands && cands.length ? cands : engine.aliveSeats(game);
    const target = pool.find((s) => s !== seat) ?? null;
    roomAction(room, member, 'vote', { target });
  } else if (game.phase === engine.PHASES.SHERIFF_VOTE) {
    const target = (game.sheriff.candidates || []).find((s) => s !== seat);
    roomAction(room, member, 'sheriff.vote', { target: target ?? null });
  }
}

test('创建单人体验局：1 个真人 + 8 个 AI 玩家 + AI 法官', () => {
  resultIdBefore = listResults(1)[0]?.id ?? 0;
  demo = createDemoRoom({ nickname: '测试玩家', preset: '9' });
  assert.equal(demo.ok, true, demo.error);
  const room = getRoom(demo.code);
  assert.equal(room.status, 'playing');
  assert.equal(room.config.playerCount, 9);
  const players = room.members.filter((m) => m.type === 'player');
  assert.equal(players.length, 9);
  assert.equal(players.filter((m) => m.isBot).length, 8);
  const judge = room.members.find((m) => m.type === 'judge');
  assert.ok(judge && judge.isBot, '应该有 AI 法官');
  assert.ok([engine.PHASES.NIGHT_GUARD, engine.PHASES.NIGHT_WEREWOLF].includes(room.game.phase));
});

test('AI 法官 + AI 玩家能把一整局打到结算', () => {
  const room = getRoom(demo.code);
  const seat = demo.member.seat;
  let steps = 0;
  while (room.game.phase !== engine.PHASES.GAME_OVER && steps < 5000) {
    playAsHuman(room, demo.token, seat);
    demoStep(demo.code);
    playAsHuman(room, demo.token, seat);
    steps += 1;
  }
  assert.equal(room.game.phase, engine.PHASES.GAME_OVER, `期待结算，实际停在 ${room.game.phase}（${steps} 步）`);
  assert.ok(['wolf', 'good'].includes(room.game.winner), '必须分出胜负');
  const name = room.game.winner === 'wolf' ? '狼人胜' : '好人胜';
  console.log(`       → ${steps} 步完成对局：${name}（第 ${room.game.day} 天，${room.game.winReason}）`);
});

test('对局结束后房间状态为 over，战绩写入 SQLite', () => {
  const room = getRoom(demo.code);
  assert.equal(room.status, 'over');
  // 战绩列表出于隐私不返回房间号，因此按“新增的记录 + 人数 + 单人局标记”定位这一局。
  const rows = listResults(5);
  const hit = rows.find((r) => r.id > resultIdBefore && r.demo === 1 && r.player_count === 9);
  assert.ok(hit, '战绩表里应该新增这一局（demo=1, 9 人）');
  assert.ok(hit.id > resultIdBefore);
  const detail = getResult(hit.id);
  assert.ok(detail && detail.summary, '战绩详情要能拿到复盘快照');
  const summary = JSON.parse(detail.summary);
  assert.equal(summary.players.length, 9);
  assert.ok(summary.players.every((p) => p.role), '复盘快照要包含所有人身份');
});

test('单人体验局的玩家视图不泄露其他玩家身份', () => {
  const room = getRoom(demo.code);
  const session = resolveSession(room.code, demo.token);
  const view = buildRoomView(room, session.member);
  const others = view.game.players.filter((p) => !p.isSelf);
  assert.ok(others.length === 8);
  assert.ok(others.every((p) => p.role === undefined), '玩家视图里不能出现别人的角色');
  assert.ok(others.every((p) => p.camp === undefined), '玩家视图里不能出现别人的阵营');
  assert.ok(view.demo && view.demo.single, '房间视图要标出这是单人体验局');
});

test('防作弊：真人玩家不能替 AI 提交夜间行动，也不能推进流程', () => {
  const room = getRoom(demo.code);
  const session = resolveSession(room.code, demo.token);
  const advance = roomAction(room, session.member, 'advance');
  assert.equal(advance.ok, false, '玩家不能推进流程');
  const night = roomAction(room, session.member, 'night', { target: 2 });
  assert.equal(night.ok, false, '游戏已结束，夜间行动必须被拒绝');
});

stopLoop(demo?.code);
stopAllLoops();
console.log(`\n${passed} 通过，${failures.length} 失败`);
if (failures.length) {
  for (const f of failures) console.error(' -', f);
  process.exit(1);
}
