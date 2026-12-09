import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ROLE_ORDER, type RoleMeta } from '../lib/api';
import { ROLE_ART } from '../lib/werewolfArt';
import { ROLE_SKINS } from '../lib/roleMini';
import { Chip, Icon, RoleGlyph, SectionTitle, useToast } from '../components/ui';

const FLOW: { t: string; d: string; items: string[] }[] = [
  {
    t: '一、入座与发牌',
    d: '法官创建房间并设定人数与身份构成，玩家扫码入座。开局后身份由服务端随机洗牌分配，只显示在各自手机上。',
    items: ['法官不占玩家席位，也不持有身份', '身份随机源为加密安全随机数，不接受前端指定', '玩家手机只显示自己的身份，他人身份一律不可见'],
  },
  {
    t: '二、夜晚',
    d: '全体闭眼后，法官按固定顺序依次唤醒角色，所有行动先记录、最后统一结算。',
    items: [
      '顺序：守卫 → 狼人 → 女巫 → 预言家 → 统一结算',
      '狼人内部可以看到队友与彼此的袭击意向，最高票者成为袭击目标；平票时本夜无人被袭击',
      '女巫每晚最多使用一瓶药，解药可救人（首夜可自救，之后不能自救）',
      '守卫不能连续两晚守同一人；守护与解药同时作用于同一目标时，目标仍然出局',
      '技能冲突与死亡原因都由规则引擎判定，AI 只负责朗读结果',
    ],
  },
  {
    t: '三、天亮',
    d: '法官公布昨夜出局情况，随后进入警长竞选与自由发言。',
    items: [
      '出局玩家进入遗言队列，按法官节奏发言，不限时',
      '猎人若因狼人袭击或被放逐出局，可在遗言后开枪带走一人（被女巫毒杀不能开枪）',
      '白痴首次被投票放逐时翻牌免死，之后失去投票权，但仍可发言',
    ],
  },
  {
    t: '四、警长竞选（可选）',
    d: '白天开始时未上警的玩家投票选出警长，警长拥有 1.5 票并决定发言顺序。',
    items: ['候选人先发言，再由未上警玩家投票', '最高票当选；平票进入第二轮，仍平票则本局无警长', '警长出局时可移交警徽或撕毁警徽'],
  },
  {
    t: '五、自由发言与投票',
    d: '自由发言阶段绝不倒计时、绝不自动推进，由法官手动控制“下一位”或“结束发言”。',
    items: [
      '发言顺序默认从警长指定或按座号顺序，法官可跳过（需二次确认并记录）',
      '投票所有存活玩家参与，每人一次提交后不可更改，允许弃票，不能投自己',
      '平票者进行 PK 发言后，仅对平票者进行第二轮投票；再次平票则本轮无人出局',
    ],
  },
  {
    t: '六、胜利条件',
    d: '由法官在建房时选择屠边或屠城，规则引擎每步都会检查胜负。',
    items: ['屠边：平民全灭 或 神职全灭 时狼人胜利', '屠城：好人阵营全部出局时狼人胜利', '狼人全部出局时好人胜利'],
  },
  {
    t: '七、狼人自爆（可选）',
    d: '开启后，狼人可在白天讨论阶段、投票开始前自爆。',
    items: ['自爆后不翻牌、没有遗言，白天立即终止并进入夜晚', '若自爆者持有警徽，需要移交警徽或撕毁', '投票开始后不能自爆'],
  },
];

export function Rules() {
  return (
    <div className="shell narrow rules-chamber">
      <header className="game-page-masthead">
        <div className="hero-eyebrow" style={{ marginBottom: 8 }}>
          <span className="ornament" />
          游戏规则
          <span className="ornament" />
        </div>
        <h1 className="h2" style={{ fontSize: 26, letterSpacing: 4 }}>
          规则说明
        </h1>
        <p className="tiny muted" style={{ marginTop: 8 }}>
          以下规则与规则引擎实现一致，法官台与玩家端看到的是同一套判定
        </p>
      </header>

      <div className="panel" style={{ marginBottom: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <Icon.Info size={17} className="gold" />
        <span className="tiny muted" style={{ flex: 1, minWidth: 220, lineHeight: 1.7 }}>
          具体人数与身份构成由法官在创建房间时决定；进入房间后可在“本局规则”中查看这一局的专属规则。
        </span>
        <Link to="/create" className="btn btn-ghost btn-sm">
          创建房间
        </Link>
      </div>

      <nav className="rules-index" aria-label="规则章节">
        {FLOW.map((section, index) => (
          <a key={section.t} className="btn btn-ghost btn-sm" href={`#rule-section-${index}`}>
            {section.t.split('、').at(-1)}
          </a>
        ))}
      </nav>
      {FLOW.map((s, index) => (
        <div id={`rule-section-${index}`} className="panel rule-section" key={s.t}>
          <h3>{s.t}</h3>
          <p className="tiny muted" style={{ margin: '0 0 10px', lineHeight: 1.75 }}>
            {s.d}
          </p>
          <ul>
            {s.items.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </div>
      ))}

      <SectionTitle>常见问题</SectionTitle>
      <div className="grid grid-auto">
        {[
          { q: '为什么要法官？', a: '线下狼人杀的传统由一位不参与游戏的人主持。线上化后，法官用总控台看全场信息并按按钮推进，AI 负责朗读固定台词，避免口误与漏流程。' },
          { q: '手机没电了怎么办？', a: '换一台设备用同一房间号重新加入即可回到原座位；法官也可以手动调整阶段，不会因为某人掉线卡死流程。' },
          { q: '能不能中途改配置？', a: '开局后配置锁定。若要重开，请在结束本局后由法官重置房间，或创建一个新房间。' },
        ].map((f) => (
          <div className="panel" key={f.q}>
            <div className="h3" style={{ color: 'var(--gold-hi)', marginBottom: 6 }}>
              {f.q}
            </div>
            <div className="tiny muted" style={{ lineHeight: 1.8 }}>
              {f.a}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Roles() {
  const toast = useToast();
  const [roles, setRoles] = useState<RoleMeta[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .roles()
      .then((r) => {
        setRoles(r.roles);
        setActive(r.roles[0]?.key ?? null);
      })
      .catch(() => toast('角色数据加载失败', 'err'))
      .finally(() => setLoading(false));
  }, [toast]);

  const current = roles.find((r) => r.key === active) ?? null;

  return (
    <div className="shell role-codex">
      <div style={{ textAlign: 'center', marginBottom: 20 }}>
        <div className="hero-eyebrow" style={{ marginBottom: 8 }}>
          <span className="ornament" />
          角色百科
          <span className="ornament" />
        </div>
        <h1 className="h2" style={{ fontSize: 26, letterSpacing: 4 }}>
          七种身份
        </h1>
        <p className="tiny muted" style={{ marginTop: 8 }}>
          技能、时机与冲突结算，全部由服务端规则引擎判定
        </p>
      </div>

      <div className="codex-gallery">
        {ROLE_ORDER.map((key) => {
          const skin = ROLE_SKINS[key];
          const meta = roles.find((r) => r.key === key);
          const on = active === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActive(key)}
              className="role-card illustrated-role compact"
              aria-pressed={on}
            >
              <img src={ROLE_ART[key]} alt="" loading="lazy" decoding="async" />
              <div className="role-name">{meta?.name ?? skin.name}</div>
              <div className="role-camp">{meta?.campName ?? (key === 'wolf' ? '狼人阵营' : '好人阵营')}</div>
            </button>
          );
        })}
      </div>

      {loading && <div className="empty">正在载入角色资料…</div>}

      {current && (
        <div className="judge-layout" style={{ gridTemplateColumns: 'minmax(0, 1fr) 300px' }}>
          <div className="panel gold-line">
            <div className="role-detail-head">
              <RoleGlyph role={current.key as never} size={42} />
              <div>
                <div className="rname">{current.name}</div>
                <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                  <Chip tone={current.camp === 'wolf' ? 'danger' : 'green'}>{current.campName}</Chip>
                  <Chip tone={current.god ? 'purple' : 'plain'}>{current.god ? '神职' : current.camp === 'wolf' ? '狼人' : '平民'}</Chip>
                </div>
              </div>
            </div>
            <p className="muted" style={{ margin: '0 0 12px', lineHeight: 1.8, fontSize: 13.5 }}>
              {current.summary}
            </p>
            <div className="kv-rule">
              <div className="k">行动时机</div>
              <div className="v">{current.timing}</div>
            </div>
            <div className="kv-rule">
              <div className="k">技能次数</div>
              <div className="v">{current.uses}</div>
            </div>
            <div className="kv-rule">
              <div className="k">触发条件</div>
              <div className="v">{current.trigger}</div>
            </div>
            <div className="kv-rule">
              <div className="k">出局方式</div>
              <div className="v">{current.out}</div>
            </div>
            <div className="kv-rule">
              <div className="k">胜利条件</div>
              <div className="v">{current.win}</div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="panel">
              <div className="panel-head">
                <Icon.Check size={15} className="gold" />
                <span className="title">可以做</span>
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {current.can.map((c) => (
                  <li key={c} className="tiny muted" style={{ lineHeight: 1.7 }}>
                    {c}
                  </li>
                ))}
              </ul>
            </div>
            <div className="panel">
              <div className="panel-head">
                <Icon.Close size={15} style={{ color: 'var(--danger)' }} />
                <span className="title">不能做</span>
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {current.cannot.map((c) => (
                  <li key={c} className="tiny muted" style={{ lineHeight: 1.7 }}>
                    {c}
                  </li>
                ))}
              </ul>
            </div>
            {current.conflicts.length > 0 && (
              <div className="panel">
                <div className="panel-head">
                  <Icon.Alert size={15} style={{ color: 'var(--amber)' }} />
                  <span className="title">结算冲突</span>
                </div>
                {current.conflicts.map((c) => (
                  <div key={c} className="tiny muted" style={{ lineHeight: 1.7 }}>
                    · {c}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
