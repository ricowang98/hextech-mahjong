// 生成随机和牌牌型，供 JS 引擎与 Python 参考实现交叉验证。
import { writeFileSync } from 'node:fs';
import { tileFromKind, kindOf, parseHand } from '../engine/tiles.js';

let seed = Number(process.argv[3] || 12345);
function rnd() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}
const pick = (a) => a[Math.floor(rnd() * a.length)];

function tryBuild() {
  const counts = new Array(34).fill(0);
  const used = (k, n) => counts[k] + n <= 4;
  const blocks = [];
  let tries = 0;
  while (blocks.length < 4 && tries++ < 200) {
    const k = Math.floor(rnd() * 34);
    const isTri = k >= 27 ? true : rnd() < 0.5;
    if (isTri) {
      if (!used(k, 3)) continue;
      counts[k] += 3;
      blocks.push({ type: 'tri', start: k, kinds: [k, k, k] });
    } else {
      const r = k % 9;
      if (r > 6) continue;
      if (!used(k, 1) || !used(k + 1, 1) || !used(k + 2, 1)) continue;
      counts[k]++; counts[k + 1]++; counts[k + 2]++;
      blocks.push({ type: 'seq', start: k, kinds: [k, k + 1, k + 2] });
    }
  }
  if (blocks.length < 4) return null;
  let pair = -1;
  for (let t = 0; t < 50; t++) {
    const k = Math.floor(rnd() * 34);
    if (used(k, 2)) { counts[k] += 2; pair = k; break; }
  }
  if (pair < 0) return null;
  return { blocks, pair, counts };
}

function chooseMelds(blocks, counts) {
  const melds = [];
  for (const b of blocks) {
    if (rnd() < 0.32) {
      if (b.type === 'tri') {
        const r = rnd();
        if (r < 0.45 || counts[b.start] !== 3) melds.push({ ...b, meldType: 'pon' });
        else if (r < 0.75) melds.push({ ...b, meldType: 'kan' });
        else melds.push({ ...b, meldType: 'ankan' });
      } else {
        melds.push({ ...b, meldType: 'chi' });
      }
    } else {
      melds.push({ ...b, meldType: null });
    }
  }
  return melds;
}

const N = Number(process.argv[2] || 500);
const cases = [];
let idSeed = 0;

function trySpecial() {
  const orphans = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
  if (rnd() < 0.5) {
    // 七对子
    const kinds = [];
    const avail = new Set(Array.from({ length: 34 }, (_, i) => i));
    while (kinds.length < 7) {
      const arr = [...avail];
      const k = arr[Math.floor(rnd() * arr.length)];
      kinds.push(k); avail.delete(k);
    }
    const shape = [];
    for (const k of kinds) shape.push(k, k);
    return shape;
  }
  // 国士
  const dup = orphans[Math.floor(rnd() * orphans.length)];
  const shape = orphans.slice();
  shape.push(dup);
  return shape;
}

while (cases.length < N) {
  if (rnd() < 0.15) {
    const shape = trySpecial();
    const kindCounter = new Array(34).fill(0);
    const allIds = shape.map((k) => k * 4 + kindCounter[k]++);
    const winIdx = Math.floor(rnd() * shape.length);
    cases.push({
      id: idSeed++, tiles136: allIds, winTile136: allIds[winIdx], melds: [],
      isTsumo: rnd() < 0.5, seatWind: Math.floor(rnd() * 4), roundWind: Math.floor(rnd() * 4),
      tiles: shape.map((k) => tileFromKind(k)), winKind: shape[winIdx],
    });
    continue;
  }
  const built = tryBuild();
  if (!built) continue;
  const melds = chooseMelds(built.blocks, built.counts);
  // 至少留一个非副露面子用于和牌张
  const closedBlocks = melds.filter((m) => !m.meldType);
  if (closedBlocks.length === 0 && melds.length > 0) {
    melds[0].meldType = null;
  }
  // 计算总张数
  let total = 2;
  for (const m of melds) total += m.meldType === 'kan' || m.meldType === 'ankan' ? 4 : 3;
  if (total > 18) continue;

  const allKinds = [];
  for (const m of melds) {
    if (m.meldType === 'kan' || m.meldType === 'ankan') allKinds.push(m.start, m.start, m.start, m.start);
    else if (m.type === 'tri') allKinds.push(m.start, m.start, m.start);
    else allKinds.push(m.start, m.start + 1, m.start + 2);
  }
  allKinds.push(built.pair, built.pair);

  // 和牌张：从非副露的面子或雀头里挑
  const cand = [];
  for (const m of melds) {
    if (m.meldType) continue;
    if (m.type === 'tri') cand.push({ kind: m.start, from: 'tri' });
    else cand.push({ kind: m.start }, { kind: m.start + 1 }, { kind: m.start + 2 });
  }
  cand.push({ kind: built.pair, from: 'pair' });
  const winKind = pick(cand).kind;

  // 136 编号
  const kindCounter = new Array(34).fill(0);
  const idsOf = (k) => k * 4 + kindCounter[k]++;
  const allIds = [];
  const shape = []; // 每张牌的 kind，顺序与 allIds 对应
  for (const m of melds) {
    if (m.meldType === 'kan' || m.meldType === 'ankan') {
      for (let i = 0; i < 4; i++) { shape.push(m.start); }
    } else if (m.type === 'tri') {
      for (let i = 0; i < 3; i++) shape.push(m.start);
    } else {
      shape.push(m.start, m.start + 1, m.start + 2);
    }
  }
  shape.push(built.pair, built.pair);
  for (const k of shape) allIds.push(idsOf(k));

  // 副露的 id
  const meldDefs = [];
  const inMeld = new Array(allIds.length).fill(false);
  let cursor = 0;
  for (const m of melds) {
    const len = m.meldType === 'kan' || m.meldType === 'ankan' ? 4 : 3;
    if (m.meldType) {
      meldDefs.push({
        type: m.meldType,
        ids: allIds.slice(cursor, cursor + len),
        kinds: shape.slice(cursor, cursor + len),
      });
      for (let i = cursor; i < cursor + len; i++) inMeld[i] = true;
    }
    cursor += len;
  }

  // 和牌张：只能取非副露区里的牌
  let winIdx = -1;
  for (let i = allIds.length - 1; i >= 0; i--) {
    if (!inMeld[i] && shape[i] === winKind) { winIdx = i; break; }
  }
  if (winIdx < 0) continue;

  cases.push({
    id: idSeed++,
    tiles136: allIds,
    winTile136: allIds[winIdx],
    melds: meldDefs,
    isTsumo: rnd() < 0.5,
    seatWind: Math.floor(rnd() * 4),
    roundWind: Math.floor(rnd() * 4),
    // 调试用
    tiles: shape.map((k) => tileFromKind(k)),
    winKind,
  });
}

writeFileSync(process.argv[4] || 'test/cases.json', JSON.stringify(cases, null, 0));
console.log('generated', cases.length);
