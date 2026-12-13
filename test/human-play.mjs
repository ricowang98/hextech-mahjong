// 模拟「人类座位」的操作，验证 act() 分支不会死锁。
import { Game } from '../engine/game.js';
import { AI } from '../engine/ai.js';

const N = Number(process.argv[2] || 10);
let errors = 0, hands = 0, actions = 0;

for (let g = 0; g < N; g++) {
  const game = new Game({ seed: 2000 + g, humanSeat: 0, totalHands: 4 });
  const bot = new AI(0);
  game.start();
  let guard = 0;
  try {
    while (!game.matchEnded && guard++ < 50000) {
      if (game.phase === 'hand_end') { hands++; game.nextHand(); continue; }
      const v = game.toView();
      if (v.phase === 'draft' && v.draft) {
        game.act({ type: 'draft_pick', id: v.draft.options[0].id });
        actions++;
        continue;
      }
      if (v.actions.tsumo) { game.act({ type: 'tsumo' }); actions++; continue; }
      if (v.actions.ron) { game.act({ type: 'ron' }); actions++; continue; }
      if (v.actions.discard && v.turn === 0) {
        const me = game.players[0];
        if (v.actions.riichi && v.actions.riichiTiles.length > 0 && Math.random() < 0.5) {
          game.act({ type: 'riichi', tile: v.actions.riichiTiles[0] });
        } else {
          const tile = bot.chooseDiscard(game, me);
          game.act({ type: 'discard', tile });
        }
        actions++;
        continue;
      }
      if (v.phase === 'await_call') {
        if (v.actions.pass) { game.act({ type: 'pass' }); actions++; continue; }
        // 没有可选动作却卡在 await_call
        break;
      }
      if (!game.step()) {
        // 不应该出现：人类没有可动作却停住
        console.log('STUCK', g, game.phase, JSON.stringify(v.actions));
        errors++;
        break;
      }
    }
  } catch (e) {
    errors++;
    console.log('ERR', g, e.stack.split('\n').slice(0, 4).join(' | '));
  }
}
console.log(`games ${N}, hands ${hands}, human actions ${actions}, errors ${errors}`);
