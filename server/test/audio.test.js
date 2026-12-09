import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import * as engine from '../engine.js';

process.env.DATA_DIR ||= mkdtempSync(join(tmpdir(), 'werewolf-v3-audio-test-'));
const { createRoom, joinRoom, judgeStart, roomAction, roomView } = await import('../rooms.js');

const ROOT = resolve(import.meta.dirname, '..', '..');
const PUBLIC_DIR = join(ROOT, 'public');
const AUDIO_DIR = join(PUBLIC_DIR, 'assets', 'audio');
const MANIFEST_PATH = join(AUDIO_DIR, 'manifest.json');
const LICENSES_PATH = join(AUDIO_DIR, 'LICENSES.md');

const EXPECTED_BGM_IDS = ['lobby', 'night', 'dawn', 'vote', 'good_win', 'wolf_win'];
const EXPECTED_SFX_IDS = ['deal', 'nightfall', 'daybreak', 'vote_open', 'vote_close', 'victory'];
const EXPECTED_SEAT_SPEAK_IDS = Array.from({ length: 20 }, (_, i) => `speak_${i + 1}`);
const EXPECTED_VOICE_IDS = [
  'intro_welcome', 'deal_ready', 'night_begin',
  'guard_open', 'guard_close', 'wolf_open', 'wolf_close',
  'witch_open', 'witch_close', 'seer_open', 'seer_close',
  'day_begin', 'peaceful_night',
  'sheriff_signup', 'sheriff_speech', 'sheriff_vote', 'badge_transfer',
  'day_speech', 'speech_end',
  'vote_open', 'vote_closed', 'pk_speech', 'pk_vote',
  'last_words', 'good_win', 'wolf_win', 'wait',
  ...EXPECTED_SEAT_SPEAK_IDS,
];

function isValidMp3Buffer(buf) {
  if (!buf || buf.length < 128) return false;
  // Either ID3v2 header ("ID3") or MPEG audio frame sync (0xFF followed by 0xE0..0xFF)
  const hasId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
  const hasFrameSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
  return hasId3 || hasFrameSync;
}

test('静态音频清单：六场景 BGM、27 句固定话术、短音效哈希与 LICENSES.md 完整一致', () => {
  assert.ok(existsSync(MANIFEST_PATH), '缺少 public/assets/audio/manifest.json');
  assert.ok(existsSync(LICENSES_PATH), '缺少 public/assets/audio/LICENSES.md');

  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  const licensesDoc = readFileSync(LICENSES_PATH, 'utf8');

  assert.deepEqual(Object.keys(manifest.bgm).sort(), [...EXPECTED_BGM_IDS].sort());
  assert.deepEqual(Object.keys(manifest.sfx).sort(), [...EXPECTED_SFX_IDS].sort());
  assert.deepEqual(Object.keys(manifest.voice).sort(), [...EXPECTED_VOICE_IDS].sort());

  let totalBytes = 0;

  const verifyEntry = (entry) => {
    assert.ok(['approved', 'pending', 'unavailable'].includes(entry.status), `非法状态: ${entry.id}`);
    assert.ok(entry.licenseId && licensesDoc.includes(entry.licenseId), `授权记录缺失: ${entry.id} -> ${entry.licenseId}`);
    if (entry.status === 'approved') {
      assert.ok(entry.file && entry.file.startsWith('/assets/audio/'), `缺少静态路径: ${entry.id}`);
      const diskPath = join(PUBLIC_DIR, entry.file.replace(/^\//, ''));
      assert.ok(existsSync(diskPath), `音频文件不存在: ${diskPath}`);
      const buf = readFileSync(diskPath);
      totalBytes += statSync(diskPath).size;
      assert.ok(isValidMp3Buffer(buf), `非法或损坏的 MP3 头: ${diskPath}`);
      const sha = createHash('sha256').update(buf).digest('hex');
      assert.equal(sha, entry.sha256, `SHA-256 与 manifest 不一致: ${entry.id}`);
      assert.ok(entry.duration_s > 0.1, `异常时长: ${entry.id}`);
    } else {
      assert.equal(entry.file, null, `未通过审核的条目不得暴露损坏音频路径: ${entry.id}`);
      assert.ok(entry.note && entry.note.length >= 6, `pending 条目需记录原因: ${entry.id}`);
    }
  };

  for (const id of EXPECTED_BGM_IDS) {
    const entry = manifest.bgm[id];
    assert.equal(entry.status, 'approved', `BGM ${id} 必须就绪`);
    assert.equal(entry.loop, true);
    verifyEntry(entry);
  }

  for (const id of EXPECTED_SFX_IDS) {
    const entry = manifest.sfx[id];
    assert.equal(entry.status, 'approved', `SFX ${id} 必须就绪`);
    verifyEntry(entry);
  }

  for (const id of ['witch_open', 'day_speech', ...EXPECTED_SEAT_SPEAK_IDS]) {
    assert.equal(manifest.voice[id].status, 'approved', `导演台必须可播放: ${id}`);
  }

  let approvedVoices = 0;
  for (const id of EXPECTED_VOICE_IDS) {
    const entry = manifest.voice[id];
    assert.ok(entry.text && entry.text.length >= 4, `固定话术缺少文本: ${id}`);
    verifyEntry(entry);
    if (entry.status === 'approved') {
      approvedVoices += 1;
      assert.ok(entry.lufs <= -22.0 && entry.lufs >= -25.0, `语音响度偏离统一区间: ${id} (${entry.lufs} LUFS)`);
    }
  }
  assert.ok(approvedVoices >= 25, `通过审核的固定配音不足: ${approvedVoices}`);

  // 确认女巫公共台词不泄露药剂库存或被刀座位
  assert.equal(manifest.voice.witch_open.text, '女巫请睁眼，你有两瓶药，一瓶毒药一瓶解药，只能使用一瓶，今晚你要毒的是谁，是这个吗？今晚要被杀的是这个人，你要救吗？');

  // 总音频包体积控制在 20 MB 以内
  assert.ok(totalBytes < 20 * 1024 * 1024, `音频总大小超出 20MB 预算: ${totalBytes}`);
});

test('单法官设备独占声音：仅法官可接管/释放，不污染游戏状态版本与玩家夜间静默视图', () => {
  const base = engine.PRESETS.find((item) => item.key === '6');
  const created = createRoom({ nickname: '法官', flow: 'offline-v3', config: base });
  assert.ok(created.ok);
  const { room, member: judge } = created;
  const players = Array.from({ length: 6 }, (_, i) => joinRoom(room.code, { nickname: `玩家${i + 1}` }).member);

  // 玩家越权请求接管声音被拒绝
  assert.equal(roomAction(room, players[0], 'audio.claim', { deviceId: 'evil-phone', label: '玩家手机' }).ok, false);

  // 大厅阶段法官设备 A 启用并独占声音
  const claimA = roomAction(room, judge, 'audio.claim', { deviceId: 'judge-ipad', label: 'iPad 蓝牙音箱' });
  assert.ok(claimA.ok);
  assert.equal(roomView(room, judge).audioOwner.deviceId, 'judge-ipad');
  assert.equal('audioOwner' in roomView(room, players[0]), false);

  // 开局进入夜晚后，法官设备 B 显式接管，不影响 stateVersion，且玩家夜间视图完全不变
  assert.ok(judgeStart(room, judge).ok);
  const game = room.game;
  assert.ok(roomAction(room, judge, 'advance', { gameId: game.id, version: game.stateVersion }).ok);
  assert.equal(game.phase, 'NIGHT_BEGIN');

  const beforeVersion = game.stateVersion;
  const beforePlayerNight = JSON.stringify(roomView(room, players[0]));

  const claimB = roomAction(room, judge, 'audio.claim', { deviceId: 'judge-iphone', label: '法官备用手机' });
  assert.ok(claimB.ok);
  assert.equal(game.stateVersion, beforeVersion);
  assert.equal(JSON.stringify(roomView(room, players[0])), beforePlayerNight);
  assert.equal(roomView(room, judge).audioOwner.deviceId, 'judge-iphone');

  // 旧设备 A 尝试释放不会清掉新设备 B 的独占权
  assert.ok(roomAction(room, judge, 'audio.release', { deviceId: 'judge-ipad' }).ok);
  assert.equal(roomView(room, judge).audioOwner.deviceId, 'judge-iphone');

  // 当前主控设备 B 主动释放成功
  assert.ok(roomAction(room, judge, 'audio.release', { deviceId: 'judge-iphone' }).ok);
  assert.equal(roomView(room, judge).audioOwner, null);
});
