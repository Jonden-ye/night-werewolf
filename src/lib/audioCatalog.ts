import type { GameView, RoleCounts } from './api';

export type AudioTrackKind = 'bgm' | 'voice' | 'sfx';
export type AssetApprovalStatus = 'approved' | 'pending' | 'unavailable';

export type SeatSpeakVoiceId =
  | 'speak_1'
  | 'speak_2'
  | 'speak_3'
  | 'speak_4'
  | 'speak_5'
  | 'speak_6'
  | 'speak_7'
  | 'speak_8'
  | 'speak_9'
  | 'speak_10'
  | 'speak_11'
  | 'speak_12'
  | 'speak_13'
  | 'speak_14'
  | 'speak_15'
  | 'speak_16'
  | 'speak_17'
  | 'speak_18'
  | 'speak_19'
  | 'speak_20';

export type VoiceId =
  | 'intro_welcome'
  | 'deal_ready'
  | 'night_begin'
  | 'guard_open'
  | 'guard_close'
  | 'wolf_open'
  | 'wolf_close'
  | 'witch_open'
  | 'witch_close'
  | 'seer_open'
  | 'seer_close'
  | 'day_begin'
  | 'peaceful_night'
  | 'sheriff_signup'
  | 'sheriff_speech'
  | 'sheriff_vote'
  | 'badge_transfer'
  | 'day_speech'
  | 'speech_end'
  | 'vote_open'
  | 'vote_closed'
  | 'pk_speech'
  | 'pk_vote'
  | 'last_words'
  | 'good_win'
  | 'wolf_win'
  | 'wait'
  | SeatSpeakVoiceId;

export function seatSpeakVoiceId(seat: number | null | undefined): SeatSpeakVoiceId | null {
  if (typeof seat !== 'number' || !Number.isInteger(seat) || seat < 1 || seat > 20) return null;
  return `speak_${seat}` as SeatSpeakVoiceId;
}

export type BgmId = 'lobby' | 'night' | 'dawn' | 'vote' | 'good_win' | 'wolf_win';
export type SfxId = 'deal' | 'nightfall' | 'daybreak' | 'vote_open' | 'vote_close' | 'victory';

export interface VoiceLineSpec {
  id: VoiceId;
  category: string;
  label: string;
  text: string;
}

export interface BgmSceneSpec {
  id: BgmId;
  name: string;
  subtitle: string;
  defaultLoop: boolean;
}

export interface SfxCueSpec {
  id: SfxId;
  name: string;
  subtitle: string;
}

export interface ManifestAssetEntry {
  id: string;
  track: AudioTrackKind;
  file: string | null;
  status: AssetApprovalStatus;
  text?: string;
  name?: string;
  loop?: boolean;
  duration_s?: number;
  lufs?: number;
  sha256?: string;
  licenseId?: string;
  note?: string;
}

export interface AudioManifest {
  version: string;
  voicePack: string;
  generatedAt: string;
  bgm: Record<BgmId, ManifestAssetEntry>;
  voice: Record<VoiceId, ManifestAssetEntry>;
  sfx: Record<SfxId, ManifestAssetEntry>;
}

export const BGM_SCENES: BgmSceneSpec[] = [
  { id: 'lobby', name: '古堡序章', subtitle: '等待开局 · 中世纪轻弦乐', defaultLoop: true },
  { id: 'night', name: '暗夜降临', subtitle: '夜间行动 · 整夜恒定循环', defaultLoop: true },
  { id: 'dawn', name: '黎明曙光', subtitle: '白天开始 · 暖色晨曦过渡', defaultLoop: true },
  { id: 'vote', name: '放逐审判', subtitle: '投票环节 · 克制悬疑张力', defaultLoop: true },
  { id: 'good_win', name: '好人凯旋', subtitle: '好人胜利 · 温暖史诗终曲', defaultLoop: true },
  { id: 'wolf_win', name: '血月终章', subtitle: '狼人胜利 · 暗黑深沉终曲', defaultLoop: true },
];

export const SFX_CUES: SfxCueSpec[] = [
  { id: 'deal', name: '发牌轻响', subtitle: '身份牌分发提示' },
  { id: 'nightfall', name: '夜幕低垂', subtitle: '入夜过渡提示' },
  { id: 'daybreak', name: '破晓晨钟', subtitle: '天亮睁眼提示' },
  { id: 'vote_open', name: '开启投票', subtitle: '手机投票开始提示' },
  { id: 'vote_close', name: '封票落定', subtitle: '投票截止公布提示' },
  { id: 'victory', name: '终局揭晓', subtitle: '胜负公布提示' },
];

export const VOICE_LINES: VoiceLineSpec[] = [
  { id: 'intro_welcome', category: '准备', label: '欢迎入场', text: '欢迎来到暗夜狼人。请确认你的身份，并听从法官指引。' },
  { id: 'deal_ready', category: '发牌', label: '查看身份', text: '请查看自己的身份牌，确认后将手机屏幕隐藏。' },
  { id: 'night_begin', category: '夜间', label: '天黑闭眼', text: '夜幕降临。天黑，请闭眼。' },
  { id: 'guard_open', category: '守卫', label: '守卫睁眼', text: '守卫请睁眼，请选择今晚要守护的玩家。' },
  { id: 'guard_close', category: '守卫', label: '守卫闭眼', text: '守卫请闭眼。' },
  { id: 'wolf_open', category: '狼人', label: '狼人睁眼', text: '狼人请睁眼，请共同选择今晚的袭击目标。' },
  { id: 'wolf_close', category: '狼人', label: '狼人闭眼', text: '狼人请闭眼。' },
  { id: 'witch_open', category: '女巫', label: '女巫睁眼', text: '女巫请睁眼，你有两瓶药，一瓶毒药一瓶解药，只能使用一瓶，今晚你要毒的是谁，是这个吗？今晚要被杀的是这个人，你要救吗？' },
  { id: 'witch_close', category: '女巫', label: '女巫闭眼', text: '女巫请闭眼。' },
  { id: 'seer_open', category: '预言家', label: '预言家睁眼', text: '预言家请睁眼，请选择你要查验的玩家。' },
  { id: 'seer_close', category: '预言家', label: '预言家闭眼', text: '预言家请闭眼。' },
  { id: 'day_begin', category: '天亮', label: '天亮睁眼', text: '黎明将至。天亮了，请所有玩家睁眼。' },
  { id: 'peaceful_night', category: '结果', label: '平安夜', text: '昨夜平安无事。' },
  { id: 'sheriff_signup', category: '警长', label: '警长报名', text: '现在进入警长竞选环节，请有意竞选的玩家示意法官。' },
  { id: 'sheriff_speech', category: '警长', label: '竞选发言', text: '请竞选玩家按照法官指定的顺序发言。' },
  { id: 'sheriff_vote', category: '警长', label: '警长投票', text: '请有投票资格的玩家进行警长投票。' },
  { id: 'badge_transfer', category: '警徽', label: '处理警徽', text: '请警长按照本局规则处理警徽。' },
  { id: 'day_speech', category: '发言', label: '白天发言', text: '现在进入白天发言环节。' },
  { id: 'speech_end', category: '发言', label: '发言结束', text: '发言环节结束，请做好投票准备。' },
  { id: 'vote_open', category: '投票', label: '开启投票', text: '请有投票资格的玩家在手机上完成投票。' },
  { id: 'vote_closed', category: '投票', label: '投票结束', text: '本轮投票结束，请等待法官公布结果。' },
  { id: 'pk_speech', category: '平票', label: '平票发言', text: '本轮出现平票，请相关玩家进行发言。' },
  { id: 'pk_vote', category: '平票', label: '平票复投', text: '请有投票资格的玩家进行本轮复投。' },
  { id: 'last_words', category: '遗言', label: '发表遗言', text: '请需要发表遗言的玩家发言。' },
  { id: 'good_win', category: '结局', label: '好人胜利', text: '游戏结束，好人阵营获得胜利。' },
  { id: 'wolf_win', category: '结局', label: '狼人胜利', text: '游戏结束，狼人阵营获得胜利。' },
  { id: 'wait', category: '通用', label: '通用等待', text: '请稍候，听从现场法官指引。' },
  ...Array.from({ length: 20 }, (_, i): VoiceLineSpec => {
    const seat = i + 1;
    return {
      id: `speak_${seat}` as SeatSpeakVoiceId,
      category: '发言点名',
      label: `请 ${seat} 号发言`,
      text: `请 ${seat} 号玩家发言。`,
    };
  }),
];

export const VOICE_BY_ID: Record<VoiceId, VoiceLineSpec> = Object.fromEntries(
  VOICE_LINES.map((item) => [item.id, item]),
) as Record<VoiceId, VoiceLineSpec>;

export const BGM_BY_ID: Record<BgmId, BgmSceneSpec> = Object.fromEntries(
  BGM_SCENES.map((item) => [item.id, item]),
) as Record<BgmId, BgmSceneSpec>;

export const SFX_BY_ID: Record<SfxId, SfxCueSpec> = Object.fromEntries(
  SFX_CUES.map((item) => [item.id, item]),
) as Record<SfxId, SfxCueSpec>;

export interface StageAudioRecommendation {
  primaryVoiceId: VoiceId;
  companionVoiceIds: VoiceId[];
  recommendedBgmId: BgmId | null;
  recommendedSfxId: SfxId | null;
}

export function isConfirmedPeacefulAnnouncement(game: Pick<GameView, 'phase' | 'announcement'> | null | undefined): boolean {
  if (!game || game.phase !== 'DAY_ANNOUNCEMENT') return false;
  const text = game.announcement?.text ?? '';
  return text.includes('平安');
}

/**
 * 根据当前阶段确定推荐的固定台词、辅助闭眼/结束台词、推荐背景音乐场景（仅提示，绝不自动切歌或推进）。
 */
export function recommendStageAudio(
  game: Pick<GameView, 'phase' | 'isNight' | 'winner' | 'speechDone' | 'badgePending' | 'vote' | 'announcement'> & {
    currentSpeaker?: number | null;
    speechIndex?: number;
    judge?: { lastWordsQueue?: Array<{ seat: number }> } | null;
  } | null | undefined,
): StageAudioRecommendation {
  if (!game) {
    return {
      primaryVoiceId: 'intro_welcome',
      companionVoiceIds: [],
      recommendedBgmId: 'lobby',
      recommendedSfxId: null,
    };
  }

  if (game.badgePending && game.phase !== 'GAME_OVER') {
    return {
      primaryVoiceId: 'badge_transfer',
      companionVoiceIds: [],
      recommendedBgmId: game.isNight ? 'night' : 'dawn',
      recommendedSfxId: null,
    };
  }

  switch (game.phase) {
    case 'DEALING':
      return { primaryVoiceId: 'deal_ready', companionVoiceIds: [], recommendedBgmId: 'lobby', recommendedSfxId: 'deal' };
    case 'NIGHT_BEGIN':
      return { primaryVoiceId: 'night_begin', companionVoiceIds: [], recommendedBgmId: 'night', recommendedSfxId: 'nightfall' };
    case 'NIGHT_GUARD':
      return { primaryVoiceId: 'guard_open', companionVoiceIds: ['guard_close'], recommendedBgmId: 'night', recommendedSfxId: null };
    case 'NIGHT_WEREWOLF':
      return { primaryVoiceId: 'wolf_open', companionVoiceIds: ['wolf_close'], recommendedBgmId: 'night', recommendedSfxId: null };
    case 'NIGHT_WITCH':
      return { primaryVoiceId: 'witch_open', companionVoiceIds: ['witch_close'], recommendedBgmId: 'night', recommendedSfxId: null };
    case 'NIGHT_SEER':
      return { primaryVoiceId: 'seer_open', companionVoiceIds: ['seer_close'], recommendedBgmId: 'night', recommendedSfxId: null };
    case 'NIGHT_RESOLUTION':
      return { primaryVoiceId: 'wait', companionVoiceIds: [], recommendedBgmId: 'night', recommendedSfxId: null };
    case 'DAY_ANNOUNCEMENT': {
      const companions: VoiceId[] = isConfirmedPeacefulAnnouncement(game) ? ['peaceful_night'] : [];
      return { primaryVoiceId: 'day_begin', companionVoiceIds: companions, recommendedBgmId: 'dawn', recommendedSfxId: 'daybreak' };
    }
    case 'SHERIFF_ELECTION_SIGNUP':
      return { primaryVoiceId: 'sheriff_signup', companionVoiceIds: [], recommendedBgmId: 'dawn', recommendedSfxId: null };
    case 'SHERIFF_ELECTION_SPEECH': {
      const speakerVoice = !game.speechDone ? seatSpeakVoiceId(game.currentSpeaker) : null;
      const useSpeakerPrimary = speakerVoice != null && (game.speechIndex ?? 0) > 0;
      return {
        primaryVoiceId: game.speechDone ? 'speech_end' : useSpeakerPrimary ? speakerVoice : 'sheriff_speech',
        companionVoiceIds: game.speechDone
          ? []
          : useSpeakerPrimary
            ? ['speech_end']
            : speakerVoice
              ? [speakerVoice]
              : [],
        recommendedBgmId: 'dawn',
        recommendedSfxId: null,
      };
    }
    case 'SHERIFF_ELECTION_VOTE':
      return { primaryVoiceId: 'sheriff_vote', companionVoiceIds: ['vote_closed'], recommendedBgmId: 'vote', recommendedSfxId: 'vote_open' };
    case 'DAY_SPEECH': {
      const speakerVoice = !game.speechDone ? seatSpeakVoiceId(game.currentSpeaker) : null;
      const useSpeakerPrimary = speakerVoice != null && (game.speechIndex ?? 0) > 0;
      return {
        primaryVoiceId: game.speechDone ? 'speech_end' : useSpeakerPrimary ? speakerVoice : 'day_speech',
        companionVoiceIds: game.speechDone
          ? []
          : useSpeakerPrimary
            ? ['speech_end']
            : speakerVoice
              ? [speakerVoice]
              : [],
        recommendedBgmId: 'dawn',
        recommendedSfxId: null,
      };
    }
    case 'PK_SPEECH': {
      const speakerVoice = !game.speechDone ? seatSpeakVoiceId(game.currentSpeaker) : null;
      const useSpeakerPrimary = speakerVoice != null && (game.speechIndex ?? 0) > 0;
      return {
        primaryVoiceId: game.speechDone ? 'speech_end' : useSpeakerPrimary ? speakerVoice : 'pk_speech',
        companionVoiceIds: game.speechDone
          ? []
          : useSpeakerPrimary
            ? ['speech_end']
            : speakerVoice
              ? [speakerVoice]
              : [],
        recommendedBgmId: 'dawn',
        recommendedSfxId: null,
      };
    }
    case 'VOTING': {
      const isRunoff = (game.vote?.round ?? 1) > 1;
      return {
        primaryVoiceId: isRunoff ? 'pk_vote' : 'vote_open',
        companionVoiceIds: ['vote_closed'],
        recommendedBgmId: 'vote',
        recommendedSfxId: 'vote_open',
      };
    }
    case 'VOTE_RESULT':
      return { primaryVoiceId: 'vote_closed', companionVoiceIds: [], recommendedBgmId: 'vote', recommendedSfxId: 'vote_close' };
    case 'LAST_WORDS': {
      const lastWordsSeat = seatSpeakVoiceId(game.judge?.lastWordsQueue?.[0]?.seat);
      return {
        primaryVoiceId: 'last_words',
        companionVoiceIds: lastWordsSeat ? [lastWordsSeat] : [],
        recommendedBgmId: 'dawn',
        recommendedSfxId: null,
      };
    }
    case 'HUNTER_ACTION':
    case 'WIN_REVIEW':
      return { primaryVoiceId: 'wait', companionVoiceIds: [], recommendedBgmId: 'dawn', recommendedSfxId: null };
    case 'NEXT_NIGHT':
      return { primaryVoiceId: 'wait', companionVoiceIds: [], recommendedBgmId: 'night', recommendedSfxId: null };
    case 'GAME_OVER': {
      if (game.winner === 'good') {
        return { primaryVoiceId: 'good_win', companionVoiceIds: [], recommendedBgmId: 'good_win', recommendedSfxId: 'victory' };
      }
      if (game.winner === 'wolf') {
        return { primaryVoiceId: 'wolf_win', companionVoiceIds: [], recommendedBgmId: 'wolf_win', recommendedSfxId: 'victory' };
      }
      return { primaryVoiceId: 'wait', companionVoiceIds: [], recommendedBgmId: 'lobby', recommendedSfxId: null };
    }
    default:
      return { primaryVoiceId: 'wait', companionVoiceIds: [], recommendedBgmId: 'dawn', recommendedSfxId: null };
  }
}

export interface VoiceSafetyCheck {
  allowed: boolean;
  reason?: string;
}

/**
 * 自由台词库安全校验：禁止与当前已确认公共结果矛盾或泄露隐藏配置信息的播报。
 * 注意：已配置但已出局的夜间角色仍允许在夜晚播报通用睁闭眼台词，避免因跳播暴露神职死亡。
 */
export function checkVoiceLineSafety(
  voiceId: VoiceId,
  context: {
    game: Pick<GameView, 'phase' | 'isNight' | 'winner' | 'announcement'> | null;
    roleCounts?: RoleCounts;
    sheriffEnabled?: boolean;
  },
): VoiceSafetyCheck {
  const { game, roleCounts, sheriffEnabled } = context;

  if (voiceId === 'good_win') {
    if (!game || game.phase !== 'GAME_OVER' || game.winner !== 'good') {
      return { allowed: false, reason: '仅在已确认好人阵营获胜后可播报' };
    }
  }
  if (voiceId === 'wolf_win') {
    if (!game || game.phase !== 'GAME_OVER' || game.winner !== 'wolf') {
      return { allowed: false, reason: '仅在已确认狼人阵营获胜后可播报' };
    }
  }
  if (voiceId === 'peaceful_night') {
    if (!isConfirmedPeacefulAnnouncement(game)) {
      return { allowed: false, reason: '仅在天亮已确认昨夜平安无事时可播报' };
    }
  }
  if (voiceId === 'guard_open' || voiceId === 'guard_close') {
    if (roleCounts && roleCounts.guard <= 0) return { allowed: false, reason: '本局未配置守卫' };
    if (!game?.isNight) return { allowed: false, reason: '仅夜间环节可播报守卫台词' };
  }
  if (voiceId === 'witch_open' || voiceId === 'witch_close') {
    if (roleCounts && roleCounts.witch <= 0) return { allowed: false, reason: '本局未配置女巫' };
    if (!game?.isNight) return { allowed: false, reason: '仅夜间环节可播报女巫台词' };
  }
  if (voiceId === 'seer_open' || voiceId === 'seer_close') {
    if (roleCounts && roleCounts.seer <= 0) return { allowed: false, reason: '本局未配置预言家' };
    if (!game?.isNight) return { allowed: false, reason: '仅夜间环节可播报预言家台词' };
  }
  if (voiceId === 'wolf_open' || voiceId === 'wolf_close') {
    if (!game?.isNight) return { allowed: false, reason: '仅夜间环节可播报狼人台词' };
  }
  if (['sheriff_signup', 'sheriff_speech', 'sheriff_vote', 'badge_transfer'].includes(voiceId)) {
    if (sheriffEnabled === false) return { allowed: false, reason: '本局未启用警长机制' };
  }
  return { allowed: true };
}
