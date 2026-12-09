// HTTP + WebSocket 服务：REST 负责进入房间/动作，WS 负责实时状态推送。
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import {
  allRooms,
  createRoom,
  getRoom,
  joinRoom,
  leaveRoom,
  resolveSession,
  restoreRooms,
  roomAction,
  roomEvents,
  roomView,
  setConnected,
} from './rooms.js';
import { buildRules, roleLibrary } from './views.js';
import { closeStore, getResult, listResults, stats } from './store.js';
import { createDemoRoom, createJudgeDemoRoom, setDemoPaused } from './demo.js';
import { registerDevRoutes } from './devplay.js';

const PORT = Number(process.env.PORT || 8790);
const DEV_PLAY = process.env.DEV_PLAY === '1';
const app = express();
app.use(express.json({ limit: '64kb' }));

function authed(req) {
  const token = req.get('x-token') || req.body?.token || req.query.token;
  const code = req.params.code;
  return resolveSession(code, token);
}

function fail(res, status, error) {
  res.status(status).json({ ok: false, error });
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, time: Date.now(), rooms: allRooms().length, devPlay: DEV_PLAY });
});

app.get('/api/roles', (req, res) => {
  res.json({ ok: true, roles: roleLibrary() });
});

// 战绩与统计（SQLite）
app.get('/api/results', (req, res) => {
  res.json({ ok: true, results: listResults(req.query.limit || 20) });
});

app.get('/api/results/:id', (req, res) => {
  const row = getResult(req.params.id);
  if (!row) return fail(res, 404, '战绩不存在。');
  res.json({ ok: true, result: row });
});

app.get('/api/stats', (req, res) => {
  res.json({ ok: true, stats: stats() });
});

// 真人法官体验局：用户作为 V3.0 真人法官主持，模拟玩家补座并配合手机投票
app.post('/api/demo/judge', (req, res) => {
  const { nickname, preset } = req.body || {};
  const result = createJudgeDemoRoom({ nickname: String(nickname || '法官').slice(0, 12), preset: preset || '6' });
  if (!result.ok) return fail(res, 400, result.error);
  const session = resolveSession(result.code, result.token);
  res.json({
    ok: true,
    code: result.code,
    token: result.token,
    view: session ? roomView(session.room, session.member) : null,
  });
});

// 单人体验局：一个真人 + AI 玩家 + AI 法官
app.post('/api/demo', (req, res) => {
  const { nickname, preset } = req.body || {};
  const result = createDemoRoom({ nickname: String(nickname || '我').slice(0, 12), preset: preset || '9' });
  if (!result.ok) return fail(res, 400, result.error);
  const session = resolveSession(result.code, result.token);
  res.json({
    ok: true,
    code: result.code,
    token: result.token,
    view: session ? roomView(session.room, session.member) : null,
  });
});

app.post('/api/rooms/:code/demo', (req, res) => {
  const session = authed(req);
  if (!session) return fail(res, 401, '登录状态失效，请重新进入房间。');
  if (!session.room.demo) return fail(res, 400, '这不是单人体验局。');
  const result = setDemoPaused(req.params.code, !!(req.body || {}).paused);
  res.json(result);
});

app.get('/api/rooms/:code', (req, res) => {
  const session = authed(req);
  if (!session) return fail(res, 404, '房间不存在，或你的登录状态已失效。');
  res.json({ ok: true, view: roomView(session.room, session.member) });
});

app.get('/api/rooms/:code/rules', (req, res) => {
  const room = getRoom(req.params.code);
  if (!room) return fail(res, 404, '房间不存在。');
  res.json({ ok: true, rules: buildRules(room.config, room.flow) });
});

app.post('/api/rooms', (req, res) => {
  const { name, nickname, asJudge, config } = req.body || {};
  const result = createRoom({ name, nickname, asJudge: asJudge !== false, config, flow: 'offline-v3' });
  if (!result.ok) return fail(res, 400, result.error);
  res.json({ ok: true, code: result.code, token: result.token, view: roomView(result.room, result.member) });
});

app.post('/api/rooms/:code/join', (req, res) => {
  const { nickname, type, token, judgeInvite } = req.body || {};
  const result = joinRoom(req.params.code, { nickname, type: type === 'judge' ? 'judge' : 'player', token, judgeInvite });
  if (!result.ok) return fail(res, 400, result.error);
  const fresh = resolveSession(req.params.code, result.token);
  res.json({
    ok: true,
    code: req.params.code,
    token: result.token,
    view: fresh ? roomView(fresh.room, fresh.member) : null,
  });
});

app.post('/api/rooms/:code/action', (req, res) => {
  const session = authed(req);
  if (!session) return fail(res, 401, '登录状态失效，请重新进入房间。');
  const { type, payload } = req.body || {};
  if (!type) return fail(res, 400, '缺少动作类型。');
  const result = roomAction(session.room, session.member, type, payload || {});
  if (!result.ok) return res.status(400).json(result);
  res.json(result);
});

app.post('/api/rooms/:code/leave', (req, res) => {
  const session = authed(req);
  if (!session) return res.json({ ok: true });
  const result = leaveRoom(session.room, session.member.id);
  res.json(result);
});

// 本地试玩 / 开发者测试路由：只有 DEV_PLAY=1 时才注册，正式启动完全不暴露。
if (DEV_PLAY) {
  registerDevRoutes(app);
  console.log('[启动] 本地试玩模式已开启（DEV_PLAY=1）：/api/dev/* 仅用于开发测试。');
}

// 生产模式：托管 esbuild 构建产物（dist/app.js、dist/app.css），页面用根目录 index.html
const distDir = path.join(process.cwd(), 'dist');
const indexFile = path.join(process.cwd(), 'index.html');
const hasBuild = fs.existsSync(path.join(distDir, 'app.js'));
if (hasBuild) {
  app.use('/assets/audio', express.static(path.join(distDir, 'assets/audio'), { index: false, maxAge: 0 }));
  app.use('/assets/audio', (_req, res) => res.status(404).set('Cache-Control', 'no-store').type('text').send('Audio asset not found'));
  app.use(express.static(distDir, { index: false, maxAge: '1h' }));
  app.get('/favicon.svg', (req, res) => res.sendFile(path.join(process.cwd(), 'favicon.svg')));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    res.sendFile(indexFile);
  });
} else {
  console.warn('[启动] 未找到 dist/app.js，请先运行 npm run build（或 npm run dev）。');
}

export const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const sockets = new Map(); // code -> Set<{ws, memberId}>

function roomSockets(code) {
  if (!sockets.has(code)) sockets.set(code, new Set());
  return sockets.get(code);
}

function sendState(entry) {
  const session = resolveSession(entry.code, entry.token);
  if (!session) {
    entry.ws.send(JSON.stringify({ type: 'session-expired' }));
    return;
  }
  const view = roomView(session.room, session.member);
  const message = JSON.stringify({ type: 'state', view });
  if (message === entry.lastState) return;
  entry.lastState = message;
  entry.ws.send(message);
}

function broadcast(code) {
  const room = getRoom(code);
  if (!room) return;
  const set = sockets.get(code);
  if (!set) return;
  for (const entry of set) {
    try {
      sendState(entry);
    } catch (err) {
      console.error('[ws] 推送失败', err.message);
    }
  }
}

roomEvents.on('room', (code) => broadcast(code));
roomEvents.on('room-deleted', (code) => {
  const set = sockets.get(code);
  if (!set) return;
  // 延迟到当前动作的 action-result 发出去之后再关闭，否则发起解散的客户端收不到结果
  setImmediate(() => {
    for (const entry of set) {
      try {
        entry.ws.send(JSON.stringify({ type: 'room-closed' }));
        entry.ws.close();
      } catch {
        /* ignore */
      }
    }
    sockets.delete(code);
  });
});

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://localhost');
  const code = url.searchParams.get('code');
  const token = url.searchParams.get('token');
  const session = resolveSession(code, token);
  if (!session) {
    ws.send(JSON.stringify({ type: 'session-expired' }));
    ws.close();
    return;
  }
  const entry = { ws, code, token, memberId: session.member.id };
  roomSockets(code).add(entry);
  setConnected(session.room, session.member.id, true);
  sendState(entry);

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    const current = resolveSession(code, token);
    if (!current) {
      ws.send(JSON.stringify({ type: 'session-expired' }));
      return;
    }
    if (msg.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', time: Date.now() }));
      return;
    }
    if (msg.type === 'action') {
      const result = roomAction(current.room, current.member, msg.action, msg.payload || {});
      ws.send(JSON.stringify({ type: 'action-result', action: msg.action, requestId: msg.requestId, ...result }));

    }
  });

  ws.on('close', () => {
    roomSockets(code).delete(entry);
    const current = resolveSession(code, token);
    if (current) {
      const stillOpen = [...(sockets.get(code) || [])].some((e) => e.memberId === current.member.id);
      if (!stillOpen) setConnected(current.room, current.member.id, false);
    }
  });
});

setInterval(() => {
  for (const set of sockets.values()) {
    for (const entry of set) {
      if (entry.ws.readyState === 1) entry.ws.ping();
    }
  }
}, 25000).unref?.();

function localAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) out.push(net.address);
    }
  }
  return out;
}


export function start() {
  const restored = restoreRooms();
  const host = process.env.HOST || '0.0.0.0';
  server.listen(PORT, host, () => {
    console.log(`[server] 暗夜狼人服务已启动：http://localhost:${PORT}`);
    if (host === '0.0.0.0') {
      for (const ip of localAddresses()) console.log(`[server] 局域网地址：http://${ip}:${PORT}`);
    }
    console.log(`[server] 已恢复房间 ${restored} 个`);
  });
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

function shutdown() {
  console.log('[server] 正在关闭…');
  try {
    closeStore();
  } catch {
    /* ignore */
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) start();
