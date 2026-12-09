import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api, readToken, saveToken } from '../lib/api';
import { Icon, SectionTitle, Segmented, useToast } from '../components/ui';

export default function Join() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const loc = useLocation();
  const toast = useToast();
  const [code, setCode] = useState(params.get('code')?.replace(/\D/g, '').slice(0, 6) ?? '');
  const [nickname, setNickname] = useState('');
  const [judgeInvite, setJudgeInvite] = useState('');
  const [type, setType] = useState<'player' | 'judge'>('player');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const existing = code.length === 6 ? readToken(code) : null;

  useEffect(() => {
    const saved = localStorage.getItem('night-werewolf.nickname');
    if (saved) setNickname(saved);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (code.length !== 6) {
      setError('房间号是 6 位数字');
      return;
    }
    if (!nickname.trim()) {
      setError('请填写你的昵称');
      return;
    }
    setBusy(true);
    try {
      const res = await api.joinRoom(code, { nickname: nickname.trim(), type, judgeInvite: type === 'judge' ? judgeInvite.trim() : undefined, token: type === 'judge' ? existing ?? undefined : undefined });
      saveToken(code, res.token);
      try {
        localStorage.setItem('night-werewolf.nickname', nickname.trim());
      } catch {
        /* ignore */
      }
      nav(`/room/${code}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '加入失败');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shell narrow join-chamber">
      <header className="game-page-masthead">
        <div className="hero-eyebrow" style={{ marginBottom: 10 }}>
          <span className="ornament" />
          房间大厅
          <span className="ornament" />
        </div>
        <h1 className="h2" style={{ fontSize: 26, letterSpacing: 4 }}>
          加入一局
        </h1>
        <p className="tiny muted" style={{ marginTop: 8 }}>
          输入法官给你的 6 位房间号，或直接扫描法官台/大屏上的二维码
        </p>
      </header>

      <form className="panel" onSubmit={submit}>
        <div className="field">
          <label htmlFor="code">房间号</label>
          <input
            id="code"
            className="input"
            style={{ fontFamily: 'var(--serif)', fontSize: 22, letterSpacing: 10, textAlign: 'center' }}
            inputMode="numeric"
            value={code}
            maxLength={6}
            placeholder="000000"
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            autoFocus={!code}
          />
        </div>

        <div className="field">
          <label htmlFor="nickname">你的昵称</label>
          <input
            id="nickname"
            className="input"
            value={nickname}
            maxLength={12}
            placeholder="例如：小满 / 老 K"
            onChange={(e) => setNickname(e.target.value)}
          />
          <span className="tiny dim">最多 12 个字，同桌的人都会看到这个名字</span>
        </div>

        <div className="field">
          <span className="field-label">身份</span>
          <Segmented<'player' | 'judge'>
            value={type}
            onChange={setType}
            options={[
              { value: 'player', label: '我是玩家' },
              { value: 'judge', label: '我是法官' },
            ]}
          />
          <span className="tiny dim">
            {type === 'player'
              ? '玩家自动入座并获得一张随机身份牌，身份只显示在你自己手机上。'
              : '法官不占玩家席位、不持有身份，只使用总控台查看全场与推进流程。'}
          </span>
        </div>

        {type === 'judge' && <div className="field">
          <label htmlFor="judge-invite">法官邀请码</label>
          <input id="judge-invite" className="input" value={judgeInvite} onChange={(e) => setJudgeInvite(e.target.value)} autoComplete="off" />
        </div>}

        {error && (
          <div className="chip danger" style={{ marginBottom: 12, width: '100%', justifyContent: 'center' }}>
            {error}
          </div>
        )}

        <button className="btn btn-gold btn-block btn-lg" type="submit" disabled={busy}>
          {busy ? '正在加入…' : type === 'judge' ? '进入法官台' : '加入房间'}
        </button>

        {existing && (
          <button
            type="button"
            className="btn btn-ghost btn-block"
            style={{ marginTop: 10 }}
            onClick={() => nav(`/room/${code}`, { replace: true })}
          >
            <Icon.Refresh size={15} />
            用上次的身份回到房间 {code}
          </button>
        )}

        <div className="tiny dim" style={{ marginTop: 12, textAlign: 'center', lineHeight: 1.7 }}>
          {loc.state && (loc.state as { msg?: string }).msg ? (loc.state as { msg?: string }).msg : '还没有房间？'} ·{' '}
          <Link to="/create" style={{ color: 'var(--gold)' }}>
            创建房间
          </Link>
        </div>
      </form>

      <SectionTitle>游戏前提示</SectionTitle>
      <div className="grid grid-auto">
        {[
          { t: '先到先入座', d: '座位按加入顺序自动分配，人数上限由法官设定。' },
          { t: '身份保密', d: '你的身份只在手机上显示，请勿把屏幕给其他人看。' },
          { t: '断线可恢复', d: '切出微信或锁屏后回来，会自动回到原座位和身份。' },
        ].map((x) => (
          <div className="panel" key={x.t}>
            <div className="h3" style={{ color: 'var(--gold-hi)', fontFamily: 'var(--serif)', letterSpacing: 1.4 }}>
              {x.t}
            </div>
            <div className="tiny muted" style={{ marginTop: 4, lineHeight: 1.7 }}>
              {x.d}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
