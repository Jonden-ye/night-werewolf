import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CARD_BACK, ROLE_ART, VictoryScene } from '../components/GameArt';
import type { RoomView, TaskView } from '../lib/api';
import { ROLE_SKINS, CAMP_LABEL, phaseLabel, clock } from '../lib/roleMini';
import { isMuted, onMuteChange, setMuted } from '../lib/speech';
import { Chip, Icon, Modal, RoleCard, RoleGlyph, Seat, Stat, useToast } from '../components/ui';

const DEMO_AUDIO_PHASES = new Set([
  'DEALING', 'NIGHT_GUARD', 'NIGHT_WEREWOLF', 'NIGHT_WITCH', 'NIGHT_SEER',
  'NIGHT_RESOLUTION', 'DAY_ANNOUNCEMENT', 'SHERIFF_ELECTION_SIGNUP',
  'SHERIFF_ELECTION_SPEECH', 'SHERIFF_ELECTION_VOTE', 'DAY_SPEECH',
  'PK_SPEECH', 'VOTING', 'VOTE_RESULT', 'LAST_WORDS', 'HUNTER_ACTION', 'GAME_OVER',
]);

type SeatLike = { seat: number; nickname: string; alive: boolean; isSelf: boolean };

type Send = (type: string, payload?: Record<string, unknown>) => Promise<boolean>;

export default function PlayerGame({ view, send, busy }: { view: RoomView; send: Send; busy: string | null }) {
  const game = view.game!;
  const toast = useToast();
  const [muted, setMutedState] = useState(isMuted());
  const demoAudio = useRef<HTMLAudioElement>(null);
  const voiceEnabled = useRef(false);
  const lastAnnouncement = useRef<number | null>(null);
  const pendingVoice = useRef<string | null>(null);
  const playingVoice = useRef(false);
  const [voiceReady, setVoiceReady] = useState(false);
  const [target, setTarget] = useState<number | null>(null);
  const [witchAction, setWitchAction] = useState<'save' | 'poison' | 'none' | null>(null);
  const [badgeChoice, setBadgeChoice] = useState('');
  const [identityOpen, setIdentityOpen] = useState(false);
  const [artReady, setArtReady] = useState(false);

  const task: TaskView | null = game.myTask;
  const role = game.myRole ?? null;
  const meSeat = game.mySeat ?? null;
  const skin = role ? ROLE_SKINS[role] : null;
  const phase = game.phase;
  const p = phaseLabel(phase);

  useEffect(() => onMuteChange(setMutedState), []);

  useEffect(() => {
    let mounted = true;
    void Promise.all(Object.values(ROLE_ART).map((url) => new Promise<void>((resolve) => {
      const image = new Image();
      image.onload = image.onerror = () => resolve();
      image.src = url;
    }))).then(() => { if (mounted) setArtReady(true); });
    return () => { mounted = false; };
  }, []);

  const stopDemoVoice = useCallback(() => {
    pendingVoice.current = null;
    demoAudio.current?.pause();
    playingVoice.current = false;
  }, []);

  const playNextVoice = useCallback(() => {
    const audio = demoAudio.current;
    if (!audio || !voiceEnabled.current || isMuted() || playingVoice.current) return;
    const clip = pendingVoice.current;
    pendingVoice.current = null;
    if (!clip) return;
    playingVoice.current = true;
    audio.src = `/assets/werewolf/voice/${clip}.mp3`;
    void audio.play().then(() => {
      if (demoAudio.current === audio) setVoiceReady(true);
    }).catch((error: DOMException) => {
      if (error.name === 'AbortError' || demoAudio.current !== audio) return;
      voiceEnabled.current = false;
      stopDemoVoice();
      setVoiceReady(false);
      toast('语音播放失败，请重试或查看屏幕上的完整播报。', 'err');
    });
  }, [stopDemoVoice, toast]);

  function finishDemoVoice() {
    playingVoice.current = false;
    playNextVoice();
  }

  useEffect(() => {
    const audio = demoAudio.current;
    return () => {
      audio?.pause();
      pendingVoice.current = null;
      playingVoice.current = false;
      lastAnnouncement.current = null;
    };
  }, [view.code]);

  useEffect(() => {
    if (muted) {
      stopDemoVoice();
      return;
    }
    const notice = game.announcement;
    if (!view.demo || !notice || !voiceEnabled.current ||
        lastAnnouncement.current === notice.id) return;
    lastAnnouncement.current = notice.id;
    const clip = DEMO_AUDIO_PHASES.has(notice.phase) ? notice.phase : 'generic';
    pendingVoice.current = clip;
    playNextVoice();
  }, [view.demo, game.announcement, muted, playNextVoice, stopDemoVoice]);

  useEffect(() => {
    setTarget(null);
    setWitchAction(null);
  }, [phase, game.day, game.ballotId]);

  useEffect(() => {
    if (phase === 'NIGHT_WAIT') setIdentityOpen(false);
  }, [phase]);

  function playDemoVoice() {
    const notice = game.announcement;
    if (!demoAudio.current || !notice) return;
    voiceEnabled.current = true;
    setMuted(false);
    lastAnnouncement.current = notice.id;
    const clip = DEMO_AUDIO_PHASES.has(notice.phase) ? notice.phase : 'generic';
    pendingVoice.current = clip;
    playNextVoice();
  }

  const alivePlayers = useMemo(() => game.players.filter((pl) => pl.alive), [game.players]);

  const subtasks = (() => {
    if (!task) return null;
    const canPick = (seat: number) => {
      if (!task.targets) return false;
      return task.targets.includes(seat);
    };
    const submitNight = async (payload: Record<string, unknown>) => {
      const ok = await send('night', payload);
      if (ok) {
        setTarget(null);
        toast('已提交，等待法官推进', 'ok');
      }
    };

    switch (task.type) {
      case 'guard': {
        return (
          <div className="panel action-panel">
            <div className="ap-title">守卫行动 · 选择今晚守护的人</div>
            <div className="ap-desc">
              可以守护自己，也可以守护别人；不能连续两晚守护同一名玩家。
              {task.blocked ? `（今晚不能守护 ${task.blocked} 号，因为上一晚已经守护过他）` : ''}
            </div>
            <SeatGridPick
              players={game.players}
              canPick={canPick}
              target={target}
              onPick={setTarget}
            />
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-ghost" onClick={() => setTarget(null)} disabled={busy === 'night'}>
                取消选择
              </button>
              <button
                type="button"
                className="btn btn-gold"
                disabled={!target || busy === 'night' || task.submitted}
                onClick={() => target && submitNight({ target })}
              >
                <Icon.Shield size={16} />
                确认守护 {target ? `${target} 号` : ''}
              </button>
            </div>
          </div>
        );
      }
      case 'wolf': {
        return <WolfPanel task={task} game={game} target={target} setTarget={setTarget} onSubmit={submitNight} busy={busy} canPick={canPick} />;
      }
      case 'witch': {
        const canSave = Boolean(task.antidote && task.wolfTarget);
        return (
          <div className="panel action-panel">
            <div className="ap-title">女巫行动 · 解药与毒药</div>
            <div className="ap-desc">
              解药剩余 <b style={{ color: task.antidote ? 'var(--green)' : 'var(--text-3)' }}>{task.antidote ? '1 瓶' : '已用完'}</b> · 毒药剩余{' '}
              <b style={{ color: task.poison ? 'var(--danger)' : 'var(--text-3)' }}>{task.poison ? '1 瓶' : '已用完'}</b>。每晚最多使用一瓶。
            </div>

            {task.wolfTarget ? (
              <div className="chip danger" style={{ marginBottom: 10 }}>
                今晚被狼人袭击的是 <b style={{ margin: '0 3px' }}>{task.wolfTarget} 号</b>
              </div>
            ) : (
              <div className="chip plain" style={{ marginBottom: 10 }}>
                今晚没有玩家被狼人袭击
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
              <button
                type="button"
                className={`btn ${witchAction === 'save' ? 'btn-gold' : 'btn-ghost'}`}
                disabled={!canSave || task.submitted}
                onClick={() => {
                  setWitchAction('save');
                  setTarget(task.wolfTarget ?? null);
                }}
              >
                <Icon.Potion size={16} />
                {canSave ? `用解药救 ${task.wolfTarget} 号` : '无法使用解药'}
                {!canSave && task.wolfTarget && !task.antidote ? '（解药已用完）' : ''}
              </button>
              <button
                type="button"
                className={`btn ${witchAction === 'poison' ? 'btn-danger' : 'btn-ghost'}`}
                disabled={!task.poison || task.submitted}
                onClick={() => {
                  setWitchAction('poison');
                  setTarget(null);
                }}
              >
                <Icon.Potion size={16} />
                {task.poison ? '使用毒药（选择目标）' : '毒药已用完'}
              </button>
              {witchAction === 'poison' && (
                <SeatGridPick players={game.players} canPick={canPick} target={target} onPick={setTarget} />
              )}
            </div>

            <div className="btn-row">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy === 'night' || task.submitted}
                onClick={async () => {
                  await submitNight({ action: 'none' });
                  setWitchAction('none');
                }}
              >
                本夜不用药
              </button>
              <button
                type="button"
                className="btn btn-gold"
                disabled={busy === 'night' || task.submitted || !witchAction || (witchAction === 'poison' && !target)}
                onClick={() => {
                  if (witchAction === 'save') submitNight({ action: 'save', target });
                  else if (witchAction === 'poison') submitNight({ action: 'poison', target });
                  else submitNight({ action: 'none' });
                }}
              >
                确认用药
              </button>
            </div>
          </div>
        );
      }
      case 'seer': {
        return (
          <div className="panel action-panel">
            <div className="ap-title">预言家行动 · 查验身份</div>
            <div className="ap-desc">每晚可以查验一名玩家是好人还是狼人，结果只有你自己能看到。</div>
            {task.todayCheck && (
              <div className={`chip ${task.todayCheck.isWolf ? 'danger' : 'green'}`} style={{ marginBottom: 10, fontSize: 13 }}>
                今晚查验：{task.todayCheck.target} 号 · {task.todayCheck.isWolf ? '狼人' : '好人'}
              </div>
            )}
            {task.history && task.history.length > 0 && (
              <div className="tiny dim" style={{ marginBottom: 10 }}>
                历史查验：{task.history.map((h) => `${h.day}夜 ${h.target}号${h.isWolf ? '狼' : '好人'}`).join(' · ')}
              </div>
            )}
            <SeatGridPick players={game.players} canPick={canPick} target={target} onPick={setTarget} exclude={meSeat ?? undefined} />
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-ghost" onClick={() => setTarget(null)}>
                取消
              </button>
              <button type="button" className="btn btn-gold" disabled={!target || busy === 'night'} onClick={() => target && submitNight({ target })}>
                <Icon.Eye size={16} />
                查验 {target ? `${target} 号` : '目标'}
              </button>
            </div>
          </div>
        );
      }
      case 'vote': {
        const candidates = task.targets ?? [];
        return (
          <div className="panel action-panel">
            <div className="ap-title">{(task.round ?? 1) > 1 ? '放逐 PK 复投' : '投票放逐'} · 第 {task.round ?? 1} 轮</div>
            <div className="ap-desc">
              每人只有一次机会，提交后不可修改；可以弃票，但不能投自己。警长拥有 1.5 票。
              {task.myVote != null && <b style={{ color: 'var(--green)' }}> 你已投 {task.myVote} 号。</b>}
            </div>
            <SeatGridPick
              players={game.players}
              canPick={(s) => candidates.includes(s)}
              target={target}
              onPick={setTarget}
            />
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy === 'vote' || task.submitted}
                onClick={() => send('vote', { target: null }).then((ok) => ok && toast('已弃票', 'ok'))}
              >
                弃票
              </button>
              <button
                type="button"
                className="btn btn-gold"
                disabled={!target || busy === 'vote' || task.submitted}
                onClick={async () => {
                  const ok = await send('vote', { target });
                  if (ok) toast(`已投票 ${target} 号`, 'ok');
                }}
              >
                <Icon.Vote size={16} />
                投给 {target ? `${target} 号` : '目标'}
              </button>
            </div>
          </div>
        );
      }
      case 'sheriff-signup': {
        const signed = !!task.signedUp;
        const done = !!task.submitted;
        return (
          <div className="panel action-panel">
            <div className="ap-title">警长竞选 · 是否上警</div>
            <div className="ap-desc">上警后需要发言，由未上警的玩家投票选出警长；警长拥有 1.5 票并决定发言顺序。</div>
            {done && (
              <div className={signed ? 'chip gold' : 'chip plain'} style={{ marginBottom: 10 }}>
                你已选择{signed ? '上警，等待竞选发言' : '不上警，等待其他玩家表态'}（可以改）
              </div>
            )}
            <div className="btn-row">
              <button
                type="button"
                className={signed || !done ? 'btn btn-ghost' : 'btn btn-ghost on'}
                disabled={busy === 'sheriff.signup'}
                onClick={() => send('sheriff.signup', { join: false }).then((ok) => ok && toast('你选择不上警', 'ok'))}
              >
                不上警
              </button>
              <button
                type="button"
                className={signed ? 'btn btn-gold on' : 'btn btn-gold'}
                disabled={busy === 'sheriff.signup'}
                onClick={() => send('sheriff.signup', { join: true }).then((ok) => ok && toast('已上警，等待法官安排发言', 'ok'))}
              >
                <Icon.Hand size={16} />
                {signed ? '已上警（保留）' : '我要上警'}
              </button>
            </div>
            {done && (
              <div className="tiny dim" style={{ marginTop: 8 }}>
                AI 法官会在所有存活玩家表态后自动进入竞选发言。
              </div>
            )}
          </div>
        );
      }
      case 'sheriff-vote': {
        const candidates = task.targets ?? [];
        return (
          <div className="panel action-panel">
            <div className="ap-title">警长竞选投票</div>
            <div className="ap-desc">选择一位候选人，或者弃票。上警的玩家不能投票。</div>
            <SeatGridPick players={game.players} canPick={(s) => candidates.includes(s)} target={target} onPick={setTarget} />
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-ghost" disabled={busy === 'sheriff.vote'} onClick={() => send('sheriff.vote', { target: null })}>
                弃票
              </button>
              <button
                type="button"
                className="btn btn-gold"
                disabled={!target || busy === 'sheriff.vote'}
                onClick={() => send('sheriff.vote', { target }).then((ok) => ok && toast(`已投 ${target} 号`, 'ok'))}
              >
                <Icon.Crown size={16} />
                投给 {target ? `${target} 号` : '候选人'}
              </button>
            </div>
          </div>
        );
      }
      case 'hunter': {
        return (
          <div className="panel action-panel">
            <div className="ap-title">猎人开枪</div>
            <div className="ap-desc">你因狼人袭击或被放逐出局，可以带走一名玩家；也可以放弃开枪。</div>
            <SeatGridPick players={game.players} canPick={canPick} target={target} onPick={setTarget} />
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-ghost" disabled={busy === 'hunter.pass'} onClick={() => send('hunter.pass')}>
                放弃开枪
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={!target || busy === 'hunter.shoot'}
                onClick={() => send('hunter.shoot', { target }).then((ok) => ok && toast(`开枪带走了 ${target} 号`, 'ok'))}
              >
                <Icon.Crosshair size={16} />
                开枪打 {target ? `${target} 号` : '目标'}
              </button>
            </div>
          </div>
        );
      }
      case 'last-words': {
        return (
          <div className="panel action-panel">
            <div className="ap-title">你的遗言</div>
            <div className="ap-desc">你已经出局，可以说最后一段话。遗言不限时。</div>
            <button
              type="button"
              className="btn btn-gold btn-block"
              disabled={busy === 'speech.done'}
              onClick={() => send('speech.done').then((ok) => ok && toast('遗言已结束', 'ok'))}
            >
              <Icon.Check size={16} />
              遗言说完了
            </button>
          </div>
        );
      }
      case 'speaking': {
        const speaker = game.currentSpeaker;
        const mine = speaker === meSeat;
        const campaigning = phase === 'SHERIFF_ELECTION_SPEECH';
        const pk = phase === 'PK_SPEECH';
        return (
          <div className="panel action-panel">
            <div className="ap-title">
              {mine
                ? campaigning
                  ? '轮到你竞选发言'
                  : pk
                    ? '轮到你 PK 发言'
                    : '轮到你发言'
                : `${campaigning ? '正在竞选发言' : pk ? '正在 PK 发言' : '正在发言'}：${speaker ?? '—'} 号`}
            </div>
            <div className="ap-desc">
              {campaigning ? '竞选发言不限时，讲完后点“我说完了，下一位”。' : '自由发言不限时，不会自动跳过。讲完后点“我说完了，下一位”。'}
              发言顺序：
              {(game.speechOrder.length ? game.speechOrder : game.players.filter((x) => x.alive).map((x) => x.seat)).join(' → ')}
            </div>
            {mine && (
              <button
                type="button"
                className="btn btn-gold btn-block"
                disabled={busy === 'speech.done'}
                onClick={() => send('speech.done')}
              >
                <Icon.Check size={16} />
                我说完了，下一位
              </button>
            )}
            {mine ? (
              <p className="muted">发言不限时，说完点击上面的按钮；法官也可以随时帮你推进。</p>
            ) : (
              <div className="waiting">
                <span className="spinner" />
                听 {speaker ?? '—'} 号发言…
              </div>
            )}
          </div>
        );
      }
      default:
        return null;
    }
  })();

  const election = game.sheriffElection;
  const electionResult = election?.done ? election.result : null;
  const electedSheriff = electionResult && !electionResult.tie ? electionResult.topSeats[0] : undefined;
  const waitingForSheriffVote = phase === 'SHERIFF_ELECTION_VOTE' &&
    !!election?.candidates.includes(meSeat ?? -1);
  const sheriffContest = phase === 'SHERIFF_ELECTION_SPEECH' || phase === 'SHERIFF_ELECTION_VOTE';
  const sheriffRunoff = sheriffContest && (election?.round ?? 1) > 1;
  const eliminationRunoff = phase === 'PK_SPEECH' || (phase === 'VOTING' && (game.vote?.round ?? 1) > 1);
  const contestSeats = sheriffContest
    ? election?.candidates ?? []
    : phase === 'PK_SPEECH'
      ? game.speechOrder
      : eliminationRunoff ? game.vote?.candidates ?? [] : [];
  const contestLabel = sheriffRunoff ? '警长平票 · 第二轮候选人'
    : sheriffContest ? '上警候选人'
    : phase === 'PK_SPEECH' ? '放逐平票 · PK 发言'
    : '放逐平票 · 第二轮候选人';
  const winner = phase === 'GAME_OVER' ? game.winner : null;
  const myAlive = game.myAlive ?? true;

  if (phase === 'NIGHT_WAIT') {
    return <section className="player-stage is-night offline-night" aria-label="夜幕降临">
      <div className="panel gold-line">
        <Icon.Moon size={28} className="gold" />
        <h1 className="h2">第 {game.day} 夜 · 夜幕降临</h1>
        <p>请听从现场法官指引。</p>
        <details><summary>查看我的身份牌</summary>
          {role && <RoleCard role={role} compact />}
        </details>
      </div>
    </section>;
  }

  return (
    <section className={`player-stage ${phase.startsWith('NIGHT') ? 'is-night' : 'is-day'}`}>
      {view.demo && <audio ref={demoAudio} preload="none" onEnded={finishDemoVoice} />}
      {winner && <VictoryScene winner={winner} reason={game.winReason} />}
      <div className="phase-bar game-phase-banner" style={{ marginBottom: 12 }}>
        <div className="ph-icon">{phase.startsWith('NIGHT') ? <Icon.Moon size={20} /> : <Icon.Sun size={20} />}</div>
        <div className="ph-main">
          <div className="ph-phase">
            {p.name}
          </div>
          <div className="ph-meta">
            <span>第 {game.day} 天</span>
            <span>{['DAY_SPEECH', 'PK_SPEECH', 'SHERIFF_ELECTION_SPEECH', 'LAST_WORDS'].includes(phase) && !view.demo ? '不限时 · 等待真人法官推进' : p.hint}</span>
            <span className="dim">·</span>
            <span>存活 {game.aliveSeats.length} / {game.players.length}</span>
            {game.sheriffSeat && (
              <>
                <span className="dim">·</span>
                <span>警长 {game.sheriffSeat} 号</span>
              </>
            )}
          </div>
        </div>
        <div className="ph-right">
          <div className={myAlive ? '' : 'tiny'} style={{ color: myAlive ? 'var(--green)' : 'var(--danger)' }}>
            {myAlive ? `你是 ${meSeat} 号` : '你已出局'}
          </div>
        </div>
      </div>

      {game.badgePending && (
        <div className="panel gold-line">
          {view.flow === 'offline-v3' ? <span role="status">等待法官记录现场的警徽决定。</span> : game.badgePending.deadSeat === meSeat ? (
            <>
              <label htmlFor="badge-choice" className="h3">请处理你的警徽</label>
              <select id="badge-choice" className="input" value={badgeChoice} onChange={(e) => setBadgeChoice(e.target.value)}>
                <option value="">请选择接任者或撕毁警徽</option>
                {alivePlayers.map((pl) => <option key={pl.seat} value={pl.seat}>移交给 {pl.seat} 号 · {pl.nickname}</option>)}
                <option value="destroy">撕毁警徽，本局不再有警长</option>
              </select>
              <button type="button" className="btn btn-gold btn-block" disabled={!badgeChoice || !!busy}
                onClick={async () => {
                  const ok = badgeChoice === 'destroy'
                    ? await send('badge.destroy')
                    : await send('badge.transfer', { seat: Number(badgeChoice) });
                  if (ok) setBadgeChoice('');
                }}>
                {badgeChoice === 'destroy' ? '确认撕毁警徽' : '确认移交警徽'}
              </button>
            </>
          ) : <span role="status">等待 {game.badgePending.deadSeat} 号出局警长处理警徽。</span>}
        </div>
      )}

      {game.announcement?.text && (
        <div className="announce" style={{ marginBottom: 12 }}>
          <div className="an-label">
            <Icon.Mic size={13} />
            {view.flow === 'offline-v3' ? '公开战况' : 'AI 法官 · 播报'}
            {view.demo && <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={playDemoVoice}>
                <Icon.Replay size={13} /> {voiceReady && !muted ? '重播语音' : '开启语音'}
              </button>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 28, height: 28 }}
                title={muted ? '打开播报' : '静音'}
                onClick={() => { if (muted) playDemoVoice(); else { stopDemoVoice(); setMuted(true); } }}
              >
                {muted ? <Icon.VolumeOff size={13} /> : <Icon.Volume size={13} />}
              </button>
            </span>}
          </div>
          <div className="an-text">{game.announcement.text}</div>
        </div>
      )}

      {view.demo && (
        <div className="demo-bar">
          <span className="demo-tag">单人体验局</span>
          <span>{view.demo.paused ? 'AI 推进已暂停，只有你的回合会等你' : 'AI 玩家与 AI 法官正在按规则自动推进，轮到你时会停下'}</span>
          <span className="dim">·</span>
          <span>第 {view.demo.tick} 次调度</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy === 'demo.pause'}
            onClick={() =>
              send('demo.pause', { paused: !view.demo!.paused }).then(
                (ok) => ok && toast(view.demo!.paused ? '已恢复 AI 推进' : '已暂停 AI 推进', 'ok'),
              )
            }
          >
            {view.demo.paused ? <Icon.Play size={14} /> : <Icon.Pause size={14} />}
            {view.demo.paused ? '继续' : '暂停'}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy === 'demo.speed'}
            onClick={() => send('demo.speed', { fast: !view.demo!.fast }).then((ok) => ok && toast(view.demo!.fast ? '已恢复常速' : '已加速 AI 推进', 'ok'))}
          >
            <Icon.Timer size={14} />
            {view.demo.fast ? '常速' : '加速'}
          </button>
        </div>
      )}

      <div className="player-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {game.vote?.revealed && game.vote.result && (
            <div className="panel gold-line">
              <div className="panel-head">
                <Icon.Chart size={15} className="gold" />
                <span className="title">本轮票型</span>
                <span className="hint">
                  {game.vote.result.tie ? '平票' : game.vote.result.topSeats.length ? `${game.vote.result.topSeats[0]} 号最高` : '无人出局'}
                </span>
              </div>
              <VoteBars result={game.vote.result} />
              {game.vote.result.tie && (
                <div className="chip danger" style={{ marginTop: 10 }}>
                  {game.vote.round === 1 ? '平票，等待法官确认进入 PK 发言' : '复投仍平票，本轮无人放逐'}
                </div>
              )}
            </div>
          )}

          {contestSeats.length > 0 && (
            <section className="panel gold-line" aria-label={contestLabel}>
              <div className="panel-head">
                <Icon.Flag size={15} className="gold" />
                <span className="title">{contestLabel}</span>
              </div>
              <div className="btn-row" style={{ flexWrap: 'wrap' }}>
                {contestSeats.map((seat) => (
                  <Chip tone="gold" key={seat}>
                    {seat} 号 {game.players.find((player) => player.seat === seat)?.nickname}
                    {seat === meSeat ? '（你）' : ''}
                  </Chip>
                ))}
              </div>
            </section>
          )}

          {waitingForSheriffVote && (
            <div className="panel action-panel">
              <div className="ap-title">警长竞选 · 第 {election?.round ?? 1} 轮投票</div>
              <div className="ap-desc">你是本轮候选人。其他有投票权的玩家正在投票，公布后可在这里看结果。</div>
            </div>
          )}

          {election?.enabled && election.done && (
            <section className="panel gold-line" aria-label="警长竞选结果">
              <div className="panel-head">
                <Icon.Crown size={15} className="gold" />
                <span className="title">警长竞选结果</span>
              </div>
              <div className="muted">
                {electedSheriff === meSeat ? `你（${meSeat} 号）当选警长` :
                  electedSheriff ? `${electedSheriff} 号当选警长` : '本局未选出警长'}
              </div>
              {electionResult && <VoteBars result={electionResult} />}
            </section>
          )}

          {subtasks}
          {view.flow === 'offline-v3' && task?.type === 'wait' && task.submitted && (phase === 'VOTING' || phase === 'SHERIFF_ELECTION_VOTE') && (
            <div className="panel" role="status">选票已提交{(phase === 'VOTING' ? game.vote?.myVote : task.myVote) == null ? ' · 弃票' : ` · ${phase === 'VOTING' ? game.vote?.myVote : task.myVote} 号`}。等待法官确认公布。</div>
          )}

          {game.revealedRoles && <section className="panel" aria-label="赛后身份公布">
            <h2 className="h3">赛后身份公布</h2>
            <ul className="director-list">{game.revealedRoles.map((player) => <li key={player.seat}>{player.seat} 号 · {player.nickname} · {ROLE_SKINS[player.role].name} · {player.alive ? '存活' : '出局'}</li>)}</ul>
          </section>}

          {!!game.publishedVotes?.length && <section className="panel" aria-label="历史票型">
            <h2 className="h3">历史票型</h2>
            {game.publishedVotes.map((vote) => <details key={`${vote.day}:${vote.kind}:${vote.round}`}>
              <summary>第 {vote.day} 天 · {vote.kind === 'sheriff' ? '警长' : '放逐'} · 第 {vote.round} 轮</summary>
              <VoteBars result={vote.result} />
              <ul className="director-list">{Object.entries(vote.ballots).map(([seat, target]) => <li key={seat}>{seat} 号 → {target == null ? '弃票' : `${target} 号`}{Number(seat) === vote.sheriffSeat ? '（警长 1.5 票）' : ''}</li>)}</ul>
            </details>)}
          </section>}

          {!subtasks && !waitingForSheriffVote && myAlive && !winner && (
            <div className="panel">
              <div className="waiting">
                <span className="spinner" />
                {['DAY_SPEECH', 'PK_SPEECH', 'SHERIFF_ELECTION_SPEECH'].includes(phase)
                  ? game.speechDone
                    ? phase === 'SHERIFF_ELECTION_SPEECH'
                      ? '竞选发言已结束，等待法官开始警长投票'
                      : '本轮发言已结束，等待法官开始投票'
                    : `正在等待 ${game.currentSpeaker ?? '—'} 号发言，法官控制节奏`
                  : phase === 'LAST_WORDS'
                    ? '正在处理遗言'
                    : '等待法官推进阶段…'}
              </div>
            </div>
          )}

          <div className="panel game-seats" id="game-seats">
            <div className="panel-head">
              <Icon.Users size={15} className="gold" />
              <span className="title">玩家座位</span>
              <span className="hint">
                存活 {game.aliveSeats.length} · 出局 {game.deadSeats.length}
              </span>
            </div>
            <div className="seat-grid">
              {game.players.map((pl) => (
                <Seat
                  key={pl.seat}
                  data={{
                    seat: pl.seat,
                    nickname: pl.nickname,
                    alive: pl.alive,
                    isSelf: pl.isSelf,
                    isSheriff: pl.isSheriff,
                    pending: game.pendingSeats.includes(pl.seat) && !pl.isSelf,
                  }}
                  badges={
                    pl.seat === game.currentSpeaker && !game.speechDone ? (
                      <Chip tone="gold" className="tiny">发言中</Chip>
                    ) : contestSeats.includes(pl.seat) ? (
                      <Chip tone="gold" className="tiny">{eliminationRunoff || sheriffRunoff ? 'PK' : '上警'}</Chip>
                    ) : pl.revealedIdiot ? (
                      <Chip className="tiny">白痴</Chip>
                    ) : pl.isSheriff ? (
                      <Chip tone="gold" className="tiny">
                        警长
                      </Chip>
                    ) : null
                  }
                />
              ))}
            </div>
            {game.speechOrder.length > 0 && phase === 'DAY_SPEECH' && (
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(107,74,143,.2)' }}>
                <div className="tiny dim" style={{ marginBottom: 6 }}>
                  发言顺序
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {game.speechOrder.map((s) => (
                    <Chip key={s} tone={s === game.currentSpeaker ? 'gold' : 'plain'} className="tiny">
                      {s} 号{!game.aliveSeats.includes(s) ? '（出局）' : ''}
                    </Chip>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="panel game-history" id="game-history">
            <div className="panel-head">
              <Icon.List size={15} className="gold" />
              <span className="title">公开事件</span>
              <span className="hint">实时同步</span>
            </div>
            <div className="log">
              {[...game.events].slice(-60).reverse().map((e) => (
                <div key={e.id} className={`log-item${/出局|狼人|毒|袭击|自爆/.test(e.text) ? ' warn' : ''}`}>
                  <div className="lg-time">{clock(e.at)}</div>
                  <div className="lg-body">
                    <span className="dim tiny" style={{ marginRight: 6 }}>
                      D{e.day}
                    </span>
                    {e.text}
                  </div>
                </div>
              ))}
              {!game.events.length && <div className="empty">暂无公开事件</div>}
            </div>
          </div>
        </div>

        <aside style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="panel" style={{ padding: 12 }}>
            <div className="tiny dim" style={{ marginBottom: 8, textAlign: 'center', letterSpacing: 2 }}>
              我的身份
            </div>
            <button className="identity-back illustrated-back" type="button" disabled={!role} onClick={() => setIdentityOpen(true)}>
              <img src={CARD_BACK} alt="" />
              <span><Icon.Lock size={15} /> 翻开身份牌</span>
            </button>
          </div>

          <div className="panel">
            <div className="panel-head">
              <Icon.Chart size={15} className="gold" />
              <span className="title">战况</span>
            </div>
            <div className="stat-grid">
              <Stat k="存活" v={game.aliveSeats.length} unit={`/${game.players.length}`} />
              <Stat k="轮次" v={`D${game.day}`} />
              <Stat k="警长" v={game.sheriffSeat ?? '—'} unit={game.sheriffSeat ? '号' : ''} />
              <Stat k="状态" v={myAlive ? '在局' : '出局'} />
            </div>
            {game.sheriffElection?.enabled && !game.sheriffElection.done && (
              <div className="tiny dim" style={{ marginTop: 10, lineHeight: 1.7 }}>
                警长竞选进行中：已上警 {game.sheriffElection.candidates.length} 人
                {game.sheriffElection.round > 1 ? `（第 ${game.sheriffElection.round} 轮）` : ''}
              </div>
            )}
            {game.myCanVote === false && <div className="chip danger" style={{ marginTop: 10 }}>你已失去投票权</div>}
          </div>

          {role === 'wolf' && game.wolfTeam && (
            <div className="panel">
              <div className="panel-head">
                <span style={{ color: '#ef7d8d', display: 'inline-flex' }}><Icon.Wolf size={15} /></span>
                <span className="title">狼队友</span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {game.wolfTeam.map((w) => (
                  <Chip key={w.seat} tone={w.alive ? 'danger' : 'plain'} className="tiny">
                    {w.seat} 号{!w.alive ? '（出局）' : ''}
                  </Chip>
                ))}
              </div>
            </div>
          )}

          {role === 'seer' && game.seerChecks && game.seerChecks.length > 0 && (
            <div className="panel">
              <div className="panel-head">
                <Icon.Eye size={15} className="gold" />
                <span className="title">查验记录</span>
              </div>
              <div className="kv-list">
                {game.seerChecks.map((c) => (
                  <div className="kv" key={c.day}>
                    <span className="k">第 {c.day} 夜</span>
                    <span className="v">
                      {c.target} 号 · <b style={{ color: c.isWolf ? '#ef7d8d' : 'var(--green)' }}>{c.isWolf ? '狼人' : '好人'}</b>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      <nav className="player-shortcuts" aria-label="对局快捷操作">
        <a className="btn btn-ghost" href="#game-seats"><Icon.Users size={15} /> 座位</a>
        <button className="btn btn-ghost" type="button" disabled={!role} onClick={() => setIdentityOpen(true)}><Icon.Lock size={15} /> 我的身份</button>
        <a className="btn btn-ghost" href="#game-history"><Icon.List size={15} /> 事件</a>
      </nav>

      {identityOpen && role && (
        <Modal
          title={`${skin?.name} · ${CAMP_LABEL[role === 'wolf' ? 'wolf' : 'good']}`}
          desc={skin?.short}
          onClose={() => setIdentityOpen(false)}
          actions={
            <button type="button" className="btn btn-gold" onClick={() => setIdentityOpen(false)}>
              收起
            </button>
          }
        >
          <div className="identity-reveal">
            {artReady && <RoleCard role={role} compact />}
            <div className="tiny muted" style={{ lineHeight: 1.8 }}>
              {role === 'wolf' && '夜间与队友一起决定袭击目标；白天可以伪装成好人发言。'}
              {role === 'villager' && '没有夜间技能，靠白天的发言、推理与投票找出狼人。'}
              {role === 'seer' && '每晚查验一名玩家的阵营，查验结果仅自己可见。注意保护自己。'}
              {role === 'witch' && '一瓶解药可以救回当晚被袭击的人，一瓶毒药可以毒杀一人，每晚最多用一瓶。'}
              {role === 'hunter' && '被狼人袭击或被投票放逐时可以开枪带走一人；被女巫毒杀不能开枪。'}
              {role === 'idiot' && '首次被投票放逐时翻牌免死，之后失去投票权，但仍可以发言。'}
              {role === 'guard' && '每晚守护一人使其免于狼人袭击，不能连续两晚守同一人，也可以守自己。'}
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

/* ---------------- 选人网格 ---------------- */

function SeatGridPick({
  players,
  canPick,
  target,
  onPick,
  exclude,
}: {
  players: SeatLike[];
  canPick: (seat: number) => boolean;
  target: number | null;
  onPick: (seat: number) => void;
  exclude?: number;
}) {
  return (
    <div className="seat-grid">
      {players.map((pl) => {
        const pickable = pl.alive && canPick(pl.seat) && pl.seat !== exclude;
        return (
          <Seat
            key={pl.seat}
            data={{ seat: pl.seat, nickname: pl.nickname, alive: pl.alive, isSelf: pl.isSelf }}
            selectable={pickable}
            selected={target === pl.seat}
            onClick={pickable ? () => onPick(pl.seat) : undefined}
          />
        );
      })}
    </div>
  );
}

/* ---------------- 狼人面板 ---------------- */

function WolfPanel({
  task,
  game,
  target,
  setTarget,
  onSubmit,
  busy,
  canPick,
}: {
  task: TaskView;
  game: { players: SeatLike[]; mySeat?: number };
  target: number | null;
  setTarget: (s: number | null) => void;
  onSubmit: (payload: Record<string, unknown>) => Promise<void>;
  busy: string | null;
  canPick: (seat: number) => boolean;
}) {
  const wolfSeats = (task.teammates ?? []).map((t) => t.seat);
  const votes = task.teammates ?? [];
  const myVote = task.myVote ?? null;
  return (
    <div className="panel action-panel">
      <div className="ap-title">狼人行动 · 选择袭击目标</div>
      <div className="ap-desc">
        与队友协商后选择一名好人。最高票成为袭击目标；平票时本夜无人被袭击。
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {votes.map((t) => (
          <Chip key={t.seat} tone={t.alive ? 'danger' : 'plain'} className="tiny">
            {t.seat} 号{t.vote ? ` → ${t.vote} 号` : ' 未选'}
          </Chip>
        ))}
        {myVote != null && (
          <Chip tone="gold" className="tiny">
            我的选择：{myVote} 号
          </Chip>
        )}
      </div>
      <SeatGridPick
        players={game.players}
        canPick={(s) => canPick(s) && !wolfSeats.includes(s)}
        target={target}
        onPick={setTarget}
        exclude={game.mySeat}
      />
      <div className="btn-row" style={{ marginTop: 12 }}>
        <button type="button" className="btn btn-ghost" onClick={() => setTarget(null)}>
          取消选择
        </button>
        <button type="button" className="btn btn-danger" disabled={!target || busy === 'night'} onClick={() => target && onSubmit({ target })}>
          <Icon.Wolf size={16} />
          袭击 {target ? `${target} 号` : '目标'}
        </button>
      </div>
    </div>
  );
}

/* ---------------- 票型条 ---------------- */

function VoteBars({ result }: { result: NonNullable<NonNullable<RoomView['game']>['vote']>['result'] }) {
  if (!result) return null;
  const max = Math.max(1, ...result.counts.map((c) => c.votes));
  return (
    <div className="vote-rows">
      {result.counts.slice(0, 8).map((c) => (
        <div className="vote-row" key={c.seat}>
          <span className="vr-seat">{c.seat} 号</span>
          <span className="vr-bar">
            <span
              className={`vr-fill${result.topSeats.includes(c.seat) ? ' top' : ''}`}
              style={{ width: `${Math.round((c.votes / max) * 100)}%` }}
            />
          </span>
          <span className="vr-num">{c.votes} 票</span>
        </div>
      ))}
      <div className="tiny dim" style={{ marginTop: 6 }}>
        共 {result.cast} 票 · 弃票 {result.abstain} · 总计 {result.totalWeight} 权重
      </div>
    </div>
  );
}
