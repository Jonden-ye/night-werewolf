import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { RoomView, RoomConfig } from '../lib/api';
import { ROLE_ORDER } from '../lib/api';
import { ROLE_SKINS } from '../lib/roleMini';
import { ConfigEditor, sumRoles, validateConfig } from '../components/ConfigEditor';
import { Chip, Icon, Modal, RoleGlyph, SectionTitle, Seat, Switch, useToast } from '../components/ui';
import { QrCode } from '../components/QrCode';
import { LobbyAudioCard, type DirectorAudioController } from '../components/DirectorAudioPanel';

export default function Lobby({
  view,
  send,
  busy,
  isJudge,
  selfId,
  audio,
}: {
  view: RoomView;
  send: (type: string, payload?: Record<string, unknown>) => Promise<boolean>;
  busy: string | null;
  isJudge: boolean;
  selfId: string | null;
  audio?: DirectorAudioController;
}) {
  const toast = useToast();
  const nav = useNavigate();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<RoomConfig>(view.config);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [kickId, setKickId] = useState<string | null>(null);
  const [copied, setCopied] = useState('');

  const players = useMemo(
    () => view.members.filter((m) => m.type === 'player').sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99)),
    [view.members],
  );
  const judge = view.members.find((m) => m.type === 'judge') ?? null;
  const kickTarget = players.find((p) => p.id === kickId && !p.ready);
  const me = view.members.find((m) => m.id === selfId) ?? null;
  const total = sumRoles(view.config.roleCounts);
  const { errors } = useMemo(() => validateConfig(view.config), [view.config]);
  const { errors: draftErrors } = useMemo(() => validateConfig(draft), [draft]);
  const inviteUrl = `${location.origin}/join?code=${view.code}`;
  const filled = players.length;
  const missing = Math.max(0, view.config.playerCount - filled);

  async function copy(text: string, tag: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(tag);
      window.setTimeout(() => setCopied(''), 1600);
    } catch {
      toast('复制失败，请长按手动复制', 'err');
    }
  }

  const seats = Array.from({ length: view.config.playerCount }, (_, i) => i + 1);

  return (
    <>
      <div className={`lobby-layout${isJudge ? ' lobby-layout-judge' : ''}`}>
        <aside style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="panel gold-line">
            <div className="panel-head">
              <Icon.Qr size={16} className="gold" />
              <span className="title">邀请玩家</span>
              <span className="hint">{filled} / {view.config.playerCount} 人</span>
            </div>
            <div style={{ textAlign: 'center', marginBottom: 12 }}>
              <div className="tiny dim" style={{ letterSpacing: 3 }}>
                房间号
              </div>
              <div
                className="display"
                style={{ fontFamily: 'var(--serif)', fontSize: 40, letterSpacing: 10, textIndent: 10, lineHeight: 1.3 }}
              >
                {view.code}
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 6 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy(view.code, 'code')}>
                  <Icon.Copy size={13} />
                  {copied === 'code' ? '已复制' : '复制房号'}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy(inviteUrl, 'url')}>
                  <Icon.Copy size={13} />
                  {copied === 'url' ? '已复制' : '复制链接'}
                </button>
              </div>
            </div>
            <QrCode text={inviteUrl} size={158} caption="手机扫码直接入座" />
            <div className="tiny dim" style={{ marginTop: 10, textAlign: 'center', lineHeight: 1.7 }}>
              同一 Wi-Fi 下用手机打开 <span style={{ color: 'var(--gold)' }}>{location.host}</span> 也可以
            </div>
          </div>

          {isJudge && (
            <div className="panel">
              <div className="panel-head">
                <Icon.Settings size={15} className="gold" />
                <span className="title">房间管理</span>
              </div>
              {!editing ? (
                <>
                  <button type="button" className="btn btn-ghost btn-block" onClick={() => { setDraft(view.config); setEditing(true); }}>
                    修改人数与身份配置
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-block"
                    style={{ marginTop: 8 }}
                    onClick={() => setConfirmDelete(true)}
                  >
                    解散房间
                  </button>
                </>
              ) : (
                <>
                  <ConfigEditor config={draft} onChange={setDraft} />
                  <div className="btn-row" style={{ marginTop: 12 }}>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>
                      取消
                    </button>
                    <button
                      type="button"
                      className="btn btn-gold btn-sm"
                      disabled={draftErrors.length > 0 || busy === 'config'}
                      onClick={async () => {
                        const ok = await send('config', { config: draft });
                        if (ok) {
                          toast('配置已更新', 'ok');
                          setEditing(false);
                        }
                      }}
                    >
                      保存配置
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </aside>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="panel">
            <div className="panel-head">
              <Icon.Users size={16} className="gold" />
              <span className="title">玩家座位</span>
              <span className="hint">
                {filled} / {view.config.playerCount} 已入座 · 在线 {view.online}
              </span>
            </div>
            <div className="seat-grid">
              {seats.map((n) => {
                const p = players.find((x) => x.seat === n);
                return (
                  <Seat
                    key={n}
                    data={{
                      seat: n,
                      nickname: p?.nickname,
                      alive: p ? true : undefined,
                      isSelf: p?.id === selfId,
                      ghost: !p,
                      pending: p ? !p.connected : false,
                    }}
                    badges={
                      p ? (
                        p.ready ? (
                          <Chip tone="green" className="tiny">
                            已准备
                          </Chip>
                        ) : (
                          <>
                            <Chip className="tiny">未准备</Chip>
                            {isJudge && (
                              <button type="button" className="btn btn-danger btn-sm" disabled={!!busy}
                                aria-label={`移出${n}号玩家${p.nickname}`} onClick={() => setKickId(p.id)}>
                                移出
                              </button>
                            )}
                          </>
                        )
                      ) : null
                    }
                  />
                );
              })}
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                marginTop: 12,
                paddingTop: 12,
                borderTop: '1px solid rgba(107,74,143,.22)',
                flexWrap: 'wrap',
              }}
            >
              <div className="tiny dim">法官</div>
              {judge ? (
                <>
                  <span style={{ fontFamily: 'var(--serif)', letterSpacing: 1.5, color: 'var(--gold-hi)' }}>{judge.nickname}</span>
                  <Chip tone={judge.connected ? 'green' : 'plain'} className="tiny">
                    <span className={`dot${judge.connected ? ' live' : ''}`} />
                    {judge.connected ? '在线' : '离线'}
                  </Chip>
                </>
              ) : (
                <span className="tiny" style={{ color: 'var(--amber)' }}>
                  还没有法官：需要一位朋友用「我是法官」加入房间
                </span>
              )}
              {missing > 0 && (
                <Chip tone="purple" className="tiny" style={{ marginLeft: 'auto' }}>
                  还差 {missing} 位玩家
                </Chip>
              )}
            </div>
          </div>

          {isJudge && audio && view.flow === 'offline-v3' && <LobbyAudioCard audio={audio} />}

          {isJudge ? (
            <div className="panel gold-line">
              <div className="panel-head">
                <Icon.Play size={15} className="gold" />
                <span className="title">开始这一局</span>
              </div>
              <div className="kv-list" style={{ marginBottom: 12 }}>
                <div className="kv">
                  <span className="k">身份构成</span>
                  <span className="v">{ROLE_ORDER.filter((r) => view.config.roleCounts[r] > 0).map((r) => `${ROLE_SKINS[r].name}×${view.config.roleCounts[r]}`).join(' · ')}</span>
                </div>
                <div className="kv">
                  <span className="k">胜利条件</span>
                  <span className="v">{view.config.winCondition === 'border' ? '屠边' : '屠城'}</span>
                </div>
                <div className="kv">
                  <span className="k">可选规则</span>
                  <span className="v">
                    {view.config.sheriffEnabled ? '警长竞选' : '无警长'} · {view.config.selfDestructEnabled ? '允许自爆' : '禁止自爆'}
                  </span>
                </div>
                <div className="kv">
                  <span className="k">准备情况</span>
                  <span className="v">
                    {players.filter((p) => p.ready).length} / {players.length} 人已准备
                  </span>
                </div>
              </div>

              {errors.length > 0 && (
                <div className="chip danger" style={{ width: '100%', justifyContent: 'center', marginBottom: 10 }}>
                  {errors[0]}
                </div>
              )}
              {total !== view.config.playerCount && (
                <div className="chip danger" style={{ width: '100%', justifyContent: 'center', marginBottom: 10 }}>
                  角色总数 {total} 与玩家人数 {view.config.playerCount} 不一致
                </div>
              )}

              {view.flow === 'offline-v3' && me?.isOwner && !view.judge && <button type="button" className="btn btn-ghost btn-block" disabled={!!busy} onClick={() => send('judge.invite')}>生成一次性法官邀请码</button>}
              <button
                type="button"
                className="btn btn-gold btn-block btn-lg"
                disabled={!view.canStart || !!busy || (view.flow === 'offline-v3' && !isJudge)}
                onClick={async () => {
                  const ok = await send('start');
                  if (!ok) toast('无法开始，请检查人数与配置', 'err');
                }}
              >
                <Icon.Play size={16} />
                {busy === 'start' ? '正在发牌…' : '开始游戏并随机发牌'}
              </button>
              <div className="tiny dim" style={{ marginTop: 8, textAlign: 'center' }}>
                {!judge && view.judge === null
                  ? '需要有一名法官在场才能开始'
                  : filled !== view.config.playerCount
                    ? `还有 ${missing} 个座位没有玩家，可以先把座位空着开始吗？不可以——请补满或修改人数`
                    : '身份牌由服务端加密随机数洗牌，前端无法指定'}
              </div>
            </div>
          ) : (
            <div className="panel gold-line">
              <div className="panel-head">
                <Icon.Hand size={15} className="gold" />
                <span className="title">等候开局</span>
              </div>
              <div className="waiting">
                <span className={`dot${me?.ready ? '' : ' live'}`} style={{ color: me?.ready ? 'var(--green)' : 'var(--amber)' }} />
                {me?.ready ? '你已准备，等待法官开始' : '点下方按钮准备，法官会等你和同桌一起开局'}
              </div>
              <button
                type="button"
                className={me?.ready ? 'btn btn-ghost btn-block' : 'btn btn-gold btn-block'}
                disabled={busy === 'ready'}
                onClick={() => send('ready')}
              >
                <Icon.Check size={16} />
                {me?.ready ? '取消准备' : '我准备好了'}
              </button>
              <div className="tiny dim" style={{ marginTop: 10, lineHeight: 1.7 }}>
                开局后你的身份会出现在这台手机上，请避免让其他人看到屏幕。
              </div>
            </div>
          )}

          {!isJudge && (
            <div className="panel">
              <div className="panel-head">
                <Icon.Settings size={15} className="gold" />
                <span className="title">本局配置</span>
              </div>
              <div className="kv-list">
                <div className="kv">
                  <span className="k">人数</span>
                  <span className="v">{view.config.playerCount} 人（{view.config.winCondition === 'border' ? '屠边' : '屠城'}局）</span>
                </div>
                <div className="kv">
                  <span className="k">身份</span>
                  <span className="v">{ROLE_ORDER.filter((r) => view.config.roleCounts[r] > 0).map((r) => `${ROLE_SKINS[r].name}×${view.config.roleCounts[r]}`).join(' · ')}</span>
                </div>
                <div className="kv">
                  <span className="k">可选规则</span>
                  <span className="v">
                    {view.config.sheriffEnabled ? '警长竞选' : '无警长'} · {view.config.selfDestructEnabled ? '允许自爆' : '禁止自爆'}
                  </span>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, marginTop: 12 }}>
                {ROLE_ORDER.filter((r) => view.config.roleCounts[r] > 0).map((r) => (
                  <div className="role-mini" key={r} style={{ padding: '8px 10px' }}>
                    <div className="rm-head">
                      <RoleGlyph role={r} size={24} />
                      <span className="rm-name" style={{ fontSize: 13 }}>
                        {ROLE_SKINS[r].name}
                      </span>
                      <span className="rm-count" style={{ fontSize: 12 }}>
                        ×{view.config.roleCounts[r]}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <SectionTitle>开局前检查</SectionTitle>
      <div className="grid grid-auto">
        {[
          { t: '坐好再说名字', d: '昵称最好让同桌一眼认出你，比如“靠窗那位”“小满”。' },
          { t: '手机静音', d: '把手机调成静音，屏幕朝上放在自己面前。' },
          { t: '法官先看规则', d: '第一次当法官的话，先翻一遍规则页的夜间顺序与投票规则。' },
        ].map((x) => (
          <div className="panel" key={x.t}>
            <div className="h3" style={{ color: 'var(--gold-hi)', marginBottom: 4, fontFamily: 'var(--serif)', letterSpacing: 1.2 }}>
              {x.t}
            </div>
            <div className="tiny muted" style={{ lineHeight: 1.7 }}>
              {x.d}
            </div>
          </div>
        ))}
      </div>

      {kickTarget && isJudge && (
        <Modal title="移出玩家" desc={`将 ${kickTarget.seat} 号玩家「${kickTarget.nickname}」移出房间？其他玩家可以加入这个空位。`}
          onClose={() => setKickId(null)}
          actions={<>
            <button type="button" className="btn btn-ghost" onClick={() => setKickId(null)}>取消</button>
            <button type="button" className="btn btn-danger" disabled={!!busy} onClick={async () => {
              const ok = await send('kick', { memberId: kickTarget.id });
              setKickId(null);
              if (ok) toast('玩家已移出', 'ok');
            }}>确认移出</button>
          </>}
        />
      )}
      {confirmDelete && (
        <Modal
          title="解散房间"
          desc="解散后所有玩家会离开，房间号立即失效。此操作不可撤销。"
          onClose={() => setConfirmDelete(false)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={async () => {
                  await send('delete');
                  setConfirmDelete(false);
                  nav('/join', { replace: true });
                }}
              >
                确认解散
              </button>
            </>
          }
        />
      )}
    </>
  );
}
