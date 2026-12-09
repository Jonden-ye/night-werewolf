import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type DevPreset, type DevState, type RoleKey } from '../lib/api';
import { ROLE_SKINS } from '../lib/roleMini';
import { Chip } from '../components/ui';

const ROLE_OPTIONS: { key: RoleKey | ''; label: string }[] = [
  { key: '', label: '随机' },
  { key: 'wolf', label: '狼人' },
  { key: 'villager', label: '平民' },
  { key: 'seer', label: '预言家' },
  { key: 'witch', label: '女巫' },
  { key: 'hunter', label: '猎人' },
  { key: 'idiot', label: '白痴' },
  { key: 'guard', label: '守卫' },
];

const PHASE_TEXT: Record<string, string> = {
  WAITING_ROOM: '等待开局',
  DEALING: '发牌',
  NIGHT_GUARD: '夜晚 · 守卫',
  NIGHT_WEREWOLF: '夜晚 · 狼人',
  NIGHT_WITCH: '夜晚 · 女巫',
  NIGHT_SEER: '夜晚 · 预言家',
  NIGHT_RESOLUTION: '夜晚 · 结算',
  DAY_ANNOUNCEMENT: '天亮公告',
  SHERIFF_ELECTION_SIGNUP: '警长报名',
  SHERIFF_ELECTION_SPEECH: '警长竞选发言',
  SHERIFF_ELECTION_VOTE: '警长投票',
  DAY_SPEECH: '自由发言',
  PK_SPEECH: 'PK 发言',
  VOTING: '放逐投票',
  VOTE_RESULT: '投票结果',
  LAST_WORDS: '遗言',
  HUNTER_ACTION: '猎人开枪',
  GAME_OVER: '结算',
};

export default function DevPlay() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [presets, setPresets] = useState<DevPreset[]>([]);
  const [preset, setPreset] = useState('9');
  const [judge, setJudge] = useState<'human' | 'ai'>('human');
  const [roles, setRoles] = useState<Record<string, RoleKey | ''>>({});
  const [token, setToken] = useState('');
  const [code, setCode] = useState('');
  const [state, setState] = useState<DevState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .health()
      .then((res) => {
        setEnabled(res.devPlay);
        if (res.devPlay) {
          return api.devPresets().then((p) => {
            setPresets(p.presets);
            setPreset(p.presets[0]?.key ?? '9');
          });
        }
        return undefined;
      })
      .catch(() => setEnabled(false));
  }, []);

  const current = useMemo(() => presets.find((p) => p.key === preset) || null, [presets, preset]);
  const seats = current?.playerCount ?? 0;

  const run = useCallback(async (fn: () => Promise<DevState | void>, label: string) => {
    setBusy(true);
    setError('');
    try {
      const next = await fn();
      if (next) setState(next);
    } catch (err) {
      setError(`${label}失败：${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }, []);

  const create = () => {
    const clean: Record<string, string> = {};
    for (const [seat, role] of Object.entries(roles)) if (role) clean[seat] = role;
    return run(async () => {
      const res = await api.devCreate({ preset, judge, roles: clean });
      setToken(res.token);
      setCode(res.code);
      return res.view;
    }, '创建测试房间');
  };

  const refresh = () => run(async () => {
    const res = await api.devState(code, token);
    return res.state;
  }, '刷新');

  if (enabled === false) {
    return (
      <main className="narrow">
        <div className="panel">
          <h2>本地试玩模式未开启</h2>
          <p className="muted">
            这个页面只有本地以开发者模式启动时才可用：<code>DEV_PLAY=1 npm start</code>（Windows PowerShell：
            <code>$env:DEV_PLAY='1'; npm start</code>）。正式启动不会注册任何 <code>/api/dev/*</code> 接口。
          </p>
          <Link className="btn btn-ghost" to="/">返回首页</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="narrow">
      <div className="panel">
        <div className="panel-head">
          <h2>本地试玩 / 开发者测试</h2>
          <Chip tone="gold">仅 DEV_PLAY=1</Chip>
        </div>
        <p className="muted">
          一键开一桌机器人，你当真人法官：可以逐阶段推进，也可以让 AI 自动跑完；支持指定座位身份、模拟断线与重连。
          这里的接口在正式启动时不存在。
        </p>

        <div className="grid grid-2" style={{ marginTop: 12 }}>
          <label className="field">
            <span>局型</span>
            <select className="select" value={preset} onChange={(e) => setPreset(e.target.value)}>
              {presets.map((p) => (
                <option key={p.key} value={p.key}>{p.label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>法官</span>
            <select className="select" value={judge} onChange={(e) => setJudge(e.target.value as 'human' | 'ai')}>
              <option value="human">我当真人法官（手动推进）</option>
              <option value="ai">AI 法官（自动推进）</option>
            </select>
          </label>
        </div>

        {seats > 0 && (
          <div style={{ marginTop: 12 }}>
            <div className="section-title">指定身份（留空 = 从剩余牌堆随机）</div>
            <div className="grid grid-auto">
              {Array.from({ length: seats }, (_, i) => i + 1).map((seat) => (
                <label className="field" key={seat}>
                  <span>{seat} 号</span>
                  <select
                    className="select"
                    value={roles[String(seat)] ?? ''}
                    onChange={(e) => setRoles((prev) => ({ ...prev, [String(seat)]: e.target.value as RoleKey | '' }))}
                  >
                    {ROLE_OPTIONS.map((o) => (
                      <option key={o.key || 'rand'} value={o.key}>{o.label}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="btn-row" style={{ marginTop: 12 }}>
          <button className="btn btn-purple" onClick={create} disabled={busy || !enabled}>
            {busy ? '处理中…' : '一键创建测试房间'}
          </button>
          {!enabled && <span className="muted">正在检测本地试玩开关…</span>}
        </div>

        {error && <div className="alert alert-danger" style={{ marginTop: 12 }}>{error}</div>}

        {code && state && (
          <div style={{ marginTop: 18 }}>
            <div className="rule-line" />
            <div className="stat-grid">
              <div className="stat"><span>房号</span><b>{code}</b></div>
              <div className="stat"><span>阶段</span><b>{PHASE_TEXT[state.phase || ''] || state.phase || '未开局'}</b></div>
              <div className="stat"><span>天数</span><b>{state.day ?? '-'}</b></div>
              <div className="stat"><span>待行动</span><b>{state.pending?.length ?? 0} 人</b></div>
              <div className="stat"><span>警长</span><b>{state.sheriff ? `${state.sheriff} 号` : '无'}</b></div>
              <div className="stat"><span>结果</span><b>{state.winner === 'wolf' ? '狼人胜' : state.winner === 'good' ? '好人胜' : '进行中'}</b></div>
            </div>

            <div className="btn-row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
              <button className="btn btn-ghost btn-sm" onClick={refresh} disabled={busy}>刷新</button>
              <button className="btn btn-gold btn-sm" onClick={() => run(async () => (await api.devStep(code, token, 1)).state, '推进')} disabled={busy || state.status === 'over'}>
                推进一跳
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => run(async () => (await api.devStep(code, token, 20)).state, '快进')} disabled={busy || state.status === 'over'}>
                快进 20 跳
              </button>
              <button className="btn btn-purple btn-sm" onClick={() => run(async () => (await api.devAutorun(code, token)).state, '自动跑完')} disabled={busy || state.status === 'over'}>
                一键跑完整局
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => run(async () => (await api.devAdvance(code, token, 'advance')).state, '法官推进')} disabled={busy || state.status === 'over'}>
                法官推进阶段
              </button>
            </div>

            <div className="rule-line" />
            <div className="section-title">玩家与身份（真人法官可见）</div>
            <div className="player-rows">
              {state.players.map((p) => {
                const skin = p.role ? ROLE_SKINS[p.role as RoleKey] : null;
                return (
                  <div className="prow" key={p.seat}>
                    <span className="prow-seat">{p.seat}</span>
                    <span className="prow-name">{p.nickname}</span>
                    <span className="prow-role">
                      {skin ? `${skin.name}` : '未知'}
                      {p.camp === 'wolf' ? ' · 狼' : p.camp === 'good' ? ' · 好人' : ''}
                    </span>
                    <span className="prow-state">
                      {p.alive ? <Chip tone="green">存活</Chip> : <Chip tone="danger">出局</Chip>}
                      {p.canVote === false && <Chip tone="plain">无票权</Chip>}
                      {p.connected ? <Chip tone="plain">在线</Chip> : <Chip tone="gold">掉线</Chip>}
                    </span>
                    <button
                      className="btn btn-ghost btn-sm"
                      disabled={busy || state.status === 'over'}
                      onClick={() => run(async () => (await api.devConnection(code, token, p.seat, !p.connected)).state, '切换连接状态')}
                    >
                      {p.connected ? '模拟掉线' : '重新连接'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="rule-line" />
            <div className="section-title">最近事件</div>
            <div className="log">
              {(state.events || []).slice(-12).reverse().map((e, i) => (
                <div className="log-item" key={`${e.id ?? i}`}>{e.text}</div>
              ))}
              {(!state.events || state.events.length === 0) && <div className="empty">还没有事件。</div>}
            </div>
          </div>
        )}

        <div className="btn-row" style={{ marginTop: 16 }}>
          {code && (
            <Link className="btn btn-ghost btn-sm" to={`/room/${code}`}>打开这桌的正式界面</Link>
          )}
          <Link className="btn btn-ghost btn-sm" to="/">返回首页</Link>
        </div>
      </div>
    </main>
  );
}
