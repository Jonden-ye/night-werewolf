import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon, useToast } from '../components/ui';
import { api, saveToken } from '../lib/api';

const ART = '/assets/werewolf';

const FEATURES = [
  {
    icon: Icon.Mic,
    title: 'AI 语音法官',
    image: 'voice-judge',
    text: '语音提示行动与发言顺序，真人法官掌控节奏。',
  },
  {
    icon: Icon.Vote,
    title: '手机投票',
    image: 'mobile-voting',
    text: '扫码就座，手机投票，法官确认后统一公布。',
  },
  {
    icon: Icon.Chart,
    title: '实时战况',
    image: 'live-status',
    text: '存活、警徽与当前发言者实时同步。',
  },
  {
    icon: Icon.Book,
    title: '赛后复盘',
    image: 'game-replay',
    text: '法官可回看身份、夜间行动和投票记录。',
  },
];

export default function Home() {
  const nav = useNavigate();
  const toast = useToast();
  const [roomCode, setRoomCode] = useState('');
  const [preset, setPreset] = useState('6');
  const [starting, setStarting] = useState(false);
  const [nickname, setNickname] = useState(() => {
    try {
      return localStorage.getItem('night-werewolf.nickname') || '';
    } catch {
      return '';
    }
  });

  async function startJudgeDemo() {
    const name = nickname.trim().slice(0, 12) || '法官';
    setStarting(true);
    try {
      const res = await api.judgeDemo({ nickname: name, preset });
      saveToken(res.code, res.token);
      try {
        localStorage.setItem('night-werewolf.nickname', name);
      } catch {
        /* ignore */
      }
      nav(`/room/${res.code}`);
    } catch (err) {
      toast((err as Error).message || '开局失败', 'err');
    } finally {
      setStarting(false);
    }
  }

  return (
    <main className="werewolf-home">
      <section className="home-hero" aria-labelledby="home-title">
        <picture className="home-scene" aria-hidden="true">
          <source media="(max-width: 720px)" srcSet={`${ART}/backgrounds/home-mobile.webp`} />
          <img src={`${ART}/backgrounds/home-desktop.webp`} alt="" fetchPriority="high" />
        </picture>

        <div className="shell home-hero-inner">
          <div className="home-intro">
            <p className="home-kicker"><span aria-hidden="true" />月下推理大厅</p>
            <h1 id="home-title">暗夜狼人</h1>
            <p className="home-tagline">线下面杀发牌 · AI 语音法官</p>
            <p className="home-summary">扫码入座 · 手机投票 · 真人法官控场</p>

            <div className="home-actions">
              <Link to="/create" className="home-button home-button-gold">
                <Icon.Plus size={19} />创建房间
              </Link>
              <Link to="/join" className="home-button home-button-purple">
                <Icon.Users size={19} />加入房间
              </Link>
              <Link to="/rules" className="home-button home-button-subtle">
                <Icon.Book size={16} />查看规则
              </Link>
              <Link to="/roles" className="home-button home-button-subtle">
                <Icon.Mask size={16} />角色百科
              </Link>
            </div>

            <form className="home-quick-join" onSubmit={(event) => {
              event.preventDefault();
              if (roomCode.length === 6) nav(`/join?code=${roomCode}`);
            }}>
              <label htmlFor="home-room-code">已有房间？</label>
              <input id="home-room-code" className="input" inputMode="numeric" autoComplete="off"
                aria-label="六位房间号" placeholder="六位房间号" value={roomCode} maxLength={6}
                onChange={(event) => setRoomCode(event.target.value.replace(/\D/g, ''))} />
              <button className="home-button home-button-subtle" type="submit" disabled={roomCode.length !== 6}>
                前往入座
              </button>
            </form>
          </div>
        </div>
      </section>

      <div className="shell home-content">
        <section className="home-features" aria-labelledby="home-features-title">
          <h2 id="home-features-title">核心特色</h2>
          <div className="home-feature-grid">
            {FEATURES.map((feature) => (
              <article className="home-feature" key={feature.image}>
                <img src={`${ART}/features/${feature.image}.webp`} alt="" loading="lazy" decoding="async" />
                <div className="home-feature-copy">
                  <feature.icon size={24} />
                  <h3>{feature.title}</h3>
                  <p>{feature.text}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <div className="panel demo-entry">
          <div className="de-main">
            <div className="de-eyebrow">
              <Icon.Sparkle size={14} />
              先练一遍主持流程
            </div>
            <div className="de-title">真人法官体验</div>
            <p className="de-desc">
              你担任真人法官，其余座位由模拟玩家自动入座并配合手机投票。你可以独自完整推进一整局：播报语音、播放昼夜背景音乐、夜间代录、点名发言、确认票型直到结局。
            </p>
            <div className="de-controls">
              <input
                className="input de-nick"
                value={nickname}
                placeholder="法官昵称"
                maxLength={12}
                aria-label="你的昵称"
                onChange={(e) => setNickname(e.target.value)}
              />
              <div className="segmented de-preset" role="group" aria-label="对局人数">
                <button type="button" className={preset === '6' ? 'on' : ''} onClick={() => setPreset('6')}>
                  6 人 · 新手局
                </button>
                <button type="button" className={preset === '9' ? 'on' : ''} onClick={() => setPreset('9')}>
                  9 人 · 预女猎
                </button>
                <button type="button" className={preset === '12' ? 'on' : ''} onClick={() => setPreset('12')}>
                  12 人 · 标准局
                </button>
              </div>
              <button type="button" className="btn btn-gold" disabled={starting} onClick={startJudgeDemo}>
                {starting ? <span className="spinner" /> : <Icon.Play size={16} />}
                {starting ? '开局中…' : '以法官身份体验一局'}
              </button>
            </div>
            <div className="de-hint">
              每一步都由你手动推进，绝不自动跳阶段；进入投票环节时，模拟玩家会自动提交选票，方便你测试完整控场与音响效果。
            </div>
          </div>
        </div>

        <footer style={{ marginTop: 34, paddingTop: 16, borderTop: '1px solid rgba(107,74,143,.2)', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="tiny dim">暗夜狼人 V3.0 · 沉浸式线下面杀助手</span>
          <span className="tiny dim" style={{ marginLeft: 'auto' }}>
            本地部署，不联网也能玩
          </span>
        </footer>
      </div>
    </main>
  );
}
