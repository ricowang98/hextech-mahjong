// 端到端：真实 Chrome + CDP，模拟点击，验证浏览器里的完整流程。
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9444;
const URL = process.argv[2] || 'http://127.0.0.1:8787/web/';

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, '--remote-allow-origins=*',
  '--user-data-dir=/tmp/dsh-chrome-e2e2', '--no-first-run', '--no-default-browser-check',
  '--force-prefers-reduced-motion', '--window-size=1440,900', URL,
], { stdio: 'ignore' });

let ws;
let msgId = 0;
const pending = new Map();
const errors = [];

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl && t.url.includes('8787'));
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
          ws.onopen = resolve;
          ws.onerror = reject;
        });
        ws.onmessage = (ev) => {
          const msg = JSON.parse(ev.data);
          if (msg.id && pending.has(msg.id)) {
            pending.get(msg.id)(msg);
            pending.delete(msg.id);
          } else if (msg.method === 'Runtime.exceptionThrown') {
            errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
          } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
            errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
          }
        };
        return;
      }
    } catch { /* retry */ }
    await sleep(300);
  }
  throw new Error('cannot connect to chrome');
}

function send(method, params = {}) {
  const id = ++msgId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    pending.set(id, (msg) => (msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result)));
    setTimeout(() => reject(new Error('cdp timeout ' + method)), 15000);
  });
}

async function evaluate(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}

async function clickText(text) {
  return evaluate(`(() => {
    const els = [...document.querySelectorAll('button')];
    const el = els.find(e => e.textContent.replace(/\\s+/g,'').includes(${JSON.stringify(text.replace(/\s+/g, ''))}));
    if (!el) return 'no-button:' + els.map(e=>e.textContent.trim()).join('|');
    el.click();
    return 'clicked';
  })()`);
}

await connect();
await send('Runtime.enable');
await send('Page.enable');
let ok = false;
for (let i = 0; i < 400; i++) {
  await sleep(250);
  ok = await evaluate('!!(window.__hextech && window.__hextech.game)');
  if (ok) break;
}
if (!ok) {
  const dbg = await evaluate('({href: location.href, children: document.getElementById("app")?.children.length, body: document.body.innerHTML.slice(0,300)})');
  console.log('debug', JSON.stringify(dbg));
}
console.log('boot', ok);
if (!ok) {
  console.log('BOOT FAIL, errors:', errors);
  process.exit(1);
}

// 1) 抽卡：点第一张卡 + 确认
let phase = await evaluate('window.__hextech.game.phase');
console.log('phase before draft', phase);
if (phase === 'draft') {
  const first = await evaluate(`(() => {
    const c = document.querySelector('.aug-card');
    if (!c) return 'no-card';
    c.click();
    return 'picked';
  })()`);
  await sleep(150);
  const confirm = await evaluate(`(() => { const b = document.querySelector('.draft-foot .btn-primary'); if (!b) return 'no-confirm'; b.click(); return 'confirm'; })()`);
  console.log('draft', first, confirm);
  await sleep(600);
}
phase = await evaluate('window.__hextech.game.phase');
console.log('phase after draft', phase);

// 2) 打牌：点「打」按钮（或手牌）
let played = 0;
for (let i = 0; i < 400; i++) {
  const state = await evaluate(`(() => {
    const g = window.__hextech.game;
    const v = g.toView();
    return { phase: g.phase, turn: g.turn, human: 0, discard: v.actions.discard, tsumo: v.actions.tsumo, pass: v.actions.pass, ron: v.actions.ron, hand: v.players[0].hand ? v.players[0].hand.length : 0, scores: v.scores };
  })()`);
  if (state.phase === 'draft') {
    await evaluate(`document.querySelector('.aug-card')?.click()`);
    await sleep(120);
    await evaluate(`document.querySelector('.replace-list > *')?.click()`);
    await sleep(120);
    await evaluate(`document.querySelector('.draft-foot .btn-primary')?.click()`);
    await sleep(400);
    continue;
  }
  if (state.phase === 'match_end') {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const fs = await import('node:fs');
    fs.writeFileSync('/tmp/shots/match.png', Buffer.from(shot.data, 'base64'));
    const again = await clickText('再来一局');
    console.log('match end, restart button:', again);
    await sleep(800);
    const after = await evaluate('window.__hextech.game.phase');
    console.log('after restart phase:', after);
    break;
  }
  if (state.phase === 'hand_end' || state.phase === 'match_end') {
    console.log('hand ended at step', i, JSON.stringify(state.scores));
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const fs = await import('node:fs');
    fs.writeFileSync('/tmp/shots/result.png', Buffer.from(shot.data, 'base64'));
    const btn = await clickText('下一局');
    console.log('next hand button:', btn);
    if (btn === 'clicked') { await sleep(900); continue; }
    break;
  }
  if (state.tsumo) { await clickText('自摸'); await sleep(400); continue; }
  if (state.ron) { await clickText('荣和'); await sleep(400); continue; }
  if (state.pass) { await clickText('跳过'); await sleep(300); continue; }
  if (state.discard && state.turn === 0) {
    const r = await evaluate(`(() => {
      const btn = document.querySelector('.hand-tile');
      if (!btn) return 'no-tile';
      btn.click();
      return 'ok';
    })()`);
    if (r === 'ok') {
      // 有些实现需要再点一次「打」
      await sleep(120);
      await clickText('打 ');
      played++;
    }
    await sleep(400);
  } else {
    await sleep(150);
  }
}

const final = await evaluate(`(() => {
  const g = window.__hextech.game;
  return { phase: g.phase, scores: g.players.map(p => p.scores), hand: g.players[0].hand.length, melds: g.players[0].melds.length, events: g.events.length };
})()`);
console.log('played', played, 'final', JSON.stringify(final));
console.log('console errors', errors.length, errors.slice(0, 5));

chrome.kill('SIGTERM');
process.exit(errors.length ? 2 : 0);
