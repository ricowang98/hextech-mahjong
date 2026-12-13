// 比较 JS 引擎与 Python 参考实现的番/符。
import { readFileSync } from 'node:fs';
import { evaluateWin, computePayments } from '../engine/yaku.js';
import { tileFromKind } from '../engine/tiles.js';

const cases = JSON.parse(readFileSync(process.argv[2] || 'test/cases.json', 'utf8'));
const oracle = JSON.parse(readFileSync(process.argv[3] || 'test/oracle.json', 'utf8'));
const byId = new Map(oracle.map((o) => [o.id, o]));

let ok = 0;
const bad = [];
const stats = {};

for (const c of cases) {
  const o = byId.get(c.id);
  const meldIds = new Set(c.melds.flatMap((m) => m.ids));
  const concealed = c.tiles136
    .filter((id) => !meldIds.has(id))
    .map((id) => tileFromKind(Math.floor(id / 4)));
  const winTile = tileFromKind(Math.floor(c.winTile136 / 4));
  const melds = c.melds.map((m) => ({
    type: m.type === 'ankan' ? 'ankan' : m.type,
    tiles: m.kinds.map((k) => tileFromKind(k)),
  }));

  let mine;
  try {
    mine = evaluateWin({
      concealedTiles: concealed,
      melds,
      winTile,
      isTsumo: c.isTsumo,
      seatWind: c.seatWind,
      roundWind: c.roundWind,
    });
  } catch (e) {
    bad.push({ id: c.id, reason: 'JS exception: ' + e.message, hand: c.tiles.join(' ') });
    continue;
  }

  if (o.error) {
    // 参考实现认为无效
    if (mine) bad.push({ id: c.id, reason: 'JS 判有效但参考无效: ' + o.error, hand: c.tiles.join(' ') });
    else ok++;
    continue;
  }
  if (!mine) {
    bad.push({ id: c.id, reason: 'JS 判无役，参考 han=' + o.han, hand: c.tiles.join(' ') });
    continue;
  }

  const hanSame = mine.han === o.han;
  const fuSame = mine.fu === o.fu;
  if (hanSame && fuSame) ok++;
  else {
    bad.push({
      id: c.id,
      reason: `han ${mine.han} vs ${o.han} / fu ${mine.fu} vs ${o.fu}`,
      mine: mine.names.join(','),
      oracle: o.yaku.join(','),
      hand: c.tiles.join(' '),
      melds: melds.map((m) => m.type + ':' + m.tiles.join('')).join('|'),
      tsumo: c.isTsumo,
    });
  }
}

console.log(`match ${ok}/${cases.length}, mismatch ${bad.length}`);
const buckets = {};
for (const b of bad) {
  const k = b.reason.replace(/\d+/g, 'N').slice(0, 60);
  buckets[k] = (buckets[k] || 0) + 1;
}
console.log(Object.entries(buckets).sort((a, b) => b[1] - a[1]).slice(0, 15));
for (const b of bad.slice(0, 25)) console.log(JSON.stringify(b));
