/* 海克斯日麻 —— 独立预览用示例状态（4 个手写 RenderState）
 * 覆盖：摸打中 / 抽卡选择中 / 有人立直且可鸣牌 / 和了结算
 * 只使用 SPEC.md 中的数据结构，不依赖引擎。
 */

const card = (id, name, tier, tag, desc, flavor) => ({ id, name, tier, tag, desc, flavor });

const OLD_STEEL = card(
  'old_steel', '铁壁', 'silver', '防守',
  '被荣和时，放铳点数减少 15%。',
  '先活下来，才有资格谈梦想。'
);
const OLD_FLOW = card(
  'old_flow', '牌流感应', 'gold', '摸打',
  '每局第一次摸牌时，额外查看牌山最上方的一张牌。',
  '牌河会说话，只是多数人听不见。'
);
const OLD_MIRACLE = card(
  'old_miracle', '第十三种可能', 'prism', '系统',
  '每局开始时，随机将一张手牌变为赤宝牌。',
  '概率是给凡人的，奇迹是给我们的。'
);
const DRAFT_GALE = card(
  'draft_gale', '疾风步', 'silver', '摸打',
  '每次摸牌后，可以额外查看牌山最上方的一张牌。',
  '快一步，就多一种活法。'
);
const DRAFT_GOLD = card(
  'draft_gold', '黄金律', 'gold', '系统',
  '和牌时，每有一张宝牌，额外获得 1 番（最多 +3 番）。',
  '金子的声音，连神明都会回头。'
);
const DRAFT_NINE = card(
  'draft_nine', '九莲天启', 'prism', '牌型',
  '九种九牌不再强制流局；若选择流局，额外获得 3000 点。',
  '当九颗星连成一线，牌桌会短暂地属于你。'
);
const AI_GOLD = card(
  'ai_gold', '先手必胜', 'gold', '摸打',
  '亲家局第一巡，摸牌时额外获得 1 枚宝牌。',
  '先手不是优势，是特权。'
);

function D(tile, opts = {}) {
  return { tile, tsumogiri: false, riichi: false, called: false, ...opts };
}

function P(seat, name, opts = {}) {
  return {
    seat,
    name,
    isHuman: seat === 0,
    handCount: 13,
    hand: null,
    drawn: null,
    melds: [],
    discards: [],
    riichi: false,
    riichiTurn: null,
    scores: 25000,
    isDealer: false,
    wind: seat,
    tenpai: null,
    augments: [],
    ...opts
  };
}

function A(opts = {}) {
  return {
    discard: false,
    riichi: false,
    riichiTiles: [],
    tsumo: false,
    ron: false,
    chi: [],
    pon: false,
    kan: [],
    pass: false,
    nineGates: false,
    ...opts
  };
}

function EV(type, text, extra = {}) {
  return { type, text, ...extra };
}

/* ---------- 1. 摸打中 ---------- */

const stateDiscard = {
  phase: 'await_discard',
  turn: 0,
  seat: 0,
  roundLabel: '东1局',
  handIndex: 1,
  totalHands: 4,
  honba: 0,
  riichiSticks: 0,
  wallRemaining: 58,
  doraIndicators: ['4s'],
  scores: [31200, 23800, 25400, 19600],
  players: [
    P(0, '你', {
      isDealer: true,
      handCount: 14,
      hand: ['1m', '2m', '3m', '4m', '0m', '6m', '2p', '3p', '4p', '6s', '7s', '8s', '5z'],
      drawn: '5z',
      discards: [
        D('9m'), D('1p', { tsumogiri: true }), D('9s'), D('4z'),
        D('4p', { called: true }), D('2s'), D('3m'), D('7p'), D('1z')
      ],
      scores: 31200,
      augments: [OLD_STEEL]
    }),
    P(1, '苍岚', {
      handCount: 13,
      melds: [{ type: 'chi', tiles: ['2p', '3p', '4p'], from: 0, called: '4p' }],
      discards: [
        D('3p'), D('6s', { called: true }), D('8m'), D('2s'),
        D('1p'), D('9p'), D('5m'), D('7z')
      ],
      scores: 23800,
      augments: [AI_GOLD]
    }),
    P(2, '白夜', {
      handCount: 13,
      melds: [{ type: 'pon', tiles: ['6s', '6s', '6s'], from: 1, called: '6s' }],
      discards: [
        D('1s'), D('9m'), D('3s'), D('4m'),
        D('8p'), D('2m'), D('6p'), D('3z', { tsumogiri: true })
      ],
      scores: 25400,
      furiten: true
    }),
    P(3, '鸦十六', {
      handCount: 10,
      melds: [{ type: 'ankan', tiles: ['7z', '7z', '7z', '7z'], from: -1, called: '7z' }],
      discards: [
        D('4m'), D('6p'), D('1s'), D('8s'),
        D('5p'), D('9s'), D('8m'), D('2z', { tsumogiri: true })
      ],
      scores: 19600
    })
  ],
  lastDiscard: { seat: 3, tile: '2z' },
  actions: A({
    discard: true,
    riichi: true,
    riichiTiles: ['5z'],
    peek: ['3s', '5p', '8m']
  }),
  draft: null,
  result: null,
  events: [
    EV('system', '东1局 开始 · 庄家：你'),
    EV('draw', '你 摸进 5z', { seat: 0, tile: '5z' }),
    EV('discard', '你 打出 9m', { seat: 0, tile: '9m' }),
    EV('discard', '苍岚 打出 4p', { seat: 1, tile: '4p' }),
    EV('chi', '苍岚 吃 4p，亮出 2p3p', { seat: 1 }),
    EV('discard', '白夜 打出 6s', { seat: 2, tile: '6s' }),
    EV('pon', '白夜 碰 6s', { seat: 2 }),
    EV('discard', '鸦十六 打出 2z', { seat: 3, tile: '2z' }),
    EV('system', '巡目 6 · 剩余 58 张')
  ],
  hint: '你的回合 —— 单击选牌，再点一次或按「打」打出；也可以直接点「立直」宣言'
};

/* ---------- 2. 抽卡选择中 ---------- */

const stateDraft = {
  phase: 'draft',
  turn: 0,
  seat: 0,
  roundLabel: '东2局',
  handIndex: 2,
  totalHands: 4,
  honba: 0,
  riichiSticks: 0,
  wallRemaining: 69,
  doraIndicators: ['1z'],
  scores: [36800, 21400, 23800, 18000],
  players: [
    P(0, '你', {
      isDealer: false,
      handCount: 13,
      hand: ['2m', '3m', '4m', '6p', '7p', '8p', '1s', '2s', '3s', '5s', '6s', '9m', '3z'],
      discards: [],
      scores: 36800,
      augments: [OLD_STEEL, OLD_FLOW, OLD_MIRACLE]
    }),
    P(1, '苍岚', { handCount: 13, scores: 21400 }),
    P(2, '白夜', { handCount: 13, scores: 23800 }),
    P(3, '鸦十六', { handCount: 13, scores: 18000, augments: [OLD_STEEL] })
  ],
  lastDiscard: null,
  actions: A(),
  draft: {
    forSeat: 0,
    options: [DRAFT_GALE, DRAFT_GOLD, DRAFT_NINE],
    slotsUsed: 3,
    slotsMax: 3,
    mustReplace: true
  },
  result: null,
  events: [
    EV('system', '东2局 开始 · 庄家：苍岚'),
    EV('system', '海克斯强化已就绪 · 请选择一张'),
    EV('discard', '苍岚 打出 1z', { seat: 1, tile: '1z' }),
    EV('draw', '你 摸进 3z', { seat: 0, tile: '3z' }),
    EV('augment', '你的强化槽已满，需要替换一张旧卡', { seat: 0 })
  ],
  hint: '海克斯时刻 —— 三选一，槽位已满，需要选择一张旧卡替换'
};

/* ---------- 3. 有人立直 / 可鸣牌 ---------- */

const stateRiichi = {
  phase: 'await_call',
  turn: 1,
  seat: 0,
  roundLabel: '东2局 1本场',
  handIndex: 2,
  totalHands: 4,
  honba: 1,
  riichiSticks: 1,
  wallRemaining: 34,
  doraIndicators: ['7s'],
  scores: [28900, 25100, 27300, 18700],
  players: [
    P(0, '你', {
      handCount: 10,
      hand: ['2m', '3m', '4m', '3p', '3p', '4p', '5p', '6p', '7s', '8s'],
      melds: [{ type: 'pon', tiles: ['5s', '5s', '5s'], from: 2, called: '5s' }],
      discards: [
        D('9p'), D('1m', { tsumogiri: true }), D('4z'),
        D('8p'), D('6m'), D('2z'), D('1s'), D('9m')
      ],
      scores: 28900
    }),
    P(1, '苍岚', {
      handCount: 13,
      riichi: true,
      riichiTurn: 3,
      discards: [
        D('3p'), D('6s'), D('8m'), D('2s'),
        D('1p'), D('7z', { riichi: true }), D('5m'), D('9p'), D('3p')
      ],
      scores: 25100,
      augments: [AI_GOLD]
    }),
    P(2, '白夜', {
      handCount: 13,
      discards: [
        D('1s'), D('9m'), D('3s'), D('4m'),
        D('8p'), D('2m'), D('6p'), D('3z', { tsumogiri: true })
      ],
      scores: 27300
    }),
    P(3, '鸦十六', {
      handCount: 13,
      discards: [
        D('4m'), D('6p'), D('1s'), D('8s'),
        D('5p'), D('9s'), D('8m'), D('2z')
      ],
      scores: 18700
    })
  ],
  lastDiscard: { seat: 1, tile: '3p' },
  actions: A({
    ron: true,
    chi: [
      { tiles: ['4p', '5p'], use: ['4p', '5p'] },
      { tiles: ['5p', '6p'], use: ['5p', '6p'] }
    ],
    pon: true,
    kan: [{ type: 'added', tile: '5s' }],
    pass: true
  }),
  draft: null,
  result: null,
  events: [
    EV('system', '东2局 1本场 · 供托 1 根'),
    EV('draw', '苍岚 摸牌', { seat: 1 }),
    EV('riichi', '苍岚 立直！', { seat: 1 }),
    EV('discard', '苍岚 打出 3p', { seat: 1, tile: '3p' }),
    EV('system', '你可以荣和、吃、碰、杠，或跳过')
  ],
  hint: '苍岚 打出 3p —— 可以荣和、吃、碰、杠，或跳过'
};

/* ---------- 4. 和了结算 ---------- */

const stateResult = {
  phase: 'hand_end',
  turn: 0,
  seat: 0,
  roundLabel: '东2局 2本场',
  handIndex: 2,
  totalHands: 4,
  honba: 2,
  riichiSticks: 0,
  wallRemaining: 0,
  doraIndicators: ['5s', '1z'],
  scores: [36800, 21200, 22700, 19300],
  players: [
    P(0, '你', {
      isDealer: true,
      handCount: 14,
      hand: ['1m', '2m', '3m', '4m', '0m', '6m', '2p', '3p', '4p', '6s', '7s', '8s', '5z', '5z'],
      discards: [
        D('9p'), D('1m', { tsumogiri: true }), D('4z'),
        D('8p'), D('6m'), D('2z'), D('1s'), D('9m')
      ],
      riichi: true,
      riichiTurn: 5,
      scores: 36800,
      augments: [OLD_STEEL]
    }),
    P(1, '苍岚', { handCount: 13, scores: 21200 }),
    P(2, '白夜', { handCount: 13, scores: 22700 }),
    P(3, '鸦十六', { handCount: 13, scores: 19300 })
  ],
  lastDiscard: { seat: 3, tile: '2z' },
  actions: A(),
  draft: null,
  result: {
    type: 'tsumo',
    winners: [{
      seat: 0,
      han: 4,
      fu: 30,
      yaku: [
        { name: '立直', han: 1 },
        { name: '门前清自摸和', han: 1 },
        { name: '平和', han: 1 },
        { name: '断幺九', han: 1 }
      ],
      score: 7900,
      hand: ['1m', '2m', '3m', '4m', '0m', '6m', '2p', '3p', '4p', '6s', '7s', '8s', '5z', '5z'],
      melds: [],
      dora: ['5s', '1z']
    }],
    deltas: [7900, -2600, -2600, -2700],
    tenpai: [],
    reason: '立直 门前清自摸和 平和 断幺九'
  },
  events: [
    EV('riichi', '你 立直！', { seat: 0 }),
    EV('draw', '你 摸进 5z', { seat: 0, tile: '5z' }),
    EV('tsumo', '你 自摸 5z！', { seat: 0, tile: '5z' }),
    EV('score', '你 +7900 点', { seat: 0, delta: 7900 }),
    EV('score', '苍岚 -2600 点', { seat: 1, delta: -2600 }),
    EV('score', '白夜 -2600 点', { seat: 2, delta: -2600 }),
    EV('score', '鸦十六 -2700 点', { seat: 3, delta: -2700 }),
    EV('system', '本局结束 · 你获得 4 番 30 符')
  ],
  hint: '本局结束 —— 你自摸和了！'
};

export const mocks = [
  { id: 'discard', title: '摸打中', desc: '你的回合 · 摸牌后选打', state: stateDiscard },
  { id: 'draft', title: '抽卡选择中', desc: '三选一 · 槽位已满需替换', state: stateDraft },
  { id: 'riichi', title: '有人立直', desc: '立直宣言 · 吃碰杠荣和', state: stateRiichi },
  { id: 'result', title: '和了结算', desc: '自摸和了 · 役种与点数', state: stateResult }
];

export const resultMock = stateResult;
export default mocks;
