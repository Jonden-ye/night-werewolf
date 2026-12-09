// 规则引擎回归测试：node --test server/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PHASES,
  PRESETS,
  TEMPLATES,
  advance,
  aliveByRole,
  bySeat,
  castVote,
  checkWin,
  createGame,
  dealRoles,
  gameSummary,
  hunterShoot,
  normalizeConfig,
  pendingActors,
  publishVote,
  resolveNight,
  startGame,
  startVoting,
  submitNightAction,
  tallyVotes,
  validateConfig,
  wolves,
} from '../engine.js';

function makeGame(configInput, count) {
  const config = normalizeConfig(configInput);
  const members = Array.from({ length: count }, (_, i) => ({
    memberId: `m${i + 1}`,
    seat: i + 1,
    nickname: `${i + 1} 号`,
  }));
  return createGame(config, members);
}

const ten = {
  mode: 'custom',
  playerCount: 10,
  roleCounts: { wolf: 3, villager: 3, seer: 1, witch: 1, hunter: 1, guard: 1 },
  winCondition: 'city',
  sheriffEnabled: false,
};

function nightStart(game) {
  startGame(game);
  const guard = aliveByRole(game, 'guard')[0];
  const guardTarget = game.players.find((p) => p.alive && p.seat !== guard.seat).seat;
  submitNightAction(game, guard.seat, { target: guardTarget });
  assert.equal(advance(game).ok, true);
  assert.equal(game.phase, PHASES.NIGHT_WEREWOLF);
  return { guard, guardTarget };
}

test('模板与预设配置都能通过校验', () => {
  for (const t of Object.values(TEMPLATES)) {
    const res = validateConfig(t);
    assert.equal(res.ok, true, `${t.label} 校验失败：${res.errors.join(' ')}`);
  }
  for (const p of PRESETS) {
    const res = validateConfig(p);
    assert.equal(res.ok, true, `${p.label} 校验失败：${res.errors.join(' ')}`);
  }
});

test('配置校验拦住人数不一致与超配特职', () => {
  const mismatch = validateConfig({ playerCount: 9, roleCounts: { wolf: 2, villager: 2 } });
  assert.equal(mismatch.ok, false);
  const doubleSeer = validateConfig({ playerCount: 8, roleCounts: { wolf: 2, villager: 4, seer: 2 } });
  assert.equal(doubleSeer.ok, false);
  const borderNoGod = validateConfig({ playerCount: 6, roleCounts: { wolf: 2, villager: 4 }, winCondition: 'border' });
  assert.equal(borderNoGod.ok, false);
});

test('发牌数量与配置一致且座位不重复', () => {
  const deck = dealRoles({ wolf: 3, villager: 4, seer: 1, witch: 1, hunter: 1, idiot: 1, guard: 0 });
  assert.equal(deck.length, 11);
  assert.equal(deck.filter((r) => r === 'wolf').length, 3);
  const game = makeGame(TEMPLATES.standard, TEMPLATES.standard.playerCount);
  const seats = game.players.map((p) => p.seat);
  assert.deepEqual(seats, [...new Set(seats)]);
  assert.equal(wolves(game).length, 4);
});

test('守卫先行动，未提交时法官不能推进，解药生效后无人出局', () => {
  const game = makeGame(ten, 10);
  const { guardTarget } = nightStart(game);

  const wolfList = wolves(game).filter((p) => p.alive);
  const victim = game.players.find(
    (p) => p.alive && p.camp === 'good' && p.role !== 'guard' && p.seat !== guardTarget,
  ).seat;
  wolfList.forEach((w) => assert.equal(submitNightAction(game, w.seat, { target: victim }).ok, true));
  assert.equal(advance(game).ok, true);
  assert.equal(game.phase, PHASES.NIGHT_WITCH);
  assert.equal(game.night.wolfTarget, victim);

  const witch = aliveByRole(game, 'witch')[0];
  assert.equal(submitNightAction(game, witch.seat, { action: 'save', target: victim }).ok, true);
  assert.equal(advance(game).ok, true);
  assert.equal(game.phase, PHASES.NIGHT_SEER);

  const seer = aliveByRole(game, 'seer')[0];
  const checkTarget = game.players.find((p) => p.alive && p.seat !== seer.seat).seat;
  assert.equal(submitNightAction(game, seer.seat, { target: checkTarget }).ok, true);
  assert.equal(advance(game).ok, true);
  assert.equal(game.phase, PHASES.NIGHT_RESOLUTION);
  assert.equal(advance(game).ok, true);
  assert.equal(game.phase, PHASES.DAY_ANNOUNCEMENT);
  assert.equal(bySeat(game, victim).alive, true, '被解药救回的玩家不应出局');
  assert.equal(game.witch.antidote, false);
});

test('女巫不用药时狼刀目标出局并进入天亮公布', () => {
  const game = makeGame(ten, 10);
  const { guard, guardTarget } = nightStart(game);
  const witch = aliveByRole(game, 'witch')[0];
  const victim = game.players.find(
    (p) => p.alive && p.camp === 'good' && p.seat !== guard.seat && p.seat !== witch.seat && p.seat !== guardTarget,
  ).seat;
  wolves(game).filter((p) => p.alive).forEach((w) => submitNightAction(game, w.seat, { target: victim }));
  advance(game);
  submitNightAction(game, witch.seat, { action: 'none' });
  advance(game);
  const seer = aliveByRole(game, 'seer')[0];
  submitNightAction(game, seer.seat, { target: game.players.find((p) => p.alive && p.seat !== seer.seat).seat });
  advance(game);
  advance(game);
  assert.equal(game.phase, PHASES.DAY_ANNOUNCEMENT);
  assert.equal(bySeat(game, victim).alive, false);
  assert.match(game.announcement.text, new RegExp(`${victim} 号`));
});

test('狼人最高票产生袭击目标，平票则本夜无人被袭击', () => {
  const game = makeGame(ten, 10);
  nightStart(game);
  const wolfList = wolves(game).filter((p) => p.alive);
  const good = game.players.filter((p) => p.alive && p.camp === 'good');
  assert.equal(wolfList.length, 3);
  submitNightAction(game, wolfList[0].seat, { target: good[0].seat });
  submitNightAction(game, wolfList[1].seat, { target: good[0].seat });
  submitNightAction(game, wolfList[2].seat, { target: good[1].seat });
  advance(game);
  assert.equal(game.night.wolfTarget, good[0].seat);

  const game2 = makeGame(ten, 10);
  nightStart(game2);
  const wolves2 = wolves(game2).filter((p) => p.alive);
  const good2 = game2.players.filter((p) => p.alive && p.camp === 'good');
  submitNightAction(game2, wolves2[0].seat, { target: good2[0].seat });
  submitNightAction(game2, wolves2[1].seat, { target: good2[1].seat });
  submitNightAction(game2, wolves2[2].seat, { target: good2[2].seat });
  advance(game2);
  assert.equal(game2.night.wolfTarget, null, '平票时本夜无狼刀目标');
});

test('警长加权票 1.5、弃票不计入', () => {
  const result = tallyVotes(makeGame(ten, 10), { 1: 3, 2: 3, 3: 4, 4: null }, [3, 4], (seat) => (seat === 1 ? 1.5 : 1));
  assert.equal(result.cast, 3);
  assert.equal(result.abstain, 1);
  assert.equal(result.counts.find((c) => c.seat === 3).votes, 2.5);
  assert.deepEqual(result.topSeats, [3]);
});

test('平票 PK：上 PK 的玩家本人不参与第二轮投票', () => {
  const game = makeGame(ten, 10);
  startGame(game);
  startVoting(game, [3, 4], 2);
  assert.equal(game.vote.candidates.includes(3), true);
  assert.equal(game.vote.eligible.includes(3), false, 'PK 玩家不能给自己投票');
  assert.equal(game.vote.eligible.includes(4), false, 'PK 玩家不能给对方投票');
  const blocked = castVote(game, 3, 4);
  assert.equal(blocked.ok, false, 'PK 玩家的票必须被拒');
  assert.match(blocked.error, /PK/);
  const pending = pendingActors(game);
  assert.equal(pending.includes(3), false);
  assert.equal(pending.includes(4), false);
  assert.equal(pending.length, 8, '其余 8 名玩家才是待投票人');
  game.vote.eligible.forEach((seat) => castVote(game, seat, 3));
  const published = publishVote(game);
  assert.equal(published.ok, true);
  assert.deepEqual(published.result.topSeats, [3]);
});

test('白痴首次被放逐翻牌免死且失去投票权', () => {
  const game = makeGame(ten, 10);
  startGame(game);
  const idiot = game.players.find((p) => p.role === 'villager');
  idiot.role = 'idiot';
  idiot.camp = 'good';
  startVoting(game);
  const voters = game.players.filter((p) => p.alive && p.seat !== idiot.seat);
  voters.forEach((v) => castVote(game, v.seat, idiot.seat));
  const published = publishVote(game);
  assert.equal(published.ok, true);
  assert.deepEqual(published.result.topSeats, [idiot.seat]);
  assert.equal(advance(game).ok, true);
  assert.equal(idiot.revealedIdiot, true);
  assert.equal(idiot.alive, true);
  assert.equal(idiot.canVote, false);
  assert.equal(game.phase, PHASES.NIGHT_GUARD, '翻牌后直接进入下一夜');
});

test('狼刀与毒杀仅首夜有遗言，第二天白天放逐仍有遗言', () => {
  for (const day of [1, 2]) {
    const game = makeGame(ten, 10);
    startGame(game);
    game.day = day;
    const [killed, poisoned, exiled] = aliveByRole(game, 'villager');
    game.night.wolfTarget = killed.seat;
    game.night.witch = { action: 'poison', target: poisoned.seat };
    assert.equal(resolveNight(game).ok, true);
    assert.equal(killed.alive, false);
    assert.equal(poisoned.alive, false);
    const nightSeats = game.lastWordsQueue.map((entry) => entry.seat);
    assert.deepEqual(nightSeats, day === 1 ? [killed.seat, poisoned.seat] : []);
    if (day === 2) {
      startVoting(game);
      for (const voter of game.players.filter((p) => p.alive && p !== exiled)) {
        castVote(game, voter.seat, exiled.seat);
      }
      assert.equal(publishVote(game).ok, true);
      assert.equal(advance(game).ok, true);
      assert.equal(game.phase, PHASES.LAST_WORDS);
      assert.equal(game.lastWordsQueue[0].seat, exiled.seat);
    }
  }
});

test('猎人被狼刀后可开枪带走一名玩家', () => {
  const game = makeGame(ten, 10);
  startGame(game);
  const hunter = game.players.find((p) => p.role === 'villager');
  hunter.role = 'hunter';
  hunter.camp = 'good';
  const guard = aliveByRole(game, 'guard')[0];
  submitNightAction(game, guard.seat, { target: game.players.find((p) => p.alive && p.seat !== guard.seat && p.seat !== hunter.seat).seat });
  advance(game);
  wolves(game).filter((p) => p.alive).forEach((w) => submitNightAction(game, w.seat, { target: hunter.seat }));
  advance(game);
  const witch = aliveByRole(game, 'witch')[0];
  submitNightAction(game, witch.seat, { action: 'none' });
  advance(game);
  const seer = aliveByRole(game, 'seer')[0];
  submitNightAction(game, seer.seat, { target: game.players.find((p) => p.alive && p.seat !== seer.seat).seat });
  advance(game);
  assert.equal(advance(game).ok, true);
  assert.equal(hunter.alive, false);
  assert.equal(advance(game).ok, true);
  assert.equal(game.phase, PHASES.LAST_WORDS);
  assert.equal(game.lastWordsQueue[0].seat, hunter.seat);
  assert.equal(advance(game).ok, true);
  assert.equal(game.phase, PHASES.HUNTER_ACTION);
  const target = game.players.find((p) => p.alive && p.seat !== hunter.seat).seat;
  assert.equal(hunterShoot(game, hunter.seat, target).ok, true);
  assert.equal(bySeat(game, target).alive, false);
});

test('胜负判定：屠城与屠边', () => {
  const city = makeGame({ ...ten, playerCount: 5, roleCounts: { wolf: 2, villager: 3 } }, 5);
  assert.equal(checkWin(city), null);
  city.players
    .filter((p) => p.role === 'villager')
    .slice(0, 2)
    .forEach((p) => {
      p.alive = false;
      p.canVote = false;
    });
  assert.equal(checkWin(city)?.winner, 'wolf', '存活狼 2 ≥ 存活好人 1');

  const border = makeGame({ playerCount: 7, roleCounts: { wolf: 2, villager: 3, seer: 1, witch: 1 }, winCondition: 'border' }, 7);
  assert.equal(checkWin(border), null);
  border.players
    .filter((p) => p.role === 'seer' || p.role === 'witch')
    .forEach((p) => {
      p.alive = false;
      p.canVote = false;
    });
  assert.equal(checkWin(border)?.winner, 'wolf', '神职全灭，屠边');

  const border2 = makeGame({ playerCount: 7, roleCounts: { wolf: 2, villager: 3, seer: 1, witch: 1 }, winCondition: 'border' }, 7);
  border2.players
    .filter((p) => p.role === 'wolf')
    .forEach((p) => {
      p.alive = false;
    });
  assert.equal(checkWin(border2)?.winner, 'good', '狼人全部出局，好人胜');
});

test('战报快照包含所有玩家身份与结局', () => {
  const game = makeGame(ten, 10);
  startGame(game);
  const summary = gameSummary(game);
  assert.equal(summary.players.length, 10);
  assert.ok(summary.players.every((p) => typeof p.role === 'string'));
});
