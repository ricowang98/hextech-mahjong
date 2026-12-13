import { Game } from '../engine/game.js';
import { CARD_BY_ID } from '../engine/augments.js';

let fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fail++; console.log('FAIL', name, 'got', got, 'want', want); }
  else console.log('ok  ', name);
}

function fresh() {
  const g = new Game({ seed: 1, humanSeat: 0, totalHands: 4 });
  g.players[0].hand = ['1m','2m','3m','4m','5m','6m','7m','8m','9m','1p','2p','3p','5z','5z'];
  g.players[0].melds = [];
  return g;
}

// 秩序维护：不鸣牌 x5
{
  const g = fresh();
  g.players[0].augments = [CARD_BY_ID.order_keep];
  const out = g.applyWinnerAugments(g.players[0], { han: 3, totalHan: 3, yakuman: 0, yaku: [{name:'立直',han:1}], names: ['立直'], menzen: true }, { isTsumo: false, winTile: '5z' });
  check('秩序维护 mul', out.mul, 3);
}
// 秩序维护：有鸣牌不触发
{
  const g = fresh();
  g.players[0].augments = [CARD_BY_ID.order_keep];
  g.players[0].melds = [{ type: 'pon', tiles: ['1z','1z','1z'], from: 1 }];
  const out = g.applyWinnerAugments(g.players[0], { han: 3, totalHan: 3, yakuman: 0, yaku: [], names: [], menzen: false }, { isTsumo: false, winTile: '5z' });
  check('秩序维护 不触发', out.mul, 1);
}
// 秦始皇：保底 4 番
{
  const g = fresh();
  g.players[0].augments = [CARD_BY_ID.first_emperor];
  const out = g.applyWinnerAugments(g.players[0], { han: 2, totalHan: 2, yakuman: 0, yaku: [], names: [], menzen: true }, { isTsumo: true, winTile: '5z' });
  check('秦始皇 minHan', out.totalHan, 4);
}
// 断幺先锋：断幺 +1
{
  const g = fresh();
  g.players[0].hand = ['2m','3m','4m','5m','6m','7m','2p','3p','4p','6p','7p','8p','5s','5s'];
  g.players[0].augments = [CARD_BY_ID.tanyao_scout];
  const out = g.applyWinnerAugments(g.players[0], { han: 1, totalHan: 1, yakuman: 0, yaku: [], names: ['断幺九'], menzen: true }, { isTsumo: true, winTile: '5s' });
  check('断幺先锋 +1', out.totalHan, 2);
}
// 双重役满
{
  const g = fresh();
  g.players[0].augments = [CARD_BY_ID.double_yakuman];
  const out = g.applyWinnerAugments(g.players[0], { han: 13, totalHan: 13, yakuman: 1, yaku: [{name:'四暗刻',han:13}], names: ['四暗刻'], menzen: true }, { isTsumo: true, winTile: '5z' });
  check('双重役满', out.han, 26);
}
// 单吊之王
{
  const g = fresh();
  g.players[0].hand = ['1m','2m','3m','4m','5m','6m','7m','8m','9m','1p','2p','3p','5z'];
  g.players[0].augments = [CARD_BY_ID.tanki_king];
  const out = g.applyWinnerAugments(g.players[0], { han: 2, totalHan: 2, yakuman: 0, yaku: [], names: [], menzen: true }, { isTsumo: false, winTile: '5z' });
  check('单吊之王 mul', out.mul, 2);
}
console.log(fail ? `FAILED ${fail}` : 'all augment tests passed');
