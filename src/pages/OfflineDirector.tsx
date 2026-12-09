import { useState } from 'react';
import {
  DirectorAudioConsole,
  DirectorVoiceSection,
  type DirectorAudioController,
} from '../components/DirectorAudioPanel';
import { VictoryScene } from '../components/GameArt';
import { Chip, Modal } from '../components/ui';
import type { JudgePlayer, RoomView } from '../lib/api';
import { ROLE_SKINS, clock } from '../lib/roleMini';

type Send = (type: string, payload?: Record<string, unknown>) => Promise<boolean>;
type Game = NonNullable<RoomView['game']>;
type Judge = NonNullable<Game['judge']>;
type Props = { view: RoomView; send: Send; busy: string | null; audio: DirectorAudioController };

const SPEECH_PHASES = ['DAY_SPEECH', 'PK_SPEECH', 'SHERIFF_ELECTION_SPEECH'];
const INTERACTION_LABELS: Record<string, string> = {
  select: '选择',
  pass: '放弃',
  save: '使用解药',
  poison: '使用毒药',
  conflict: '守救冲突',
  wolf: '夜袭',
};

function SeatSelect({ players, value, onChange, label }: {
  players: JudgePlayer[]; value: string; onChange: (seat: string) => void; label: string;
}) {
  return <select className="input" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
    <option value="">请选择座位</option>
    {players.map((player) => <option key={player.seat} value={player.seat}>{player.seat} 号 · {player.nickname}</option>)}
  </select>;
}

function ActionRecord({ game, judge, send, disabled }: { game: Game; judge: Judge; send: Send; disabled: boolean }) {
  const [target, setTarget] = useState('');
  const [action, setAction] = useState('');
  const alive = judge.players.filter((player) => player.alive);
  const night = judge.nightAction;
  const chosen = Number(target);
  const sendSeat = (type: string, key: 'target' | 'seat' = 'target') => send(type, { [key]: chosen });

  if (game.badgePending) {
    return <section className="panel director-card" aria-label="警徽记录">
      <h2>警徽记录</h2>
      <p>{game.badgePending.deadSeat} 号出局。请记录现场决定。</p>
      <SeatSelect players={alive} value={target} onChange={setTarget} label="警徽接任座位" />
      <div className="director-actions">
        <button className="btn btn-gold" disabled={disabled || !target} onClick={() => void sendSeat('badge.transfer', 'seat')}>确认移交</button>
        <button className="btn btn-ghost" disabled={disabled} onClick={() => void send('badge.destroy')}>确认撕毁</button>
      </div>
    </section>;
  }
  if (night) {
    const roleName = ROLE_SKINS[night.role].name;
    const witch = night.role === 'witch';
    const wolfTarget = judge.night?.wolfTarget ?? null;
    const record = judge.night?.records?.[night.role];
    const check = judge.night?.seer;
    const targets = alive.filter((player) => {
      if (night.role === 'guard') return player.seat !== judge.guard.lastTarget;
      if (witch && action === 'save') return player.seat === wolfTarget && (player.seat !== night.seat || game.day === 1);
      if (night.role === 'seer' || witch) return player.seat !== night.seat;
      return true;
    });
    const effectiveAction = witch ? action : action || 'select';
    return <section className="panel director-card" aria-label="夜间行动记录">
      <h2>夜间行动记录 · {roleName}</h2>
      {night.seat == null ? <p>本环节无存活角色可行动。按现场节奏确认继续。</p> : night.recorded ? (
        <p role="status">已记录 · {record ? INTERACTION_LABELS[record.action] : '行动'}{record?.target != null ? ` ${record.target} 号` : ''}{check && night.role === 'seer' ? ` · ${check.isWolf ? '狼人' : '好人'}（仅法官可见）` : ''}</p>
      ) : <>
        {witch && <>
          <p>狼刀 {wolfTarget == null ? '无' : `${wolfTarget} 号`} · 解药{judge.witch.antidote ? '可用' : '已用'} · 毒药{judge.witch.poison ? '可用' : '已用'}</p>
          <select className="input" aria-label="选择女巫行动" value={action} onChange={(event) => { setAction(event.target.value); setTarget(''); }}>
            <option value="">请选择行动</option>
            <option value="save" disabled={!judge.witch.antidote || wolfTarget == null || (wolfTarget === night.seat && game.day > 1)}>救人</option>
            <option value="poison" disabled={!judge.witch.poison}>毒人</option>
          </select>
        </>}
        {(!witch || action) && <SeatSelect players={targets} value={target} onChange={setTarget} label="行动目标座位" />}
        <div className="director-actions">
          <button className="btn btn-gold" disabled={disabled || !target || !effectiveAction}
            onClick={() => void send('night.record', { action: effectiveAction, target: chosen })}>确认记录</button>
          <button className="btn btn-ghost" disabled={disabled} onClick={() => void send('night.record', { action: 'pass' })}>
            {night.role === 'wolf' ? '确认空刀' : '确认放弃'}
          </button>
        </div>
      </>}
    </section>;
  }
  if (judge.nightPreview) {
    return <section className="panel director-card" aria-label="夜间结算草稿">
      <h2>夜间结算草稿</h2>
      <p>仅法官可见</p>
      <p>{judge.nightPreview.deaths.length ? judge.nightPreview.deaths.map(({ seat, reason }) => `${seat} 号（${INTERACTION_LABELS[reason] ?? reason}）`).join('、') : '平安夜，无人出局。'}</p>
    </section>;
  }
  if (game.phase === 'HUNTER_ACTION') {
    return <section className="panel director-card">
      <h2>猎人行动</h2>
      <p>{judge.hunterQueue[0]?.seat} 号猎人的现场决定</p>
      <SeatSelect players={alive} value={target} onChange={setTarget} label="开枪目标座位" />
      <div className="director-actions">
        <button className="btn btn-gold" disabled={disabled || !target} onClick={() => void sendSeat('hunter.shoot')}>确认开枪并结算</button>
        <button className="btn btn-ghost" disabled={disabled} onClick={() => void send('hunter.pass')}>确认放弃开枪</button>
      </div>
    </section>;
  }
  if (game.phase === 'SHERIFF_ELECTION_SIGNUP') {
    const candidates = judge.sheriff.candidates;
    return <section className="panel director-card">
      <h2>记录上警与退水</h2>
      <p>{candidates.length ? candidates.map((seat) => `${seat} 号`).join('、') : '暂未记录上警候选人'}</p>
      <div className="director-signup">
        {alive.filter((player) => player.canVote).map((player) => {
          const joined = candidates.includes(player.seat);
          return <button key={player.seat} className={`btn ${joined ? 'btn-gold' : 'btn-ghost'}`} type="button"
            aria-pressed={joined} aria-label={`${player.seat} 号${joined ? '退水' : '上警'}`}
            disabled={disabled} onClick={() => void send('sheriff.signup', { seat: player.seat, join: !joined })}>{player.seat} 号</button>;
        })}
      </div>
    </section>;
  }
  if (game.phase === 'NIGHT_BEGIN' || game.phase === 'DEALING') {
    return null;
  }
  return null;
}

const FLOW_STAGES = [
  { key: 'deal', label: '发牌' },
  { key: 'night', label: '夜晚' },
  { key: 'dawn', label: '天亮' },
  { key: 'speech', label: '发言' },
  { key: 'vote', label: '投票' },
  { key: 'over', label: '结局' },
] as const;

function currentFlowStageKey(phase: string): (typeof FLOW_STAGES)[number]['key'] {
  if (phase === 'DEALING') return 'deal';
  if (phase.startsWith('NIGHT_') || phase === 'NEXT_NIGHT') return 'night';
  if (phase === 'DAY_ANNOUNCEMENT' || phase === 'SHERIFF_ELECTION_SIGNUP') return 'dawn';
  if (SPEECH_PHASES.includes(phase) || phase === 'LAST_WORDS') return 'speech';
  if (phase === 'VOTING' || phase === 'SHERIFF_ELECTION_VOTE' || phase === 'VOTE_RESULT' || phase === 'HUNTER_ACTION') return 'vote';
  return 'over';
}

function primaryAction(game: Game, judge: Judge) {
  if (game.badgePending || ['GAME_OVER', 'HUNTER_ACTION'].includes(game.phase)) return null;
  if (SPEECH_PHASES.includes(game.phase)) {
    if (game.speechDone) return { label: game.phase === 'SHERIFF_ELECTION_SPEECH' ? '确认开启警长投票' : '确认开启放逐投票', type: 'advance' };
    return { label: '确认本位发言结束', type: 'speech.next' };
  }
  const topSeat = game.vote?.result?.topSeats[0];
  const idiot = judge.players.find((player) => player.seat === topSeat && player.role === 'idiot' && !player.revealedIdiot);
  const labels: Record<string, string> = {
    DEALING: '确认看牌完成 · 开始夜晚',
    NIGHT_BEGIN: '确认闭眼 · 进入夜间行动',
    NIGHT_RESOLUTION: '确认结算并公布天亮',
    VOTING: '确认公布放逐票型',
    SHERIFF_ELECTION_VOTE: '确认公布警长票型',
    SHERIFF_ELECTION_SIGNUP: judge.sheriff.candidates.length ? '确认名单 · 开始竞选发言' : '确认无人上警 · 进入白天发言',
    VOTE_RESULT: game.vote?.result?.tie
      ? game.vote.round === 1 ? '确认进入 PK 发言' : '确认本轮无人放逐'
      : idiot ? '确认白痴翻牌' : topSeat ? '确认处理放逐结果' : '确认本轮无人放逐',
    LAST_WORDS: '确认遗言结束',
    NEXT_NIGHT: '确认进入下一夜',
    WIN_REVIEW: '确认公布结局',
  };
  return { label: labels[game.phase] ?? '确认进入下一阶段', type: 'advance' };
}

export default function OfflineDirector({ view, send, busy, audio }: Props) {
  const game = view.game!;
  const judge = game.judge!;
  const { phase } = game;
  const primary = primaryAction(game, judge);
  const [dialog, setDialog] = useState<'close-vote' | 'self-destruct' | 'finish' | null>(null);
  const [reason, setReason] = useState('');
  const [target, setTarget] = useState('');
  const voting = phase === 'VOTING' || phase === 'SHERIFF_ELECTION_VOTE';
  const ballots = phase === 'SHERIFF_ELECTION_VOTE' ? judge.sheriff.votes : judge.vote?.ballots;
  const night = judge.nightAction;
  const needsRecord = night?.seat != null && !night.recorded;
  const wolfSeats = judge.players.filter((player) => player.role === 'wolf' && player.alive);
  const disabled = !!busy;

  const steps = judge.nightSteps ?? [];
  const stepIndex = steps.findIndex(step => step.phase === phase);
  const nextStep = steps[stepIndex + 1];
  let guidance = game.phaseHint;
  if (game.badgePending) guidance = '请先记录警徽移交或撕毁。';
  else if (night) {
    const role = ROLE_SKINS[night.role].name;
    guidance = night.seat == null ? `照常播报「${role}睁眼」和「${role}闭眼」，然后确认继续。` : needsRecord
      ? `播报「${role}睁眼」，等待示意并记录行动。`
      : `播报「${role}闭眼」，现场确认后${nextStep ? '请' + ROLE_SKINS[nextStep.role].name + '睁眼' : '核对夜间结算'}。`;
  } else if (SPEECH_PHASES.includes(phase)) {
    guidance = game.speechDone ? '本轮发言结束，请确认后开启投票。' : `请 ${game.currentSpeaker ?? '—'} 号发言。说完后点「确认本位发言结束」。`;
  } else if (voting) guidance = game.pendingSeats.length ? `等待 ${game.pendingSeats.length} 人投票，收齐后公布票型。` : '投票已收齐，请确认公布票型。';

  const hasRecordCard = Boolean(
    game.badgePending ||
    night ||
    judge.nightPreview ||
    phase === 'HUNTER_ACTION' ||
    phase === 'SHERIFF_ELECTION_SIGNUP',
  );
  const flowStageKey = currentFlowStageKey(phase);

  function open(next: typeof dialog) {
    setReason('');
    setTarget('');
    setDialog(next);
  }

  return <section className="offline-director" aria-label="真人法官导演台">
    <header className="director-header">
      <div className="director-title-row">
        <h1 className="h2">{game.day > 0 && `第 ${game.day} ${game.isNight ? '夜' : '天'} · `}{game.phaseName}</h1>
        <div className="director-meta">
          <Chip tone="plain">存活 {game.aliveSeats.length}/{game.players.length}</Chip>
          {game.sheriffSeat != null && <Chip tone="gold">警长 {game.sheriffSeat} 号</Chip>}
          {SPEECH_PHASES.includes(phase) && <Chip tone="gold">{game.speechDone ? '发言结束' : `${game.currentSpeaker ?? '—'} 号发言`}</Chip>}
          {phase === 'LAST_WORDS' && <Chip tone="gold">{judge.lastWordsQueue[0]?.seat} 号遗言</Chip>}
        </div>
      </div>
      <ol className="director-flow-bar" aria-label="本局流程进度">
        {FLOW_STAGES.map((stage) => (
          <li key={stage.key} className={stage.key === flowStageKey ? 'active' : ''}>
            {stage.label}
          </li>
        ))}
      </ol>
      {game.isNight && steps.length > 0 && <ol className="director-night-steps" aria-label="本局夜间行动顺序">
        {steps.map((step, index) => <li key={step.phase} aria-current={index === stepIndex ? 'step' : undefined}>
          {index + 1} · {ROLE_SKINS[step.role].name}睁眼{index === stepIndex && '（当前）'}
        </li>)}
      </ol>}
      <p className="director-guidance" role="status"><b>当前步骤：</b>{guidance}</p>
    </header>
    <div className="director-controls">
      <DirectorVoiceSection key={`${game.day}:${phase}:${night?.recorded ?? false}:${game.currentSpeaker ?? ''}:${judge.lastWordsQueue[0]?.seat ?? ''}`} audio={audio} game={game} stepNumber={1} />
      {hasRecordCard && <div className="director-step-wrap">
        <span className="director-step-badge">第 2 步 · 现场记录</span>
        <ActionRecord key={`${phase}:${game.day}:${game.badgePending?.deadSeat ?? ''}`} game={game} judge={judge} send={send} disabled={disabled} />
      </div>}
      {primary && <div className="director-step-wrap">
        <span className="director-step-badge">第 {hasRecordCard ? 3 : 2} 步 · 推进流程</span>
        <button className="btn btn-gold director-next" type="button" disabled={disabled || needsRecord}
          onClick={() => {
            if (voting && game.pendingSeats.length) open('close-vote');
            else void send(primary.type);
          }}>{primary.label}</button>
      </div>}
    </div>
    <DirectorAudioConsole audio={audio} game={game} config={judge.config} />
    <section className="panel director-card" aria-label="玩家座位与存活">
      <h2>玩家座位</h2>
      <ul className="director-seats">{judge.players.map((player) => <li key={player.seat} className={player.alive ? '' : 'out'}>
        <b>{player.seat} 号</b> {player.nickname}
        <small>{ROLE_SKINS[player.role].name} · {player.alive ? '存活' : '出局'}{game.sheriffSeat === player.seat ? ' · 警长' : ''}</small>
      </li>)}</ul>
    </section>
    {voting && <section className="panel director-card" aria-label="未公布投票">
      <h2>投票进度 <span>剩余 {game.pendingSeats.length} 人</span></h2>
      <ul className="director-list">{Object.entries(ballots ?? {}).map(([seat, candidate]) => <li key={seat}>{seat} 号 → {candidate == null ? '弃票' : `${candidate} 号`}</li>)}</ul>
    </section>}
    {phase === 'DAY_ANNOUNCEMENT' && game.announcement?.phase === phase && <section className="panel director-card"><h2>已公开死讯</h2><p>{game.announcement.text}</p></section>}
    {phase === 'WIN_REVIEW' && judge.winDraft && <section className="panel director-card"><h2>结局草稿</h2><p>{judge.winDraft.reason}</p></section>}
    {phase === 'GAME_OVER' && <section className="panel director-card">
      {game.winner && <VictoryScene winner={game.winner} reason={game.winReason} />}
      <button className="btn btn-gold" disabled={disabled} onClick={() => void send('reset')}>再来一局</button>
    </section>}
    {!!game.publishedVotes?.length && <details className="panel director-card"><summary>历史票型</summary>
      <ul className="director-list">{game.publishedVotes.map((vote) => <li key={`${vote.day}:${vote.kind}:${vote.round}`}>第 {vote.day} 天 · {vote.kind === 'sheriff' ? '警长' : '放逐'}第 {vote.round} 轮 · {vote.result.counts.filter((item) => item.votes > 0).map((item) => `${item.seat} 号 ${item.votes} 票`).join('、') || '无有效票'}</li>)}</ul>
    </details>}
    <details className="panel director-card"><summary>行动与审计记录</summary>
      <ul className="director-list">{[...judge.events].reverse().slice(0, 30).map((event) => <li key={event.id}>{clock(event.at)} · {event.text}</li>)}
        {[...judge.audit].reverse().slice(0, 30).map((event) => <li key={`audit:${event.id}`}>{clock(event.at)} · {event.text ?? event.action}</li>)}</ul>
    </details>
    {phase !== 'GAME_OVER' && <details className="panel director-card"><summary>其他控场操作</summary>
      <div className="director-actions">
        {judge.config.selfDestructEnabled && ['DAY_SPEECH', 'PK_SPEECH'].includes(phase) &&
          <button className="btn btn-ghost" disabled={disabled || !wolfSeats.length} onClick={() => open('self-destruct')}>记录现场自爆</button>}
        {phase === 'DAY_SPEECH' && game.sheriffSeat != null && !game.speechDone &&
          <button className="btn btn-ghost" disabled={disabled} onClick={() => void send('speech.reverse')}>调整剩余发言方向</button>}
        <button className="btn btn-danger" disabled={disabled} onClick={() => open('finish')}>提前结束本局</button>
      </div>
    </details>}
    {dialog && <Modal
      title={dialog === 'close-vote' ? '确认提前封票并公布' : dialog === 'self-destruct' ? '确认记录狼人自爆' : '确认提前结束本局'}
      desc={dialog === 'close-vote' ? `尚未投票的座位：${game.pendingSeats.join('、')} 号。请填写原因。` : undefined}
      onClose={() => setDialog(null)}
      actions={<button className="btn btn-gold" disabled={disabled || (dialog === 'self-destruct' ? !target : !reason.trim())}
        onClick={async () => {
          const ok = dialog === 'close-vote' ? await send('advance', { skipReason: reason })
            : dialog === 'self-destruct' ? await send('selfdestruct', { seat: Number(target) })
            : await send('game.end', { reason });
          if (ok) setDialog(null);
        }}>确认</button>}>
      {dialog === 'self-destruct'
        ? <SeatSelect label="自爆狼人座位" players={wolfSeats} value={target} onChange={setTarget} />
        : <input aria-label="原因" className="input" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={60} />}
    </Modal>}
  </section>;
}
