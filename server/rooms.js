// 房间管理：成员、权限、座位、会话、动作分发、持久化。
import { EventEmitter } from 'node:events';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import * as engine from './engine.js';
import { buildRoomView, buildRules, roleLibrary } from './views.js';
import { saveRoom, loadRooms, removeRoom, recordResult } from './store.js';

export const roomEvents = new EventEmitter();
roomEvents.setMaxListeners(50);

const SPEECH_PHASES = [engine.PHASES.DAY_SPEECH, engine.PHASES.PK_SPEECH, engine.PHASES.SHERIFF_ELECTION_SPEECH];

const rooms = new Map();
const CODE_TTL = 1000 * 60 * 60 * 12;
const MAX_NICK = 12;
const OFFLINE_ONSITE_ACTIONS = new Set(['night', 'night.record', 'sheriff.signup', 'hunter.shoot', 'hunter.pass', 'badge.transfer', 'badge.destroy', 'selfdestruct']);

function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

function newToken() {
  return randomBytes(24).toString('hex');
}

function newMemberId() {
  return randomBytes(8).toString('hex');
}

function cleanNickname(raw) {
  const text = String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!text) return '';
  return [...text].slice(0, MAX_NICK).join('');
}

function newCode() {
  for (let i = 0; i < 200; i += 1) {
    const code = String(randomInt(100000, 1000000));
    if (!rooms.has(code)) return code;
  }
  throw new Error('房间号生成失败，请重试。');
}

function touchRoom(room) {
  room.updatedAt = Date.now();
  saveRoom(room);
  roomEvents.emit('room', room.code);
}

function publicRoom(room) {
  return room;
}

export function getRoom(code) {
  return rooms.get(String(code || '')) || null;
}

export function resolveSession(code, token) {
  const room = getRoom(code);
  if (!room || !token) return null;
  const h = hashToken(token);
  const member = room.members.find((m) => m.tokenHash === h);
  if (!member) return null;
  return { room, member };
}

function freeSeat(room) {
  const used = new Set(room.members.filter((m) => m.type === 'player').map((m) => m.seat));
  for (let seat = 1; seat <= room.config.playerCount; seat += 1) {
    if (!used.has(seat)) return seat;
  }
  return null;
}

export function createRoom({ name, nickname, asJudge = true, config, flow = 'legacy' }) {
  const check = engine.validateConfig(config);
  if (!check.ok) return { ok: false, error: check.errors.join(' ') };
  const nick = cleanNickname(nickname);
  if (!nick) return { ok: false, error: '请填写昵称。' };
  const code = newCode();
  const token = newToken();
  const member = {
    id: newMemberId(),
    nickname: nick,
    type: asJudge ? 'judge' : 'player',
    seat: null,
    tokenHash: hashToken(token),
    connected: true,
    ready: false,
    joinedAt: Date.now(),
  };
  const room = {
    code,
    name: String(name || '').trim().slice(0, 20) || `${nick} 的房间`,
    ownerId: member.id,
    judgeId: asJudge ? member.id : null,
    status: 'lobby',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    config: { ...check.config, ...(flow === 'offline-v3' ? { ruleVersion: 'V3.0' } : {}) },
    flow,
    members: [member],
    game: null,
  };
  if (!asJudge) member.seat = freeSeat(room);
  rooms.set(code, room);
  touchRoom(room);
  return { ok: true, code, token, member, room: publicRoom(room) };
}

export function joinRoom(code, { nickname, type = 'player', token, judgeInvite }) {
  const room = getRoom(code);
  if (!room) return { ok: false, error: '房间不存在或已结束。' };
  if (room.status !== 'lobby') {
    if (type === 'judge') return { ok: false, error: '游戏已经开始，不能再加入法官。' };
    return { ok: false, error: '游戏已经开始，无法中途加入。' };
  }
  const nick = cleanNickname(nickname);
  if (!nick) return { ok: false, error: '请填写昵称。' };
  if (type === 'judge') {
    if (room.judgeId) return { ok: false, error: '该房间已经有法官了。' };
    if (room.flow === 'offline-v3') {
      if (resolveSession(code, token)?.member.type === 'player') return { ok: false, error: '已入座玩家不能兼任真人法官。' };
      if (!judgeInvite || hashToken(judgeInvite) !== room.judgeInviteHash) {
        return { ok: false, error: '担任法官需要房主提供的一次性邀请码。' };
      }
    }
    delete room.judgeInviteHash;
    const raw = room.flow === 'offline-v3' ? newToken() : token || newToken();
    const member = {
      id: newMemberId(),
      nickname: nick,
      type: 'judge',
      seat: null,
      tokenHash: hashToken(raw),
      connected: true,
      ready: true,
      joinedAt: Date.now(),
    };
    room.members.push(member);
    room.judgeId = member.id;
    touchRoom(room);
    return { ok: true, token: raw, member, room: publicRoom(room) };
  }
  const seat = freeSeat(room);
  if (seat == null) return { ok: false, error: `房间已满（${room.config.playerCount} 人）。` };
  const rawToken = room.flow === 'offline-v3' ? newToken() : token || newToken();
  const member = {
    id: newMemberId(),
    nickname: nick,
    type: 'player',
    seat,
    tokenHash: hashToken(rawToken),
    connected: true,
    ready: false,
    joinedAt: Date.now(),
  };
  room.members.push(member);
  touchRoom(room);
  return { ok: true, token: rawToken, member, room: publicRoom(room) };
}

export function setConnected(room, memberId, connected) {
  const member = room.members.find((m) => m.id === memberId);
  if (!member) return;
  if (member.connected === connected) return;
  member.connected = connected;
  touchRoom(room);
}

export function leaveRoom(room, memberId) {
  const member = room.members.find((m) => m.id === memberId);
  if (!member) return { ok: true };
  if (room.status === 'playing') {
    member.connected = false;
    touchRoom(room);
    return { ok: false, error: '游戏进行中不能退出房间，断线后可用同一浏览器重连。' };
  }
  room.members = room.members.filter((m) => m.id !== memberId);
  if (room.judgeId === memberId) {
    room.judgeId = null;
    room.audioOwner = null;
  }
  if (room.ownerId === memberId) {
    const next = room.members[0];
    room.ownerId = next ? next.id : null;
  }
  if (!room.members.length) {
    rooms.delete(room.code);
    removeRoom(room.code);
    roomEvents.emit('room-deleted', room.code);
    return { ok: true, empty: true };
  }
  touchRoom(room);
  return { ok: true };
}

function requireRole(room, member, roles) {
  if (!roles.includes(member.type)) return { ok: false, error: '你没有执行该操作的权限。' };
  return { ok: true };
}

export function updateConfig(room, member, config) {
  if (room.status !== 'lobby') return { ok: false, error: '游戏开始后不能修改配置。' };
  if (![room.ownerId, room.judgeId].includes(member.id)) return { ok: false, error: '只有房主或法官可以修改配置。' };
  const check = engine.validateConfig(config);
  if (!check.ok) return { ok: false, error: check.errors.join(' ') };
  const players = room.members.filter((m) => m.type === 'player');
  if (players.length > check.config.playerCount) {
    return { ok: false, error: `当前已有 ${players.length} 名玩家，不能把人数改到更少。` };
  }
  room.config = { ...check.config, ...(room.flow === 'offline-v3' ? { ruleVersion: 'V3.0' } : {}) };
  const used = new Set();
  for (const p of players.sort((a, b) => a.seat - b.seat)) {
    if (p.seat == null || p.seat > check.config.playerCount || used.has(p.seat)) {
      let seat = 1;
      while (used.has(seat)) seat += 1;
      p.seat = seat;
    }
    used.add(p.seat);
  }
  touchRoom(room);
  return { ok: true };
}

export function judgeStart(room, member, options = {}) {
  if (room.status === 'playing') return { ok: false, error: '游戏已经开始了。' };
  if (![room.ownerId, room.judgeId].includes(member.id)) return { ok: false, error: '只有房主或法官可以开始游戏。' };
  if (!room.judgeId) return { ok: false, error: '还没有法官。请先由一位不参与游戏的玩家担任法官。' };
  if (room.flow === 'offline-v3' && member.id !== room.judgeId) return { ok: false, error: '由真人法官确认发牌。' };
  const players = room.members.filter((m) => m.type === 'player' && m.seat != null);
  if (players.length !== room.config.playerCount) {
    return { ok: false, error: `已入座 ${players.length} 人，需要 ${room.config.playerCount} 人才能开始。` };
  }
  const seats = players.map((m) => ({ memberId: m.id, seat: m.seat, nickname: m.nickname }));
  let game;
  try {
    game = engine.createGame(room.config, seats, { forcedRoles: options.forcedRoles });
  } catch (err) {
    return { ok: false, error: err.message };
  }
  game.offline = room.flow === 'offline-v3';
  if (game.offline) {
    game.id = newMemberId();
    game.config.ruleVersion = 'V3.0';
  }
  room.game = game;
  room.status = 'playing';
  engine.startGame(game);
  touchRoom(room);
  return { ok: true };
}

function endIfNeeded(room) {
  if (room.game?.phase !== engine.PHASES.GAME_OVER) return;
  room.status = 'over';
  if (!room.game.recorded) {
    room.game.recorded = true;
    recordResult({
      code: room.code,
      roomName: room.name,
      winner: room.game.winner,
      reason: room.game.winReason,
      summary: JSON.stringify(engine.gameSummary(room.game)),
      playerCount: room.config.playerCount,
      days: room.game.day,
      demo: !!room.demo,
      preset: room.config.mode,
    });
  }
}

function playerSeat(member) {
  return member.type === 'player' ? member.seat : null;
}

export function roomAction(room, member, type, payload = {}) {
  const game = room.game;
  if (type === 'audio.claim') {
    if (room.flow !== 'offline-v3' || member.type !== 'judge' || room.judgeId !== member.id) {
      return { ok: false, error: '只有本房间的真人法官设备可以接管公共声音。' };
    }
    const deviceId = String(payload.deviceId || '').trim().slice(0, 64);
    if (!deviceId) return { ok: false, error: '缺少设备标识。' };
    const label = cleanNickname(payload.label || '法官设备') || '法官设备';
    room.audioOwner = { deviceId, label, claimedAt: Date.now() };
    touchRoom(room);
    return { ok: true, audioOwner: room.audioOwner };
  }
  if (type === 'audio.release') {
    if (room.flow !== 'offline-v3' || member.type !== 'judge' || room.judgeId !== member.id) {
      return { ok: false, error: '只有本房间的真人法官设备可以释放公共声音。' };
    }
    const deviceId = String(payload.deviceId || '').trim().slice(0, 64);
    if (room.audioOwner && (!deviceId || room.audioOwner.deviceId === deviceId)) {
      room.audioOwner = null;
      touchRoom(room);
    }
    return { ok: true, audioOwner: room.audioOwner ?? null };
  }
  if (type === 'judge.invite') {
    if (room.flow !== 'offline-v3' || room.ownerId !== member.id || room.status !== 'lobby' || room.judgeId) {
      return { ok: false, error: '只有无现任法官的大厅房主可以邀请法官。' };
    }
    const invite = newToken().slice(0, 12);
    room.judgeInviteHash = hashToken(invite);
    touchRoom(room);
    return { ok: true, invite, message: `法官邀请码：${invite}` };
  }
  if (type === 'kick') {
    if (room.judgeId !== member.id) return { ok: false, error: '只有法官可以移出玩家。' };
    if (room.status !== 'lobby') return { ok: false, error: '只能在开局前移出玩家。' };
    const target = room.members.find((m) => m.id === payload.memberId);
    if (target?.type !== 'player' || target.ready) return { ok: false, error: '请选择仍在房间内、尚未准备的玩家。' };
    return leaveRoom(room, target.id);
  }
  if (type === 'ready') {
    member.ready = !member.ready;
    touchRoom(room);
    return { ok: true };
  }
  if (type === 'nickname') {
    const nick = cleanNickname(payload.nickname);
    if (!nick) return { ok: false, error: '昵称不能为空。' };
    member.nickname = nick;
    touchRoom(room);
    return { ok: true };
  }
  if (type === 'config') return { ...updateConfig(room, member, payload.config), broadcast: true };
  if (type === 'start') {
    const res = judgeStart(room, member);
    if (res.ok) touchRoom(room);
    return res;
  }
  if (type === 'reset') {
    if (game?.offline && room.status !== 'over') return { ok: false, error: '请先结束本局。' };
    if (room.status === 'lobby') return { ok: false, error: '游戏还没有开始。' };
    if (![room.ownerId, room.judgeId].includes(member.id)) return { ok: false, error: '只有房主或法官可以重开。' };
    room.status = 'lobby';
    room.game = null;
    for (const m of room.members) m.ready = false;
    touchRoom(room);
    return { ok: true };
  }
  if (type === 'delete') {
    if (game?.offline && room.status === 'playing') return { ok: false, error: '请由法官先结束本局。' };
    if (room.ownerId !== member.id) return { ok: false, error: '只有房主可以解散房间。' };
    rooms.delete(room.code);
    removeRoom(room.code);
    roomEvents.emit('room-deleted', room.code);
    return { ok: true, deleted: true };
  }
  if (type === 'rules') return { ok: true, rules: buildRules(room.config, room.flow) };
  if (type === 'roles') return { ok: true, roles: roleLibrary() };

  if (!game) return { ok: false, error: '游戏还没有开始。' };

  const isJudge = member.type === 'judge' && room.judgeId === member.id;
  const seat = playerSeat(member);

  if (game.offline) {
    if (room.status !== 'playing') return { ok: false, error: '本局已结束。' };
    if (isJudge && (payload.gameId !== game.id || payload.version !== game.stateVersion)) {
      return { ok: false, error: '状态已更新，请核对当前环节后重试。' };
    }
    if (OFFLINE_ONSITE_ACTIONS.has(type) && !isJudge) {
      return { ok: false, error: '现场行动由真人法官记录。' };
    }
    if (['vote', 'sheriff.vote'].includes(type) && payload.ballotId !== engine.ballotId(game)) {
      return { ok: false, error: '投票轮次已变化，请重新选择。' };
    }
    if (type === 'night') return { ok: false, error: '请使用法官的现场记录。' };
    if (type === 'night.record') {
      const res = engine.recordOfflineNight(game, member.id, payload);
      if (res.ok) touchRoom(room);
      return res;
    }
  }

  if (type === 'badge.transfer' || type === 'badge.destroy') {
    if (room.status !== 'playing' || !game.badgePending || (game.offline ? !isJudge : seat !== game.badgePending.deadSeat)) {
      return { ok: false, error: '只有当前待处理警徽的出局警长可以操作。' };
    }
    const actor = { actor: member.id, reason: game.offline ? '法官代录出局警长的决定' : '出局警长本人处理警徽' };
    const result = type === 'badge.transfer'
      ? engine.transferBadge(game, payload.seat, actor)
      : engine.destroyBadge(game, actor);
    if (result.ok) touchRoom(room);
    return result;
  }
  if (game.badgePending && !['game.end', 'demo.pause', 'demo.speed'].includes(type)) {
    return { ok: false, error: game.offline ? '请法官先记录警徽决定。' : '请等待出局警长处理警徽。' };
  }

  switch (type) {
    case 'wolf.choose': {
      const res = engine.chooseOfflineWolfTarget(game, seat, payload);
      if (res.ok) touchRoom(room);
      return res;
    }
    case 'sheriff.direction': {
      const res = engine.chooseSpeechDirection(game, seat, payload);
      if (res.ok) touchRoom(room);
      return res;
    }
    case 'advance': {
      if (!isJudge) return { ok: false, error: '只有法官可以推进流程。' };
      const skipReason = payload.skipReason ? String(payload.skipReason).slice(0, 60) : '';
      const res = engine.advance(game, { skipReason, actor: member.id });
      if (res.ok) endIfNeeded(room), touchRoom(room);
      return res;
    }
    case 'night': {
      if (isJudge) return { ok: false, error: '夜间行动只能由对应玩家本人提交。' };
      if (seat == null) return { ok: false, error: '你不是玩家。' };
      const res = engine.submitNightAction(game, seat, payload);
      if (res.ok) touchRoom(room);
      return res;
    }
    case 'vote': {
      if (isJudge) return { ok: false, error: '法官不参与投票。' };
      if (seat == null) return { ok: false, error: '你不是玩家。' };
      const res = engine.castVote(game, seat, payload.target ?? null);
      if (res.ok) touchRoom(room);
      return res;
    }
    case 'vote.start': {
      if (!isJudge) return { ok: false, error: '只有法官可以发起投票。' };
      if (game.offline) return { ok: false, error: '请在对应发言环节结束后确认开启投票。' };
      const res = engine.startVoting(game);
      if (res.ok) touchRoom(room);
      return res;
    }
    case 'sheriff.signup': {
      if (isJudge !== !!game.offline) return { ok: false, error: '当前入口不能处理警长报名。' };
      const res = engine.sheriffSignup(game, game.offline ? Number(payload.seat) : seat, payload.join !== false);
      if (res.ok) touchRoom(room);
      return res;
    }
    case 'sheriff.vote': {
      if (isJudge) return { ok: false, error: '法官不参与投票。' };
      const res = engine.castSheriffVote(game, seat, payload.target);
      if (res.ok) touchRoom(room);
      return res;
    }
    case 'selfdestruct': {
      const actingSeat = game.offline ? Number(payload.seat) : seat;
      if (actingSeat == null) return { ok: false, error: '你不是玩家。' };
      const res = engine.selfDestruct(game, actingSeat);
      if (res.ok && game.offline) engine.writeAudit(game, { judgeMemberId: member.id, action: 'self-destruct', after: { seat: actingSeat } });
      if (res.ok) endIfNeeded(room), touchRoom(room);
      return res;
    }
    case 'hunter.shoot': {
      const actingSeat = game.offline ? game.hunterQueue[0]?.seat : seat;
      if (actingSeat == null) return { ok: false, error: '没有待处理的猎人。' };
      const res = engine.hunterShoot(game, actingSeat, payload.target);
      if (res.ok && game.offline) engine.writeAudit(game, { judgeMemberId: member.id, action: 'hunter-shot', after: { seat: actingSeat, target: Number(payload.target) } });
      if (res.ok) endIfNeeded(room), touchRoom(room);
      return res;
    }
    case 'hunter.pass': {
      if (game.phase !== engine.PHASES.HUNTER_ACTION || (!game.offline && (seat == null || game.hunterQueue[0]?.seat !== seat))) {
        return { ok: false, error: '当前没有可操作的猎人回合。' };
      }
      const res = engine.advance(game, { skipReason: '猎人放弃开枪', actor: member.id });
      if (res.ok) endIfNeeded(room), touchRoom(room);
      return res;
    }
    case 'speech.next': {
      if (!isJudge) return { ok: false, error: '只有法官可以推进发言。' };
      if (!SPEECH_PHASES.includes(game.phase)) return { ok: false, error: '当前不是发言阶段。' };
      // 发言顺序走完时，下一位＝进入下一环节（自由发言→投票、PK→第二轮投票、竞选→警长投票）
      if (game.speech.index >= game.speech.order.length) {
        if (game.offline) return { ok: false, error: '请单独确认开启投票。' };
        const res = engine.advance(game, { actor: member.id });
        if (res.ok) endIfNeeded(room), touchRoom(room);
        return res;
      }
      engine.nextSpeaker(game);
      touchRoom(room);
      return { ok: true };
    }
    case 'speech.done': {
      if (!room.demo) return { ok: false, error: '线下局由真人法官确认发言结束。' };
      // 真人玩家说完了：只有当前发言者（或当前遗言者）能结束自己的发言
      if (isJudge) return { ok: false, error: '法官请用「下一位发言」。' };
      if (seat == null) return { ok: false, error: '你不是玩家。' };
      if (SPEECH_PHASES.includes(game.phase)) {
        const current = game.speech?.order?.[game.speech?.index ?? -1];
        if (current !== seat) return { ok: false, error: '还没轮到你发言。' };
      } else if (game.phase === engine.PHASES.LAST_WORDS) {
        const current = game.lastWordsQueue[0]?.seat;
        if (current !== seat) return { ok: false, error: '现在不是你的遗言时间。' };
      } else {
        return { ok: false, error: '当前不是发言阶段。' };
      }
      engine.writeAudit(game, { action: 'speech-done', reason: `${seat} 号玩家示意发言结束` });
      const res = engine.advance(game, { actor: member.id });
      if (res.ok) endIfNeeded(room), touchRoom(room);
      return res;
    }
    case 'speech.skip': {
      if (!isJudge) return { ok: false, error: '只有法官可以跳过发言。' };
      if (!SPEECH_PHASES.includes(game.phase)) return { ok: false, error: '当前不是发言阶段。' };
      engine.skipSpeaker(game, '法官跳过发言');
      touchRoom(room);
      return { ok: true };
    }
    case 'speech.reverse': {
      if (game.offline) return { ok: false, error: '本轮发言方向由警长在发言前确定。' };
      if (!isJudge) return { ok: false, error: '只有法官可以调整发言方向。' };
      if (!SPEECH_PHASES.includes(game.phase)) return { ok: false, error: '当前不是发言阶段。' };
      if (!game.sheriff.seat) return { ok: false, error: '本局没有警长，不能调整发言方向。' };
      const idx = game.speech.index;
      const rest = game.speech.order.slice(idx + 1).reverse();
      game.speech.order = game.speech.order.slice(0, idx + 1).concat(rest);
      engine.writeAudit(game, { judgeMemberId: member.id, action: 'speech-direction', reason: '警长指定发言方向' });
      touchRoom(room);
      return { ok: true };
    }
    case 'game.end': {
      if (!isJudge) return { ok: false, error: '只有法官可以结束游戏。' };
      const reason = String(payload.reason || '法官结束本局').slice(0, 60);
      game.winner = payload.winner === 'good' || payload.winner === 'wolf' ? payload.winner : null;
      game.winReason = reason;
      game.endedAt = Date.now();
      game.phase = engine.PHASES.GAME_OVER;
      game.lastWordsQueue = [];
      game.hunterQueue = [];
      engine.pushEvent(game, { type: 'gameover', text: `法官结束本局：${reason}。`, visibility: 'public' });
      engine.writeAudit(game, { judgeMemberId: member.id, action: 'game-end', reason, after: { winner: game.winner } });
      endIfNeeded(room);
      touchRoom(room);
      return { ok: true };
    }
    case 'demo.pause': {
      if (!room.demo) return { ok: false, error: '这不是单人体验局。' };
      room.demo.paused = !!payload.paused;
      engine.writeAudit(game, { action: 'demo-pause', reason: room.demo.paused ? '暂停 AI 推进' : '恢复 AI 推进' });
      roomEvents.emit('room', room.code);
      return { ok: true, paused: room.demo.paused };
    }
    case 'demo.speed': {
      if (!room.demo) return { ok: false, error: '这不是单人体验局。' };
      room.demo.fast = !!payload.fast;
      roomEvents.emit('room', room.code);
      return { ok: true, fast: room.demo.fast };
    }
    default:
      return { ok: false, error: `未知操作：${type}` };
  }
}

export function roomView(room, member) {
  return buildRoomView(room, member);
}

export function restoreRooms() {
  const saved = loadRooms();
  const now = Date.now();
  for (const room of saved) {
    if (!room?.code) continue;
    if (room.demo) {
      // 单人体验局不跨进程恢复：没有真人在里面，恢复只会留下空转的房间
      removeRoom(room.code);
      continue;
    }
    if (now - (room.updatedAt || room.createdAt || 0) > CODE_TTL) {
      removeRoom(room.code);
      continue;
    }
    for (const m of room.members || []) m.connected = false;
    rooms.set(room.code, room);
  }
  return rooms.size;
}

export function allRooms() {
  return [...rooms.values()];
}
