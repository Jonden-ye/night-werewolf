// 本地试玩模式（开发测试）回归测试。
// 运行：node server/test/devplay.test.js
process.env.DATA_DIR = process.env.DATA_DIR || 'data/test-devplay';
process.env.DEMO_TICK_MS = '1000000'; // 不启动定时器，测试里手动驱动

import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../engine.js';
import * as rooms from '../rooms.js';
import * as demo from '../demo.js';
import * as devplay from '../devplay.js';

const judgeOf = (room) => room.members.find((m) => m.id === room.judgeId);

test('指定身份：forcedRoles 精确落到座位，其余随机且牌数正确', () => {
  const created = demo.createDemoRoom({
    preset: '9',
    judgeType: 'human',
    autoJudge: false,
    forcedRoles: { 1: 'wolf', 2: 'seer', 3: 'witch' },
    nickname: '测试法官',
  });
  assert.equal(created.ok, true, created.error);
  const room = rooms.getRoom(created.code);
  const game = room.game;
  const role = (seat) => engine.bySeat(game, seat).role;
  assert.equal(role(1), 'wolf');
  assert.equal(role(2), 'seer');
  assert.equal(role(3), 'witch');
  const counts = {};
  for (const p of game.players) counts[p.role] = (counts[p.role] || 0) + 1;
  assert.equal(counts.wolf, 3);
  assert.equal(counts.seer, 1);
  assert.equal(counts.witch, 1);
  assert.equal(counts.hunter, 1);
  assert.equal(game.players.length, 9);
  rooms.roomAction(room, judgeOf(room), 'delete');
});

test('指定身份越界时报错，不会静默发错牌', () => {
  const created = demo.createDemoRoom({
    preset: '6',
    judgeType: 'human',
    autoJudge: false,
    forcedRoles: { 1: 'guard' },
  });
  assert.equal(created.ok, false);
  assert.match(created.error, /守卫/);
  if (created.ok) rooms.roomAction(rooms.getRoom(created.code), judgeOf(rooms.getRoom(created.code)), 'delete');
});

test('真人法官手动推进：autoJudge=false 时机器人不会替法官推进阶段', () => {
  const created = demo.createDemoRoom({ preset: '6', judgeType: 'human', autoJudge: false });
  assert.equal(created.ok, true, created.error);
  const code = created.code;
  const room = rooms.getRoom(code);
  const phase0 = room.game.phase;
  devplay.runSync(code, 60, { forceJudge: false });
  assert.equal(rooms.getRoom(code).game.phase, phase0, '机器人不应替法官推进阶段');
  const res = rooms.roomAction(room, judgeOf(room), 'advance');
  assert.equal(res.ok, true, res.error);
  assert.notEqual(rooms.getRoom(code).game.phase, phase0, '法官推进后阶段应变化');
  rooms.roomAction(rooms.getRoom(code), judgeOf(rooms.getRoom(code)), 'delete');
});

test('自动跑完：autorun 能一路打到结算，且结算自洽', () => {
  const created = demo.createDemoRoom({ preset: '9', judgeType: 'ai', humanPlayer: false, autoJudge: true });
  assert.equal(created.ok, true, created.error);
  const code = created.code;
  devplay.runSync(code, 4000, { forceJudge: true });
  const room = rooms.getRoom(code);
  const game = room.game;
  assert.equal(game.phase, engine.PHASES.GAME_OVER);
  assert.ok(['good', 'wolf'].includes(game.winner));
  const summary = engine.gameSummary(game);
  assert.equal(summary.players.length, 9);
  assert.ok(game.endedAt);
  rooms.roomAction(room, judgeOf(room), 'delete');
});

test('断线阻塞与重连：掉线玩家待行动时流程停住，重连后继续', () => {
  const created = demo.createDemoRoom({
    preset: '6',
    judgeType: 'human',
    autoJudge: true,
    forcedRoles: { 1: 'wolf' },
  });
  assert.equal(created.ok, true, created.error);
  const code = created.code;
  let room = rooms.getRoom(code);
  const wolfMember = room.members.find((m) => m.type === 'player' && m.seat === 1);
  rooms.setConnected(room, wolfMember.id, false);
  devplay.runSync(code, 80, { forceJudge: true });
  room = rooms.getRoom(code);
  const stuckPhase = room.game.phase;
  assert.equal(stuckPhase, engine.PHASES.NIGHT_WEREWOLF, '应停在狼人行动阶段');
  assert.equal(1 in (room.game.night?.wolfVotes || {}), false, '掉线狼人不应提交夜间行动');
  rooms.setConnected(room, wolfMember.id, true);
  devplay.runSync(code, 80, { forceJudge: true });
  room = rooms.getRoom(code);
  assert.notEqual(room.game.phase, engine.PHASES.NIGHT_WEREWOLF, '重连后应继续推进');
  rooms.roomAction(room, judgeOf(room), 'delete');
});

test('试玩开关：DEV_PLAY 未开启时模块明确报告未启用', () => {
  const saved = process.env.DEV_PLAY;
  delete process.env.DEV_PLAY;
  assert.equal(devplay.DEV_PLAY(), false);
  process.env.DEV_PLAY = '1';
  assert.equal(devplay.DEV_PLAY(), true);
  if (saved === undefined) delete process.env.DEV_PLAY;
  else process.env.DEV_PLAY = saved;
});

test('身份保密：法官视图含全员身份，普通玩家视图不含他人身份', () => {
  const created = demo.createDemoRoom({ preset: '9', judgeType: 'human', autoJudge: false, forcedRoles: { 1: 'wolf' } });
  assert.equal(created.ok, true, created.error);
  const room = rooms.getRoom(created.code);
  const judge = judgeOf(room);
  const judgeView = rooms.roomView(room, judge);
  assert.ok(judgeView.game && judgeView.game.judge, '法官应能看到全员身份');
  // 玩家视角：直接构造玩家成员视角检查，确保不泄露
  const player = room.members.find((m) => m.type === 'player' && m.seat === 2);
  const playerView = rooms.roomView(room, player);
  const blob = JSON.stringify(playerView.game);
  const selfSeat = 2;
  for (const p of room.game.players) {
    if (p.seat === selfSeat) continue;
    assert.equal(blob.includes(`"role":"${p.role}"`), false, `玩家视图泄露了 ${p.seat} 号身份`);
  }
  assert.equal(blob.includes('"judge"'), false, '玩家视图不应包含法官字段');
  rooms.roomAction(room, judge, 'delete');
});
