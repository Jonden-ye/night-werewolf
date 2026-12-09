// 规则引擎：房间配置校验、发牌、夜间行动、统一结算、投票、警长、胜负判定。
// 所有规则都是确定性的纯逻辑（随机发牌除外），不依赖任何大模型输出。
import { randomInt } from 'node:crypto';
import { ROLES, ROLE_ORDER, isGod, isWolfRole } from './roles.js';

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 30;

export const PHASES = {
  WAITING_ROOM: 'WAITING_ROOM',
  CONFIG_REVIEW: 'CONFIG_REVIEW',
  DEALING: 'DEALING',
  NIGHT_BEGIN: 'NIGHT_BEGIN',
  NIGHT_GUARD: 'NIGHT_GUARD',
  NIGHT_WEREWOLF: 'NIGHT_WEREWOLF',
  NIGHT_WITCH: 'NIGHT_WITCH',
  NIGHT_SEER: 'NIGHT_SEER',
  NIGHT_RESOLUTION: 'NIGHT_RESOLUTION',
  DAY_ANNOUNCEMENT: 'DAY_ANNOUNCEMENT',
  SHERIFF_SIGNUP: 'SHERIFF_ELECTION_SIGNUP',
  SHERIFF_SPEECH: 'SHERIFF_ELECTION_SPEECH',
  SHERIFF_VOTE: 'SHERIFF_ELECTION_VOTE',
  SHERIFF_DIRECTION: 'SHERIFF_DIRECTION',
  // 同一组阶段的两套写法都保留：代码里既有 SHERIFF_VOTE，也有 SHERIFF_ELECTION_VOTE。
  // 之前只有前者，用后者 setPhase 会把阶段写成 undefined，导致 12 人局卡死在警长报名。
  SHERIFF_ELECTION_SIGNUP: 'SHERIFF_ELECTION_SIGNUP',
  SHERIFF_ELECTION_SPEECH: 'SHERIFF_ELECTION_SPEECH',
  SHERIFF_ELECTION_VOTE: 'SHERIFF_ELECTION_VOTE',
  DAY_SPEECH: 'DAY_SPEECH',
  PK_SPEECH: 'PK_SPEECH',
  VOTING: 'VOTING',
  VOTE_RESULT: 'VOTE_RESULT',
  LAST_WORDS: 'LAST_WORDS',
  HUNTER_ACTION: 'HUNTER_ACTION',
  NEXT_NIGHT: 'NEXT_NIGHT',
  WIN_REVIEW: 'WIN_REVIEW',
  GAME_OVER: 'GAME_OVER',
};

export const PHASE_META = {
  WAITING_ROOM: { name: '等待开始', short: '大厅', night: false, hint: '等待玩家加入，房主确认配置后发牌。' },
  CONFIG_REVIEW: { name: '配置确认', short: '配置', night: false, hint: '确认人数与身份配置。' },
  DEALING: { name: '发牌中', short: '发牌', night: false, hint: '正在随机分配身份。' },
  NIGHT_BEGIN: { name: '天黑', short: '天黑', night: true, hint: '请确认现场玩家已闭眼。' },
  NIGHT_WAIT: { name: '夜幕降临', short: '夜晚', night: true, hint: '请听从现场法官指引。' },
  NEXT_NIGHT: { name: '等待下一夜', short: '下一夜', night: false, hint: '由法官确认进入下一夜。' },
  WIN_REVIEW: { name: '等待结局确认', short: '结局确认', night: false, hint: '等待法官确认并公布结局。' },
  NIGHT_GUARD: { name: '守卫行动', short: '守卫', night: true, hint: '守卫选择今晚要守护的玩家。' },
  NIGHT_WEREWOLF: { name: '狼人行动', short: '狼人', night: true, hint: '狼人共同选择今晚要袭击的目标。' },
  NIGHT_WITCH: { name: '女巫行动', short: '女巫', night: true, hint: '女巫决定是否使用解药或毒药。' },
  NIGHT_SEER: { name: '预言家行动', short: '预言家', night: true, hint: '预言家选择今晚要查验的玩家。' },
  NIGHT_RESOLUTION: { name: '夜间结算', short: '结算', night: true, hint: '所有夜间行动已记录，等待法官确认结算。' },
  DAY_ANNOUNCEMENT: { name: '天亮公布', short: '天亮', night: false, hint: '公布昨晚结果。' },
  SHERIFF_ELECTION_SIGNUP: { name: '警长报名', short: '警长报名', night: false, hint: '愿意竞选警长的玩家报名。' },
  SHERIFF_ELECTION_SPEECH: { name: '警长竞选发言', short: '竞选发言', night: false, hint: '竞选者依次发言，不限时。' },
  SHERIFF_ELECTION_VOTE: { name: '警长投票', short: '警长投票', night: false, hint: '所有有投票权的存活玩家投票。' },
  SHERIFF_DIRECTION: { name: '警长选择发言方向', short: '定序', night: false, hint: '请在任警长在手机选择警左或警右，然后开始发言。' },
  DAY_SPEECH: { name: '自由发言', short: '自由发言', night: false, hint: '自由发言不限时，由法官手动推进。' },
  PK_SPEECH: { name: 'PK 发言', short: 'PK', night: false, hint: '平票玩家依次发言，不限时。' },
  VOTING: { name: '白天投票', short: '投票', night: false, hint: '存活且有投票权的玩家投票。' },
  VOTE_RESULT: { name: '投票结果', short: '结果', night: false, hint: '法官公布票型。' },
  LAST_WORDS: { name: '遗言', short: '遗言', night: false, hint: '出局玩家发表遗言，不限时。' },
  HUNTER_ACTION: { name: '猎人开枪', short: '猎人', night: false, hint: '猎人选择开枪目标。' },
  GAME_OVER: { name: '游戏结束', short: '结束', night: false, hint: '本局已结束。' },
};

export const PHASE_ORDER_HINT = [
  'NIGHT_GUARD',
  'NIGHT_WEREWOLF',
  'NIGHT_WITCH',
  'NIGHT_SEER',
  'NIGHT_RESOLUTION',
  'DAY_ANNOUNCEMENT',
  'DAY_SPEECH',
  'VOTING',
];

const NIGHT_PHASES = new Set([
  PHASES.NIGHT_BEGIN,
  PHASES.NIGHT_GUARD,
  PHASES.NIGHT_WEREWOLF,
  PHASES.NIGHT_WITCH,
  PHASES.NIGHT_SEER,
  PHASES.NIGHT_RESOLUTION,
]);

export function isNightPhase(phase) {
  return NIGHT_PHASES.has(phase);
}

export const TEMPLATES = {
  beginner: {
    label: '新手局',
    playerCount: 6,
    roleCounts: { wolf: 2, villager: 2, seer: 1, witch: 1, hunter: 0, idiot: 0, guard: 0 },
    winCondition: 'city',
    sheriffEnabled: false,
    selfDestructEnabled: false,
  },
  standard: {
    label: '标准局',
    playerCount: 12,
    roleCounts: { wolf: 4, villager: 4, seer: 1, witch: 1, hunter: 1, idiot: 1, guard: 0 },
    winCondition: 'border',
    sheriffEnabled: true,
    selfDestructEnabled: true,
  },
};

export const PRESETS = [
  { key: '6', label: '6 人 · 新手局', playerCount: 6, roleCounts: { wolf: 2, villager: 2, seer: 1, witch: 1, hunter: 0, idiot: 0, guard: 0 }, winCondition: 'city' },
  { key: '9', label: '9 人 · 预女猎', playerCount: 9, roleCounts: { wolf: 3, villager: 3, seer: 1, witch: 1, hunter: 1, idiot: 0, guard: 0 }, winCondition: 'border' },
  { key: '10', label: '10 人 · 预女猎守', playerCount: 10, roleCounts: { wolf: 3, villager: 3, seer: 1, witch: 1, hunter: 1, idiot: 0, guard: 1 }, winCondition: 'border' },
  { key: '12', label: '12 人 · 标准局', playerCount: 12, roleCounts: { wolf: 4, villager: 4, seer: 1, witch: 1, hunter: 1, idiot: 1, guard: 0 }, winCondition: 'border' },
];

function clampInt(value, min, max, fallback) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeConfig(input = {}) {
  const roleCounts = {};
  for (const key of ROLE_ORDER) {
    roleCounts[key] = clampInt(input.roleCounts?.[key], 0, MAX_PLAYERS, 0);
  }
  const playerCount = clampInt(input.playerCount, MIN_PLAYERS, MAX_PLAYERS, 9);
  const totalRoles = ROLE_ORDER.reduce((sum, key) => sum + roleCounts[key], 0);
  const winCondition = input.winCondition === 'border' ? 'border' : 'city';
  const mode = ['beginner', 'standard', 'custom'].includes(input.mode) ? input.mode : 'custom';
  return {
    mode,
    playerCount,
    roleCounts,
    winCondition,
    sheriffEnabled: !!input.sheriffEnabled,
    selfDestructEnabled: !!input.selfDestructEnabled,
    speechStartsFromSheriff: input.speechStartsFromSheriff !== false,
    totalRoles,
    ruleVersion: 'V2.0',
  };
}

export function validateConfig(config) {
  const c = normalizeConfig(config);
  const errors = [];
  const warnings = [];
  const { roleCounts } = c;
  const total = c.totalRoles;
  const good = total - roleCounts.wolf;
  const villagers = roleCounts.villager;
  const gods = ROLE_ORDER.filter((k) => isGod(k)).reduce((s, k) => s + roleCounts[k], 0);

  if (c.playerCount < MIN_PLAYERS) errors.push(`参赛人数不能少于 ${MIN_PLAYERS} 人。`);
  if (c.playerCount > MAX_PLAYERS) errors.push(`参赛人数不能多于 ${MAX_PLAYERS} 人。`);
  if (total !== c.playerCount) errors.push(`角色总数（${total}）与参赛人数（${c.playerCount}）不一致。`);
  if (roleCounts.wolf < 1) errors.push('至少需要 1 名狼人。');
  if (good < 1) errors.push('至少需要 1 名好人。');
  if (c.winCondition === 'border') {
    if (villagers < 1 || gods < 1) {
      errors.push('屠边规则要求好人有平民和神职两类，缺少其中一类时请改用屠城规则。');
    }
  }
  for (const key of ROLE_ORDER) {
    const meta = ROLES[key];
    if (!meta) continue;
    if (key !== 'wolf' && key !== 'villager' && roleCounts[key] > 1) {
      errors.push(`${meta.name}首版最多只能配置 1 名。`);
    }
    if (meta.maxCount !== undefined && roleCounts[key] > meta.maxCount && key !== 'wolf' && key !== 'villager') {
      errors.push(`${meta.name}的数量超出上限。`);
    }
  }
  if (c.playerCount < 6) warnings.push('体验局：少于 6 人，平衡性未经充分验证。');
  if (c.playerCount > 18) warnings.push('人数较多，建议确认座位与发言顺序是否便于现场管理。');
  if (c.sheriffEnabled && c.playerCount < 7) warnings.push('人数较少时警长机制对平衡影响较大，请自行斟酌。');
  if (c.selfDestructEnabled && !c.sheriffEnabled) warnings.push('已启用自爆，但未启用警长机制。');

  return { ok: errors.length === 0, errors, warnings, config: c, stats: { total, wolf: roleCounts.wolf, good, villagers, gods } };
}

export function dealRoles(roleCounts) {
  const deck = [];
  for (const key of ROLE_ORDER) {
    const n = roleCounts[key] || 0;
    for (let i = 0; i < n; i += 1) deck.push(key);
  }
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/**
 * 发牌，可指定部分座位的身份（只供开发试玩/自动化测试使用）。
 * forcedRoles 形如 { 3: 'wolf', 7: 'seer' }；未指定的座位从剩余牌堆随机取。
 */
export function dealRolesForced(roleCounts, seats, forcedRoles = {}) {
  const pool = [];
  for (const key of ROLE_ORDER) {
    const n = roleCounts[key] || 0;
    for (let i = 0; i < n; i += 1) pool.push(key);
  }
  const assigned = new Map();
  for (const player of seats) {
    const wanted = forcedRoles[player.seat];
    if (!wanted) continue;
    const index = pool.indexOf(wanted);
    if (index === -1) {
      const label = ROLES[wanted]?.name || wanted;
      throw new Error(`${player.seat} 号座位要指定的身份「${label}」在本局配置里没有名额。`);
    }
    pool.splice(index, 1);
    assigned.set(player.seat, wanted);
  }
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const deck = [];
  for (const player of seats) {
    deck.push(assigned.has(player.seat) ? assigned.get(player.seat) : pool.pop());
  }
  return deck;
}

export function createGame(configInput, members, options = {}) {
  const config = normalizeConfig(configInput);
  const check = validateConfig(config);
  if (!check.ok) throw new Error(check.errors.join(' '));
  const seats = [...members].sort((a, b) => a.seat - b.seat);
  if (seats.length !== config.playerCount) throw new Error('座位人数与配置人数不一致。');
  const forced = options.forcedRoles || null;
  const deck = forced && Object.keys(forced).length ? dealRolesForced(config.roleCounts, seats, forced) : dealRoles(config.roleCounts);
  const players = seats.map((m, index) => {
    const role = deck[index];
    return {
      memberId: m.memberId,
      seat: m.seat,
      nickname: m.nickname,
      role,
      camp: ROLES[role].camp,
      alive: true,
      canVote: true,
      revealedIdiot: false,
      death: null,
      shotUsed: false,
      actionsThisGame: [],
    };
  });
  const game = {
    config,
    phase: PHASES.WAITING_ROOM,
    day: 0,
    players,
    witch: { antidote: true, poison: true },
    guard: { lastTarget: null },
    seerChecks: [],
    night: null,
    vote: null,
    speech: { order: [], index: -1 },
    sheriff: { seat: null, electionDone: false, candidates: [], votes: {}, round: 1, result: null, signups: [], responses: {} },
    lastWordsQueue: [],
    hunterQueue: [],
    interludeResume: null,
    badgePending: null,
    events: [],
    audit: [],
    eventSeq: 0,
    announceSeq: 0,
    announcement: null,
    winner: null,
    winReason: null,
    stateVersion: 0,
    startedAt: null,
    endedAt: null,
    forcedSkips: [],
  };
  return game;
}

// ---------- 通用工具 ----------

export function bySeat(game, seat) {
  return game.players.find((p) => p.seat === seat) || null;
}

export function alivePlayers(game) {
  return game.players.filter((p) => p.alive);
}

export function aliveSeats(game) {
  return alivePlayers(game).map((p) => p.seat).sort((a, b) => a - b);
}

export function aliveByRole(game, role) {
  return alivePlayers(game).filter((p) => p.role === role);
}

export function wolves(game) {
  return game.players.filter((p) => isWolfRole(p.role));
}

function sceneDay(game) {
  return Math.max(1, game.day);
}

function touch(game) {
  game.stateVersion = (game.stateVersion || 0) + 1;
}

function setPhase(game, phase) {
  game.phase = phase;
  touch(game);
}

function announce(game, text) {
  game.announceSeq = (game.announceSeq || 0) + 1;
  const item = {
    id: game.announceSeq,
    text,
    phase: game.phase,
    day: sceneDay(game),
    at: Date.now(),
  };
  game.announcement = item;
  game.announcements = game.announcements || [];
  game.announcements.push(item);
  if (game.announcements.length > 40) game.announcements.splice(0, game.announcements.length - 40);
}

export function pushEvent(game, { type, text, visibility = 'public', seat = null, targetSeat = null, meta = null }) {
  game.eventSeq += 1;
  const event = {
    id: game.eventSeq,
    at: Date.now(),
    day: sceneDay(game),
    phase: game.phase,
    type,
    visibility,
    seat,
    targetSeat,
    text,
    meta,
  };
  if (game.offline && visibility === 'public') {
    game.publicEventSeq = (game.publicEventSeq || 0) + 1;
    event.publicId = game.publicEventSeq;
  }
  game.events.push(event);
  if (game.events.length > 800) game.events.splice(0, game.events.length - 800);
  return event;
}

function publicEvent(game, text, type = 'info', extra = {}) {
  return pushEvent(game, { type, text, visibility: 'public', ...extra });
}

function judgeEvent(game, text, type = 'judge', extra = {}) {
  return pushEvent(game, { type, text, visibility: 'judge', ...extra });
}

export function writeAudit(game, { judgeMemberId = null, actingPlayerId = null, source = null, action, reason = '', before = null, after = null }) {
  game.audit.push({
    id: game.audit.length + 1,
    at: Date.now(),
    judgeMemberId,
    ...(source ? { actor_member_id: judgeMemberId, acting_player_id: actingPlayerId, source } : {}),
    action,
    reason,
    before,
    after,
  });
  touch(game);
}

function fail(message) {
  return { ok: false, error: message };
}
function done(game, payload = {}) {
  touch(game);
  return { ok: true, ...payload };
}

// ---------- 发牌与夜晚 ----------

export function startGame(game) {
  if (game.phase !== PHASES.WAITING_ROOM && game.phase !== PHASES.CONFIG_REVIEW) {
    return fail('当前阶段不能发牌。');
  }
  game.startedAt = Date.now();
  setPhase(game, PHASES.DEALING);
  publicEvent(game, '身份牌已随机发放，请每位玩家在手机上私密查看自己的身份。', 'deal');
  game.speech = { order: [], index: -1 };
  if (game.offline) announce(game, '请查看自己的身份牌，确认后将手机屏幕隐藏。');
  else startNight(game);
  return done(game);
}

export function startNight(game) {
  game.day += 1;
  game.vote = null;
  game.speech = { order: [], index: -1 };
  game.night = {
    guard: null,
    wolfVotes: {},
    witch: null,
    seer: null,
    wolfTarget: undefined,
    resolved: null,
  };
  publicEvent(game, `第 ${game.day} 夜开始，天黑请闭眼。`, 'night');
  if (game.offline) {
    setPhase(game, PHASES.NIGHT_BEGIN);
    return done(game);
  }
  const first = firstNightPhase(game);
  setPhase(game, first);
  if (first === PHASES.NIGHT_GUARD) {
    announce(game, `第 ${game.day} 夜，守卫请睁眼，选择你要守护的玩家。`);
  } else {
    enterNightPhase(game, first);
  }
  return done(game);
}

function firstNightPhase(game) {
  if (aliveByRole(game, 'guard').length) return PHASES.NIGHT_GUARD;
  if (wolves(game).some((p) => p.alive)) return PHASES.NIGHT_WEREWOLF;
  return PHASES.NIGHT_RESOLUTION;
}

function enterNightPhase(game, phase) {
  setPhase(game, phase);
  const n = game.night;
  const seat = null;
  switch (phase) {
    case PHASES.NIGHT_GUARD:
      announce(game, `第 ${game.day} 夜，守卫请睁眼，选择你要守护的玩家。`);
      break;
    case PHASES.NIGHT_WEREWOLF:
      announce(game, '狼人请睁眼，请共同选择今晚要袭击的目标。');
      break;
    case PHASES.NIGHT_WITCH: {
      const wolfTarget = game.night?.wolfTarget ?? null;
      announce(
        game,
        wolfTarget == null
          ? '女巫请睁眼。今晚没有可救援的目标。'
          : `女巫请睁眼。今晚 ${wolfTarget} 号玩家被袭击，你有一瓶解药和一瓶毒药。`,
      );
      break;
    }
    case PHASES.NIGHT_SEER:
      announce(game, '预言家请睁眼，选择你要查验的玩家。');
      break;
    case PHASES.NIGHT_RESOLUTION:
      announce(game, '所有夜间行动已记录，法官确认后结算。');
      break;
    default:
      break;
  }
  void seat;
  void n;
}

const OFFLINE_NIGHT_ORDER = [
  [PHASES.NIGHT_GUARD, 'guard'],
  [PHASES.NIGHT_WEREWOLF, 'wolf'],
  [PHASES.NIGHT_WITCH, 'witch'],
  [PHASES.NIGHT_SEER, 'seer'],
];

export function offlineNightSteps(game) {
  return OFFLINE_NIGHT_ORDER.filter(([, role]) => game.config.roleCounts[role] > 0)
    .map(([phase, role]) => ({ phase, role }));
}

function nextOfflineNightPhase(game) {
  const current = OFFLINE_NIGHT_ORDER.findIndex(([phase]) => phase === game.phase);
  return OFFLINE_NIGHT_ORDER.slice(current + 1).find(([, role]) => game.config.roleCounts[role] > 0)?.[0]
    ?? PHASES.NIGHT_RESOLUTION;
}

export function offlineNightStatus(game) {
  const role = OFFLINE_NIGHT_ORDER.find(([phase]) => phase === game.phase)?.[1];
  if (!role) return null;
  const actor = aliveByRole(game, role)[0];
  return { role, seat: actor?.seat ?? null, recorded: Boolean(game.night.offlineRecord?.[role]) };
}

export function recordOfflineNight(game, judgeMemberId, payload) {
  const state = offlineNightStatus(game);
  if (!game.offline || !state || state.seat == null) return fail('当前没有需要记录的夜间行动。');
  if (state.recorded) return fail('本环节已经记录。');
  const { role, seat } = state;
  if (role === 'wolf') return fail('请等待存活狼人在各自手机上达成一致。');
  const { action } = payload;
  const target = Number(payload.target);
  const allowed = role === 'witch' ? ['save', 'poison', 'pass'] : ['select', 'pass'];
  if (!allowed.includes(action)) return fail('请选择合法行动或放弃。');
  let result;
  if (role === 'witch' || action !== 'pass') {
    result = submitNightAction(game, seat, { action: action === 'pass' ? 'none' : action, target });
    if (!result.ok) return result;
  }
  (game.night.offlineRecord ??= {})[role] = { action, target: action === 'pass' ? null : target };
  writeAudit(game, {
    judgeMemberId,
    actingPlayerId: bySeat(game, seat).memberId,
    source: 'judge_offline',
    action: 'night-record',
    before: { phase: game.phase, recorded: false },
    after: { role, team: role === 'wolf', ...game.night.offlineRecord[role] },
  });
  return result ?? done(game);
}

export function chooseOfflineWolfTarget(game, seat, payload) {
  if (!game.offline || game.phase !== PHASES.NIGHT_WEREWOLF || payload.gameId !== game.id || payload.day !== game.day) {
    return fail('本轮狼人行动已结束，请刷新。');
  }
  const team = aliveByRole(game, 'wolf');
  if (!team.some((wolf) => wolf.seat === seat)) return fail('仅存活狼人可选刀。');
  const night = game.night;
  if (night.offlineRecord?.wolf) return fail('狼队已统一目标。');
  const target = payload.target;
  if (target !== null && (!Number.isInteger(target) || !bySeat(game, target)?.alive)) return fail('请选择存活座位或空刀。');
  night.wolfVotes[seat] = target;
  if (team.every((wolf) => night.wolfVotes[wolf.seat] === target)) {
    night.wolfTarget = target;
    (night.offlineRecord ??= {}).wolf = { action: target === null ? 'pass' : 'select', target };
  }
  judgeEvent(game, `狼人 ${seat} 号选择${target === null ? '空刀' : target + ' 号'}。`, 'night.wolf');
  return done(game);
}

function nextNightPhase(game, from) {
  switch (from) {
    case PHASES.NIGHT_GUARD:
      return PHASES.NIGHT_WEREWOLF;
    case PHASES.NIGHT_WEREWOLF:
      return aliveByRole(game, 'witch').length ? PHASES.NIGHT_WITCH : nextAfterWitch(game);
    case PHASES.NIGHT_WITCH:
      return nextAfterWitch(game);
    case PHASES.NIGHT_SEER:
      return PHASES.NIGHT_RESOLUTION;
    default:
      return PHASES.NIGHT_RESOLUTION;
  }
}

function nextAfterWitch(game) {
  return aliveByRole(game, 'seer').length ? PHASES.NIGHT_SEER : PHASES.NIGHT_RESOLUTION;
}

export function pendingActors(game) {
  const n = game.night;
  const pending = [];
  if (game.phase === PHASES.VOTING && game.vote) {
    for (const seat of game.vote.eligible) {
      if (!(seat in game.vote.ballots)) pending.push(seat);
    }
    return pending.sort((a, b) => a - b);
  }
  if (game.phase === PHASES.SHERIFF_VOTE) {
    // 规则：上警参选的玩家不能投票选警长
    const candidates = new Set(game.sheriff.candidates || []);
    for (const player of alivePlayers(game)) {
      if (player.canVote && !candidates.has(player.seat) && !(player.seat in game.sheriff.votes)) pending.push(player.seat);
    }
    return pending.sort((a, b) => a - b);
  }
  if (!n) return pending;
  switch (game.phase) {
    case PHASES.NIGHT_GUARD: {
      const guard = aliveByRole(game, 'guard')[0];
      if (guard && !n.guard) pending.push(guard.seat);
      break;
    }
    case PHASES.NIGHT_WEREWOLF: {
      for (const wolf of game.players.filter((p) => p.alive && isWolfRole(p.role))) {
        if (!(wolf.seat in n.wolfVotes)) pending.push(wolf.seat);
      }
      break;
    }
    case PHASES.NIGHT_WITCH: {
      const witch = aliveByRole(game, 'witch')[0];
      if (witch && !n.witch) pending.push(witch.seat);
      break;
    }
    case PHASES.NIGHT_SEER: {
      const seer = aliveByRole(game, 'seer')[0];
      if (seer && !n.seer) pending.push(seer.seat);
      break;
    }
    default:
      break;
  }
  return pending;
}

function registerAction(game, player, label) {
  player.actionsThisGame.push({ label, day: game.day, phase: game.phase, at: Date.now() });
}

export function submitNightAction(game, seat, payload = {}) {
  if (game.phase === PHASES.GAME_OVER) return fail('游戏已结束。');
  const player = bySeat(game, seat);
  if (!player) return fail('玩家不存在。');
  if (!player.alive) return fail('已出局的玩家不能行动。');
  const n = game.night;
  if (!n) return fail('当前不是夜晚行动阶段。');
  const target = payload.target == null ? null : Number(payload.target);

  if (game.phase === PHASES.NIGHT_GUARD && player.role === 'guard') {
    if (!target || !bySeat(game, target)?.alive) return fail('请选择一名存活玩家。');
    if (game.guard.lastTarget === target) return fail('不能连续两晚守护同一名玩家。');
    n.guard = { target, bySeat: seat };
    registerAction(game, player, `守护 ${target} 号`);
    judgeEvent(game, `守卫（${seat} 号）守护了 ${target} 号。`, 'night.guard');
    return done(game, { message: `已守护 ${target} 号玩家，等待法官推进。` });
  }

  if (game.phase === PHASES.NIGHT_WEREWOLF && isWolfRole(player.role)) {
    if (!target || !bySeat(game, target)?.alive) return fail('请选择一名存活玩家作为袭击目标。');
    n.wolfVotes[seat] = target;
    registerAction(game, player, `袭击 ${target} 号`);
    const team = game.players.filter((p) => p.alive && isWolfRole(p.role)).map((p) => p.seat);
    judgeEvent(game, `狼人 ${seat} 号选择了 ${target} 号（已提交 ${Object.keys(n.wolfVotes).length}/${team.length}）。`, 'night.wolf', {
      meta: { votes: { ...n.wolfVotes } },
    });
    return done(game, { message: `已选择 ${target} 号，可以等待队友或修改选择。` });
  }

  if (game.phase === PHASES.NIGHT_WITCH && player.role === 'witch') {
    const action = payload.action === 'save' || payload.action === 'poison' ? payload.action : 'none';
    if (action === 'none') {
      n.witch = { action: 'none', target: null, bySeat: seat };
      registerAction(game, player, '本夜不使用药剂');
      judgeEvent(game, `女巫（${seat} 号）本夜不使用药剂。`, 'night.witch');
      return done(game, { message: '已记录：本夜不使用药剂。' });
    }
    if (action === 'save') {
      if (!game.witch.antidote) return fail('解药已经用过了。');
      const wolfTarget = n.wolfTarget ?? null;
      if (!wolfTarget) return fail('今晚没有可救援的目标。');
      if (target !== wolfTarget) return fail('解药只能救回今晚被狼人袭击的目标。');
      if (target === seat && game.day > 1) return fail('第二夜起女巫不能自救。');
      n.witch = { action: 'save', target, bySeat: seat };
      registerAction(game, player, `使用解药救 ${target} 号`);
      judgeEvent(game, `女巫（${seat} 号）使用解药救回 ${target} 号。`, 'night.witch');
      return done(game, { message: `已使用解药救回 ${target} 号玩家。` });
    }
    if (action === 'poison') {
      if (!game.witch.poison) return fail('毒药已经用过了。');
      if (!target || !bySeat(game, target)?.alive) return fail('请选择一名存活玩家。');
      if (target === seat) return fail('不能对自己使用毒药。');
      n.witch = { action: 'poison', target, bySeat: seat };
      registerAction(game, player, `使用毒药毒 ${target} 号`);
      judgeEvent(game, `女巫（${seat} 号）使用毒药，目标 ${target} 号。`, 'night.witch');
      return done(game, { message: `已使用毒药，目标 ${target} 号玩家。` });
    }
    return fail('未知的药剂操作。');
  }

  if (game.phase === PHASES.NIGHT_SEER && player.role === 'seer') {
    if (!target || !bySeat(game, target)?.alive) return fail('请选择一名存活玩家。');
    if (target === seat) return fail('不能查验自己。');
    const already = game.seerChecks.find((c) => c.day === game.day);
    if (already) return fail('本夜已经查验过了。');
    const targetPlayer = bySeat(game, target);
    const isWolf = isWolfRole(targetPlayer.role);
    n.seer = { target, bySeat: seat, isWolf };
    game.seerChecks.push({ day: game.day, bySeat: seat, target, isWolf, at: Date.now() });
    registerAction(game, player, `查验 ${target} 号`);
    judgeEvent(game, `预言家（${seat} 号）查验 ${target} 号，结果为${isWolf ? '狼人' : '好人'}。`, 'night.seer');
    return done(game, { message: `${target} 号玩家是${isWolf ? '狼人' : '好人'}。`, check: { target, isWolf } });
  }

  return fail('当前阶段你没有可执行的夜间行动。');
}

function computeWolfTarget(n) {
  const counts = new Map();
  for (const target of Object.values(n.wolfVotes)) {
    counts.set(target, (counts.get(target) || 0) + 1);
  }
  if (!counts.size) return null;
  let max = 0;
  for (const c of counts.values()) max = Math.max(max, c);
  const top = [...counts.entries()].filter(([, c]) => c === max).map(([t]) => t);
  if (top.length > 1) return null; // 平票：本夜无人被袭击
  return top[0];
}

export function previewNight(game) {
  const n = game.night;
  const wolfTarget = n.wolfTarget ?? null;
  const guardTarget = n.guard?.target ?? null;
  const saveUsed = n.witch?.action === 'save' && wolfTarget != null && n.witch.target === wolfTarget;
  const poisonTarget = n.witch?.action === 'poison' ? n.witch.target : null;

  const deaths = [];
  if (wolfTarget != null) {
    const guarded = guardTarget === wolfTarget;
    if (guarded && saveUsed) deaths.push({ seat: wolfTarget, reason: 'conflict' });
    else if (!guarded && !saveUsed) deaths.push({ seat: wolfTarget, reason: 'wolf' });
  }
  if (poisonTarget != null) {
    const existing = deaths.find((d) => d.seat === poisonTarget);
    if (existing) existing.reason = 'poison';
    else deaths.push({ seat: poisonTarget, reason: 'poison' });
  }

  return { wolfTarget, guardTarget, saveUsed, poisonTarget, deaths };
}

export function resolveNight(game) {
  const n = game.night;
  if (!n) return fail('当前没有夜间行动。');
  if (n.resolved) return fail('本夜已经结算过了。');
  const draft = previewNight(game);
  const { wolfTarget, guardTarget, saveUsed, poisonTarget, deaths } = draft;
  n.resolved = { ...draft, at: Date.now() };
  if (game.offline || n.guard) game.guard.lastTarget = n.guard?.target ?? null;
  if (saveUsed) game.witch.antidote = false;
  if (poisonTarget != null) game.witch.poison = false;

  judgeEvent(
    game,
    `夜间结算：狼人目标 ${wolfTarget ?? '无'}；守卫 ${guardTarget ?? '无'}；解药 ${saveUsed ? '已使用' : '未使用'}；毒药 ${poisonTarget ?? '无'}。出局：${
      deaths.length ? deaths.map((d) => `${d.seat}号(${reasonText(d.reason)})`).join('、') : '无人'
    }。`,
    'night.resolve',
  );

  for (const death of deaths) applyDeath(game, death.seat, death.reason);
  if (game.day === 1) {
    for (const death of deaths) queueLastWords(game, death.seat, death.reason);
  }
  if (deaths.some((d) => d.reason === 'wolf' || d.reason === 'vote')) {
    for (const death of deaths) queueHunter(game, death.seat, death.reason);
  }

  setPhase(game, PHASES.NIGHT_RESOLUTION);
  touch(game);
  return done(game, { deaths });
}

function reasonText(reason) {
  switch (reason) {
    case 'wolf':
      return '狼人袭击';
    case 'poison':
      return '女巫毒药';
    case 'vote':
      return '白天放逐';
    case 'shot':
      return '猎人开枪';
    case 'conflict':
      return '守救冲突';
    case 'selfdestruct':
      return '自爆';
    default:
      return '出局';
  }
}

function applyDeath(game, seat, reason) {
  const player = bySeat(game, seat);
  if (!player || !player.alive) return;
  player.alive = false;
  player.canVote = false;
  player.death = { day: game.day, phase: game.phase, reason, at: Date.now() };
  if (game.sheriff.seat === seat) {
    game.badgePending = { deadSeat: seat, at: Date.now() };
    publicEvent(game, `警长 ${seat} 号出局，警徽需要移交或撕毁，${game.offline ? '等待法官记录现场决定' : '请出局警长在自己的手机上选择'}。`, 'badge');
  }
}

function queueLastWords(game, seat, reason) {
  if (!seat) return;
  const player = bySeat(game, seat);
  if (!player) return;
  if (player.role === 'idiot' && player.revealedIdiot && reason !== 'vote') return;
  game.lastWordsQueue.push({ seat, reason });
}

function queueHunter(game, seat, reason) {
  const player = bySeat(game, seat);
  if (!player || player.role !== 'hunter' || player.shotUsed) return;
  if (reason !== 'wolf' && reason !== 'vote') return; // 毒杀等不能开枪
  game.hunterQueue.push({ seat, reason });
}

// ---------- 胜负 ----------

export function checkWin(game) {
  const alive = alivePlayers(game);
  const wolfCount = alive.filter((p) => isWolfRole(p.role)).length;
  const goodCount = alive.length - wolfCount;
  if (wolfCount === 0) return { winner: 'good', reason: '所有狼人已出局' };
  if (game.config.winCondition === 'city') {
    if (wolfCount >= goodCount) return { winner: 'wolf', reason: '存活狼人数量已不少于存活好人（屠城）' };
  } else {
    const villagers = alive.filter((p) => p.role === 'villager').length;
    const gods = alive.filter((p) => isGod(p.role)).length;
    if (villagers === 0) return { winner: 'wolf', reason: '所有平民已出局（屠边）' };
    if (gods === 0) return { winner: 'wolf', reason: '所有神职已出局（屠边）' };
  }
  return null;
}

function checkAndEnd(game) {
  if (game.phase === PHASES.GAME_OVER) return true;
  const result = checkWin(game);
  if (!result) return false;
  if (game.offline && game.phase !== PHASES.WIN_REVIEW) {
    game.winDraft = result;
    setPhase(game, PHASES.WIN_REVIEW);
    return true;
  }
  game.winner = result.winner;
  game.winReason = result.reason;
  game.endedAt = Date.now();
  game.lastWordsQueue = [];
  game.hunterQueue = [];
  game.interludeResume = null;
  setPhase(game, PHASES.GAME_OVER);
  const text = `${result.winner === 'good' ? '好人' : '狼人'}阵营获胜！${result.reason}。`;
  publicEvent(game, text, 'gameover');
  announce(game, text);
  return true;
}

// ---------- 阶段推进 ----------

export function advance(game, opts = {}) {
  if (game.phase === PHASES.GAME_OVER) return fail('游戏已经结束。');
  const skipReason = opts.skipReason ? String(opts.skipReason).trim() : '';
  const actor = opts.actor || null;
  if (game.offline) {
    if (game.phase === PHASES.WIN_REVIEW) {
      checkAndEnd(game);
      return done(game);
    }
    if (game.phase === PHASES.NIGHT_BEGIN || offlineNightStatus(game)) {
      const action = offlineNightStatus(game);
      if (action?.seat != null && !action.recorded) return fail('请先确认记录行动，或明确选择放弃。');
      enterNightPhase(game, nextOfflineNightPhase(game));
      return done(game);
    }
    if ([PHASES.DAY_SPEECH, PHASES.PK_SPEECH, PHASES.SHERIFF_ELECTION_SPEECH].includes(game.phase)
        && game.speech.index < game.speech.order.length) {
      return fail('请先确认所有现场发言结束。');
    }
  }
  const pending = pendingActors(game);

  const requireAll = [
    PHASES.NIGHT_GUARD,
    PHASES.NIGHT_WEREWOLF,
    PHASES.NIGHT_WITCH,
    PHASES.NIGHT_SEER,
    PHASES.VOTING,
    PHASES.SHERIFF_VOTE,
  ].includes(game.phase);

  if (requireAll && pending.length && !skipReason) {
    return fail(`还有玩家未提交：${pending.join('、')} 号。如确需跳过，请填写原因并二次确认。`);
  }
  if (requireAll && pending.length && skipReason) {
    game.forcedSkips.push({ phase: game.phase, seats: pending, reason: skipReason, at: Date.now() });
    writeAudit(game, {
      judgeMemberId: actor,
      action: 'skip-pending-actions',
      reason: skipReason,
      before: { phase: game.phase, pending },
      after: { advanced: true },
    });
    judgeEvent(game, `法官跳过未提交玩家：${pending.join('、')} 号。原因：${skipReason}`, 'judge.skip');
  }

  switch (game.phase) {
    case PHASES.DEALING:
    case PHASES.NEXT_NIGHT:
      return startNight(game);

    case PHASES.NIGHT_GUARD:
      enterNightPhase(game, PHASES.NIGHT_WEREWOLF);
      return done(game);

    case PHASES.NIGHT_WEREWOLF: {
      const target = computeWolfTarget(game.night);
      game.night.wolfTarget = target;
      if (target == null && Object.keys(game.night.wolfVotes).length) {
        publicEvent(game, '狼人本夜未能达成一致，本夜无人被袭击。', 'night');
        judgeEvent(game, '狼人最高票平票，按规则本夜无人被袭击。', 'night.wolf');
      }
      const next = nextNightPhase(game, PHASES.NIGHT_WEREWOLF);
      enterNightPhase(game, next);
      return done(game);
    }

    case PHASES.NIGHT_WITCH:
      enterNightPhase(game, nextAfterWitch(game));
      return done(game);

    case PHASES.NIGHT_SEER:
      enterNightPhase(game, PHASES.NIGHT_RESOLUTION);
      return done(game);

    case PHASES.NIGHT_RESOLUTION: {
      const res = resolveNight(game);
      if (!res.ok) return res;
      if (!game.offline && checkAndEnd(game)) return done(game);
      setPhase(game, PHASES.DAY_ANNOUNCEMENT);
      game.interludeResume = 'ANNOUNCEMENT';
      const deaths = res.deaths || [];
      if (!deaths.length) {
        announce(game, `天亮了。第 ${game.day} 天，昨晚是平安夜，没有人出局。`);
        publicEvent(game, `第 ${game.day} 天：昨晚是平安夜，没有人出局。`, 'dawn');
      } else {
        const text = `天亮了。第 ${game.day} 天，昨晚出局的玩家是：${deaths.map((d) => `${d.seat} 号`).join('、')}。`;
        announce(game, text);
        publicEvent(game, text, 'dawn');
      }
      return done(game);
    }

    case PHASES.DAY_ANNOUNCEMENT:
      if (game.offline && checkAndEnd(game)) return done(game);
      settlePending(game);
      return done(game);

    case PHASES.SHERIFF_ELECTION_SIGNUP:
      startSheriffSpeech(game);
      return done(game);

    case PHASES.SHERIFF_ELECTION_SPEECH:
      // 竞选者依次发言，讲完最后一位后进入警长投票
      if (game.speech.index < game.speech.order.length - 1) nextSpeaker(game);
      else afterSheriffSpeech(game);
      return done(game);

    case PHASES.SHERIFF_ELECTION_VOTE:
      return publishSheriffVote(game, { actor, skipReason });

    case PHASES.DAY_SPEECH:
      if (game.speech.index < game.speech.order.length - 1) {
        nextSpeaker(game);
      } else {
        startVoting(game);
      }
      return done(game);

    case PHASES.PK_SPEECH:
      if (game.speech.index < game.speech.order.length - 1) {
        nextSpeaker(game);
      } else {
        startVoting(game, game.vote?.pkSeats || [], 2);
      }
      return done(game);

    case PHASES.VOTING:
      return publishVote(game, { actor, skipReason });

    case PHASES.VOTE_RESULT: {
      const result = game.vote?.result;
      if (!result) return fail('还没有可公布的投票结果。');
      if (result.tie && game.vote.round === 1) {
        startPKSpeech(game, result.topSeats);
        return done(game);
      }
      if (result.tie && game.vote.round >= 2) {
        publicEvent(game, '第二轮平票，本轮无人出局。', 'vote');
        prepareNextNight(game);
        return done(game);
      }
      if (!result.topSeats.length) {
        publicEvent(game, '本轮无人被放逐。', 'vote');
        prepareNextNight(game);
        return done(game);
      }
      exile(game, result.topSeats[0]);
      return done(game);
    }

    case PHASES.LAST_WORDS: {
      const current = game.lastWordsQueue.shift();
      if (current) publicEvent(game, `${current.seat} 号玩家遗言结束。`, 'lastwords');
      settlePending(game);
      return done(game);
    }

    case PHASES.HUNTER_ACTION: {
      const pendingHunter = game.hunterQueue[0];
      if (!pendingHunter) {
        settlePending(game);
        return done(game);
      }
      if (!skipReason) return fail('猎人尚未开枪。如确需跳过，请填写原因并二次确认。');
      const hunter = bySeat(game, pendingHunter.seat);
      if (hunter) hunter.shotUsed = true;
      writeAudit(game, {
        judgeMemberId: actor,
        action: 'skip-hunter-shot',
        reason: skipReason,
        before: { seat: pendingHunter.seat },
        after: { shot: false },
      });
      publicEvent(game, `${pendingHunter.seat} 号猎人放弃开枪。`, 'hunter');
      game.hunterQueue.shift();
      settlePending(game);
      return done(game);
    }

    default:
      return fail('当前阶段不能推进。');
  }
}

function settlePending(game) {
  if (game.phase === PHASES.GAME_OVER) return;
  const lastWords = game.lastWordsQueue[0];
  if (lastWords) {
    setPhase(game, PHASES.LAST_WORDS);
    announce(game, `请 ${lastWords.seat} 号玩家发表遗言（不限时）。`);
    return;
  }
  const hunter = game.hunterQueue[0];
  if (hunter) {
    setPhase(game, PHASES.HUNTER_ACTION);
    announce(game, `${hunter.seat} 号猎人出局，可以开枪带走一名存活玩家。`);
    return;
  }
  const resume = game.interludeResume;
  game.interludeResume = null;
  if (resume === 'ANNOUNCEMENT') afterAnnouncement(game);
  else prepareNextNight(game);
}

function prepareNextNight(game) {
  if (game.offline) setPhase(game, PHASES.NEXT_NIGHT);
  else startNight(game);
}

function afterAnnouncement(game) {
  const s = game.sheriff;
  if (game.config.sheriffEnabled && !s.electionDone && game.day === 1 && s.seat == null) {
    startSheriffSignup(game);
    return;
  }
  startDaySpeech(game);
}

// ---------- 白天发言 ----------

function speechOrderFrom(game, startSeat = null) {
  const alive = aliveSeats(game);
  if (!alive.length) return [];
  let start = startSeat ?? alive[0];
  const index = alive.indexOf(start);
  const ordered = [];
  for (let i = 0; i < alive.length; i += 1) ordered.push(alive[(index + i) % alive.length]);
  return ordered;
}

export function startDaySpeech(game, startSeat = null) {
  if (game.offline && bySeat(game, game.sheriff.seat)?.alive) {
    game.speech = { order: [], index: -1 };
    setPhase(game, PHASES.SHERIFF_DIRECTION);
    announce(game, `请 ${game.sheriff.seat} 号警长选择警左或警右开始发言。`);
    return;
  }
  beginSpeech(game, speechOrderFrom(game, startSeat));
}

export function sheriffSpeechOrder(game, side) {
  const [sheriff, ...others] = speechOrderFrom(game, game.sheriff.seat);
  if (side === 'right') others.reverse();
  return [...others, sheriff];
}

export function chooseSpeechDirection(game, seat, { side, gameId, day }) {
  if (game.phase !== PHASES.SHERIFF_DIRECTION || gameId !== game.id || day !== game.day) return fail('当前不在本轮警长定序环节。');
  if (seat !== game.sheriff.seat || !bySeat(game, seat)?.alive) return fail('请在任警长本人选择方向。');
  if (side !== 'left' && side !== 'right') return fail('请选择警左或警右。');
  const order = sheriffSpeechOrder(game, side);
  publicEvent(game, `${seat} 号警长选择警${side === 'left' ? '左' : '右'}，从 ${order[0]} 号开始发言。`, 'speech');
  beginSpeech(game, order);
  return done(game);
}

function beginSpeech(game, order) {
  game.speech = { order, index: -1 };
  setPhase(game, PHASES.DAY_SPEECH);
  announce(game, `第 ${game.day} 天自由发言开始，不限时。法官请按顺序推进发言。`);
  publicEvent(game, `进入第 ${game.day} 天自由发言（不限时）。`, 'speech');
  nextSpeaker(game);
}

export function nextSpeaker(game) {
  const order = game.speech.order;
  const speechPhases = [PHASES.DAY_SPEECH, PHASES.PK_SPEECH, PHASES.SHERIFF_ELECTION_SPEECH];
  if (!speechPhases.includes(game.phase)) return { ok: false, error: '当前不是发言阶段。' };
  if (game.speech.index >= order.length) return { ok: false, error: '本轮发言已结束，请法官开始投票。' };
  if (game.speech.index < order.length - 1) {
    game.speech.index += 1;
    const seat = order[game.speech.index];
    announce(game, `现在请 ${seat} 号玩家发言。`);
    publicEvent(game, `${seat} 号玩家开始发言。`, 'speaker', { seat });
  } else {
    game.speech.index = order.length;
    announce(game, '本轮发言已结束，请法官开始投票。');
    publicEvent(game, '本轮自由发言结束。', 'speech');
  }
  touch(game);
}

export function skipSpeaker(game, reason = '') {
  const order = game.speech.order;
  if (game.speech.index < 0) {
    nextSpeaker(game);
    return done(game);
  }
  const seat = order[game.speech.index];
  if (seat != null) {
    game.forcedSkips.push({ phase: game.phase, seats: [seat], reason, at: Date.now() });
    publicEvent(game, `${seat} 号玩家跳过发言。`, 'speaker', { seat });
  }
  nextSpeaker(game);
  return done(game);
}

// ---------- 投票 ----------

export function startVoting(game, candidates = null, round = 1) {
  const cands = candidates && candidates.length ? [...candidates].sort((a, b) => a - b) : null;
  // 规则：上 PK 的玩家本人不参与这一轮投票（否则等于给自己投票/互相抵消）。
  const eligible = alivePlayers(game)
    .filter((p) => p.canVote && !(cands && cands.includes(p.seat)))
    .map((p) => p.seat)
    .sort((a, b) => a - b);
  game.vote = {
    round,
    ballots: {},
    revealed: false,
    result: null,
    candidates: cands,
    eligible,
    pkSeats: cands ? [...cands] : [],
  };
  game.speech = { order: [], index: -1 };
  setPhase(game, PHASES.VOTING);
  const text = round >= 2 ? '请对平票玩家进行第二轮投票。' : '进入放逐投票阶段，请所有有投票权的玩家投票。';
  announce(game, text);
  publicEvent(game, text, 'voting');
  return done(game);
}

function voteCandidates(game) {
  const alive = aliveSeats(game);
  if (game.vote?.candidates && game.vote.candidates.length) {
    return game.vote.candidates.filter((s) => alive.includes(s));
  }
  return alive;
}

export function castVote(game, seat, targetSeat, opts = {}) {
  if (game.phase !== PHASES.VOTING) return fail('当前不是投票阶段。');
  const voter = bySeat(game, seat);
  if (!voter) return fail('玩家不存在。');
  if (!voter.alive) return fail('已出局的玩家不能投票。');
  if (!voter.canVote) return fail('你已经失去投票权。');
  if (game.vote.candidates && game.vote.candidates.includes(seat)) {
    return fail('你正在 PK，本轮不能投票。');
  }
  if (seat in game.vote.ballots) return fail('你已经投过票，投票不能自行修改。');
  const target = targetSeat == null ? null : Number(targetSeat);
  if (target != null) {
    if (target === seat) return fail('不能投票给自己。');
    if (!voteCandidates(game).includes(target)) return fail('该玩家不是本轮合法候选人。');
  }
  game.vote.ballots[seat] = target;
  registerAction(game, voter, target == null ? '弃票' : `投给 ${target} 号`);
  if (!game.offline) publicEvent(game, `${seat} 号玩家已投票。`, 'voted', { seat });
  return done(game, { message: target == null ? '已弃票。' : `已投给 ${target} 号玩家。` });
}

export function tallyVotes(game, ballots, candidates, weightOf) {
  const counts = new Map();
  for (const seat of candidates) counts.set(seat, 0);
  let cast = 0;
  for (const [voterSeat, target] of Object.entries(ballots)) {
    if (target == null) continue;
    if (!counts.has(target)) continue;
    cast += 1;
    counts.set(target, (counts.get(target) || 0) + weightOf(Number(voterSeat)));
  }
  let max = 0;
  for (const value of counts.values()) max = Math.max(max, value);
  const topSeats = [...counts.entries()].filter(([, v]) => v === max && v > 0).map(([seat]) => seat).sort((a, b) => a - b);
  const abstain = Object.values(ballots).filter((t) => t == null).length;
  return {
    counts: candidates.map((seat) => ({ seat, votes: counts.get(seat) || 0 })).sort((a, b) => b.votes - a.votes || a.seat - b.seat),
    topSeats,
    max,
    tie: topSeats.length > 1,
    cast,
    abstain,
    totalWeight: [...counts.values()].reduce((a, b) => a + b, 0),
  };
}

export function publishVote(game, opts = {}) {
  if (game.phase !== PHASES.VOTING) return fail('当前不是投票阶段。');
  if (game.vote.revealed) return fail('票型已经公布过了。');
  const candidates = voteCandidates(game);
  const sheriffSeat = game.sheriff.seat;
  const weightOf = (seat) => (seat === sheriffSeat ? 1.5 : 1);
  const result = tallyVotes(game, game.vote.ballots, candidates, weightOf);
  game.vote.revealed = true;
  game.vote.result = result;
  savePublishedVote(game, 'exile', game.vote, result);
  setPhase(game, PHASES.VOTE_RESULT);
  const summary = result.counts.filter((c) => c.votes > 0).map((c) => `${c.seat} 号 ${formatWeight(c.votes)} 票`).join('，');
  const text = result.cast === 0 ? '本轮无人投票。' : `投票结果：${summary}${result.abstain ? `，弃票 ${result.abstain} 票` : ''}。`;
  publicEvent(game, text, 'vote.result', { meta: { result } });
  announce(game, text);
  if (opts.skipReason && opts.skipReason !== 'publish') {
    judgeEvent(game, `法官在仍有玩家未投票的情况下公布票型。原因：${opts.skipReason}`, 'judge.skip');
  }
  return done(game, { result });
}

function formatWeight(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function startPKSpeech(game, seats) {
  const order = [...seats].sort((a, b) => a - b);
  game.vote.pkSeats = order;
  game.vote.candidates = order;
  game.speech = { order, index: -1 };
  setPhase(game, PHASES.PK_SPEECH);
  announce(game, `出现平票，${order.map((s) => `${s} 号`).join('、')}进入 PK 发言，不限时。`);
  publicEvent(game, `${order.map((s) => `${s} 号`).join('、')}进入 PK 发言。`, 'pk');
  nextSpeaker(game);
}

function exile(game, seat) {
  const player = bySeat(game, seat);
  if (!player) return;
  if (player.role === 'idiot' && !player.revealedIdiot) {
    player.revealedIdiot = true;
    player.canVote = false;
    publicEvent(game, `${seat} 号玩家翻开白痴身份牌，免于本次放逐，但永久失去投票权。`, 'idiot');
    judgeEvent(game, `${seat} 号白痴翻牌免死。`, 'idiot');
    if (checkAndEnd(game)) return;
    prepareNextNight(game);
    return;
  }
  applyDeath(game, seat, 'vote');
  publicEvent(game, `${seat} 号玩家被投票放逐出局。`, 'exile');
  queueHunter(game, seat, 'vote');
  queueLastWords(game, seat, 'vote');
  game.interludeResume = 'VOTE';
  if (checkAndEnd(game)) return;
  settlePending(game);
}

// ---------- 警长 ----------

function startSheriffSignup(game) {
  const s = game.sheriff;
  s.candidates = [];
  s.signups = [];
  s.responses = {};
  s.votes = {};
  s.round = 1;
  s.result = null;
  setPhase(game, PHASES.SHERIFF_ELECTION_SIGNUP);
  announce(game, game.offline ? '请有意竞选警长的玩家示意法官。' : '警长竞选开始。愿意竞选的玩家请在手机上报名，其余玩家等待法官推进。');
  publicEvent(game, '警长竞选报名开始。', 'sheriff');
}

export function sheriffSignup(game, seat, join = true) {
  if (game.phase !== PHASES.SHERIFF_ELECTION_SIGNUP) return fail('当前不是警长报名阶段。');
  const player = bySeat(game, seat);
  if (!player || !player.alive) return fail('只有存活玩家可以竞选警长。');
  if (!player.canVote) return fail('已失去投票权的玩家不能竞选警长。');
  const s = game.sheriff;
  if (join) {
    if (!s.candidates.includes(seat)) s.candidates.push(seat);
  } else {
    s.candidates = s.candidates.filter((x) => x !== seat);
  }
  // 记住每位玩家的表态（上警/不上警），轮到真人时流程才能判断是否全部表态完毕
  if (!s.responses) s.responses = {};
  s.responses[seat] = !!join;
  if (!s.signups.includes(seat)) s.signups.push(seat);
  s.candidates.sort((a, b) => a - b);
  touch(game);
  return done(game, { message: join ? '已报名竞选警长。' : '已取消报名。' });
}

function startSheriffSpeech(game) {
  const s = game.sheriff;
  if (!s.candidates.length) {
    s.electionDone = true;
    publicEvent(game, '无人竞选警长，本局没有警长。', 'sheriff');
    startDaySpeech(game);
    return;
  }
  game.speech = { order: [...s.candidates], index: -1 };
  setPhase(game, PHASES.SHERIFF_ELECTION_SPEECH);
  announce(game, `警长竞选发言开始，${s.candidates.map((x) => `${x} 号`).join('、')}依次发言，不限时。`);
  publicEvent(game, '警长竞选发言开始（不限时）。', 'sheriff');
  nextSpeaker(game);
}

function afterSheriffSpeech(game) {
  const s = game.sheriff;
  s.votes = {};
  s.round = 1;
  setPhase(game, PHASES.SHERIFF_ELECTION_VOTE);
  announce(game, '警长竞选发言结束，请所有有投票权的玩家投票选出警长。');
  publicEvent(game, '进入警长投票。', 'sheriff');
}

export function castSheriffVote(game, seat, targetSeat) {
  if (game.phase !== PHASES.SHERIFF_ELECTION_VOTE) return fail('当前不是警长投票阶段。');
  const voter = bySeat(game, seat);
  if (!voter || !voter.alive) return fail('只有存活玩家可以投票。');
  if (!voter.canVote) return fail('你已经失去投票权。');
  if (game.sheriff.candidates.includes(seat)) return fail('上警参选的玩家不能投票选警长。');
  if (seat in game.sheriff.votes) return fail('你已经投过票了。');
  const target = game.offline && targetSeat == null ? null : Number(targetSeat);
  if (target != null && !game.sheriff.candidates.includes(target)) return fail('只能投给本轮竞选者。');
  if (target === seat) return fail('不能投票给自己。');
  game.sheriff.votes[seat] = target;
  touch(game);
  return done(game, { message: '已提交警长选票。' });
}

export function publishSheriffVote(game, opts = {}) {
  const s = game.sheriff;
  if (game.phase !== PHASES.SHERIFF_ELECTION_VOTE) return fail('当前不是警长投票阶段。');
  const candidates = [...s.candidates];
  const result = tallyVotes(game, s.votes, candidates, () => 1);
  s.result = result;
  savePublishedVote(game, 'sheriff', s, result, s.votes);
  const summary = result.counts.filter((c) => c.votes > 0).map((c) => `${c.seat} 号 ${c.votes} 票`).join('，');
  publicEvent(game, `警长投票结果：${summary || '无有效票'}${result.abstain ? `，弃票 ${result.abstain}` : ''}。`, 'sheriff.vote', {
    meta: { result },
  });
  if (!result.tie) {
    if (!result.topSeats.length) {
      s.electionDone = true;
      publicEvent(game, '没有玩家获得有效票，本局没有警长。', 'sheriff');
      announce(game, '本局没有警长。');
      startDaySpeech(game);
      return done(game, { result });
    }
    s.seat = result.topSeats[0];
    s.electionDone = true;
    publicEvent(game, `${s.seat} 号玩家当选警长，获得警徽。`, 'sheriff');
    announce(game, `${s.seat} 号玩家当选警长。`);
    startDaySpeech(game);
    return done(game, { result, sheriff: s.seat });
  }
  // 平票
  if (s.round === 1) {
    s.round = 2;
    s.candidates = result.topSeats;
    s.votes = {};
    s.result = null;
    setPhase(game, PHASES.SHERIFF_ELECTION_VOTE);
    announce(game, `警长投票平票，${result.topSeats.map((x) => `${x} 号`).join('、')}进入第二轮投票。`);
    publicEvent(game, `警长投票平票，${result.topSeats.map((x) => `${x} 号`).join('、')}进行第二轮投票。`, 'sheriff');
    return done(game, { result, runoff: true });
  }
  s.electionDone = true;
  publicEvent(game, '警长第二轮投票仍然平票，本局没有警长。', 'sheriff');
  announce(game, '警长第二轮投票平票，本局没有警长。');
  startDaySpeech(game);
  if (opts.skipReason) judgeEvent(game, '警长投票平票处理。', 'sheriff');
  return done(game, { result });
}

export function transferBadge(game, toSeat, opts = {}) {
  const pending = game.badgePending;
  if (!pending) return fail('当前没有待处理的警徽。');
  const target = Number(toSeat);
  const targetPlayer = bySeat(game, target);
  if (!targetPlayer || !targetPlayer.alive) return fail('只能把警徽移交给存活玩家。');
  const before = { seat: game.sheriff.seat };
  game.sheriff.seat = target;
  game.badgePending = null;
  publicEvent(game, `警徽移交给 ${target} 号玩家。`, 'badge');
  writeAudit(game, {
    judgeMemberId: opts.actor,
    action: 'badge-transfer',
    reason: opts.reason || '',
    before,
    after: { seat: target },
  });
  return done(game);
}

export function destroyBadge(game, opts = {}) {
  const pending = game.badgePending;
  if (!pending) return fail('当前没有待处理的警徽。');
  const before = { seat: game.sheriff.seat };
  game.sheriff.seat = null;
  game.badgePending = null;
  publicEvent(game, '警长撕毁警徽，本局不再有警长。', 'badge');
  writeAudit(game, {
    judgeMemberId: opts.actor,
    action: 'badge-destroy',
    reason: opts.reason || '',
    before,
    after: { seat: null },
  });
  return done(game);
}

// ---------- 自爆 ----------

export function selfDestruct(game, seat) {
  if (!game.config.selfDestructEnabled) return fail('本局没有启用狼人自爆。');
  if (![PHASES.DAY_SPEECH, PHASES.PK_SPEECH].includes(game.phase)) {
    return fail('狼人只能在白天自由讨论阶段、投票开始前自爆。');
  }
  const player = bySeat(game, seat);
  if (!player || !player.alive) return fail('只有存活的狼人可以自爆。');
  if (!isWolfRole(player.role)) return fail('只有狼人可以自爆。');
  applyDeath(game, seat, 'selfdestruct');
  publicEvent(game, `${seat} 号玩家自爆，结束本轮白天讨论。`, 'boom');
  judgeEvent(game, `${seat} 号狼人自爆，身份不公开。`, 'boom');
  game.speech = { order: [], index: -1 };
  game.vote = null;
  if (checkAndEnd(game)) return done(game);
  prepareNextNight(game);
  return done(game);
}

// ---------- 猎人 ----------

export function hunterShoot(game, seat, targetSeat) {
  if (game.phase !== PHASES.HUNTER_ACTION) return fail('当前不是猎人开枪阶段。');
  const pending = game.hunterQueue[0];
  if (!pending || pending.seat !== seat) return fail('当前不是你的开枪回合。');
  const hunter = bySeat(game, seat);
  if (!hunter || hunter.shotUsed) return fail('你已经开过枪了。');
  const target = Number(targetSeat);
  const victim = bySeat(game, target);
  if (!victim || !victim.alive) return fail('请选择一名存活玩家。');
  if (target === seat) return fail('不能选择自己。');
  hunter.shotUsed = true;
  applyDeath(game, target, 'shot');
  publicEvent(game, `${seat} 号猎人开枪，${target} 号玩家出局。`, 'hunter');
  judgeEvent(game, `${seat} 号猎人开枪带走 ${target} 号。`, 'hunter');
  game.hunterQueue.shift();
  game.lastWordsQueue.push({ seat, reason: 'vote' });
  game.lastWordsQueue.push({ seat: target, reason: 'shot' });
  if (checkAndEnd(game)) return done(game, { target });
  settlePending(game);
  return done(game, { target });
}

// ---------- 复盘辅助 ----------

function savePublishedVote(game, kind, vote, result, ballots = vote.ballots) {
  (game.publishedVotes ??= []).push({
    day: game.day, kind, round: vote.round, result,
    ballots: { ...ballots },
    sheriffSeat: kind === 'exile' ? game.sheriff.seat : null,
  });
}

export function ballotId(game) {
  if (game.phase === PHASES.VOTING) return `${game.id}:exile:${game.day}:${game.vote.round}`;
  if (game.phase === PHASES.SHERIFF_VOTE) return `${game.id}:sheriff:${game.day}:${game.sheriff.round}`;
  return null;
}

export function publicEventList(game) {
  return game.events.filter((e) => e.visibility === 'public');
}

export function judgeEventList(game) {
  return game.events.slice();
}

export function gameSummary(game) {
  return {
    winner: game.winner,
    winReason: game.winReason,
    day: game.day,
    ...(game.offline ? {
      votes: game.publishedVotes ?? [],
      events: publicEventList(game).map((event) => ({ id: event.publicId, day: event.day, at: event.at, type: event.type, text: event.text, seat: event.seat })),
    } : {}),
    players: game.players.map((p) => ({
      seat: p.seat,
      nickname: p.nickname,
      role: p.role,
      camp: p.camp,
      alive: p.alive,
      death: p.death,
      canVote: p.canVote,
      revealedIdiot: p.revealedIdiot,
    })),
  };
}

export { isWolfRole, isGod, ROLES, ROLE_ORDER };
