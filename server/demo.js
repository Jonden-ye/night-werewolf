// 单人体验局（AI 对手 + AI 法官）。
//
// 目的：线下凑不齐人时，也能完整体验一局的全部流程 —— 报名、警长竞选、
// 夜晚行动、白天发言、投票放逐、遗言、猎人开枪、结算复盘。
//
// 设计原则：
// 1. 机器人不做特权：一切都走 roomAction 的公开接口，规则校验只有引擎一份。
// 2. 真人玩家的回合必须停下来等真人（AI 法官不会替你做决定）。
// 3. 节奏可感知：每个 tick 只做一个动作（约 1.4 秒一次），像真的在打牌。
import * as engine from './engine.js';
import { createRoom, joinRoom, judgeStart, roomAction, getRoom, roomEvents } from './rooms.js';

const BOT_NAMES = ['小夜', '月影', '青禾', '白露', '长歌', '阿岚', '拾七', '南风', '初七', '望舒', '木木', '子时', '寒鸦', '雾隐'];
const TICK_MS = Number(process.env.DEMO_TICK_MS || 1400);
const SPEECH_PHASES = [engine.PHASES.DAY_SPEECH, engine.PHASES.PK_SPEECH, engine.PHASES.SHERIFF_ELECTION_SPEECH];

const timers = new Map();

function pick(list) {
  if (!list.length) return null;
  return list[Math.floor(Math.random() * list.length)];
}

function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function seatOf(member) {
  return member && member.type === 'player' ? member.seat : null;
}

function botSeats(room) {
  // 断线的机器人当成“掉线玩家”：不再替它行动，流程会停在它身上，
  // 这正是本地试玩模式里模拟玩家断线/重连所需要的行为。
  return new Set(
    room.members
      .filter((m) => m.isBot && m.type === 'player' && m.connected !== false)
      .map((m) => m.seat),
  );
}

function memberBySeat(room, seat) {
  return room.members.find((m) => m.type === 'player' && m.seat === seat) || null;
}

function judgeMember(room) {
  return room.members.find((m) => m.id === room.judgeId) || null;
}

function aliveFrom(game, seats) {
  return seats.filter((seat) => {
    const p = engine.bySeat(game, seat);
    return p && p.alive;
  });
}

// ---------- 发言文案 ----------

const OPENING_LINES = [
  '我是好人，先听一轮，后面再报信息。',
  '我这里信息不多，先给个位置，3 号偏上，我先抿他。',
  '昨晚平安夜，我更想看谁的票型最冲。',
  '没什么好说的，我是好人，把发言权交给下一位。',
];

const GOOD_LINES = [
  '我的身份不能明说，但可以保证我是好人阵营，票请跟上。',
  '我建议先出狼面最大的那个，别再空推了。',
  '别急着站边，先把每个人的发言顺序过一遍。',
  '我踩一下刚才那个急着推人的，他节奏太快了。',
];

const WOLF_LINES = [
  '我觉得可以先出个位置不报的，我是好人。',
  '我给个方向：后面两位里有一个狼，听一下。',
  '我票会跟上，先把发言听完，别断层。',
  '我是好身份，别把票打到我头上。',
];

const LAST_WORD_LINES = ['我出局了，好人加油，狼就在我上面。', '我是好人，出我的人里至少有一个狼。', '不说了，剩下的交给你们。'];

const SPEECH_TAGS = {
  sheriff: '竞选警长',
  pk: 'PK 发言',
  day: '发言',
};

function speechText(game, seat, kind = 'day') {
  const player = engine.bySeat(game, seat);
  const pool = player && engine.isWolfRole(player.role) ? WOLF_LINES : good2Pool(game, seat);
  const line = pick(pool);
  const tag = SPEECH_TAGS[kind] || '发言';
  return `${seat} 号（${tag}）：${line}`;
}

function good2Pool(game, seat) {
  const player = engine.bySeat(game, seat);
  if (player && player.role === 'seer') return ['我这里是有信息的牌，我认好人位在这几个方向。', ...GOOD_LINES];
  if (player && player.role === 'witch') return ['药我留着了，别急着出我，先看夜里谁安静。', ...GOOD_LINES];
  return Math.random() < 0.55 ? OPENING_LINES : GOOD_LINES;
}

function say(room, game, text, type = 'speech', seat = null) {
  engine.pushEvent(game, { type, text, visibility: 'public', seat });
  roomEvents.emit('room', room.code);
}

// ---------- 机器人决策 ----------

function botGuardTarget(room, game, seat) {
  const wolves = new Set(engine.wolves(game).map((w) => w.seat));
  const candidates = engine.aliveSeats(game).filter((s) => s !== seat && game.guard.lastTarget !== s && !wolves.has(s));
  return pick(candidates) ?? pick(engine.aliveSeats(game));
}

function botWolfTarget(room, game, seat) {
  const wolves = new Set(engine.wolves(game).map((w) => w.seat));
  const candidates = engine.aliveSeats(game).filter((s) => !wolves.has(s));
  const sheriff = game.sheriff.seat;
  if (sheriff && candidates.includes(sheriff) && Math.random() < 0.45) return sheriff;
  return pick(candidates);
}

function botWitchAction(room, game, seat) {
  const wolfTarget = game.night?.wolfTarget ?? null;
  if (game.witch.antidote && wolfTarget && wolfTarget !== seat && Math.random() < 0.7) {
    return { action: 'save', target: wolfTarget };
  }
  if (game.witch.poison && Math.random() < 0.18) {
    const candidates = engine.aliveSeats(game).filter((s) => s !== seat);
    const target = pick(candidates);
    if (target) return { action: 'poison', target };
  }
  return { action: 'none' };
}

function botSeerTarget(room, game, seat) {
  const checked = new Set((game.seerChecks || []).map((c) => c.target));
  const unknown = engine.aliveSeats(game).filter((s) => s !== seat && !checked.has(s));
  return pick(unknown) ?? pick(engine.aliveSeats(game).filter((s) => s !== seat));
}

function botVoteTarget(room, game, seat) {
  const me = engine.bySeat(game, seat);
  const voters = game.vote?.candidates?.length ? game.vote.candidates : engine.aliveSeats(game);
  const candidates = voters.filter((s) => s !== seat && engine.bySeat(game, s)?.alive);
  if (!candidates.length) return null;

  const knownWolves = (game.seerChecks || []).filter((c) => c.isWolf).map((c) => c.target);
  const suspects = candidates.filter((s) => knownWolves.includes(s));
  if (me && me.role === 'seer' && suspects.length) return pick(suspects);

  if (me && engine.isWolfRole(me.role)) {
    const wolves = new Set(engine.wolves(game).map((w) => w.seat));
    const good = candidates.filter((s) => !wolves.has(s)).sort((a, b) => a - b);
    if (!good.length) return pick(candidates);
    // 狼队多数时候统一目标（像真狼一样咬同一个好人），偶尔也会各投各的
    if (Math.random() > 0.55) return pick(good);
    const sheriff = game.sheriff.seat;
    if (sheriff && good.includes(sheriff) && Math.random() < 0.5) return sheriff;
    return good[(game.day * 7 + 3) % good.length];
  }

  // 好人 bot：预言家查到的狼会「跳身份」，狼越多好人越信，模拟真实局里的跟票
  const follow = (game.config?.roleCounts?.wolf || 3) >= 4 ? 0.7 : 0.5;
  if (suspects.length && Math.random() < follow) return pick(suspects);

  // 好人 bot：会参考上一轮的最高票「跟票」，偶尔也乱投，模拟真实村民的站边行为
  const lastTop = (room.demo.lastTop || []).filter((s) => candidates.includes(s));
  if (lastTop.length && Math.random() < 0.55) return pick(lastTop);
  return pick(candidates);
}
function botSheriffVote(room, game, seat) {
  const candidates = (game.sheriff.candidates || []).filter((s) => s !== seat);
  return pick(candidates);
}

function botHunterTarget(room, game, seat) {
  const wolves = new Set(engine.wolves(game).map((w) => w.seat));
  const candidates = engine.aliveSeats(game).filter((s) => s !== seat);
  const suspects = candidates.filter((s) => wolves.has(s));
  return pick(suspects) ?? pick(candidates);
}

// ---------- 建房 ----------

export function createDemoRoom({
  nickname = '我',
  preset = '9',
  judgeType = 'bot',
  humanPlayer = judgeType !== 'human',
  autoJudge = true,
  forcedRoles = {},
  name = '单人体验局',
} = {}) {
  const found = engine.PRESETS.find((p) => p.key === String(preset)) || engine.PRESETS[0];
  const config = {
    mode: 'custom',
    playerCount: found.playerCount,
    roleCounts: { ...found.roleCounts },
    winCondition: found.winCondition,
    sheriffEnabled: found.playerCount >= 9,
    selfDestructEnabled: found.playerCount >= 12,
  };

  // asJudge=true：创建者坐法官位，所有玩家人数都由机器人补满（开发者试玩/自动跑局）。
  // asJudge=false：创建者是真人玩家，占 1 号位（单人体验局）。
  const asJudge = judgeType === 'human' ? true : !humanPlayer;
  const created = createRoom({ name, nickname, asJudge, config });
  if (!created.ok) return created;
  const room = getRoom(created.code);

  let judgeMem;
  if (asJudge) {
    judgeMem = room.members.find((m) => m.id === created.member.id);
    if (judgeType === 'bot') judgeMem.isBot = true;
    judgeMem.ready = true;
  } else {
    const judge = joinRoom(room.code, { nickname: 'AI 法官', type: 'judge' });
    if (!judge.ok) return judge;
    judgeMem = room.members.find((m) => m.id === judge.member.id);
    judgeMem.isBot = true;
    judgeMem.ready = true;
  }

  const playerCount = asJudge ? config.playerCount : config.playerCount - 1;  const names = shuffle(BOT_NAMES).slice(0, playerCount);
  for (const botName of names) {
    const joined = joinRoom(room.code, { nickname: botName, type: 'player' });
    if (!joined.ok) break;
    const mem = room.members.find((m) => m.id === joined.member.id);
    mem.isBot = true;
    mem.ready = true;
  }

  room.demo = {
    startedAt: Date.now(),
    tick: 0,
    signupDecided: [],
    badgeTick: 0,
    fast: false,
    autoJudge: !!autoJudge,
    dev: asJudge || autoJudge === false,
  };
  const started = judgeStart(room, judgeMem, { forcedRoles: forcedRoles || {} });
  if (!started.ok) return started;
  roomEvents.emit('room', room.code);
  if (room.demo.autoJudge) startLoop(room.code);
  return { ok: true, code: room.code, token: created.token, member: created.member, forcedRoles: { ...forcedRoles } };
}

// 真人法官体验局：用户以 V3.0 线下面杀真人法官身份主持，模拟玩家补齐座位并自动完成手机投票
export function createJudgeDemoRoom({
  nickname = '法官',
  preset = '6',
  name = '真人法官体验局',
} = {}) {
  const found = engine.PRESETS.find((p) => p.key === String(preset)) || engine.PRESETS[0];
  const config = {
    mode: found.key === '6' ? 'beginner' : 'standard',
    playerCount: found.playerCount,
    roleCounts: { ...found.roleCounts },
    winCondition: found.winCondition,
    sheriffEnabled: found.playerCount >= 9,
    selfDestructEnabled: found.playerCount >= 12,
  };

  const created = createRoom({ name, nickname, asJudge: true, flow: 'offline-v3', config });
  if (!created.ok) return created;
  const room = getRoom(created.code);
  const judgeMem = room.members.find((m) => m.id === created.member.id);
  judgeMem.ready = true;

  const names = shuffle(BOT_NAMES).slice(0, config.playerCount);
  for (const botName of names) {
    const joined = joinRoom(room.code, { nickname: botName, type: 'player' });
    if (!joined.ok) break;
    const mem = room.members.find((m) => m.id === joined.member.id);
    mem.isBot = true;
    mem.ready = true;
    mem.connected = true;
  }

  room.demo = {
    startedAt: Date.now(),
    tick: 0,
    signupDecided: [],
    badgeTick: 0,
    fast: true,
    autoJudge: false,
    judgePractice: true,
    dev: false,
  };

  const started = judgeStart(room, judgeMem);
  if (!started.ok) return started;
  roomEvents.emit('room', room.code);
  startLoop(room.code);
  return { ok: true, code: room.code, token: created.token, member: created.member };
}

// ---------- 循环 ----------

export function startLoop(code) {
  stopLoop(code);
  const timer = setInterval(() => {
    try {
      step(code);
      const room = getRoom(code);
      if (room?.demo?.fast) step(code);
    } catch (err) {
      console.error('[demo] tick failed', err);
      stopLoop(code);
    }
  }, TICK_MS);
  if (timer.unref) timer.unref();
  timers.set(code, timer);
}

export function stopLoop(code) {
  const timer = timers.get(code);
  if (timer) clearInterval(timer);
  timers.delete(code);
}

roomEvents.on('room-deleted', (code) => stopLoop(code));

function step(code) {
  const room = getRoom(code);
  if (!room || !room.demo) return stopLoop(code);
  if (room.demo.paused) return;
  const game = room.game;
  if (!game || room.status === 'over' || game.phase === engine.PHASES.GAME_OVER) {
    if (room.demo.judgePractice && room.status === 'lobby') return;
    if (room.demo.judgePractice && game?.phase === engine.PHASES.GAME_OVER) return;
    return stopLoop(code);
  }
  const judge = judgeMember(room);
  if (!judge) return stopLoop(code);

  // 真人法官体验局（V3.0 offline-v3）：模拟玩家只配合手机投票，绝不越权推进游戏或代录夜间
  if (room.demo.judgePractice) {
    stepJudgePractice(code, room, game);
    return;
  }

  // tick 只统计「真的推进了状态」的调度次数，等人时不会空转涨数
  const stamp = `${game.phase}#${game.day}#${game.stateVersion}#${game.badgePending || ''}#${room.demo.badgeTick || 0}`;
  stepBody(code, room, game, judge);
  if (`${game.phase}#${game.day}#${game.stateVersion}#${game.badgePending || ''}#${room.demo.badgeTick || 0}` === stamp) {
    room.demo.tick = Math.max(0, (room.demo.tick || 1) - 1);
  }
}

function stepBody(code, room, game, judge) {
  room.demo.tick += 1;
  const bots = botSeats(room);

  // 记录上轮最高票，让好人 bot 会“跟票”，避免好人票永远散着、狼人白捡
  if (game.phase === engine.PHASES.VOTE_RESULT && game.vote?.result?.topSeats?.length) {
    room.demo.lastTop = game.vote.result.topSeats.filter((s) => engine.bySeat(game, s)?.alive);
  }

  // 机器人（player）只负责自己的行动；是否推进阶段由 autoJudge 决定，
  // 关闭 autoJudge 后由真人法官在总控台手动推进（本地试玩模式）。
  const auto = room.demo.autoJudge !== false;

  // 警徽：有人出局后先处理，再继续流程
  if (game.badgePending) {
    const seat = game.badgePending.deadSeat;
    if (!bots.has(seat)) return;
    const sheriff = memberBySeat(room, seat);
    room.demo.badgeTick += 1;
    if (room.demo.badgeTick >= 3) {
      const alive = engine.aliveSeats(game);
      const target = pick(alive);
      if (target) roomAction(room, sheriff, 'badge.transfer', { seat: target });
      else roomAction(room, sheriff, 'badge.destroy');
      room.demo.badgeTick = 0;
      roomEvents.emit('room', room.code);
    }
    return;
  }

  // 发言阶段：轮到机器人就说话；轮到真人就停下等他点「说完了」
  if (SPEECH_PHASES.includes(game.phase)) {
    const order = game.speech?.order || [];
    const seat = order[game.speech?.index ?? -1];
    if (seat == null) {
      if (!auto) return;
      roomAction(room, judge, 'speech.next');
      roomEvents.emit('room', room.code);
      return;
    }
    if (bots.has(seat)) {
      const kind = game.phase === engine.PHASES.SHERIFF_ELECTION_SPEECH ? 'sheriff' : game.phase === engine.PHASES.PK_SPEECH ? 'pk' : 'day';
      say(room, game, speechText(game, seat, kind), 'speech', seat);
      if (auto) roomAction(room, judge, 'speech.next');
      roomEvents.emit('room', room.code);
    }
    return;
  }

  if (game.phase === engine.PHASES.LAST_WORDS) {
    const current = game.lastWordsQueue[0];
    if (!current) {
      if (!auto) return;
      roomAction(room, judge, 'advance');
      roomEvents.emit('room', room.code);
      return;
    }
    if (bots.has(current.seat)) {
      say(room, game, `${current.seat} 号（遗言）：${pick(LAST_WORD_LINES)}`, 'lastwords', current.seat);
      if (auto) roomAction(room, judge, 'advance');
      roomEvents.emit('room', room.code);
    }
    return;
  }

  if (game.phase === engine.PHASES.HUNTER_ACTION) {
    const hunter = game.hunterQueue[0];
    if (!hunter) {
      if (!auto) return;
      roomAction(room, judge, 'advance');
      roomEvents.emit('room', room.code);
      return;
    }
    if (bots.has(hunter.seat)) {
      const member = memberBySeat(room, hunter.seat);
      const target = botHunterTarget(room, game, hunter.seat);
      if (target) roomAction(room, member, 'hunter.shoot', { target });
      else roomAction(room, member, 'hunter.pass');
      roomEvents.emit('room', room.code);
    }
    return;
  }

  // 警长报名：机器人逐个表态，真人必须自己选（上警 / 不上警）
  if (game.phase === engine.PHASES.SHERIFF_ELECTION_SIGNUP) {
    const responses = game.sheriff.responses || {};
    const alive = engine.alivePlayers(game).filter((p) => p.canVote);
    const botNext = alive.find((p) => bots.has(p.seat) && !(p.seat in responses));
    if (botNext) {
      const member = memberBySeat(room, botNext.seat);
      const join = Math.random() < 0.45;
      roomAction(room, member, 'sheriff.signup', { join });
      roomEvents.emit('room', room.code);
      return;
    }
    if (alive.some((p) => !bots.has(p.seat) && !(p.seat in responses))) return; // 等真人表态
    if (!auto) return; // 等真人法官点击进入竞选发言
    roomAction(room, judge, 'advance');
    roomEvents.emit('room', room.code);
    return;
  }

  // 夜晚行动 / 投票：先把机器人的动作做完，剩下真人的就停下等他
  const pending = engine.pendingActors(game);
  const botPending = pending.filter((seat) => bots.has(seat));
  if (botPending.length) {
    actForBot(room, game, memberBySeat(room, botPending[0]), bots);
    roomEvents.emit('room', room.code);
    return;
  }
  if (pending.length) return; // 等真人行动
  if (!auto) return; // 等真人法官推进阶段

  // 没有待办：法官推进到下一阶段
  const before = `${game.phase}#${game.stateVersion}`;
  const res = roomAction(room, judge, 'advance');
  if (!res.ok) {
    // 推进失败时不要卡死：记录一次并停表，避免无限空转
    if (room.demo.lastError === res.error && room.demo.errorTick > 3) stopLoop(code);
    room.demo.lastError = res.error;
    room.demo.errorTick = (room.demo.errorTick || 0) + 1;
  } else {
    room.demo.lastError = null;
    room.demo.errorTick = 0;
  }
  if (before !== `${game.phase}#${game.stateVersion}`) roomEvents.emit('room', room.code);
}

function stepJudgePractice(code, room, game) {
  const bots = botSeats(room);
  if (game.phase === engine.PHASES.SHERIFF_DIRECTION && bots.has(game.sheriff.seat)) {
    roomAction(room, memberBySeat(room, game.sheriff.seat), 'sheriff.direction', { side: 'left', gameId: game.id, day: game.day });
    return;
  }
  if (game.phase === engine.PHASES.NIGHT_WEREWOLF && !game.night.offlineRecord?.wolf) {
    const target = game.players.find((player) => player.alive && player.camp === 'good')?.seat ?? null;
    for (const wolf of engine.aliveByRole(game, 'wolf').filter((player) => bots.has(player.seat))) {
      roomAction(room, memberBySeat(room, wolf.seat), 'wolf.choose', { gameId: game.id, day: game.day, target });
    }
    return;
  }
  if (game.phase !== engine.PHASES.VOTING && game.phase !== engine.PHASES.SHERIFF_ELECTION_VOTE) return;
  const pending = engine.pendingActors(game).filter((seat) => bots.has(seat));
  if (!pending.length) return;
  const batch = pending.slice(0, 2);
  const bid = engine.ballotId(game);
  let changed = false;
  for (const seat of batch) {
    const member = memberBySeat(room, seat);
    if (!member) continue;
    if (game.phase === engine.PHASES.VOTING) {
      const target = botVoteTarget(room, game, seat);
      const res = roomAction(room, member, 'vote', { target, ballotId: bid });
      if (res.ok) changed = true;
    } else if (game.phase === engine.PHASES.SHERIFF_ELECTION_VOTE) {
      const target = botSheriffVote(room, game, seat);
      const res = roomAction(room, member, 'sheriff.vote', { target: target ?? null, ballotId: bid });
      if (res.ok) changed = true;
    }
  }
  if (changed) {
    room.demo.tick += 1;
    roomEvents.emit('room', code);
  }
}

function actForBot(room, game, member, bots) {
  if (!member) return;
  const seat = member.seat;
  const player = engine.bySeat(game, seat);
  if (!player) return;

  switch (game.phase) {
    case engine.PHASES.NIGHT_GUARD: {
      const target = botGuardTarget(room, game, seat);
      if (target) roomAction(room, member, 'night', { target });
      return;
    }
    case engine.PHASES.NIGHT_WEREWOLF: {
      const target = botWolfTarget(room, game, seat);
      if (target) roomAction(room, member, 'night', { target });
      return;
    }
    case engine.PHASES.NIGHT_WITCH: {
      const decision = botWitchAction(room, game, seat);
      roomAction(room, member, 'night', decision);
      return;
    }
    case engine.PHASES.NIGHT_SEER: {
      const target = botSeerTarget(room, game, seat);
      if (!target) return roomAction(room, member, 'night', {});
      roomAction(room, member, 'night', { target });
      return;
    }
    case engine.PHASES.VOTING: {
      const target = botVoteTarget(room, game, seat);
      roomAction(room, member, 'vote', { target });
      return;
    }
    case engine.PHASES.SHERIFF_VOTE: {
      const target = botSheriffVote(room, game, seat);
      if (target) roomAction(room, member, 'sheriff.vote', { target });
      else roomAction(room, member, 'sheriff.vote', { target: null });
      return;
    }
    default:
      return;
  }
}

// 供测试/调试手动驱动一个 tick（不依赖定时器）
export function demoStep(code) {
  step(code);
}

export function isDemoRoom(room) {
  return !!(room && room.demo);
}

export function demoStatus(code) {
  const room = getRoom(code);
  if (!isDemoRoom(room)) return null;
  return {
    tick: room.demo.tick,
    running: timers.has(code),
    paused: !!room.demo.paused,
  };
}

export function setDemoPaused(code, paused) {
  const room = getRoom(code);
  if (!isDemoRoom(room)) return { ok: false, error: '这不是单人体验局。' };
  room.demo.paused = !!paused;
  if (!room.demo.paused && room.demo.autoJudge !== false) startLoop(code);
  roomEvents.emit('room', code);
  return { ok: true, paused: room.demo.paused };
}

// 进程退出前清理，避免定时器拖住事件循环
export function stopAllLoops() {
  for (const code of [...timers.keys()]) stopLoop(code);
}
