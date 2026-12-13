import { ChessBoard } from '/src/board.mjs';
import {
  RATING_META, getRatingBadgeSvg, getPieceSvg, moveToUci,
  moveToSan, uciToSanOnBoard, sanToLegalMove, playSfx, DEMO_GAME_UCI,
} from '/public/ui-helpers.js?v=6';

const PVAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const MINI = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛' };
const BOT_NAMES = { 0: 'Casual', 5: 'Club', 12: 'Master', 20: 'Enigma' };

let board = new ChessBoard();
let flipped = false, selectedIdx = null, viewPly = 0;
let history = [], sanHistory = [], evalTimeline = [0], moveRatings = [];
let pendingPromos = null, latestPv = [], autoTimer = null;

// Engine visibility: hidden while playing unless user enables it or game finishes/reviews
let engineAlwaysOn = false;
let analysisUnlocked = false;
let soundOn = true;
let currentUser = localStorage.getItem('kadence_user') || '';

let botOn = false, botColor = 'b', botSkill = 5, botThinking = false;
let activeRoom = null, myRoomColor = null, roomTimer = null;

let dragFrom = null, dragGhost = null, dragHover = null, didDrag = false;
let rightFrom = null, userMarks = new Set(), userArrows = [];

const $ = (id) => document.getElementById(id);
const boardStage = $('boardStage'), boardWrap = $('boardWrap'), boardEl = $('board');
const evalBar = $('evalBar'), engineWrap = $('engineWrap');
const arrowLayer = $('arrowLayer'), userArrowLayer = $('userArrowLayer');
const statusRow = $('statusRow'), statusTxt = $('statusTxt'), plyTxt = $('plyTxt');
const movesBox = $('movesBox'), reviewBar = $('reviewBar'), analyzeBtn = $('analyzeBtn');
const evalGraph = $('evalGraph'), graphTip = $('graphTip');

const isEngineVisible = () => engineAlwaysOn || analysisUnlocked;

let toastTimer = null;
function toast(msg) {
  const el = $('toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

function fitBoard() {
  const rect = boardStage.getBoundingClientRect();
  const barW = isEngineVisible() ? 34 : 0;
  const size = Math.max(240, Math.min(Math.floor(rect.height), Math.floor(rect.width - barW)));
  boardWrap.style.width = `${size}px`;
  boardWrap.style.height = `${size}px`;
  evalBar.style.height = `${size}px`;
  $('topStrip').style.width = `${size + barW}px`;
  $('botStrip').style.width = `${size + barW}px`;
}
new ResizeObserver(fitBoard).observe(boardStage);
window.addEventListener('resize', fitBoard);

function syncEngineVisibility() {
  const show = isEngineVisible();
  evalBar.classList.toggle('hidden', !show);
  engineWrap.classList.toggle('hidden', !show);
  if (!show) {
    liveWorker?.postMessage('stop');
    arrowLayer.innerHTML = '';
    latestPv = [];
  } else {
    triggerLive();
  }
  fitBoard();
}

function checkShake() {
  boardWrap.classList.remove('check-shake');
  void boardWrap.offsetWidth;
  boardWrap.classList.add('check-shake');
}

function boardAt(ply) {
  const b = new ChessBoard();
  for (let i = 0; i < ply; i++) b.applyMove(history[i]);
  return b;
}

function updateModeTag() {
  if (activeRoom) $('modeTag').textContent = `Room ${activeRoom}`;
  else if (botOn) $('modeTag').textContent = `vs ${BOT_NAMES[botSkill] || 'Engine'}`;
  else $('modeTag').textContent = 'Local';
}

function updateStrips(b) {
  const start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const cur = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  let wm = 0, bm = 0;
  for (const sq of b.squares) {
    if (!sq || sq.type === 'k') continue;
    cur[sq.color][sq.type]++;
    if (sq.color === 'w') wm += PVAL[sq.type]; else bm += PVAL[sq.type];
  }
  const cap = (c) => ['q','r','b','n','p'].map((t) => MINI[t].repeat(Math.max(0, start[t] - cur[c][t]))).join('');
  const diff = wm - bm, topW = flipped;
  const botLbl = BOT_NAMES[botSkill] || 'Engine';
  const wName = botOn && botColor === 'w' ? botLbl : (currentUser ? currentUser : 'White');
  const bName = botOn && botColor === 'b' ? botLbl : 'Black';

  $('topSq').className = `psq ${topW ? 'w' : 'b'}`;
  $('topName').textContent = topW ? wName : bName;
  $('botSq').className = `psq ${topW ? 'b' : 'w'}`;
  $('botName').textContent = topW ? bName : wName;
  $('topStrip').classList.toggle('turn', b.turn === (topW ? 'w' : 'b'));
  $('botStrip').classList.toggle('turn', b.turn === (topW ? 'b' : 'w'));

  const wHtml = `<span>${cap('b')}</span>${diff > 0 ? `<span class="mat-num">+${diff}</span>` : ''}`;
  const bHtml = `<span>${cap('w')}</span>${diff < 0 ? `<span class="mat-num">+${-diff}</span>` : ''}`;
  $('topCap').innerHTML = topW ? wHtml : bHtml;
  $('botCap').innerHTML = topW ? bHtml : wHtml;
}

function updateEvalBar(whiteCp, mateIn = null) {
  let pct = 50, txt = '0.0';
  if (mateIn !== null) { pct = mateIn > 0 ? 100 : 0; txt = `M${Math.abs(mateIn)}`; }
  else { pct = 50 + (Math.max(-800, Math.min(800, whiteCp)) / 800) * 48; txt = `${whiteCp >= 0 ? '+' : ''}${(whiteCp / 100).toFixed(1)}`; }
  evalBar.classList.toggle('flipped', flipped);
  $('evalFill').style.height = `${pct}%`;
  const wAdv = whiteCp >= 0;
  $('evalTop').textContent = (wAdv && flipped) || (!wAdv && !flipped) ? txt : '';
  $('evalBot').textContent = (wAdv && !flipped) || (!wAdv && flipped) ? txt : '';
}

function sqCenter(idx) {
  const r = Math.floor(idx / 8), c = idx % 8;
  return { x: (flipped ? 7 - c : c) * 100 + 50, y: (flipped ? 7 - r : r) * 100 + 50 };
}

function drawEngineArrows(lines) {
  if (!isEngineVisible() || !lines?.length) { arrowLayer.innerHTML = ''; return; }
  const cols = ['#38bdf8', '#c9a66b', '#a78bfa'], ws = [14, 10, 8], ops = [0.85, 0.7, 0.55];
  let svg = '<defs>' + cols.map((c, i) => `<marker id="ea${i}" markerWidth="4" markerHeight="4" refX="2.4" refY="2" orient="auto"><polygon points="0 0, 4 2, 0 4" fill="${c}"/></marker>`).join('') + '</defs>';
  for (let i = Math.min(2, lines.length - 1); i >= 0; i--) {
    const u = lines[i]?.uci; if (!u || u.length < 4) continue;
    const p1 = sqCenter(ChessBoard.algebraicToIndex(u.slice(0, 2)));
    const p2 = sqCenter(ChessBoard.algebraicToIndex(u.slice(2, 4)));
    const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy) || 1;
    svg += `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x - (dx / len) * 23}" y2="${p2.y - (dy / len) * 23}" stroke="${cols[i]}" stroke-width="${ws[i]}" stroke-linecap="round" opacity="${ops[i]}" marker-end="url(#ea${i})"/>`;
  }
  arrowLayer.innerHTML = svg;
}

function drawUserArrows() {
  if (!userArrows.length) { userArrowLayer.innerHTML = ''; return; }
  let svg = `<defs><marker id="ua" markerWidth="4" markerHeight="4" refX="2.4" refY="2" orient="auto"><polygon points="0 0, 4 2, 0 4" fill="#e05252"/></marker></defs>`;
  for (const a of userArrows) {
    const p1 = sqCenter(a.from), p2 = sqCenter(a.to);
    const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy) || 1;
    svg += `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x - (dx / len) * 23}" y2="${p2.y - (dy / len) * 23}" stroke="#e05252" stroke-width="13" stroke-linecap="round" opacity="0.82" marker-end="url(#ua)"/>`;
  }
  userArrowLayer.innerHTML = svg;
}

function renderPvSlots(lines, depth) {
  $('engineDepth').textContent = depth ? `Depth ${depth}` : 'Depth --';
  const top = lines[0], sign = board.turn === 'w' ? 1 : -1;
  for (let i = 0; i < 3; i++) {
    const el = $(`pv${i}`), l = lines[i];
    if (!l) {
      el.dataset.uci = '';
      el.innerHTML = `<span class="pv-idx">${i + 1}</span><span class="pv-san">--</span><span class="pv-ev">--</span><span class="pv-gap"></span>`;
      continue;
    }
    el.dataset.uci = l.uci;
    const p = l.whiteCp / 100;
    const evTxt = l.mateIn !== null
      ? `Mate in ${Math.abs(l.mateIn)} (${l.mateIn > 0 ? 'White' : 'Black'})`
      : (Math.abs(p) < 0.15 ? 'Equal (0.00)' : `+${Math.abs(p).toFixed(2)} to ${p > 0 ? 'White' : 'Black'}`);
    const evCls = l.mateIn !== null ? (l.mateIn > 0 ? 'w' : 'b') : (p >= 0.15 ? 'w' : p <= -0.15 ? 'b' : '');
    let gap = 'Best', gCls = 'best';
    if (i > 0 && top) {
      if (top.mateIn !== null && l.mateIn === null) { gap = 'Miss M'; gCls = 'bad'; }
      else {
        const d = ((l.whiteCp - top.whiteCp) * sign) / 100;
        gap = `${d >= 0 ? '+' : ''}${d.toFixed(2)}`;
        gCls = Math.abs(d) >= 1.0 ? 'bad' : 'drop';
      }
    }
    el.innerHTML = `<span class="pv-idx">${i + 1}</span><span class="pv-san">${l.san}</span><span class="pv-ev ${evCls}">${evTxt}</span><span class="pv-gap ${gCls}">${gap}</span>`;
  }
  if (top) {
    updateEvalBar(top.whiteCp, top.mateIn);
    evalTimeline[viewPly] = top.whiteCp;
    renderGraph();
  }
  drawEngineArrows(lines);
}

for (let i = 0; i < 3; i++) {
  $(`pv${i}`).addEventListener('click', (e) => {
    const u = e.currentTarget.dataset.uci; if (!u) return;
    const m = board.getLegalMoves().find((x) => moveToUci(x) === u);
    if (m) commitMove(m);
  });
}

function updateCoach() {
  const box = $('coachBox');
  if (viewPly === 0 || !moveRatings[viewPly - 1]) { box.style.display = 'none'; return; }
  const r = moveRatings[viewPly - 1];
  box.style.display = 'flex';
  $('coachIc').innerHTML = getRatingBadgeSvg(r.label, 30);
  $('coachT').textContent = `${sanHistory[viewPly - 1]} · ${RATING_META[r.label].title}`;
  $('coachD').textContent = ['Brilliant', 'Great', 'Best'].includes(r.label)
    ? 'Strongest move in this position.'
    : `Lost ${r.winDrop.toFixed(1)}% win chance · Best was ${r.bestSan || r.bestUci}`;
}

// Advantage Timeline with Color-Coded Move Points (Red = Blunder, Orange = Mistake, etc.)
function renderGraph() {
  const n = Math.max(2, history.length + 1), W = 320, H = 74, padX = 8, padY = 8;
  const usableW = W - padX * 2, mid = H / 2, amp = mid - padY;
  const coords = [];
  for (let i = 0; i < n; i++) {
    const cp = Math.max(-700, Math.min(700, evalTimeline[i] ?? 0));
    coords.push({ x: padX + (i / (n - 1)) * usableW, y: mid - (cp / 700) * amp });
  }
  const poly = coords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const curX = coords[Math.min(viewPly, coords.length - 1)].x;

  let dots = '';
  for (let ply = 1; ply <= history.length; ply++) {
    const r = moveRatings[ply - 1];
    if (!r) continue;
    const m = RATING_META[r.label];
    const p = coords[ply];
    const isMajor = ['Blunder', 'Mistake', 'Inaccuracy', 'Brilliant', 'Great'].includes(r.label);
    const rad = r.label === 'Blunder' ? 5 : (isMajor ? 4 : 2.3);
    const stroke = isMajor ? '#111114' : 'none';
    dots += `<circle class="gdot" data-ply="${ply}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${rad}" fill="${m.dot}" stroke="${stroke}" stroke-width="1.3"><title>Move ${Math.ceil(ply / 2)}: ${sanHistory[ply - 1]} (${m.title})</title></circle>`;
  }

  evalGraph.innerHTML =
    `<rect x="0" y="0" width="${W}" height="${mid}" fill="rgba(230,230,233,0.03)"/>` +
    `<line x1="0" y1="${mid}" x2="${W}" y2="${mid}" stroke="#2e2e36" stroke-width="1"/>` +
    `<polygon points="${padX},${mid} ${poly} ${W - padX},${mid}" fill="rgba(230,230,233,0.14)"/>` +
    `<polyline points="${poly}" fill="none" stroke="#c9c9d2" stroke-width="1.6" stroke-linejoin="round"/>` +
    `<line x1="${curX.toFixed(1)}" y1="2" x2="${curX.toFixed(1)}" y2="${H - 2}" stroke="#c9a66b" stroke-width="1.8"/>` +
    dots;

  const curCp = evalTimeline[viewPly] ?? 0;
  const curR = viewPly > 0 ? moveRatings[viewPly - 1] : null;
  const evTxt = Math.abs(curCp) >= 9000 ? (curCp > 0 ? 'Mate W' : 'Mate B') : `${curCp >= 0 ? '+' : ''}${(curCp / 100).toFixed(2)}`;
  graphTip.textContent = curR ? `${sanHistory[viewPly - 1]} (${curR.label}) · ${evTxt}` : evTxt;
}

evalGraph.addEventListener('click', (e) => {
  if (!history.length) return;
  const dot = e.target.closest('.gdot');
  if (dot) return jumpTo(Number(dot.dataset.ply));
  const r = evalGraph.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - r.left - 8) / Math.max(1, r.width - 16)));
  jumpTo(Math.round(ratio * history.length));
});
evalGraph.addEventListener('mousemove', (e) => {
  const dot = e.target.closest('.gdot');
  if (!dot) return;
  const ply = Number(dot.dataset.ply);
  const r = moveRatings[ply - 1];
  if (r) graphTip.textContent = `Move ${Math.ceil(ply / 2)}: ${sanHistory[ply - 1]} — ${r.label}`;
});

function renderMoves() {
  movesBox.innerHTML = '';
  for (let i = 0; i < history.length; i += 2) {
    const row = document.createElement('div'); row.className = 'mrow';
    row.innerHTML = `<span class="mnum">${i / 2 + 1}.</span>`;
    for (const off of [0, 1]) {
      const ply = i + off, cell = document.createElement('div');
      if (!history[ply]) { row.appendChild(cell); continue; }
      cell.className = `mcell${viewPly === ply + 1 ? ' cur' : ''}`;
      const r = moveRatings[ply];
      cell.innerHTML = `<span>${sanHistory[ply]}</span>${r ? getRatingBadgeSvg(r.label, 20) : ''}`;
      cell.onclick = () => jumpTo(ply + 1);
      row.appendChild(cell);
    }
    movesBox.appendChild(row);
  }
  movesBox.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
}

function render() {
  boardEl.innerHTML = '';
  const legal = board.getLegalMoves();
  const activeIdx = dragFrom !== null ? dragFrom : selectedIdx;
  const legalFrom = activeIdx !== null ? legal.filter((m) => m.from === activeIdx) : [];
  const lastMove = viewPly > 0 ? history[viewPly - 1] : null;
  const lastRating = viewPly > 0 ? moveRatings[viewPly - 1] : null;
  const inCheck = board.isInCheck(board.turn);
  const kingIdx = inCheck ? board.findKing(board.turn) : -1;

  plyTxt.textContent = viewPly < history.length ? `${viewPly}/${history.length}` : `${history.length}`;
  if (!legal.length) {
    statusTxt.textContent = inCheck ? `Checkmate · ${board.turn === 'w' ? 'Black' : 'White'} wins` : 'Stalemate · Draw';
    statusRow.className = 'status-row alert';
  } else if (inCheck) {
    statusTxt.textContent = `${board.turn === 'w' ? 'White' : 'Black'} in check`;
    statusRow.className = 'status-row alert';
  } else {
    statusTxt.textContent = botThinking ? `${BOT_NAMES[botSkill]} thinking...` : `${board.turn === 'w' ? 'White' : 'Black'} to move`;
    statusRow.className = 'status-row';
  }

  for (let v = 0; v < 64; v++) {
    const r = flipped ? 7 - Math.floor(v / 8) : Math.floor(v / 8);
    const c = flipped ? 7 - (v % 8) : v % 8;
    const idx = r * 8 + c;
    const sq = document.createElement('div');
    sq.className = `sq ${(r + c) % 2 === 0 ? 'light' : 'dark'}`;
    sq.dataset.idx = String(idx);
    if (idx === activeIdx) sq.classList.add('selected');
    if (lastMove && idx === lastMove.from) sq.classList.add('last-from');
    if (lastMove && idx === lastMove.to) sq.classList.add('last-to');
    if (idx === kingIdx) sq.classList.add('in-check');
    if (idx === dragHover) sq.classList.add('drop-hover');
    if (userMarks.has(idx)) sq.classList.add('user-mark');

    if (v % 8 === 0) sq.insertAdjacentHTML('beforeend', `<span class="coord-r">${8 - r}</span>`);
    if (v >= 56) sq.insertAdjacentHTML('beforeend', `<span class="coord-f">${String.fromCharCode(97 + c)}</span>`);

    const p = board.squares[idx];
    if (p) {
      const h = document.createElement('div');
      h.className = `piece-svg${dragFrom === idx ? ' dragging' : ''}`;
      h.innerHTML = getPieceSvg(p.color, p.type);
      sq.appendChild(h);
    }
    if (lastMove && lastRating && idx === lastMove.to) {
      const pin = document.createElement('div');
      pin.className = 'board-pin';
      pin.innerHTML = getRatingBadgeSvg(lastRating.label, 32);
      sq.appendChild(pin);
    }
    if (legalFrom.some((m) => m.to === idx)) {
      const hint = document.createElement('div');
      hint.className = p ? 'hint-ring' : 'hint-dot';
      sq.appendChild(hint);
    }
    sq.addEventListener('pointerdown', (e) => onSqDown(e, idx));
    boardEl.appendChild(sq);
  }
  updateStrips(board);
  updateCoach();
  renderMoves();
  renderGraph();
  drawEngineArrows(latestPv);
  drawUserArrows();
}

function openPromo(moves) {
  pendingPromos = moves;
  const box = $('promoBox'); box.innerHTML = '';
  for (const m of moves) {
    const btn = document.createElement('button'); btn.className = 'promo-btn';
    btn.innerHTML = getPieceSvg(board.turn, m.promotion);
    btn.onclick = () => { $('promoBg').classList.remove('open'); pendingPromos = null; commitMove(m); };
    box.appendChild(btn);
  }
  $('promoBg').classList.add('open');
}

function commitMove(move, external = false) {
  if (!external && activeRoom && board.turn !== myRoomColor) return;
  if (!external && botOn && board.turn === botColor) return;
  if (viewPly < history.length) {
    history = history.slice(0, viewPly); sanHistory = sanHistory.slice(0, viewPly);
    moveRatings = moveRatings.slice(0, viewPly); evalTimeline = evalTimeline.slice(0, viewPly + 1);
  }
  const plyBefore = history.length;
  const isCap = Boolean(board.squares[move.to]) || Boolean(move.isEnPassant);
  const san = moveToSan(board, move);
  board.applyMove(move);
  history.push(move); sanHistory.push(san); viewPly = history.length;
  moveRatings = []; reviewBar.classList.remove('open');
  selectedIdx = null; userMarks.clear(); userArrows = [];

  if (board.isInCheck(board.turn)) { playSfx('check', soundOn); checkShake(); }
  else if (isCap) playSfx('capture', soundOn);
  else playSfx('move', soundOn);

  if (!external && activeRoom) {
    fetch(`/api/rooms/${activeRoom}/move`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uci: moveToUci(move), expectedPly: plyBefore }),
    });
  }

  render();
  if (isEngineVisible()) triggerLive();

  if (!board.getLegalMoves().length) {
    analysisUnlocked = true;
    syncEngineVisibility();
    runReview();
  } else if (botOn && board.turn === botColor) {
    requestBotMove();
  }
}

function tryMove(from, to) {
  const m = board.getLegalMoves().filter((x) => x.from === from && x.to === to);
  if (m.length === 1) { commitMove(m[0]); return true; }
  if (m.length > 1) { openPromo(m); return true; }
  return false;
}

boardWrap.addEventListener('contextmenu', (e) => e.preventDefault());
function onSqDown(e, idx) {
  if (pendingPromos) return;
  if (e.button === 2) { e.preventDefault(); rightFrom = idx; return; }
  if (userMarks.size || userArrows.length) { userMarks.clear(); userArrows = []; }
  if (activeRoom && board.turn !== myRoomColor) return;
  if (botOn && board.turn === botColor) return;

  const p = board.squares[idx];
  if (selectedIdx !== null && selectedIdx !== idx && tryMove(selectedIdx, idx)) return;
  if (!p || p.color !== board.turn) { selectedIdx = null; render(); return; }

  e.preventDefault();
  dragFrom = idx; selectedIdx = idx; didDrag = false;
  const s = boardWrap.clientWidth / 8;
  dragGhost = document.createElement('div'); dragGhost.className = 'drag-ghost';
  dragGhost.style.width = `${s * 1.04}px`; dragGhost.style.height = `${s * 1.04}px`;
  dragGhost.innerHTML = getPieceSvg(p.color, p.type);
  dragGhost.style.left = `${e.clientX}px`; dragGhost.style.top = `${e.clientY}px`;
  document.body.appendChild(dragGhost);
  render();
}

window.addEventListener('pointermove', (e) => {
  if (dragFrom === null || !dragGhost) return;
  didDrag = true;
  dragGhost.style.left = `${e.clientX}px`; dragGhost.style.top = `${e.clientY}px`;
  const sq = document.elementFromPoint(e.clientX, e.clientY)?.closest('.sq');
  const nh = sq ? Number(sq.dataset.idx) : null;
  if (nh !== dragHover) {
    dragHover = nh;
    document.querySelectorAll('.sq.drop-hover').forEach((n) => n.classList.remove('drop-hover'));
    if (sq) sq.classList.add('drop-hover');
  }
});

window.addEventListener('pointerup', (e) => {
  if (rightFrom !== null && e.button === 2) {
    const o = rightFrom; rightFrom = null;
    const sq = document.elementFromPoint(e.clientX, e.clientY)?.closest('.sq');
    const t = sq ? Number(sq.dataset.idx) : null;
    if (t !== null) {
      if (t === o) { userMarks.has(o) ? userMarks.delete(o) : userMarks.add(o); }
      else {
        const i = userArrows.findIndex((a) => a.from === o && a.to === t);
        if (i >= 0) userArrows.splice(i, 1); else userArrows.push({ from: o, to: t });
      }
      render();
    }
    return;
  }
  if (dragFrom === null) return;
  const o = dragFrom;
  const sq = document.elementFromPoint(e.clientX, e.clientY)?.closest('.sq');
  const t = sq ? Number(sq.dataset.idx) : null;
  if (dragGhost) { dragGhost.remove(); dragGhost = null; }
  dragFrom = null; dragHover = null;
  if (t !== null && t !== o) { if (!tryMove(o, t)) { selectedIdx = null; render(); } }
  else { if (didDrag) selectedIdx = null; render(); }
});

function jumpTo(ply) {
  viewPly = Math.max(0, Math.min(history.length, ply));
  board = boardAt(viewPly);
  selectedIdx = null;
  render();
  if (isEngineVisible()) triggerLive();
}

// --- Stockfish Workers ---
function sfWorker() {
  const b = new Blob([`importScripts('https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js');`], { type: 'application/javascript' });
  return new Worker(URL.createObjectURL(b));
}

let liveWorker = null, liveReady = false;
function initLive() {
  liveWorker = sfWorker();
  liveWorker.addEventListener('message', (e) => {
    const l = String(e.data || '');
    if (l.includes('uciok')) { liveWorker.postMessage('setoption name MultiPV value 3'); liveReady = true; if (isEngineVisible()) triggerLive(); return; }
    if (!isEngineVisible()) return;
    if (l.startsWith('info ') && l.includes(' multipv ') && l.includes(' pv ')) {
      const dm = l.match(/depth (\d+)/), mm = l.match(/multipv (\d+)/);
      const cp = l.match(/score cp (-?\d+)/), mt = l.match(/score mate (-?\d+)/);
      const pv = l.match(/ pv ([a-h][1-8][a-h][1-8][qrbn]?)/);
      if (!mm || !pv) return;
      const sign = board.turn === 'w' ? 1 : -1;
      let whiteCp = 0, mateIn = null;
      if (mt) { mateIn = Number(mt[1]) * sign; whiteCp = mateIn > 0 ? 10000 : -10000; }
      else if (cp) whiteCp = Number(cp[1]) * sign;
      latestPv[Number(mm[1]) - 1] = { uci: pv[1], san: uciToSanOnBoard(board, pv[1]), whiteCp, mateIn };
      renderPvSlots(latestPv, dm ? Number(dm[1]) : 0);
    }
  });
  liveWorker.postMessage('uci');
}

function triggerLive() {
  if (!isEngineVisible() || !liveReady || !liveWorker) return;
  liveWorker.postMessage('stop');
  latestPv = [];
  if (!board.getLegalMoves().length) {
    const s = board.turn === 'w' ? 1 : -1;
    const term = board.isInCheck(board.turn) ? -10000 * s : 0;
    updateEvalBar(term, board.isInCheck(board.turn) ? -s : null);
    renderPvSlots([], 0);
    return;
  }
  const uci = history.slice(0, viewPly).map(moveToUci);
  liveWorker.postMessage(uci.length ? `position startpos moves ${uci.join(' ')}` : 'position startpos');
  liveWorker.postMessage('go depth 12');
}

// --- Bot (Casual / Club / Master / Enigma) ---
let botW = null, botReady = false;
function getBotW() {
  return new Promise((res) => {
    if (botW && botReady) return res(botW);
    botW = sfWorker();
    const h = (e) => { if (String(e.data).includes('uciok')) { botW.removeEventListener('message', h); botReady = true; res(botW); } };
    botW.addEventListener('message', h);
    botW.postMessage('uci');
  });
}

async function requestBotMove() {
  if (!botOn || board.turn !== botColor || !board.getLegalMoves().length) return;
  botThinking = true; render();
  const w = await getBotW(), uci = history.map(moveToUci);
  const h = (e) => {
    const l = String(e.data || '');
    if (l.startsWith('bestmove ')) {
      w.removeEventListener('message', h); botThinking = false;
      const m = board.getLegalMoves().find((x) => moveToUci(x) === l.split(' ')[1]);
      if (m && botOn) commitMove(m, true); else render();
    }
  };
  w.addEventListener('message', h);
  w.postMessage(`setoption name Skill Level value ${botSkill}`);
  w.postMessage(uci.length ? `position startpos moves ${uci.join(' ')}` : 'position startpos');
  w.postMessage(`go movetime ${botSkill >= 20 ? 900 : 400}`);
}

function startBot(humanColor) {
  activeRoom = null; botOn = true;
  botColor = humanColor === 'w' ? 'b' : 'w';
  botSkill = Number($('botLevel').value);
  flipped = humanColor === 'b';
  $('stopBotBtn').style.display = 'block';
  closeDrawer();
  resetGame();
  updateModeTag();
  toast(`Match vs ${BOT_NAMES[botSkill]}`);
  if (botColor === 'w') requestBotMove();
}
$('botWhiteBtn').onclick = () => startBot('w');
$('botBlackBtn').onclick = () => startBot('b');
$('stopBotBtn').onclick = () => { botOn = false; botThinking = false; $('stopBotBtn').style.display = 'none'; updateModeTag(); render(); };

// --- Full Game Review ---
const cpToWin = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);
function classify(drop, played, best, bCp, aCp, isW) {
  const sw = isW ? aCp - bCp : bCp - aCp;
  if (played === best && sw >= 170) return 'Brilliant';
  if (played === best && drop <= 0.5 && Math.abs(aCp) >= 150) return 'Great';
  if (played === best || drop <= 1.2) return 'Best';
  if (drop <= 3.5) return 'Excellent';
  if (drop <= 7.0) return 'Good';
  if (drop <= 13.0) return 'Inaccuracy';
  if (drop <= 22.0) return 'Mistake';
  return 'Blunder';
}

function evalOnce(w, uci, depth = 10) {
  return new Promise((res) => {
    let sc = 0, bm = '', done = false;
    const end = () => { if (done) return; done = true; clearTimeout(t); w.removeEventListener('message', h); res({ score: sc, bestMove: bm }); };
    const h = (e) => {
      const l = String(e.data || '');
      if (l.startsWith('info ') && l.includes(' score ')) {
        const cp = l.match(/score cp (-?\d+)/), mt = l.match(/score mate (-?\d+)/);
        if (cp) sc = Number(cp[1]); else if (mt) sc = Number(mt[1]) > 0 ? 10000 : -10000;
      }
      if (l.startsWith('bestmove ')) { bm = l.split(' ')[1] || ''; end(); }
    };
    const t = setTimeout(() => { w.postMessage('stop'); end(); }, 3500);
    w.addEventListener('message', h);
    w.postMessage(uci.length ? `position startpos moves ${uci.join(' ')}` : 'position startpos');
    w.postMessage(`go depth ${depth}`);
  });
}

let revW = null;
async function runReview() {
  if (!history.length) return toast('Play or import a game first.');
  analysisUnlocked = true;
  syncEngineVisibility();
  if (revW) { revW.terminate(); revW = null; }
  analyzeBtn.disabled = true; analyzeBtn.textContent = 'Reviewing...';
  reviewBar.classList.add('open');
  reviewBar.innerHTML = '<div style="font-size:12px;color:var(--muted);">Loading Stockfish...</div>';

  try {
    revW = sfWorker();
    await new Promise((r) => {
      const f = (e) => { if (String(e.data).includes('uciok')) { revW.removeEventListener('message', f); r(); } };
      revW.addEventListener('message', f); revW.postMessage('uci');
    });

    const uciList = history.map(moveToUci), evals = [];
    for (let i = 0; i <= uciList.length; i++) {
      reviewBar.innerHTML = `<div style="font-size:12px;color:var(--accent);">Analyzing move ${i} / ${uciList.length}...</div>`;
      const s = i % 2 === 0 ? 1 : -1, pb = boardAt(i);
      if (!pb.getLegalMoves().length) {
        const term = pb.isInCheck(pb.turn) ? -10000 * s : 0;
        evals.push({ whiteCp: term, bestMove: '', bestSan: '' });
        evalTimeline[i] = term; continue;
      }
      const res = await evalOnce(revW, uciList.slice(0, i), 10);
      const wCp = res.score * s;
      evals.push({ whiteCp: wCp, bestMove: res.bestMove, bestSan: uciToSanOnBoard(pb, res.bestMove) });
      evalTimeline[i] = wCp;
      if (i % 4 === 0) renderGraph();
    }

    moveRatings = [];
    let wS = 0, wN = 0, bS = 0, bN = 0;
    const cnt = { Brilliant: 0, Great: 0, Best: 0, Excellent: 0, Good: 0, Inaccuracy: 0, Mistake: 0, Blunder: 0 };
    for (let i = 0; i < uciList.length; i++) {
      const isW = i % 2 === 0, bCp = evals[i].whiteCp, aCp = evals[i + 1].whiteCp;
      const drop = Math.max(0, (isW ? cpToWin(bCp) : 100 - cpToWin(bCp)) - (isW ? cpToWin(aCp) : 100 - cpToWin(aCp)));
      const label = classify(drop, uciList[i], evals[i].bestMove, bCp, aCp, isW);
      cnt[label]++;
      moveRatings.push({ label, winDrop: drop, bestUci: evals[i].bestMove, bestSan: evals[i].bestSan, afterCp: aCp });
      const acc = Math.min(100, Math.max(0, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669));
      if (isW) { wS += acc; wN++; } else { bS += acc; bN++; }
    }
    const chips = Object.entries(cnt).filter(([, v]) => v > 0).map(([k, v]) => `<span class="tchip">${getRatingBadgeSvg(k, 17)}${v}</span>`).join('');
    reviewBar.innerHTML = `<div class="acc-row"><span>White <b>${wN ? (wS / wN).toFixed(1) : 100}%</b></span><span>Black <b>${bN ? (bS / bN).toFixed(1) : 100}%</b></span></div><div class="tally">${chips}</div>`;
    render();
    toast('Game review complete');
  } catch (err) {
    reviewBar.innerHTML = `<div style="font-size:12px;color:#f59c9c;">${err.message}</div>`;
  } finally {
    if (revW) { revW.terminate(); revW = null; }
    analyzeBtn.disabled = false; analyzeBtn.textContent = 'Review Game (Stockfish)';
  }
}

// --- Drawer Navigation ---
function openDrawer(tabId, title) {
  document.querySelectorAll('.drawer-tab').forEach((t) => t.style.display = 'none');
  $(tabId).style.display = 'block';
  $('drawerTitle').textContent = title;
  $('drawerBg').classList.add('open');
  if (tabId === 'tabVault') refreshVault();
}
function closeDrawer() { $('drawerBg').classList.remove('open'); }
$('drawerBg').addEventListener('click', (e) => { if (e.target === $('drawerBg')) closeDrawer(); });
$('closeDrawerBtn').onclick = closeDrawer;
$('openPlayBtn').onclick = () => openDrawer('tabPlay', 'Play');
$('openImportBtn').onclick = () => openDrawer('tabImport', 'Import & Export');
$('openVaultBtn').onclick = () => openDrawer('tabVault', 'Saved Games');
$('openOptsBtn').onclick = () => openDrawer('tabOpts', 'Options');

// --- PGN, Chess.com, Auth Vault, Friend Rooms ---
function loadPgn(pgn, autoReview = true) {
  const toks = pgn.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/\d+\.+/g, ' ').replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ').trim().split(/\s+/).filter(Boolean);
  const tmp = new ChessBoard(), parsed = [], sans = [];
  for (const t of toks) { const m = sanToLegalMove(tmp, t); if (!m) break; sans.push(moveToSan(tmp, m)); tmp.applyMove(m); parsed.push(m); }
  if (!parsed.length) return toast('No legal moves found in PGN.');
  botOn = false; activeRoom = null;
  board = tmp; history = parsed; sanHistory = sans; viewPly = history.length;
  moveRatings = []; evalTimeline = Array(history.length + 1).fill(0); selectedIdx = null;
  analysisUnlocked = true;
  closeDrawer(); updateModeTag(); syncEngineVisibility(); render();
  if (autoReview) runReview();
}

async function refreshVault() {
  const list = $('vaultList');
  if (!currentUser) { list.innerHTML = '<div style="font-size:12px;color:var(--muted);">Sign in at the top right to save games.</div>'; return; }
  const d = await (await fetch(`/api/games?user=${encodeURIComponent(currentUser)}`)).json();
  const games = d.games || [];
  if (!games.length) { list.innerHTML = '<div style="font-size:12px;color:var(--muted);">No saved games yet.</div>'; return; }
  list.innerHTML = '';
  for (const g of games) {
    const it = document.createElement('div'); it.className = 'd-item';
    it.innerHTML = `<div class="d-meta"><div class="d-name">${g.title}</div><div class="d-sub">${new Date(g.savedAt).toLocaleDateString()}</div></div>`;
    const g2 = document.createElement('div'); g2.style.display = 'flex'; g2.style.gap = '4px';
    const b1 = document.createElement('button'); b1.className = 'btn'; b1.style.padding = '4px 8px'; b1.textContent = 'Open';
    b1.onclick = () => loadPgn(g.moves.join(' '), true);
    const b2 = document.createElement('button'); b2.className = 'btn subtle'; b2.style.padding = '4px 7px'; b2.textContent = '×';
    b2.onclick = async () => { await fetch(`/api/games/${g.id}?user=${encodeURIComponent(currentUser)}`, { method: 'DELETE' }); refreshVault(); };
    g2.append(b1, b2); it.appendChild(g2); list.appendChild(it);
  }
}

function syncAuth() {
  $('authBox').style.display = currentUser ? 'none' : 'flex';
  $('userPill').classList.toggle('show', Boolean(currentUser));
  if (currentUser) { $('userName').textContent = currentUser; $('userDot').textContent = currentUser[0] || 'U'; }
  updateStrips(board);
}
function doLogin() {
  const v = $('userInput').value.trim(); if (!v) return toast('Enter a username.');
  currentUser = v; localStorage.setItem('kadence_user', currentUser);
  syncAuth(); toast(`Signed in as ${currentUser}`);
}
async function saveGame() {
  if (!currentUser) { $('userInput').focus(); return toast('Sign in first.'); }
  if (!history.length) return toast('No moves to save.');
  const r = await fetch('/api/games', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user: currentUser, title: `${currentUser} (${Math.ceil(history.length / 2)}m)`, result: statusTxt.textContent, moves: history.map(moveToUci) }),
  });
  if (r.ok) { toast('Game saved'); refreshVault(); }
}

$('loginBtn').onclick = doLogin;
$('userInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });
$('logoutBtn').onclick = () => { currentUser = ''; localStorage.removeItem('kadence_user'); syncAuth(); toast('Signed out'); };
$('quickSaveBtn').onclick = saveGame;
$('saveVaultBtn').onclick = saveGame;

function enterRoom(code, color) {
  botOn = false; activeRoom = code; myRoomColor = color; flipped = color === 'b';
  analysisUnlocked = false;
  updateModeTag(); syncEngineVisibility();
  const url = `${location.origin}/?room=${code}`;
  $('roomInfo').innerHTML = `Code: <b style="color:var(--text)">${code}</b><br/>Link: <span style="color:var(--accent)">${url}</span>`;
  navigator.clipboard?.writeText(url).catch(() => {});
  toast(`Room ${code} · Invite link copied`);
  if (roomTimer) clearInterval(roomTimer);
  roomTimer = setInterval(async () => {
    if (!activeRoom) return;
    const r = await fetch(`/api/rooms/${activeRoom}`); if (!r.ok) return;
    const d = await r.json();
    if (d.moves.length > history.length) {
      const tmp = new ChessBoard(), sy = [], sa = [];
      for (const u of d.moves) { const m = tmp.getLegalMoves().find((x) => moveToUci(x) === u); if (m) { sa.push(moveToSan(tmp, m)); tmp.applyMove(m); sy.push(m); } }
      board = tmp; history = sy; sanHistory = sa; viewPly = history.length;
      if (board.isInCheck(board.turn)) { playSfx('check', soundOn); checkShake(); } else playSfx('move', soundOn);
      render();
      if (!board.getLegalMoves().length) { analysisUnlocked = true; syncEngineVisibility(); runReview(); }
      else if (isEngineVisible()) triggerLive();
    }
  }, 1100);
  render();
}

$('roomWBtn').onclick = async () => { const d = await (await fetch('/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: currentUser || 'Host', color: 'w' }) })).json(); enterRoom(d.code, 'w'); };
$('roomBBtn').onclick = async () => { const d = await (await fetch('/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: currentUser || 'Host', color: 'b' }) })).json(); enterRoom(d.code, 'b'); };
$('joinBtn').onclick = async () => {
  const c = $('joinCode').value.trim().toUpperCase(); if (!c) return;
  const r = await fetch(`/api/rooms/${c}`); if (!r.ok) return toast('Room not found');
  const d = await r.json(); enterRoom(d.code, d.hostColor === 'w' ? 'b' : 'w'); closeDrawer();
};

$('loadPgnBtn').onclick = () => loadPgn($('pgnText').value, true);
$('demoBtn').onclick = () => loadPgn(DEMO_GAME_UCI.join(' '), true);
$('copyPgnBtn').onclick = () => {
  if (!sanHistory.length) return toast('No moves to copy.');
  let p = ''; for (let i = 0; i < sanHistory.length; i += 2) p += `${i / 2 + 1}. ${sanHistory[i]}${sanHistory[i + 1] ? ' ' + sanHistory[i + 1] : ''} `;
  navigator.clipboard?.writeText(p.trim()); toast('PGN copied');
};

$('ccBtn').onclick = async () => {
  const u = $('ccUser').value.trim(); if (!u) return;
  const list = $('ccList'); list.innerHTML = '<div style="font-size:12px;color:var(--muted);">Fetching...</div>';
  const r = await fetch(`/api/chesscom/${encodeURIComponent(u)}`);
  const d = await r.json();
  if (!r.ok || !d.games?.length) { list.innerHTML = `<div style="font-size:12px;color:#f59c9c;">${d.error || 'No recent games found.'}</div>`; return; }
  list.innerHTML = '';
  for (const g of d.games) {
    const it = document.createElement('div'); it.className = 'd-item';
    it.innerHTML = `<div class="d-meta"><div class="d-name">${g.white} (${g.whiteRating}) vs ${g.black} (${g.blackRating})</div><div class="d-sub">${g.timeClass.toUpperCase()}</div></div>`;
    const b = document.createElement('button'); b.className = 'btn'; b.style.padding = '4px 8px'; b.textContent = 'Review';
    b.onclick = () => loadPgn(g.pgn, true);
    it.appendChild(b); list.appendChild(it);
  }
};

// --- Controls, Options & Real Theater Mode ---
function stopAuto() { if (autoTimer) { clearInterval(autoTimer); autoTimer = null; } $('playBtn').textContent = 'Play'; }
function toggleAuto() {
  if (autoTimer) return stopAuto();
  if (!history.length) return;
  if (viewPly >= history.length) jumpTo(0);
  $('playBtn').textContent = 'Pause';
  autoTimer = setInterval(() => { if (viewPly >= history.length) return stopAuto(); jumpTo(viewPly + 1); }, 850);
}
function resetGame() {
  stopAuto(); board = new ChessBoard(); history = []; sanHistory = []; viewPly = 0;
  moveRatings = []; evalTimeline = [0]; latestPv = []; selectedIdx = null;
  userMarks.clear(); userArrows = []; reviewBar.classList.remove('open');
  analysisUnlocked = false;
  syncEngineVisibility(); render();
}

function setTheater(on) {
  document.body.classList.toggle('theater', on);
  if (!on) { document.body.classList.remove('zen'); $('zenBtn').textContent = 'Hide Panel'; }
  $('theaterBtn').classList.toggle('active', on);
  requestAnimationFrame(fitBoard);
}

$('theaterBtn').onclick = () => setTheater(!document.body.classList.contains('theater'));
$('exitTheaterBtn').onclick = () => setTheater(false);
$('zenBtn').onclick = () => {
  const z = document.body.classList.toggle('zen');
  $('zenBtn').textContent = z ? 'Show Panel' : 'Hide Panel';
  requestAnimationFrame(fitBoard);
};

$('optLiveEngine').onchange = (e) => { engineAlwaysOn = e.target.checked; syncEngineVisibility(); };
$('optSound').onchange = (e) => { soundOn = e.target.checked; };
const savedTheme = localStorage.getItem('kadence_theme') || 'walnut';
document.body.dataset.theme = savedTheme;
$('themeSelect').value = savedTheme;
$('themeSelect').onchange = (e) => {
  document.body.dataset.theme = e.target.value;
  localStorage.setItem('kadence_theme', e.target.value);
};
$('analyzeBtn').onclick = runReview;
$('flipBtn').onclick = () => { flipped = !flipped; render(); };
$('newBtn').onclick = () => { activeRoom = null; updateModeTag(); resetGame(); };
$('undoBtn').onclick = () => {
  if (!history.length) return;
  stopAuto(); history.pop(); sanHistory.pop();
  if (botOn && board.turn !== botColor && history.length) { history.pop(); sanHistory.pop(); }
  viewPly = history.length; moveRatings = []; evalTimeline = evalTimeline.slice(0, history.length + 1);
  reviewBar.classList.remove('open'); board = boardAt(viewPly); render();
  if (isEngineVisible()) triggerLive();
};
$('firstBtn').onclick = () => { stopAuto(); jumpTo(0); };
$('prevBtn').onclick = () => { stopAuto(); jumpTo(viewPly - 1); };
$('nextBtn').onclick = () => { stopAuto(); jumpTo(viewPly + 1); };
$('lastBtn').onclick = () => { stopAuto(); jumpTo(history.length); };
$('playBtn').onclick = toggleAuto;

window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  if (e.key === 'Escape') closeDrawer();
  else if (e.key === 'ArrowLeft') { stopAuto(); jumpTo(viewPly - 1); }
  else if (e.key === 'ArrowRight') { stopAuto(); jumpTo(viewPly + 1); }
  else if (e.key === 'ArrowUp') { stopAuto(); jumpTo(0); }
  else if (e.key === 'ArrowDown') { stopAuto(); jumpTo(history.length); }
  else if (e.key.toLowerCase() === 't') setTheater(!document.body.classList.contains('theater'));
  else if (e.key.toLowerCase() === 'f') { flipped = !flipped; render(); }
  else if (e.code === 'Space') { e.preventDefault(); toggleAuto(); }
});

// Boot
syncAuth();
syncEngineVisibility();
render();
initLive();

const params = new URLSearchParams(window.location.search);
if (params.get('sim') === '1') loadPgn(DEMO_GAME_UCI.join(' '), true);
if (params.get('room')) {
  fetch(`/api/rooms/${params.get('room').toUpperCase()}`).then((r) => r.ok ? r.json() : null).then((d) => {
    if (d) enterRoom(d.code, d.hostColor === 'w' ? 'b' : 'w');
  });
}


