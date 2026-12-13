/* 海克斯日麻 —— 前端渲染层（零依赖 ESM）
 * 对外只暴露 mountUI / renderState / setActionHandler。
 * 数据全部来自 SPEC.md 的 RenderState，不 import 引擎。
 */
const WINDS = ['東', '南', '西', '北'];
const NUM_CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const SUIT_CN = { m: '萬', p: '筒', s: '索' };
const HONOR_CN = { 1: '東', 2: '南', 3: '西', 4: '北', 5: '白', 6: '發', 7: '中' };
const TIER_CN = { silver: '白银', gold: '黄金', prism: '棱彩' };
const TIER_KEYS = ['silver', 'gold', 'prism'];
const PHASE_CN = { draft: '海克斯抽卡', await_discard: '摸打', await_call: '鸣牌', hand_end: '本局结算', match_end: '对局结束' };
const EVENT_CN = {
  draw: '摸牌', discard: '打牌', chi: '吃', pon: '碰', kan: '杠', riichi: '立直',
  ron: '荣和', tsumo: '自摸', dora: '宝牌', ryuukyoku: '流局', augment: '强化',
  system: '系统', score: '点数', match_end: '终局'
};
const KAN_CN = { open: '明杠', added: '加杠', concealed: '暗杠' };
const POS_CN = { right: '下家', top: '对家', left: '上家' };
/* ---------- 基础工具 ---------- */
const arr = (v) => (Array.isArray(v) ? v : []);
function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function fmt(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n).toLocaleString('zh-CN') : '—';
}
function E(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}
function add(parent, ...children) {
  for (const child of children) if (child) parent.append(child);
  return parent;
}
function nameOf(player) {
  if (!player) return '玩家';
  return player.name || (player.isHuman ? '你' : `玩家 ${num(player.seat) + 1}`);
}
function playerOf(state, seat) {
  const found = arr(state && state.players).find((p) => p && p.seat === seat);
  if (found) return found;
  return {
    seat: num(seat), name: `玩家 ${num(seat) + 1}`, isHuman: false, handCount: 0,
    hand: null, drawn: null, melds: [], discards: [], riichi: false, riichiTurn: null,
    scores: 0, isDealer: false, wind: num(seat), tenpai: null, augments: []
  };
}
function normActions(raw) {
  const a = raw || {};
  return {
    discard: !!a.discard,
    riichi: !!a.riichi,
    riichiTiles: arr(a.riichiTiles),
    tsumo: !!a.tsumo,
    ron: !!a.ron,
    chi: arr(a.chi),
    pon: !!a.pon,
    kan: arr(a.kan),
    pass: !!a.pass,
    nineGates: !!a.nineGates,
    peek: arr(a.peek)
  };
}
function chiParts(option, state) {
  const o = option || {};
  let use = Array.isArray(o.use) ? o.use.slice(0, 2) : null;
  let tile = typeof o.tile === 'string' ? o.tile : null;
  if (!use && Array.isArray(o.tiles)) use = o.tiles.slice(0, 2);
  if (!tile && typeof o.use === 'string') tile = o.use;
  if (!tile && state && state.lastDiscard && state.lastDiscard.tile) tile = state.lastDiscard.tile;
  return { use: use || [], tile };
}
function parseTile(tile) {
  if (typeof tile !== 'string') return { kind: 'unknown', raw: '—' };
  const m = /^([0-9])([mpsz])$/.exec(tile.trim());
  if (!m) return { kind: 'unknown', raw: tile };
  const [, n, suit] = m;
  if (suit === 'z') return { kind: 'honor', ch: HONOR_CN[n] || '?' };
  const red = n === '0';
  return { kind: 'suit', num: red ? '5' : n, kicker: SUIT_CN[suit], red };
}
function tileName(tile) {
  const info = parseTile(tile);
  if (info.kind === 'honor') return info.ch;
  if (info.kind === 'suit') return `${info.red ? '赤' : ''}${NUM_CN[num(info.num)]}${info.kicker}`;
  return '未知牌';
}
/* ---------- 牌 ---------- */
function fillTile(node, tile) {
  const info = parseTile(tile);
  node.classList.toggle('is-red', !!info.red);
  if (info.kind === 'suit') {
    node.classList.add('is-suit');
    node.append(E('span', 't-num', info.num), E('span', 't-kicker', info.kicker));
  } else if (info.kind === 'honor') {
    node.classList.add('is-honor');
    if (info.ch === '中') node.classList.add('h-red');
    if (info.ch === '發') node.classList.add('h-green');
    node.append(E('span', 't-honor', info.ch));
  } else {
    node.classList.add('is-unknown');
    node.append(E('span', 't-unknown', info.raw || '—'));
  }
  node.title = tileName(tile);
  node.setAttribute('aria-label', tileName(tile));
  return node;
}
function tileEl(tile, cls = '') {
  const node = E('div', `tile${cls ? ` ${cls}` : ''}`);
  node.dataset.tile = typeof tile === 'string' ? tile : '';
  return fillTile(node, tile);
}
function backEl(cls = '') {
  const node = E('div', `tile back${cls ? ` ${cls}` : ''}`);
  node.setAttribute('aria-label', '对手手牌');
  return node;
}
/* ---------- 本地视图状态 ---------- */
const view = {
  root: null,
  state: null,
  handler: null,
  selected: null,
  riichiMode: false,
  draftSig: null,
  draftPick: null,
  draftReplace: null,
  hintEl: null,
  noticeTimer: 0
};
function defaultSelection(state) {
  const human = playerOf(state, state.seat);
  if (human.drawn) return { zone: 'drawn', index: 0, tile: human.drawn };
  const hand = arr(human.hand);
  if (hand.length) return { zone: 'hand', index: hand.length - 1, tile: hand[hand.length - 1] };
  return null;
}
function syncLocal(state) {
  view.riichiMode = false;
  view.selected = defaultSelection(state);
  const draft = state && state.phase === 'draft' ? state.draft : null;
  const sig = draft
    ? `${draft.forSeat}|${arr(draft.options).map((c) => (c && c.id) || '').join(',')}|${num(draft.slotsUsed)}`
    : null;
  if (sig !== view.draftSig) {
    view.draftSig = sig;
    view.draftPick = null;
    view.draftReplace = null;
  }
}
function emit(action) {
  if (!action) return;
  if (typeof view.handler === 'function') {
    try {
      view.handler(action);
    } catch (error) {
      console.error('[hextech-ui] 动作回调异常', error);
    }
  } else {
    console.info('[hextech-ui] 未注册动作回调', action);
  }
}
function notice(message) {
  const node = view.hintEl;
  if (!node) return;
  node.textContent = message;
  clearTimeout(view.noticeTimer);
  view.noticeTimer = setTimeout(() => {
    if (view.hintEl && view.state) view.hintEl.textContent = view.state.hint || '等待操作…';
  }, 1800);
}
function emptyState() {
  const names = ['你', '下家', '对家', '上家'];
  return {
    phase: 'await_discard', turn: 0, seat: 0, roundLabel: '东1局', handIndex: 1,
    totalHands: 4, honba: 0, riichiSticks: 0, wallRemaining: 70, doraIndicators: [],
    scores: [25000, 25000, 25000, 25000],
    players: [0, 1, 2, 3].map((seat) => ({
      seat, name: names[seat], isHuman: seat === 0, handCount: 13, hand: null,
      drawn: null, melds: [], discards: [], riichi: false, riichiTurn: null,
      scores: 25000, isDealer: seat === 0, wind: seat, tenpai: null, augments: []
    })),
    lastDiscard: null, actions: normActions(null), draft: null, result: null,
    events: [{ type: 'system', text: '等待对局开始…' }], hint: '等待对局开始…'
  };
}
function scoreChip(state, player) {
  const own = player.seat === state.seat;
  const cls = ['score-chip'];
  if (own) cls.push('is-own');
  if (player.seat === state.turn) cls.push('is-turn');
  if (player.isDealer) cls.push('is-dealer');
  const chip = E('div', cls.join(' '));
  const score = arr(state.scores)[player.seat] ?? player.scores;
  chip.append(E('span', 'wind', WINDS[num(player.wind)] || '?'));
  chip.append(E('span', 'name', nameOf(player)));
  chip.append(E('span', 'score', fmt(score)));
  if (player.isDealer) chip.append(E('span', 'dealer-mark', '親'));
  chip.title = `${nameOf(player)} · ${fmt(score)} 点${player.riichi ? ' · 立直' : ''}`;
  return chip;
}
function metaEl(state) {
  const meta = E('div', 'hx-meta');
  const items = [
    ['本场', num(state.honba)],
    ['供托', num(state.riichiSticks)],
    ['余牌', state.wallRemaining == null ? '—' : state.wallRemaining]
  ];
  for (const [label, value] of items) {
    const chip = E('span', 'meta-chip');
    chip.append(E('span', 'meta-label', label), E('strong', 'meta-value', value));
    meta.append(chip);
  }
  const dora = E('div', 'hx-dora');
  dora.append(E('span', 'dora-label', '宝牌指示'));
  const indicators = arr(state.doraIndicators);
  if (indicators.length) indicators.forEach((tile) => dora.append(tileEl(tile, 'xs')));
  else dora.append(E('span', 'hx-dim', '—'));
  meta.append(dora);
  return meta;
}
function headerEl(state) {
  const header = E('header', 'hx-header');
  const brand = E('div', 'hx-brand');
  const logo = E('div', 'hx-logo');
  logo.append(E('span', 'logo-mark'), E('span', 'logo-text', '海克斯日麻'));
  const round = E('div', 'hx-round', state.roundLabel || `第 ${num(state.handIndex, 1)} 局`);
  brand.append(logo, round, metaEl(state));
  const scores = E('div', 'hx-scores');
  for (let i = 0; i < 4; i += 1) scores.append(scoreChip(state, playerOf(state, i)));
  header.append(brand, scores);
  return header;
}
function hintBar(state) {
  const bar = E('div', 'hx-hint');
  bar.append(E('span', 'hx-hint-dot'));
  bar.append(E('span', 'hx-hint-text', state.hint || '等待操作…'));
  bar.append(E('span', 'hx-phase', PHASE_CN[state.phase] || '对局中'));
  return bar;
}
/* ---------- 牌桌 ---------- */
function handBacks(player) {
  const wrap = E('div', 'backs');
  const count = Math.max(0, Math.min(14, num(player.handCount, arr(player.hand).length)));
  for (let i = 0; i < count; i += 1) {
    const back = backEl('mini');
    if (player.riichi && i === count - 1) back.classList.add('riichi-back');
    wrap.append(back);
  }
  if (!count) wrap.append(E('span', 'hx-dim', '—'));
  return wrap;
}
function meldGroup(meld) {
  const type = meld.type || 'chi';
  const isKan = type === 'kan' || type === 'ankan';
  const group = E('div', `meld${isKan ? ' is-kan' : ''}`);
  const label = type === 'ankan' ? '暗杠' : type === 'kan' ? '杠' : type === 'pon' ? '碰' : '吃';
  group.append(E('span', 'meld-label', label));
  const tiles = arr(meld.tiles);
  tiles.forEach((tile, index) => {
    if (type === 'ankan' && (index === 1 || index === 2)) {
      group.append(backEl('xs'));
    } else {
      const node = tileEl(tile, 'xs');
      if (type !== 'ankan' && tile === meld.called) node.classList.add('called-tile');
      group.append(node);
    }
  });
  group.title = type === 'ankan' ? '暗杠（中间两张盖住）' : `${label} ${tiles.join(' ')}${meld.called ? ` · ${meld.called}` : ''}`;
  return group;
}
function meldsEl(player) {
  const melds = arr(player.melds).filter(Boolean);
  if (!melds.length) return null;
  const wrap = E('div', 'melds');
  melds.forEach((meld) => wrap.append(meldGroup(meld)));
  return wrap;
}
function riverEl(player, state) {
  const river = E('div', 'river');
  const discards = arr(player.discards).filter(Boolean);
  if (!discards.length) {
    river.append(E('div', 'river-empty', '—'));
    return river;
  }
  const isLastSeat = state.lastDiscard && state.lastDiscard.seat === player.seat;
  discards.forEach((discard, index) => {
    const cell = E('div', 'river-cell');
    if (discard.called) cell.classList.add('is-called');
    if (discard.riichi) cell.classList.add('is-riichi');
    if (discard.tsumogiri) cell.classList.add('is-tsumogiri');
    if (isLastSeat && index === discards.length - 1) cell.classList.add('is-last');
    cell.append(tileEl(discard.tile, 'sm'));
    if (discard.riichi) cell.append(E('span', 'mark-riichi', '立'));
    if (discard.called) cell.append(E('span', 'mark-called', '鸣'));
    cell.title = [
      tileName(discard.tile),
      discard.tsumogiri ? '摸切' : '手切',
      discard.riichi ? '立直宣言' : '',
      discard.called ? '已被鸣走' : ''
    ].filter(Boolean).join(' · ');
    river.append(cell);
  });
  return river;
}
function seatEl(state, player, pos) {
  const cls = ['seat', `seat-${pos}`];
  if (player.seat === state.turn) cls.push('is-turn');
  if (pos === 'bottom') cls.push('is-own');
  const section = E('section', cls.join(' '));
  const head = E('div', 'seat-head');
  head.append(E('span', 'seat-wind', WINDS[num(player.wind)] || '?'));
  head.append(E('span', 'seat-name', nameOf(player)));
  if (POS_CN[pos]) head.append(E('span', 'seat-pos', POS_CN[pos]));
  if (player.isDealer) head.append(E('span', 'badge badge-dealer', '親'));
  if (player.riichi) head.append(E('span', 'badge badge-riichi', '立直'));
  if (player.furiten) head.append(E('span', 'badge badge-furiten', '振听'));
  if (player.tenpai === true) head.append(E('span', 'badge badge-tenpai', '听牌'));
  if (player.seat === state.turn) head.append(E('span', 'badge badge-turn', '行动中'));
  if (arr(player.augments).length) head.append(E('span', 'badge badge-aug', `强化 ${arr(player.augments).length}`));
  section.append(head);
  const backs = pos === 'bottom' ? null : handBacks(player);
  const melds = meldsEl(player);
  const river = riverEl(player, state);
  if (pos === 'top') {
    add(section, backs, melds, river);
  } else if (pos === 'bottom') {
    add(section, river, melds);
  } else {
    const main = E('div', 'seat-main');
    add(main, backs, melds, river);
    section.append(main);
  }
  return section;
}
function centerEl(state) {
  const center = E('div', 'table-center');
  center.append(E('span', 'center-phase', PHASE_CN[state.phase] || '对局中'));
  const ring = E('div', 'wall-ring');
  ring.append(E('strong', 'wall-num', state.wallRemaining == null ? '—' : state.wallRemaining));
  ring.append(E('span', 'wall-label', '余牌'));
  center.append(ring);
  const turn = E('div', 'center-turn');
  turn.append(E('span', 'turn-dot'));
  turn.append(E('span', 'turn-text', state.turn === state.seat ? '你的回合' : `${nameOf(playerOf(state, state.turn))} 的回合`));
  center.append(turn);
  return center;
}
function tableEl(state) {
  const scroll = E('div', 'hx-table-scroll');
  const table = E('div', 'hx-table');
  const seat = num(state.seat);
  table.append(
    seatEl(state, playerOf(state, (seat + 2) % 4), 'top'),
    seatEl(state, playerOf(state, (seat + 3) % 4), 'left'),
    centerEl(state),
    seatEl(state, playerOf(state, (seat + 1) % 4), 'right'),
    seatEl(state, playerOf(state, seat), 'bottom')
  );
  scroll.append(table);
  return scroll;
}
function tierOf(card) {
  return card && TIER_KEYS.includes(card.tier) ? card.tier : 'silver';
}
function augSlots(player) {
  const wrap = E('div', 'aug-wrap');
  const head = E('div', 'aug-head');
  const augments = arr(player.augments);
  head.append(E('span', 'aug-title', '海克斯强化'));
  head.append(E('span', 'aug-count', `${Math.min(augments.length, 3)}/3`));
  wrap.append(head);
  const row = E('div', 'aug-slots');
  for (let i = 0; i < 3; i += 1) {
    const card = augments[i];
    if (!card) {
      const slot = E('div', 'aug-slot is-empty');
      slot.append(E('span', 'aug-empty', '空槽'));
      row.append(slot);
      continue;
    }
    const tier = tierOf(card);
    const slot = E('div', `aug-slot tier-${tier}`);
    slot.tabIndex = 0;
    slot.append(E('span', 'aug-tier', TIER_CN[tier]));
    slot.append(E('span', 'aug-name', card.name || '未知强化'));
    const tip = E('div', 'aug-tip');
    tip.append(E('strong', 'tip-name', card.name || '未知强化'));
    tip.append(E('span', 'tip-tag', card.tag || ''));
    tip.append(E('p', 'tip-desc', card.desc || ''));
    if (card.flavor) tip.append(E('p', 'tip-flavor', card.flavor));
    slot.append(tip);
    slot.title = [card.name, card.tag, card.desc, card.flavor].filter(Boolean).join('\n');
    row.append(slot);
  }
  wrap.append(row);
  return wrap;
}
function peekRow(state) {
  const peek = normActions(state.actions).peek;
  if (!peek.length) return null;
  const row = E('div', 'peek-row'); row.append(E('span', 'peek-label', '牌墙探子'));
  peek.forEach((tile) => row.append(tileEl(tile, 'xs'))); row.title = `牌墙顶部：${peek.join(' ')}`;
  return row;
}
function waitingText(state) {
  if (state.phase === 'draft') return '等待强化选择…';
  if (state.phase === 'hand_end' || state.phase === 'match_end') return '本局已结束';
  if (state.phase === 'await_call') return '等待鸣牌…';
  return '等待其他玩家…';
}
function actionBar(state) {
  const acts = normActions(state.actions);
  const bar = E('div', 'actions');
  if (view.riichiMode) {
    bar.append(E('span', 'action-note', '立直 · 请点击高亮的牌打出'));
    const cancel = E('button', 'act act-ghost', '取消立直');
    cancel.type = 'button';
    cancel.addEventListener('click', () => {
      view.riichiMode = false;
      view.selected = defaultSelection(view.state || emptyState());
      paint();
    });
    bar.append(cancel);
    return bar;
  }
  const button = (label, cls, fn) => {
    const node = E('button', `act ${cls}`.trim(), label);
    node.type = 'button';
    node.addEventListener('click', fn);
    bar.append(node); return node;
  };
  if (acts.tsumo) button('自摸', 'act-cyan', () => emit({ type: 'tsumo' }));
  if (acts.ron) button('荣和', 'act-pink', () => emit({ type: 'ron' }));
  acts.chi.forEach((option) => {
    const { use, tile } = chiParts(option, state);
    if (!use.length) return;
    const node = button(`吃 ${use.join('')}`, 'act-cyan', () => emit({ type: 'chi', use, tile }));
    node.title = tile ? `用 ${use.join(' ')} 吃 ${tile}` : `用 ${use.join(' ')} 吃牌`;
  });
  if (acts.pon) button('碰', 'act-cyan', () => emit({ type: 'pon' }));
  acts.kan.forEach((option) => {
    if (!option || !option.tile) return;
    const kanType = option.type || 'open';
    button(`${KAN_CN[kanType] || '杠'} ${option.tile}`, 'act-gold', () => {
      emit({ type: 'kan', kanType, tile: option.tile });
    });
  });
  if (acts.nineGates) button('九种九牌', 'act-gold', () => emit({ type: 'nine_gates' }));
  if (acts.riichi) {
    button('立直', 'act-gold', () => {
      view.riichiMode = true;
      view.selected = null;
      paint();
    });
  }
  if (acts.discard) {
    const label = view.selected ? `打 ${view.selected.tile}` : '打出';
    const node = button(label, 'act-cyan act-discard', () => {
      if (view.selected) emit({ type: 'discard', tile: view.selected.tile });
    });
    node.disabled = !view.selected;
  }
  if (acts.pass) button('跳过', 'act-pass', () => emit({ type: 'pass' }));
  if (!bar.childElementCount) bar.append(E('span', 'actions-wait', waitingText(state)));
  return bar;
}
/* ---------- 自己的手牌 ---------- */
function handTile(tile, zone, index, eligible, acts, lockHand) {
  const node = E('button', 'tile hand-tile');
  node.type = 'button';
  node.dataset.zone = zone;
  node.dataset.index = String(index);
  node.dataset.tile = typeof tile === 'string' ? tile : '';
  fillTile(node, tile);
  const selected = view.selected;
  if (selected && selected.zone === zone && selected.index === index) node.classList.add('selected');
  if (view.riichiMode) {
    const allowed = !eligible || eligible.includes(tile);
    node.classList.add(allowed ? 'is-eligible' : 'is-ineligible');
  } else if (lockHand && zone === 'hand') {
    node.classList.add('is-locked');
  } else if (!acts.discard) {
    node.classList.add('is-idle');
  }
  node.addEventListener('click', () => onHandClick(zone, index, tile));
  return node;
}
function handEl(state, player) {
  const zone = E('div', `hand-zone${view.riichiMode ? ' is-picking' : ''}`);
  const scroll = E('div', 'hand-scroll');
  const row = E('div', 'hand-row');
  const acts = normActions(state.actions);
  const eligible = view.riichiMode ? (acts.riichiTiles.length ? acts.riichiTiles : null) : null;
  const lockHand = !!player.riichi && !!player.drawn && acts.discard;
  const hand = arr(player.hand);
  if (!hand.length && !player.drawn) {
    row.append(E('div', 'hand-empty', '手牌不可见'));
  } else {
    hand.forEach((tile, index) => row.append(handTile(tile, 'hand', index, eligible, acts, lockHand)));
    if (player.drawn) {
      row.append(E('div', 'hand-gap', '摸'));
      row.append(handTile(player.drawn, 'drawn', 0, eligible, acts, false));
    }
  }
  scroll.append(row);
  zone.append(scroll);
  return zone;
}
function onHandClick(zone, index, tile) {
  const state = view.state;
  if (!state) return;
  const acts = normActions(state.actions);
  if (view.riichiMode) {
    const eligible = acts.riichiTiles.length ? acts.riichiTiles : null;
    if (eligible && !eligible.includes(tile)) {
      notice('这张牌会破坏听牌，请点击高亮的牌');
      return;
    }
    emit({ type: 'riichi', tile });
    return;
  }
  const human = playerOf(state, state.seat);
  if (human.riichi && human.drawn && zone === 'hand' && acts.discard) {
    notice('立直后只能摸切，请点击刚摸进的牌');
    return;
  }
  if (!acts.discard) {
    notice('现在还不能打牌');
    return;
  }
  const selected = view.selected;
  if (selected && selected.zone === zone && selected.index === index) {
    emit({ type: 'discard', tile });
    return;
  }
  view.selected = { zone, index, tile };
  refreshSelection();
}
function refreshSelection() {
  if (!view.root) return;
  view.root.querySelectorAll('.hand-tile').forEach((node) => {
    const on = !!view.selected
      && node.dataset.zone === view.selected.zone
      && num(node.dataset.index, -1) === view.selected.index;
    node.classList.toggle('selected', on);
  });
  const discard = view.root.querySelector('.act-discard');
  if (discard && view.selected) {
    discard.disabled = false;
    discard.textContent = `打 ${view.selected.tile}`;
  }
}
function footerEl(state) {
  const footer = E('footer', 'hx-footer');
  const human = playerOf(state, state.seat);
  const top = E('div', 'footer-top');
  const augments = augSlots(human);
  const peek = peekRow(state); if (peek) augments.append(peek);
  top.append(augments, actionBar(state), E('div', 'footer-spacer'));
  footer.append(top, handEl(state, human));
  return footer;
}
function augCardEl(card, selected, onClick) {
  const tier = tierOf(card);
  const node = E('button', `aug-card tier-${tier}${selected ? ' selected' : ''}`);
  node.type = 'button';
  const top = E('span', 'aug-card-top');
  top.append(E('span', 'aug-tier-badge', TIER_CN[tier]));
  top.append(E('span', 'aug-card-tag', card.tag || '强化'));
  node.append(top);
  node.append(E('span', 'aug-card-name', card.name || '未知强化'));
  node.append(E('span', 'aug-card-desc', card.desc || '暂无效果描述'));
  if (card.flavor) node.append(E('span', 'aug-card-flavor', card.flavor));
  if (onClick) node.addEventListener('click', onClick);
  else node.disabled = true;
  return node;
}
function augMiniEl(card, selected, onClick) {
  const tier = tierOf(card);
  const node = E('button', `aug-mini tier-${tier}${selected ? ' selected' : ''}`);
  node.type = 'button';
  node.append(E('span', 'aug-mini-tier', TIER_CN[tier]));
  node.append(E('span', 'aug-mini-name', card.name || '未知强化'));
  node.append(E('span', 'aug-mini-tag', card.tag || ''));
  node.addEventListener('click', onClick);
  return node;
}
function draftModal(state, draft) {
  const forSeat = draft.forSeat == null ? state.seat : num(draft.forSeat, state.seat);
  const mine = forSeat === state.seat;
  const human = playerOf(state, state.seat);
  const options = arr(draft.options).filter(Boolean);
  const slotsMax = Math.max(1, num(draft.slotsMax, 3));
  const slotsUsed = Math.min(slotsMax, Math.max(0, num(draft.slotsUsed, arr(human.augments).length)));
  const needReplace = mine && !!draft.mustReplace && arr(human.augments).length > 0;
  const overlay = E('div', 'overlay overlay-draft');
  const panel = E('div', 'modal draft-modal');
  const head = E('div', 'modal-head');
  const kicker = E('div', 'modal-kicker');
  kicker.append(E('span', 'kicker-line'), E('span', '', '海克斯 // 强化抽取'));
  head.append(kicker);
  head.append(E('h2', 'modal-title', mine ? '选择一张海克斯强化' : '对手正在选择强化'));
  const subText = mine
    ? `槽位 ${slotsUsed}/${slotsMax}${draft.mustReplace ? ' · 已满，需替换一张旧卡' : ''}`
    : `${nameOf(playerOf(state, forSeat))} 正在抽卡…`;
  head.append(E('p', 'modal-sub', subText));
  panel.append(head);
  const cardsWrap = E('div', 'draft-cards');
  const cardEls = new Map();
  options.forEach((card, index) => {
    const id = card.id != null ? String(card.id) : `__option_${index}`;
    const node = augCardEl(card, view.draftPick === id, mine ? () => {
      view.draftPick = id;
      cardEls.forEach((el, key) => el.classList.toggle('selected', key === id));
      refreshConfirm();
    } : null);
    cardEls.set(id, node);
    cardsWrap.append(node);
  });
  if (!options.length) cardsWrap.append(E('p', 'draft-empty', '没有可用的强化卡。'));
  panel.append(cardsWrap);
  const replaceEls = new Map();
  if (mine && draft.mustReplace) {
    const box = E('div', 'draft-replace');
    box.append(E('h3', 'replace-title', arr(human.augments).length ? '槽位已满 · 选择一张旧卡替换' : '槽位已满（没有可替换的旧卡）'));
    if (arr(human.augments).length) {
      const list = E('div', 'replace-list');
      arr(human.augments).forEach((card, index) => {
        if (!card) return;
        const id = card.id != null ? String(card.id) : `__old_${index}`;
        const node = augMiniEl(card, view.draftReplace === id, () => {
          view.draftReplace = id;
          replaceEls.forEach((el, key) => el.classList.toggle('selected', key === id));
          refreshConfirm();
        });
        replaceEls.set(id, node);
        list.append(node);
      });
      box.append(list);
    } else {
      box.append(E('p', 'replace-note', '卡槽数据缺失，将直接获得新强化。'));
    }
    panel.append(box);
  }
  const foot = E('div', 'draft-foot');
  const meter = E('div', 'slot-meter');
  for (let i = 0; i < slotsMax; i += 1) meter.append(E('span', `meter-cell${i < slotsUsed ? ' filled' : ''}`));
  meter.append(E('span', 'meter-text', `${slotsUsed}/${slotsMax}`));
  foot.append(meter);
  let confirm = null;
  if (mine) {
    confirm = E('button', 'btn btn-primary', '请选择一张强化');
    confirm.type = 'button';
    confirm.disabled = true;
    confirm.addEventListener('click', () => {
      if (confirm.disabled || !view.draftPick) return;
      confirm.disabled = true;
      emit({
        type: 'draft_pick',
        id: view.draftPick,
        replace: needReplace ? view.draftReplace : null
      });
    });
    foot.append(confirm);
  } else {
    foot.append(E('span', 'draft-wait', '等待对手选择…'));
  }
  panel.append(foot);
  function pickName() {
    const picked = options.find((card, index) => (card.id != null ? String(card.id) : `__option_${index}`) === view.draftPick);
    return picked && picked.name ? picked.name : '确认';
  }
  function refreshConfirm() {
    if (!confirm) return;
    const missingReplace = needReplace && !view.draftReplace;
    confirm.disabled = !view.draftPick || missingReplace;
    if (!view.draftPick) confirm.textContent = '请选择一张强化';
    else if (missingReplace) confirm.textContent = '请选择要替换的强化';
    else confirm.textContent = `确认选择 · ${pickName()}`;
  }
  refreshConfirm();
  overlay.append(panel);
  return overlay;
}
/* ---------- 结算弹窗 ---------- */
function winnerEl(state, winner) {
  const player = playerOf(state, winner.seat);
  const box = E('div', 'winner');
  const head = E('div', 'winner-head');
  head.append(E('span', 'winner-wind', WINDS[num(player.wind)] || '?'));
  head.append(E('span', 'winner-name', nameOf(player)));
  head.append(E('span', 'winner-hanfu', `${num(winner.han)} 番 ${num(winner.fu)} 符`));
  head.append(E('span', 'winner-score', `${fmt(winner.score)} 点`));
  box.append(head);
  const yaku = arr(winner.yaku).filter(Boolean);
  if (yaku.length) {
    const list = E('div', 'yaku-list');
    yaku.forEach((item) => list.append(E(
      'span', `yaku-chip${num(item.han) === 0 ? ' is-bonus' : ''}`,
      `${item.name || '役'} ${num(item.han)} 番`
    )));
    box.append(list);
  }
  const hand = arr(winner.hand);
  const melds = arr(winner.melds).filter(Boolean);
  if (hand.length || melds.length) {
    const row = E('div', 'win-hand');
    hand.forEach((tile) => row.append(tileEl(tile, 'sm')));
    melds.forEach((meld) => {
      const group = E('div', 'win-meld');
      arr(meld.tiles).forEach((tile) => group.append(tileEl(tile, 'xs')));
      row.append(group);
    });
    box.append(row);
  }
  const dora = arr(winner.dora);
  if (dora.length) {
    const row = E('div', 'win-dora');
    row.append(E('span', 'win-dora-label', '宝牌'));
    dora.forEach((tile) => row.append(tileEl(tile, 'xs')));
    box.append(row);
  }
  return box;
}
function resultModal(state, result) {
  const isMatch = state.phase === 'match_end';
  const isDraw = result.type === 'draw';
  const overlay = E('div', 'overlay overlay-result');
  const panel = E('div', 'modal result-modal');
  const head = E('div', 'result-head');
  head.append(E('div', 'modal-kicker', isMatch ? '对局结束' : '本局结算'));
  head.append(E('h2', 'result-title', isDraw ? '流局' : result.type === 'tsumo' ? '自摸和了' : '荣和'));
  if (result.reason) head.append(E('p', 'result-reason', result.reason));
  panel.append(head);
  const winners = arr(result.winners).filter(Boolean);
  if (winners.length) {
    const wrap = E('div', 'winners');
    winners.forEach((winner) => wrap.append(winnerEl(state, winner)));
    panel.append(wrap);
  }
  const deltas = arr(result.deltas);
  const deltaGrid = E('div', 'delta-grid');
  for (let seat = 0; seat < 4; seat += 1) {
    const player = playerOf(state, seat);
    const delta = num(deltas[seat], 0);
    const cell = E('div', `delta${seat === state.seat ? ' is-own' : ''}${delta > 0 ? ' up' : delta < 0 ? ' down' : ''}`);
    cell.append(E('span', 'delta-name', nameOf(player)));
    const value = E('span', 'delta-val', `${delta > 0 ? '+' : ''}${fmt(delta)}`);
    if (delta === 0) value.textContent = '±0';
    cell.append(value);
    const finalScore = arr(state.scores)[seat] ?? (num(player.scores) + delta);
    cell.append(E('span', 'delta-score', `${fmt(finalScore)} 点`));
    deltaGrid.append(cell);
  }
  panel.append(deltaGrid);
  if (isDraw) {
    const tenpai = arr(result.tenpai).map(Number);
    const box = E('div', 'tenpai-box');
    box.append(E('h3', 'result-h3', '听牌情况'));
    const grid = E('div', 'tenpai-grid');
    for (let seat = 0; seat < 4; seat += 1) {
      const player = playerOf(state, seat);
      const ready = tenpai.includes(seat);
      const chip = E('div', `tenpai-chip${ready ? ' is-ready' : ''}`);
      chip.append(E('span', 'tenpai-name', nameOf(player)));
      chip.append(E('span', 'tenpai-tag', ready ? '听牌' : '未听'));
      grid.append(chip);
    }
    box.append(grid);
    panel.append(box);
  }
  const foot = E('div', 'result-foot');
  foot.append(E('span', 'result-foot-note', isMatch
    ? '对局结束，感谢游玩'
    : `第 ${num(state.handIndex, 1)} / ${num(state.totalHands, 4)} 局`));
  const next = E('button', 'btn btn-primary', isMatch ? '再来一局' : '下一局');
  next.type = 'button';
  next.addEventListener('click', () => {
    next.disabled = true;
    emit({ type: 'next_hand' });
  });
  foot.append(next);
  panel.append(foot);
  overlay.append(panel);
  return overlay;
}
function standingsModal(state) {
  const overlay = E('div', 'overlay overlay-result');
  const panel = E('div', 'modal result-modal');
  const head = E('div', 'result-head');
  head.append(E('div', 'modal-kicker', '对局结束'));
  head.append(E('h2', 'result-title', '对局结束'));
  head.append(E('p', 'result-reason', '最终点数'));
  panel.append(head);
  const rows = [0, 1, 2, 3].map((seat) => {
    const player = playerOf(state, seat);
    return { player, score: arr(state.scores)[seat] ?? player.scores };
  }).sort((a, b) => num(b.score) - num(a.score));
  const list = E('div', 'standings');
  rows.forEach((row, index) => {
    const item = E('div', `standing${row.player.seat === state.seat ? ' is-own' : ''}`);
    item.append(E('span', 'standing-rank', `${index + 1}`));
    item.append(E('span', 'standing-name', nameOf(row.player)));
    item.append(E('span', 'standing-score', `${fmt(row.score)} 点`));
    list.append(item);
  });
  panel.append(list);
  const foot = E('div', 'result-foot');
  foot.append(E('span', 'result-foot-note', '对局结束，感谢游玩'));
  const next = E('button', 'btn btn-primary', '再来一局');
  next.type = 'button';
  next.addEventListener('click', () => {
    next.disabled = true;
    emit({ type: 'next_hand' });
  });
  foot.append(next);
  panel.append(foot);
  overlay.append(panel);
  return overlay;
}
function modalEl(state) {
  if (state.phase === 'draft' && state.draft) return draftModal(state, state.draft);
  if ((state.phase === 'hand_end' || state.phase === 'match_end') && state.result) {
    return resultModal(state, state.result);
  }
  if (state.phase === 'match_end' && !state.result) return standingsModal(state);
  return null;
}
/* ---------- 事件播报 ---------- */
function logEl(state) {
  const aside = E('aside', 'hx-log');
  aside.setAttribute('aria-live', 'polite');
  aside.setAttribute('aria-label', '对局播报');
  const head = E('div', 'hx-log-head');
  head.append(E('span', 'log-dot'), E('span', 'log-title', '对局播报'));
  aside.append(head);
  const list = E('div', 'hx-log-list');
  const shown = arr(state.events).slice(-60);
  if (!shown.length) list.append(E('div', 'log-empty', '等待对局开始…'));
  shown.forEach((event, index) => {
    if (!event) return;
    const type = typeof event.type === 'string' && /^[a-z_]+$/.test(event.type) ? event.type : 'system';
    const row = E('div', `log-row type-${type}${index === shown.length - 1 ? ' latest' : ''}`);
    row.append(E('span', 'log-tag', EVENT_CN[type] || '通知'));
    row.append(E('span', 'log-text', event.text || ''));
    if (event.seat != null) row.title = nameOf(playerOf(state, event.seat));
    list.append(row);
  });
  aside.append(list);
  return aside;
}
/* ---------- 整体绘制 ---------- */
function paint() {
  if (!view.root) return;
  const state = view.state || emptyState();
  view.root.textContent = '';
  view.root.classList.add('hx-root');
  const app = E('div', 'hx-app');
  app.append(headerEl(state), hintBar(state), tableEl(state), footerEl(state), logEl(state));
  const modal = modalEl(state);
  if (modal) app.append(modal);
  view.root.append(app);
  view.hintEl = app.querySelector('.hx-hint-text');
  const list = app.querySelector('.hx-log-list');
  if (list) list.scrollTop = list.scrollHeight;
}
/* ---------- 对外 API ---------- */
export function mountUI(rootEl) {
  let root = rootEl;
  if (typeof root === 'string') root = document.querySelector(root);
  if (!root) root = document.getElementById('hextech-root');
  if (!root) {
    root = E('div');
    root.id = 'hextech-root';
    document.body.append(root);
  }
  if (view.root && view.root !== root) view.root.textContent = '';
  view.root = root;
  root.textContent = '';
  root.classList.add('hx-root');
  if (!view.state) {
    view.state = emptyState();
    syncLocal(view.state);
  }
  paint();
}
export function renderState(state) {
  view.state = state || emptyState();
  syncLocal(view.state);
  if (view.root) paint();
}
export function setActionHandler(fn) {
  view.handler = typeof fn === 'function' ? fn : null;
}
