import { ChessBoard } from '/src/board.mjs';

export const RATING_META = {
  Book:       { bg: '#a88865', shade: '#856847', dot: '#a88865', text: '#c4a480', title: 'Book' },
  Brilliant:  { bg: '#26c2a3', shade: '#17967d', dot: '#26c2a3', text: '#26c2a3', title: 'Brilliant' },
  Great:      { bg: '#5c8bb0', shade: '#416c8e', dot: '#60a5fa', text: '#60a5fa', title: 'Great' },
  Best:       { bg: '#81b64c', shade: '#639036', dot: '#81b64c', text: '#81b64c', title: 'Best' },
  Excellent:  { bg: '#96bc4b', shade: '#749633', dot: '#96bc4b', text: '#96bc4b', title: 'Excellent' },
  Good:       { bg: '#8ea87c', shade: '#6c855c', dot: '#8ea87c', text: '#9cb58c', title: 'Good' },
  Inaccuracy: { bg: '#f0c15c', shade: '#c59634', dot: '#f0c15c', text: '#f0c15c', title: 'Inaccuracy' },
  Mistake:    { bg: '#e6912c', shade: '#bc6f17', dot: '#e6912c', text: '#e6912c', title: 'Mistake' },
  Miss:       { bg: '#e56353', shade: '#b84235', dot: '#e56353', text: '#f06d5d', title: 'Miss' },
  Blunder:    { bg: '#ca3431', shade: '#9b211e', dot: '#e03c31', text: '#ef4444', title: 'Blunder' },
};

const RATING_GLYPHS = {
  Book:       '<path d="M9.5 10.2 C11.8 9.6 14.2 10.2 15.6 11.4 V21.8 C14.0 20.8 11.8 20.4 9.5 20.9 Z M22.5 10.2 C20.2 9.6 17.8 10.2 16.4 11.4 V21.8 C18.0 20.8 20.2 20.4 22.5 20.9 Z" fill="#fff"/>',
  Brilliant:  '<rect x="10.4" y="7.6" width="3.6" height="10.6" rx="1.8" fill="#fff"/><circle cx="12.2" cy="21.9" r="2.1" fill="#fff"/><rect x="18.0" y="7.6" width="3.6" height="10.6" rx="1.8" fill="#fff"/><circle cx="19.8" cy="21.9" r="2.1" fill="#fff"/>',
  Great:      '<rect x="14.1" y="7.6" width="3.8" height="10.6" rx="1.9" fill="#fff"/><circle cx="16" cy="21.9" r="2.2" fill="#fff"/>',
  Best:       '<path d="M16 7.0 L18.3 12.6 L24.4 13.1 L19.7 17.0 L21.2 22.9 L16 19.7 L10.8 22.9 L12.3 17.0 L7.6 13.1 L13.7 12.6 Z" fill="#fff"/>',
  Excellent:  '<rect x="8.5" y="14.3" width="3.6" height="8.0" rx="1.2" fill="#fff"/><path d="M13.5 14.3 L16.2 9.2 C16.7 8.3 18.0 8.5 18.2 9.5 L17.9 13.2 H21.6 C22.8 13.2 23.6 14.2 23.4 15.4 L22.3 20.6 C22.1 21.6 21.2 22.3 20.2 22.3 H13.5 Z" fill="#fff"/>',
  Good:       '<path d="M9.6 16.0 L14.0 20.4 L22.6 11.2" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>',
  Inaccuracy: '<path d="M8.4 12.0 C8.4 9.9 9.8 8.6 11.8 8.6 C13.8 8.6 15.1 9.8 15.1 11.6 C15.1 13.1 14.1 14.0 12.9 14.7 C12.1 15.2 11.7 15.7 11.7 16.7 V17.3" fill="none" stroke="#fff" stroke-width="2.9" stroke-linecap="round"/><circle cx="11.7" cy="21.7" r="1.85" fill="#fff"/><rect x="19.0" y="8.2" width="3.2" height="10.0" rx="1.6" fill="#fff"/><circle cx="20.6" cy="21.7" r="1.85" fill="#fff"/>',
  Mistake:    '<path d="M12.2 11.9 C12.2 9.5 13.9 8.0 16.2 8.0 C18.6 8.0 20.1 9.4 20.1 11.5 C20.1 13.2 19.0 14.2 17.5 15.0 C16.5 15.5 16.0 16.1 16.0 17.2 V17.9" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/><circle cx="16.0" cy="22.1" r="2.0" fill="#fff"/>',
  Miss:       '<path d="M10.8 10.6 L21.2 21.0 M21.2 10.6 L10.8 21.0" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/>',
  Blunder:    '<path d="M8.1 12.0 C8.1 9.9 9.5 8.6 11.5 8.6 C13.5 8.6 14.8 9.8 14.8 11.6 C14.8 13.1 13.8 14.0 12.6 14.7 C11.8 15.2 11.4 15.7 11.4 16.7 V17.3" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/><circle cx="11.4" cy="21.7" r="1.8" fill="#fff"/><path d="M17.5 12.0 C17.5 9.9 18.9 8.6 20.9 8.6 C22.9 8.6 24.2 9.8 24.2 11.6 C24.2 13.1 23.2 14.0 22.0 14.7 C21.2 15.2 20.8 15.7 20.8 16.7 V17.3" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/><circle cx="20.8" cy="21.7" r="1.8" fill="#fff"/>',
};

export function getRatingBadgeInnerSvg(label, withOutline = false) {
  const m = RATING_META[label] || RATING_META.Good;
  const g = RATING_GLYPHS[label] || RATING_GLYPHS.Good;
  const ring = withOutline ? '<circle cx="16" cy="16" r="15.8" fill="#161618"/>' : '';
  return `${ring}<circle cx="16" cy="16.8" r="14.2" fill="${m.shade}"/><circle cx="16" cy="15.4" r="14.2" fill="${m.bg}"/>${g}`;
}

export function getRatingBadgeSvg(label, size = 24) {
  return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">${getRatingBadgeInnerSvg(label, false)}</svg>`;
}

export const OPENING_BOOK = new Set([
  'e2e4','d2d4','c2c4','g1f3','b2b3','f2f4',
  'e2e4 e7e5','e2e4 c7c5','e2e4 e7e6','e2e4 c7c6','e2e4 d7d6','e2e4 g8f6','e2e4 d7d5','e2e4 g7g6',
  'd2d4 d7d5','d2d4 g8f6','d2d4 e7e6','d2d4 f7f5','d2d4 c7c5','d2d4 d7d6',
  'e2e4 e7e5 g1f3','e2e4 e7e5 f1c4','e2e4 e7e5 b1c3','e2e4 e7e5 d2d4',
  'e2e4 e7e5 g1f3 b8c6','e2e4 e7e5 g1f3 g8f6','e2e4 e7e5 g1f3 d7d6',
  'e2e4 c7c6 d2d4','e2e4 c7c6 d2d4 d7d5','e2e4 c7c6 g1f3 d7d5','e2e4 c7c6 d2d4 d7d5 e4e5',
  'e2e4 c7c5 g1f3','e2e4 c7c5 g1f3 d7d6','e2e4 c7c5 g1f3 b8c6','e2e4 c7c5 g1f3 e7e6',
  'e2e4 d7d6 d2d4','e2e4 d7d6 d2d4 g8f6','e2e4 e7e6 d2d4 d7d5',
  'd2d4 d7d5 c2c4','d2d4 d7d5 c1f4','d2d4 d7d5 g1f3','d2d4 g8f6 c2c4','d2d4 g8f6 c1f4',
]);

export function getCoachAvatarSvg() {
  return `<svg viewBox="0 0 80 80" width="66" height="66" xmlns="http://www.w3.org/2000/svg">
    <circle cx="40" cy="40" r="38" fill="#23252a"/>
    <path d="M17 72 C19 56 28 52 40 52 C52 52 61 56 63 72 Z" fill="#2d3a54"/>
    <path d="M35 53 L40 65 L45 53 Z" fill="#f5f5f7"/>
    <path d="M38.5 55 L41.5 55 L42.5 64 L40 67 L37.5 64 Z" fill="#eab308"/>
    <ellipse cx="40" cy="35" rx="19" ry="16" fill="#d7b48b"/>
    <path d="M23 30 C24 19 32 16 40 16 C48 16 56 19 57 30 C52 24 46 23 40 23 C34 23 28 24 23 30 Z" fill="#3a332e"/>
    <circle cx="33" cy="34" r="2.6" fill="#18181b"/>
    <circle cx="47" cy="34" r="2.6" fill="#18181b"/>
    <circle cx="33.8" cy="33.2" r="0.9" fill="#fff"/>
    <circle cx="47.8" cy="33.2" r="0.9" fill="#fff"/>
    <path d="M28 41 C32 38.5 36.5 39 40 41 C43.5 39 48 38.5 52 41 C49 44.2 44 44.2 40 42.3 C36 44.2 31 44.2 28 41 Z" fill="#2c2623"/>
    <rect x="27" y="30" width="12" height="8" rx="3" fill="none" stroke="#18181b" stroke-width="1.8"/>
    <rect x="41" y="30" width="12" height="8" rx="3" fill="none" stroke="#18181b" stroke-width="1.8"/>
    <line x1="39" y1="34" x2="41" y2="34" stroke="#18181b" stroke-width="1.8"/>
  </svg>`;
}

// High-contrast clean Staunton SVG pieces (warm charcoal black pieces, crisp ivory white pieces)
export function getPieceSvg(color, type) {
  const fill = color === 'w' ? '#f8f8f6' : '#4a4745';
  const stroke = color === 'w' ? '#222225' : '#18181a';
  const detail = color === 'w' ? '#222225' : '#262524';
  const sheen = color === 'w' ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.14)';
  const shapes = {
    p: `<path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"/>`,
    r: `<path d="M9 39h27v-3H9v3zm3-3v-4h21v4H12zm-1-22V9h4v2h5V9h5v2h5V9h4v5l-3 3v12.5l3 2.5H11l3-2.5V17l-3-3z"/>`,
    n: `<path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3"/>`,
    b: `<path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2zm6-4c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/><circle cx="22.5" cy="8" r="2.5"/><path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" fill="none" stroke="${detail}" stroke-width="1.6"/>`,
    q: `<path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/><circle cx="6" cy="12" r="2.2"/><circle cx="14" cy="9" r="2.2"/><circle cx="22.5" cy="8" r="2.2"/><circle cx="31" cy="9" r="2.2"/><circle cx="39" cy="12" r="2.2"/>`,
    k: `<path d="M22.5 11.63V6M20 8h5" fill="none" stroke="${stroke}" stroke-width="2.2"/><path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"/><path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"/><path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" fill="none" stroke="${detail}" stroke-width="1.5"/>`
  };
  return `<svg viewBox="0 0 45 45" fill="${fill}" stroke="${stroke}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${shapes[type]}<line x1="12" y1="37.5" x2="33" y2="37.5" stroke="${sheen}" stroke-width="1"/></svg>`;
}

export function moveToUci(m) {
  return ChessBoard.indexToAlgebraic(m.from) + ChessBoard.indexToAlgebraic(m.to) + (m.promotion || '');
}

export function moveToSan(bBefore, move) {
  if (move.isCastle === 'K' || move.isCastle === 'k') return 'O-O';
  if (move.isCastle === 'Q' || move.isCastle === 'q') return 'O-O-O';
  const piece = bBefore.squares[move.from];
  if (!piece) return moveToUci(move);
  const isCap = Boolean(bBefore.squares[move.to]) || Boolean(move.isEnPassant);
  const dest = ChessBoard.indexToAlgebraic(move.to);
  const fromAlg = ChessBoard.indexToAlgebraic(move.from);
  let san = '';
  if (piece.type === 'p') {
    if (isCap) san += fromAlg[0] + 'x';
    san += dest;
  } else {
    san += piece.type.toUpperCase();
    const others = bBefore.getLegalMoves().filter(
      (m) => m.to === move.to && m.from !== move.from && bBefore.squares[m.from]?.type === piece.type
    );
    if (others.length) {
      const sf = others.some((m) => ChessBoard.indexToAlgebraic(m.from)[0] === fromAlg[0]);
      const sr = others.some((m) => ChessBoard.indexToAlgebraic(m.from)[1] === fromAlg[1]);
      if (!sf) san += fromAlg[0]; else if (!sr) san += fromAlg[1]; else san += fromAlg;
    }
    if (isCap) san += 'x';
    san += dest;
  }
  if (move.promotion) san += '=' + move.promotion.toUpperCase();
  const next = bBefore.clone(); next.applyMove(move);
  if (next.isInCheck(next.turn)) san += next.getLegalMoves().length === 0 ? '#' : '+';
  return san;
}

export function uciToSanOnBoard(b, uci) {
  if (!uci || uci.length < 4) return '--';
  const m = b.getLegalMoves().find((x) => moveToUci(x) === uci);
  return m ? moveToSan(b, m) : uci;
}

export function sanToLegalMove(b, rawSan) {
  const san = rawSan.replace(/[+#!?]+$/g, '').trim();
  const legal = b.getLegalMoves();
  if (san === 'O-O' || san === '0-0') return legal.find((m) => m.isCastle === (b.turn === 'w' ? 'K' : 'k'));
  if (san === 'O-O-O' || san === '0-0-0') return legal.find((m) => m.isCastle === (b.turn === 'w' ? 'Q' : 'q'));
  if (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(san)) return legal.find((m) => moveToUci(m) === san);

  const promoM = san.match(/=([QRBN])$/i);
  const promo = promoM ? promoM[1].toLowerCase() : undefined;
  const core = san.replace(/=[QRBN]$/i, '').replace('x', '');
  const destStr = core.slice(-2);
  if (!/^[a-h][1-8]$/.test(destStr)) return null;
  const toIdx = ChessBoard.algebraicToIndex(destStr);
  let rest = core.slice(0, -2), pt = 'p';
  if (rest && /^[KQRBN]$/.test(rest[0])) { pt = rest[0].toLowerCase(); rest = rest.slice(1); }

  return legal.find((m) => {
    if (m.to !== toIdx || (m.promotion || undefined) !== promo) return false;
    const p = b.squares[m.from];
    if (!p || p.type !== pt) return false;
    if (rest) {
      const f = ChessBoard.indexToAlgebraic(m.from);
      if (rest.length === 2 && f !== rest) return false;
      if (rest.length === 1 && /[a-h]/.test(rest) && f[0] !== rest) return false;
      if (rest.length === 1 && /[1-8]/.test(rest) && f[1] !== rest) return false;
    }
    return true;
  });
}

// Compute game principles & phase breakdown from actual moves and ratings
export function computeGameInsights(history, sanHistory, moveRatings, evalTimeline) {
  const total = history.length;
  const wOpen = [], bOpen = [], wMid = [], bMid = [], wEnd = [], bEnd = [];
  let wCastledPly = null, bCastledPly = null;
  const wDev = new Set(), bDev = new Set();
  const centerSq = new Set(['d4', 'e4', 'd5', 'e5', 'c4', 'f4', 'c5', 'f5']);
  let wCenter = 0, bCenter = 0;

  for (let i = 0; i < total; i++) {
    const isW = i % 2 === 0;
    const m = history[i];
    const r = moveRatings[i];
    const dest = ChessBoard.indexToAlgebraic(m.to);
    if (i < 24) {
      if (m.isCastle) { if (isW && wCastledPly === null) wCastledPly = i + 1; if (!isW && bCastledPly === null) bCastledPly = i + 1; }
      const fromAlg = ChessBoard.indexToAlgebraic(m.from);
      if (isW && ['b1', 'c1', 'f1', 'g1'].includes(fromAlg)) wDev.add(fromAlg);
      if (!isW && ['b8', 'c8', 'f8', 'g8'].includes(fromAlg)) bDev.add(fromAlg);
      if (centerSq.has(dest)) { if (isW) wCenter++; else bCenter++; }
    }
    if (!r) continue;
    const acc = Math.min(100, Math.max(0, 103.1668 * Math.exp(-0.04354 * r.winDrop) - 3.1669));
    if (i < 20) (isW ? wOpen : bOpen).push(acc);
    else if (i < 60) (isW ? wMid : bMid).push(acc);
    else (isW ? wEnd : bEnd).push(acc);
  }

  const avg = (arr) => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null;
  const scoreBadge = (val) => val === null ? '-' : (val >= 86 ? 'Best' : val >= 74 ? 'Excellent' : val >= 60 ? 'Inaccuracy' : 'Blunder');

  const keyMoments = [];
  for (let i = 0; i < moveRatings.length; i++) {
    if (['Blunder', 'Miss', 'Mistake'].includes(moveRatings[i].label)) {
      keyMoments.push({ ply: i + 1, san: sanHistory[i], label: moveRatings[i].label, drop: moveRatings[i].winDrop });
    }
  }
  const majorIssues = keyMoments.filter((k) => k.label === 'Blunder' || k.label === 'Miss');

  const finalCp = evalTimeline[total] ?? 0;
  const whiteWinPct = Math.round(50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, finalCp)))) - 1));

  return {
    keyMoments,
    majorCount: majorIssues.length,
    whiteWinPct,
    opening: [
      { label: 'Develop pieces', w: wDev.size >= 3 ? `+${wDev.size}` : `${wDev.size}`, good: wDev.size >= 3 },
      { label: 'Control the center', w: wCenter >= 2 ? `+${wCenter}` : `${wCenter}`, good: wCenter >= 2 },
      { label: 'Castle early', w: wCastledPly ? `Move ${Math.ceil(wCastledPly / 2)}` : 'Missed', good: Boolean(wCastledPly) },
    ],
    middlegame: [
      { label: 'Tactical precision', w: majorIssues.length === 0 ? 'Clean' : `-${majorIssues.length}`, good: majorIssues.length === 0 },
      { label: 'Black king safety', w: bCastledPly ? `Move ${Math.ceil(bCastledPly / 2)}` : 'Unprotected', good: Boolean(bCastledPly) },
      { label: 'Key turning points', w: `${keyMoments.length}`, good: keyMoments.length <= 2 },
    ],
    phases: [
      { name: 'Opening', w: avg(wOpen), b: avg(bOpen), wBadge: scoreBadge(avg(wOpen)), bBadge: scoreBadge(avg(bOpen)) },
      { name: 'Middlegame', w: avg(wMid), b: avg(bMid), wBadge: scoreBadge(avg(wMid)), bBadge: scoreBadge(avg(bMid)) },
      { name: 'Endgame', w: avg(wEnd), b: avg(bEnd), wBadge: scoreBadge(avg(wEnd)), bBadge: scoreBadge(avg(bEnd)) },
    ],
  };
}

let audioCtx = null;
let noiseBuf = null;

function getAudioCtx() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  if (!noiseBuf) {
    const len = Math.floor(audioCtx.sampleRate * 0.25);
    noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  return audioCtx;
}

function woodThock(ctx, time, { pitch = 165, endPitch = 78, vol = 0.26, crackFreq = 950, crackVol = 0.16, dur = 0.068 } = {}) {
  // Woody body resonance
  const osc = ctx.createOscillator();
  const oGain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(pitch, time);
  osc.frequency.exponentialRampToValueAtTime(endPitch, time + dur);
  oGain.gain.setValueAtTime(0.001, time);
  oGain.gain.linearRampToValueAtTime(vol, time + 0.004);
  oGain.gain.exponentialRampToValueAtTime(0.001, time + dur);
  osc.connect(oGain);
  oGain.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + dur + 0.01);

  // Crisp surface tap transient
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const filt = ctx.createBiquadFilter();
  filt.type = 'bandpass';
  filt.frequency.setValueAtTime(crackFreq, time);
  filt.Q.setValueAtTime(1.6, time);
  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(crackVol, time);
  nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.032);
  src.connect(filt);
  filt.connect(nGain);
  nGain.connect(ctx.destination);
  src.start(time);
  src.stop(time + 0.04);
}

function chimeTone(ctx, freq, start, dur, vol = 0.14, type = 'triangle') {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.linearRampToValueAtTime(vol, start + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

export function playSfx(type, enabled) {
  if (!enabled) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  const t = ctx.currentTime;

  if (type === 'capture') {
    woodThock(ctx, t, { pitch: 215, endPitch: 64, vol: 0.34, crackFreq: 1650, crackVol: 0.28, dur: 0.085 });
    woodThock(ctx, t + 0.022, { pitch: 135, endPitch: 55, vol: 0.18, crackFreq: 750, crackVol: 0.12, dur: 0.065 });
  } else if (type === 'castle') {
    woodThock(ctx, t, { pitch: 170, endPitch: 84, vol: 0.25, crackFreq: 980, crackVol: 0.16 });
    woodThock(ctx, t + 0.095, { pitch: 150, endPitch: 74, vol: 0.28, crackFreq: 860, crackVol: 0.18 });
  } else if (type === 'promote') {
    woodThock(ctx, t, { pitch: 185, endPitch: 90, vol: 0.24, crackFreq: 1200, crackVol: 0.18 });
    chimeTone(ctx, 523.25, t + 0.03, 0.22, 0.13, 'triangle');
    chimeTone(ctx, 659.25, t + 0.10, 0.26, 0.13, 'triangle');
    chimeTone(ctx, 783.99, t + 0.17, 0.34, 0.15, 'sine');
  } else if (type === 'check') {
    woodThock(ctx, t, { pitch: 190, endPitch: 75, vol: 0.28, crackFreq: 1400, crackVol: 0.22 });
    chimeTone(ctx, 740, t + 0.015, 0.14, 0.14, 'triangle');
    chimeTone(ctx, 880, t + 0.065, 0.19, 0.15, 'sine');
  } else if (type === 'checkmate' || type === 'win') {
    woodThock(ctx, t, { pitch: 200, endPitch: 58, vol: 0.36, crackFreq: 1500, crackVol: 0.26, dur: 0.095 });
    // Triumphant victory arpeggio + warm chord shimmer
    chimeTone(ctx, 523.25, t + 0.06, 0.42, 0.15, 'triangle'); // C5
    chimeTone(ctx, 659.25, t + 0.15, 0.45, 0.15, 'triangle'); // E5
    chimeTone(ctx, 783.99, t + 0.24, 0.50, 0.16, 'triangle'); // G5
    chimeTone(ctx, 1046.50, t + 0.34, 0.72, 0.18, 'sine');    // C6
    chimeTone(ctx, 261.63, t + 0.34, 0.72, 0.11, 'sine');     // C4 warmth
    chimeTone(ctx, 659.25, t + 0.34, 0.65, 0.09, 'sine');     // E5 sustain
  } else if (type === 'draw') {
    woodThock(ctx, t, { pitch: 155, endPitch: 78, vol: 0.24 });
    chimeTone(ctx, 392.0, t + 0.06, 0.24, 0.12, 'sine');
    chimeTone(ctx, 329.63, t + 0.18, 0.36, 0.12, 'sine');
  } else {
    woodThock(ctx, t);
  }
}
export const DEMO_GAME_UCI = [
  'e2e4','e7e5','d2d4','d8e7','d4e5','d7d6','e5d6','e7e4','d1e2','e4e2',
  'g1e2','f8d6','b1c3','b8c6','c3b5','c8e6','b5d6','c7d6','c1f4','d6d5',
  'e1c1','h7h6','f4e3','g8e7','b2b3','e8g8','e3c5','f8d8','e2d4','d8c8',
  'd4c6','e7c6','c1b2','f7f6','f2f4','a7a5','a2a3','c6d8','c5b6','d8f7',
  'f1d3','c8c6','b6f2','f7d6','h1e1','e6g4','d1c1','a8c8','h2h3','g4f5',
  'd3f5','d6f5','e1d1','c8e8','d1d5','e8e2','f2a7','f5g3','d5a5','e2g2',
  'f4f5','g2d2','a5b5','g3e2','a7e3','d2d7','c1e1','e2c3','b5c5','c3d1',
  'b2a2','c6d6','e3f4','d6d4','f4c1','g8h7','a3a4','h6h5','a2b1','d4h4',
  'c5c8','h4h3','e1e8','g7g5','e8h8','h7g7','c8g8','g7f7','g8f8','f7g7',
  'f8g8','g7f7','g8g6','d1c3','b1a1','d7d1','h8h7','f7f8','a1b2','c3d5',
  'g6h6','h3f3','h7b7','f8g8','a4a5','f3f1','b7b8','g8g7','b8h8','f1f5',
  'h8h7','g7g8','a5a6','d5f4','b3b4','d1d6','a6a7','d6a6','c1e3','f4d5',
  'e3c5','f5f4','b2b3','h5h4','b4b5','a6a5','h7b7','f4f3','b3c4','d5e3',
  'c5e3','f3e3','h6g6','g8h8','g6h6','h8g8','h6g6','g8f8','g6f6','f8g8',
  'f6a6','e3e8','b7b8','g8g7','b8e8','a5a6','b5a6','g7f6','a7a8q','g5g4',
  'a8e4','g4g3','e8e6','f6g7','e4g6','g7h8','e6e8'
];


