// 简单但可用的 AI：牌效率 + 基础防守 + 鸣牌判断。
import { kindOf, tileFromKind, sortTiles, isTerminalOrHonor, doraFromIndicator } from './tiles.js';
import { shanten } from './shanten.js';

const TILE_VALUE = {};

export class AI {
  constructor(seat, level = 1) {
    this.seat = seat;
    this.level = level;
  }

  // ---------- 抽卡 ----------
  chooseDraft(game, player, options) {
    if (!options || options.length === 0) return null;
    const tierScore = { silver: 10, gold: 26, prism: 55 };
    let best = options[0];
    let bestScore = -1;
    for (const c of options) {
      let s = tierScore[c.tier] + Math.random() * 8;
      // 与现有卡的协同：已有和牌倍率卡时更偏好加番
      if (player.augments.some((a) => a.effect.type === 'scoreMul') && c.effect.type === 'hanPlus') s += 12;
      if (player.augments.some((a) => a.effect.type === 'hanPlus') && c.effect.type === 'scoreMul') s += 12;
      if (s > bestScore) { bestScore = s; best = c; }
    }
    return best.id;
  }

  // ---------- 摸牌二选一 ----------
  pickBetterDraw(player, a, b) {
    const base = this.shantenAfter(player.hand, player.melds.length, null);
    const sa = this.shantenAfter(player.hand, player.melds.length, a);
    const sb = this.shantenAfter(player.hand, player.melds.length, b);
    if (sa !== sb) return sa < sb ? a : b;
    const ua = this.ukeireOf(player.hand.concat([a]), player.melds.length, game => game);
    const ub = this.ukeireOf(player.hand.concat([b]), player.melds.length, game => game);
    return ua >= ub ? a : b;
  }

  shantenAfter(hand, meldCount, tile) {
    const counts = new Array(34).fill(0);
    for (const t of hand) counts[kindOf(t)]++;
    if (tile) counts[kindOf(tile)]++;
    return shanten(counts, meldCount);
  }

  // ---------- 打牌 ----------
  chooseDiscard(game, player) {
    if (player.riichi) {
      return player.drawn ?? player.hand[player.hand.length - 1];
    }
    const hand = player.hand.slice();
    const meldCount = player.melds.length;
    const counts = new Array(34).fill(0);
    for (const t of hand) counts[kindOf(t)]++;
    const baseShanten = shanten(counts, meldCount);

    const threatened = this.threatLevel(game, player);
    const dangerWeight = threatened * (baseShanten >= 2 ? 18 : baseShanten === 1 ? 7 : 2);

    const doraKinds = game.doraIndicators.map(doraFromIndicator);
    const candidates = [...new Set(hand)];
    let best = candidates[0];
    let bestScore = -Infinity;

    for (const tile of candidates) {
      const k = kindOf(tile);
      const c2 = counts.slice();
      c2[k]--;
      const sh = shanten(c2, meldCount);
      let ukeire = 0;
      if (sh <= 2) {
        for (let n = 0; n < 34; n++) {
          if (c2[n] >= 4) continue;
          c2[n]++;
          if (shanten(c2, meldCount) < sh) ukeire += 4 - (c2[n] - 1);
          c2[n]--;
        }
      }
      let score = -sh * 1000 + ukeire * 6;
      if (isTerminalOrHonor(k)) score += 4;
      if (doraKinds.includes(k)) score -= 18;
      if (tile[0] === '0') score -= 26;
      if (hand.filter((t) => kindOf(t) === k).length >= 2) score -= 10;
      score -= dangerWeight * this.danger(game, player, k);
      score += Math.random() * 2;
      if (score > bestScore) { bestScore = score; best = tile; }
    }
    return best;
  }

  threatLevel(game, player) {
    let t = 0;
    for (const o of game.players) {
      if (o.seat === player.seat) continue;
      if (o.riichi) t += 2;
      if (o.melds.filter((m) => m.type !== 'ankan').length >= 2) t += 1;
    }
    return Math.min(t, 4);
  }

  /** 0 = 完全安全 … 1 = 非常危险 */
  danger(game, player, kind) {
    for (const o of game.players) {
      if (o.seat === player.seat) continue;
      if (!o.riichi) continue;
      if (o.discards.some((d) => kindOf(d.tile) === kind)) return 0;
    }
    // 筋牌与字牌的粗略估计
    if (kind >= 27) {
      const seen = game.players.reduce((n, p) => n + p.discards.filter((d) => kindOf(d.tile) === kind).length, 0);
      return seen >= 2 ? 0.25 : 0.45;
    }
    const r = kind % 9;
    if (r === 0 || r === 8) return 0.3;
    return 0.75;
  }

  ukeireOf(hand, meldCount, _) {
    const counts = new Array(34).fill(0);
    for (const t of hand) counts[kindOf(t)]++;
    const base = shanten(counts, meldCount);
    let n = 0;
    for (let k = 0; k < 34; k++) {
      if (counts[k] >= 4) continue;
      counts[k]++;
      if (shanten(counts, meldCount) < base) n += 4 - (counts[k] - 1);
      counts[k]--;
    }
    return n;
  }

  // ---------- 立直 ----------
  shouldRiichi(game, player) {
    if (player.riichi || game.wall.length < 5) return false;
    const canFree = player.augments.some((a) => a.effect.type === 'riichiFree');
    if (player.scores < 1000 && !canFree) return false;
    const counts = new Array(34).fill(0);
    for (const t of player.hand) counts[kindOf(t)]++;
    if (shanten(counts, player.melds.length) !== 0) return false;
    // 太晚就不立直了
    if (game.wall.length < 12) return false;
    return true;
  }

  // ---------- 鸣牌 ----------
  chooseCall(game, player, opt, pendingCall) {
    if (opt.ron) return { type: 'ron' };
    const counts = new Array(34).fill(0);
    for (const t of player.hand) counts[kindOf(t)]++;
    const meldCount = player.melds.length;
    const base = shanten(counts, meldCount);
    const tileKind = kindOf(pendingCall.tile);

    const ponShanten = opt.pon ? (() => {
      const c = counts.slice();
      c[tileKind] -= 2;
      return shanten(c, meldCount + 1);
    })() : 99;
    const ponGood = opt.pon && ponShanten < base;
    const isYakuhai = tileKind >= 31 || tileKind === 27 + game.roundWind || tileKind === 27 + player.wind;
    const hasYaku = player.melds.some((m) => m.type !== 'ankan') || ponGood;

    if (opt.pon) {
      if (isYakuhai) return { type: 'pon' };
      if (ponGood && base <= 2 && this.tanyaoPossible(counts, meldCount) && shanten(counts, meldCount) >= 1) {
        return { type: 'pon' };
      }
      if (ponGood && base <= 1 && Math.random() < 0.5) return { type: 'pon' };
    }

    if (opt.chi.length > 0) {
      for (const ch of opt.chi) {
        const c2 = counts.slice();
        for (const t of ch.use) c2[kindOf(t)]--;
        const after = shanten(c2, meldCount + 1);
        if (after < base && (this.tanyaoPossible(c2, meldCount + 1) || this.hasYakuhaiTriplet(c2, game, player))) {
          return { type: 'chi', use: ch.use, tile: ch.tile };
        }
      }
    }

    if (opt.kan.length > 0 && counts[tileKind] >= 3) {
      const c2 = counts.slice();
      c2[tileKind] -= 3;
      if (shanten(c2, meldCount + 1) <= base) return { type: 'kan', tile: pendingCall.tile, kanType: 'open' };
    }
    return null;
  }

  tanyaoPossible(counts, meldCount) {
    for (let k = 0; k < 34; k++) {
      if (counts[k] > 0 && isTerminalOrHonor(k)) return false;
    }
    return true;
  }

  hasYakuhaiTriplet(counts, game, player) {
    for (const k of [31, 32, 33, 27 + game.roundWind, 27 + player.wind]) {
      if (counts[k] >= 3) return true;
    }
    return false;
  }
}
