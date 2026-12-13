// 牌的基础表示与工具函数。
// 牌用字符串表示："1m".."9m" "1p".."9p" "1s".."9s" "1z".."7z"，红五写作 "0m" "0p" "0s"。
// kind 是 0..33 的整数，用于所有算法。

export const NUM_KINDS = 34;
export const HONORS = ['东', '南', '西', '北', '白', '发', '中'];
export const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

export function kindOf(tile) {
  const n = Number(tile[0]);
  const s = tile[1];
  if (s === 'z') return 27 + n - 1;
  const base = s === 'm' ? 0 : s === 'p' ? 9 : 18;
  return base + (n === 0 ? 5 : n) - 1;
}

export function isRed(tile) {
  return tile[0] === '0';
}

export function suitOfKind(kind) {
  if (kind < 9) return 0; // m
  if (kind < 18) return 1; // p
  if (kind < 27) return 2; // s
  return 3; // honor
}

export function rankOfKind(kind) {
  if (kind >= 27) return kind - 27 + 1;
  return (kind % 9) + 1;
}

export function isHonorKind(kind) {
  return kind >= 27;
}

export function isTerminalKind(kind) {
  return kind < 27 && (kind % 9 === 0 || kind % 9 === 8);
}

export function isTerminalOrHonor(kind) {
  return isHonorKind(kind) || isTerminalKind(kind);
}

export function isGreenKind(kind) {
  // 二三四六八索 + 发
  if (kind === 25) return true; // 发
  if (suitOfKind(kind) !== 2) return false;
  const r = rankOfKind(kind);
  return r === 2 || r === 3 || r === 4 || r === 6 || r === 8;
}

export function tileFromKind(kind, red = false) {
  if (kind >= 27) return `${kind - 27 + 1}z`;
  const rank = (kind % 9) + 1;
  const suit = ['m', 'p', 's'][suitOfKind(kind)];
  return `${red && rank === 5 ? 0 : rank}${suit}`;
}

export function sortTiles(tiles) {
  return tiles.slice().sort((a, b) => kindOf(a) - kindOf(b) || (isRed(a) ? -1 : 1));
}

export function tilesToCounts(tiles) {
  const counts = new Array(NUM_KINDS).fill(0);
  for (const t of tiles) counts[kindOf(t)]++;
  return counts;
}

export function countsToTiles(counts) {
  const out = [];
  for (let k = 0; k < NUM_KINDS; k++) {
    for (let i = 0; i < counts[k]; i++) out.push(tileFromKind(k));
  }
  return out;
}

export function totalCount(counts) {
  let n = 0;
  for (const c of counts) n += c;
  return n;
}

export function doraFromIndicator(indicator) {
  const k = kindOf(indicator);
  if (k < 27) {
    const suitBase = Math.floor(k / 9) * 9;
    const rank = k % 9; // 0..8
    return suitBase + ((rank + 1) % 9);
  }
  // 风牌 东南西北 循环；三元 白发中 循环
  if (k < 31) return 27 + ((k - 27 + 1) % 4);
  return 31 + ((k - 31 + 1) % 3);
}

export function tileDisplay(tile) {
  const n = Number(tile[0]);
  const s = tile[1];
  if (s === 'z') return HONORS[n - 1];
  const suit = s === 'm' ? '萬' : s === 'p' ? '筒' : '索';
  return `${n === 0 ? 5 : n}${suit}${n === 0 ? '' : ''}`;
}

// 供 UI / 日志使用的短名
export function tileText(tile) {
  if (!tile) return '？';
  const n = Number(tile[0]);
  const s = tile[1];
  if (s === 'z') return HONORS[n - 1];
  return `${n === 0 ? '赤5' : n}${s === 'm' ? '万' : s === 'p' ? '筒' : '索'}`;
}

/** 解析紧凑记谱："123m 456p 11z 0s" -> ['1m','2m','3m',...] */
export function parseHand(str) {
  const out = [];
  for (const group of str.trim().split(/\s+/)) {
    if (!group) continue;
    const suit = group[group.length - 1];
    if (!'mpsz'.includes(suit)) throw new Error(`bad tile group: ${group}`);
    for (const ch of group.slice(0, -1)) out.push(ch + suit);
  }
  return out;
}

export function meldText(meld) {
  const t = meld.tiles.map(tileText).join('');
  switch (meld.type) {
    case 'chi': return `吃 ${t}`;
    case 'pon': return `碰 ${t}`;
    case 'kan': return `明杠 ${t}`;
    case 'ankan': return `暗杠 ${t}`;
    default: return t;
  }
}
