import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, saveToken, type RoomConfig } from '../lib/api';
import { ROLE_ART } from '../lib/werewolfArt';
import { CAMP_LABEL, ROLE_SKINS } from '../lib/roleMini';
import { ROLE_ORDER } from '../lib/api';
import { ConfigEditor, GAME_TEMPLATES, sumRoles, validateConfig } from '../components/ConfigEditor';
import { Chip, Icon, Switch, useToast } from '../components/ui';

export default function Create() {
  const nav = useNavigate();
  const toast = useToast();
  const [name, setName] = useState('来一局暗夜狼人');
  const [nickname, setNickname] = useState(() => localStorage.getItem('night-werewolf.nickname') || '');
  const [asJudge, setAsJudge] = useState(true);
  const [config, setConfig] = useState<RoomConfig>({ ...GAME_TEMPLATES[1].config, roleCounts: { ...GAME_TEMPLATES[1].config.roleCounts } });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { errors } = useMemo(() => validateConfig(config), [config]);
  const total = sumRoles(config.roleCounts);
  const gods =
    config.roleCounts.seer + config.roleCounts.witch + config.roleCounts.hunter + config.roleCounts.idiot + config.roleCounts.guard;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!nickname.trim()) {
      setError('请填写你的昵称');
      return;
    }
    if (errors.length) {
      setError(errors[0]);
      return;
    }
    setBusy(true);
    try {
      const res = await api.createRoom({
        name: name.trim() || '暗夜狼人',
        nickname: nickname.trim(),
        asJudge,
        config,
      });
      saveToken(res.code, res.token);
      try {
        localStorage.setItem('night-werewolf.nickname', nickname.trim());
      } catch {
        /* ignore */
      }
      toast(asJudge ? '房间已创建，等玩家扫码入座' : '房间已创建，你就是房主', 'ok');
      nav(`/room/${res.code}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建失败');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell create-chamber">
      <header className="create-chamber-heading">
        <Link to="/" className="icon-btn" aria-label="返回首页">
          <Icon.ArrowLeft size={18} />
        </Link>
        <div>
          <h1 className="h2">
            创建房间
          </h1>
          <div className="tiny dim" style={{ marginTop: 2 }}>
            先定人数与身份构成，开局后不可再改
          </div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Chip tone="gold">1 房间配置</Chip>
          <Chip>2 生成房号</Chip>
          <Chip>3 玩家入座</Chip>
        </div>
      </header>

      <form onSubmit={submit} className="create-chamber-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="panel gold-line">
            <div className="panel-head">
              <Icon.Mask size={16} className="gold" />
              <span className="title">房间信息</span>
            </div>
            <div className="field">
              <label htmlFor="room-name">房间名称</label>
              <input
                id="room-name"
                className="input"
                value={name}
                maxLength={20}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：周末狼人局"
              />
              <span className="tiny dim" style={{ textAlign: 'right' }}>
                {name.length} / 20
              </span>
            </div>
            <div className="field">
              <label htmlFor="my-nickname">你的昵称</label>
              <input
                id="my-nickname"
                className="input"
                value={nickname}
                maxLength={12}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="法官/房主显示的名字"
              />
            </div>
            <Switch checked={asJudge} onChange={setAsJudge} label="我作为法官创建（不占玩家席位，使用总控台）" />
            <div className="tiny dim" style={{ marginTop: 8, lineHeight: 1.7 }}>
              法官不持有身份、不占座位，可以查看全场信息并控制每个阶段。若你也想参与游戏，请关闭此开关，由另一位朋友加入担任法官。
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <Icon.Users size={16} className="gold" />
              <span className="title">对局配置</span>
              <span className="hint">{GAME_TEMPLATES.find((t) => t.config.mode === config.mode)?.name ?? '自定义'}</span>
            </div>
            <ConfigEditor config={config} onChange={setConfig} />
          </div>
        </div>

        <aside className="create-chamber-summary">
          <div className="panel gold-line">
            <div className="panel-head">
              <Icon.Shield size={16} className="gold" />
              <span className="title">配置摘要</span>
            </div>
            <div className="stat-grid" style={{ marginBottom: 12 }}>
              <div className="stat">
                <div className="k">总人数</div>
                <div className="v">
                  {config.playerCount}
                  <small>人</small>
                </div>
              </div>
              <div className="stat">
                <div className="k">神职</div>
                <div className="v">{gods}</div>
              </div>
              <div className="stat">
                <div className="k">狼人</div>
                <div className="v">{config.roleCounts.wolf}</div>
              </div>
            </div>

            <div className="kv-list" style={{ marginBottom: 10 }}>
              {ROLE_ORDER.filter((r) => config.roleCounts[r] > 0).map((r) => (
                <div className="kv" key={r} style={{ alignItems: 'center' }}>
                  <img className="create-role-thumb" src={ROLE_ART[r]} alt="" loading="lazy" />
                  <span style={{ color: ROLE_SKINS[r].color, fontSize: 12.5 }}>{ROLE_SKINS[r].name}</span>
                  <span style={{ marginLeft: 'auto', fontFamily: 'var(--serif)', color: 'var(--gold-hi)' }}>
                    × {config.roleCounts[r]}
                  </span>
                </div>
              ))}
            </div>

            <div style={{ borderTop: '1px solid rgba(107,74,143,.24)', paddingTop: 10 }}>
              <div className="tiny dim" style={{ marginBottom: 4 }}>
                胜利条件
              </div>
              <div style={{ fontSize: 13, color: 'var(--gold-hi)' }}>
                {config.winCondition === 'border' ? '屠边：好人某一方阵营全灭' : '屠城：好人全部出局'}
              </div>
              <div className="tiny dim" style={{ marginTop: 6, lineHeight: 1.7 }}>
                {config.sheriffEnabled ? '启用警长竞选' : '无警长'} · {config.selfDestructEnabled ? '允许狼人自爆' : '禁止自爆'}
              </div>
            </div>

            <div className="tiny dim" style={{ marginTop: 10 }}>
              合计 {total} 张身份牌
            </div>

            {error && (
              <div className="chip danger" style={{ marginTop: 10, width: '100%', justifyContent: 'center' }}>
                {error}
              </div>
            )}

            <button className="btn btn-gold btn-block btn-lg" style={{ marginTop: 14 }} disabled={busy || errors.length > 0} type="submit">
              <Icon.Plus size={17} />
              {busy ? '创建中…' : '确认创建房间'}
            </button>
            <div className="tiny dim" style={{ marginTop: 8, textAlign: 'center' }}>
              创建后会生成 6 位房号与二维码
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <Icon.Sparkle size={15} className="gold" />
              <span className="title">本局身份卡</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
              {ROLE_ORDER.filter((r) => config.roleCounts[r] > 0).map((r) => (
                <div
                  key={r}
                  className="role-card illustrated-role compact"
                >
                  <img src={ROLE_ART[r]} alt="" loading="lazy" decoding="async" />
                  <div className="role-name">{ROLE_SKINS[r].name} × {config.roleCounts[r]}</div>
                  <div className="role-camp">{CAMP_LABEL[r === 'wolf' ? 'wolf' : 'good']}</div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </form>
    </main>
  );
}
