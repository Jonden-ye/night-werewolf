import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Howl, Howler } from 'howler';
import {
  BGM_BY_ID,
  SFX_BY_ID,
  VOICE_BY_ID,
  type AudioManifest,
  type BgmId,
  type SfxId,
  type VoiceId,
} from './audioCatalog';

export type VoiceStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'fallback' | 'blocked' | 'error';
export type BgmStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'blocked' | 'error';

export interface AudioPrefs {
  voiceVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  sfxEnabled: boolean;
  bgmLoop: boolean;
  bgmAutoSwitch: boolean;
}

const PREFS_KEY = 'night-werewolf.audio.prefs.v3';
const DEVICE_KEY = 'night-werewolf.audio.deviceId.v3';
const DUCK_RATIO = 0.25;
const DUCK_DOWN_MS = 180;
const DUCK_UP_MS = 450;
const BGM_XFADE_MS = 420;

const DEFAULT_PREFS: AudioPrefs = {
  voiceVolume: 0.85,
  bgmVolume: 0.20,
  sfxVolume: 0.25,
  sfxEnabled: true,
  bgmLoop: true,
  bgmAutoSwitch: true,
};

function clamp01(val: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.min(1, Math.max(0, Math.round(val * 100) / 100));
}

function loadPrefs(): AudioPrefs {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<AudioPrefs>;
    return {
      voiceVolume: clamp01(Number(parsed.voiceVolume), DEFAULT_PREFS.voiceVolume),
      bgmVolume: clamp01(Number(parsed.bgmVolume), DEFAULT_PREFS.bgmVolume),
      sfxVolume: clamp01(Number(parsed.sfxVolume), DEFAULT_PREFS.sfxVolume),
      sfxEnabled: parsed.sfxEnabled !== false,
      bgmLoop: parsed.bgmLoop !== false,
      bgmAutoSwitch: parsed.bgmAutoSwitch !== false,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function savePrefs(prefs: AudioPrefs) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore storage quota errors */
  }
}

export function getOrCreateAudioDeviceId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    const existing = window.sessionStorage.getItem(DEVICE_KEY);
    if (existing) return existing;
    const bytes = new Uint8Array(8);
    window.crypto.getRandomValues(bytes);
    const id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    window.sessionStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return `dev-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return '法官设备';
  const ua = navigator.userAgent || '';
  if (/MicroMessenger/i.test(ua)) return '微信浏览器';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS Safari';
  if (/Android/i.test(ua)) return 'Android 浏览器';
  return '电脑浏览器';
}

declare global {
  interface Window {
    __directorAudio?: {
      deviceId: string;
      activeVoiceCount: number;
      maxConcurrentVoice: number;
      voiceStatus: VoiceStatus;
      activeVoiceId: VoiceId | null;
      bgmStatus: BgmStatus;
      activeBgmId: BgmId | null;
      bgmDucked: boolean;
      effectiveBgmVolume: number;
      emergencyMuted: boolean;
      unlocked: boolean;
      lastError: string | null;
    };
    __audioUrlOverride?: Record<string, string>;
  }
}

let cachedManifest: AudioManifest | null = null;
let manifestPromise: Promise<AudioManifest | null> | null = null;

async function fetchAudioManifest(): Promise<AudioManifest | null> {
  if (cachedManifest) return cachedManifest;
  if (!manifestPromise) {
    manifestPromise = fetch('/assets/audio/manifest.json')
      .then((res) => (res.ok ? (res.json() as Promise<AudioManifest>) : null))
      .then((data) => {
        cachedManifest = data;
        return data;
      })
      .catch(() => null)
      .finally(() => {
        manifestPromise = null;
      });
  }
  return manifestPromise;
}

export interface DirectorAudioOptions {
  roomCode: string;
  audioOwner: { deviceId: string; label: string; claimedAt: number } | null | undefined;
  onClaimDevice?: (deviceId: string, label: string) => Promise<boolean>;
  onReleaseDevice?: (deviceId: string) => Promise<boolean>;
}

/**
 * 暗夜狼人 V3.0 三轨沉浸式音频控制器（仅在真人法官端挂载；玩家手机端绝不挂载或加载公共音频）。
 * - BGM：六场景无缝循环，切歌淡入淡出，停止后绝不因旧回调恢复。
 * - Voice：单一法官语音通道，防抢播、防重叠，重播前彻底销毁旧实例，严格基于真实播放事件，绝不自动推进游戏。
 * - SFX：短音效独立通道，语音播报期间自动静默避让。
 * - Ducking：法官语音播放期间 BGM 自动降至设定值 25%，结束/暂停/停止/报错后平滑恢复（若 BGM 已暂停或停止则绝不擅自恢复播放）。
 * - 单设备独占：若同房间另一台法官设备已接管公共声音，本机立即停止并静音，须显式点击「接管本机播放」方可出声。
 */
export function useDirectorAudio(options: DirectorAudioOptions) {
  const { roomCode, audioOwner, onClaimDevice, onReleaseDevice } = options;
  const deviceId = useMemo(() => getOrCreateAudioDeviceId(), []);
  const deviceLabel = useMemo(() => detectDeviceLabel(), []);

  const [manifest, setManifest] = useState<AudioManifest | null>(cachedManifest);
  const [manifestError, setManifestError] = useState(false);
  const [prefs, setPrefs] = useState<AudioPrefs>(loadPrefs);
  const prefsRef = useRef<AudioPrefs>(prefs);
  prefsRef.current = prefs;

  const [unlocked, setUnlocked] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [emergencyMuted, setEmergencyMuted] = useState(false);
  const emergencyRef = useRef(false);
  emergencyRef.current = emergencyMuted;

  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>('idle');
  const [activeVoiceId, setActiveVoiceId] = useState<VoiceId | null>(null);
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null);

  const [bgmStatus, setBgmStatus] = useState<BgmStatus>('idle');
  const [activeBgmId, setActiveBgmId] = useState<BgmId | null>(null);
  const [bgmDucked, setBgmDucked] = useState(false);
  const [bgmMessage, setBgmMessage] = useState<string | null>(null);

  const [lastSfxId, setLastSfxId] = useState<SfxId | null>(null);

  // Refs for deterministic generation counters and active Howl instances
  const voiceGenRef = useRef(0);
  const voiceHowlRef = useRef<Howl | null>(null);
  const voiceSoundIdRef = useRef<number | null>(null);
  const activeVoiceCountRef = useRef(0);
  const maxConcurrentVoiceRef = useRef(0);

  const bgmGenRef = useRef(0);
  const bgmHowlRef = useRef<Howl | null>(null);
  const bgmSoundIdRef = useRef<number | null>(null);
  const bgmStatusRef = useRef<BgmStatus>('idle');
  bgmStatusRef.current = bgmStatus;
  const bgmDuckedRef = useRef(false);
  bgmDuckedRef.current = bgmDucked;

  const activeSfxSetRef = useRef<Set<Howl>>(new Set());
  const channelRef = useRef<BroadcastChannel | null>(null);

  const ownedByOtherDevice = Boolean(audioOwner?.deviceId && audioOwner.deviceId !== deviceId);
  const isAudioOwner = audioOwner?.deviceId === deviceId;

  const computeEffectiveBgmVol = useCallback((ducked: boolean, baseVol = prefsRef.current.bgmVolume) => {
    if (emergencyRef.current) return 0;
    return ducked ? Math.round(baseVol * DUCK_RATIO * 1000) / 1000 : baseVol;
  }, []);

  // Apply smooth ducking / unducking to currently playing BGM WITHOUT ever starting paused/stopped BGM
  const applyBgmDucking = useCallback((duck: boolean) => {
    bgmDuckedRef.current = duck;
    setBgmDucked(duck);
    const howl = bgmHowlRef.current;
    if (!howl || bgmStatusRef.current !== 'playing' || emergencyRef.current) return;
    const currentVol = Number(howl.volume());
    const targetVol = computeEffectiveBgmVol(duck);
    const duration = duck ? DUCK_DOWN_MS : DUCK_UP_MS;
    if (Math.abs(currentVol - targetVol) < 0.002) {
      howl.volume(targetVol);
      return;
    }
    howl.fade(currentVol, targetVol, duration);
  }, [computeEffectiveBgmVol]);

  const destroyVoiceInstance = useCallback(() => {
    voiceGenRef.current += 1;
    const old = voiceHowlRef.current;
    voiceHowlRef.current = null;
    voiceSoundIdRef.current = null;
    if (old) {
      activeVoiceCountRef.current = Math.max(0, activeVoiceCountRef.current - 1);
      try {
        old.off();
        old.stop();
        old.unload();
      } catch {
        /* ignore cleanup errors */
      }
    }
  }, []);

  const destroyBgmInstance = useCallback((fadeOut = false) => {
    bgmGenRef.current += 1;
    const old = bgmHowlRef.current;
    const oldSid = bgmSoundIdRef.current;
    bgmHowlRef.current = null;
    bgmSoundIdRef.current = null;
    if (!old) return;
    try {
      old.off();
      if (fadeOut && old.playing()) {
        const cur = Number(old.volume());
        old.once('fade', () => {
          try {
            old.stop();
            old.unload();
          } catch {
            /* ignore */
          }
        });
        old.fade(cur, 0, BGM_XFADE_MS);
      } else {
        old.stop();
        old.unload();
      }
    } catch {
      /* ignore */
    }
  }, []);

  const stopAllSfx = useCallback(() => {
    for (const sfx of activeSfxSetRef.current) {
      try {
        sfx.off();
        sfx.stop();
        sfx.unload();
      } catch {
        /* ignore */
      }
    }
    activeSfxSetRef.current.clear();
  }, []);

  const stopAllTracks = useCallback((reason?: string) => {
    destroyVoiceInstance();
    destroyBgmInstance(false);
    stopAllSfx();
    setVoiceStatus('idle');
    setBgmStatus('idle');
    setBgmDucked(false);
    bgmDuckedRef.current = false;
    if (reason) setVoiceMessage(reason);
  }, [destroyBgmInstance, destroyVoiceInstance, stopAllSfx]);

  // Load manifest once on mount
  useEffect(() => {
    let mounted = true;
    void fetchAudioManifest().then((data) => {
      if (!mounted) return;
      if (data) {
        setManifest(data);
        setManifestError(false);
      } else {
        setManifestError(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Same-browser multi-tab instant mutual exclusion via BroadcastChannel
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(`night-werewolf-audio-${roomCode}`);
    channelRef.current = ch;
    ch.onmessage = (ev) => {
      const data = ev.data as { type?: string; deviceId?: string } | null;
      if (data?.type === 'claim' && data.deviceId && data.deviceId !== deviceId) {
        stopAllTracks('另一标签页已接管公共声音，本页已静音。');
        setUnlocked(false);
      }
    };
    return () => {
      channelRef.current = null;
      ch.close();
    };
  }, [deviceId, roomCode, stopAllTracks]);

  // Cross-device server-synced audioOwner mutual exclusion
  useEffect(() => {
    if (ownedByOtherDevice) {
      stopAllTracks(`公共声音已由「${audioOwner?.label ?? '其他法官设备'}」接管，本机保持静音。`);
      setUnlocked(false);
    }
  }, [ownedByOtherDevice, audioOwner?.label, stopAllTracks]);

  // Watch mobile AudioContext interruption (iOS Safari backgrounding / incoming call / Bluetooth disconnect)
  useEffect(() => {
    const ctx = Howler.ctx;
    const checkState = () => {
      const c = Howler.ctx;
      if (c && (c.state === 'suspended' || (c.state as string) === 'interrupted') && unlocked) {
        setInterrupted(true);
      } else if (c && c.state === 'running') {
        setInterrupted(false);
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') checkState();
    };
    document.addEventListener('visibilitychange', onVis);
    ctx?.addEventListener?.('statechange', checkState);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      ctx?.removeEventListener?.('statechange', checkState);
    };
  }, [unlocked]);

  // Unmount cleanup: never leave orphan audio running
  useEffect(() => () => {
    destroyVoiceInstance();
    destroyBgmInstance(false);
    stopAllSfx();
  }, [destroyBgmInstance, destroyVoiceInstance, stopAllSfx]);

  // Sync diagnostic telemetry for Playwright & debugging (live getters read instantaneous Howl gain)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const stateObj = {
      deviceId,
      voiceStatus,
      activeVoiceId,
      bgmStatus,
      activeBgmId,
      bgmDucked,
      emergencyMuted,
      unlocked,
      lastError: voiceMessage ?? bgmMessage,
      get activeVoiceCount() {
        return activeVoiceCountRef.current;
      },
      get maxConcurrentVoice() {
        return maxConcurrentVoiceRef.current;
      },
      get effectiveBgmVolume() {
        return bgmHowlRef.current
          ? Number(bgmHowlRef.current.volume())
          : computeEffectiveBgmVol(bgmDuckedRef.current, prefsRef.current.bgmVolume);
      },
    };
    window.__directorAudio = stateObj;
  }, [
    deviceId,
    voiceStatus,
    activeVoiceId,
    bgmStatus,
    activeBgmId,
    bgmDucked,
    computeEffectiveBgmVol,
    prefs.bgmVolume,
    emergencyMuted,
    unlocked,
    voiceMessage,
    bgmMessage,
  ]);

  const ensureUnlockedAndOwned = useCallback(async (explicitTakeover = false): Promise<boolean> => {
    if (ownedByOtherDevice && !explicitTakeover) {
      setVoiceMessage(`当前由「${audioOwner?.label ?? '其他法官设备'}」播放公共声音，请先点击「接管本机播放」。`);
      return false;
    }
    try {
      if (Howler.ctx && Howler.ctx.state !== 'running') {
        await Howler.ctx.resume();
      }
    } catch {
      /* Howler will still fall back or trigger playerror if gesture blocked */
    }
    if (explicitTakeover || !isAudioOwner) {
      channelRef.current?.postMessage({ type: 'claim', deviceId });
      if (onClaimDevice) {
        const claimed = await onClaimDevice(deviceId, deviceLabel);
        if (!claimed && explicitTakeover) return false;
      }
    }
    setUnlocked(true);
    setInterrupted(false);
    return true;
  }, [audioOwner?.label, deviceId, deviceLabel, isAudioOwner, onClaimDevice, ownedByOtherDevice]);

  const unlockAudio = useCallback(async (takeover = false) => {
    if (emergencyRef.current) {
      emergencyRef.current = false;
      setEmergencyMuted(false);
      Howler.mute(false);
    }
    const ok = await ensureUnlockedAndOwned(takeover);
    if (ok) {
      setVoiceMessage(null);
      setBgmMessage(null);
    }
    return ok;
  }, [ensureUnlockedAndOwned]);

  const releaseAudioDevice = useCallback(async () => {
    stopAllTracks();
    setUnlocked(false);
    if (onReleaseDevice) await onReleaseDevice(deviceId);
  }, [deviceId, onReleaseDevice, stopAllTracks]);

  const resolveAssetUrl = useCallback((track: 'bgm' | 'voice' | 'sfx', id: string, defaultPath: string | null) => {
    if (typeof window !== 'undefined' && window.__audioUrlOverride && id in window.__audioUrlOverride) {
      return window.__audioUrlOverride[id];
    }
    const entry = manifest?.[track]?.[id as never] as { file?: string | null; status?: string } | undefined;
    if (entry) {
      if (entry.status !== 'approved' || !entry.file) return null;
      return entry.file;
    }
    return defaultPath;
  }, [manifest]);

  // ---------------- VOICE CONTROLS ----------------

  const startVoiceInternal = useCallback(async (voiceId: VoiceId, allowReplaceActive: boolean) => {
    if (emergencyRef.current) {
      setVoiceMessage('当前处于紧急静音状态，请先解除静音。');
      return;
    }
    // Strict anti-overlap & anti-preemption: normal play refuses to interrupt an active voice!
    if (!allowReplaceActive && (voiceStatus === 'playing' || voiceStatus === 'loading')) {
      return;
    }
    const ok = await ensureUnlockedAndOwned(false);
    if (!ok) return;

    const spec = VOICE_BY_ID[voiceId];
    if (!spec) return;

    const entry = manifest?.voice?.[voiceId];
    if (entry && (entry.status !== 'approved' || !entry.file)) {
      destroyVoiceInstance();
      applyBgmDucking(false);
      setActiveVoiceId(voiceId);
      setVoiceStatus('fallback');
      setVoiceMessage('该条固定配音待补录审核，请法官照屏幕台词口述。');
      return;
    }

    const srcUrl = resolveAssetUrl('voice', voiceId, `/assets/audio/voice/${voiceId}.mp3`);
    if (!srcUrl) {
      destroyVoiceInstance();
      applyBgmDucking(false);
      setActiveVoiceId(voiceId);
      setVoiceStatus('fallback');
      setVoiceMessage('该条固定配音暂未就绪，请法官照屏幕台词口述。');
      return;
    }

    // Stop and unload any previous voice instance before creating the new one
    destroyVoiceInstance();
    const gen = ++voiceGenRef.current;
    setActiveVoiceId(voiceId);
    setVoiceStatus('loading');
    setVoiceMessage(null);

    activeVoiceCountRef.current += 1;
    maxConcurrentVoiceRef.current = Math.max(maxConcurrentVoiceRef.current, activeVoiceCountRef.current);

    const howl = new Howl({
      src: [srcUrl],
      volume: emergencyRef.current ? 0 : prefsRef.current.voiceVolume,
      preload: true,
      onloaderror: (_id, err) => {
        if (voiceGenRef.current !== gen) return;
        destroyVoiceInstance();
        applyBgmDucking(false);
        setVoiceStatus('error');
        setVoiceMessage(`配音加载失败（${String(err ?? '资源不可用')}），请按屏幕文字台词口述主持。`);
      },
      onplayerror: () => {
        if (voiceGenRef.current !== gen) return;
        destroyVoiceInstance();
        applyBgmDucking(false);
        setUnlocked(false);
        setVoiceStatus('blocked');
        setVoiceMessage('浏览器拦截了声音播放，请点击「启用/恢复声音」或照文字口述。');
      },
      onplay: () => {
        if (voiceGenRef.current !== gen) {
          howl.stop();
          return;
        }
        setUnlocked(true);
        setInterrupted(false);
        setVoiceStatus('playing');
        setVoiceMessage(null);
        applyBgmDucking(true);
      },
      onpause: () => {
        if (voiceGenRef.current !== gen) return;
        setVoiceStatus('paused');
        applyBgmDucking(false);
      },
      onstop: () => {
        if (voiceGenRef.current !== gen) return;
        setVoiceStatus('idle');
        applyBgmDucking(false);
      },
      onend: () => {
        if (voiceGenRef.current !== gen) return;
        destroyVoiceInstance();
        setVoiceStatus('idle');
        applyBgmDucking(false);
      },
    });

    voiceHowlRef.current = howl;
    const sid = howl.play();
    voiceSoundIdRef.current = sid;
  }, [applyBgmDucking, destroyVoiceInstance, ensureUnlockedAndOwned, manifest, resolveAssetUrl, voiceStatus]);

  const playVoice = useCallback((voiceId: VoiceId) => {
    void startVoiceInternal(voiceId, false);
  }, [startVoiceInternal]);

  const replayVoice = useCallback((voiceId: VoiceId) => {
    void startVoiceInternal(voiceId, true);
  }, [startVoiceInternal]);

  const togglePauseVoice = useCallback(() => {
    const howl = voiceHowlRef.current;
    const sid = voiceSoundIdRef.current;
    if (!howl) return;
    if (voiceStatus === 'playing') {
      if (sid != null) howl.pause(sid);
      else howl.pause();
    } else if (voiceStatus === 'paused') {
      if (emergencyRef.current) return;
      if (sid != null) howl.play(sid);
      else howl.play();
    }
  }, [voiceStatus]);

  const stopVoice = useCallback(() => {
    destroyVoiceInstance();
    setVoiceStatus('idle');
    applyBgmDucking(false);
  }, [applyBgmDucking, destroyVoiceInstance]);

  // ---------------- BGM CONTROLS ----------------

  const playBgm = useCallback(async (bgmId: BgmId) => {
    if (emergencyRef.current) {
      setBgmMessage('当前处于紧急静音状态，请先解除静音。');
      return;
    }
    const ok = await ensureUnlockedAndOwned(false);
    if (!ok) return;

    const spec = BGM_BY_ID[bgmId];
    if (!spec) return;

    // If same BGM is paused, simply resume it
    if (activeBgmId === bgmId && bgmHowlRef.current && bgmStatusRef.current === 'paused') {
      const howl = bgmHowlRef.current;
      const sid = bgmSoundIdRef.current;
      howl.volume(computeEffectiveBgmVol(bgmDuckedRef.current));
      if (sid != null) howl.play(sid);
      else howl.play();
      return;
    }
    // If same BGM is already playing or loading, no-op (prevent double-layering same track)
    if (activeBgmId === bgmId && bgmHowlRef.current && ['playing', 'loading'].includes(bgmStatusRef.current)) {
      return;
    }

    const srcUrl = resolveAssetUrl('bgm', bgmId, `/assets/audio/bgm/${bgmId}.mp3`);
    if (!srcUrl) {
      destroyBgmInstance(false);
      setActiveBgmId(bgmId);
      setBgmStatus('error');
      setBgmMessage('该场景音乐资源暂不可用，不影响主持与推进。');
      return;
    }

    // Smoothly fade out any previous BGM track
    destroyBgmInstance(true);
    const gen = ++bgmGenRef.current;
    setActiveBgmId(bgmId);
    setBgmStatus('loading');
    setBgmMessage(null);

    const targetVol = computeEffectiveBgmVol(bgmDuckedRef.current);
    const shouldLoop = prefsRef.current.bgmLoop;

    const howl = new Howl({
      src: [srcUrl],
      loop: shouldLoop,
      volume: 0,
      preload: true,
      onloaderror: (_id, err) => {
        if (bgmGenRef.current !== gen) return;
        destroyBgmInstance(false);
        setBgmStatus('error');
        setBgmMessage(`背景音乐加载失败（${String(err ?? '资源不可用')}），游戏可无音乐继续。`);
      },
      onplayerror: () => {
        if (bgmGenRef.current !== gen) return;
        destroyBgmInstance(false);
        setUnlocked(false);
        setBgmStatus('blocked');
        setBgmMessage('浏览器拦截了背景音乐播放，请点击「启用/恢复声音」。');
      },
      onplay: () => {
        if (bgmGenRef.current !== gen || emergencyRef.current) {
          howl.stop();
          return;
        }
        setUnlocked(true);
        setInterrupted(false);
        setBgmStatus('playing');
        setBgmMessage(null);
        const eff = computeEffectiveBgmVol(bgmDuckedRef.current);
        howl.fade(0, eff, BGM_XFADE_MS);
      },
      onpause: () => {
        if (bgmGenRef.current !== gen) return;
        setBgmStatus('paused');
      },
      onstop: () => {
        if (bgmGenRef.current !== gen) return;
        setBgmStatus('idle');
      },
      onend: () => {
        if (bgmGenRef.current !== gen) return;
        if (!howl.loop()) {
          destroyBgmInstance(false);
          setBgmStatus('idle');
        }
      },
    });

    bgmHowlRef.current = howl;
    bgmSoundIdRef.current = howl.play();
    void targetVol;
  }, [activeBgmId, computeEffectiveBgmVol, destroyBgmInstance, ensureUnlockedAndOwned, resolveAssetUrl]);

  const togglePauseBgm = useCallback(() => {
    const howl = bgmHowlRef.current;
    const sid = bgmSoundIdRef.current;
    if (!howl) return;
    if (bgmStatus === 'playing') {
      if (sid != null) howl.pause(sid);
      else howl.pause();
    } else if (bgmStatus === 'paused') {
      if (emergencyRef.current) return;
      howl.volume(computeEffectiveBgmVol(bgmDuckedRef.current));
      if (sid != null) howl.play(sid);
      else howl.play();
    }
  }, [bgmStatus, computeEffectiveBgmVol]);

  const stopBgm = useCallback(() => {
    destroyBgmInstance(false);
    setBgmStatus('idle');
  }, [destroyBgmInstance]);

  // ---------------- SFX CONTROLS ----------------

  const playSfx = useCallback(async (sfxId: SfxId) => {
    if (emergencyRef.current || !prefsRef.current.sfxEnabled) return;
    // Automatically suppress non-essential SFX while judge voice is speaking so voice is never masked
    if (voiceStatus === 'playing' || voiceStatus === 'loading') return;
    if (ownedByOtherDevice) return;
    const ok = await ensureUnlockedAndOwned(false);
    if (!ok) return;
    if (!SFX_BY_ID[sfxId]) return;
    const srcUrl = resolveAssetUrl('sfx', sfxId, `/assets/audio/sfx/${sfxId}.mp3`);
    if (!srcUrl) return;

    const sfx = new Howl({
      src: [srcUrl],
      volume: prefsRef.current.sfxVolume,
      preload: true,
      onend: () => {
        activeSfxSetRef.current.delete(sfx);
        sfx.unload();
      },
      onloaderror: () => {
        activeSfxSetRef.current.delete(sfx);
        sfx.unload();
      },
      onplayerror: () => {
        activeSfxSetRef.current.delete(sfx);
        sfx.unload();
      },
    });
    activeSfxSetRef.current.add(sfx);
    setLastSfxId(sfxId);
    sfx.play();
  }, [ensureUnlockedAndOwned, ownedByOtherDevice, resolveAssetUrl, voiceStatus]);

  // ---------------- VOLUME & EMERGENCY MUTE ----------------

  const updatePrefs = useCallback((patch: Partial<AudioPrefs>) => {
    setPrefs((prev) => {
      const next: AudioPrefs = {
        voiceVolume: patch.voiceVolume !== undefined ? clamp01(patch.voiceVolume, prev.voiceVolume) : prev.voiceVolume,
        bgmVolume: patch.bgmVolume !== undefined ? clamp01(patch.bgmVolume, prev.bgmVolume) : prev.bgmVolume,
        sfxVolume: patch.sfxVolume !== undefined ? clamp01(patch.sfxVolume, prev.sfxVolume) : prev.sfxVolume,
        sfxEnabled: patch.sfxEnabled !== undefined ? patch.sfxEnabled : prev.sfxEnabled,
        bgmLoop: patch.bgmLoop !== undefined ? patch.bgmLoop : prev.bgmLoop,
        bgmAutoSwitch: patch.bgmAutoSwitch !== undefined ? patch.bgmAutoSwitch : prev.bgmAutoSwitch,
      };
      prefsRef.current = next;
      savePrefs(next);

      if (!emergencyRef.current) {
        if (voiceHowlRef.current) voiceHowlRef.current.volume(next.voiceVolume);
        if (bgmHowlRef.current) {
          bgmHowlRef.current.loop(next.bgmLoop);
          if (bgmStatusRef.current === 'playing') {
            bgmHowlRef.current.volume(computeEffectiveBgmVol(bgmDuckedRef.current, next.bgmVolume));
          }
        }
        if (!next.sfxEnabled) stopAllSfx();
      }
      return next;
    });
  }, [computeEffectiveBgmVol, stopAllSfx]);

  const toggleEmergencyMute = useCallback(() => {
    const next = !emergencyRef.current;
    emergencyRef.current = next;
    setEmergencyMuted(next);
    Howler.mute(next);
    if (next) {
      // Immediately stop active voice/SFX and pause/stop BGM so nothing unexpectedly resumes later
      destroyVoiceInstance();
      destroyBgmInstance(false);
      stopAllSfx();
      setVoiceStatus('idle');
      setBgmStatus('idle');
      setBgmDucked(false);
      bgmDuckedRef.current = false;
    }
  }, [destroyBgmInstance, destroyVoiceInstance, stopAllSfx]);

  return {
    deviceId,
    deviceLabel,
    isAudioOwner,
    ownedByOtherDevice,
    ownerLabel: audioOwner?.label ?? null,
    manifest,
    manifestError,
    unlocked,
    interrupted,
    emergencyMuted,
    prefs,
    voiceStatus,
    activeVoiceId,
    voiceMessage,
    bgmStatus,
    activeBgmId,
    bgmDucked,
    bgmMessage,
    lastSfxId,
    unlockAudio,
    releaseAudioDevice,
    playVoice,
    replayVoice,
    togglePauseVoice,
    stopVoice,
    playBgm,
    togglePauseBgm,
    stopBgm,
    playSfx,
    updatePrefs,
    toggleEmergencyMute,
    stopAllTracks,
  };
}
