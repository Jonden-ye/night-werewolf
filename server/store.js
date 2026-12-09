// 轻量持久化：node:sqlite（Node 22.5+ 内置，无需编译原生模块）。
// - rooms：房间快照整存整取，写入节流；断线/重启后可恢复房间。
// - results：每局结束落一条战绩（含玩家身份快照 summary），供复盘与统计。
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'wolves.sqlite'));
db.exec(`
  CREATE TABLE IF NOT EXISTS rooms (
    code TEXT PRIMARY KEY,
    state TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    room_name TEXT,
    winner TEXT,
    reason TEXT,
    summary TEXT,
    ended_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

// 轻量迁移：老库补列（demo / player_count / days / preset）
function ensureColumn(table, column, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}
ensureColumn('results', 'player_count', 'player_count INTEGER');
ensureColumn('results', 'days', 'days INTEGER');
ensureColumn('results', 'demo', 'demo INTEGER DEFAULT 0');
ensureColumn('results', 'preset', 'preset TEXT');
db.exec('CREATE INDEX IF NOT EXISTS idx_results_ended ON results(ended_at DESC)');

const upsertRoom = db.prepare(
  'INSERT INTO rooms(code, state, updated_at) VALUES(?, ?, ?) ON CONFLICT(code) DO UPDATE SET state=excluded.state, updated_at=excluded.updated_at',
);
const deleteRoomStmt = db.prepare('DELETE FROM rooms WHERE code = ?');
const allRooms = db.prepare('SELECT state FROM rooms ORDER BY updated_at DESC LIMIT 200');
const insertResult = db.prepare(
  `INSERT INTO results(code, room_name, winner, reason, summary, ended_at, player_count, days, demo, preset)
   VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
);
const recentResults = db.prepare(
  `SELECT id, winner, ended_at, player_count, days, demo, preset
   FROM results ORDER BY id DESC LIMIT ?`,
);
// 详情额外带上 summary（复盘快照），但仍不返回房间号 room_name/code，避免泄露私密房间。
const resultById = db.prepare(
  `SELECT id, winner, summary, ended_at, player_count, days, demo, preset
   FROM results WHERE id = ?`,
);
const countRooms = db.prepare('SELECT COUNT(*) AS n FROM rooms');
const statsAgg = db.prepare(
  `SELECT
     COUNT(*) AS games,
     SUM(CASE WHEN winner = 'good' THEN 1 ELSE 0 END) AS goodWins,
     SUM(CASE WHEN winner = 'wolf' THEN 1 ELSE 0 END) AS wolfWins,
     SUM(CASE WHEN winner IS NULL OR winner = '' THEN 1 ELSE 0 END) AS unfinished,
     AVG(COALESCE(days, 1)) AS avgDays,
     SUM(CASE WHEN demo = 1 THEN 1 ELSE 0 END) AS demoGames
   FROM results`,
);

const pending = new Map();
let flushTimer = null;
let roomWrites = 0;

function flush() {
  flushTimer = null;
  const entries = [...pending.values()];
  pending.clear();
  for (const room of entries) {
    try {
      upsertRoom.run(room.code, JSON.stringify(room), Date.now());
      roomWrites += 1;
    } catch (err) {
      console.error('[store] 保存房间失败', room.code, err.message);
    }
  }
}

export function saveRoom(room) {
  pending.set(room.code, room);
  if (!flushTimer) flushTimer = setTimeout(flush, 400);
}

export function loadRooms() {
  try {
    return allRooms.all().map((row) => JSON.parse(row.state));
  } catch (err) {
    console.error('[store] 读取房间失败', err.message);
    return [];
  }
}

export function removeRoom(code) {
  pending.delete(code);
  try {
    deleteRoomStmt.run(code);
  } catch (err) {
    console.error('[store] 删除房间失败', err.message);
  }
}

export function recordResult({ code, roomName, winner, reason, summary, playerCount, days, demo, preset }) {
  try {
    insertResult.run(
      code,
      roomName || '',
      winner || '',
      reason || '',
      summary || '',
      Date.now(),
      playerCount ?? null,
      days ?? null,
      demo ? 1 : 0,
      preset || null,
    );
  } catch (err) {
    console.error('[store] 记录战绩失败', err.message);
  }
}

export function listResults(limit = 20) {
  return recentResults.all(Math.min(Math.max(Number(limit) || 20, 1), 100));
}

export function getResult(id) {
  return resultById.get(Number(id)) || null;
}

export function stats() {
  const row = statsAgg.get() || {};
  const games = Number(row.games || 0);
  const goodWins = Number(row.goodWins || 0);
  const wolfWins = Number(row.wolfWins || 0);
  return {
    games,
    goodWins,
    wolfWins,
    unfinished: Number(row.unfinished || 0),
    demoGames: Number(row.demoGames || 0),
    avgDays: row.avgDays ? Math.round(Number(row.avgDays) * 10) / 10 : 0,
    goodRate: games ? Math.round((goodWins / games) * 1000) / 10 : 0,
    wolfRate: games ? Math.round((wolfWins / games) * 1000) / 10 : 0,
    roomsSaved: countRooms.get()?.n || 0,
    writes: roomWrites,
  };
}

export function closeStore() {
  if (flushTimer) clearTimeout(flushTimer), flush();
  db.close();
}
