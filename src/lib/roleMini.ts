import type { RoleKey } from './api';

export interface RoleSkin {
  key: RoleKey;
  name: string;
  glyph: string;
  color: string;
  glow: string;
  tagline: string;
  short: string;
  camp: 'wolf' | 'good';
  roleTag: string;
  abilityTip: string;
  ruleTips: string[];
}

export const ROLE_SKINS: Record<RoleKey, RoleSkin> = {
  wolf: {
    key: 'wolf',
    name: '狼人',
    glyph: '狼',
    color: '#ef7d8d',
    glow: 'rgba(199, 56, 78, 0.34)',
    tagline: '夜间与同伴共同袭击',
    short: '每夜与狼队友协商，共同袭击一名玩家。',
    camp: 'wolf',
    roleTag: '狼人阵营',
    abilityTip: '每夜与狼队友共同袭击一名存活玩家，白天伪装好人发言与投票。',
    ruleTips: [
      '夜间须存活狼人达成一致（或全体空刀）后锁定',
      '袭击可被守卫抵挡或女巫解药救回，守救同人仍出局',
      '不可袭击已出局玩家',
    ],
  },
  villager: {
    key: 'villager',
    name: '平民',
    glyph: '民',
    color: '#c3c9da',
    glow: 'rgba(120, 130, 160, 0.3)',
    tagline: '凭发言与投票找出狼人',
    short: '没有特殊技能，通过发言、推理与投票找出狼人。',
    camp: 'good',
    roleTag: '好人阵营',
    abilityTip: '无夜间技能，白天通过发言、推理与放逐投票找出狼人。',
    ruleTips: [
      '夜间全程闭眼，无须操作',
      '白天自由发言并参与放逐投票',
      '屠边局中平民全部出局将导致狼人获胜',
    ],
  },
  seer: {
    key: 'seer',
    name: '预言家',
    glyph: '预',
    color: '#93b4ff',
    glow: 'rgba(86, 124, 220, 0.34)',
    tagline: '每夜查验一名玩家身份',
    short: '每晚可查验一名玩家是好人还是狼人。',
    camp: 'good',
    roleTag: '好人阵营 · 神职',
    abilityTip: '每夜查验一名存活玩家，仅能得知其属于「好人」还是「狼人」。',
    ruleTips: [
      '每夜可查 1 人，不限次数',
      '不能查验自己或已出局玩家，不知具体神职',
      '白天可自主决定是否公开验人结果',
    ],
  },
  witch: {
    key: 'witch',
    name: '女巫',
    glyph: '巫',
    color: '#7fe0b4',
    glow: 'rgba(64, 186, 140, 0.34)',
    tagline: '一瓶解药，一瓶毒药',
    short: '拥有一瓶解药与一瓶毒药，每晚最多使用一瓶。',
    camp: 'good',
    roleTag: '好人阵营 · 神职',
    abilityTip: '拥有 1 瓶解药和 1 瓶毒药（各用一次），每夜最多使用一瓶。',
    ruleTips: [
      '解药救当晚被袭击者，第二夜起不可自救',
      '毒药可毒杀任意存活玩家且无视守卫',
      '不可同夜双药；与守卫同守同救同一目标仍出局',
    ],
  },
  hunter: {
    key: 'hunter',
    name: '猎人',
    glyph: '猎',
    color: '#f0b06a',
    glow: 'rgba(224, 150, 66, 0.34)',
    tagline: '出局时可带走一人',
    short: '出局时若开枪条件成立，可带走一名玩家。',
    camp: 'good',
    roleTag: '好人阵营 · 神职',
    abilityTip: '被狼人袭击或白天投票放逐出局时，可开枪带走一名存活玩家。',
    ruleTips: [
      '仅 1 次机会，也可选择放弃开枪',
      '被女巫毒杀时无法开枪，不能对自己开枪',
      '开枪后仍可正常发表遗言',
    ],
  },
  idiot: {
    key: 'idiot',
    name: '白痴',
    glyph: '痴',
    color: '#8fd8d4',
    glow: 'rgba(84, 190, 186, 0.32)',
    tagline: '首次被放逐翻牌免死',
    short: '首次被投票放逐时翻牌免死，之后失去投票权。',
    camp: 'good',
    roleTag: '好人阵营 · 神职',
    abilityTip: '首次被白天投票放逐时翻牌免死，继续发言但永久失去投票权。',
    ruleTips: [
      '仅首次被放逐可免死，翻牌不触发遗言',
      '若为警长仍保留警徽，但无投票权',
      '夜间遇袭或二次被放逐正常出局',
    ],
  },
  guard: {
    key: 'guard',
    name: '守卫',
    glyph: '守',
    color: '#a8b6e8',
    glow: 'rgba(96, 116, 200, 0.32)',
    tagline: '每夜守护一人',
    short: '每夜可守护一名玩家，使其当晚免于狼人袭击。',
    camp: 'good',
    roleTag: '好人阵营 · 神职',
    abilityTip: '每夜守护一名存活玩家（含自己），抵挡当晚狼人袭击。',
    ruleTips: [
      '不能连续两晚守护同一名玩家',
      '可以守护自己，但无法抵挡女巫毒药',
      '与女巫解药同时保护同一目标时目标仍出局',
    ],
  },
};

export const CAMP_LABEL: Record<'wolf' | 'good', string> = {
  wolf: '狼人阵营',
  good: '好人阵营',
};

export const PHASE_LABEL: Record<string, { name: string; short: string; hint: string }> = {
  NIGHT_BEGIN: { name: '天黑', short: '夜晚', hint: '天黑，请闭眼。' },
  NIGHT_WAIT: { name: '夜幕降临', short: '夜晚', hint: '请听从现场法官指引。' },
  NEXT_NIGHT: { name: '等待下一夜', short: '下一夜', hint: '等待法官确认进入下一夜。' },
  WIN_REVIEW: { name: '等待结局确认', short: '结局', hint: '请等待法官公布。' },
  WAITING_ROOM: { name: '等待开局', short: '等待', hint: '法官到齐后开始发牌' },
  CONFIG_REVIEW: { name: '配置确认', short: '配置', hint: '法官核对本局身份构成' },
  DEALING: { name: '发牌中', short: '发牌', hint: '身份已随机分配，请查看自己的身份' },
  NIGHT_GUARD: { name: '夜间 · 守卫行动', short: '夜间', hint: '守卫选择今晚守护的对象' },
  NIGHT_WEREWOLF: { name: '夜间 · 狼人行动', short: '夜间', hint: '狼人协商后共同袭击一人' },
  NIGHT_WITCH: { name: '夜间 · 女巫行动', short: '夜间', hint: '女巫决定是否用药' },
  NIGHT_SEER: { name: '夜间 · 预言家查验', short: '夜间', hint: '预言家查验一名玩家' },
  NIGHT_RESOLUTION: { name: '夜间 · 统一结算', short: '夜间', hint: '法官确认后进入天亮' },
  DAY_ANNOUNCEMENT: { name: '白天 · 公布昨夜结果', short: '天亮', hint: '公布昨夜出局情况' },
  SHERIFF_ELECTION_SIGNUP: { name: '警长竞选 · 报名', short: '竞选', hint: '愿意竞选的玩家上警' },
  SHERIFF_ELECTION_SPEECH: { name: '警长竞选 · 发言', short: '竞选', hint: '候选人依次发言' },
  SHERIFF_ELECTION_VOTE: { name: '警长竞选 · 投票', short: '竞选', hint: '未上警玩家投票选出警长' },
  DAY_SPEECH: { name: '白天 · 自由发言', short: '发言', hint: '无需计时，法官控制节奏' },
  SHERIFF_DIRECTION: { name: '警长选择发言方向', short: '定序', hint: '等待警长选择警左或警右' },
  PK_SPEECH: { name: '白天 · 平票 PK 发言', short: 'PK', hint: '平票者依次发言' },
  VOTING: { name: '白天 · 投票放逐', short: '投票', hint: '所有存活玩家投票，提交后不可更改' },
  VOTE_RESULT: { name: '白天 · 公布票型', short: '计票', hint: '公布本轮票型与放逐结果' },
  LAST_WORDS: { name: '遗言', short: '遗言', hint: '出局玩家发表遗言' },
  HUNTER_ACTION: { name: '猎人开枪', short: '猎人', hint: '猎人选择带走一名玩家或放弃开枪' },
  GAME_OVER: { name: '游戏结束', short: '结束', hint: '本局已分出胜负' },
  PAUSED: { name: '已暂停', short: '暂停', hint: '法官暂停了游戏' },
};

export function phaseLabel(phase: string) {
  return PHASE_LABEL[phase] ?? { name: phase, short: phase, hint: '' };
}

export const PATROL = ['开会', '复盘', '闲聊', '观察'];

export function timeAgo(ts: number) {
  const d = Date.now() - ts;
  const m = Math.floor(d / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return `${m} 分钟前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小时前`;
  return `${Math.floor(h / 24)} 天前`;
}

export function clock(ts: number) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
