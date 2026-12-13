import { shanten } from '../engine/shanten.js';
import { tilesToCounts, parseHand } from "../engine/tiles.js";
const H = parseHand;
const cases = [
  ['123m 456m 789m 123p 11z', -1],
  ['123m 456m 789m 12p 44p', 0],
  ['123m 456m 789m 12p 45p', 1],
  ['123m 456m 789m 12p 4p', 1],
  ['11223344556677z', -1],
  ['1m 9m 1p 9p 1s 9s 1z 2z 3z 4z 5z 6z 7z 1m', -1],
  ['1m 9m 1p 9p 1s 9s 1z 2z 3z 4z 5z 6z 7z 2m', 0],
];
for (const [t, want] of cases) {
  const got = shanten(tilesToCounts(H(t)));
  console.log(got === want ? 'ok  ' : 'FAIL', t, 'want', want, 'got', got);
}
const t0 = Date.now();
let acc = 0;
for (let i = 0; i < 2000; i++) {
  const pool = [];
  for (let k = 0; k < 34; k++) for (let j = 0; j < 4; j++) pool.push(k);
  for (let j = pool.length - 1; j > 0; j--) { const r = Math.floor(Math.random() * (j + 1)); [pool[j], pool[r]] = [pool[r], pool[j]]; }
  const c = new Array(34).fill(0);
  for (const k of pool.slice(0, 14)) c[k]++;
  acc += shanten(c);
}
console.log('2000 hands', Date.now() - t0, 'ms', 'avgShanten', (acc / 2000).toFixed(2));
