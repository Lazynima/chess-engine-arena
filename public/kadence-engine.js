import { ChessBoard } from '/src/board.mjs';

const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const PST = {
  p: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,22,22,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
  n: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  b: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  r: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  k: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
};

function toUci(m) {
  return ChessBoard.indexToAlgebraic(m.from) + ChessBoard.indexToAlgebraic(m.to) + (m.promotion || '');
}

function evaluate(b) {
  let score = 0;
  for (let i = 0; i < 64; i++) {
    const p = b.squares[i];
    if (!p) continue;
    const pstIdx = p.color === 'w' ? i : (7 - Math.floor(i / 8)) * 8 + (i % 8);
    const v = VAL[p.type] + (PST[p.type]?.[pstIdx] || 0);
    score += p.color === 'w' ? v : -v;
  }
  return b.turn === 'w' ? score : -score;
}

function orderMoves(b, moves) {
  return moves.sort((a, c) => {
    const scoreOf = (m) => {
      let s = 0;
      const cap = b.squares[m.to];
      const atk = b.squares[m.from];
      if (cap) s += 10 * VAL[cap.type] - (atk ? VAL[atk.type] : 0);
      if (m.promotion) s += VAL[m.promotion];
      return s;
    };
    return scoreOf(c) - scoreOf(a);
  });
}

let board = new ChessBoard();
let multiPv = 1;
let deadline = 0;
let nodes = 0;

function alphabeta(b, depth, alpha, beta, ply) {
  nodes++;
  if ((nodes & 255) === 0 && performance.now() > deadline) return evaluate(b);
  const moves = b.getLegalMoves();
  if (!moves.length) {
    return b.isInCheck(b.turn) ? -29000 + ply : 0;
  }
  if (depth <= 0) return evaluate(b);

  orderMoves(b, moves);
  let best = -30000;
  for (const m of moves) {
    const next = b.clone();
    next.applyMove(m);
    const sc = -alphabeta(next, depth - 1, -beta, -alpha, ply + 1);
    if (sc > best) best = sc;
    if (sc > alpha) alpha = sc;
    if (alpha >= beta) break;
  }
  return best;
}

function runSearch(reqDepth, movetime) {
  const legal = board.getLegalMoves();
  if (!legal.length) {
    self.postMessage('bestmove (none)');
    return;
  }
  // Map UCI depth request to fast JS search budget
  const maxD = Math.max(2, Math.min(4, Math.round(reqDepth / 5)));
  deadline = performance.now() + Math.min(1200, Math.max(220, movetime || 450));
  nodes = 0;

  let ranked = orderMoves(board, legal).map((m) => ({ move: m, uci: toUci(m), score: 0 }));

  for (let d = 1; d <= maxD; d++) {
    for (const entry of ranked) {
      if (performance.now() > deadline && d > 1) break;
      const next = board.clone();
      next.applyMove(entry.move);
      entry.score = -alphabeta(next, d - 1, -30000, 30000, 1);
    }
    ranked.sort((a, b) => b.score - a.score);
    const pvCount = Math.min(multiPv, ranked.length);
    for (let k = 0; k < pvCount; k++) {
      const e = ranked[k];
      const scoreStr = Math.abs(e.score) > 25000
        ? `mate ${e.score > 0 ? Math.max(1, Math.ceil((29000 - e.score) / 2)) : -Math.max(1, Math.ceil((29000 + e.score) / 2))}`
        : `cp ${Math.round(e.score)}`;
      self.postMessage(`info depth ${d} multipv ${k + 1} score ${scoreStr} nodes ${nodes} pv ${e.uci}`);
    }
    if (performance.now() > deadline) break;
  }

  self.postMessage(`bestmove ${ranked[0].uci}`);
}

self.onmessage = (e) => {
  const line = String(e.data || '').trim();
  if (!line) return;
  if (line === 'uci') {
    self.postMessage('id name Kadence AlphaBeta 1.0');
    self.postMessage('option name MultiPV type spin default 1 min 1 max 5');
    self.postMessage('uciok');
  } else if (line === 'isready') {
    self.postMessage('readyok');
  } else if (line === 'ucinewgame') {
    board = new ChessBoard();
  } else if (line.startsWith('setoption name MultiPV value ')) {
    multiPv = Math.max(1, Math.min(5, Number(line.split('value ')[1]) || 1));
  } else if (line.startsWith('position startpos')) {
    board = new ChessBoard();
    const mIdx = line.indexOf(' moves ');
    if (mIdx >= 0) {
      const ucis = line.slice(mIdx + 7).trim().split(/\s+/).filter(Boolean);
      for (const u of ucis) {
        const m = board.getLegalMoves().find((x) => toUci(x) === u);
        if (m) board.applyMove(m);
      }
    }
  } else if (line.startsWith('go ')) {
    const dm = line.match(/depth (\d+)/);
    const tm = line.match(/movetime (\d+)/);
    runSearch(dm ? Number(dm[1]) : 12, tm ? Number(tm[1]) : 450);
  }
};
