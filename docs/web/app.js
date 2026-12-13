// 桥接层：引擎状态 -> UI，UI 动作 -> 引擎。
import { Game } from '../engine/game.js';
import { mountUI, renderState, setActionHandler } from './ui.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || (Date.now() & 0xffffff);
const hands = Number(params.get('hands')) || 4;
const noaug = params.get('noaug') === '1';

const game = new Game({
  seed,
  humanSeat: 0,
  totalHands: hands,
  enableAugments: !noaug,
});

const root = document.getElementById('app');
mountUI(root);

const speedParam = Number(params.get('speed'));
const STEP_DELAY = Number.isFinite(speedParam) && speedParam >= 0 ? speedParam : 220;
let timer = null;

function render() {
  try {
    renderState(game.toView());
  } catch (e) {
    console.error('render failed', e);
  }
}

function schedule(delay = STEP_DELAY) {
  clearTimeout(timer);
  if (game.matchEnded) return;
  if (game.phase === 'hand_end') return; // 等玩家点「下一局」
  timer = setTimeout(tick, delay);
}

function tick() {
  let guard = 0;
  while (guard++ < 200) {
    const ok = game.step();
    render();
    if (game.matchEnded || game.phase === 'hand_end') return;
    if (!ok) return;              // 等待玩家输入
    if (game.phase !== 'await_call') break;
  }
  schedule();
}

setActionHandler((action) => {
  if (action.type === 'next_hand' && game.matchEnded) {
    game.restart();
    render();
    schedule(120);
    return;
  }
  const ok = game.act(action);
  if (!ok) return;
  render();
  if (game.phase === 'hand_end' || game.matchEnded) return;
  schedule(80);
});

window.addEventListener('error', (e) => {
  console.error(e.error || e.message);
});

game.start();
render();
schedule(200);

// 调试用
window.__hextech = { game, render, tick };
