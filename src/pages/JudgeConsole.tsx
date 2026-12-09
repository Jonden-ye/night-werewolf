import { useEffect, useMemo, useState } from 'react';
import { ROLE_ART, VictoryScene } from '../components/GameArt';
import type { JudgePlayer, RoomView } from '../lib/api';
import { ROLE_SKINS, CAMP_LABEL, phaseLabel, clock } from '../lib/roleMini';
import { isMuted, onMuteChange, replay, setMuted, speakAnnouncement } from '../lib/speech';
import { Chip, Icon, Modal, useToast } from '../components/ui';

type Send = (type: string, payload?: Record<string, unknown>) => Promise<boolean>;

const STEPS = [
  { key: 'night', label: '夜晚行动', match: ['NIGHT'] },
  { key: 'day', label: '白天发言', match: ['DAY', 'SHERIFF', 'PK'] },
  { key: 'vote', label: '投票放逐', match: ['VOTE'] },
  { key: 'settle', label: '结算推进', match: ['RESOLUTION', 'ANNOUNCEMENT', 'LAST_WORDS', 'HUNTER'] },
];

function stepOf(phase: string) {
  for (const s of STEPS) if (s.match.some((m) => phase.startsWith(m))) return s.key;
  return phase === 'GAME_OVER' ? 'over' : 'night';
}

export default function JudgeConsole({ view, send, busy }: { view: RoomView; send: Send; busy: string | null }) {
  const game = view.game!;
  const judge = game.judge;
  const toast = useToast();
  const [tab, setTab] = useState<'control' | 'players' | 'log' | 'rules'>('control');
  const [voicePaused, setVoicePaused] = useState(false);
  const [voteConfirm, setVoteConfirm] = useState(false);
  const [skipOpen, setSkipOpen] = useState(false);
  const [skipReason, setSkipReason] = useState('');
  const [endOpen, setEndOpen] = useState(false);
  const [endSide, setEndSide] = useState<'good' | 'wolf'>('good');
  const [endReason, setEndReason] = useState('法官手动结束');
  const [muted, setMutedState] = useState(isMuted());

  const phase = game.phase;
  const p = phaseLabel(phase);
  const step = stepOf(phase);
  const me = judge?.players ?? [];
  const ballots = Object.entries(judge?.vote?.ballots ?? {}).map(([seat, target]) => ({ seat: Number(seat), target }));
  const cfg = judge?.config ?? view.config;

  useEffect(() => onMuteChange(setMutedState), []);
  useEffect(() => {
    if (game.announcement?.text) speakAnnouncement(game.announcement.id, game.announcement.text);
  }, [game.announcement?.id, game.announcement?.text]);

  const pending = useMemo(() => {
    const alive = me.filter((x) => x.alive);
    if (phase.startsWith('NIGHT')) {
      return alive.filter((x) => needsNightAction(x, phase) && !x.submitted);
    }
    if (phase === 'VOTING') {
      const voted = new Set(Object.keys(judge?.vote?.ballots ?? {}).map(Number));
      return alive.filter((x) => x.canVote && !voted.has(x.seat));
    }
    if (phase === 'SHERIFF_ELECTION_VOTE') {
      const voted = new Set(Object.keys(judge?.sheriff?.votes ?? {}).map(Number));
      const cands = new Set(judge?.sheriff?.candidates ?? []);
      return alive.filter((x) => x.canVote && !cands.has(x.seat) && !voted.has(x.seat));
    }
    return [];
  }, [me, phase, judge?.vote?.ballots, judge?.sheriff]);

  const primary = (() => {
    if (phase === 'GAME_OVER') return null;
    if (phase === 'VOTING') return { label: '公布投票结果', action: () => send('advance') };
    if (phase === 'DAY_ANNOUNCEMENT' || phase === 'VOTE_RESULT') return { label: '继续', action: () => send('advance') };
    if (phase === 'DAY_SPEECH') {
      if (game.speechDone) return { label: '进入投票', action: () => setVoteConfirm(true) };
      return { label: '下一位发言', action: () => send('speech.next') };
    }
    if (phase === 'SHERIFF_ELECTION_SPEECH') {
      if (game.speechDone) return { label: '开始警长投票', action: () => send('advance') };
      return { label: '下一位竞选者', action: () => send('speech.next') };
    }
    if (phase === 'NIGHT_RESOLUTION') return { label: '结算天亮', action: () => send('advance') };
    return { label: '进入下一阶段', action: () => send('advance') };
  })();

  const doSkip = async () => {
    const ok = await send('advance', { skipReason: skipReason.trim() || '法官手动跳过' });
    if (ok) {
      setSkipOpen(false);
      setSkipReason('');
      toast('已强制跳过并记入日志', 'ok');
    }
  };

  return (
    <>
      <div className="judge-layout judge-console command-chamber">
        <aside className="side-tabs">
          <div className="side-tab-title">真人法官总控台</div>
          {(
            [
              ['control', '游戏控制', <Icon.Play size={15} key="c" />],
              ['players', '玩家与身份', <Icon.Users size={15} key="p" />],
              ['log', '行动记录', <Icon.List size={15} key="l" />],
              ['rules', '规则与配置', <Icon.Settings size={15} key="r" />],
            ] as const
          ).map(([key, label, icon]) => (
            <button key={key} type="button" className={`side-tab${tab === key ? ' active' : ''}`} aria-pressed={tab === key} onClick={() => setTab(key)}>
              {icon}
              {label}
            </button>
          ))}
          <div className="side-tab-foot">
            <div className="tiny dim">房间 {view.code}</div>
            <div className="tiny dim" style={{ marginTop: 4 }}>
              {game.players.length} 人 · 存活 {game.aliveSeats.length}
            </div>
          </div>
        </aside>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          {/* 阶段条 */}
          <div className="phase-bar">
            <div className="ph-icon">{phase.startsWith('NIGHT') ? <Icon.Moon size={20} /> : <Icon.Sun size={20} />}</div>
            <div className="ph-main">
              <div className="ph-phase">
                第 {game.day} 天 · {p.name}
              </div>
              <div className="ph-meta">
                <span>{p.hint}</span>
                {pending.length > 0 && (
                  <>
                    <span className="dim">·</span>
                    <span style={{ color: 'var(--gold-hi)' }}>待行动 {pending.length} 人</span>
                  </>
                )}
              </div>
            </div>
            <div className="ph-right">
              <Chip tone="gold" className="tiny">
                {game.aliveSeats.length}/{game.players.length} 存活
              </Chip>
            </div>
          </div>

          <div className="flow-steps">
            {STEPS.map((s) => (
              <div key={s.key} className={`fs${step === s.key ? ' active' : ''}`}>
                <span className="fs-dot" />
                <span className="fs-label">{s.label}</span>
              </div>
            ))}
          </div>

          {tab === 'control' && (
            <>
              {game.announcement?.text && (
                <div className="announce">
                  <div className="an-label">
                    <Icon.Mic size={13} />
                    AI 法官 · 当前播报
                    <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                      <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => replay(game.announcement!.text)}>
                        <Icon.Replay size={13} />
                      </button>
                      <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => setMuted(!muted)}>
                        {muted ? <Icon.VolumeOff size={13} /> : <Icon.Volume size={13} />}
                      </button>
                    </span>
                  </div>
                  <div className="an-text">{game.announcement.text}</div>
                  {'speechSynthesis' in window && !muted && (
                    <button type="button" className="btn btn-ghost voice-pause" aria-pressed={voicePaused}
                      onClick={() => {
                        if (voicePaused) window.speechSynthesis.resume();
                        else window.speechSynthesis.pause();
                        setVoicePaused(!voicePaused);
                      }}>
                      {voicePaused ? '继续播报' : '暂停播报'}
                    </button>
                  )}
                </div>
              )}

              <div className="panel">
                <div className="panel-head">
                  <Icon.Play size={15} className="gold" />
                  <span className="title">流程控制</span>
                  <span className="hint">只有你可以推进</span>
                </div>
                {phase === 'GAME_OVER' ? (
                  <div className="waiting">
                    <Icon.Flag size={16} className="gold" />
                    本局已结束
                  </div>
                ) : (
                  <>
                    <div className="btn-row" style={{ flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-gold btn-lg" disabled={!primary || !!busy} onClick={() => primary?.action()}>
                        <Icon.Chevron size={16} />
                        {primary?.label}
                      </button>
                      {phase === 'DAY_SPEECH' && (
                        <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => setSkipOpen(true)}>
                          <Icon.Timer size={16} />跳过此人发言
                        </button>
                      )}
                      {(phase.startsWith('NIGHT') || phase === 'VOTING' || phase === 'SHERIFF_ELECTION_VOTE') && (
                        <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => setSkipOpen(true)}>
                          <Icon.Timer size={16} />
                          强制跳过待定
                        </button>
                      )}
                      {cfg.selfDestructEnabled && (phase === 'DAY_SPEECH' || phase === 'PK_SPEECH') && (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          disabled={!!busy}
                          onClick={() => {
                            const seat = window.prompt('自爆狼人的座位号');
                            if (!seat) return;
                            send('selfdestruct', { seat: Number(seat) }).then((ok) => ok && toast('已记录自爆，白天结束', 'ok'));
                          }}
                        >
                          <Icon.Sparkle size={16} />记录狼人自爆
                        </button>
                      )}
                      <button type="button" className="btn btn-ghost" onClick={() => setEndOpen(true)}>
                        <Icon.Flag size={16} />结束本局
                      </button>
                    </div>
                    {pending.length > 0 && (
                      <div className="chip plain" style={{ marginTop: 10, fontSize: 13 }}>
                        尚未提交：{pending.map((x) => `${x.seat} 号`).join('、')}
                      </div>
                    )}
                    {phase === 'DAY_SPEECH' && (
                      <div className="tiny dim" style={{ marginTop: 10, lineHeight: 1.7 }}>
                        {game.speechDone ? (
                          <>本轮发言已结束（共 {game.speechOrder.length} 人），点击上方「进入投票」开始放逐投票。</>
                        ) : (
                          <>
                            自由发言阶段不倒计时、不自动推进。当前发言：
                            <b style={{ color: 'var(--gold-hi)' }}>{game.currentSpeaker ?? '—'} 号</b>
                            {game.currentSpeaker && `（${me.find((x) => x.seat === game.currentSpeaker)?.nickname ?? ''}）`}
                          </>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              {phase.startsWith('NIGHT') && (
                <div className="panel">
                  <div className="panel-head">
                    <Icon.Moon size={15} className="gold" />
                    <span className="title">夜间行动明细</span>
                    <span className="hint">仅法官可见</span>
                  </div>
                  <div className="kv-list">
                    <div className="kv">
                      <span className="k">守卫守护</span>
                      <span className="v">{judge?.night?.guard ? `${judge.night.guard.target} 号` : '未提交 / 无守卫'}</span>
                    </div>
                    <div className="kv">
                      <span className="k">狼人刀口</span>
                      <span className="v">
                        {Object.keys(judge?.night?.wolfVotes ?? {}).length
                          ? Object.entries(judge?.night?.wolfVotes ?? {})
                              .map(([seat, target]) => `${seat}号→${target}号`)
                              .join('、')
                          : '未提交'}
                      </span>
                    </div>
                    <div className="kv">
                      <span className="k">女巫用药</span>
                      <span className="v">{describeWitch(judge?.night?.witch)}</span>
                    </div>
                    <div className="kv">
                      <span className="k">预言家查验</span>
                      <span className="v">
                        {judge?.night?.seer ? `${judge.night.seer.target} 号 · ${judge.night.seer.isWolf ? '狼人' : '好人'}` : '未提交 / 无预言家'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {(phase === 'VOTING' || phase === 'VOTE_RESULT') && (
                <div className="panel">
                  <div className="panel-head">
                    <Icon.Vote size={15} className="gold" />
                    <span className="title">投票明细</span>
                    <span className="hint">{ballots.length} 票已投</span>
                  </div>
                  <div className="kv-list">
                    {ballots.map((b) => (
                      <div className="kv" key={b.seat}>
                        <span className="k">
                          {b.seat} 号 {me.find((x) => x.seat === b.seat)?.nickname ?? ''}
                        </span>
                        <span className="v">{b.target ? `投给 ${b.target} 号` : '弃票'}</span>
                      </div>
                    ))}
                  </div>
                  {!ballots.length && <div className="empty">还没有人投票</div>}
                </div>
              )}

              {(judge?.lastWordsQueue?.length ?? 0) > 0 && (
                <div className="panel">
                  <div className="panel-head">
                    <Icon.Mic size={15} className="gold" />
                    <span className="title">待发遗言</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {(judge?.lastWordsQueue ?? []).map((q) => (
                      <Chip key={q.seat} tone="gold" className="tiny">
                        {q.seat} 号（{q.reason === 'wolf' ? '狼刀' : q.reason === 'vote' ? '放逐' : '毒药'}）
                      </Chip>
                    ))}
                  </div>
                </div>
              )}

              {game.badgePending && (
                <div className="panel gold-line" role="status">
                  等待 {game.badgePending.deadSeat} 号出局警长在自己的手机上移交或撕毁警徽。
                </div>
              )}

              {phase === 'GAME_OVER' && (
                <div className="panel gold-line">
                  <div className="panel-head">
                    <Icon.Flag size={15} className="gold" />
                    <span className="title">本局结果</span>
                  </div>
                  {game.winner && <VictoryScene winner={game.winner} reason={game.winReason} />}
                  <div className="kv-list">
                    {judge?.players?.map((x) => (
                      <div className="kv" key={x.seat}>
                        <span className="k">
                          {x.seat} 号 {x.nickname}
                        </span>
                        <span className="v">
                          {x.role ? ROLE_SKINS[x.role].name : '—'} · {x.alive ? '存活' : x.death ? x.death.reason : '出局'}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="btn-row" style={{ marginTop: 12 }}>
                    <button type="button" className="btn btn-gold" disabled={!!busy} onClick={() => send('reset').then((ok) => ok && toast('已回到准备大厅', 'ok'))}>
                      <Icon.Refresh size={16} />再来一局
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'players' && (
            <div className="panel">
              <div className="panel-head">
                <Icon.Users size={15} className="gold" />
                <span className="title">玩家与身份</span>
                <span className="hint">仅法官可见完整身份</span>
              </div>
              <div className="player-rows">
                {me.map((x) => (
                  <PlayerRow key={x.seat} p={x} isSheriff={game.sheriffSeat === x.seat} />
                ))}
              </div>
            </div>
          )}

          {tab === 'log' && (
            <>
              <div className="panel">
                <div className="panel-head">
                  <Icon.List size={15} className="gold" />
                  <span className="title">全场行动记录</span>
                  <span className="hint">{judge?.audit?.length ?? 0} 条</span>
                </div>
                <div className="log" style={{ maxHeight: 420 }}>
                  {[...(judge?.audit ?? [])].reverse().map((a) => (
                    <div key={a.id} className="log-item">
                      <div className="lg-time">{clock(a.at)}</div>
                      <div className="lg-body">{a.text ?? a.action}</div>
                    </div>
                  ))}
                  {!judge?.audit?.length && <div className="empty">暂无记录</div>}
                </div>
              </div>
              <div className="panel">
                <div className="panel-head">
                  <Icon.Info size={15} className="gold" />
                  <span className="title">公开事件流</span>
                  <span className="hint">与玩家看到的一致</span>
                </div>
                <div className="log" style={{ maxHeight: 300 }}>
                  {[...game.events].reverse().map((e) => (
                    <div key={e.id} className="log-item">
                      <div className="lg-time">{clock(e.at)}</div>
                      <div className="lg-body">{e.text}</div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'rules' && (
            <div className="panel">
              <div className="panel-head">
                <Icon.Settings size={15} className="gold" />
                <span className="title">本局配置</span>
              </div>
              <div className="kv-list">
                <div className="kv">
                  <span className="k">局型</span>
                  <span className="v">{cfg.mode === 'beginner' ? '新手局' : '标准局'}</span>
                </div>
                <div className="kv">
                  <span className="k">人数</span>
                  <span className="v">{game.players.length} 人</span>
                </div>
                <div className="kv">
                  <span className="k">胜利条件</span>
                  <span className="v">{cfg.winCondition === 'border' ? '屠边' : '屠城'}</span>
                </div>
                <div className="kv">
                  <span className="k">警长</span>
                  <span className="v">{cfg.sheriffEnabled ? '启用' : '不启用'}</span>
                </div>
                <div className="kv">
                  <span className="k">自爆</span>
                  <span className="v">{cfg.selfDestructEnabled ? '允许' : '禁止'}</span>
                </div>
              </div>
              <div className="rule-line" style={{ marginTop: 12 }}>
                完整规则可在「游戏规则」页查看；本页只展示本局生效的关键配置。
              </div>
            </div>
          )}
        </div>
      </div>

      {voteConfirm && (
        <Modal title="结束发言并进入投票？" onClose={() => setVoteConfirm(false)}
          actions={<button type="button" className="btn btn-gold" disabled={!!busy}
            onClick={async () => { if (await send('advance')) setVoteConfirm(false); }}>
            确认进入投票
          </button>} />
      )}
      {skipOpen && (
        <Modal
          title="强制跳过"
          desc="跳过会把当前未行动的玩家视为放弃，并写入全场行动记录。请确认没有玩家正在操作。"
          onClose={() => setSkipOpen(false)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setSkipOpen(false)}>
                取消
              </button>
              <button type="button" className="btn btn-danger" disabled={!!busy} onClick={doSkip}>
                确认跳过
              </button>
            </>
          }
        >
          <label className="field">
            <span className="field-label">跳过原因（会记录到日志）</span>
            <input className="input" value={skipReason} onChange={(e) => setSkipReason(e.target.value)} placeholder="例如：玩家掉线，超时未操作" />
          </label>
          {pending.length > 0 && <div className="tiny dim" style={{ marginTop: 8 }}>将跳过：{pending.map((x) => `${x.seat} 号`).join('、')}</div>}
        </Modal>
      )}

      {endOpen && (
        <Modal
          title="结束本局"
          desc="提前结束会记录胜负结果并生成复盘数据，无法撤销。"
          onClose={() => setEndOpen(false)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setEndOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={!!busy}
                onClick={async () => {
                  const ok = await send('game.end', { winner: endSide, reason: endReason });
                  if (ok) setEndOpen(false);
                }}
              >
                确认结束
              </button>
            </>
          }
        >
          <div className="segmented" style={{ marginBottom: 12 }}>
            <button type="button" className={endSide === 'good' ? 'on' : ''} onClick={() => setEndSide('good')}>
              好人阵营胜
            </button>
            <button type="button" className={endSide === 'wolf' ? 'on' : ''} onClick={() => setEndSide('wolf')}>
              狼人阵营胜
            </button>
          </div>
          <label className="field">
            <span className="field-label">结束原因</span>
            <input className="input" value={endReason} onChange={(e) => setEndReason(e.target.value)} />
          </label>
        </Modal>
      )}
    </>
  );
}

function needsNightAction(player: JudgePlayer, phase: string) {
  if (!player.role) return false;
  if (phase === 'NIGHT_GUARD') return player.role === 'guard';
  if (phase === 'NIGHT_WEREWOLF') return player.role === 'wolf';
  if (phase === 'NIGHT_WITCH') return player.role === 'witch';
  if (phase === 'NIGHT_SEER') return player.role === 'seer';
  return false;
}

function describeWitch(witch: { action?: string; target?: number | null } | undefined | null) {
  if (!witch) return '未提交 / 无女巫';
  if (witch.action === 'save') return `使用解药救 ${witch.target ?? '—'} 号`;
  if (witch.action === 'poison') return `使用毒药毒杀 ${witch.target ?? '—'} 号`;
  if (witch.action === 'none') return '本夜不用药';
  return '未提交';
}

function PlayerRow({ p, isSheriff }: { p: JudgePlayer; isSheriff: boolean }) {
  const skin = p.role ? ROLE_SKINS[p.role] : null;
  const death = p.death ? `${p.death.reason} · 第 ${p.death.day} 天` : '';
  return (
    <div className={`prow${p.alive ? '' : ' dead'}`}>
      <div className="prow-seat">{p.seat}</div>
      <div className="prow-main">
        <div className="prow-name">
          {p.nickname}
          {isSheriff && (
            <span style={{ marginLeft: 6 }}>
              <Chip tone="gold" className="tiny">
                警长
              </Chip>
            </span>
          )}
          {p.revealedIdiot && (
            <span style={{ marginLeft: 6 }}>
              <Chip className="tiny">白痴翻牌</Chip>
            </span>
          )}
          {p.submitted && (
            <span style={{ marginLeft: 6 }}>
              <Chip tone="green" className="tiny">
                已行动
              </Chip>
            </span>
          )}
        </div>
        <div className="prow-sub">
          {skin ? `${skin.name} · ${CAMP_LABEL[p.camp ?? 'good']}` : '未分配'}
          {p.alive ? '' : ` · 已出局（${death}）`}
          {!p.canVote && p.alive ? ' · 无投票权' : ''}
        </div>
      </div>
      <div className="prow-role">{p.role && <img className="judge-role-thumb" src={ROLE_ART[p.role]} alt="" loading="lazy" />}</div>
    </div>
  );
}
