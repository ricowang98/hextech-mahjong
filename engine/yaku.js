// 役种判定 + 符计算 + 点数计算（日麻，雀魂/Tenhou 规则系）。
import {
  NUM_KINDS, kindOf, isHonorKind, isTerminalKind,
  isTerminalOrHonor, isGreenKind, doraFromIndicator, tileFromKind,
} from './tiles.js';
import { decomposeStandard, isChiitoiShape, isKokushiShape } from './agari.js';

const DRAGONS = [31, 32, 33];
const WINDS = [27, 28, 29, 30];

export function countsOfTiles(tiles) {
  const c = new Array(NUM_KINDS).fill(0);
  for (const t of tiles) c[kindOf(t)]++;
  return c;
}

function normMelds(melds) {
  return melds.map((m) => {
    const kinds = m.tiles.map(kindOf).sort((a, b) => a - b);
    if (m.type === 'chi') {
      return { type: 'seq', start: kinds[0], kan: false, concealed: false, open: true };
    }
    return {
      type: 'tri',
      start: kinds[0],
      kan: m.type === 'kan' || m.type === 'ankan',
      concealed: m.type === 'ankan',
      open: m.type !== 'ankan',
    };
  });
}

function ceil100(n) {
  return Math.ceil(n / 100) * 100;
}

/** 番数 -> 基本点 */
export function basePoints(han, fu) {
  if (han >= 13) return 8000;
  if (han >= 11) return 6000;
  if (han >= 8) return 4000;
  if (han >= 6) return 3000;
  if (han >= 5) return 2000;
  const b = fu * Math.pow(2, han + 2);
  return Math.min(b, 2000);
}

export function limitName(han, fu) {
  if (han >= 13) return han >= 26 ? '两倍役满' : '役满';
  if (han >= 11) return '三倍满';
  if (han >= 8) return '倍满';
  if (han >= 6) return '跳满';
  if (han >= 5) return '满贯';
  return '';
}

/**
 * 支付计算（含本场、供托）。
 * 荣和时 from 只有一项（seat = -1 表示点炮者，由调用方填写）。
 */
export function computePayments(han, fu, isTsumo, dealer, honba = 0, riichiSticks = 0) {
  const base = basePoints(han, fu);
  const from = [];
  let total = 0;

  if (isTsumo) {
    if (dealer) {
      const each = ceil100(base * 2) + honba * 100;
      for (let i = 0; i < 4; i++) from.push({ seat: i, amount: each });
      total = each * 3;
    } else {
      for (let i = 0; i < 4; i++) {
        const amt = i === dealer
          ? ceil100(base * 2) + honba * 100
          : ceil100(base) + honba * 100;
        from.push({ seat: i, amount: amt });
        total += amt;
      }
    }
  } else {
    total = ceil100(base * (dealer ? 6 : 4)) + honba * 300;
    from.push({ seat: -1, amount: total });
  }
  total += riichiSticks * 1000;
  return { total, from, base };
}

function isDragon(k) { return k >= 31; }
function isWind(k) { return k >= 27 && k <= 30; }
function isYakuhaiPair(k, seatWind, roundWind) {
  if (isDragon(k)) return true;
  if (k === 27 + seatWind) return true;
  if (k === 27 + roundWind) return true;
  return false;
}

function pairFu(k, seatWind, roundWind) {
  let f = 0;
  if (isDragon(k)) f += 2;
  if (k === 27 + seatWind) f += 2;
  if (k === 27 + roundWind) f += 2;
  return f;
}

function waitFuOf(wait) {
  return wait.type === 'tanki' || wait.type === 'kanchan' || wait.type === 'penchan' ? 2 : 0;
}


function computeFu(blocks, pairKind, wait, opts) {
  const { isTsumo, menzen, pinfu, seatWind, roundWind } = opts;
  let fu = 20;
  if (isTsumo) fu += 2;
  if (menzen && !isTsumo) fu += 10;
  for (const b of blocks) {
    if (b.type !== 'tri') continue;
    let f;
    if (b.kan) f = b.concealed ? 16 : 8;
    else f = b.concealed ? 4 : 2;
    if (isTerminalOrHonor(b.start)) f *= 2;
    fu += f;
  }
  fu += pairFu(pairKind, seatWind, roundWind);
  fu += waitFuOf(wait);
  if (pinfu) return isTsumo ? 20 : 30;
  fu = Math.ceil(fu / 10) * 10;
  if (fu === 20) fu = 30; // 喰い平和形 / 20 符切り上げ
  return fu;
}

/** 基于「面子集合 + 雀头 + 待ち」计算役与符 */
function evalBlocks(blocks, pairKind, wait, ctx) {
  const {
    menzen, isTsumo, winKind, seatWind, roundWind,
    riichi, doubleRiichi, ippatsu, chankan, rinshan, haitei, houtei,
    isTenhou, isChiihou,
  } = ctx;

  const seqs = blocks.filter((b) => b.type === 'seq');
  const tris = blocks.filter((b) => b.type === 'tri');
  const allKinds = [];
  for (const b of blocks) {
    if (b.type === 'seq') allKinds.push(b.start, b.start + 1, b.start + 2);
    else allKinds.push(b.start);
  }
  allKinds.push(pairKind);

  const allSeq = seqs.length === 4;
  const allTri = tris.length === 4;
  const concealedTri = tris.filter((b) => b.concealed).length;
  const kanCount = blocks.filter((b) => b.kan).length;
  const dragonTri = tris.filter((b) => isDragon(b.start)).length;
  const windTri = tris.filter((b) => isWind(b.start)).length;

  const names = [];
  const add = (name, han) => names.push({ name, han });

  // ---------- 役满 ----------
  let yakuman = 0;
  const yakumanNames = [];
  const addY = (name, mult = 1) => { yakuman += mult; yakumanNames.push({ name, han: 13 * mult }); };

  if (isTenhou) addY('天和');
  if (isChiihou) addY('地和');
  if (concealedTri === 4) addY(wait.type === 'tanki' ? '四暗刻单骑' : '四暗刻', wait.type === 'tanki' ? 2 : 1);
  if (dragonTri === 3) addY('大三元');
  if (windTri === 4) addY('大四喜', 2);
  else if (windTri === 3 && isWind(pairKind)) addY('小四喜');
  if (kanCount === 4) addY('四杠子');
  if (allKinds.every((k) => isHonorKind(k))) addY('字一色');
  if (allKinds.every((k) => isGreenKind(k))) addY('绿一色');
  if (allTri && allKinds.every((k) => isTerminalKind(k))) addY('清老头');

  // 九莲宝灯
  if (menzen && seqs.length > 0) {
    const suit = Math.floor(allKinds[0] / 9);
    const onlyOneSuit = allKinds.every((k) => k < 27 && Math.floor(k / 9) === suit);
    if (onlyOneSuit) {
      const counts = new Array(9).fill(0);
      for (const k of allKinds) counts[k % 9]++;
      const base = [3, 1, 1, 1, 1, 1, 1, 1, 3];
      let ok = true;
      for (let i = 0; i < 9; i++) if (counts[i] < base[i]) ok = false;
      if (ok) {
        const extraRank = counts.reduce((s, v, i) => s + (v - base[i]), 0) === 1
          ? counts.findIndex((v, i) => v - base[i] === 1) : -1;
        if (extraRank >= 0) {
          const pure = winKind % 9 === extraRank && Math.floor(winKind / 9) === suit;
          addY(pure ? '纯正九莲宝灯' : '九莲宝灯', pure ? 2 : 1);
        }
      }
    }
  }

  if (yakuman > 0) {
    return {
      yakuman, han: 13 * yakuman,
      fu: computeFu(blocks, pairKind, wait, { isTsumo, menzen, pinfu: false, seatWind, roundWind }),
      yaku: yakumanNames, names: yakumanNames.map((y) => y.name),
      dora: 0, ura: 0, red: 0,
    };
  }

  // ---------- 普通役 ----------
  if (doubleRiichi) add('两立直', 2);
  else if (riichi) add('立直', 1);
  if (ippatsu && (riichi || doubleRiichi)) add('一发', 1);
  if (menzen && isTsumo) add('门前清自摸和', 1);
  if (chankan) add('抢杠', 1);
  if (rinshan) add('岭上开花', 1);
  if (haitei) add('海底摸月', 1);
  if (houtei) add('河底捞鱼', 1);

  const pinfu = menzen && allSeq && wait.type === 'ryanmen' && !isYakuhaiPair(pairKind, seatWind, roundWind);
  if (pinfu) add('平和', 1);

  const noTermHonor = allKinds.every((k) => !isTerminalOrHonor(k));
  if (noTermHonor) add('断幺九', 1);

  // 一杯口 / 二杯口
  if (menzen) {
    const seqKeys = {};
    for (const b of seqs) seqKeys[b.start] = (seqKeys[b.start] || 0) + 1;
    let pairsOfSeq = 0;
    for (const k in seqKeys) pairsOfSeq += Math.floor(seqKeys[k] / 2);
    if (pairsOfSeq >= 2) add('二杯口', 3);
    else if (pairsOfSeq === 1) add('一杯口', 1);
  }

  // 役牌
  for (const b of tris) {
    if (isDragon(b.start)) {
      add(`${['白', '发', '中'][b.start - 31]}`, 1);
    } else if (b.start === 27 + seatWind) {
      add('自风', 1);
    }
    if (b.start === 27 + roundWind) add('场风', 1);
  }

  // 三色同顺
  {
    let found = 0;
    for (let r = 0; r < 7; r++) {
      if (seqs.some((b) => b.start === r) && seqs.some((b) => b.start === 9 + r) && seqs.some((b) => b.start === 18 + r)) found++;
    }
    if (found > 0) add('三色同顺', menzen ? 2 : 1);
  }
  // 三色同刻
  {
    let found = 0;
    for (let r = 0; r < 9; r++) {
      if (tris.some((b) => b.start === r) && tris.some((b) => b.start === 9 + r) && tris.some((b) => b.start === 18 + r)) found++;
    }
    if (found > 0) add('三色同刻', 2);
  }
  // 一气通贯
  {
    const bySuit = [false, false, false];
    for (let s = 0; s < 3; s++) {
      const has = (r) => seqs.some((b) => b.start === s * 9 + r);
      if (has(0) && has(3) && has(6)) bySuit[s] = true;
    }
    if (bySuit.some(Boolean)) add('一气通贯', menzen ? 2 : 1);
  }

  // 全带幺九 / 混老头
  const everyBlockHasOrphan = blocks.every((b) => {
    if (b.type === 'seq') return b.start % 9 === 0 || b.start % 9 === 6;
    return isTerminalOrHonor(b.start);
  }) && isTerminalOrHonor(pairKind);
  if (everyBlockHasOrphan && !allTri) {
    const hasHonor = allKinds.some(isHonorKind);
    if (hasHonor) add('混全带幺九', menzen ? 2 : 1);
    else add('纯全带幺九', menzen ? 3 : 2);
  }
  if (allTri && allKinds.every((k) => isTerminalOrHonor(k))) add('混老头', 2);

  // 一色
  {
    const suits = new Set();
    let hasHonor = false;
    for (const k of allKinds) {
      if (isHonorKind(k)) hasHonor = true;
      else suits.add(Math.floor(k / 9));
    }
    if (suits.size === 1) {
      if (hasHonor) add('混一色', menzen ? 3 : 2);
      else add('清一色', menzen ? 6 : 5);
    }
  }

  if (allTri) add('对对和', 2);
  if (concealedTri === 3) add('三暗刻', 2);
  if (kanCount === 3) add('三杠子', 2);
  if (dragonTri === 2 && isDragon(pairKind)) add('小三元', 2);

  const yakuHan = names.reduce((s, y) => s + y.han, 0);
  if (yakuHan === 0) return null;

  const fu = computeFu(blocks, pairKind, wait, { isTsumo, menzen, pinfu, seatWind, roundWind });

  return {
    yakuman: 0, han: yakuHan, fu, yaku: names,
    names: names.map((y) => y.name), dora: 0, ura: 0, red: 0,
  };
}

function countDora(tiles, indicators, isUra, riichiOk) {
  if (!indicators || indicators.length === 0) return 0;
  const counts = countsOfTiles(tiles);
  let n = 0;
  for (const ind of indicators) n += counts[doraFromIndicator(ind)];
  return n;
}

function countRed(tiles) {
  let n = 0;
  for (const t of tiles) if (t[0] === '0') n++;
  return n;
}

/**
 * 主入口。
 * ctx: {
 *   concealedTiles: string[], melds: [{type,tiles}],
 *   winTile, isTsumo, riichi, doubleRiichi, ippatsu, chankan, rinshan, haitei, houtei,
 *   roundWind, seatWind, isTenhou, isChiihou, doraIndicators, uraIndicators
 * }
 */
export function evaluateWin(ctx) {
  const melds = normMelds(ctx.melds || []);
  const meldCount = melds.length;
  const counts = countsOfTiles(ctx.concealedTiles);
  const total = ctx.concealedTiles.length;
  const menzen = melds.every((m) => !m.open);
  const base = {
    menzen, isTsumo: ctx.isTsumo, winKind: kindOf(ctx.winTile),
    seatWind: ctx.seatWind ?? 0, roundWind: ctx.roundWind ?? 0,
    riichi: !!ctx.riichi, doubleRiichi: !!ctx.doubleRiichi, ippatsu: !!ctx.ippatsu,
    chankan: !!ctx.chankan, rinshan: !!ctx.rinshan, haitei: !!ctx.haitei, houtei: !!ctx.houtei,
    isTenhou: !!ctx.isTenhou, isChiihou: !!ctx.isChiihou,
  };

  const candidates = [];

  // 国士
  if (meldCount === 0 && isKokushiShape(counts, total)) {
    const orphans = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
    const winKind = kindOf(ctx.winTile);
    const thirteen = counts[winKind] === 2 &&
      orphans.every((k) => counts[k] >= 1) &&
      counts.reduce((s, v, k) => s + (orphans.includes(k) ? 0 : v), 0) === 0;
    // 13 面：和牌前 13 种幺九各一张
    const before = counts.slice();
    before[winKind]--;
    const thirteenWait = orphans.every((k) => before[k] === 1);
    const mult = thirteenWait ? 2 : 1;
    return {
      yakuman: mult, han: 13 * mult, fu: 0,
      yaku: [{ name: thirteenWait ? '国士无双十三面' : '国士无双', han: 13 * mult }],
      names: [thirteenWait ? '国士无双十三面' : '国士无双'],
      dora: 0, ura: 0, red: 0, menzen: true,
    };
  }

  // 七对子
  if (meldCount === 0 && isChiitoiShape(counts, total)) {
    const names = [];
    if (ctx.doubleRiichi) names.push({ name: '两立直', han: 2 });
    else if (ctx.riichi) names.push({ name: '立直', han: 1 });
    if (ctx.ippatsu && (ctx.riichi || ctx.doubleRiichi)) names.push({ name: '一发', han: 1 });
    if (ctx.isTsumo) names.push({ name: '门前清自摸和', han: 1 });
    names.push({ name: '七对子', han: 2 });
    const allKinds = [];
    for (let k = 0; k < NUM_KINDS; k++) if (counts[k] > 0) allKinds.push(k);
    if (allKinds.every((k) => !isTerminalOrHonor(k))) names.push({ name: '断幺九', han: 1 });
    if (allKinds.every((k) => isHonorKind(k))) names.push({ name: '字一色', han: 13 });
    else if (allKinds.every(isTerminalOrHonor)) names.push({ name: '混老头', han: 2 });
    if (allKinds.every((k) => isGreenKind(k))) names.push({ name: '绿一色', han: 13 });
    const suits = new Set();
    let hasHonor = false;
    for (const k of allKinds) { if (isHonorKind(k)) hasHonor = true; else suits.add(Math.floor(k / 9)); }
    if (suits.size === 1 && !names.some((n) => n.han >= 13)) {
      names.push({ name: hasHonor ? '混一色' : '清一色', han: hasHonor ? 3 : 6 });
    }
    const yakuman = names.some((n) => n.han >= 13);
    if (yakuman) {
      const y = names.filter((n) => n.han >= 13);
      const total = y.reduce((s, n) => s + 13, 0);
      candidates.push({ yakuman: total / 13, han: total, fu: 25, yaku: y, names: y.map((n) => n.name), menzen: true });
    } else {
      candidates.push({
        yakuman: 0, han: names.reduce((s, n) => s + n.han, 0), fu: 25,
        yaku: names, names: names.map((n) => n.name), menzen: true,
      });
    }
  }

  // 标准型
  const decomp = decomposeStandard(counts, 4 - meldCount);
  const winKind = kindOf(ctx.winTile);

  for (const d of decomp) {
    const handBlocks = d.sets.map((s) => ({
      type: s.type, start: s.start, kan: false, concealed: true, open: false,
    }));
    const blocks = [...handBlocks, ...melds];

    // 枚举和牌张的归属解释
    const waits = [];
    if (d.pair === winKind) waits.push({ type: 'tanki', blockIdx: -1 });
    d.sets.forEach((s, idx) => {
      if (s.type === 'tri' && s.start === winKind) waits.push({ type: 'shanpon', blockIdx: idx });
      if (s.type === 'seq') {
        if (s.start === winKind) {
          // 和牌在顺子低位：6,7,8 和 6 -> 边张；否则两面
          waits.push({ type: s.start % 9 === 6 ? 'penchan' : 'ryanmen', blockIdx: idx });
        } else if (s.start + 1 === winKind) {
          waits.push({ type: 'kanchan', blockIdx: idx });
        } else if (s.start + 2 === winKind) {
          waits.push({ type: s.start % 9 === 0 ? 'penchan' : 'ryanmen', blockIdx: idx });
        }
      }
    });

    for (const wait of waits) {
      // 荣和嵌张/单骑/边张算符；荣和张在三元牌刻子上算「明刻」用于暗刻判定
      const b2 = blocks.map((b) => ({ ...b }));
      if (!ctx.isTsumo && wait.type === 'shanpon') {
        const idx = wait.blockIdx;
        if (idx >= 0) b2[idx].concealed = false;
      }
      const res = evalBlocks(b2, d.pair, wait, base);
      if (res) candidates.push(res);
    }
  }

  if (candidates.length === 0) return null;

  // 取最终点数最大的解释
  const allTiles = [...ctx.concealedTiles, ...(ctx.melds || []).flatMap((m) => m.tiles)];
  const dora = countDora(allTiles, ctx.doraIndicators, false);
  const ura = ctx.riichi || ctx.doubleRiichi ? countDora(allTiles, ctx.uraIndicators, true) : 0;
  const red = countRed(allTiles);

  const mult = ctx.isTsumo ? (ctx.dealer ? 3 : 2) : (ctx.dealer ? 6 : 4);
  let best = null;
  for (const c of candidates) {
    const isYakuman = (c.yakuman || 0) > 0;
    const totalHan = isYakuman ? c.han : c.han + dora + ura + red;
    const fu = c.fu;
    const score = isYakuman ? 8000 * c.yakuman * mult : basePoints(totalHan, fu) * mult;
    const better = !best
      || score > best.score
      || (score === best.score && totalHan > best.totalHan)
      || (score === best.score && totalHan === best.totalHan
          && (isYakuman ? fu < best.fu : fu > best.fu));
    if (better) {
      best = {
        ...c, totalHan, score,
        dora: isYakuman ? 0 : dora,
        ura: isYakuman ? 0 : ura,
        red: isYakuman ? 0 : red,
      };
    }
  }
  if (!best) return null;
  best.menzen = menzen;
  return best;
}
