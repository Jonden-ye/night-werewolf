export type RoleKey = 'wolf' | 'villager' | 'seer' | 'witch' | 'hunter' | 'idiot' | 'guard';

export type RoleCounts = Record<RoleKey, number>;

export interface RoomConfig {
  mode: 'beginner' | 'standard' | 'custom';
  playerCount: number;
  roleCounts: RoleCounts;
  winCondition: 'city' | 'border';
  sheriffEnabled: boolean;
  selfDestructEnabled: boolean;
  totalRoles: number;
}

export interface RoleMeta {
  key: RoleKey;
  name: string;
  camp: 'wolf' | 'good';
  campName: string;
  god: boolean;
  maxCount: number;
  art: string;
  tagline: string;
  color: string;
  summary: string;
  timing: string;
  can: string[];
  cannot: string[];
  uses: string;
  trigger: string;
  out: string;
  win: string;
  conflicts: string[];
}

export interface MemberView {
  id: string;
  nickname: string;
  type: 'judge' | 'player';
  seat: number | null;
  connected: boolean;
  ready: boolean;
  isOwner: boolean;
  isJudge: boolean;
  isBot?: boolean;
}

export interface PlayerView {
  seat: number;
  nickname: string;
  alive: boolean;
  isSelf: boolean;
  isSheriff: boolean;
  revealedIdiot: boolean;
  deadReason: string | null;
}

export interface VoteCount {
  seat: number;
  votes: number;
}

export interface VoteResult {
  counts: VoteCount[];
  topSeats: number[];
  max: number;
  tie: boolean;
  cast: number;
  abstain: number;
  totalWeight: number;
}

export interface VoteView {
  round: number;
  open: boolean;
  revealed: boolean;
  candidates: number[] | null;
  ballots: Record<string, number | null> | null;
  result: VoteResult | null;
  progress: { eligible: number; voted: number } | null;
  myVote?: number | null;
}

export interface TaskView {
  type:
    | 'wait'
    | 'guard'
    | 'wolf'
    | 'witch'
    | 'seer'
    | 'vote'
    | 'sheriff-signup'
    | 'sheriff-direction'
    | 'sheriff-vote'
    | 'hunter'
    | 'last-words'
    | 'speaking';
  targets?: number[];
  submitted?: boolean;
  blocked?: number | null;
  teammates?: { seat: number; alive: boolean; vote: number | null; submitted?: boolean }[];
  gameId?: string;
  locked?: boolean;
  myVote?: number | null;
  antidote?: boolean;
  poison?: boolean;
  wolfTarget?: number | null;
  selfSaveAllowed?: boolean;
  todayCheck?: { target: number; isWolf: boolean } | null;
  history?: { day: number; target: number; isWolf: boolean }[];
  round?: number;
  signedUp?: boolean;
  canVote?: boolean;
}

export interface GameEvent {
  id: number;
  at: number;
  day: number;
  type: string;
  text: string;
  seat: number | null;
}

export interface JudgePlayer extends PlayerView {
  role: RoleKey;
  camp: 'wolf' | 'good';
  death: { day: number; reason: string } | null;
  canVote: boolean;
  shotUsed: boolean;
  actions: { label: string; day: number }[];
  submitted: boolean;
}

export interface PublishedVote {
  day: number;
  kind: 'exile' | 'sheriff';
  round: number;
  result: VoteResult;
  ballots: Record<string, number | null>;
  sheriffSeat: number | null;
}

export interface JudgeView {
  nightSteps?: { phase: string; role: RoleKey }[];
  nightAction?: { role: RoleKey; seat: number | null; recorded: boolean } | null;
  nightPreview?: { deaths: { seat: number; reason: string }[]; saveUsed: boolean; poisonTarget: number | null } | null;
  winDraft?: { winner: 'good' | 'wolf'; reason: string } | null;
  players: JudgePlayer[];
  night: {
    guard: { target: number; bySeat: number } | null;
    wolfVotes: Record<string, number | null>;
    wolfTarget: number | null;
    records?: Partial<Record<RoleKey, { action: string; target: number | null }>>;
    witch: { action: string; target: number | null; bySeat: number } | null;
    seer: { target: number; bySeat: number; isWolf: boolean } | null;
    resolved: Record<string, unknown> | null;
  } | null;
  witch: { antidote: boolean; poison: boolean };
  guard: { lastTarget: number | null };
  seerChecks: { day: number; target: number; isWolf: boolean }[];
  vote: VoteView & { eligible: number[] } | null;
  sheriff: { seat: number | null; candidates: number[]; votes: Record<string, number | null>; round: number; result: VoteResult | null };
  lastWordsQueue: { seat: number; reason: string }[];
  hunterQueue: { seat: number; reason: string }[];
  audit: {
    id: number;
    at: number;
    action: string;
    text?: string;
    reason: string;
    judgeMemberId: string | null;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
  }[];
  events: GameEvent[];
  config: RoomConfig;
  forcedSkips: { phase: string; seats: number[]; reason: string; at: number }[];
  summary:
    | { seat: number; nickname: string; role: RoleKey; camp: 'wolf' | 'good'; alive: boolean; death: { reason: string } | null }[]
    | null;
}

export interface GameView {
  gameId?: string;
  stateVersion?: number;
  ballotId?: string | null;
  publishedVotes?: PublishedVote[];
  revealedRoles?: { seat: number; nickname: string; role: RoleKey; alive: boolean }[];
  phase: string;
  phaseName: string;
  phaseShort: string;
  phaseHint: string;
  isNight: boolean;
  day: number;
  announcement: { id: number; text: string; day: number; phase: string } | null;
  aliveSeats: number[];
  deadSeats: number[];
  players: PlayerView[];
  sheriffSeat: number | null;
  badgePending: { deadSeat: number } | null;
  currentSpeaker: number | null;
  speechDone?: boolean;
  speechOrder: number[];
  speechIndex: number;
  vote: VoteView | null;
  progress: { eligible: number; voted: number } | null;
  winner: 'good' | 'wolf' | null;
  winReason: string | null;
  events: GameEvent[];
  myTask: TaskView | null;
  pendingSeats: number[];
  sheriffElection: { enabled: boolean; done: boolean; candidates: number[]; round: number; result: VoteResult | null } | null;
  myRole?: RoleKey | null;
  mySeat?: number;
  myAlive?: boolean;
  myCanVote?: boolean;
  wolfTeam?: { seat: number; alive: boolean }[];
  seerChecks?: { day: number; target: number; isWolf: boolean }[];
  witch?: { antidote: boolean; poison: boolean };
  hunterShotUsed?: boolean;
  judge?: JudgeView;
}

export interface RoomView {
  flow?: 'legacy' | 'offline-v3';
  code: string;
  name: string;
  status: 'lobby' | 'playing' | 'over';
  createdAt: number;
  ownerId: string | null;
  judgeId: string | null;
  seatsFilled: number;
  config: RoomConfig;
  members: MemberView[];
  judge: { id: string; nickname: string; connected: boolean } | null;
  canStart: boolean;
  online: number;
  me: MemberView | null;
  isJudge: boolean;
  audioOwner?: { deviceId: string; label: string; claimedAt: number } | null;
  demo?: { single: true; tick: number; paused: boolean; fast?: boolean; startedAt: number } | null;
  game?: GameView;
}

export interface ResultRow {
  id: number;
  winner: 'wolf' | 'good' | null;
  ended_at: number;
  player_count: number | null;
  days: number | null;
  demo: number | null;
  preset: string | null;
}

export interface StatsRow {
  games: number;
  goodWins: number;
  wolfWins: number;
  unfinished: number;
  demoGames: number;
  avgDays: number;
  goodRate: number;
  wolfRate: number;
  roomsSaved: number;
  writes: number;
}

export interface RulesDoc {
  config: RoomConfig;
  sections: { title: string; items: string[] }[];
}

/** 本地试玩（开发者测试）相关类型：只在 DEV_PLAY=1 的本地服务里可用。 */
export interface DevPreset {
  key: string;
  label: string;
  playerCount: number;
  roleCounts: RoleCounts;
  winCondition: 'city' | 'border';
  sheriffEnabled: boolean;
  selfDestructEnabled: boolean;
}

export interface DevPlayer {
  seat: number;
  nickname: string;
  role?: string;
  camp?: string;
  alive?: boolean;
  canVote?: boolean;
  revealedIdiot?: boolean;
  death?: { day: number; reason: string } | null;
  connected: boolean;
  isBot: boolean;
}

export interface DevState {
  code: string;
  status: string;
  phase: string | null;
  day?: number;
  demo?: { tick: number; paused: boolean; fast: boolean } | null;
  pending?: number[];
  vote?: { round: number; open: boolean; revealed: boolean } | null;
  winner?: 'wolf' | 'good' | null;
  winReason?: string | null;
  players: DevPlayer[];
  sheriff?: number | null;
  audit?: { text?: string; action?: string; at?: number }[];
  events?: { id?: number; text?: string }[];
  summary?: unknown;
}

const TOKEN_KEY = (code: string) => `night-werewolf.token.${code}`;
const RECENT_ROOM = 'night-werewolf.recent-room';
const RESUME_WINDOW = 30 * 60 * 1000;

export function rememberRoom(code: string) {
  try {
    localStorage.setItem(RECENT_ROOM, JSON.stringify({ code, at: Date.now() }));
  } catch { /* storage unavailable */ }
}

export function recentRoom(): string | null {
  try {
    const record = JSON.parse(localStorage.getItem(RECENT_ROOM) || 'null');
    return record && /^\d{6}$/.test(record.code) && Date.now() - record.at < RESUME_WINDOW
      ? record.code : null;
  } catch {
    return null;
  }
}

export function saveToken(code: string, token: string) {
  try {
    localStorage.setItem(TOKEN_KEY(code), token);
    rememberRoom(code);
  } catch {
    /* ignore */
  }
}

export function readToken(code: string): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY(code));
  } catch {
    return null;
  }
}

export function clearToken(code: string) {
  try {
    localStorage.removeItem(TOKEN_KEY(code));
  } catch {
    /* ignore */
  }
}

async function request<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(options.headers as Record<string, string>) };
  if (token) headers['x-token'] = token;
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `请求失败（${res.status}）`);
  }
  return data as T;
}

export const api = {
  createRoom(body: { name: string; nickname: string; asJudge: boolean; config: RoomConfig }) {
    return request<{ ok: true; code: string; token: string; view: RoomView }>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  joinRoom(code: string, body: { nickname: string; type: 'player' | 'judge'; judgeInvite?: string; token?: string }) {
    return request<{ ok: true; token: string; view: RoomView | null }>(`/api/rooms/${code}/join`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  getRoom(code: string, token: string) {
    return request<{ ok: true; view: RoomView }>(`/api/rooms/${code}`, {}, token);
  },
  action(code: string, token: string, type: string, payload: Record<string, unknown> = {}) {
    return request<{ ok: boolean; error?: string } & Record<string, unknown>>(
      `/api/rooms/${code}/action`,
      { method: 'POST', body: JSON.stringify({ type, payload }) },
      token,
    );
  },
  rules(code: string) {
    return request<{ ok: true; rules: RulesDoc }>(`/api/rooms/${code}/rules`);
  },
  leave(code: string, token: string) {
    return request<{ ok: boolean }>(`/api/rooms/${code}/leave`, { method: 'POST', body: '{}' }, token);
  },
  demo(body: { nickname: string; preset?: string }) {
    return request<{ ok: true; code: string; token: string; view: RoomView }>('/api/demo', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  judgeDemo(body: { nickname: string; preset?: string }) {
    return request<{ ok: true; code: string; token: string; view: RoomView }>('/api/demo/judge', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  demoPause(code: string, token: string, paused: boolean) {
    return request<{ ok: boolean; paused?: boolean; error?: string }>(
      `/api/rooms/${code}/demo`,
      { method: 'POST', body: JSON.stringify({ paused }) },
      token,
    );
  },
  health() {
    return request<{ ok: true; devPlay: boolean; rooms: number }>('/api/health');
  },
  devPresets() {
    return request<{ ok: true; presets: DevPreset[]; roles: RoleKey[] }>('/api/dev/presets');
  },
  devCreate(body: {
    preset?: string;
    nickname?: string;
    judge?: 'human' | 'ai';
    autorun?: boolean;
    roles?: Record<string, string>;
  }) {
    return request<{ ok: true; code: string; token: string; view: DevState }>('/api/dev/rooms', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  devState(code: string, token: string) {
    return request<{ ok: true; state: DevState }>(`/api/dev/rooms/${code}`, {}, token);
  },
  devStep(code: string, token: string, steps = 1) {
    return request<{ ok: true; state: DevState }>(`/api/dev/rooms/${code}/tick`, {
      method: 'POST',
      body: JSON.stringify({ steps }),
    }, token);
  },
  devAutorun(code: string, token: string) {
    return request<{ ok: true; steps: number; state: DevState }>(`/api/dev/rooms/${code}/autorun`, {
      method: 'POST',
      body: '{}',
    }, token);
  },
  devAuto(code: string, token: string, on: boolean) {
    return request<{ ok: true; autoJudge: boolean; state: DevState }>(`/api/dev/rooms/${code}/auto`, {
      method: 'POST',
      body: JSON.stringify({ on }),
    }, token);
  },
  devAdvance(code: string, token: string, type: string, payload: Record<string, unknown> = {}) {
    return request<{ ok: boolean; error?: string; state: DevState }>(`/api/dev/rooms/${code}/advance`, {
      method: 'POST',
      body: JSON.stringify({ type, payload }),
    }, token);
  },
  devConnection(code: string, token: string, seat: number, connected: boolean) {
    return request<{ ok: true; state: DevState }>(`/api/dev/rooms/${code}/connection`, {
      method: 'POST',
      body: JSON.stringify({ seat, connected }),
    }, token);
  },
  devDelete(code: string, token: string) {
    return request<{ ok: boolean }>(`/api/dev/rooms/${code}`, { method: 'DELETE' }, token);
  },
  results(limit = 20) {
    return request<{ ok: true; results: ResultRow[] }>(`/api/results?limit=${limit}`);
  },
  stats() {
    return request<{ ok: true; stats: StatsRow }>('/api/stats');
  },
  roles() {    // 服务端 roles.js 的 conflicts 是一段文字，界面按列表渲染，这里统一成数组，避免列表渲染崩溃
    return request<{ ok: true; roles: RoleMeta[] }>('/api/roles').then((res) => ({
      ...res,
      roles: res.roles.map((r) => ({
        ...r,
        can: Array.isArray(r.can) ? r.can : [],
        cannot: Array.isArray(r.cannot) ? r.cannot : [],
        conflicts: Array.isArray(r.conflicts) ? r.conflicts : r.conflicts ? [r.conflicts] : [],
      })),
    }));
  },
};

export const ROLE_ORDER: RoleKey[] = ['wolf', 'villager', 'seer', 'witch', 'hunter', 'idiot', 'guard'];

export const CAMP_NAMES = { wolf: '狼人阵营', good: '好人阵营' } as const;
