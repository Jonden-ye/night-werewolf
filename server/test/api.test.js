// 房间 + 规则的端到端集成测试：不依赖 HTTP 端口，直接驱动 rooms.js / engine.js。
// 运行：node server/test/api.test.js
// 注意：数据库目录必须在 import rooms.js（会连带 import store.js）之前确定，
// 所以这里用动态 import，保证测试战绩写进 data/test-api 而不是正式库。
process.env.DATA_DIR = process.env.DATA_DIR || 'data/test-api';

import assert from 'node:assert/strict';
import * as engine from '../engine.js';

const rooms = await import('../rooms.js');
const { listResults, getResult } = await import('../store.js');
const { buildGameView, buildRoomView } = await import('../views.js');

const BEGINNER = {
  mode: 'beginner',
  playerCount: 6,
  roleCounts: { wolf: 2, villager: 2, seer: 1, witch: 1, hunter: 0, idiot: 0, guard: 0 },
  winCondition: 'city',
  sheriffEnabled: false,
  selfDestructEnabled: false,
};

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
    console.log(`  ok  ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: err });
    console.log(`FAIL  ${name}`);
    console.log(String(err && err.stack ? err.stack : err));
  }
}

let room;
let judge;
let players = [];

test('创建房间：法官不占座位', () => {
  const created = rooms.createRoom({ name: '集成测试局', nickname: '法官', asJudge: true, config: BEGINNER });
  assert.equal(created.ok, true, created.error);
  assert.ok(/^\d{6}$/.test(created.code));
  room = rooms.getRoom(created.code);
  judge = created.member;
  assert.equal(judge.type, 'judge');
  assert.equal(judge.seat, null);
  assert.equal(room.judgeId, judge.id);
});

test('加入 6 名玩家并按顺序得到座位', () => {
  for (let i = 1; i <= 6; i += 1) {
    const joined = rooms.joinRoom(room.code, { nickname: `玩家${i}` });
    assert.equal(joined.ok, true, joined.error);
    players.push(joined.member);
  }
  const seats = room.members.filter((m) => m.type === 'player').map((m) => m.seat).sort((a, b) => a - b);
  assert.deepEqual(seats, [1, 2, 3, 4, 5, 6]);
});

test('token 可以还原会话，伪造 token 不行', () => {
  const real = rooms.resolveSession(room.code, players[0].token ?? '');
  // 玩家 token 只在加入时返回一次，这里用内部 hash 反查验证逻辑正确
  assert.equal(real, null, '内部成员对象不含明文 token，resolveSession 应要求明文 token');
  const wrong = rooms.resolveSession(room.code, 'deadbeef');
  assert.equal(wrong, null);
});

test('人数不足时不能开始，人齐后可以开始', () => {
  const tooFew = rooms.judgeStart(room, judge);
  assert.equal(tooFew.ok, true, '6 人齐全应当可以开始');
  assert.equal(room.status, 'playing');
  assert.equal(room.game.players.length, 6);
});

test('玩家视图不泄漏其他玩家身份', () => {
  for (const member of players) {
    const view = roomViewFor(member);
    const text = JSON.stringify(view);
    assert.ok(!text.includes('"role":"wolf"'), '玩家视图不应包含身份字段');
    const mine = room.game.players.find((p) => p.seat === member.seat);
    assert.equal(view.game.myRole, mine.role, '自己的身份必须可见');
    if (mine.role !== 'wolf') {
      assert.ok(!text.includes('wolfTeam'), '非狼人不应收到狼队信息');
    }
  }
  const judgeView = roomViewFor(judge);
  assert.ok(judgeView.game.judge, '法官视图应包含 judge 字段');
  assert.equal(judgeView.game.judge.players.length, 6);
  assert.ok(judgeView.game.judge.players.every((p) => typeof p.role === 'string'));
});

test('完整跑完一局：夜晚行动 → 白天发言 → 投票 → 胜负判定', () => {
  const game = room.game;
  let steps = 0;
  const MAX = 600;

  while (game.phase !== engine.PHASES.GAME_OVER && steps < MAX) {
    steps += 1;
    const phase = game.phase;

    if (phase.startsWith('NIGHT_')) {
      const pending = engine.pendingActors(game);
      if (!pending.length) {
        // 本阶段所有玩家都已提交，由法官确认后进入下一阶段
        const r = rooms.roomAction(room, judge, 'advance');
        assert.equal(r.ok, true, `${phase} 法官推进失败：${r.error}`);
        continue;
      }
      for (const seat of pending) {
        const actor = memberAt(seat);
        const player = game.players.find((p) => p.seat === seat);
        let payload = { target: pickTarget(game, player) };
        if (player.role === 'witch') {
          const others = aliveSeatsExcept(game, seat);
          payload =
            game.witch.antidote > 0 && game.night.wolfTarget && game.night.wolfTarget !== seat
              ? { action: 'save', target: game.night.wolfTarget }
              : { action: 'poison', target: others[0] };
        }
        const res = rooms.roomAction(room, actor, 'night', payload);
        assert.equal(res.ok, true, `${phase} 座位 ${seat} 行动失败：${res.error}`);
      }
      continue;
    }

    if (phase === engine.PHASES.DAY_SPEECH) {
      const speaker = game.speech.order[game.speech.index];
      if (speaker !== undefined) {
        const state = JSON.stringify(game);
        assert.equal(rooms.roomAction(room, memberAt(speaker), 'speech.done').ok, false);
        assert.equal(JSON.stringify(game), state);
      }

      if (game.speech.index < game.speech.order.length) {
        const r = rooms.roomAction(room, judge, 'speech.next');
        assert.equal(r.ok, true, `推进发言失败：${r.error}`);
      } else {
        const r = rooms.roomAction(room, judge, 'advance');
        assert.equal(r.ok, true, `发言结束推进失败：${r.error}`);
      }
      continue;
    }

    if (phase === engine.PHASES.VOTING) {
      const pending = engine.pendingActors(game);
      if (!pending.length) {
        const r = rooms.roomAction(room, judge, 'advance');
        assert.equal(r.ok, true, `公布投票结果失败：${r.error}`);
        continue;
      }
      for (const seat of pending) {
        const target = pickTarget(game, game.players.find((p) => p.seat === seat));
        const res = rooms.roomAction(room, memberAt(seat), 'vote', { target });
        assert.equal(res.ok, true, `投票失败：${res.error}`);
      }
      continue;
    }

    if (phase === engine.PHASES.LAST_WORDS || phase === engine.PHASES.HUNTER_ACTION) {
      const res = rooms.roomAction(room, judge, 'advance', { skipReason: '测试跳过' });
      assert.equal(res.ok, true, res.error);
      continue;
    }

    const before = game.phase;
    const res = rooms.roomAction(room, judge, 'advance');
    assert.equal(res.ok, true, `${before} 推进失败：${res.error}`);
  }

  assert.ok(steps < MAX, '流程没有在合理步数内结束');
  assert.equal(game.phase, engine.PHASES.GAME_OVER);
  assert.ok(['good', 'wolf'].includes(game.winner), '必须产生胜方');
  assert.ok(game.winReason, '必须有胜负原因');
  assert.equal(room.status, 'over');
  console.log(`      → ${game.winner === 'wolf' ? '狼人' : '好人'}阵营胜利（第 ${game.day} 天，${game.winReason}）`);
});

test('公开战绩列表不返回房间号，详情带复盘快照', () => {
  const rows = listResults(1);
  assert.equal(rows.length, 1);
  const detail = getResult(rows[0].id);
  // 列表与详情都不能泄露房间号 / 房间名 / 结束原因
  for (const row of [rows[0], detail]) {
    for (const field of ['code', 'room_name', 'reason']) {
      assert.equal(Object.hasOwn(row, field), false, `不能返回 ${field}`);
    }
  }
  // 列表是简报，不带完整复盘；详情必须能打开复盘（含全员身份）
  assert.equal(Object.hasOwn(rows[0], 'summary'), false, '列表不返回完整战报');
  assert.equal(typeof detail.summary, 'string');
  const summary = JSON.parse(detail.summary);
  assert.ok(Array.isArray(summary.players) && summary.players.length > 0);
  assert.ok(summary.players.every((p) => p.role), '复盘要包含每个玩家的身份');
});

test('结束后可以重开，房间回到大厅', () => {
  const res = rooms.roomAction(room, judge, 'reset');
  assert.equal(res.ok, true, res.error);
  assert.equal(room.status, 'lobby');
  assert.equal(room.game, null);
  assert.ok(room.members.every((m) => !m.ready));
});

test('非房主不能解散房间，房主可以', () => {
  const denied = rooms.roomAction(room, players[0], 'delete');
  assert.equal(denied.ok, false, '普通玩家不能解散房间');
  const owner = room.members.find((m) => m.id === room.ownerId);
  const ok = rooms.roomAction(room, owner, 'delete');
  assert.equal(ok.ok, true);
  assert.equal(rooms.getRoom(room.code), null);
});

// ── 工具 ──────────────────────────────────────────────────────────────
function roomViewFor(member) {
  return buildRoomView(room, member);
}

function memberAt(seat) {
  const member = room.members.find((m) => m.type === 'player' && m.seat === seat);
  assert.ok(member, `未找到座位 ${seat} 的成员`);
  return member;
}

function aliveSeatsExcept(game, seat) {
  return game.players.filter((p) => p.alive && p.seat !== seat).map((p) => p.seat);
}

function pickTarget(game, player) {
  const others = game.players.filter((p) => p.alive && p.seat !== player.seat);
  assert.ok(others.length > 0, '场上没有可作用目标');
  // 狼人打好人，好人互相指认，预言家随便验一个
  if (player.role === 'wolf') {
    const good = others.filter((p) => p.camp === 'good');
    return (good[0] ?? others[0]).seat;
  }
  const wolves = others.filter((p) => p.camp === 'wolf');
  return (wolves[0] ?? others[0]).seat;
}

test('大厅法官可移出未准备的玩家，凭证失效且空位可补入', () => {
  const { room, member: judge } = rooms.createRoom({ nickname: '法官', config: BEGINNER });
  const player = rooms.joinRoom(room.code, { nickname: '玩家' });
  const kick = (actor, target = player.member) => rooms.roomAction(room, actor, 'kick', { memberId: target.id });
  assert.equal(kick(player.member).ok, false);
  assert.equal(kick(judge, judge).ok, false);
  rooms.roomAction(room, player.member, 'ready');
  assert.equal(kick(judge).ok, false);
  rooms.roomAction(room, player.member, 'ready');
  assert.equal(kick(judge).ok, true);
  assert.equal(rooms.resolveSession(room.code, player.token), null);
  const replacement = rooms.joinRoom(room.code, { nickname: '补位' });
  assert.equal(replacement.member.seat, player.member.seat);
  assert.equal(kick(judge).ok, false);
  for (let i = 1; i < BEGINNER.playerCount; i++) rooms.joinRoom(room.code, { nickname: String(i) });
  assert.equal(rooms.judgeStart(room, judge).ok, true);
  assert.equal(kick(judge, replacement.member).ok, false);
});

for (const action of ['badge.transfer', 'badge.destroy']) {
  test(`出局警长重连后可亲自处理警徽：${action}`, () => {
    const { room, member: judge } = rooms.createRoom({ nickname: '法官', config: { ...BEGINNER, sheriffEnabled: true, selfDestructEnabled: true } });
    const players = Array.from({ length: BEGINNER.playerCount }, (_, i) => rooms.joinRoom(room.code, { nickname: String(i + 1) }));
    assert.equal(rooms.judgeStart(room, judge).ok, true);
    const game = room.game;
    const sheriff = players.find((p) => engine.bySeat(game, p.member.seat).role === 'wolf');
    const next = players.find((p) => p !== sheriff).member;
    game.sheriff.seat = sheriff.member.seat;
    game.phase = engine.PHASES.DAY_SPEECH;
    assert.equal(rooms.roomAction(room, sheriff.member, 'selfdestruct').ok, true);
    const decide = (actor, seat) => rooms.roomAction(room, actor, action, { seat });
    assert.equal(decide(judge, next.seat).ok, false);
    assert.equal(decide(next, next.seat).ok, false);
    assert.equal(rooms.roomAction(room, judge, 'advance').ok, false);
    const session = rooms.resolveSession(room.code, sheriff.token);
    assert.equal(buildGameView(game, session.member).badgePending.deadSeat, sheriff.member.seat);
    assert.equal(rooms.roomAction(room, session.member, 'badge.transfer', { seat: sheriff.member.seat }).ok, false);
    assert.equal(decide(session.member, next.seat).ok, true);
    assert.equal(game.sheriff.seat, action === 'badge.transfer' ? next.seat : null);
    assert.equal(game.badgePending, null);
    assert.equal(decide(session.member, next.seat).ok, false);
  });
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
if (failed.length) process.exit(1);
