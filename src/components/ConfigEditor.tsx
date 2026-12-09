import { useMemo } from 'react';
import type { RoleCounts, RoleKey, RoomConfig } from '../lib/api';
import { ROLE_ORDER } from '../lib/api';
import { ROLE_SKINS } from '../lib/roleMini';
import { Chip, RoleGlyph, Segmented, Stepper, Switch } from './ui';

export const GAME_TEMPLATES: {
  key: 'beginner' | 'standard' | 'nine' | 'ten';
  name: string;
  desc: string;
  config: RoomConfig;
}[] = [
  {
    key: 'beginner',
    name: '新手局 · 6 人',
    desc: '狼 2 · 民 2 · 预 1 · 女 1 · 屠城 · 无警长 · 无自爆',
    config: {
      mode: 'beginner',
      playerCount: 6,
      roleCounts: { wolf: 2, villager: 2, seer: 1, witch: 1, hunter: 0, idiot: 0, guard: 0 },
      winCondition: 'city',
      sheriffEnabled: false,
      selfDestructEnabled: false,
      totalRoles: 6,
    },
  },
  {
    key: 'standard',
    name: '标准局 · 12 人',
    desc: '狼 4 · 民 4 · 预 1 · 女 1 · 猎 1 · 白痴 1 · 屠边 · 有警长 · 可自爆',
    config: {
      mode: 'standard',
      playerCount: 12,
      roleCounts: { wolf: 4, villager: 4, seer: 1, witch: 1, hunter: 1, idiot: 1, guard: 0 },
      winCondition: 'border',
      sheriffEnabled: true,
      selfDestructEnabled: true,
      totalRoles: 12,
    },
  },
  {
    key: 'nine',
    name: '9 人局',
    desc: '狼 3 · 民 3 · 预 1 · 女 1 · 猎 1 · 屠边 · 有警长',
    config: {
      mode: 'custom',
      playerCount: 9,
      roleCounts: { wolf: 3, villager: 3, seer: 1, witch: 1, hunter: 1, idiot: 0, guard: 0 },
      winCondition: 'border',
      sheriffEnabled: true,
      selfDestructEnabled: true,
      totalRoles: 9,
    },
  },
  {
    key: 'ten',
    name: '10 人守卫局',
    desc: '狼 3 · 民 3 · 预 1 · 女 1 · 猎 1 · 守 1 · 屠边 · 有警长',
    config: {
      mode: 'custom',
      playerCount: 10,
      roleCounts: { wolf: 3, villager: 3, seer: 1, witch: 1, hunter: 1, idiot: 0, guard: 1 },
      winCondition: 'border',
      sheriffEnabled: true,
      selfDestructEnabled: true,
      totalRoles: 10,
    },
  },
];

export function sumRoles(counts: RoleCounts) {
  return ROLE_ORDER.reduce((n, k) => n + (counts[k] || 0), 0);
}

export function validateConfig(config: RoomConfig): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const total = sumRoles(config.roleCounts);
  if (config.playerCount < 4) errors.push('至少需要 4 名玩家');
  if (config.playerCount > 30) errors.push('最多支持 30 名玩家');
  if (total !== config.playerCount) errors.push(`角色总数（${total}）与玩家人数（${config.playerCount}）不一致`);
  if ((config.roleCounts.wolf || 0) < 1) errors.push('至少需要 1 名狼人');
  if ((config.roleCounts.villager || 0) < 1) errors.push('至少需要 1 名平民（屠边局必须保留平民）');
  const gods =
    (config.roleCounts.seer || 0) +
    (config.roleCounts.witch || 0) +
    (config.roleCounts.hunter || 0) +
    (config.roleCounts.idiot || 0) +
    (config.roleCounts.guard || 0);
  if (gods < 1) errors.push('至少需要 1 个神职（屠边局必须保留神职）');
  if ((config.roleCounts.wolf || 0) > 10) errors.push('狼人数量过多');
  if (config.playerCount < 6) warnings.push('少于 6 人时体验会明显下降，建议 6 人以上');
  if (config.playerCount >= 6 && (config.roleCounts.wolf || 0) >= gods + (config.roleCounts.villager || 0))
    warnings.push('狼人数量已达到或超过好人数量，开局即接近狼人胜利');
  if (config.winCondition === 'border' && (config.roleCounts.villager || 0) === 0)
    warnings.push('屠边局没有平民，好人容错极低');
  return { errors, warnings };
}

export function ConfigEditor({
  config,
  onChange,
  disabled,
}: {
  config: RoomConfig;
  onChange: (next: RoomConfig) => void;
  disabled?: boolean;
}) {
  const { errors, warnings } = useMemo(() => validateConfig(config), [config]);
  const total = sumRoles(config.roleCounts);
  const gods =
    config.roleCounts.seer + config.roleCounts.witch + config.roleCounts.hunter + config.roleCounts.idiot + config.roleCounts.guard;
  const good = gods + config.roleCounts.villager;

  function patch(p: Partial<RoomConfig>) {
    onChange({ ...config, ...p });
  }

  function setRole(role: RoleKey, value: number) {
    const roleCounts = { ...config.roleCounts, [role]: Math.max(0, value) };
    const nextTotal = sumRoles(roleCounts);
    onChange({
      ...config,
      mode: 'custom',
      roleCounts,
      totalRoles: nextTotal,
      playerCount: nextTotal,
    });
  }

  function setPlayerCount(n: number) {
    const next = Math.max(4, Math.min(30, n));
    onChange({ ...config, playerCount: next, mode: 'custom' });
  }

  function applyTemplate(key: 'beginner' | 'standard' | 'nine' | 'ten') {
    const t = GAME_TEMPLATES.find((x) => x.key === key);
    if (t) onChange({ ...t.config, roleCounts: { ...t.config.roleCounts } });
  }

  return (
    <div>
      <div className="field">
        <span className="field-label">对局模板</span>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
          {GAME_TEMPLATES.map((t) => (
            <button
              key={t.key}
              type="button"
              disabled={disabled}
              onClick={() => applyTemplate(t.key)}
              style={{
                textAlign: 'left',
                padding: '10px 12px',
                borderRadius: 12,
                cursor: 'pointer',
                border: `1px solid ${config.mode === t.config.mode && t.key !== 'nine' && t.key !== 'ten' ? 'rgba(217,179,104,.55)' : 'rgba(107,74,143,.28)'}`,
                background:
                  config.mode === t.config.mode && t.key !== 'nine' && t.key !== 'ten'
                    ? 'linear-gradient(180deg, rgba(58,44,32,.7), rgba(28,20,34,.9))'
                    : 'rgba(18,13,26,.6)',
                color: 'var(--text)',
                minHeight: 66,
              }}
            >
              <div style={{ fontFamily: 'var(--serif)', fontSize: 14, letterSpacing: 1, color: 'var(--gold-hi)' }}>{t.name}</div>
              <div className="tiny dim" style={{ marginTop: 4, lineHeight: 1.5 }}>
                {t.desc}
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field-label">玩家总人数</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Stepper value={config.playerCount} min={4} max={30} onChange={setPlayerCount} />
          <span className="tiny dim">推荐 8–18 人，标准局常见 12 人</span>
        </div>
      </div>

      <div className="field">
        <span className="field-label">角色配置（每种身份的牌数）</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          {ROLE_ORDER.map((role) => {
            const skin = ROLE_SKINS[role];
            const max = role === 'wolf' || role === 'villager' ? 12 : 1;
            return (
              <div
                key={role}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 10px',
                  borderRadius: 10,
                  border: '1px solid rgba(107,74,143,.24)',
                  background: 'rgba(16,11,24,.5)',
                }}
              >
                <RoleGlyph role={role} size={28} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <span style={{ fontFamily: 'var(--serif)', fontSize: 14, letterSpacing: 1.4, color: 'var(--gold-hi)' }}>
                      {skin.name}
                    </span>
                    <Chip tone={role === 'wolf' ? 'danger' : 'plain'} className="tiny">
                      {role === 'wolf' ? '狼人' : skin.key === 'villager' ? '平民' : '神职'}
                    </Chip>
                  </div>
                  <div className="tiny dim" style={{ marginTop: 1 }}>
                    {skin.short}
                  </div>
                </div>
                <Stepper
                  value={config.roleCounts[role] || 0}
                  min={0}
                  max={max}
                  onChange={(v) => setRole(role, v)}
                />
              </div>
            );
          })}
        </div>
      </div>

      <div className="field">
        <span className="field-label">胜利条件</span>
        <Segmented<'city' | 'border'>
          value={config.winCondition}
          onChange={(v) => patch({ winCondition: v })}
          options={[
            { value: 'border', label: '屠边（平民或神职全灭）' },
            { value: 'city', label: '屠城（好人全灭）' },
          ]}
        />
        <div className="tiny dim">
          {config.winCondition === 'border'
            ? '屠边：平民全灭 或 神职全灭 时狼人胜利；狼人全灭时好人胜利。'
            : '屠城：好人阵营全部出局时狼人胜利；狼人全部出局时好人胜利。'}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Switch
          checked={config.sheriffEnabled}
          onChange={(v) => patch({ sheriffEnabled: v })}
          label="启用警长竞选（警长票 1.5，可移交警徽）"
        />
        <Switch
          checked={config.selfDestructEnabled}
          onChange={(v) => patch({ selfDestructEnabled: v })}
          label="允许狼人白天自爆（投票前生效，立即入夜）"
        />
      </div>

      <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Chip tone={total === config.playerCount ? 'green' : 'danger'}>
            角色总数 {total} / 玩家 {config.playerCount}
          </Chip>
          <Chip tone={good > config.roleCounts.wolf ? 'plain' : 'danger'}>好人 {good}</Chip>
          <Chip tone="danger">狼人 {config.roleCounts.wolf}</Chip>
        </div>
        {errors.map((e) => (
          <div key={e} className="tiny" style={{ color: '#ffc7cf' }}>
            · {e}
          </div>
        ))}
        {!errors.length && warnings.map((w) => (
          <div key={w} className="tiny" style={{ color: 'var(--amber)' }}>
            · {w}
          </div>
        ))}
        {!errors.length && !warnings.length && (
          <div className="tiny" style={{ color: '#9de6c8' }}>
            · 配置合法，可以开始
          </div>
        )}
      </div>
    </div>
  );
}
