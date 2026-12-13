// 向听数计算：标准型（4 面子 + 1 雀头）、七对子、国士无双。
import { NUM_KINDS } from './tiles.js';

const CACHE = new Map();

function keyOf(counts, meldCount) {
  return meldCount + ':' + counts.join('');
}

function standardShanten(counts, meldCount) {
  const c = counts.slice();
  const K = 4 - meldCount;
  let best = 8;

  const record = (sets, pairs, tatsu) => {
    if (sets > K) return;
    const t = Math.min(tatsu + Math.max(0, pairs - 1), K - sets);
    const sh = 2 * (K - sets) - t - (pairs > 0 ? 1 : 0);
    if (sh < best) best = sh;
  };

  // 从最小牌开始，贪心枚举面子/对子/搭子。所有经过 i 的顺子都只能从 i 开始。
  const dfs = (i, sets, pairs, tatsu, depth = 0) => {
    if (depth > 60) return;
    while (i < NUM_KINDS && c[i] <= 0) i++;
    if (i === NUM_KINDS) {
      record(sets, pairs, tatsu);
      return;
    }
    // 剪枝：剩余牌最多能形成的面子上界
    const optimistic = 2 * (K - sets) - tatsu - (pairs > 0 ? 1 : 0);
    if (optimistic >= best) {
      // 还可以继续，但这个状态已经不可能更优；仍然允许继续尝试，仅当差距大时剪
    }

    if (sets < K || pairs === 0) {
      // 刻子
      if (c[i] >= 3) {
        c[i] -= 3;
        dfs(i, sets + 1, pairs, tatsu);
        c[i] += 3;
      }
      // 顺子
      if (i < 27 && i % 9 <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
        c[i]--; c[i + 1]--; c[i + 2]--;
        dfs(i, sets + 1, pairs, tatsu);
        c[i]++; c[i + 1]++; c[i + 2]++;
      }
      // 对子（第一个对子当雀头，多的当搭子）
      if (c[i] >= 2) {
        c[i] -= 2;
        dfs(i, sets, pairs + 1, tatsu);
        c[i] += 2;
      }
      // 两面/边张搭子
      if (i < 27 && i % 9 <= 7 && c[i + 1] > 0) {
        c[i]--; c[i + 1]--;
        dfs(i, sets, pairs, tatsu + 1);
        c[i]++; c[i + 1]++;
      }
      // 嵌张搭子
      if (i < 27 && i % 9 <= 6 && c[i + 2] > 0) {
        c[i]--; c[i + 2]--;
        dfs(i, sets, pairs, tatsu + 1);
        c[i]++; c[i + 2]++;
      }
    }
    // 弃掉这一张（作为孤张）
    c[i]--;
    dfs(i, sets, pairs, tatsu);
    c[i]++;
  };

  dfs(0, 0, 0, 0);
  return best;
}

function chiitoiShanten(counts) {
  let pairs = 0;
  let kinds = 0;
  for (let i = 0; i < NUM_KINDS; i++) {
    if (counts[i] > 0) kinds++;
    if (counts[i] >= 2) pairs++;
  }
  return 6 - pairs + Math.max(0, 7 - kinds);
}

function kokushiShanten(counts) {
  let uniq = 0;
  let hasPair = false;
  for (const i of [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33]) {
    if (counts[i] > 0) uniq++;
    if (counts[i] >= 2) hasPair = true;
  }
  return 13 - uniq - (hasPair ? 1 : 0);
}

/**
 * @param {number[]} counts 34 长度计数
 * @param {number} meldCount 已副露面子数
 * @returns {number} 向听数，-1 表示和了
 */
export function shanten(counts, meldCount = 0) {
  let dirty = false;
  for (let i = 0; i < counts.length; i++) {
    if (!(counts[i] >= 0)) { dirty = true; break; }
  }
  if (dirty) counts = counts.map((v) => (v > 0 ? v : 0));
  const key = keyOf(counts, meldCount);
  const hit = CACHE.get(key);
  if (hit !== undefined) return hit;
  let v = standardShanten(counts, meldCount);
  if (meldCount === 0) {
    v = Math.min(v, chiitoiShanten(counts), kokushiShanten(counts));
  }
  if (CACHE.size < 200000) CACHE.set(key, v);
  return v;
}

/** 手牌（字符串数组）+ 副露数 */
export function shantenOfTiles(tiles, meldCount = 0) {
  const counts = new Array(NUM_KINDS).fill(0);
  for (const t of tiles) counts[tileKind(t)]++;
  return shanten(counts, meldCount);
}

function tileKind(t) {
  const n = Number(t[0]);
  const s = t[1];
  if (s === 'z') return 27 + n - 1;
  const base = s === 'm' ? 0 : s === 'p' ? 9 : 18;
  return base + (n === 0 ? 5 : n) - 1;
}

/** 与向听数无关的简单有效牌判断：返回能让向听数下降的 kind 列表 */
export function usefulKinds(tiles, meldCount = 0) {
  const base = new Array(NUM_KINDS).fill(0);
  for (const t of tiles) base[tileKind(t)]++;
  const cur = shanten(base, meldCount);
  const out = [];
  for (let k = 0; k < NUM_KINDS; k++) {
    if (base[k] >= 4) continue;
    base[k]++;
    if (shanten(base, meldCount) < cur) out.push(k);
    base[k]--;
  }
  return out;
}
