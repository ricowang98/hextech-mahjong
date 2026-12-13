// 海克斯强化卡池。效果由 game.js 在结算/摸牌/立直等钩子上执行。
// 三档：silver（白银）/ gold（黄金）/ prism（棱彩）
// cond 是发动条件，见 game.js 的 condMet()。

export const TIER_LABEL = { silver: '白银', gold: '黄金', prism: '棱彩' };
export const TIER_WEIGHT = { silver: 62, gold: 30, prism: 8 };

export const CARDS = [
  // ---------------- 白银 ----------------
  {
    id: 'tanyao_scout', name: '断幺先锋', tier: 'silver', tag: '牌型',
    desc: '和牌时若不含幺九牌与字牌，+1 番。',
    flavor: '二到八，才是效率。',
    effect: { type: 'hanPlus', amount: 1, cond: 'allSimple' },
  },
  {
    id: 'riichi_subsidy', name: '立直津贴', tier: 'silver', tag: '牌型',
    desc: '立直和牌时 +1 番。',
    flavor: '宣言即收益。',
    effect: { type: 'hanPlus', amount: 1, cond: 'riichi' },
  },
  {
    id: 'tsumo_hand', name: '自摸之手', tier: 'silver', tag: '摸打',
    desc: '自摸和牌时 +1 番。',
    flavor: '自己摸到的，才算真本事。',
    effect: { type: 'hanPlus', amount: 1, cond: 'tsumo' },
  },
  {
    id: 'dora_hunter', name: '宝牌猎手', tier: 'silver', tag: '摸打',
    desc: '和牌时，手里每张宝牌额外 +1 番。',
    flavor: '宝牌不是运气，是情报。',
    effect: { type: 'doraPlus', amount: 1 },
  },
  {
    id: 'wall_peek', name: '牌墙探子', tier: 'silver', tag: '摸打',
    desc: '随时可以查看牌山最上方即将摸到的 3 张牌。',
    flavor: '情报就是点数。',
    effect: { type: 'peek', amount: 3 },
  },
  {
    id: 'menzen_will', name: '门清之志', tier: 'silver', tag: '牌型',
    desc: '门清和牌时 +1 番。',
    flavor: '不鸣，不借，只靠自己。',
    effect: { type: 'hanPlus', amount: 1, cond: 'menzen' },
  },
  {
    id: 'safe_tile', name: '安全牌', tier: 'silver', tag: '防守',
    desc: '你点炮时，只需支付一半点数。',
    flavor: '输得少，就是赢。',
    effect: { type: 'lossMul', amount: 0.5 },
  },
  {
    id: 'start_bonus', name: '开局红利', tier: 'silver', tag: '系统',
    desc: '每局开始时，从系统池获得 1500 点。',
    flavor: '早早入场的人先拿钱。',
    effect: { type: 'startPoints', amount: 1500 },
  },
  {
    id: 'credit_line', name: '信用额度', tier: 'silver', tag: '系统',
    desc: '立直不需要支付 1000 点。',
    flavor: '先打，后付。',
    effect: { type: 'riichiFree' },
  },
  {
    id: 'honor_collector', name: '役牌商人', tier: 'silver', tag: '牌型',
    desc: '和牌时每有一组役牌刻子，+1 番。',
    flavor: '字牌也是有价的。',
    effect: { type: 'hanPlusPer', amount: 1, cond: 'yakuhaiTriplet' },
  },

  // ---------------- 黄金 ----------------
  {
    id: 'golden_hand', name: '黄金右手', tier: 'gold', tag: '摸打',
    desc: '本局你每次摸牌时，改为摸两张、选一张，另一张放回牌山底部。',
    flavor: '命运给你两次机会。',
    effect: { type: 'drawTwo' },
  },
  {
    id: 'tanki_king', name: '单吊之王', tier: 'gold', tag: '牌型',
    desc: '单骑听牌和牌时，点数 ×2。',
    flavor: '万军之中，只取一颗头。',
    effect: { type: 'scoreMul', amount: 2, cond: 'pairWait' },
  },
  {
    id: 'pinfu_fan', name: '平和信徒', tier: 'gold', tag: '牌型',
    desc: '和牌含平和时 +2 番。',
    flavor: '无役即为役。',
    effect: { type: 'hanPlus', amount: 2, cond: 'pinfu' },
  },
  {
    id: 'honitsu_master', name: '混一色专家', tier: 'gold', tag: '牌型',
    desc: '和牌含混一色或清一色时 +2 番。',
    flavor: '一种花色，一种信仰。',
    effect: { type: 'hanPlus', amount: 2, cond: 'flush' },
  },
  {
    id: 'chiitoi_aesthetic', name: '七对子美学', tier: 'gold', tag: '牌型',
    desc: '七对子和牌时 +3 番。',
    flavor: '成双成对，才叫美。',
    effect: { type: 'hanPlus', amount: 3, cond: 'chiitoi' },
  },
  {
    id: 'ippatsu_edge', name: '一发入魂', tier: 'gold', tag: '牌型',
    desc: '一发和牌时 +2 番。',
    flavor: '只有一次机会。',
    effect: { type: 'hanPlus', amount: 2, cond: 'ippatsu' },
  },
  {
    id: 'counter_stance', name: '攻守转换', tier: 'gold', tag: '防守',
    desc: '有他家立直时，你的和牌 +1 番。',
    flavor: '别人紧张的时候，你收钱。',
    effect: { type: 'hanPlus', amount: 1, cond: 'someoneRiichi' },
  },
  {
    id: 'kan_bonus', name: '杠上开花', tier: 'gold', tag: '摸打',
    desc: '每开一次杠，立即从系统池获得 1000 点。',
    flavor: '杠，是一种表态。',
    effect: { type: 'kanPoints', amount: 1000 },
  },
  {
    id: 'tenpai_fund', name: '听牌基金', tier: 'gold', tag: '系统',
    desc: '每局流局时若你听牌，额外从系统池获得 1000 点。',
    flavor: '没和牌也有参与奖。',
    effect: { type: 'tenpaiBonus', amount: 1000 },
  },

  // ---------------- 棱彩 ----------------
  {
    id: 'order_keep', name: '秩序维护', tier: 'prism', tag: '牌型',
    desc: '本局你全程不吃、不碰、不杠，和牌点数 ×3。',
    flavor: '规则之外，只有秩序。',
    effect: { type: 'scoreMul', amount: 3, cond: 'noCalls' },
  },
  {
    id: 'comeback', name: '终极逆袭', tier: 'prism', tag: '系统',
    desc: '若和牌时你是全场最低分，点数 ×2。',
    flavor: '底层的人，才看得见天花板。',
    effect: { type: 'scoreMul', amount: 2, cond: 'isLowest' },
  },
  {
    id: 'first_emperor', name: '秦始皇', tier: 'prism', tag: '牌型',
    desc: '你的所有和牌至少按 4 番计算。',
    flavor: '朕即规则。',
    effect: { type: 'minHan', amount: 4 },
  },
  {
    id: 'double_yakuman', name: '双重役满', tier: 'prism', tag: '牌型',
    desc: '你达成役满时，役满倍数 ×2。',
    flavor: '历史由胜利者书写两次。',
    effect: { type: 'yakumanMul', amount: 2 },
  },
  {
    id: 'shadow_discard', name: '影之手', tier: 'prism', tag: '防守',
    desc: '你点炮时，只支付三成点数；差额由系统池补足。',
    flavor: '错的不是我，是世界。',
    effect: { type: 'lossMul', amount: 0.3 },
  },
  {
    id: 'all_or_nothing', name: '孤注一掷', tier: 'prism', tag: '摸打',
    desc: '你每次和牌点数 ×2，但每次点炮支付 ×2。',
    flavor: '要么翻倍，要么归零。',
    effect: { type: 'doubleEdge', amount: 2 },
  },
];

export const CARD_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c]));

/** 按档位权重抽 n 张不重复的卡 */
export function drawCards(n, rng, tierBias = 0, ownedIds = new Set()) {
  const pool = [];
  for (const c of CARDS) {
    if (ownedIds.has(c.id)) continue;
    let w = TIER_WEIGHT[c.tier];
    if (c.tier === 'prism') w += tierBias * 2;
    if (c.tier === 'gold') w += tierBias;
    pool.push({ card: c, w });
  }
  const picked = [];
  const copy = pool.slice();
  for (let i = 0; i < n && copy.length > 0; i++) {
    let total = copy.reduce((s, p) => s + p.w, 0);
    let r = rng() * total;
    let idx = 0;
    for (; idx < copy.length; idx++) {
      r -= copy[idx].w;
      if (r <= 0) break;
    }
    idx = Math.min(idx, copy.length - 1);
    picked.push(copy[idx].card);
    copy.splice(idx, 1);
  }
  return picked;
}
