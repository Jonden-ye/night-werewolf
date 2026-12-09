// 视图层：按会话权限裁剪游戏状态。完整状态绝不直接下发给玩家。
import {
  PHASES,
  PHASE_META,
  alivePlayers,
  aliveSeats,
  bySeat,
  ballotId,
  sheriffSpeechOrder,
  isNightPhase,
  offlineNightStatus,
  offlineNightSteps,
  previewNight,
  isWolfRole,
  pendingActors,
  ROLES,
} from './engine.js';

function memberView(room, m) {
  return {
    id: m.id,
    nickname: m.nickname,
    type: m.type,
    seat: m.seat,
    connected: !!m.connected,
    ready: !!m.ready,
    isOwner: m.id === room.ownerId,
    isJudge: m.id === room.judgeId,
    isBot: !!m.isBot,
  };
}

function playerPublic(game, player, viewerSeat) {
  return {
    seat: player.seat,
    nickname: player.nickname,
    alive: player.alive,
    isSelf: player.seat === viewerSeat,
    isSheriff: game.sheriff.seat === player.seat,
    revealedIdiot: player.revealedIdiot,
    deadReason: player.alive || game.offline ? null : player.death?.reason ?? null,
    inNight: false,
  };
}

function publicPlayers(game, viewerSeat) {
  return [...game.players]
    .sort((a, b) => a.seat - b.seat)
    .map((p) => playerPublic(game, p, viewerSeat));
}

function publicEvents(game, limit = 60) {
  return game.events
    .filter((e) => e.visibility === 'public')
    .slice(-limit)
    .map((e) => ({ id: e.publicId ?? e.id, at: e.at, day: e.day, type: e.type, text: e.text, seat: e.seat }));
}

function voteProgress(game) {
  if (!game.vote) return null;
  const eligible = game.vote.eligible?.length || 0;
  const voted = Object.keys(game.vote.ballots || {}).length;
  return { eligible, voted };
}

function votePublic(game) {
  const v = game.vote;
  if (!v) return null;
  return {
    round: v.round,
    open: game.phase === PHASES.VOTING,
    revealed: !!v.revealed,
    candidates: v.candidates ? [...v.candidates] : null,
    ballots: v.revealed ? Object.fromEntries(Object.entries(v.ballots).map(([k, t]) => [k, t])) : null,
    result: v.revealed ? v.result : null,
    progress: voteProgress(game),
    myVote: null,
  };
}

function taskFor(game, player) {
  const wait = (extra = {}) => ({ type: 'wait', ...extra });
  if (!player) return wait();
  const seat = player.seat;
  const n = game.night;

  switch (game.phase) {
    case PHASES.SHERIFF_DIRECTION:
      if (player.alive && seat === game.sheriff.seat) return {
        type: 'sheriff-direction', gameId: game.id,
        targets: [sheriffSpeechOrder(game, 'left')[0], sheriffSpeechOrder(game, 'right')[0]],
      };
      return wait();
    case PHASES.NIGHT_GUARD:
      if (player.alive && player.role === 'guard' && !n?.guard) {
        return {
          type: 'guard',
          targets: aliveSeats(game),
          blocked: game.guard.lastTarget,
          submitted: false,
        };
      }
      return wait({ submitted: player.role === 'guard' && !!n?.guard });

    case PHASES.NIGHT_WEREWOLF:
      if (player.alive && isWolfRole(player.role)) {
        const teammates = game.players
          .filter((p) => isWolfRole(p.role))
          .map((p) => ({ seat: p.seat, alive: p.alive, vote: n?.wolfVotes?.[p.seat] ?? null }));
        return {
          type: 'wolf',
          targets: aliveSeats(game),
          submitted: seat in (n?.wolfVotes || {}),
          myVote: n?.wolfVotes?.[seat] ?? null,
          teammates,
        };
      }
      return wait({ submitted: seat in (n?.wolfVotes || {}) });

    case PHASES.NIGHT_WITCH:
      if (player.alive && player.role === 'witch' && !n?.witch) {
        return {
          type: 'witch',
          targets: aliveSeats(game).filter((s) => s !== seat),
          antidote: game.witch.antidote,
          poison: game.witch.poison,
          wolfTarget: n?.wolfTarget ?? null,
          selfSaveAllowed: game.day === 1,
          submitted: false,
        };
      }
      return wait({ submitted: player.role === 'witch' && !!n?.witch });

    case PHASES.NIGHT_SEER:
      if (player.alive && player.role === 'seer' && !n?.seer) {
        const checkedToday = game.seerChecks.find((c) => c.day === game.day);
        return {
          type: 'seer',
          targets: aliveSeats(game).filter((s) => s !== seat),
          submitted: !!checkedToday,
          todayCheck: checkedToday ? { target: checkedToday.target, isWolf: checkedToday.isWolf } : null,
          history: game.seerChecks.map((c) => ({ day: c.day, target: c.target, isWolf: c.isWolf })),
        };
      }
      return wait({ submitted: player.role === 'seer' && !!n?.seer });

    case PHASES.VOTING: {
      const v = game.vote;
      if (!v) return wait();
      const canVote = v.eligible.includes(seat);
      const voted = seat in (v.ballots || {});
      if (canVote && !voted) {
        const candidates = (v.candidates && v.candidates.length ? v.candidates : aliveSeats(game)).filter((s) => s !== seat);
        return { type: 'vote', targets: candidates, round: v.round, submitted: false };
      }
      return wait({ submitted: voted, canVote });
    }

    case PHASES.SHERIFF_ELECTION_SIGNUP:
      if (player.alive && player.canVote) {
        return {
          type: 'sheriff-signup',
          signedUp: game.sheriff.candidates.includes(seat),
          submitted: seat in (game.sheriff.responses || {}),
        };
      }
      return wait();

    case PHASES.SHERIFF_ELECTION_VOTE: {
      const s = game.sheriff;
      const voted = seat in (s.votes || {});
      const isCandidate = s.candidates.includes(seat);
      if (player.alive && player.canVote && !voted && !isCandidate) {
        return {
          type: 'sheriff-vote',
          targets: s.candidates.filter((x) => x !== seat),
          round: s.round,
          submitted: false,
        };
      }
      return wait({ submitted: voted, ...(game.offline && voted ? { myVote: s.votes[seat] } : {}) });
    }

    case PHASES.HUNTER_ACTION: {
      const pending = game.hunterQueue[0];
      if (pending && pending.seat === seat) {
        return { type: 'hunter', targets: aliveSeats(game).filter((s) => s !== seat), submitted: false };
      }
      return wait();
    }

    case PHASES.LAST_WORDS: {
      const current = game.lastWordsQueue[0];
      if (current && current.seat === seat) return { type: 'last-words', submitted: false };
      return wait();
    }

    case PHASES.DAY_SPEECH:
    case PHASES.PK_SPEECH:
    case PHASES.SHERIFF_ELECTION_SPEECH:
      if (game.speech.order[game.speech.index] === seat) return { type: 'speaking', submitted: false };
      return wait();

    default:
      return wait();
  }
}

function announcementView(game) {
  if (!game.announcement) return null;
  return {
    id: game.announcement.id,
    text: game.announcement.text,
    day: game.announcement.day,
    phase: game.announcement.phase,
    at: game.announcement.at,
  };
}

// 当前发言人：发言顺序走完（index 越界）时为 null，前端据此提示“请法官开始投票”。
function speechSeat(game) {
  const idx = game.speech?.index ?? -1;
  const order = game.speech?.order ?? [];
  if (idx < 0 || idx >= order.length) return null;
  return order[idx] ?? null;
}

export function buildGameView(game, viewer, isJudge) {
  const seat = viewer?.seat ?? null;
  const me = seat != null ? bySeat(game, seat) : null;
  const privateNight = game.offline && !isJudge && isNightPhase(game.phase);
  const phase = privateNight ? 'NIGHT_WAIT' : game.phase;
  const meta = PHASE_META[phase] || { name: phase, short: phase, night: false, hint: '' };
  const v = votePublic(game);
  if (game.offline && !isJudge && v && !v.revealed) v.progress = null;

  const base = {
    phase,
    phaseName: meta.name,
    phaseShort: meta.short,
    phaseHint: meta.hint,
    isNight: !!meta.night,
    day: game.day,
    ...(game.offline && !isJudge ? {} : { stateVersion: game.stateVersion }),
    ...(game.offline ? { ballotId: ballotId(game) } : {}),
    announcement: privateNight || (game.offline && !isJudge && game.announcement?.phase !== game.phase) ? null : announcementView(game),
    aliveSeats: aliveSeats(game),
    deadSeats: game.players.filter((p) => !p.alive).map((p) => p.seat).sort((a, b) => a - b),
    players: publicPlayers(game, seat),
    sheriffSeat: game.sheriff.seat,
    badgePending: game.phase !== 'GAME_OVER' && game.badgePending ? { deadSeat: game.badgePending.deadSeat } : null,
    currentSpeaker: speechSeat(game),
    speechDone: game.speech.index >= game.speech.order.length,
    speechOrder: [...game.speech.order],
    speechIndex: game.speech.index,
    speechNoTimer: true,
    vote: v,
    publishedVotes: game.publishedVotes ?? [],
    progress: game.offline && !isJudge && !v?.revealed ? null : voteProgress(game),
    winner: game.winner,
    winReason: game.winReason,
    events: publicEvents(game),
    myTask: isJudge || privateNight || (game.offline && [PHASES.SHERIFF_SIGNUP, PHASES.HUNTER_ACTION].includes(phase)) ? null : taskFor(game, me),
    pendingSeats: game.offline ? (isJudge ? (isNightPhase(phase) ? [] : pendingActors(game)) : []) : pendingActors(game),
    sheriffElection: {
      enabled: game.config.sheriffEnabled,
      done: game.sheriff.electionDone,
      candidates: [...game.sheriff.candidates],
      round: game.sheriff.round,
      result: game.sheriff.result,
    },
  };

  if (game.offline) {
    if (privateNight) {
      base.badgePending = null;
      base.sheriffElection = null;
      if (me?.alive && me.role === 'wolf' && game.phase === PHASES.NIGHT_WEREWOLF) {
        base.myTask = { type: 'wolf', gameId: game.id, locked: !!game.night.offlineRecord?.wolf,
          teammates: game.players.filter((p) => p.alive && isWolfRole(p.role)).map((p) => ({
            seat: p.seat, alive: true, submitted: p.seat in game.night.wolfVotes, vote: game.night.wolfVotes[p.seat] ?? null,
          })) };
      } else if (me?.alive && me.role === 'witch' && game.phase === PHASES.NIGHT_WITCH && game.witch.antidote) {
        base.myTask = { type: 'witch', wolfTarget: game.night.wolfTarget ?? null, selfSaveAllowed: game.day === 1 };
      }
    }
    if (game.phase === PHASES.GAME_OVER) {
      base.revealedRoles = game.players.map(({ seat, nickname, role, alive }) => ({ seat, nickname, role, alive }));
    }
  }
  if (me) {
    base.myRole = game.phase === PHASES.WAITING_ROOM ? null : me.role;
    base.mySeat = me.seat;
    base.myAlive = me.alive;
    base.myCanVote = me.canVote;
  }
  if (v && me) {
    v.myVote = me.seat in (game.vote?.ballots || {}) ? game.vote.ballots[me.seat] : undefined;
  }

  if (!game.offline && !isJudge && me && isWolfRole(me.role)) {
    base.wolfTeam = game.players.filter((p) => isWolfRole(p.role)).map((p) => ({ seat: p.seat, alive: p.alive }));
  }
  if (!game.offline && !isJudge && me && me.role === 'seer') {
    base.seerChecks = game.seerChecks.map((c) => ({ day: c.day, target: c.target, isWolf: c.isWolf }));
  }
  if (!game.offline && !isJudge && me && me.role === 'witch') {
    base.witch = { antidote: game.witch.antidote, poison: game.witch.poison };
  }
  if (!game.offline && !isJudge && me && me.role === 'hunter') {
    base.hunterShotUsed = me.shotUsed;
  }

  if (isJudge) {
    if (game.offline) base.gameId = game.id;
    base.judge = {
      ...(game.offline ? {
        nightSteps: offlineNightSteps(game),
        nightAction: offlineNightStatus(game),
        nightPreview: game.phase === PHASES.NIGHT_RESOLUTION ? previewNight(game) : null,
        winDraft: game.winDraft ?? null,
      } : {}),
      players: [...game.players]
        .sort((a, b) => a.seat - b.seat)
        .map((p) => ({
          seat: p.seat,
          nickname: p.nickname,
          role: p.role,
          camp: p.camp,
          alive: p.alive,
          death: p.death,
          canVote: p.canVote,
          revealedIdiot: p.revealedIdiot,
          shotUsed: p.shotUsed,
          actions: p.actionsThisGame.slice(-12),
          submitted: isSubmitted(game, p.seat),
        })),
      night: game.night
        ? {
            guard: game.night.guard,
            wolfVotes: { ...game.night.wolfVotes },
            wolfTarget: game.night.wolfTarget ?? null,
            records: game.night.offlineRecord ?? {},
            witch: game.night.witch,
            seer: game.night.seer,
            resolved: game.night.resolved,
          }
        : null,
      witch: { ...game.witch },
      guard: { ...game.guard },
      seerChecks: game.seerChecks.map((c) => ({ ...c })),
      vote: game.vote
        ? {
            round: game.vote.round,
            ballots: { ...game.vote.ballots },
            candidates: game.vote.candidates ? [...game.vote.candidates] : null,
            revealed: game.vote.revealed,
            result: game.vote.result,
            eligible: game.vote.eligible,
          }
        : null,
      sheriff: { ...game.sheriff, candidates: [...game.sheriff.candidates], votes: { ...game.sheriff.votes } },
      lastWordsQueue: [...game.lastWordsQueue],
      hunterQueue: [...game.hunterQueue],
      audit: game.audit.slice(-100).map((a) => ({ ...a, text: auditText(a) })),
      events: game.events.slice(-200),
      config: game.config,
      startedAt: game.startedAt,
      endedAt: game.endedAt,
      forcedSkips: game.forcedSkips.slice(-30),
      summary: game.phase === PHASES.GAME_OVER ? game.players.map((p) => ({
        seat: p.seat,
        nickname: p.nickname,
        role: p.role,
        camp: p.camp,
        alive: p.alive,
        death: p.death,
      })) : null,
    };
  }

  return base;
}

const AUDIT_TEXT = {
  'skip-pending-actions': '强制跳过未提交玩家',
  'skip-hunter-shot': '跳过猎人开枪',
  'badge-transfer': '转移警徽',
  'badge-destroy': '撕毁警徽',
  'speech-direction': '警长指定发言方向',
  'game-end': '法官手动结束本局',
  'self-destruct': '记录狼人自爆',
  'hunter-shot': '记录猎人开枪',
  'night-record': '记录现场夜间行动',
};

function auditText(a) {
  const label = AUDIT_TEXT[a.action] || a.action;
  const before = a.before || {};
  const after = a.after || {};
  if (a.action === 'skip-pending-actions' && Array.isArray(before.pending)) {
    return `${label}：${before.pending.join('、')} 号` + (a.reason ? `（${a.reason}）` : '');
  }
  if ((a.action === 'badge-transfer' || a.action === 'badge-destroy') && after.seat) {
    return `${label}：${after.seat} 号` + (a.reason ? `（${a.reason}）` : '');
  }
  if (a.action === 'game-end' && after.winner) {
    return `${label}：${after.winner === 'wolf' ? '狼人胜' : '好人胜'}（${a.reason || '无原因'}）`;
  }
  if (a.reason) return `${label}（${a.reason}）`;
  return label;
}

function isSubmitted(game, seat) {
  const n = game.night;
  switch (game.phase) {
    case PHASES.NIGHT_GUARD:
      return n?.guard?.bySeat === seat;
    case PHASES.NIGHT_WEREWOLF:
      return seat in (n?.wolfVotes || {});
    case PHASES.NIGHT_WITCH:
      return n?.witch?.bySeat === seat;
    case PHASES.NIGHT_SEER:
      return n?.seer?.bySeat === seat;
    case PHASES.VOTING:
      return seat in (game.vote?.ballots || {});
    case PHASES.SHERIFF_ELECTION_VOTE:
      return seat in (game.sheriff.votes || {});
    case PHASES.SHERIFF_ELECTION_SIGNUP:
      return game.sheriff.candidates.includes(seat);
    default:
      return false;
  }
}

export function buildRoomView(room, viewer) {
  const isJudge = viewer?.id === room.judgeId && viewer?.type === 'judge';
  const players = room.members.filter((m) => m.type === 'player');
  const judge = room.members.find((m) => m.id === room.judgeId) || null;
  const view = {
    code: room.code,
    name: room.name,
    status: room.status,
    flow: room.flow ?? 'legacy',
    createdAt: room.createdAt,
    ownerId: room.ownerId,
    judgeId: room.judgeId,
    seatsFilled: players.length,
    config: room.config,
    members: room.members.map((m) => memberView(room, m)),
    judge: judge ? { id: judge.id, nickname: judge.nickname, connected: !!judge.connected } : null,
    canStart: players.length === room.config.playerCount && !!room.judgeId,
    online: room.members.filter((m) => m.connected).length,
    me: viewer ? memberView(room, viewer) : null,
    isJudge,
    ...(isJudge && room.flow === 'offline-v3' ? { audioOwner: room.audioOwner ?? null } : {}),
    demo: room.demo
      ? { single: true, tick: room.demo.tick || 0, paused: !!room.demo.paused, fast: !!room.demo.fast, startedAt: room.demo.startedAt }
      : null,
  };
  if (room.game) view.game = buildGameView(room.game, viewer, isJudge);
  return view;
}

export function roleLibrary() {
  return Object.values(ROLES).map((r) => ({ ...r }));
}

// 规则说明：由本局配置生成，所有玩家可见。
export function buildRules(config, flow) {
  const offline = flow === 'offline-v3';
  const c = config;
  const rc = c.roleCounts;
  const roleList = Object.entries(rc)
    .filter(([, n]) => n > 0)
    .map(([key, n]) => `${ROLES[key]?.name || key} × ${n}`)
    .join('、');
  const winText =
    c.winCondition === 'border'
      ? [
          '好人阵营：所有狼人出局。',
          '狼人阵营：所有平民出局，或所有神职出局（屠边）。',
          '规则引擎在每次出局结算后自动检查胜负。',
        ]
      : [
          '好人阵营：所有狼人出局。',
          '狼人阵营：存活狼人数量大于或等于存活好人数量（屠城）。',
          '规则引擎在每次出局结算后自动检查胜负。',
        ];
  return {
    config: c,
    sections: [
      {
        title: '本局身份构成',
        items: [
          `参赛人数 ${c.playerCount} 人（真人法官不计入）。`,
          `身份：${roleList}。`,
          `胜利条件：${c.winCondition === 'border' ? '屠边' : '屠城'}。`,
        ],
      },
      { title: '胜利条件', items: winText },
      {
        title: '夜间行动顺序（固定）',
        items: [
          '1. 守卫行动（存在时）。',
          '2. 狼人行动。',
          '3. 女巫行动（存在时）。',
          '4. 预言家行动（存在时）。',
          '5. 规则引擎统一结算夜间结果。',
          offline ? '6. 法官确认后公布夜间结果。' : '6. 法官确认结果，AI 播报天亮。',
          offline ? '存活狼人在各自手机上一致选刀或空刀。女巫有解药时可在手机查看刀口，向法官示意用药，由法官记录。' : '某角色不存在时自动跳过，法官总控台仍记录跳过。所有行动先记录、后统一结算，与点击先后无关。',
        ],
      },
      {
        title: '白天流程',
        items: [
          '天亮公布昨夜结果。',
          c.sheriffEnabled ? '首个白天进行警长竞选（报名 → 竞选发言 → 投票）。' : '本局未启用警长机制。',
          '自由发言：绝不设倒计时，不自动结束，由法官手动推进。',
          '投票放逐：所有存活且有投票权的玩家投票一次，法官公布票型。',
          '出局玩家进行遗言（不限时），猎人可在符合条件时开枪。之后进入下一夜。',
        ],
      },
      {
        title: '投票规则',
        items: [
          '只有存活且有投票权的玩家投票，每人每轮只能投一次，提交后不能自行修改。',
          '不能投票给自己，允许弃票。',
          c.sheriffEnabled ? '警长投出的一票按 1.5 票计算，其他玩家按 1 票计算。' : '本局没有警长加权票。',
          '法官公布前，普通玩家看不到其他人的投票选择。',
        ],
      },
      {
        title: '平票规则',
        items: [
          '最高票平票时，平票玩家进入 PK 发言（不限时）。',
          'PK 结束后只对平票玩家进行第二轮投票。',
          '第二轮仍然平票，则本轮无人出局。弃票不计入任何候选人票数。',
        ],
      },
      {
        title: '警长与警徽',
        items: c.sheriffEnabled
          ? [
              '首个白天，愿意竞选的存活玩家报名并依次发言。',
              '最高票者当选；平票则平票者第二轮投票，再平票则本局无警长。',
              offline ? '每天自由发言前，警长在手机选择警左或警右。跳过出局座位，警长最后发言，放逐投票计 1.5 票。' : '警长持有警徽，放逐投票计 1.5 票，并可决定白天发言顺序方向。',
              offline ? '警长出局后由法官记录现场的移交或撕毁决定，并记入公开日志。' : '警长出局时由出局警长在自己的手机上选择移交警徽或撕毁，并记入公开日志。',
            ]
          : ['本局未启用警长机制，没有警徽和加权票。'],
      },
      {
        title: '狼人自爆',
        items: c.selfDestructEnabled
          ? [
              '狼人可在白天自由讨论阶段、投票开始前自爆。',
              '自爆后立即出局，不翻牌、没有遗言，本轮白天讨论终止且不进行放逐投票，直接进入夜晚。',
              '若自爆者持有警徽，须先移交或撕毁。警长竞选和投票阶段不允许自爆。',
            ]
          : ['本局未启用自爆。'],
      },
      {
        title: '遗言',
        items: [
          '因夜间袭击、毒药或白天放逐出局的玩家，各进行一次不限时遗言，由法官手动确认结束。',
          '自爆没有遗言；白痴翻牌免死不算出局，不触发遗言。',
          '猎人开枪后本人可以遗言，被枪杀者按正常出局规则处理。',
        ],
      },
      {
        title: '特殊结算',
        items: [
          '守卫守护只抵挡狼人袭击，不抵挡毒药；不能连续两晚守护同一人。',
          '女巫解药只能救回当晚被袭击的目标；第一夜可以自救，之后不能自救；每晚最多使用一瓶药。',
          '守卫与解药同时作用于同一目标视为“守救冲突”，该目标仍然出局。',
          '猎人被女巫毒杀不能开枪；被其他技能造成出局首版默认不能开枪。',
          '白痴首次被放逐翻牌免死，永久失去投票权，警徽保留但不能投票。',
        ],
      },
    ],
  };
}
