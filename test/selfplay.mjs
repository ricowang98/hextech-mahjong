import { Game } from '../engine/game.js';

const N = Number(process.argv[2] || 50);
let hands = 0, tsumo = 0, ron = 0, draw = 0, yakuman = 0, riichi = 0, calls = 0, errors = 0;
const hans = [];
const t0 = Date.now();

for (let g = 0; g < N; g++) {
  const game = new Game({ seed: 1000 + g, humanSeat: -1, totalHands: 4, enableAugments: true });
  game.start();
  let guard = 0;
  try {
    while (!game.matchEnded && guard++ < 20000) {
      if (game.phase === 'hand_end') {
        hands++;
        const r = game.handResult;
        if (r.type === 'tsumo') tsumo++;
        else if (r.type === 'ron') ron++;
        else draw++;
        if (r.winners?.[0]?.yakuman) yakuman++;
        if (r.winners?.[0]) hans.push(r.winners[0].totalHan);
        riichi += game.players.filter((p) => p.riichi).length;
        calls += game.players.reduce((s, p) => s + p.melds.filter((m) => m.type !== 'ankan').length, 0);
        game.nextHand();
        continue;
      }
      if (!game.step()) break;
    }
  } catch (e) {
    errors++;
    console.log('ERROR seed', 1000 + g, e.stack.split('\n').slice(0, 4).join(' | '));
    if (errors > 3) break;
  }
  const total = game.players.reduce((s, p) => s + p.scores, 0);
  if (Math.round(total) !== 100000 - Math.round(game.bank)) {
    console.log('SCORE MISMATCH seed', 1000 + g, total, game.bank);
  }
}
const avgHan = hans.reduce((a, b) => a + b, 0) / (hans.length || 1);
const buckets = {};
for (const h of hans) { const b = h >= 13 ? '13+' : h >= 8 ? '8-12' : h >= 5 ? '5-7' : h >= 3 ? '3-4' : '1-2'; buckets[b] = (buckets[b] || 0) + 1; }
console.log(`games ${N}, hands ${hands}, tsumo ${tsumo}, ron ${ron}, draw ${draw}, yakuman ${yakuman}, errors ${errors}`);
console.log(`avgHan ${avgHan.toFixed(2)}, riichi/hand ${(riichi / hands).toFixed(2)}, openMelds/hand ${(calls / hands).toFixed(2)}`);
console.log('han buckets', buckets);
console.log('ms', Date.now() - t0);
