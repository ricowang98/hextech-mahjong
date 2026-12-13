// 对局主状态机。
import {
  kindOf, isRed, isTerminalOrHonor, tileFromKind, sortTiles, tileText, doraFromIndicator,
} from './tiles.js';
import { shanten } from './shanten.js';
import { evaluateWin, computePayments, basePoints, limitName } from './yaku.js';
import { CARDS, CARD_BY_ID, drawCards } from './augments.js';
import { AI } from './ai.js';

export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

const WIND_NAMES = ['东', '南', '西', '北'];

function buildWall(rng) {
  const tiles = [];
  for (let k = 0; k < 34; k++) {
    for (let i = 0; i < 4; i++) {
      const red = i === 0 && (k === 4 || k === 13 || k === 22); // 5m/5p/5s 一张赤
      tiles.push(tileFromKind(k, red));
    }
  }
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  return tiles;
}

function nextSeat(s) { return (s + 1) % 4; }

/** 判断 counts 能否恰好拆成 n 个面子（不留雀头） */
function canFormSets(counts, n) {
  const c = counts;
  let i = 0;
  const rec = (i, left) => {
    while (i < 34 && c[i] === 0) i++;
    if (i >= 34) return left === 0;
    if (left === 0) return false;
    if (c[i] >= 3) {
      c[i] -= 3;
      if (rec(i, left - 1)) { c[i] += 3; return true; }
      c[i] += 3;
    }
    if (i < 27 && i % 9 <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
      c[i]--; c[i + 1]--; c[i + 2]--;
      if (rec(i, left - 1)) { c[i]++; c[i + 1]++; c[i + 2]++; return true; }
      c[i]++; c[i + 1]++; c[i + 2]++;
    }
    return false;
  };
  return rec(0, n);
}

export class Game {
  constructor(opts = {}) {
    this.seed = opts.seed ?? (Date.now() & 0xffffffff);
    this.rng = makeRng(this.seed);
    this.humanSeat = opts.humanSeat ?? 0;
    this.totalHands = opts.totalHands ?? 4;
    this.startScore = opts.startScore ?? 25000;
    this.enableAugments = opts.enableAugments !== false;

    this.players = [0, 1, 2, 3].map((seat) => ({
      seat,
      name: seat === this.humanSeat ? '你' : ['AI 白夜', 'AI 苍井', 'AI 黑川'][(seat - this.humanSeat + 3) % 3],
      isHuman: seat === this.humanSeat,
      hand: [], melds: [], discards: [],
      riichi: false, doubleRiichi: false, ippatsu: false, riichiTurn: null,
      tempFuriten: false, furiten: false, waitKinds: [], tenpai: false,
      scores: this.startScore, wind: 0,
      augments: [],
      drawn: null,
      kanCount: 0,
    }));

    this.ai = [0, 1, 2, 3].map((seat) => new AI(seat));
    this.events = [];
    this.phase = 'idle';
    this.turn = 0;
    this.dealerSeat = 0;
    this.roundWind = 0;
    this.handInRound = 1;
    this.honba = 0;
    this.riichiSticks = 0;
    this.bank = 0;
    this.wall = [];
    this.deadWall = [];
    this.doraIndicators = [];
    this.uraIndicators = [];
    this.kanRevealed = 0;
    this.rinshanUsed = 0;
    this.lastDiscard = null;
    this.pendingCall = null;
    this.handResult = null;
    this.draft = null;
    this.matchEnded = false;
    this.hintText = '';
    this.firstTurn = true;
    this.actionsDone = 0;
  }

  // ---------------- 事件 ----------------
  pushEvent(type, text, extra = {}) {
    this.events.push({ type, text, ...extra });
    if (this.events.length > 60) this.events.shift();
  }

  // ---------------- 开局 ----------------
  start() {
    this.dealerSeat = 0;
    this.roundWind = 0;
    this.handInRound = 1;
    this.honba = 0;
    this.riichiSticks = 0;
    this.matchEnded = false;
    this.startHand();
  }

  startHand() {
    const rng = this.rng;
    const wall = buildWall(rng);
    this.deadWall = wall.splice(0, 14);
    this.wall = wall;
    this.doraIndicators = [this.deadWall[4]];
    this.uraIndicators = [this.deadWall[9]];
    this.kanRevealed = 0;
    this.rinshanUsed = 0;

    for (const p of this.players) {
      p.hand = [];
      p.melds = [];
      p.discards = [];
      p.riichi = false;
      p.doubleRiichi = false;
      p.ippatsu = false;
      p.riichiTurn = null;
      p.tempFuriten = false;
      p.furiten = false;
      p.waitKinds = [];
      p.tenpai = false;
      p.drawn = null;
      p.kanCount = 0;
      p.wind = (p.seat - this.dealerSeat + 4) % 4;
    }

    const order = [];
    for (let i = 0; i < 4; i++) order.push((this.dealerSeat + i) % 4);
    for (let round = 0; round < 13; round++) {
      for (const s of order) this.players[s].hand.push(this.wall.pop());
    }
    for (const p of this.players) p.hand = sortTiles(p.hand);

    this.turn = this.dealerSeat;
    this.firstTurn = true;
    this.handResult = null;
    this.lastDiscard = null;
    this.pendingCall = null;
    this.hintText = '';

    this.pushEvent('hand_start', `—— ${this.roundLabel()} 开始 ——`);

    if (this.enableAugments) {
      this.beginDraft();
    } else {
      this.beginTurn();
    }
  }

  roundLabel() {
    return `${WIND_NAMES[this.roundWind]}${this.handInRound}局${this.honba > 0 ? ` ${this.honba}本场` : ''}`;
  }

  // ---------------- 抽卡 ----------------
  beginDraft() {
    this.phase = 'draft';
    const bias = Math.min(2, Math.floor((this.roundWind * 4 + this.handInRound - 1) / 2));
    this.draft = { options: {}, picked: {}, replace: {} };
    for (const p of this.players) {
      if (!p.isHuman) {
        const owned = new Set(p.augments.map((a) => a.id));
        const opts = drawCards(3, this.rng, bias, owned);
        const chosen = this.ai[p.seat].chooseDraft(this, p, opts);
        const replace = p.augments.length >= 3 ? p.augments[0].id : null;
        this.applyDraftPick(p.seat, chosen, replace, true);
      } else {
        const owned = new Set(p.augments.map((a) => a.id));
        this.draft.options[p.seat] = drawCards(3, this.rng, bias, owned);
      }
    }
  }

  applyDraftPick(seat, cardId, replaceId, silent = false) {
    const p = this.players[seat];
    const card = CARD_BY_ID[cardId];
    if (!card) throw new Error('unknown card ' + cardId);
    if (p.augments.length >= 3) {
      const idx = p.augments.findIndex((a) => a.id === replaceId);
      if (idx < 0) p.augments.pop();
      else p.augments.splice(idx, 1);
    }
    p.augments.push(card);
    this.draft.picked[seat] = true;
    if (!silent) {
      this.pushEvent('augment', `${p.name} 抽到了「${card.name}」`, { seat, augmentId: card.id });
    } else {
      this.pushEvent('augment', `${p.name} 抽到了「${card.name}」`, { seat, augmentId: card.id });
    }
    if (seat === this.humanSeat) {
      this.draft.options[seat] = null;
    }
    if (this.players.every((pl) => this.draft.picked[pl.seat])) {
      this.finishDraft();
    }
  }

  finishDraft() {
    this.draft = null;
    // 开局红利
    for (const p of this.players) {
      for (const a of p.augments) {
        if (a.effect.type === 'startPoints') {
          p.scores += a.effect.amount;
          this.bank -= a.effect.amount;
        }
      }
    }
    this.beginTurn();
  }

  // ---------------- 回合 ----------------
  beginTurn() {
    this.phase = 'draw';
    this.turn = this.dealerSeat;
    this.pushEvent('turn', `${this.players[this.turn].name} 的回合`);
  }

  doDraw(seat, rinshan = false) {
    if (!rinshan && this.wall.length === 0) {
      this.exhaustiveDraw('荒牌流局');
      return;
    }
    const p = this.players[seat];
    let tile;
    if (rinshan) {
      tile = this.deadWall[this.rinshanUsed++];
    } else {
      tile = this.wall.pop();
    }
    // 黄金右手：摸两张，自动保留更有利的一张
    if (!rinshan && p.augments.some((a) => a.effect.type === 'drawTwo') && this.wall.length > 0) {
      const alt = this.wall.pop();
      const keep = this.ai[seat].pickBetterDraw(p, tile, alt);
      const other = keep === tile ? alt : tile;
      this.wall.unshift(other);
      tile = keep;
    }
    p.hand.push(tile);
    p.hand = sortTiles(p.hand);
    p.drawn = tile;
    p.tempFuriten = false;
    this.lastDraw = { rinshan, haitei: !rinshan && this.wall.length === 0 };
    this.phase = 'await_discard';
    this.turn = seat;
    this.updatePlayerState(p);
    if (!rinshan) this.firstTurn = this.firstTurn && p.discards.length === 0;
    this.pushEvent('draw', `${p.name} 摸牌`, { seat, tile });
  }

  updatePlayerState(p) {
    const expect = 13 - 3 * p.melds.length;
    if (p.hand.length !== expect) {
      p.tenpai = false;
      return;
    }
    const counts = new Array(34).fill(0);
    for (const t of p.hand) counts[kindOf(t)]++;
    const meldCount = p.melds.length;
    p.tenpai = shanten(counts, meldCount) === 0;
    const waits = [];
    if (p.tenpai) {
      for (let k = 0; k < 34; k++) {
        if (counts[k] >= 4) continue;
        counts[k]++;
        if (shanten(counts, meldCount) === -1) waits.push(k);
        counts[k]--;
      }
    }
    p.waitKinds = waits;
    p.furiten = false;
    if (waits.length > 0) {
      for (const d of p.discards) {
        if (waits.includes(kindOf(d.tile))) { p.furiten = true; break; }
      }
    }
  }

  // ---------------- 可行动作 ----------------
  getActions(seat) {
    const p = this.players[seat];
    const empty = {
      discard: false, riichi: false, riichiTiles: [], tsumo: false, ron: false,
      chi: [], pon: false, kan: [], pass: false, nineGates: false,
    };
    if (this.matchEnded) return empty;

    if (this.phase === 'await_call' && this.pendingCall) {
      const opt = this.pendingCall.options[seat];
      if (opt) return opt;
      return empty;
    }
    if (this.phase !== 'await_discard' || this.turn !== seat) return empty;

    const acts = { ...empty, discard: true };
    const win = this.tryWin(seat, true, p.drawn);
    acts.tsumo = !!win;
    const tiles = [...new Set(p.hand)];
    if (this.canRiichi(seat)) {
      acts.riichi = true;
      acts.riichiTiles = tiles.filter((t) => this.riichiDiscardOk(seat, t));
    }
    acts.kan = this.kanOptions(seat);
    if (this.isFirstTurnNineGates(seat)) acts.nineGates = true;
    return acts;
  }

  isFirstTurnNineGates(seat) {
    const p = this.players[seat];
    if (p.melds.length > 0 || p.discards.length > 0) return false;
    if (this.turn !== seat || p.hand.length !== 14) return false;
    const kinds = new Set(p.hand.map(kindOf));
    let n = 0;
    for (const k of kinds) if (isTerminalOrHonor(k)) n++;
    return n >= 9;
  }

  kanOptions(seat) {
    const p = this.players[seat];
    if (this.turn !== seat || this.phase !== 'await_discard') return [];
    const out = [];
    if (p.riichi) return out;
    const counts = new Array(34).fill(0);
    for (const t of p.hand) counts[kindOf(t)]++;
    for (let k = 0; k < 34; k++) {
      if (counts[k] === 4) out.push({ type: 'concealed', tile: tileFromKind(k) });
    }
    for (const m of p.melds) {
      if (m.type === 'pon' && counts[kindOf(m.tiles[0])] >= 1) {
        out.push({ type: 'added', tile: m.tiles[0] });
      }
    }
    return out;
  }

  canRiichi(seat) {
    const p = this.players[seat];
    if (p.riichi || !p.melds.every((m) => m.type === 'ankan')) return false;
    if (p.scores < 1000 && !p.augments.some((a) => a.effect.type === 'riichiFree')) return false;
    if (this.wall.length < 4) return false;
    return p.hand.length === 14;
  }

  riichiDiscardOk(seat, tile) {
    const p = this.players[seat];
    const rest = p.hand.slice();
    rest.splice(rest.indexOf(tile), 1);
    const counts = new Array(34).fill(0);
    for (const t of rest) counts[kindOf(t)]++;
    return shanten(counts, p.melds.length) === 0;
  }

  // ---------------- 和牌判定 ----------------
  winContext(p, isTsumo, winTile, extra = {}) {
    const hand = p.hand.slice();
    if (!isTsumo) hand.push(winTile);
    return {
      concealedTiles: hand,
      melds: p.melds,
      winTile,
      isTsumo,
      riichi: p.riichi,
      doubleRiichi: p.doubleRiichi,
      ippatsu: p.ippatsu,
      chankan: !!extra.chankan,
      rinshan: !!extra.rinshan,
      haitei: !!extra.haitei,
      houtei: !!extra.houtei,
      roundWind: this.roundWind,
      seatWind: p.wind,
      doraIndicators: this.doraIndicators,
      uraIndicators: this.uraIndicators,
      dealer: p.seat === this.dealerSeat,
    };
  }

  tryWin(seat, isTsumo, winTile, extra = {}) {
    const p = this.players[seat];
    if (!winTile) return null;
    const ctx = this.winContext(p, isTsumo, winTile, extra);
    try {
      const res = evaluateWin(ctx);
      if (!res) return null;
      return this.applyWinnerAugments(p, res, { isTsumo, winTile });
    } catch (e) {
      console.error('evaluate error', e);
      return null;
    }
  }

  /** 强化卡对「和牌结果」的修正 */
  applyWinnerAugments(p, res, { isTsumo, winTile }) {
    let han = res.yakuman > 0 ? res.han : res.totalHan;
    let yakuman = res.yakuman || 0;
    const yaku = res.yaku.slice();
    const fullTiles = p.hand.includes(winTile) ? p.hand.slice() : [...p.hand, winTile];
    const allKinds = new Set();
    for (const t of fullTiles) allKinds.add(kindOf(t));
    for (const m of p.melds) for (const t of m.tiles) allKinds.add(kindOf(t));
    const noCalls = p.melds.every((m) => m.type === 'ankan');
    const isPairWait = res.names.includes('七对子') ? false : false;

    const ctxCond = {
      riichi: p.riichi || p.doubleRiichi,
      tsumo: isTsumo,
      menzen: res.menzen,
      allSimple: ![...allKinds].some((k) => isTerminalOrHonor(k)),
      flush: res.names.some((n) => n === '混一色' || n === '清一色'),
      chiitoi: res.names.includes('七对子'),
      ippatsu: p.ippatsu,
      someoneRiichi: this.players.some((o) => o !== p && o.riichi),
      noCalls,
      isLowest: p.scores === Math.min(...this.players.map((x) => x.scores)),
      pinfu: res.names.includes('平和'),
      pairWait: this.isPairWait(p, winTile),
      yakuhaiTriplet: res.names.filter((n) => ['白', '发', '中', '自风', '场风'].includes(n)).length,
    };

    let mul = 1;
    for (const a of p.augments) {
      const e = a.effect;
      if (e.type === 'hanPlus' && this.condMet(e.cond, ctxCond)) {
        han += e.amount;
        yaku.push({ name: `${a.name}`, han: e.amount });
      }
      if (e.type === 'hanPlusPer' && this.condMet(e.cond, ctxCond)) {
        const n = ctxCond.yakuhaiTriplet || 0;
        if (n > 0) { han += e.amount * n; yaku.push({ name: `${a.name}×${n}`, han: e.amount * n }); }
      }
      if (e.type === 'minHan') {
        if (han < e.amount) {
          yaku.push({ name: `${a.name}保底`, han: e.amount - han });
          han = e.amount;
        }
      }
      if (e.type === 'doraPlus') {
        const doraKinds = this.doraIndicators.map(doraFromIndicator);
        let n = 0;
        for (const t of [...fullTiles, ...p.melds.flatMap((m) => m.tiles)]) {
          if (doraKinds.includes(kindOf(t))) n++;
        }
        if (n > 0) { han += n * e.amount; yaku.push({ name: `${a.name}`, han: n * e.amount }); }
      }
      if (e.type === 'yakumanMul' && yakuman > 0) {
        yakuman *= e.amount;
        han = 13 * yakuman;
      }
      if (e.type === 'scoreMul' && this.condMet(e.cond, ctxCond)) {
        mul *= e.amount;
        yaku.push({ name: `${a.name}`, han: 0 });
      }
      if (e.type === 'doubleEdge') {
        // 和牌翻倍，点炮也翻倍（在支付时处理）
      }
    }

    return {
      ...res, han, yakuman, totalHan: han, yaku, mul,
      names: yaku.map((y) => y.name),
    };
  }

  isPairWait(p, winTile) {
    const counts = new Array(34).fill(0);
    const hand = p.hand.slice();
    if (!hand.includes(winTile)) hand.push(winTile);
    for (const t of hand) counts[kindOf(t)]++;
    const k = kindOf(winTile);
    if (counts[k] < 1) return false;
    counts[k]--;
    return canFormSets(counts, 4 - p.melds.length);
  }

  condMet(cond, c) {
    switch (cond) {
      case 'always': return true;
      case 'riichi': return !!c.riichi;
      case 'tsumo': return !!c.tsumo;
      case 'menzen': return !!c.menzen;
      case 'allSimple': return !!c.allSimple;
      case 'flush': return !!c.flush;
      case 'chiitoi': return !!c.chiitoi;
      case 'ippatsu': return !!c.ippatsu;
      case 'someoneRiichi': return !!c.someoneRiichi;
      case 'noCalls': return !!c.noCalls;
      case 'isLowest': return !!c.isLowest;
      case 'pinfu': return !!c.pinfu;
      case 'pairWait': return !!c.pairWait;
      case 'yakuhaiTriplet': return (c.yakuhaiTriplet || 0) > 0;
      default: return false;
    }
  }

  // ---------------- 打牌 ----------------
  doDiscard(seat, tile, riichi = false) {
    const p = this.players[seat];
    const idx = p.hand.indexOf(tile);
    if (idx < 0) throw new Error(`tile not in hand: ${tile}`);
    const tsumogiri = p.drawn === tile;
    p.hand.splice(idx, 1);
    p.hand = sortTiles(p.hand);
    p.drawn = null;

    if (riichi && !p.riichi) {
      p.doubleRiichi = p.discards.length === 0;
      p.riichi = true;
      p.riichiTurn = this.turnCount();
      p.ippatsu = true;
      const cost = p.augments.some((a) => a.effect.type === 'riichiFree') ? 0 : 1000;
      p.scores -= cost;
      this.riichiSticks += cost / 1000;
      this.pushEvent('riichi', `${p.name} 宣言立直！`, { seat });
    }

    if (!riichi) {
      // 立直后第二次打牌，一发失效
      if (p.ippatsu && p.riichi) p.ippatsu = false;
    }

    p.discards.push({ tile, tsumogiri, riichi, called: false });
    this.lastDiscard = { seat, tile };
    this.updatePlayerState(p);
    this.pushEvent('discard', `${p.name} 打出 ${tileText(tile)}`, { seat, tile });

    this.startCallWindow(seat, tile);
  }

  turnCount() { return this.actionsDone; }

  // ---------------- 鸣牌窗口 ----------------
  startCallWindow(fromSeat, tile) {
    this.actionsDone++;
    this.phase = 'await_call';
    const hasHoutei = this.wall.length === 0;

    const options = {};
    const ronSeats = [];
    for (const p of this.players) {
      if (p.seat === fromSeat) continue;
      if (p.tempFuriten || p.furiten) continue;
      const res = this.tryWin(p.seat, false, tile, { houtei: hasHoutei });
      if (res) {
        ronSeats.push(p.seat);
        options[p.seat] = {
          discard: false, riichi: false, riichiTiles: [], tsumo: false,
          ron: true, chi: [], pon: false, kan: [], pass: true, nineGates: false,
        };
      }
    }

    // 没有人和牌时才计算吃碰杠
    if (ronSeats.length === 0) {
      for (const p of this.players) {
        if (p.seat === fromSeat) continue;
        const counts = new Array(34).fill(0);
        for (const t of p.hand) counts[kindOf(t)]++;
        const k = kindOf(tile);
        const opt = {
          discard: false, riichi: false, riichiTiles: [], tsumo: false,
          ron: false, chi: [], pon: false, kan: [], pass: true, nineGates: false,
        };
        let any = false;
        if (p.riichi) { /* 立直后不能再鸣 */ } else {
          if (counts[k] >= 2) { opt.pon = true; any = true; }
          if (counts[k] >= 3) { opt.kan.push({ type: 'open', tile }); any = true; }
          if (p.seat === nextSeat(fromSeat)) {
            const r = k % 9;
            const suit = Math.floor(k / 9);
            if (k < 27) {
              if (r >= 2 && counts[k - 2] > 0 && counts[k - 1] > 0) { opt.chi.push({ use: [tileFromKind(k - 2), tileFromKind(k - 1)], tile }); any = true; }
              if (r >= 1 && r <= 7 && counts[k - 1] > 0 && counts[k + 1] > 0) { opt.chi.push({ use: [tileFromKind(k - 1), tileFromKind(k + 1)], tile }); any = true; }
              if (r <= 6 && counts[k + 1] > 0 && counts[k + 2] > 0) { opt.chi.push({ use: [tileFromKind(k + 1), tileFromKind(k + 2)], tile }); any = true; }
            }
          }
        }
        if (any) options[p.seat] = opt;
      }
    }

    this.pendingCall = { from: fromSeat, tile, options, ronSeats, houtei: hasHoutei };
    this.hintText = ronSeats.length > 0 ? '可以荣和！' : '';

    if (!options[this.humanSeat]) {
      this.resolveCalls();
    }
  }

  resolveCalls() {
    const pc = this.pendingCall;
    if (!pc) return;

    // 1) 荣和
    const passed = pc.passed || new Set();
    const liveRon = pc.ronSeats.filter((s) => !passed.has(s));
    if (liveRon.length > 0) {
      const winner = liveRon[0];
      this.settleWin(winner, {
        isTsumo: false, winTile: pc.tile, fromSeat: pc.from, houtei: pc.houtei,
      });
      return;
    }

    // 2) 鸣牌（AI 决策）
    let best = null;
    for (const [seatStr, opt] of Object.entries(pc.options)) {
      const seat = Number(seatStr);
      if (seat === this.humanSeat) continue;
      const choice = this.ai[seat].chooseCall(this, this.players[seat], opt, pc);
      if (choice) {
        const dist = (seat - pc.from + 4) % 4;
        if (!best || dist < best.dist) best = { seat, choice, dist };
      }
    }

    if (best) {
      this.applyCall(best.seat, best.choice, pc);
    } else {
      this.pendingCall = null;
      this.advanceTurn(pc.from);
    }
  }

  advanceTurn(fromSeat) {
    this.turn = nextSeat(fromSeat);
    this.phase = 'draw';
  }

  applyCall(seat, action, pc) {
    const p = this.players[seat];
    const fromDiscard = this.players[pc.from].discards;
    const d = fromDiscard[fromDiscard.length - 1];
    if (d) d.called = true;

    this.clearIppatsu();

    if (action.type === 'chi') {
      const use = action.use;
      for (const t of use) {
        const i = p.hand.indexOf(t);
        p.hand.splice(i, 1);
      }
      p.melds.push({ type: 'chi', tiles: sortTiles([...use, pc.tile]), from: pc.from, called: pc.tile });
      p.drawn = null;
      this.pushEvent('chi', `${p.name} 吃 ${tileText(pc.tile)}`, { seat });
      this.pendingCall = null;
      this.turn = seat;
      this.phase = 'await_discard';
      this.updatePlayerState(p);
      return;
    }
    if (action.type === 'pon') {
      const k = kindOf(pc.tile);
      let removed = 0;
      for (let i = p.hand.length - 1; i >= 0 && removed < 2; i--) {
        if (kindOf(p.hand[i]) === k) { p.hand.splice(i, 1); removed++; }
      }
      p.melds.push({ type: 'pon', tiles: [pc.tile, tileFromKind(k), tileFromKind(k)], from: pc.from, called: pc.tile });
      p.drawn = null;
      this.pushEvent('pon', `${p.name} 碰 ${tileText(pc.tile)}`, { seat });
      this.pendingCall = null;
      this.turn = seat;
      this.phase = 'await_discard';
      this.updatePlayerState(p);
      return;
    }
    if (action.type === 'kan') {
      const k = kindOf(pc.tile);
      let removed = 0;
      for (let i = p.hand.length - 1; i >= 0 && removed < 3; i--) {
        if (kindOf(p.hand[i]) === k) { p.hand.splice(i, 1); removed++; }
      }
      p.melds.push({ type: 'kan', tiles: [pc.tile, tileFromKind(k), tileFromKind(k), tileFromKind(k)], from: pc.from, called: pc.tile });
      p.kanCount++;
      this.revealDora();
      this.pushEvent('kan', `${p.name} 明杠 ${tileText(pc.tile)}！`, { seat });
      this.payKanBonus(p);
      this.pendingCall = null;
      this.turn = seat;
      this.doDraw(seat, true);
      return;
    }
    this.pendingCall = null;
    this.advanceTurn(pc.from);
  }

  doSelfKan(seat, kanType, kind) {
    const p = this.players[seat];
    if (kanType === 'concealed') {
      let removed = 0;
      for (let i = p.hand.length - 1; i >= 0 && removed < 4; i--) {
        if (kindOf(p.hand[i]) === kind) { p.hand.splice(i, 1); removed++; }
      }
      p.melds.push({ type: 'ankan', tiles: [0, 0, 0, 0].map(() => tileFromKind(kind)), from: -1, called: null });
      this.pushEvent('kan', `${p.name} 暗杠！`, { seat });
    } else {
      const meld = p.melds.find((m) => m.type === 'pon' && kindOf(m.tiles[0]) === kind);
      if (!meld) return;
      const i = p.hand.findIndex((t) => kindOf(t) === kind);
      p.hand.splice(i, 1);
      meld.type = 'kan';
      meld.tiles.push(tileFromKind(kind));
      this.pushEvent('kan', `${p.name} 加杠 ${tileText(tileFromKind(kind))}！`, { seat });
    }
    p.kanCount++;
    p.ippatsu = false;
    this.clearIppatsu();
    this.revealDora();
    this.payKanBonus(p);
    p.hand = sortTiles(p.hand);
    this.doDraw(seat, true);
  }

  clearIppatsu() {
    for (const p of this.players) p.ippatsu = false;
  }

  revealDora() {
    if (this.kanRevealed < 4) {
      this.kanRevealed++;
      this.doraIndicators.push(this.deadWall[4 + this.kanRevealed]);
      this.uraIndicators.push(this.deadWall[9 + this.kanRevealed]);
      this.pushEvent('dora', `新宝牌指示牌：${tileText(this.doraIndicators[this.doraIndicators.length - 1])}`);
    }
  }

  payKanBonus(p) {
    for (const a of p.augments) {
      if (a.effect.type === 'kanPoints') {
        p.scores += a.effect.amount;
        this.bank -= a.effect.amount;
        this.pushEvent('augment', `${a.name} 触发，+${a.effect.amount}`, { seat: p.seat });
      }
    }
  }

  // ---------------- 与人类交互 ----------------
  act(action) {
    if (this.matchEnded && action.type !== 'restart') return false;
    switch (action.type) {
      case 'draft_pick': {
        if (this.phase !== 'draft') return false;
        const opts = this.draft.options[this.humanSeat] || [];
        if (!opts.some((c) => c.id === action.id)) return false;
        this.applyDraftPick(this.humanSeat, action.id, action.replace ?? null);
        return true;
      }
      case 'discard': {
        if (this.phase !== 'await_discard' || this.turn !== this.humanSeat) return false;
        if (!this.players[this.humanSeat].hand.includes(action.tile)) return false;
        const me = this.players[this.humanSeat];
        if (me.riichi && action.tile !== me.drawn) return false;
        this.doDiscard(this.humanSeat, action.tile, false);
        return true;
      }
      case 'riichi': {
        if (this.phase !== 'await_discard' || this.turn !== this.humanSeat) return false;
        if (!this.canRiichi(this.humanSeat)) return false;
        if (!this.riichiDiscardOk(this.humanSeat, action.tile)) return false;
        this.doDiscard(this.humanSeat, action.tile, true);
        return true;
      }
      case 'tsumo': {
        if (this.phase !== 'await_discard' || this.turn !== this.humanSeat) return false;
        const p = this.players[this.humanSeat];
        const res = this.tryWin(this.humanSeat, true, p.drawn, this.lastDraw || {});
        if (!res) return false;
        this.settleWin(this.humanSeat, { isTsumo: true, winTile: p.drawn, ...(this.lastDraw || {}) });
        return true;
      }
      case 'ron': {
        if (this.phase !== 'await_call' || !this.pendingCall) return false;
        const opt = this.pendingCall.options[this.humanSeat];
        if (!opt || !opt.ron) return false;
        this.settleWin(this.humanSeat, {
          isTsumo: false, winTile: this.pendingCall.tile, fromSeat: this.pendingCall.from,
          houtei: this.pendingCall.houtei,
        });
        return true;
      }
      case 'kan_self': {
        if (this.phase !== 'await_discard' || this.turn !== this.humanSeat) return false;
        const opts = this.kanOptions(this.humanSeat);
        if (!opts.some((k) => k.type === action.kanType && kindOf(k.tile) === kindOf(action.tile))) return false;
        this.doSelfKan(this.humanSeat, action.kanType, kindOf(action.tile));
        return true;
      }
      case 'pon': case 'chi': case 'kan': {
        if (this.phase !== 'await_call' || !this.pendingCall) return false;
        if (!this.pendingCall.options[this.humanSeat]) return false;
        this.applyCall(this.humanSeat, action, this.pendingCall);
        return true;
      }
      case 'pass': {
        if (this.phase !== 'await_call' || !this.pendingCall) return false;
        const opt = this.pendingCall.options[this.humanSeat];
        if (opt && opt.ron) this.players[this.humanSeat].tempFuriten = true;
        delete this.pendingCall.options[this.humanSeat];
        this.pendingCall.passed = this.pendingCall.passed || new Set();
        this.pendingCall.passed.add(this.humanSeat);
        this.resolveCalls();
        return true;
      }
      case 'nine_gates': {
        if (!this.isFirstTurnNineGates(this.humanSeat)) return false;
        this.exhaustiveDraw('九种九牌');
        return true;
      }
      case 'next_hand': {
        if (this.phase !== 'hand_end') return false;
        this.nextHand();
        return true;
      }
      case 'restart': {
        this.restart();
        return true;
      }
      default:
        return false;
    }
  }

  // ---------------- 和牌结算 ----------------
  settleWin(seat, { isTsumo, winTile, fromSeat, chankan = false, rinshan = false, houtei = false }) {
    const p = this.players[seat];
    const res = this.tryWin(seat, isTsumo, winTile, { chankan, rinshan, houtei });
    if (!res) {
      this.pendingCall = null;
      this.advanceTurn(fromSeat ?? seat);
      return;
    }
    const dealer = seat === this.dealerSeat;
    const yakuman = res.yakuman || 0;
    const han = res.totalHan;
    const fu = res.fu;

    // 基础支付（不含本场/供托）
    let payments = [];
    const base = yakuman > 0 ? 8000 * yakuman : basePoints(han, fu);
    if (isTsumo) {
      for (const o of this.players) {
        if (o.seat === seat) continue;
        const amt = Math.ceil((base * (o.seat === this.dealerSeat ? 2 : 1)) / 100) * 100;
        payments.push({ seat: o.seat, amount: amt });
      }
    } else {
      const payer = this.players[fromSeat];
      const amt = Math.ceil((base * (dealer ? 6 : 4)) / 100) * 100;
      payments.push({ seat: fromSeat, amount: amt });
    }

    // 和牌方倍率（孤注一掷在这里也翻倍）
    let mul = res.mul || 1;
    for (const a of p.augments) {
      if (a.effect.type === 'doubleEdge') mul *= a.effect.amount;
    }
    mul = Math.min(mul, 4);
    if (mul !== 1) payments = payments.map((x) => ({ ...x, amount: Math.ceil((x.amount * mul) / 100) * 100 }));

    // 点炮方减伤 / 孤注一掷的反噬（仅荣和）
    if (!isTsumo) {
      const payer = this.players[fromSeat];
      let f = 1;
      for (const a of payer.augments) {
        if (a.effect.type === 'lossMul') f = Math.min(f, a.effect.amount);
        if (a.effect.type === 'doubleEdge') f *= a.effect.amount;
      }
      if (f !== 1) payments = payments.map((x) => ({ ...x, amount: Math.ceil((x.amount * f) / 100) * 100 }));
    }

    // 本场
    const honbaBonus = this.honba * (isTsumo ? 100 : 300);
    if (isTsumo) {
      payments = payments.map((x) => ({ ...x, amount: x.amount + this.honba * 100 }));
    } else {
      payments[0].amount += honbaBonus;
    }

    const deltas = [0, 0, 0, 0];
    let gained = 0;
    for (const x of payments) {
      deltas[x.seat] -= x.amount;
      gained += x.amount;
    }
    const sticks = this.riichiSticks;
    deltas[seat] += gained + sticks * 1000;

    for (let i = 0; i < 4; i++) this.players[i].scores += deltas[i];
    this.riichiSticks = 0;

    const yakuList = res.yaku.slice();
    if (res.dora) yakuList.push({ name: '宝牌', han: res.dora });
    if (res.ura) yakuList.push({ name: '里宝牌', han: res.ura });
    if (res.red) yakuList.push({ name: '赤宝牌', han: res.red });
    const winnerNames = yakuList.map((y) => y.name);
    const result = {
      type: isTsumo ? 'tsumo' : 'ron',
      winners: [{
        seat, han, fu, yakuman,
        yaku: yakuList,
        score: deltas[seat],
        hand: sortTiles(p.hand.slice()),
        melds: p.melds,
        dora: this.doraIndicators.map(doraFromIndicator).map(tileFromKind),
        ura: (p.riichi || p.doubleRiichi) ? this.uraIndicators.map(doraFromIndicator).map(tileFromKind) : [],
        limit: limitName(han, fu),
        totalHan: han,
        names: winnerNames,
      }],
      deltas,
      tenpai: [],
      reason: `${isTsumo ? '自摸' : '荣和'} · ${winnerNames.join(' ')}`,
    };

    this.pushEvent('win', `${p.name} ${isTsumo ? '自摸' : '荣和'}！${winnerNames.join(' ')} ${han}番${yakuman ? ` ${yakuman}倍役满` : ''} ${result.winners[0].limit}`, {
      seat, han, fu, delta: deltas,
    });
    this.handResult = result;
    this.phase = 'hand_end';
    this.pendingCall = null;
    this.dealerContinues = seat === this.dealerSeat;
  }

  // ---------------- 流局 ----------------
  exhaustiveDraw(reason = '荒牌流局') {
    const tenpai = this.players.filter((p) => {
      const counts = new Array(34).fill(0);
      for (const t of p.hand) counts[kindOf(t)]++;
      return p.hand.length % 3 === 1 && shanten(counts, p.melds.length) === 0;
    }).map((p) => p.seat);

    const deltas = [0, 0, 0, 0];
    const n = tenpai.length;
    if (n > 0 && n < 4) {
      const gain = 3000 / n;
      const loss = 3000 / (4 - n);
      for (let i = 0; i < 4; i++) deltas[i] = tenpai.includes(i) ? gain : -loss;
    }
    for (let i = 0; i < 4; i++) this.players[i].scores += deltas[i];

    // 听牌基金
    for (const p of this.players) {
      for (const a of p.augments) {
        if (a.effect.type === 'tenpaiBonus' && tenpai.includes(p.seat)) {
          this.players[p.seat].scores += a.effect.amount;
          this.bank -= a.effect.amount;
          this.pushEvent('augment', `${p.name} 的「${a.name}」触发 +${a.effect.amount}`, { seat: p.seat });
        }
      }
    }

    this.handResult = {
      type: 'draw', winners: [], deltas,
      tenpai, reason: `${reason}${n > 0 ? ` · 听牌：${tenpai.map((s) => this.players[s].name).join('、')}` : ' · 全员不听'}`,
    };
    this.pushEvent('ryuukyoku', `${reason}${n > 0 ? `，${tenpai.map((s) => this.players[s].name).join('、')} 听牌` : ''}`);
    this.phase = 'hand_end';
    this.pendingCall = null;
    this.dealerContinues = tenpai.includes(this.dealerSeat);
  }

  nextHand() {
    if (this.matchEnded) return;
    if (this.dealerContinues) {
      this.honba++;
    } else {
      this.honba = 0;
      this.dealerSeat = nextSeat(this.dealerSeat);
      this.handInRound++;
      if (this.handInRound > 4) {
        this.handInRound = 1;
        this.roundWind++;
      }
    }
    if (this.checkMatchEnd()) { this.phase = 'match_end'; return; }
    this.startHand();
  }

  checkMatchEnd() {
    const tobi = this.players.some((p) => p.scores < 0);
    const rounds = Math.floor(this.totalHands / 4);
    const finished = this.roundWind >= rounds;
    if (tobi || finished) {
      this.matchEnded = true;
      this.phase = 'match_end';
      const ranking = [...this.players].sort((a, b) => b.scores - a.scores);
      this.handResult = this.handResult || { type: 'draw', winners: [], deltas: [0, 0, 0, 0], tenpai: [], reason: '' };
      this.handResult.matchOver = true;
      this.handResult.ranking = ranking.map((p, i) => ({ seat: p.seat, name: p.name, scores: p.scores, rank: i + 1 }));
      this.handResult.reason = tobi ? '有人被飞，对局结束' : '东风战结束';
      this.pushEvent('match_end', tobi ? '有人被飞，对局结束！' : '对局结束！');
      return true;
    }
    return false;
  }

  restart() {
    this.start();
  }

  // ---------------- 让 AI 推进一步 ----------------
  step() {
    if (this.matchEnded) return false;
    if (this.phase === 'draft') {
      if (!this.draft.picked[this.humanSeat]) return false;
      return true;
    }
    if (this.phase === 'draw') {
      this.doDraw(this.turn);
      return true;
    }
    if (this.phase === 'await_discard') {
      if (this.turn === this.humanSeat) return false;
      const p = this.players[this.turn];
      // AI 先尝试自摸
      const res = this.tryWin(this.turn, true, p.drawn, this.lastDraw);
      if (res) {
        this.settleWin(this.turn, { isTsumo: true, winTile: p.drawn, ...this.lastDraw });
        return true;
      }
      const choice = this.ai[this.turn].chooseDiscard(this, p);
      const riichi = this.ai[this.turn].shouldRiichi(this, p) && this.riichiDiscardOk(this.turn, choice);
      this.doDiscard(this.turn, choice, riichi);
      return true;
    }
    if (this.phase === 'await_call') {
      // 人类有选项时由 UI 驱动
      const pc = this.pendingCall;
      if (pc && pc.options[this.humanSeat]) return false;
      this.resolveCalls();
      return true;
    }
    return false;
  }

  // ---------------- 出牌视图 ----------------
  toView() {
    const seat = this.humanSeat;
    const me = this.players[seat];
    const phaseMap = {
      draft: 'draft', draw: 'await_discard', await_discard: 'await_discard',
      await_call: 'await_call', hand_end: 'hand_end', match_end: 'match_end', idle: 'await_discard',
    };
    const actions = this.getActions(seat);
    let hint = this.hintText;
    if (!hint) {
      if (this.phase === 'draft') hint = '三选一 · 选择一张海克斯强化';
      else if (this.phase === 'await_discard' && this.turn === seat) hint = '点击手牌选中，再点一次或按「打」打出';
      else if (this.phase === 'await_call' && actions.ron) hint = '可以荣和！';
      else if (this.phase === 'await_call' && (actions.pon || actions.chi.length > 0 || actions.kan.length > 0)) hint = '可以鸣牌，也可以跳过';
      else if (this.matchEnded) hint = '对局结束';
      else hint = '等待其他玩家…';
    }
    const draftView = this.phase === 'draft' && this.draft && !this.draft.picked[seat]
      ? {
        forSeat: seat,
        options: this.draft.options[seat] || [],
        slotsUsed: me.augments.length,
        slotsMax: 3,
        mustReplace: me.augments.length >= 3,
      }
      : null;

    return {
      phase: phaseMap[this.phase] || 'await_discard',
      turn: this.turn,
      seat,
      roundLabel: this.roundLabel(),
      handIndex: this.roundWind * 4 + this.handInRound,
      totalHands: this.totalHands,
      honba: this.honba,
      riichiSticks: this.riichiSticks,
      wallRemaining: this.wall.length,
      doraIndicators: this.doraIndicators.slice(),
      scores: this.players.map((p) => p.scores),
      players: this.players.map((p) => ({
        seat: p.seat,
        name: p.name,
        isHuman: p.isHuman,
        handCount: p.hand.length,
        hand: p.seat === seat ? (() => {
          const h = sortTiles(p.hand);
          if (p.drawn != null) {
            const i = h.lastIndexOf(p.drawn);
            if (i >= 0) h.splice(i, 1);
          }
          return h;
        })() : null,
        drawn: p.seat === seat ? p.drawn : null,
        melds: p.melds,
        discards: p.discards,
        riichi: p.riichi,
        riichiTurn: p.riichiTurn,
        scores: p.scores,
        isDealer: p.seat === this.dealerSeat,
        wind: p.wind,
        tenpai: this.phase === 'hand_end' ? p.tenpai : null,
        augments: p.augments,
        furiten: p.furiten,
      })),
      lastDiscard: this.lastDiscard,
      actions: { ...actions, peek: this.peekFor(seat) },
      draft: draftView,
      result: this.handResult,
      events: this.events.slice(-40),
      hint,
      dealerSeat: this.dealerSeat,
    };
  }

  peekFor(seat) {
    const p = this.players[seat];
    if (!p.augments.some((a) => a.effect.type === 'peek')) return null;
    return this.wall.slice(-3).reverse(); // 接下来会摸到的 3 张
  }
}
