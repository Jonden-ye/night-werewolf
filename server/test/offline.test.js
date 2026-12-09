import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '../engine.js';

process.env.DATA_DIR ||= mkdtempSync(join(tmpdir(), 'werewolf-v3-rules-'));
const { createRoom, joinRoom, judgeStart, roomAction, roomView } = await import('../rooms.js');

function setup(preset = '10', options = {}) {
  const base = engine.PRESETS.find((item) => item.key === preset);
  const created = createRoom({
    nickname: '法官', flow: 'offline-v3', config: { ...base, sheriffEnabled: true, selfDestructEnabled: true },
  });
  assert.ok(created.ok, created.error);
  const { room, member: judge } = created;
  const players = Array.from({ length: base.playerCount }, (_, i) => joinRoom(room.code, { nickname: `玩家${i + 1}` }).member);
  assert.ok(judgeStart(room, judge, options).ok);
  const game = room.game;
  const act = (type, payload = {}) => roomAction(room, judge, type, { gameId: game.id, version: game.stateVersion, ...payload });
  const ok = (type, payload) => {
    const reply = act(type, payload);
    assert.ok(reply.ok, reply.error);
    return reply;
  };
  const wolvesChoose = (target) => {
    for (const wolf of engine.aliveByRole(game, 'wolf')) {
      const reply = roomAction(room, players[wolf.seat - 1], 'wolf.choose', { target, gameId: game.id, day: game.day });
      assert.ok(reply.ok, reply.error);
    }
  };
  return { room, game, judge, players, act, ok, wolvesChoose, advance: () => ok('advance') };
}

test('10 人：守卫、狼刀、解药、查验和守救冲突先预览后公开', () => {
  const { room, game, judge, players, act, ok, advance } = setup('10', {
    forcedRoles: { 1: 'guard', 2: 'villager', 3: 'wolf', 4: 'seer', 5: 'witch' },
  });
  assert.equal(game.phase, 'DEALING');
  const oldVersion = game.stateVersion;
  advance();
  const nightView = roomView(room, players[0]).game;
  assert.equal(nightView.phase, 'NIGHT_WAIT');
  assert.equal(nightView.myRole, 'guard');
  assert.equal(nightView.stateVersion, undefined);
  assert.equal(act('advance', { version: oldVersion }).ok, false);
  advance();
  assert.equal(game.phase, 'NIGHT_GUARD');
  assert.equal(act('advance', { skipReason: '越过必要记录' }).ok, false);
  assert.equal(roomAction(room, players[0], 'night', { target: 2 }).ok, false);
  assert.equal(roomAction(room, players[0], 'night.record', { target: 2, action: 'select' }).ok, false);
  ok('night.record', { target: 2, action: 'select' });
  assert.equal(act('night.record', { target: 4, action: 'select' }).ok, false);
  advance();
  assert.equal(act('night.record', { target: 2, action: 'select' }).ok, false);
  const team = engine.aliveByRole(game, 'wolf');
  const choose = (seat, target) => roomAction(room, players[seat - 1], 'wolf.choose', { target, gameId: game.id, day: game.day });
  assert.equal(choose(2, 2).ok, false);
  for (const wolf of team) assert.ok(choose(wolf.seat, wolf === team[0] ? 4 : 2).ok);
  assert.equal(act('advance').ok, false);
  assert.deepEqual(roomView(room, players[0]).game, nightView);
  assert.ok(choose(team[0].seat, 2).ok);
  advance();
  assert.equal(roomView(room, players[4]).game.myTask.wolfTarget, 2);
  game.witch.antidote = false;
  assert.equal(roomView(room, players[4]).game.myTask, null);
  game.witch.antidote = true;
  assert.deepEqual(roomView(room, players[0]).game, nightView);
  assert.equal(act('night.record', { target: 4, action: 'save' }).ok, false);
  ok('night.record', { target: 2, action: 'save' });
  advance();
  assert.equal(act('night.record', { target: 4, action: 'select' }).ok, false);
  assert.equal(ok('night.record', { target: 3, action: 'select' }).check.isWolf, true);
  advance();
  const draft = roomView(room, judge).game.judge.nightPreview;
  assert.deepEqual(draft.deaths, [{ seat: 2, reason: 'conflict' }]);
  assert.deepEqual(roomView(room, players[0]).game, nightView);
  assert.equal(game.witch.antidote, true);
  assert.equal(game.players[1].alive, true);
  assert.equal(game.audit.filter((item) => item.source === 'judge_offline').length, 3);
  advance();
  assert.equal(game.phase, 'DAY_ANNOUNCEMENT');
  assert.equal(game.witch.antidote, false);
  assert.equal(game.players[1].alive, false);
  const publicGame = roomView(room, players[1]).game;
  assert.equal(publicGame.players[1].deadReason, null);
  assert.ok(!('seerChecks' in publicGame) && !('judge' in publicGame));
});

test('12 人：警长报名、手动票型、白痴免死、警徽和猎人由法官处理', () => {
  const { room, game, players, act, ok, wolvesChoose, advance } = setup('12', {
    forcedRoles: { 1: 'hunter', 2: 'idiot', 3: 'wolf', 4: 'seer', 5: 'witch', 6: 'villager' },
  });
  advance();
  advance();
  wolvesChoose(null);
  advance();
  ok('night.record', { action: 'poison', target: 6 });
  advance();
  ok('night.record', { action: 'pass' });
  advance();
  advance();
  assert.equal(game.witch.poison, false);
  advance();
  assert.equal(game.phase, 'LAST_WORDS');
  advance();
  assert.equal(game.phase, 'SHERIFF_ELECTION_SIGNUP');
  assert.equal(roomAction(room, players[0], 'sheriff.signup').ok, false);
  ok('sheriff.signup', { seat: 1 });
  ok('sheriff.signup', { seat: 2 });
  ok('sheriff.signup', { seat: 2, join: false });
  advance();
  assert.equal(act('advance').ok, false);
  ok('speech.next');
  advance();
  const castAll = (kind, target) => {
    const ballotId = engine.ballotId(game);
    for (const seat of engine.pendingActors(game)) {
      const reply = roomAction(room, players[seat - 1], kind, { ballotId, target: seat === target ? null : target });
      assert.ok(reply.ok, reply.error);
    }
  };
  castAll('sheriff.vote', 1);
  const sheriffBallots = { ...game.sheriff.votes };
  assert.deepEqual(roomView(room, players[1]).game.publishedVotes, []);
  assert.equal(game.sheriff.seat, null);
  assert.equal(game.phase, 'SHERIFF_ELECTION_VOTE');
  advance();
  assert.equal(game.sheriff.seat, 1);
  assert.deepEqual(roomView(room, players[1]).game.publishedVotes[0].ballots, sheriffBallots);
  assert.equal(game.phase, 'SHERIFF_DIRECTION');
  assert.equal(roomView(room, players[0]).game.currentSpeaker, null);
  const direction = { side: 'right', gameId: game.id, day: game.day };
  assert.equal(roomAction(room, players[1], 'sheriff.direction', direction).ok, false);
  assert.ok(roomAction(room, players[0], 'sheriff.direction', direction).ok);
  assert.deepEqual(game.speech.order, [12, 11, 10, 9, 8, 7, 5, 4, 3, 2, 1]);
  while (game.speech.index < game.speech.order.length) ok('speech.next');
  advance();
  castAll('vote', 2);
  assert.equal(game.vote.revealed, false);
  advance();
  assert.equal(game.vote.result.max, 10.5);
  advance();
  assert.equal(game.players[1].canVote, false);
  assert.equal(game.players[1].alive, true);
  assert.equal(game.phase, 'NEXT_NIGHT');
  advance();
  advance();
  wolvesChoose(1);
  advance();
  ok('night.record', { action: 'pass' });
  advance();
  ok('night.record', { action: 'pass' });
  advance();
  advance();
  assert.equal(game.badgePending.deadSeat, 1);
  assert.equal(act('advance').ok, false);
  assert.equal(roomAction(room, players[0], 'badge.destroy').ok, false);
  ok('badge.transfer', { seat: 3 });
  assert.equal(game.sheriff.seat, 3);
  advance();
  assert.equal(game.phase, 'HUNTER_ACTION', '第二晚被刀的猎人跳过遗言，仍可开枪');
  assert.equal(roomAction(room, players[0], 'hunter.shoot', { target: 3 }).ok, false);
  ok('hunter.shoot', { target: 3 });
  assert.equal(game.players[2].alive, false);
  ok('badge.destroy');
  assert.equal(game.sheriff.seat, null);
});

test('房主授权法官，参赛房主也不能提前发牌或获取法官视图', () => {
  const config = engine.PRESETS[0];
  const created = createRoom({ nickname: '房主', asJudge: false, config, flow: 'offline-v3' });
  const { room, member: owner } = created;
  assert.equal(joinRoom(room.code, { nickname: '旁人', type: 'judge' }).ok, false);
  const { invite } = roomAction(room, owner, 'judge.invite');
  assert.equal(joinRoom(room.code, { nickname: '兼任', type: 'judge', judgeInvite: invite, token: created.token }).ok, false);
  const joinedJudge = joinRoom(room.code, { nickname: '法官', type: 'judge', judgeInvite: invite });
  assert.ok(joinedJudge.ok);
  assert.equal(joinedJudge.member.seat, null);
  assert.equal(joinRoom(room.code, { nickname: '其他人', type: 'judge', judgeInvite: invite }).ok, false);
  for (let i = 0; i < 5; i++) assert.ok(joinRoom(room.code, { nickname: `玩家${i}` }).ok);
  assert.equal(roomAction(room, owner, 'start').ok, false);
  assert.ok(roomAction(room, joinedJudge.member, 'start').ok);
  assert.equal(roomView(room, owner).game.judge, undefined);
  assert.equal(roomAction(room, owner, 'advance').ok, false);
});

test('放逐平票后仅合资格玩家复投，上一轮选票不会进入新轮', () => {
  const { room, game, players, ok, advance } = setup('6');
  engine.startDaySpeech(game);
  while (game.speech.index < game.speech.order.length) ok('speech.next');
  advance();
  const previousBallot = engine.ballotId(game);
  const cast = (seat, target, ballotId = engine.ballotId(game)) => roomAction(room, players[seat - 1], 'vote', { ballotId, target });
  [null, null, 1, 2, null, null].forEach((target, index) => assert.ok(cast(index + 1, target).ok));
  assert.equal(game.vote.revealed, false);
  advance();
  assert.deepEqual(game.vote.result.topSeats, [1, 2]);
  advance();
  assert.equal(game.phase, 'PK_SPEECH');
  assert.deepEqual(game.speech.order, [1, 2]);
  ok('speech.next');
  ok('speech.next');
  advance();
  assert.equal(roomView(room, players[0]).game.myTask.type, 'wait');
  assert.equal(cast(1, 2).ok, false);
  assert.equal(cast(3, 1, previousBallot).ok, false);
  assert.equal(cast(3, 4).ok, false);
  assert.equal(roomView(room, players[2]).game.publishedVotes.length, 1);
  assert.ok(cast(3, 1).ok);
  assert.ok(cast(4, 2).ok);
  assert.ok(cast(5, null).ok);
  assert.ok(cast(6, null).ok);
  advance();
  advance();
  assert.equal(game.phase, 'NEXT_NIGHT');
  const rounds = roomView(room, players[2]).game.publishedVotes;
  assert.deepEqual(rounds.map((vote) => vote.round), [1, 2]);
  assert.deepEqual(rounds[0].ballots, { 1: null, 2: null, 3: 1, 4: 2, 5: null, 6: null });
  assert.deepEqual(rounds[1].ballots, { 3: 1, 4: 2, 5: null, 6: null });
});

test('自爆由法官确认，胜利和赛后身份须二次确认才公开', async () => {
  const { room, game, judge, players, ok, advance } = setup('6', { forcedRoles: { 1: 'wolf', 2: 'wolf' } });
  const store = await import('../store.js');
  engine.startDaySpeech(game);
  assert.equal(roomAction(room, players[0], 'selfdestruct').ok, false);
  ok('selfdestruct', { seat: 1 });
  assert.equal(game.phase, 'NEXT_NIGHT');
  engine.startDaySpeech(game);
  const previousResults = store.listResults().length;
  ok('selfdestruct', { seat: 2 });
  assert.equal(game.phase, 'WIN_REVIEW');
  assert.equal(roomView(room, players[2]).game.winner, null);
  assert.equal(roomView(room, players[2]).game.revealedRoles, undefined);
  assert.equal(roomView(room, judge).game.judge.winDraft.winner, 'good');
  assert.equal(store.listResults().length, previousResults);
  advance();
  assert.equal(game.phase, 'GAME_OVER');
  assert.equal(roomView(room, players[2]).game.revealedRoles.length, 6);
  const publicSummary = JSON.parse(store.getResult(store.listResults()[0].id).summary);
  assert.equal(publicSummary.winner, 'good');
  assert.ok(publicSummary.events.some((event) => event.type === 'boom'));
  assert.equal(store.listResults().length, previousResults + 1);
});

test('9 人预女猎整局到胜负与重开：上警平票、猎人开枪带狼、战报落库与新局状态清空', async () => {
  const store = await import('../store.js');
  const beforeCount = store.listResults().length;
  const { room, game, judge, players, ok, wolvesChoose, advance } = setup('9', {
    forcedRoles: {
      1: 'wolf', 2: 'wolf', 3: 'wolf',
      4: 'seer', 5: 'witch', 6: 'hunter',
      7: 'villager', 8: 'villager', 9: 'villager',
    },
  });
  const castAll = (kind, targetFn) => {
    const bId = engine.ballotId(game);
    for (const seat of engine.pendingActors(game)) {
      const target = targetFn(seat);
      const reply = roomAction(room, players[seat - 1], kind, { ballotId: bId, target });
      assert.ok(reply.ok, reply.error);
    }
  };

  // 第 1 夜：狼刀 6 号猎人，女巫不救不毒，预言家查验 1 号狼人
  advance(); // DEALING -> NIGHT_BEGIN
  advance(); // NIGHT_BEGIN -> NIGHT_WEREWOLF
  wolvesChoose(6);
  advance(); // -> NIGHT_WITCH
  ok('night.record', { action: 'pass' });
  advance(); // -> NIGHT_SEER
  assert.equal(ok('night.record', { action: 'select', target: 1 }).check.isWolf, true);
  advance(); // -> NIGHT_RESOLUTION
  advance(); // -> DAY_ANNOUNCEMENT (6 号猎人出局)
  assert.equal(game.players[5].alive, false);

  // 首夜猎人遗言与开枪带走 1 号狼人 -> 先上警再结算首夜死讯/或按引擎顺序处理
  while (game.phase !== 'DAY_SPEECH') {
    if (game.phase === 'SHERIFF_ELECTION_SIGNUP') {
      ok('sheriff.signup', { seat: 4 });
      ok('sheriff.signup', { seat: 2 });
      advance();
    } else if (game.phase === 'SHERIFF_ELECTION_SPEECH') {
      while (game.speech.index < game.speech.order.length) ok('speech.next');
      advance();
    } else if (game.phase === 'SHERIFF_ELECTION_VOTE') {
      castAll('sheriff.vote', () => 4);
      advance();
    } else if (game.phase === 'HUNTER_ACTION') {
      ok('hunter.shoot', { target: 1 });
    } else if (game.phase === 'SHERIFF_DIRECTION') {
      assert.ok(roomAction(room, players[3], 'sheriff.direction', { side: 'left', gameId: game.id, day: game.day }).ok);
      assert.deepEqual(game.speech.order, [5, 7, 8, 9, 2, 3, 4]);
    } else {
      advance();
    }
  }
  assert.equal(game.sheriff.seat, 4);
  assert.equal(game.players[0].alive, false); // 1 号狼被猎人带走

  // 第 1 天白天：放逐 2 号狼人
  while (game.speech.index < game.speech.order.length) ok('speech.next');
  advance(); // -> VOTING
  castAll('vote', (seat) => (seat === 2 ? null : 2));
  advance(); // -> VOTE_RESULT
  advance(); // -> LAST_WORDS (2 号狼)
  advance(); // -> NEXT_NIGHT

  // 第 2 夜：剩 3 号孤狼空刀，女巫毒杀 3 号狼人 -> 好人屠狼获胜草稿
  advance(); // -> NIGHT_BEGIN
  advance(); // -> NIGHT_WEREWOLF
  wolvesChoose(null);
  advance(); // -> NIGHT_WITCH
  ok('night.record', { action: 'poison', target: 3 });
  advance(); // -> NIGHT_SEER
  ok('night.record', { action: 'select', target: 7 });
  advance(); // -> NIGHT_RESOLUTION
  advance(); // -> DAY_ANNOUNCEMENT（先公布天亮死讯）
  assert.equal(game.phase, 'DAY_ANNOUNCEMENT');
  advance(); // -> WIN_REVIEW（再进入结局草稿待法官确认）
  assert.equal(game.phase, 'WIN_REVIEW');
  assert.equal(roomView(room, judge).game.judge.winDraft.winner, 'good');
  assert.equal(roomView(room, players[3]).game.winner, null);

  // 法官确认公布结局 -> GAME_OVER & 战报写入
  advance();
  assert.equal(game.phase, 'GAME_OVER');
  assert.equal(game.winner, 'good');
  assert.equal(store.listResults().length, beforeCount + 1);
  assert.equal(roomView(room, players[3]).game.revealedRoles.length, 9);

  // 重开新局：清空上局警长、药剂、历史票型
  assert.ok(roomAction(room, judge, 'reset').ok);
  assert.equal(room.status, 'lobby');
  assert.equal(room.game, null);
  assert.ok(judgeStart(room, judge).ok);
  assert.equal(room.game.sheriff.seat, null);
  assert.deepEqual(room.game.witch, { antidote: true, poison: true });
  assert.deepEqual(roomView(room, players[3]).game.publishedVotes, []);
});

test('12 人标准局屠边整局到狼人胜利：全部平民出局触发屠边草稿并二次确认终局', async () => {
  const store = await import('../store.js');
  const beforeCount = store.listResults().length;
  const { room, game, judge, players, ok, wolvesChoose, advance } = setup('12', {
    forcedRoles: {
      1: 'wolf', 2: 'wolf', 3: 'wolf', 4: 'wolf',
      5: 'villager', 6: 'villager', 7: 'villager', 8: 'villager',
      9: 'seer', 10: 'witch', 11: 'hunter', 12: 'idiot',
    },
  });
  const castAll = (kind, target) => {
    const bId = engine.ballotId(game);
    for (const seat of engine.pendingActors(game)) {
      const reply = roomAction(room, players[seat - 1], kind, { ballotId: bId, target: seat === target ? null : target });
      assert.ok(reply.ok, reply.error);
    }
  };

  // 第 1 夜：狼刀 5 号平民，女巫毒 6 号平民
  advance();
  advance();
  wolvesChoose(5);
  advance();
  ok('night.record', { action: 'poison', target: 6 });
  advance();
  ok('night.record', { action: 'select', target: 1 });
  advance();
  advance(); // DAY_ANNOUNCEMENT

  // 无人上警，处理双死遗言，进入第 1 天发言并放逐 7 号平民
  while (game.phase !== 'DAY_SPEECH') advance();
  while (game.speech.index < game.speech.order.length) ok('speech.next');
  advance(); // VOTING
  castAll('vote', 7);
  advance(); // VOTE_RESULT
  advance(); // LAST_WORDS (7 号平民)
  advance(); // NEXT_NIGHT

  // 第 2 夜：狼刀最后一名平民 8 号 -> 屠边达成！
  advance();
  advance();
  wolvesChoose(8);
  advance();
  ok('night.record', { action: 'pass' });
  advance();
  ok('night.record', { action: 'select', target: 2 });
  advance();
  advance(); // DAY_ANNOUNCEMENT
  assert.equal(game.phase, 'DAY_ANNOUNCEMENT');
  advance(); // WIN_REVIEW
  assert.equal(game.phase, 'WIN_REVIEW');
  assert.equal(roomView(room, judge).game.judge.winDraft.winner, 'wolf');
  assert.equal(roomView(room, players[8]).game.winner, null);

  advance(); // GAME_OVER
  assert.equal(game.phase, 'GAME_OVER');
  assert.equal(game.winner, 'wolf');
  assert.equal(roomView(room, players[8]).game.revealedRoles.length, 12);
  assert.equal(store.listResults().length, beforeCount + 1);
});


