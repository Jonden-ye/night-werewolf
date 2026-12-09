import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import type { GameEvent, RoleKey } from '../lib/api';
import { ROLE_ART } from '../lib/werewolfArt';
import { ROLE_SKINS, CAMP_LABEL, clock, phaseLabel } from '../lib/roleMini';

/* ============================================================
   图标
   ============================================================ */

type IconProps = { size?: number; className?: string; style?: CSSProperties };

function svgProps(size: number, className?: string, style?: CSSProperties) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    style,
    'aria-hidden': true,
  };
}

export const Icon = {
  Wolf: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M4 5.5 7.6 8h8.8L20 5.5l-1 5.2c.7 1.6.8 3.2.4 5-.9 3.6-3.9 5.8-7.4 5.8S5.5 19.3 4.6 15.7c-.4-1.8-.3-3.4.4-5L4 5.5Z" />
      <path d="M8.6 12.2h.01M15.4 12.2h.01" strokeWidth={2.6} />
      <path d="M10.3 16.4 12 15.3l1.7 1.1" />
    </svg>
  ),
  Home: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1v-9.5Z" />
    </svg>
  ),
  Book: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M5 4.5h6a2 2 0 0 1 2 2v13a1.8 1.8 0 0 0-1.8-1.8H5v-13Z" />
      <path d="M19 4.5h-4a2 2 0 0 0-2 2v13a1.8 1.8 0 0 1 1.8-1.8H19v-13Z" />
    </svg>
  ),
  Mask: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M4 5h16c0 5.5-1.4 9.6-4 12.2a8.6 8.6 0 0 1-2.6 1.6 8.2 8.2 0 0 1-2.8 0 8.6 8.6 0 0 1-2.6-1.6C5.4 14.6 4 10.5 4 5Z" />
      <path d="M8.5 10.2h.01M15.5 10.2h.01" strokeWidth={2.6} />
      <path d="M9.6 14.6c1.5 1.1 3.3 1.1 4.8 0" />
    </svg>
  ),
  Users: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 20c.5-3.3 2.9-5.2 5.5-5.2s5 1.9 5.5 5.2" />
      <path d="M16 5.2a3.2 3.2 0 0 1 0 6.1M17.5 14.9c2 .5 3.5 2.3 3.9 5.1" />
    </svg>
  ),
  Play: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M8 5.5 19 12 8 18.5v-13Z" fill="currentColor" stroke="none" />
    </svg>
  ),
  Pause: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <rect x="7" y="5" width="3.6" height="14" rx="1.2" fill="currentColor" stroke="none" />
      <rect x="13.4" y="5" width="3.6" height="14" rx="1.2" fill="currentColor" stroke="none" />
    </svg>
  ),
  Replay: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5" />
      <path d="M4 4v4.2h4.2" />
    </svg>
  ),
  Volume: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M4 9.5h3L12 5.5v13L7 14.5H4v-5Z" />
      <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.6a7.6 7.6 0 0 1 0 10.8" />
    </svg>
  ),
  VolumeOff: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M4 9.5h3L12 5.5v13L7 14.5H4v-5Z" />
      <path d="m16 9.5 5 5M21 9.5l-5 5" />
    </svg>
  ),
  Chevron: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="m9 5 7 7-7 7" />
    </svg>
  ),
  Plus: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  Check: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="m4.5 12.5 4.8 4.8L19.5 7" />
    </svg>
  ),
  Crown: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M4 17.5h16l-1.4-8-4.3 3.2L12 6l-2.3 6.7L5.4 9.5 4 17.5Z" />
    </svg>
  ),
  Skull: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M6 13a6 6 0 1 1 12 0c0 1.8-1 2.8-1 4.2 0 .9-.7 1.3-1.6 1.3H8.6c-.9 0-1.6-.4-1.6-1.3 0-1.4-1-2.4-1-4.2Z" />
      <path d="M9.4 12.2h.01M14.6 12.2h.01" strokeWidth={2.6} />
      <path d="M10.5 18.5v1.6M13.5 18.5v1.6" />
    </svg>
  ),
  Vote: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M4 13.5 9 8l3.4 3.4M8.6 19.5h11.4v-4H8.6l-4.2 2 4.2 2Z" />
      <path d="m12.6 4.5 6.4 3.2-2.2 4.2-6.4-3.2 2.2-4.2Z" />
    </svg>
  ),
  Moon: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.4 8.4 0 1 0 20 14.2Z" />
    </svg>
  ),
  Sun: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M18.8 5.2l-1.6 1.6M6.8 17.2l-1.6 1.6" />
    </svg>
  ),
  Clock: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M12 7.5V12l3 1.8" />
    </svg>
  ),
  Chart: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M4.5 19.5h15" />
      <path d="M7.5 16V10M12 16V6.5M16.5 16v-4" />
    </svg>
  ),
  Settings: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <circle cx="12" cy="12" r="2.8" />
      <path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M18 6l-1.4 1.4M7.4 16.6 6 18" />
    </svg>
  ),
  Refresh: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M4.5 12a7.5 7.5 0 0 1 12.8-5.3M19.5 12a7.5 7.5 0 0 1-12.8 5.3" />
      <path d="M17.5 3.6v3.4h-3.4M6.5 20.4V17h3.4" />
    </svg>
  ),
  Lock: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </svg>
  ),
  Wifi: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M4 8.5a12 12 0 0 1 16 0M7 12a8 8 0 0 1 10 0M10 15.6a4 4 0 0 1 4 0" />
      <path d="M12 19h.01" strokeWidth={2.6} />
    </svg>
  ),
  Shield: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M12 3.5 19 6v6c0 4-3 7-7 8.5C8 19 5 16 5 12V6l7-2.5Z" />
    </svg>
  ),
  Eye: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M2.8 12S6 6.2 12 6.2 21.2 12 21.2 12 18 17.8 12 17.8 2.8 12 2.8 12Z" />
      <circle cx="12" cy="12" r="2.8" />
    </svg>
  ),
  Potion: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M9.5 3.5h5v3.2l3.2 6.2A5.2 5.2 0 0 1 12.9 20h-1.8a5.2 5.2 0 0 1-4.8-7.1l3.2-6.2V3.5Z" />
      <path d="M7.4 13.5h9.2" />
    </svg>
  ),
  Crosshair: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <circle cx="12" cy="12" r="7.5" />
      <path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  ),
  Sparkle: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M12 3.5 13.8 9l5.5 1.8-5.5 1.8L12 18l-1.8-5.4L4.7 10.8 10.2 9 12 3.5Z" />
    </svg>
  ),
  ArrowLeft: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M15 5 8 12l7 7" />
    </svg>
  ),
  Qr: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <rect x="4" y="4" width="6" height="6" rx="1" />
      <rect x="14" y="4" width="6" height="6" rx="1" />
      <rect x="4" y="14" width="6" height="6" rx="1" />
      <path d="M14 14h2v2h-2zM18 18h2v2h-2z" fill="currentColor" stroke="none" />
    </svg>
  ),
  Exit: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M14 4.5H6.5a1.5 1.5 0 0 0-1.5 1.5v12a1.5 1.5 0 0 0 1.5 1.5H14" />
      <path d="m13 8 4 4-4 4M17 12H9" />
    </svg>
  ),
  Mic: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <rect x="9.2" y="3" width="5.6" height="10.4" rx="2.8" />
      <path d="M5.5 11.4a6.5 6.5 0 0 0 13 0M12 17.9V21M8.5 21h7" />
    </svg>
  ),
  Copy: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M15 6.5A2.5 2.5 0 0 0 12.5 4H6.5A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15" />
    </svg>
  ),
  Close: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  ),
  Alert: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M12 4.2 21 19.5H3L12 4.2Z" />
      <path d="M12 10v4.4M12 17.2h.01" strokeWidth={2.2} />
    </svg>
  ),
  Hand: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M8.5 11V5.8a1.6 1.6 0 0 1 3.2 0V11m0-1.4V4.6a1.6 1.6 0 0 1 3.2 0V11m0-.9a1.6 1.6 0 0 1 3.2 0v4.6c0 4-2.6 6.8-6.4 6.8-3.3 0-5.4-1.6-6.6-4.4L4.6 15c-.5-1.1.2-2 1.2-2 .8 0 1.4.5 1.9 1.3l.8 1.3" />
    </svg>
  ),
  Target: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <circle cx="12" cy="12" r="8.4" />
      <circle cx="12" cy="12" r="4.4" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    </svg>
  ),
  Timer: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <circle cx="12" cy="13.2" r="7.4" />
      <path d="M12 9.6v3.9l2.6 1.6M9 2.6h6M12 2.6v3.2" />
    </svg>
  ),
  Flag: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M6 3.5v17" />
      <path d="M6 4.5h11.5l-2.2 4 2.2 4H6" />
    </svg>
  ),
  Info: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 11v5.4M12 7.8h.01" strokeWidth={2.2} />
    </svg>
  ),
  List: ({ size = 24, className, style }: IconProps) => (
    <svg {...svgProps(size, className, style)}>
      <path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11" />
      <path d="M4.6 6.5h.01M4.6 12h.01M4.6 17.5h.01" strokeWidth={2.6} />
    </svg>
  ),
};

/* ============================================================
   基础组件
   ============================================================ */

export function RoleGlyph({ role, size = 30 }: { role: RoleKey; size?: number }) {
  const skin = ROLE_SKINS[role];
  return (
    <span
      className="role-glyph-box"
      style={{ color: skin.color, width: size, height: size, fontSize: size * 0.46 }}
      title={skin.name}
    >
      <span style={{ fontFamily: 'var(--serif)', lineHeight: 1 }}>{skin.glyph}</span>
    </span>
  );
}

export function RoleArt({ role, className = '' }: { role: RoleKey; className?: string }) {
  return <div className={`role-art ${className}`.trim()} data-role={role} aria-hidden />;
}

export function RoleFull({ role, style }: { role: RoleKey; style?: CSSProperties }) {
  return <div className="role-full" data-role={role} style={style} aria-hidden />;
}

export function RoleCard({
  role,
  compact,
  desc,
  footer,
}: {
  role: RoleKey;
  compact?: boolean;
  desc?: string;
  footer?: ReactNode;
}) {
  const skin = ROLE_SKINS[role];
  return (
    <div
      className={`role-card illustrated-role${compact ? ' compact' : ''}`}
      style={{ ['--role-glow' as string]: skin.glow, ['--role-color' as string]: skin.color }}
    >
      <img src={ROLE_ART[role]} alt="" decoding="async" />
      <div className="role-name">{skin.name}</div>
      <div className="role-camp">{CAMP_LABEL[role === 'wolf' ? 'wolf' : 'good']}</div>
      {!compact && <div className="role-desc">{desc ?? skin.short}</div>}
      {footer}
    </div>
  );
}

export function Chip({
  children,
  tone = 'plain',
  className = '',
  style,
}: {
  children: ReactNode;
  tone?: 'gold' | 'purple' | 'green' | 'danger' | 'plain';
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span className={`chip ${tone === 'plain' ? '' : tone} ${className}`} style={style}>
      {children}
    </span>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className="switch" style={disabled ? { opacity: 0.5 } : undefined}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="track" />
      <span>{label}</span>
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button key={o.value} type="button" className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({
  value,
  min = 0,
  max = 99,
  onChange,
}: {
  value: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="stepper">
      <button type="button" disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))} aria-label="减少">
        −
      </button>
      <span className="val">{value}</span>
      <button type="button" disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} aria-label="增加">
        +
      </button>
    </div>
  );
}

export function Stat({ k, v, unit }: { k: string; v: ReactNode; unit?: string }) {
  return (
    <div className="stat">
      <div className="k">{k}</div>
      <div className="v">
        {v}
        {unit && <small>{unit}</small>}
      </div>
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <div className="section-title">{children}</div>;
}

/* ============================================================
   座位
   ============================================================ */

export interface SeatData {
  seat: number;
  nickname?: string;
  alive?: boolean;
  isSelf?: boolean;
  isSheriff?: boolean;
  revealedIdiot?: boolean;
  pending?: boolean;
  ghost?: boolean;
}

export function Seat({
  data,
  onClick,
  selected,
  selectable,
  badges,
}: {
  data: SeatData;
  onClick?: () => void;
  selected?: boolean;
  selectable?: boolean;
  badges?: ReactNode;
}) {
  const cls = [
    'seat',
    data.ghost ? 'ghost' : '',
    data.alive === false ? 'dead' : data.alive ? 'alive' : '',
    data.isSelf ? 'self' : '',
    data.isSheriff ? 'sheriff' : '',
    selected ? 'selected' : '',
    selectable ? 'selectable' : onClick ? 'clickable' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={cls} onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined}>
      {data.pending && <span className="pending" />}
      {data.isSheriff && (
        <span className="badge-corner" title="警长">
          <Icon.Crown size={13} />
        </span>
      )}
      <div className="avatar">{data.nickname ? data.nickname.slice(0, 1) : data.seat}</div>
      <div className="num">{data.seat}号</div>
      <div className="nick">{data.nickname ?? '空位'}</div>
      <div className="badges">{badges}</div>
      <div className="state">
        {data.ghost ? '空座' : data.alive === false ? '已出局' : data.alive ? '存活' : '等待'}
      </div>
    </div>
  );
}

/* ============================================================
   阶段条 & 流程
   ============================================================ */

export function PhaseBar({
  phase,
  day,
  right,
  hint,
}: {
  phase: string;
  day: number;
  right?: ReactNode;
  hint?: string;
}) {
  const p = phaseLabel(phase);
  const night = phase.startsWith('NIGHT') || phase === 'DEALING';
  return (
    <div className="phase-bar">
      <div className="ph-icon">{night ? <Icon.Moon size={20} /> : <Icon.Sun size={20} />}</div>
      <div className="ph-main">
        <div className="ph-phase">
          第 {day} 天 · {p.name}
        </div>
        <div className="ph-meta">
          <span>{hint ?? p.hint}</span>
        </div>
      </div>
      {right && <div className="ph-right">{right}</div>}
    </div>
  );
}

export function FlowSteps({ phase }: { phase: string }) {
  const steps = [
    { key: 'night', label: '夜晚行动', icon: <Icon.Moon size={17} />, active: phase.startsWith('NIGHT'), done: phase.startsWith('DAY') || phase === 'GAME_OVER' },
    {
      key: 'day',
      label: '白天发言',
      icon: <Icon.Sun size={17} />,
      active: phase === 'DAY_SPEECH' || phase === 'PK_SPEECH' || phase === 'SHERIFF_ELECTION_SPEECH',
      done: phase === 'VOTING' || phase === 'VOTE_RESULT' || phase === 'GAME_OVER',
    },
    {
      key: 'vote',
      label: '投票放逐',
      icon: <Icon.Vote size={17} />,
      active: phase === 'VOTING' || phase === 'SHERIFF_ELECTION_VOTE' || phase === 'VOTE_RESULT',
      done: phase === 'LAST_WORDS' || phase === 'HUNTER_ACTION' || phase === 'GAME_OVER',
    },
    { key: 'end', label: '结算推进', icon: <Icon.Chart size={17} />, active: phase === 'GAME_OVER' || phase === 'LAST_WORDS' || phase === 'HUNTER_ACTION', done: false },
  ];
  return (
    <div className="flow-steps">
      {steps.map((s, i) => (
        <span key={s.key} style={{ display: 'contents' }}>
          <span className={`fs-node${s.active ? ' on' : s.done ? ' done' : ''}`}>
            <span className="fs-dot">{s.icon}</span>
            {s.label}
          </span>
          {i < steps.length - 1 && <span className="fs-arrow" />}
        </span>
      ))}
    </div>
  );
}

/* ============================================================
   事件日志
   ============================================================ */

export function EventLog({ events, empty = '暂无事件' }: { events: GameEvent[]; empty?: string }) {
  const list = useMemo(() => [...events].slice(-120).reverse(), [events]);
  if (!list.length) return <div className="empty">{empty}</div>;
  return (
    <div className="log">
      {list.map((e) => {
        const warn = /出局|自爆|狼人|毒|袭击|失败|平票/.test(e.text);
        return (
          <div key={e.id} className={`log-item${warn ? ' warn' : ''}`}>
            <div className="lg-time">{clock(e.at)}</div>
            <div className="lg-body">
              <span className="dim tiny" style={{ marginRight: 6 }}>
                D{e.day}
              </span>
              {e.text}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ============================================================
   弹窗 / 提示
   ============================================================ */

export function Modal({
  title,
  desc,
  children,
  onClose,
  actions,
}: {
  title: ReactNode;
  desc?: ReactNode;
  children?: ReactNode;
  onClose: () => void;
  actions?: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-mask" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {desc && <div className="modal-desc">{desc}</div>}
        {children}
        {actions && <div className="modal-actions">{actions}</div>}
      </div>
    </div>
  );
}

type ToastKind = 'ok' | 'err' | 'info';
interface ToastItem {
  id: number;
  text: string;
  kind: ToastKind;
}

const ToastCtx = createContext<(text: string, kind?: ToastKind) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const idRef = useRef(0);

  const push = useCallback((text: string, kind: ToastKind = 'info') => {
    const id = ++idRef.current;
    setItems((prev) => [...prev.slice(-2), { id, text, kind }]);
    window.setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 2800);
  }, []);

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-host">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind === 'info' ? '' : t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  return useContext(ToastCtx);
}

/* ============================================================
   顶栏 / 背景
   ============================================================ */

export function BrandMark({ size = 34 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      className="brand-mark"
      aria-hidden
    >
      <path
        d="M24 4 41 12v12c0 10.5-7 17.6-17 20-10-2.4-17-9.5-17-20V12L24 4Z"
        stroke="currentColor"
        strokeWidth="1.4"
        opacity="0.55"
      />
      <path
        d="M11 17.5 16 21h16l5-3.5-1.6 8.2c1.2 2.6 1.4 5.3.7 8.2C34.6 39.4 29.8 42 24 42s-10.6-2.6-12.1-6.1c-.7-2.9-.5-5.6.7-8.2L11 17.5Z"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M18 28.5h.01M30 28.5h.01" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M21 33.5 24 31l3 2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

const NAV = [
  { to: '/', label: '首页', icon: Icon.Home, end: true },
  { to: '/rules', label: '游戏规则', icon: Icon.Book },
  { to: '/roles', label: '角色百科', icon: Icon.Mask },
  { to: '/join', label: '房间大厅', icon: Icon.Users },
];

export function TopBar() {
  const isHome = useLocation().pathname === '/';
  return (
    <header className={isHome ? 'topbar werewolf-home-bar' : 'topbar'}>
      <div className="topbar-inner">
        <Link to="/" className="brand">
          {isHome ? (
            <img className="home-emblem" src="/assets/werewolf/brand/wolf-emblem.webp" width={42} height={42} alt="" />
          ) : <BrandMark />}
          <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}>
            <span className="brand-name">暗夜狼人</span>
            <span className="brand-sub">线下狼人杀 · AI 语音法官</span>
          </span>
        </Link>
        <nav className="topnav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive ? 'active' : '')}>
              <n.icon size={16} />
              <span className="label">{n.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </header>
  );
}

export function AppBackground() {
  return (
    <div className="app-bg" aria-hidden>
      <div className="bg-art" />
      <div className="fog f1" />
      <div className="fog f2" />
    </div>
  );
}
