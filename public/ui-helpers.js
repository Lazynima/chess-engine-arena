import { ChessBoard } from '/src/board.mjs';

export const RATING_META = {
  Brilliant:  { symbol: '!!', bg: '#14b8a6', ring: '#99f6e4', text: '#042f2e', dot: '#2dd4bf', title: 'Brilliant' },
  Great:      { symbol: '!',  bg: '#3b82f6', ring: '#bfdbfe', text: '#ffffff', dot: '#60a5fa', title: 'Great' },
  Best:       { symbol: '★',  bg: '#22c55e', ring: '#bbf7d0', text: '#052e16', dot: '#4ade80', title: 'Best' },
  Excellent:  { symbol: '✓',  bg: '#65a30d', ring: '#d9f99d', text: '#f7fee7', dot: '#a3e635', title: 'Excellent' },
  Good:       { symbol: '+',  bg: '#64748b', ring: '#cbd5e1', text: '#ffffff', dot: '#94a3b8', title: 'Good' },
  Inaccuracy: { symbol: '?!', bg: '#eab308', ring: '#fef08a', text: '#1c1917', dot: '#facc15', title: 'Inaccuracy' },
  Mistake:    { symbol: '?',  bg: '#f97316', ring: '#fed7aa', text: '#ffffff', dot: '#fb923c', title: 'Mistake' },
  Blunder:    { symbol: '??', bg: '#dc2626', ring: '#fecaca', text: '#ffffff', dot: '#ef4444', title: 'Blunder' },
};

// Clean matte diamond-shield vector badge (crisp at every resolution)
export function getRatingBadgeSvg(label, size = 28) {
  const m = RATING_META[label] || RATING_META.Good;
  const fs = m.symbol.length > 1 ? 14.5 : 16.5;
  return `<svg viewBox="0 0 36 36" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg"><path d="M18 2 L32 9 L32 23 L18 34 L4 23 L4 9 Z" fill="${m.bg}" stroke="${m.ring}" stroke-width="1.8" stroke-linejoin="round"/><text x="18" y="22.8" text-anchor="middle" fill="${m.text}" font-family="Inter,Segoe UI,sans-serif" font-weight="800" font-size="${fs}" letter-spacing="-0.6">${m.symbol}</text></svg>`;
}

export function getPieceSvg(color, type) {
  const fill = color === 'w' ? '#f5f4f0' : '#1f2024';
  const stroke = color === 'w' ? '#1c1c1e' : '#c7c7cf';
  const detail = color === 'w' ? '#1c1c1e' : '#9a9aa6';
  const shapes = {
    p: `<path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"/>`,
    r: `<path d="M9 39h27v-3H9v3zm3-3v-4h21v4H12zm-1-22V9h4v2h5V9h5v2h5V9h4v5l-3 3v12.5l3 2.5H11l3-2.5V17l-3-3z"/>`,
    n: `<path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3"/>`,
    b: `<path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2zm6-4c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/><circle cx="22.5" cy="8" r="2.5"/><path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" fill="none" stroke="${detail}" stroke-width="1.6"/>`,
    q: `<path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/><circle cx="6" cy="12" r="2.2"/><circle cx="14" cy="9" r="2.2"/><circle cx="22.5" cy="8" r="2.2"/><circle cx="31" cy="9" r="2.2"/><circle cx="39" cy="12" r="2.2"/>`,
    k: `<path d="M22.5 11.63V6M20 8h5" fill="none" stroke="${stroke}" stroke-width="2.2"/><path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"/><path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"/><path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" fill="none" stroke="${detail}" stroke-width="1.5"/>`
  };
  return `<svg viewBox="0 0 45 45" fill="${fill}" stroke="${stroke}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${shapes[type]}</svg>`;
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

let audioCtx = null;
export function playSfx(type, enabled) {
  if (!enabled) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  if (!audioCtx) audioCtx = new Ctx();
  const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
  osc.connect(gain); gain.connect(audioCtx.destination);
  const now = audioCtx.currentTime;
  if (type === 'capture') {
    osc.type = 'triangle'; osc.frequency.setValueAtTime(195, now); osc.frequency.exponentialRampToValueAtTime(78, now + 0.08);
    gain.gain.setValueAtTime(0.18, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.start(now); osc.stop(now + 0.08);
  } else if (type === 'check') {
    osc.type = 'sawtooth'; osc.frequency.setValueAtTime(420, now); osc.frequency.exponentialRampToValueAtTime(240, now + 0.14);
    gain.gain.setValueAtTime(0.13, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.start(now); osc.stop(now + 0.14);
  } else {
    osc.type = 'sine'; osc.frequency.setValueAtTime(155, now); osc.frequency.exponentialRampToValueAtTime(98, now + 0.055);
    gain.gain.setValueAtTime(0.13, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.start(now); osc.stop(now + 0.055);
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
