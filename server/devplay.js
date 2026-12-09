// 本地试玩 / 开发者测试模式。
//
// 只在 `DEV_PLAY=1` 时由 server/index.js 注册路由；正式启动（npm start）默认
// 不注册任何 /api/dev/*，因此测试后门不会被带到线上。
//
// 能力：
//   - 一键建房：真人法官 + 指定人数的机器人玩家
//   - 指定身份：给指定座位分配角色（其他座位从剩余牌堆随机）
//   - 手动推进：真人法官用总控台逐阶段推进（autoJudge=false）
//   - 自动跑完：同步跑完整局（autorun），或打开自动循环（auto）
//   - 断线重连：把某个机器人标记为掉线，流程会停在它身上；恢复后继续
import * as engine from './engine.js';
import { getRoom, roomAction, setConnected, resolveSession, roomEvents } from './rooms.js';
import { createDemoRoom, demoStep, demoStatus, startLoop, stopLoop } from './demo.js';

export const DEV_PLAY = () => process.env.DEV_PLAY === '1';

const MAX_AUTORUN_STEPS = 4000;
const MAX_SYNC_STEPS = 240;

function judgeMember(room) {
  return room?.members.find((m) => m.id === room.judgeId) || null;
}

function memberTokenOk(room, token) {
  if (!room) return false;
  const member = judgeMember(room);
  if (!member) return false;
  return !!token && resolveSession(room.code, token)?.member?.id === member.id;
}

function presets() {
  return engine.PRESETS.map((p) => ({
    key: p.key,
    label: `${p.playerCount} 人 · ${p.label || p.name || ''}`.trim(),
    playerCount: p.playerCount,
    roleCounts: { ...p.roleCounts },
    winCondition: p.winCondition,
    sheriffEnabled: p.playerCount >= 9,
    selfDestructEnabled: p.playerCount >= 12,
  }));
}

function snapshot(room) {
  const game = room.game;
  if (!game) {
    return {
      code: room.code,
      status: room.status,
      phase: null,
      players: room.members.filter((m) => m.type === 'player').map((m) => ({ seat: m.seat, nickname: m.nickname, isBot: !!m.isBot, connected: m.connected !== false })),
    };
  }
  return {
    code: room.code,
    status: room.status,
    phase: game.phase,
    day: game.day,
    demo: demoStatus(room.code),
    pending: engine.pendingActors(game),
    vote: game.vote ? { round: game.vote.round, open: game.vote.open, revealed: game.vote.revealed } : null,
    winner: game.winner,
    winReason: game.winReason,
    players: game.players.map((p) => ({
      seat: p.seat,
      nickname: p.nickname,
      role: p.role,
      camp: p.camp,
      alive: p.alive,
      canVote: p.canVote,
      revealedIdiot: p.revealedIdiot,
      death: p.death,
      connected: room.members.find((m) => m.type === 'player' && m.seat === p.seat)?.connected !== false,
      isBot: !!room.members.find((m) => m.type === 'player' && m.seat === p.seat)?.isBot,
    })),
    sheriff: game.sheriff?.seat ?? null,
    audit: game.audit.slice(-40),
    events: game.events.slice(-40),
    summary: game.phase === engine.PHASES.GAME_OVER ? engine.gameSummary(game) : null,
  };
}

function parseForcedRoles(input) {
  if (!input || typeof input !== 'object') return {};
  const out = {};
  for (const [seat, role] of Object.entries(input)) {
    out[Number(seat)] = String(role);
  }
  return out;
}

export function registerDevRoutes(app) {
  app.get('/api/dev/presets', (req, res) => {
    res.json({ ok: true, presets: presets(), roles: engine.ROLE_ORDER });
  });

  // 一键创建测试房间
  app.post('/api/dev/rooms', (req, res) => {
    const { preset = '9', nicknual, nickname = '真人法官', judge = 'human', autorun = false, autoJudge = null, roles = {} } = req.body || {};
    const result = createDemoRoom({
      preset,
      nickname: nickname || '真人法官',
      judgeType: judge === 'ai' ? 'bot' : 'human',
      humanPlayer: false, // 开发者试玩房间：所有座位都由机器人担任，真人只当法官
      autoJudge: autoJudge == null ? judge === 'ai' : !!autoJudge,
      forcedRoles: parseForcedRoles(roles),
      name: '本地试玩房间',
    });
    if (!result.ok) return res.status(400).json(result);
    const room = getRoom(result.code);
    if (autorun) runSync(result.code, MAX_AUTORUN_STEPS);
    return res.json({ ok: true, code: result.code, token: result.token, member: result.member, view: snapshot(getRoom(result.code) || room) });
  });

  app.get('/api/dev/rooms/:code', (req, res) => {
    const room = getRoom(req.params.code);
    if (!room || !room.demo) return res.status(404).json({ ok: false, error: '没有这个测试房间。' });
    if (!memberTokenOk(room, req.get('x-token'))) return res.status(403).json({ ok: false, error: '无权访问这个测试房间。' });
    res.json({ ok: true, state: snapshot(room) });
  });

  // 推进一个 tick（让机器人做一步：行动/发言/投票）
  app.post('/api/dev/rooms/:code/tick', (req, res) => {
    const room = getRoom(req.params.code);
    if (!room || !room.demo) return res.status(404).json({ ok: false, error: '没有这个测试房间。' });
    if (!memberTokenOk(room, req.get('x-token'))) return res.status(403).json({ ok: false, error: '无权访问这个测试房间。' });
    const steps = Math.min(Number(req.body?.steps || 1) || 1, MAX_SYNC_STEPS);
    for (let i = 0; i < steps; i += 1) demoStep(room.code);
    res.json({ ok: true, state: snapshot(room) });
  });

  // 同步跑完整局（测试用）：一直 tick 到结束
  app.post('/api/dev/rooms/:code/autorun', (req, res) => {
    const room = getRoom(req.params.code);
    if (!room || !room.demo) return res.status(404).json({ ok: false, error: '没有这个测试房间。' });
    if (!memberTokenOk(room, req.get('x-token'))) return res.status(403).json({ ok: false, error: '无权访问这个测试房间。' });
    const steps = runSync(room.code, Math.min(Number(req.body?.maxSteps || MAX_AUTORUN_STEPS) || MAX_AUTORUN_STEPS, MAX_AUTORUN_STEPS));
    res.json({ ok: true, steps, state: snapshot(getRoom(room.code) || room) });
  });
  // 自动循环：后台每个 tick 自动推进（相当于 AI 法官接管）
  app.post('/api/dev/rooms/:code/auto', (req, res) => {
    const room = getRoom(req.params.code);
    if (!room || !room.demo) return res.status(404).json({ ok: false, error: '没有这个测试房间。' });
    if (!memberTokenOk(room, req.get('x-token'))) return res.status(403).json({ ok: false, error: '无权访问这个测试房间。' });
    const on = !!req.body?.on;
    room.demo.autoJudge = on;
    if (on) startLoop(room.code);
    else stopLoop(room.code);
    res.json({ ok: true, autoJudge: on, state: snapshot(room) });
  });

  // 真人法官推进阶段（等价于总控台上的按钮，方便脚本化测试）
  app.post('/api/dev/rooms/:code/advance', (req, res) => {
    const room = getRoom(req.params.code);
    if (!room || !room.demo) return res.status(404).json({ ok: false, error: '没有这个测试房间。' });
    const session = resolveSession(room.code, req.get('x-token'));
    if (!session || session.member.id !== room.judgeId) return res.status(403).json({ ok: false, error: '只有法官可以推进流程。' });
    const member = session.member;
    const type = req.body?.type || 'advance';
    const payload = req.body?.payload || {};
    const result = roomAction(room, member, type, payload);
    res.json({ ...result, state: snapshot(room) });
  });

  // 模拟断线 / 重连
  app.post('/api/dev/rooms/:code/connection', (req, res) => {
    const room = getRoom(req.params.code);
    if (!room || !room.demo) return res.status(404).json({ ok: false, error: '没有这个测试房间。' });
    if (!memberTokenOk(room, req.get('x-token'))) return res.status(403).json({ ok: false, error: '无权访问这个测试房间。' });
    const seat = Number(req.body?.seat);
    const member = room.members.find((m) => m.type === 'player' && m.seat === seat);
    if (!member) return res.status(400).json({ ok: false, error: '没有这个座位。' });
    const connected = req.body?.connected !== false;
    setConnected(room, member.id, connected);
    roomEvents.emit('room', room.code);
    res.json({ ok: true, connected, state: snapshot(room) });
  });

  app.delete('/api/dev/rooms/:code', (req, res) => {
    const room = getRoom(req.params.code);
    if (!room || !room.demo) return res.status(404).json({ ok: false, error: '没有这个测试房间。' });
    const session = resolveSession(room.code, req.get('x-token'));
    if (!session) return res.status(403).json({ ok: false, error: '无权访问这个测试房间。' });
    stopLoop(room.code);
    roomAction(room, session.member, 'delete');
    res.json({ ok: true });
  });
}

// 同步跑局：每一步让机器人做一个动作（autorun 时连法官推进也由脚本代劳）
function runSync(code, maxSteps, { forceJudge = true } = {}) {
  const first = getRoom(code);
  if (!first || !first.demo) return 0;
  const previous = first.demo.autoJudge;
  if (forceJudge) first.demo.autoJudge = true;
  let steps = 0;
  try {
    while (steps < maxSteps) {
      const room = getRoom(code);
      if (!room || !room.game) break;
      const game = room.game;
      if (game.phase === engine.PHASES.GAME_OVER) break;
      const before = stamp(room);
      demoStep(code);
      steps += 1;
      const after = getRoom(code);
      if (!after || !after.game) break;
      // 状态完全没有变化说明流程停在等真人（断线玩家）的地方，避免空转
      if (stamp(after) === before) break;
    }
  } finally {
    const last = getRoom(code);
    if (last && last.demo) last.demo.autoJudge = previous;
  }
  return steps;
}

// 用阶段 + 事件序号 + 审计条数判断“这一 tick 有没有真的做事”，
// 单纯的 stateVersion 在报名等不推进阶段的动作里不会变化。
// 警徽倒计时（badgeTick）也是真实推进，必须算进活动量，否则会被误判为卡死。
function stamp(room) {
  const game = room.game;
  return [
    game.phase,
    game.day,
    game.stateVersion,
    game.eventSeq,
    game.audit.length,
    game.speech?.index ?? -1,
    Object.keys(game.sheriff?.responses || {}).length,
    Object.keys(game.night?.wolfVotes || {}).length,
    game.badgePending ? 1 : 0,
    room.demo?.badgeTick ?? 0,
    room.demo?.tick ?? 0,
  ].join('#');
}

export { snapshot, runSync };
