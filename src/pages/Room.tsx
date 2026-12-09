import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { clearToken, readToken, api, type RulesDoc } from '../lib/api';
import { useRoom } from '../lib/useRoom';
import { Chip, Icon, Modal, useToast } from '../components/ui';
import Lobby from './Lobby';
import PlayerGame from './PlayerGame';
import JudgeConsole from './JudgeConsole';
import OfflineDirector from './OfflineDirector';
import { unlockVoice } from '../lib/speech';
import { useDirectorAudio } from '../lib/directorVoice';
import { recommendStageAudio, type BgmId } from '../lib/audioCatalog';
import type { RoomView } from '../lib/api';

function OfflineJudgeHost({
  view,
  send,
  busy,
  selfId,
}: {
  view: RoomView;
  send: (type: string, payload?: Record<string, unknown>) => Promise<boolean>;
  busy: string | null;
  selfId: string | null;
}) {
  const audio = useDirectorAudio({
    roomCode: view.code,
    audioOwner: view.audioOwner,
    onClaimDevice: (deviceId, label) => send('audio.claim', { deviceId, label }),
    onReleaseDevice: (deviceId) => send('audio.release', { deviceId }),
  });

  const gameId = view.game?.gameId ?? null;
  const prevGameId = useState<{ current: string | null }>(() => ({ current: gameId }))[0];
  useEffect(() => {
    if (prevGameId.current && prevGameId.current !== gameId) {
      // 新开一局或重回大厅时停止残留语音，不自动播放旧台词
      audio.stopVoice();
    }
    prevGameId.current = gameId;
  }, [audio, gameId, prevGameId]);

  const targetBgmId: BgmId | null = recommendStageAudio(view.status === 'lobby' ? null : view.game).recommendedBgmId;
  const prevTargetBgmRef = useRef<BgmId | null>(targetBgmId);
  useEffect(() => {
    const prev = prevTargetBgmRef.current;
    prevTargetBgmRef.current = targetBgmId;
    if (!targetBgmId || prev === targetBgmId) return;
    if (!audio.prefs.bgmAutoSwitch) return;
    if (audio.ownedByOtherDevice || audio.emergencyMuted) return;
    if (!['playing', 'loading'].includes(audio.bgmStatus)) return;
    if (audio.activeBgmId === targetBgmId) return;
    void audio.playBgm(targetBgmId);
  }, [
    targetBgmId,
    audio.prefs.bgmAutoSwitch,
    audio.ownedByOtherDevice,
    audio.emergencyMuted,
    audio.bgmStatus,
    audio.activeBgmId,
    audio.playBgm,
  ]);

  if (view.status === 'lobby') {
    return <Lobby view={view} send={send} busy={busy} isJudge selfId={selfId} audio={audio} />;
  }
  if (view.game) {
    return <OfflineDirector key={view.game.gameId} view={view} send={send} busy={busy} audio={audio} />;
  }
  return null;
}

export default function Room() {
  const { code } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const token = code ? readToken(code) : null;
  const { view, conn, error, busy, send, refresh } = useRoom(code, token, {
    onToast: (text, kind) => toast(text, kind === 'err' ? 'err' : kind === 'ok' ? 'ok' : 'info'),
  });
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [rules, setRules] = useState<RulesDoc | null>(null);
  const [copied, setCopied] = useState(false);
  const legacyJudge = view?.isJudge && view.flow !== 'offline-v3';
  useEffect(() => {
    if (!legacyJudge) return;
    window.addEventListener('pointerdown', unlockVoice, { once: true });
    return () => window.removeEventListener('pointerdown', unlockVoice);
  }, [legacyJudge]);

  useEffect(() => {
    if (conn === 'expired') {
      if (code) clearToken(code);
    }
  }, [conn, code]);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast('复制失败，请长按手动复制', 'err');
    }
  };

  if (!code) return null;

  if (!token) {
    return (
      <div className="shell narrow" style={{ paddingTop: 60 }}>
        <div className="panel" style={{ textAlign: 'center', padding: 28 }}>
          <Icon.Lock size={30} className="gold" />
          <div className="h2" style={{ fontSize: 20, marginTop: 12 }}>
            需要先加入房间
          </div>
          <p className="tiny muted" style={{ margin: '8px 0 18px', lineHeight: 1.8 }}>
            房间 {code} 需要身份凭证才能进入。请用房间号和昵称加入，或者向法官重新索要二维码。
          </p>
          <Link to={`/join?code=${code}`} className="btn btn-gold btn-block">
            加入房间 {code}
          </Link>
        </div>
      </div>
    );
  }

  if (conn === 'expired') {
    return (
      <div className="shell narrow" style={{ paddingTop: 60 }}>
        <div className="panel" style={{ textAlign: 'center', padding: 28 }}>
          <Icon.Exit size={30} style={{ color: 'var(--danger)' }} />
          <div className="h2" style={{ fontSize: 20, marginTop: 12 }}>
            身份凭证已失效
          </div>
          <p className="tiny muted" style={{ margin: '8px 0 18px', lineHeight: 1.8 }}>
            如果法官已将你移出房间，可以在开局前重新申请入座。
          </p>
          <Link to={`/join?code=${code}`} className="btn btn-gold btn-block">
            重新加入
          </Link>
        </div>
      </div>
    );
  }

  const self = view?.me ?? null;
  const isJudge = Boolean(view?.isJudge);
  const status = view?.status;

  return (
    <>
      <div className="shell" style={{ paddingTop: 12 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            marginBottom: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span className="tiny dim">房间</span>
            <button
              type="button"
              onClick={() => copy(code)}
              className="chip gold"
              style={{ cursor: 'pointer', fontFamily: 'var(--serif)', letterSpacing: 3, fontSize: 14 }}
              title="点击复制房间号"
            >
              {code}
              <Icon.Copy size={12} />
            </button>
            {copied && <span className="tiny" style={{ color: 'var(--green)' }}>已复制</span>}
            {view && <span className="tiny dim">{view.name}</span>}
          </div>

          <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            {conn === 'connecting' && <Chip tone="plain"><span className="dot live" style={{ color: 'var(--amber)' }} />连接中</Chip>}
            {conn === 'offline' && (
              <button type="button" className="chip danger" onClick={() => refresh()} style={{ cursor: 'pointer' }}>
                <span className="dot" />正在重连 · 刷新
              </button>
            )}
            {conn === 'live' && (
              <Chip tone="green">
                <span className="dot live" />
                实时同步
              </Chip>
            )}
            {view && <Chip tone="plain">{view.status === 'lobby' ? '等候开局' : view.status === 'over' ? '本局结束' : '进行中'}</Chip>}
            {view && <button type="button" className="btn btn-ghost btn-sm"
              onClick={() => api.rules(code).then((res) => setRules(res.rules)).catch((err: Error) => toast(err.message, 'err'))}>
              本局规则
            </button>}
            <button type="button" className="icon-btn" onClick={() => setLeaveOpen(true)} title="离开房间">
              <Icon.Exit size={16} />
            </button>
          </div>
        </div>

        {error && (
          <div className="chip danger" style={{ marginBottom: 12, width: '100%', justifyContent: 'center' }}>
            {error}
          </div>
        )}

        {!view && (
          <div className="panel">
            <div className="waiting">
              <span className="spinner" />
              正在读取房间信息…
            </div>
          </div>
        )}

        {view && isJudge && view.flow === 'offline-v3' && (status === 'lobby' || view.game) ? (
          <OfflineJudgeHost
            view={view}
            send={send}
            busy={busy ?? (conn !== 'live' ? 'reconnecting' : null)}
            selfId={self?.id ?? null}
          />
        ) : (
          <>
            {view && status === 'lobby' && (
              <Lobby view={view} send={send} busy={busy ?? (conn !== 'live' ? 'reconnecting' : null)} isJudge={isJudge} selfId={self?.id ?? null} />
            )}

            {view && status !== 'lobby' && view.game && (
              isJudge ? (
                <JudgeConsole view={view} send={send} busy={busy ?? (conn !== 'live' ? 'reconnecting' : null)} />
              ) : (
                <PlayerGame view={view} send={send} busy={busy ?? (conn !== 'live' ? 'reconnecting' : null)} />
              )
            )}
          </>
        )}

        {view && status !== 'lobby' && !view.game && (
          <div className="panel">
            <div className="empty">本局已结束，等待法官重开房间。</div>
          </div>
        )}
      </div>

      {rules && (
        <Modal title="本局规则" onClose={() => setRules(null)}>
          {rules.sections.map((section) => (
            <details key={section.title} className="room-rule" open={section.title === '胜利条件'}>
              <summary>{section.title}</summary>
              <ul>{section.items.map((item) => <li key={item}>{item}</li>)}</ul>
            </details>
          ))}
        </Modal>
      )}
      {leaveOpen && (
        <Modal
          title="离开房间"
          desc={
            isJudge
              ? '法官离开后房间仍会保留，玩家可继续等待。若你想彻底结束，请在法官台选择结束游戏或重置房间。'
              : '离开后你的座位会保留，重新加入同一房间可以回到原座位和身份。'
          }
          onClose={() => setLeaveOpen(false)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setLeaveOpen(false)}>
                继续留在房间
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={async () => {
                  try {
                    await api.leave(code, token);
                  } catch {
                    /* 离开失败不阻塞：本地凭证会随离开失效 */
                  }
                  setLeaveOpen(false);
                  toast('已离开房间', 'ok');
                  nav('/join', { replace: true });
                }}
              >
                确认离开
              </button>
            </>
          }
        />
      )}
    </>
  );
}
