/**
 * AI 语音法官（前端播报）
 * ------------------------------------------------------------------
 * 台词全部来自后端规则引擎的固定模板，浏览器只负责“读出来”：
 *   - 只使用 window.speechSynthesis，无任何外部请求或模型调用；
 *   - 播报按队列顺序朗读，刷新或重新进入页面不会重复朗读同一条；
 *   - 首次触摸/点击后解锁音频（移动端浏览器要求用户手势）。
 */

const MUTE_KEY = 'night-werewolf.voice.muted';
const spoken = new Set<number | string>();
let muted = false;
let unlocked = false;
let queue: string[] = [];
let speaking = false;
let currentUtterance: SpeechSynthesisUtterance | null = null;
const listeners = new Set<(m: boolean) => void>();

try {
  muted = localStorage.getItem(MUTE_KEY) === '1';
} catch {
  muted = false;
}

export const SPEECH_SUPPORTED = typeof window !== 'undefined' && 'speechSynthesis' in window;

function pickVoice(): SpeechSynthesisVoice | null {
  if (!SPEECH_SUPPORTED) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const zh = voices.filter((v) => /zh|cmn|Chinese/i.test(`${v.lang} ${v.name}`));
  const pool = zh.length ? zh : voices;
  const preferred = ['Xiaoxiao', 'Yunxi', 'Yunyang', 'Tingting', 'Huihui', 'Kangkang', 'Google 普通话', 'Microsoft Yaoyao'];
  for (const name of preferred) {
    const hit = pool.find((v) => v.name.includes(name));
    if (hit) return hit;
  }
  return pool.find((v) => /zh[-_]CN/i.test(v.lang)) ?? pool[0] ?? null;
}

function pump(onFailure?: (reason: string) => void) {
  if (!SPEECH_SUPPORTED || muted || speaking) return;
  const next = queue.shift();
  if (!next) return;
  speaking = true;
  const u = new SpeechSynthesisUtterance(next);
  currentUtterance = u;
  u.lang = 'zh-CN';
  u.rate = 0.96;
  u.pitch = 0.92;
  u.volume = 1;
  const voice = pickVoice();
  if (voice) u.voice = voice;
  const done = () => {
    if (currentUtterance !== u) return;
    speaking = false;
    currentUtterance = null;
    window.setTimeout(pump, 220);
  };
  u.onend = done;
  u.onerror = (event) => {
    if (currentUtterance !== u) return;
    onFailure?.(event.error);
    done();
  };
  try {
    window.speechSynthesis.speak(u);
  } catch {
    onFailure?.('synthesis-failed');
    done();
  }
}

export function isMuted() {
  return muted;
}

export function onMuteChange(fn: (m: boolean) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function setMuted(next: boolean) {
  muted = next;
  try {
    localStorage.setItem(MUTE_KEY, next ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (next && SPEECH_SUPPORTED) {
    queue = [];
    speaking = false;
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* ignore */
    }
  }
  listeners.forEach((fn) => fn(muted));
}

/** 用户第一次交互时调用，解锁移动端音频 */
export function unlockVoice() {
  if (!SPEECH_SUPPORTED || unlocked) return;
  unlocked = true;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    u.lang = 'zh-CN';
    window.speechSynthesis.speak(u);
    window.speechSynthesis.getVoices();
  } catch {
    /* ignore */
  }
}

/** 朗读一条法官播报；同 id 只朗读一次 */
export function speakAnnouncement(id: number | string, text: string) {
  if (!SPEECH_SUPPORTED || !text || muted) return;
  if (spoken.has(id)) return;
  spoken.add(id);
  queue.push(text);
  pump();
}

/** 判断某条播报是否已经朗读过（用于 UI 上显示“已播报”） */
export function hasSpoken(id: number) {
  return spoken.has(id);
}

/** 立即重播一条（法官台手动重播按钮） */
export function replay(text: string, onFailure?: (reason: string) => void) {
  if (!SPEECH_SUPPORTED) {
    onFailure?.('unsupported');
    return;
  }
  if (!text) return;
  currentUtterance = null;
  try {
    window.speechSynthesis.cancel();
    window.speechSynthesis.resume();
  } catch {
    /* 各浏览器的语音控制支持不同，仍尝试直接播放。 */
  }
  speaking = false;
  queue = [text];
  pump(onFailure);
}

/** 停止当前播报并清空队列 */
export function stopSpeaking() {
  queue = [];
  speaking = false;
  if (SPEECH_SUPPORTED) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* ignore */
    }
  }
}

export function speakingText() {
  return currentUtterance?.text ?? '';
}

export function resetSpoken() {
  spoken.clear();
}
