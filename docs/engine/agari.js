// 和牌牌型拆解：标准型枚举所有「面子 + 雀头」的解释；七对子、国士单独判定。
import { NUM_KINDS } from './tiles.js';

/**
 * 把 counts 恰好拆成 needSets 个面子 + 1 个雀头，枚举所有拆法。
 * @returns {{sets: {type:'seq'|'tri', start:number}[], pair:number}[]}
 */
export function decomposeStandard(counts, needSets) {
  const c = counts.slice();
  const results = [];
  const sets = [];
  let pairKind = -1;

  const rec = (i) => {
    while (i < NUM_KINDS && c[i] === 0) i++;
    if (i === NUM_KINDS) {
      if (sets.length === needSets && pairKind >= 0) {
        results.push({ sets: sets.map((s) => ({ ...s })), pair: pairKind });
      }
      return;
    }
    if (sets.length > needSets) return;

    // 刻子
    if (c[i] >= 3) {
      c[i] -= 3;
      sets.push({ type: 'tri', start: i });
      rec(i);
      sets.pop();
      c[i] += 3;
    }
    // 顺子
    if (i < 27 && i % 9 <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
      c[i]--; c[i + 1]--; c[i + 2]--;
      sets.push({ type: 'seq', start: i });
      rec(i);
      sets.pop();
      c[i]++; c[i + 1]++; c[i + 2]++;
    }
    // 雀头
    if (pairKind < 0 && c[i] >= 2) {
      c[i] -= 2;
      pairKind = i;
      rec(i);
      pairKind = -1;
      c[i] += 2;
    }
    // 无法完全拆解则回溯（不留残余）
  };

  rec(0);
  return results;
}

export function isChiitoiShape(counts, total) {
  if (total !== 14) return false;
  let pairs = 0;
  for (let i = 0; i < NUM_KINDS; i++) {
    if (counts[i] === 0) continue;
    if (counts[i] !== 2) return false;
    pairs++;
  }
  return pairs === 7;
}

export function isKokushiShape(counts, total) {
  if (total !== 14) return false;
  const orphans = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
  let pair = 0;
  for (let i = 0; i < NUM_KINDS; i++) {
    if (counts[i] === 0) continue;
    if (!orphans.includes(i)) return false;
    if (counts[i] === 2) pair++;
    else if (counts[i] !== 1) return false;
  }
  return pair === 1;
}

/** 七对子 / 国士的「和了」判定（含 13 面国士） */
export function isSpecialShape(counts, total) {
  return isChiitoiShape(counts, total) || isKokushiShape(counts, total);
}
