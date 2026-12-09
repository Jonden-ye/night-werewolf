import { useState } from 'react';
import type { GameView, RoomConfig } from '../lib/api';
import {
  BGM_BY_ID,
  BGM_SCENES,
  SFX_CUES,
  VOICE_BY_ID,
  VOICE_LINES,
  checkVoiceLineSafety,
  recommendStageAudio,
  type BgmId,
  type VoiceId,
} from '../lib/audioCatalog';
import type { useDirectorAudio } from '../lib/directorVoice';
import { Chip, Icon } from './ui';

export type DirectorAudioController = ReturnType<typeof useDirectorAudio>;

const VOICE_STATUS_TEXT: Record<DirectorAudioController['voiceStatus'], string> = {
  idle: '就绪',
  loading: '正在加载…',
  playing: '播放中',
  paused: '已暂停',
  fallback: '文字降级 · 请照屏幕台词口述',
  blocked: '播放受限 · 请点击启用声音',
  error: '声音不可用，请照屏幕台词口述。',
};

const BGM_STATUS_TEXT: Record<DirectorAudioController['bgmStatus'], string> = {
  idle: '未播放',
  loading: '加载中…',
  playing: '播放中',
  paused: '已暂停',
  blocked: '受浏览器拦截',
  error: '音乐不可用',
};

export function LobbyAudioCard({ audio }: { audio: DirectorAudioController }) {
  const welcomeLine = VOICE_BY_ID.intro_welcome;
  const lobbyPlaying = audio.activeBgmId === 'lobby' && audio.bgmStatus === 'playing';
  const lobbyPaused = audio.activeBgmId === 'lobby' && audio.bgmStatus === 'paused';
  const voiceBusy = audio.voiceStatus === 'playing' || audio.voiceStatus === 'loading' || audio.voiceStatus === 'paused';

  return (
    <section className="panel director-card lobby-audio-card" aria-label="开局前音响检查">
      <div className="director-audio-top">
        <h2>音响与序章音乐 <span>{audio.ownedByOtherDevice ? `由 ${audio.ownerLabel} 主控` : audio.unlocked ? '本机已启用声音' : '待启用声音'}</span></h2>
        <button
          type="button"
          className={`btn btn-sm ${audio.emergencyMuted ? 'btn-gold' : 'btn-danger'}`}
          onClick={audio.toggleEmergencyMute}
        >
          {audio.emergencyMuted ? '解除静音' : '紧急静音'}
        </button>
      </div>

      {audio.ownedByOtherDevice ? (
        <div className="director-audio-banner warn" role="status">
          <span>当前公共声音由「{audio.ownerLabel ?? '另一台法官设备'}」输出，本机已静音。</span>
          <button type="button" className="btn btn-gold btn-sm" onClick={() => void audio.unlockAudio(true)}>
            接管本机播放
          </button>
        </div>
      ) : (!audio.unlocked || audio.interrupted || audio.voiceStatus === 'blocked' || audio.bgmStatus === 'blocked') && (
        <div className="director-audio-banner" role="status">
          <span>{audio.interrupted ? '系统音频曾中断（切后台/蓝牙切换），点击恢复本机声音。' : '建议连接蓝牙音箱后点击启用声音并试听音量。'}</span>
          <button type="button" className="btn btn-gold btn-sm" onClick={() => void audio.unlockAudio(false)}>
            {audio.interrupted ? '恢复声音' : '启用本机声音'}
          </button>
        </div>
      )}

      <p className="tiny muted">试听台词：{welcomeLine.text}</p>
      <div className="director-actions">
        <button
          type="button"
          className="btn btn-gold"
          disabled={audio.ownedByOtherDevice || audio.emergencyMuted || voiceBusy}
          onClick={() => audio.playVoice('intro_welcome')}
        >
          <Icon.Play size={14} /> 试听欢迎配音
        </button>
        {voiceBusy && (
          <button type="button" className="btn btn-ghost" onClick={audio.stopVoice}>
            停止配音
          </button>
        )}
        <button
          type="button"
          className={`btn ${lobbyPlaying ? 'btn-purple' : 'btn-ghost'}`}
          disabled={audio.ownedByOtherDevice || audio.emergencyMuted}
          onClick={() => (lobbyPlaying || lobbyPaused ? audio.togglePauseBgm() : void audio.playBgm('lobby'))}
        >
          {lobbyPlaying ? '暂停古堡序章' : lobbyPaused ? '继续古堡序章' : '播放古堡序章'}
        </button>
        {(lobbyPlaying || lobbyPaused) && (
          <button type="button" className="btn btn-ghost" onClick={audio.stopBgm}>
            停止音乐
          </button>
        )}
      </div>
      {(audio.voiceMessage || audio.bgmMessage) && (
        <p className="tiny director-audio-note" role="status">{audio.voiceMessage ?? audio.bgmMessage}</p>
      )}
    </section>
  );
}

export function DirectorVoiceSection({
  audio,
  game,
  stepNumber,
}: {
  audio: DirectorAudioController;
  game: GameView;
  stepNumber?: number;
}) {
  const rec = recommendStageAudio(game);
  if (!game.badgePending && game.judge?.nightAction && game.judge.nightAction.recorded && rec.companionVoiceIds.length === 1) {
    const opening = rec.primaryVoiceId;
    rec.primaryVoiceId = rec.companionVoiceIds[0];
    rec.companionVoiceIds = [opening];
  }
  const [selectedId, setSelectedId] = useState<VoiceId | null>(null);
  // Follow stage recommendation automatically when stage changes, while allowing judge to inspect/replay active line
  const effectiveVoiceId = selectedId && rec.companionVoiceIds.includes(selectedId) ? selectedId : rec.primaryVoiceId;
  const displayVoiceId =
    (audio.voiceStatus === 'playing' || audio.voiceStatus === 'paused' || audio.voiceStatus === 'loading') && audio.activeVoiceId
      ? audio.activeVoiceId
      : effectiveVoiceId;
  const lineSpec = VOICE_BY_ID[displayVoiceId] ?? VOICE_BY_ID.wait;
  const manifestEntry = audio.manifest?.voice?.[displayVoiceId];
  const isPendingClip = manifestEntry?.status === 'pending';

  const voiceActive = ['playing', 'loading', 'paused'].includes(audio.voiceStatus);
  const statusLabel = isPendingClip && audio.voiceStatus === 'idle'
    ? '配音待补录 · 请照台词口述'
    : VOICE_STATUS_TEXT[audio.voiceStatus];

  return (
    <section className="panel director-card director-voice" aria-label="主持台词">
      <div className="director-audio-top">
        <h2>
          {stepNumber != null && <span className="director-step-pill">第 {stepNumber} 步</span>}{' '}
          {lineSpec.label} <span role="status">{statusLabel}</span>
        </h2>
        <div className="director-inline-tools">
          {audio.ownedByOtherDevice ? (
            <button type="button" className="btn btn-gold btn-sm" onClick={() => void audio.unlockAudio(true)}>
              接管本机播放
            </button>
          ) : (!audio.unlocked || audio.interrupted || audio.voiceStatus === 'blocked' || audio.bgmStatus === 'blocked') ? (
            <button type="button" className="btn btn-gold btn-sm" onClick={() => void audio.unlockAudio(false)}>
              {audio.interrupted || audio.voiceStatus === 'blocked' ? '恢复声音' : '启用声音'}
            </button>
          ) : null}
          <button
            type="button"
            className={`btn btn-sm ${audio.emergencyMuted ? 'btn-gold' : 'btn-danger'}`}
            onClick={audio.toggleEmergencyMute}
          >
            {audio.emergencyMuted ? '解除静音' : '紧急静音'}
          </button>
        </div>
      </div>

      {audio.ownedByOtherDevice && (
        <div className="director-audio-banner warn" role="status">
          <span>公共声音当前由「{audio.ownerLabel ?? '其他法官设备'}」独占输出，本机保持静音。</span>
        </div>
      )}

      <p className="director-line-text">{lineSpec.text}</p>

      {isPendingClip && (
        <p className="tiny director-audio-note" role="note">
          该条固定录音待补录审核，已自动切换为文字台词模式；请真人法官口述本句后正常记录并推进。
        </p>
      )}
      {!audio.ownedByOtherDevice && audio.voiceMessage && (
        <p className="tiny director-audio-note" role="alert">{audio.voiceMessage}</p>
      )}

      <div className="director-voice-primary">
        <button
          type="button"
          className="btn btn-gold director-play-main"
          onClick={() => audio.playVoice(effectiveVoiceId)}
          disabled={voiceActive || audio.ownedByOtherDevice || audio.emergencyMuted || isPendingClip}
        >
          <Icon.Play size={14} />播放语音
        </button>
      </div>
      <div className="director-voice-subcontrols">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={audio.togglePauseVoice}
          disabled={!['playing', 'paused'].includes(audio.voiceStatus)}
        >
          {audio.voiceStatus === 'paused' ? '继续' : '暂停'}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => audio.replayVoice(displayVoiceId)}
          disabled={audio.ownedByOtherDevice || audio.emergencyMuted || isPendingClip}
        >
          重播
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={audio.stopVoice}
          disabled={!voiceActive}
        >
          停止
        </button>
      </div>

      {rec.companionVoiceIds.length > 0 && (
        <div className="director-companion-lines" aria-label="本环节衔接台词">
          <span className="tiny dim">衔接台词：</span>
          {effectiveVoiceId !== rec.primaryVoiceId && <button
            type="button"
            className={`btn btn-sm ${effectiveVoiceId === rec.primaryVoiceId ? 'btn-purple' : 'btn-ghost'}`}
            disabled={voiceActive || audio.ownedByOtherDevice || audio.emergencyMuted}
            onClick={() => {
              setSelectedId(null);
              if (audio.manifest?.voice?.[rec.primaryVoiceId]?.status !== 'pending') {
                audio.playVoice(rec.primaryVoiceId);
              }
            }}
          >
            {VOICE_BY_ID[rec.primaryVoiceId].label}
          </button>}
          {rec.companionVoiceIds.map((cid) => {
            const cSpec = VOICE_BY_ID[cid];
            const cPending = audio.manifest?.voice?.[cid]?.status === 'pending';
            return (
              <button
                key={cid}
                type="button"
                className={`btn btn-sm ${effectiveVoiceId === cid ? 'btn-purple' : 'btn-ghost'}`}
                disabled={voiceActive || audio.ownedByOtherDevice || audio.emergencyMuted || cPending}
                onClick={() => {
                  setSelectedId(cid);
                  audio.playVoice(cid);
                }}
              >
                播报：{cSpec.label}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function DirectorAudioConsole({
  audio,
  game,
  config,
}: {
  audio: DirectorAudioController;
  game: GameView;
  config: RoomConfig;
}) {
  const rec = recommendStageAudio(game);
  const currentBgm = audio.activeBgmId ? BGM_BY_ID[audio.activeBgmId] : null;
  const recBgm = rec.recommendedBgmId ? BGM_BY_ID[rec.recommendedBgmId] : null;
  const voiceSpeaking = audio.voiceStatus === 'playing' || audio.voiceStatus === 'loading';

  const selectBgm = (id: BgmId) => {
    void audio.playBgm(id);
  };

  return (
    <>
      <section className="panel director-card director-bgm-panel" aria-label="背景音乐控制">
        <div className="director-audio-top">
          <h2>
            背景音乐{' '}
            <span role="status">
              {currentBgm ? `${currentBgm.name} · ${BGM_STATUS_TEXT[audio.bgmStatus]}` : '未播放'}
              {audio.bgmDucked && audio.bgmStatus === 'playing' ? ' · 播报自动压低' : ''}
            </span>
          </h2>
          {recBgm && (
            <Chip tone={audio.activeBgmId === recBgm.id && audio.bgmStatus === 'playing' ? 'green' : 'gold'} className="tiny">
              {audio.activeBgmId === recBgm.id && audio.bgmStatus === 'playing' ? `循环中：${recBgm.name}` : `推荐：${recBgm.name}`}
            </Chip>
          )}
        </div>

        <div className="director-bgm-bar">
          {recBgm && <button type="button" className="btn btn-gold director-bgm-main"
            disabled={audio.ownedByOtherDevice || audio.emergencyMuted || (audio.activeBgmId === recBgm.id && ['playing', 'loading'].includes(audio.bgmStatus))}
            onClick={() => audio.activeBgmId === recBgm.id && audio.bgmStatus === 'paused' ? audio.togglePauseBgm() : selectBgm(recBgm.id)}>
            播放本环节配乐 · {recBgm.name}
          </button>}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!['playing', 'paused'].includes(audio.bgmStatus) || audio.ownedByOtherDevice}
            onClick={audio.togglePauseBgm}
          >
            {audio.bgmStatus === 'paused' ? '继续音乐' : '暂停音乐'}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!['playing', 'loading', 'paused'].includes(audio.bgmStatus)}
            onClick={audio.stopBgm}
          >
            停止音乐
          </button>
        </div>

        <details><summary>切换其他场景音乐 / 循环设置</summary>
          <div className="director-bgm-grid" role="group" aria-label="六场景音乐选择">
            {BGM_SCENES.map((scene) => {
              const isCurrent = audio.activeBgmId === scene.id && ['playing', 'loading', 'paused'].includes(audio.bgmStatus);
              const isRec = rec.recommendedBgmId === scene.id;
              return (
                <button
                  key={scene.id}
                  type="button"
                  className={`btn director-scene-btn ${isCurrent ? 'btn-purple' : isRec ? 'btn-gold' : 'btn-ghost'}`}
                  aria-pressed={isCurrent}
                  disabled={audio.ownedByOtherDevice || audio.emergencyMuted}
                  onClick={() => selectBgm(scene.id)}
                >
                  <span>{scene.name}</span>
                  <small>{scene.subtitle.split(' · ')[0]}</small>
                </button>
              );
            })}
          </div>
          <div className="director-actions" style={{ marginTop: 8 }}>
            <button
              type="button"
              className={`btn btn-sm ${audio.prefs.bgmLoop ? 'btn-purple' : 'btn-ghost'}`}
              aria-pressed={audio.prefs.bgmLoop}
              onClick={() => audio.updatePrefs({ bgmLoop: !audio.prefs.bgmLoop })}
            >
              {audio.prefs.bgmLoop ? '循环：开启' : '循环：单次'}
            </button>
          </div>
        </details>

        {audio.bgmMessage && (
          <p className="tiny director-audio-note" role="alert">{audio.bgmMessage}</p>
        )}
      </section>

      <details className="panel director-card" aria-label="固定台词库">
        <summary>固定台词库（{VOICE_LINES.length} 句审核话术）</summary>
        <p className="tiny muted" style={{ marginTop: 6 }}>
          自由重播不会改变任何游戏阶段或技能状态；与当前阶段或已确认结果冲突的台词自动锁定防泄密。
        </p>
        <ul className="director-voice-library">
          {VOICE_LINES.map((item) => {
            const safety = checkVoiceLineSafety(item.id, {
              game,
              roleCounts: config.roleCounts,
              sheriffEnabled: config.sheriffEnabled,
            });
            const mEntry = audio.manifest?.voice?.[item.id];
            const isPending = mEntry?.status === 'pending';
            const isPlayingThis = audio.activeVoiceId === item.id && audio.voiceStatus === 'playing';
            const canPlay = safety.allowed && !isPending && !voiceSpeaking && !audio.ownedByOtherDevice && !audio.emergencyMuted;
            return (
              <li key={item.id} className="director-library-row">
                <div className="director-library-copy">
                  <div>
                    <Chip tone="plain" className="tiny">{item.category}</Chip>{' '}
                    <b>{item.label}</b>
                    {isPending && <span className="tiny director-tag-warn">待补录 · 文字口述</span>}
                    {!safety.allowed && <span className="tiny dim">（{safety.reason}）</span>}
                  </div>
                  <p className="tiny muted">{item.text}</p>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${isPlayingThis ? 'btn-purple' : 'btn-ghost'}`}
                  aria-label={`播放台词：${item.label}`}
                  disabled={!canPlay}
                  onClick={() => audio.playVoice(item.id)}
                >
                  {isPlayingThis ? '播报中' : isPending ? '口述' : '播放'}
                </button>
              </li>
            );
          })}
        </ul>
      </details>

      <details className="panel director-card" aria-label="混音台与短音效">
        <summary>独立音量与短音效（Voice / BGM / SFX）</summary>
        <div className="director-sliders">
          <label className="director-slider-row">
            <span>法官语音 <b>{Math.round(audio.prefs.voiceVolume * 100)}%</b></span>
            <input
              type="range"
              aria-label="法官语音音量"
              min={0}
              max={100}
              step={5}
              value={Math.round(audio.prefs.voiceVolume * 100)}
              onChange={(e) => audio.updatePrefs({ voiceVolume: Number(e.target.value) / 100 })}
            />
          </label>
          <label className="director-slider-row">
            <span>背景音乐 <b>{Math.round(audio.prefs.bgmVolume * 100)}%</b>{audio.bgmDucked ? '（压低至 25%）' : ''}</span>
            <input
              type="range"
              aria-label="背景音乐音量"
              min={0}
              max={100}
              step={5}
              value={Math.round(audio.prefs.bgmVolume * 100)}
              onChange={(e) => audio.updatePrefs({ bgmVolume: Number(e.target.value) / 100 })}
            />
          </label>
          <label className="director-slider-row">
            <span>短音效 <b>{audio.prefs.sfxEnabled ? `${Math.round(audio.prefs.sfxVolume * 100)}%` : '已关闭'}</b></span>
            <input
              type="range"
              aria-label="短音效音量"
              min={0}
              max={100}
              step={5}
              disabled={!audio.prefs.sfxEnabled}
              value={Math.round(audio.prefs.sfxVolume * 100)}
              onChange={(e) => audio.updatePrefs({ sfxVolume: Number(e.target.value) / 100 })}
            />
          </label>
          <div className="director-actions">
            <button
              type="button"
              className={`btn btn-sm ${audio.prefs.sfxEnabled ? 'btn-purple' : 'btn-ghost'}`}
              aria-pressed={audio.prefs.sfxEnabled}
              onClick={() => audio.updatePrefs({ sfxEnabled: !audio.prefs.sfxEnabled })}
            >
              {audio.prefs.sfxEnabled ? '短音效：开启' : '短音效：关闭'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => audio.updatePrefs({ voiceVolume: 0.85, bgmVolume: 0.20, sfxVolume: 0.25, sfxEnabled: true, bgmLoop: true })}
            >
              恢复推荐音量（85% / 20% / 25%）
            </button>
          </div>
        </div>

        <div className="director-sfx-bar" role="group" aria-label="游戏短音效">
          {SFX_CUES.map((cue) => (
            <button
              key={cue.id}
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={!audio.prefs.sfxEnabled || voiceSpeaking || audio.ownedByOtherDevice || audio.emergencyMuted}
              onClick={() => void audio.playSfx(cue.id)}
            >
              {cue.name}
            </button>
          ))}
        </div>
        <p className="tiny dim" style={{ marginTop: 6 }}>
          提示：播报语音期间短音效自动避让；iOS/微信切后台或锁屏可能被系统暂停，主持时建议保持屏幕常亮并用手机音量键调节蓝牙音箱。
        </p>
      </details>
    </>
  );
}
