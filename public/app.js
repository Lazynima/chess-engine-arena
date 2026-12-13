import { ChessBoard } from '/src/board.mjs';
import {
  RATING_META, getRatingBadgeSvg, getRatingBadgeInnerSvg, OPENING_BOOK,
  getCoachAvatarSvg, getPieceSvg, moveToUci, moveToSan, uciToSanOnBoard,
  sanToLegalMove, computeGameInsights, playSfx, DEMO_GAME_UCI,
} from '/public/ui-helpers.js?v=12';
const PVAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const BOT_NAMES = { 0: 'Casual', 5: 'Club', 12: 'Master', 20: 'Enigma' };
const STAT_ORDER = ['Brilliant', 'Great', 'Best', 'Inaccuracy', 'Mistake', 'Miss', 'Blunder'];
const ENGINE_META = {
  sf19:    { label: 'Stockfish 19 NNUE', short: 'SF 19', url: '/api/engines/sf19/stockfish-19-lite-single.js', module: false },
  sf10:    { label: 'Stockfish 10 Classic', short: 'SF 10', url: '/api/engines/sf10/stockfish.js', module: false },
  kadence: { label: 'Kadence Native', short: 'Kadence', url: '/public/kadence-engine.js', module: true },
};

let board = new ChessBoard();
let flipped = false, selectedIdx = null, viewPly = 0;
let history = [], sanHistory = [], evalTimeline = [0], moveRatings = [];
let pendingPromos = null, latestPv = [], autoTimer = null;
let keyMoments = [], keyMomentCursor = 0;
let gamePlayers = { white: 'White', black: 'Black' };
let lastReviewSummary = null;

let selectedEngine = localStorage.getItem('kadence_engine') || 'sf19';
if (!(selectedEngine in ENGINE_META)) selectedEngine = 'sf19';
let targetDepth = Number(localStorage.getItem('kadence_depth')) || 14;

let engineAlwaysOn = false, analysisUnlocked = false, soundOn = true;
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
const movesBox = $('movesBox'), stripMoves = $('stripMoves');
const reportGraph = $('reportGraph'), reportGraphTip = $('reportGraphTip');

const isEngineVisible = () => engineAlwaysOn || analysisUnlocked;
const cpToWin = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);

let toastTimer = null;
function toast(msg) {
  const el = $('toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
}

function updateEngineBadge() {
  const m = ENGINE_META[selectedEngine];
  if ($('repEnginePill')) $('repEnginePill').textContent = `${m.short} · D${targetDepth}`;
}

// --- Tabs ---
function switchTab(name) {
  const map = { report: ['tabBtnReport', 'paneReport'], analysis: ['tabBtnAnalysis', 'paneAnalysis'], insights: ['tabBtnInsights', 'paneInsights'] };
  for (const [k, [btnId, paneId]] of Object.entries(map)) {
    $(btnId).classList.toggle('active', k === name);
    $(paneId).classList.toggle('active', k === name);
  }
}
$('tabBtnReport').onclick = () => switchTab('report');
$('tabBtnAnalysis').onclick = () => switchTab('analysis');
$('tabBtnInsights').onclick = () => switchTab('insights');

// --- Dynamic Board Sizing ---
function fitBoard() {
  const rect = boardStage.getBoundingClientRect();
  const barW = isEngineVisible() ? 32 : 0;
  const size = Math.max(240, Math.min(Math.floor(rect.height), Math.floor(rect.width - barW)));
  boardWrap.style.width = `${size}px`;
  boardWrap.style.height = `${size}px`;
  evalBar.style.height = `${size}px`;
  const totalW = size + barW;
  $('boardHeader').style.width = `${totalW}px`;
  $('moveStripBar').style.width = `${totalW}px`;
}
new ResizeObserver(fitBoard).observe(boardStage);
window.addEventListener('resize', fitBoard);

function syncEngineVisibility() {
  const show = isEngineVisible();
  evalBar.classList.toggle('hidden', !show);
  engineWrap.classList.toggle('hidden', !show);
  if (!show) { liveAccept = false; liveWorker?.postMessage('stop'); arrowLayer.innerHTML = ''; latestPv = []; }
  else triggerLive();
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

function resolvePlayerNames() {
  const botLbl = BOT_NAMES[botSkill] || 'Engine';
  const w = gamePlayers.white !== 'White' ? gamePlayers.white : (botOn && botColor === 'w' ? botLbl : (currentUser || 'White'));
  const b = gamePlayers.black !== 'Black' ? gamePlayers.black : (botOn && botColor === 'b' ? botLbl : 'Black');
  return { w, b };
}

function updatePlayerHeader(b) {
  let wm = 0, bm = 0;
  for (const sq of b.squares) {
    if (!sq || sq.type === 'k') continue;
    if (sq.color === 'w') wm += PVAL[sq.type]; else bm += PVAL[sq.type];
  }
  const diff = wm - bm;
  const { w, b: bl } = resolvePlayerNames();
  $('whiteName').textContent = w; $('whiteAv').textContent = w[0] || 'W';
  $('blackName').textContent = bl; $('blackAv').textContent = bl[0] || 'B';
  $('whiteCap').textContent = diff > 0 ? `+${diff}` : '';
  $('blackCap').textContent = diff < 0 ? `+${-diff}` : '';
  $('whitePill').classList.toggle('active', b.turn === 'w');
  $('blackPill').classList.toggle('active', b.turn === 'b');
  $('repWName').textContent = w; $('repWAv').textContent = w[0] || 'W';
  $('repBName').textContent = bl; $('repBAv').textContent = bl[0] || 'B';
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
  const cols = ['#38bdf8', '#eab308', '#a78bfa'], ws = [14, 10, 8], ops = [0.86, 0.72, 0.56];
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
  let svg = `<defs><marker id="ua" markerWidth="4" markerHeight="4" refX="2.4" refY="2" orient="auto"><polygon points="0 0, 4 2, 0 4" fill="#e04f4f"/></marker></defs>`;
  for (const a of userArrows) {
    const p1 = sqCenter(a.from), p2 = sqCenter(a.to);
    const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy) || 1;
    svg += `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x - (dx / len) * 23}" y2="${p2.y - (dy / len) * 23}" stroke="#e04f4f" stroke-width="13" stroke-linecap="round" opacity="0.82" marker-end="url(#ua)"/>`;
  }
  userArrowLayer.innerHTML = svg;
}

function renderPvSlots(lines, depth) {
  $('engineDepth').textContent = depth ? `${ENGINE_META[selectedEngine].short} · D${depth}/${targetDepth}` : `${ENGINE_META[selectedEngine].short} · Ready`;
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
    let gap = 'Best', gCls = 'best';
    if (i > 0 && top) {
      if (top.mateIn !== null && l.mateIn === null) { gap = 'Miss M'; gCls = 'bad'; }
      else {
        const d = ((l.whiteCp - top.whiteCp) * sign) / 100;
        gap = `${d >= 0 ? '+' : ''}${d.toFixed(2)}`;
        gCls = Math.abs(d) >= 1.0 ? 'bad' : 'drop';
      }
    }
    el.innerHTML = `<span class="pv-idx">${i + 1}</span><span class="pv-san">${l.san}</span><span class="pv-ev ${p >= 0.15 ? 'w' : ''}">${evTxt}</span><span class="pv-gap ${gCls}">${gap}</span>`;
  }
  if (top) {
    updateEvalBar(top.whiteCp, top.mateIn);
    if (!moveRatings.length) { evalTimeline[viewPly] = top.whiteCp; renderReportGraph(); }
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

function updateMiniCoach() {
  const box = $('coachBox');
  if (viewPly === 0 || !moveRatings[viewPly - 1]) { box.style.display = 'none'; return; }
  const r = moveRatings[viewPly - 1];
  box.style.display = 'flex';
  $('coachIc').innerHTML = getRatingBadgeSvg(r.label, 28);
  $('coachT').textContent = `${sanHistory[viewPly - 1]} · ${RATING_META[r.label].title}`;
  $('coachD').textContent = r.label === 'Book'
    ? 'Standard opening theory.'
    : ['Brilliant', 'Great', 'Best'].includes(r.label)
      ? 'Strongest move in this position.'
      : `Lost ${r.winDrop.toFixed(1)}% win chance · Best was ${r.bestSan || r.bestUci}`;
}

function renderReportGraph() {
  const n = Math.max(2, history.length + 1), W = 360, H = 86, padY = 6, mid = H / 2;
  const coords = [];
  for (let i = 0; i < n; i++) {
    const win = cpToWin(evalTimeline[i] ?? 0);
    coords.push({ x: (i / (n - 1)) * W, y: padY + ((100 - win) / 100) * (H - padY * 2) });
  }
  const poly = coords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const curX = coords[Math.min(viewPly, coords.length - 1)].x;

  let markers = '';
  for (let ply = 1; ply <= history.length; ply++) {
    const r = moveRatings[ply - 1];
    if (!r || !['Blunder', 'Miss', 'Mistake', 'Inaccuracy', 'Brilliant', 'Great'].includes(r.label)) continue;
    const p = coords[ply];
    const scale = (r.label === 'Blunder' || r.label === 'Miss') ? 0.46 : 0.40;
    const rad = 16 * scale;
    const cx = Math.max(rad + 2, Math.min(W - rad - 2, p.x));
    const cy = Math.max(rad + 2, Math.min(H - rad - 2, p.y));
    markers += `<g class="gdot" data-ply="${ply}" transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) scale(${scale}) translate(-16,-16)" style="cursor:pointer;"><title>Move ${Math.ceil(ply / 2)}: ${sanHistory[ply - 1]} (${r.label})</title>${getRatingBadgeInnerSvg(r.label, true)}</g>`;
  }

  reportGraph.innerHTML =
    `<rect x="0" y="0" width="${W}" height="${H}" fill="#2b2b30"/>` +
    `<polygon points="0,${H} ${poly} ${W},${H}" fill="#f1f1f4"/>` +
    `<line x1="0" y1="${mid}" x2="${W}" y2="${mid}" stroke="rgba(128,128,138,0.45)" stroke-width="1"/>` +
    `<polyline points="${poly}" fill="none" stroke="#8f8f99" stroke-width="1.4" stroke-linejoin="round"/>` +
    `<line x1="${curX.toFixed(1)}" y1="0" x2="${curX.toFixed(1)}" y2="${H}" stroke="#eab308" stroke-width="2"/>` +
    markers;

  const curCp = evalTimeline[viewPly] ?? 0;
  const curR = viewPly > 0 ? moveRatings[viewPly - 1] : null;
  const evTxt = Math.abs(curCp) >= 9000 ? (curCp > 0 ? 'Mate (W)' : 'Mate (B)') : `${curCp >= 0 ? '+' : ''}${(curCp / 100).toFixed(2)}`;
  reportGraphTip.textContent = curR ? `${sanHistory[viewPly - 1]} (${curR.label}) · ${evTxt}` : evTxt;
}

reportGraph.addEventListener('click', (e) => {
  if (!history.length) return;
  const dot = e.target.closest('.gdot');
  if (dot) return jumpTo(Number(dot.dataset.ply));
  const r = reportGraph.getBoundingClientRect();
  jumpTo(Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * history.length));
});

function renderEmptyStatTable() {
  $('repStatsBody').innerHTML = STAT_ORDER.map((k) =>
    `<div class="stat-row"><span class="stat-num zero">0</span><span class="stat-mid">${getRatingBadgeSvg(k, 18)}<span>${k}</span></span><span class="stat-num zero">0</span></div>`
  ).join('');
}

function renderHorizontalStrip() {
  stripMoves.innerHTML = '';
  if (!history.length) {
    stripMoves.innerHTML = '<span style="font-size:12px;color:var(--muted);padding:0 6px;">Play a move or import a game...</span>';
    return;
  }
  for (let i = 0; i < history.length; i++) {
    const el = document.createElement('div');
    el.className = `strip-item${viewPly === i + 1 ? ' cur' : ''}`;
    const r = moveRatings[i];
    el.innerHTML = `<span>${sanHistory[i]}</span>${r ? getRatingBadgeSvg(r.label, 16) : ''}`;
    el.onclick = () => jumpTo(i + 1);
    stripMoves.appendChild(el);
  }
  stripMoves.querySelector('.cur')?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
}

function renderMovesSheet() {
  movesBox.innerHTML = '';
  for (let i = 0; i < history.length; i += 2) {
    const row = document.createElement('div'); row.className = 'mrow';
    row.innerHTML = `<span class="mnum">${i / 2 + 1}.</span>`;
    for (const off of [0, 1]) {
      const ply = i + off, cell = document.createElement('div');
      if (!history[ply]) { row.appendChild(cell); continue; }
      cell.className = `mcell${viewPly === ply + 1 ? ' cur' : ''}`;
      const r = moveRatings[ply];
      cell.innerHTML = `<span>${sanHistory[ply]}</span>${r ? getRatingBadgeSvg(r.label, 19) : ''}`;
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

  plyTxt.textContent = viewPly < history.length ? `${viewPly}/${history.length}` : `Ply ${history.length}`;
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
  updatePlayerHeader(board);
  updateMiniCoach();
  renderMovesSheet();
  renderHorizontalStrip();
  renderReportGraph();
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

function getMoveSound(bBefore, move, bAfter) {
  if (!bAfter.getLegalMoves().length) {
    return bAfter.isInCheck(bAfter.turn) ? 'checkmate' : 'draw';
  }
  if (bAfter.isInCheck(bAfter.turn)) return 'check';
  if (move.promotion) return 'promote';
  if (move.isCastle) return 'castle';
  if (Boolean(bBefore.squares[move.to]) || Boolean(move.isEnPassant)) return 'capture';
  return 'move';
}

function getCastleRookSquares(castleCode) {
  if (castleCode === 'K') return [ChessBoard.algebraicToIndex('h1'), ChessBoard.algebraicToIndex('f1')];
  if (castleCode === 'Q') return [ChessBoard.algebraicToIndex('a1'), ChessBoard.algebraicToIndex('d1')];
  if (castleCode === 'k') return [ChessBoard.algebraicToIndex('h8'), ChessBoard.algebraicToIndex('f8')];
  if (castleCode === 'q') return [ChessBoard.algebraicToIndex('a8'), ChessBoard.algebraicToIndex('d8')];
  return null;
}

function slidePieceBetween(srcIdx, destIdx, duration = 165) {
  const destSq = boardEl.querySelector(`.sq[data-idx="${destIdx}"]`);
  const pieceEl = destSq?.querySelector('.piece-svg');
  if (!destSq || !pieceEl) return;

  const sqSize = boardWrap.clientWidth / 8;
  const visRow = (idx) => flipped ? 7 - Math.floor(idx / 8) : Math.floor(idx / 8);
  const visCol = (idx) => flipped ? 7 - (idx % 8) : (idx % 8);
  const dx = (visCol(srcIdx) - visCol(destIdx)) * sqSize;
  const dy = (visRow(srcIdx) - visRow(destIdx)) * sqSize;

  destSq.classList.add('anim-top');
  pieceEl.classList.add('gliding');
  pieceEl.style.transition = 'none';
  pieceEl.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  void pieceEl.offsetWidth;

  pieceEl.style.transition = `transform ${duration}ms cubic-bezier(0.22, 1, 0.36, 1)`;
  pieceEl.style.transform = 'translate3d(0, 0, 0)';
  setTimeout(() => {
    destSq.classList.remove('anim-top');
    pieceEl.classList.remove('gliding');
    pieceEl.style.transition = '';
    pieceEl.style.transform = '';
  }, duration + 30);
}

function animateMoveTransition(move, { reverse = false, capturedPiece = null, capturedSqIdx = null } = {}) {
  const src = reverse ? move.to : move.from;
  const dest = reverse ? move.from : move.to;
  slidePieceBetween(src, dest, reverse ? 145 : 165);

  if (move.isCastle) {
    const rk = getCastleRookSquares(move.isCastle);
    if (rk) slidePieceBetween(reverse ? rk[1] : rk[0], reverse ? rk[0] : rk[1], 175);
  }

  // Briefly fade out captured piece underneath the incoming attacker
  if (!reverse && capturedPiece && capturedSqIdx !== null) {
    const capSq = boardEl.querySelector(`.sq[data-idx="${capturedSqIdx}"]`);
    if (capSq) {
      const ghost = document.createElement('div');
      ghost.className = 'captured-ghost';
      ghost.innerHTML = getPieceSvg(capturedPiece.color, capturedPiece.type);
      capSq.appendChild(ghost);
      void ghost.offsetWidth;
      ghost.style.opacity = '0';
      ghost.style.transform = 'scale(0.84)';
      setTimeout(() => ghost.remove(), 170);
    }
  }
}

function commitMove(move, external = false, viaDrag = false) {
  if (!external && activeRoom && board.turn !== myRoomColor) return;
  if (!external && botOn && board.turn === botColor) return;
  if (viewPly < history.length) {
    history = history.slice(0, viewPly); sanHistory = sanHistory.slice(0, viewPly);
    moveRatings = moveRatings.slice(0, viewPly); evalTimeline = evalTimeline.slice(0, viewPly + 1);
  }
  const plyBefore = history.length;
  const bBefore = board.clone();
  const capSqIdx = move.isEnPassant ? (Math.floor(move.from / 8) * 8 + (move.to % 8)) : move.to;
  const capPiece = bBefore.squares[capSqIdx];
  const san = moveToSan(board, move);

  board.applyMove(move);
  history.push(move); sanHistory.push(san); viewPly = history.length;
  moveRatings = []; lastReviewSummary = null; selectedIdx = null; userMarks.clear(); userArrows = [];

  const sfx = getMoveSound(bBefore, move, board);
  playSfx(sfx, soundOn);
  if (sfx === 'check' || sfx === 'checkmate') checkShake();

  if (!external && activeRoom) {
    fetch(`/api/rooms/${activeRoom}/move`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uci: moveToUci(move), expectedPly: plyBefore }),
    });
  }

  render();
  if (!viaDrag) {
    animateMoveTransition(move, { reverse: false, capturedPiece: capPiece, capturedSqIdx: capPiece ? capSqIdx : null });
  }
  if (isEngineVisible()) triggerLive();

  if (!board.getLegalMoves().length) {
    analysisUnlocked = true;
    syncEngineVisibility();
    runReview();
  } else if (botOn && board.turn === botColor) {
    requestBotMove();
  }
}

function tryMove(from, to, viaDrag = false) {
  const m = board.getLegalMoves().filter((x) => x.from === from && x.to === to);
  if (m.length === 1) { commitMove(m[0], false, viaDrag); return true; }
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
  if (selectedIdx !== null && selectedIdx !== idx && tryMove(selectedIdx, idx, false)) return;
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
  if (t !== null && t !== o) { if (!tryMove(o, t, true)) { selectedIdx = null; render(); } }
  else { if (didDrag) selectedIdx = null; render(); }
});

function jumpTo(ply) {
  const prevPly = viewPly;
  const nextPly = Math.max(0, Math.min(history.length, ply));
  if (nextPly === prevPly) return;

  const bBefore = board.clone();
  viewPly = nextPly;
  board = boardAt(viewPly);
  selectedIdx = null;
  render();

  if (nextPly === prevPly + 1) {
    const move = history[prevPly];
    const capSqIdx = move.isEnPassant ? (Math.floor(move.from / 8) * 8 + (move.to % 8)) : move.to;
    const capPiece = bBefore.squares[capSqIdx];
    animateMoveTransition(move, { reverse: false, capturedPiece: capPiece, capturedSqIdx: capPiece ? capSqIdx : null });
    const sfx = getMoveSound(bBefore, move, board);
    playSfx(sfx, soundOn);
    if (sfx === 'check' || sfx === 'checkmate') checkShake();
  } else if (nextPly === prevPly - 1) {
    const move = history[nextPly];
    animateMoveTransition(move, { reverse: true });
    playSfx('move', soundOn);
  } else if (nextPly > 0) {
    const prevBoard = boardAt(nextPly - 1);
    const move = history[nextPly - 1];
    const sfx = getMoveSound(prevBoard, move, board);
    playSfx(sfx === 'checkmate' ? 'checkmate' : 'move', soundOn);
  }

  if (isEngineVisible()) triggerLive();
}
// --- Multi-Engine Factory with Automatic Fallback ---
function waitReady(w) {
  return new Promise((res) => {
    const h = (e) => { if (String(e.data || '').trim() === 'readyok') { w.removeEventListener('message', h); res(); } };
    w.addEventListener('message', h);
    w.postMessage('isready');
  });
}

function spawnUciWorker(engineKey) {
  const tryOrder = engineKey === 'sf19' ? ['sf19', 'sf10', 'kadence']
    : engineKey === 'sf10' ? ['sf10', 'kadence'] : ['kadence'];

  const bootOne = (key) => new Promise((resolve, reject) => {
    const meta = ENGINE_META[key];
    let w;
    try {
      w = meta.module ? new Worker(meta.url, { type: 'module' }) : new Worker(meta.url);
    } catch (err) { return reject(err); }
    const timer = setTimeout(() => { w.terminate(); reject(new Error(`${meta.short} timeout`)); }, 12000);
    w.onerror = (err) => { clearTimeout(timer); w.terminate(); reject(err); };
    const onMsg = (e) => {
      if (String(e.data || '').includes('uciok')) {
        clearTimeout(timer);
        w.removeEventListener('message', onMsg);
        resolve({ worker: w, actualKey: key });
      }
    };
    w.addEventListener('message', onMsg);
    w.postMessage('uci');
  });

  return (async () => {
    for (const k of tryOrder) {
      try {
        const res = await bootOne(k);
        if (k !== engineKey) toast(`${ENGINE_META[engineKey].short} unavailable — fell back to ${ENGINE_META[k].short}`);
        return res;
      } catch {}
    }
    throw new Error('No chess engine available');
  })();
}

// --- Live MultiPV 3 Worker ---
let liveWorker = null, liveReady = false, liveSeq = 0, liveAccept = false, liveTurn = 'w', isReviewing = false;

async function initLive() {
  if (liveWorker) { liveWorker.terminate(); liveWorker = null; }
  liveReady = false;
  $('engineDepth').textContent = `Loading ${ENGINE_META[selectedEngine].short}...`;
  try {
    const { worker, actualKey } = await spawnUciWorker(selectedEngine);
    if (actualKey !== selectedEngine) {
      selectedEngine = actualKey;
      $('engineSelect').value = selectedEngine;
      updateEngineBadge();
    }
    liveWorker = worker;
    liveWorker.addEventListener('message', (e) => {
      const l = String(e.data || '');
      if (!isEngineVisible() || !liveAccept || isReviewing) return;
      if (l.startsWith('info ') && l.includes(' multipv ') && l.includes(' pv ') && !l.includes('upperbound') && !l.includes('lowerbound')) {
        const dm = l.match(/depth (\d+)/), mm = l.match(/multipv (\d+)/);
        const cp = l.match(/score cp (-?\d+)/), mt = l.match(/score mate (-?\d+)/);
        const pv = l.match(/ pv ([a-h][1-8][a-h][1-8][qrbn]?)/);
        if (!mm || !pv) return;
        const sign = liveTurn === 'w' ? 1 : -1;
        let whiteCp = 0, mateIn = null;
        if (mt) { mateIn = Number(mt[1]) * sign; whiteCp = mateIn > 0 ? 10000 : -10000; }
        else if (cp) whiteCp = Number(cp[1]) * sign;
        latestPv[Number(mm[1]) - 1] = { uci: pv[1], san: uciToSanOnBoard(board, pv[1]), whiteCp, mateIn };
        renderPvSlots(latestPv, dm ? Number(dm[1]) : 0);
      }
    });
    liveWorker.postMessage('setoption name MultiPV value 3');
    await waitReady(liveWorker);
    liveReady = true;
    if (isEngineVisible()) triggerLive();
  } catch (err) {
    $('engineDepth').textContent = 'Engine offline';
    toast(err.message);
  }
}

function triggerLive() {
  if (!isEngineVisible() || !liveReady || !liveWorker || isReviewing) return;
  const seq = ++liveSeq;
  liveAccept = false;
  latestPv = [];
  liveWorker.postMessage('stop');
  if (!board.getLegalMoves().length) {
    const s = board.turn === 'w' ? 1 : -1;
    const term = board.isInCheck(board.turn) ? -10000 * s : 0;
    updateEvalBar(term, board.isInCheck(board.turn) ? -s : null);
    renderPvSlots([], 0);
    return;
  }
  const uci = history.slice(0, viewPly).map(moveToUci);
  const turnSnap = board.turn;
  waitReady(liveWorker).then(() => {
    if (seq !== liveSeq || !isEngineVisible() || isReviewing) return;
    liveTurn = turnSnap;
    liveAccept = true;
    liveWorker.postMessage(uci.length ? `position startpos moves ${uci.join(' ')}` : 'position startpos');
    liveWorker.postMessage(`go depth ${targetDepth}`);
  });
}

// --- Bot (Casual / Club / Master / Enigma) ---
let botW = null;
async function getBotW() {
  if (botW) return botW;
  const { worker } = await spawnUciWorker(selectedEngine);
  botW = worker;
  return botW;
}

async function requestBotMove() {
  if (!botOn || board.turn !== botColor || !board.getLegalMoves().length) return;
  botThinking = true; render();
  const w = await getBotW(), uci = history.map(moveToUci);
  await waitReady(w);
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
  gamePlayers = { white: 'White', black: 'Black' };
  $('stopBotBtn').style.display = 'block';
  closeDrawer(); resetGame(); updateModeTag();
  switchTab('analysis');
  toast(`Match vs ${BOT_NAMES[botSkill]}`);
  if (botColor === 'w') requestBotMove();
}
$('botWhiteBtn').onclick = () => startBot('w');
$('botBlackBtn').onclick = () => startBot('b');
$('stopBotBtn').onclick = () => { botOn = false; botThinking = false; $('stopBotBtn').style.display = 'none'; updateModeTag(); render(); };

// --- Full Game Review + Calibrated Accuracy ---
function classify(drop, played, best, bCp, aCp, isW, uciPrefix) {
  if (OPENING_BOOK.has(uciPrefix) && drop <= 5.5) return 'Book';
  const moverBefore = isW ? bCp : -bCp;
  const moverAfter = isW ? aCp : -aCp;
  const sw = moverAfter - moverBefore;
  if (played === best && sw >= 200 && moverAfter >= 150) return 'Brilliant';
  if (played === best && drop <= 0.3 && Math.abs(moverBefore) <= 180 && Math.abs(moverAfter) >= 180) return 'Great';
  if (played === best || drop <= 1.2) return 'Best';
  if (drop <= 3.5) return 'Excellent';
  if (drop <= 6.5) return 'Good';
  if (drop <= 12.0) return 'Inaccuracy';
  if (moverBefore >= 220 && moverAfter >= -120 && moverAfter <= 150 && drop >= 14.0) return 'Miss';
  if (drop <= 20.0) return 'Mistake';
  return 'Blunder';
}

function calcPlayerAccuracy(accs, weights) {
  if (!accs.length) return 100;
  let wSum = 0, wTotal = 0, invSum = 0;
  for (let i = 0; i < accs.length; i++) {
    wSum += accs[i] * weights[i];
    wTotal += weights[i];
    invSum += 1 / Math.max(3.0, accs[i]);
  }
  const weightedMean = wTotal > 0 ? wSum / wTotal : 0;
  const harmonicMean = accs.length / invSum;
  return Number(((weightedMean + harmonicMean) / 2).toFixed(1));
}

function estimateRating(acc) {
  return Math.round(Math.max(400, Math.min(2800, 350 + Math.pow(acc / 100, 1.85) * 2450)) / 50) * 50;
}

async function evalOnce(w, uci, depth, movetime) {
  await waitReady(w);
  return new Promise((res) => {
    let sc = 0, bm = '', hasExact = false, done = false;
    const end = () => {
      if (done) return; done = true;
      clearTimeout(stopTimer); clearTimeout(failTimer);
      w.removeEventListener('message', h);
      res({ score: sc, bestMove: bm });
    };
    const h = (e) => {
      const l = String(e.data || '');
      if (l.startsWith('info ') && l.includes(' score ')) {
        const isBound = l.includes('upperbound') || l.includes('lowerbound');
        if (!isBound || !hasExact) {
          const cp = l.match(/score cp (-?\d+)/), mt = l.match(/score mate (-?\d+)/);
          if (cp) { sc = Number(cp[1]); if (!isBound) hasExact = true; }
          else if (mt) { const m = Number(mt[1]); sc = m > 0 ? 10000 - m * 10 : -10000 - m * 10; if (!isBound) hasExact = true; }
        }
      }
      if (l.startsWith('bestmove ')) { bm = l.split(' ')[1] || ''; end(); }
    };
    const stopTimer = setTimeout(() => { w.postMessage('stop'); }, movetime + 1800);
    const failTimer = setTimeout(end, movetime + 4500);
    w.addEventListener('message', h);
    w.postMessage(uci.length ? `position startpos moves ${uci.join(' ')}` : 'position startpos');
    w.postMessage(`go depth ${depth} movetime ${movetime}`);
  });
}

let revW = null, cancelRevFlag = false;
async function runReview() {
  if (!history.length) return toast('Play or import a game first.');
  if (isReviewing) {
    cancelRevFlag = true;
    revW?.postMessage('stop');
    return;
  }

  isReviewing = true; cancelRevFlag = false;
  liveAccept = false; liveWorker?.postMessage('stop');
  analysisUnlocked = true; syncEngineVisibility(); switchTab('report');

  if (revW) { revW.terminate(); revW = null; }
  $('analyzeBtn').textContent = 'Stop Review';
  $('coachActionBtn').disabled = true;
  const prog = $('reviewProgress');
  prog.classList.add('show');
  prog.textContent = `Loading ${ENGINE_META[selectedEngine].label}...`;

  const movetimeByDepth = { 10: 260, 14: 480, 18: 950, 22: 1800 };
  const mt = movetimeByDepth[targetDepth] || 500;

  try {
    const { worker } = await spawnUciWorker(selectedEngine);
    revW = worker;
    revW.postMessage('ucinewgame');
    await waitReady(revW);

    const uciList = history.map(moveToUci), evals = [];
    for (let i = 0; i <= uciList.length; i++) {
      if (cancelRevFlag) throw new Error('Review cancelled');
      prog.textContent = `${ENGINE_META[selectedEngine].short} (D${targetDepth}) · Move ${i} / ${uciList.length}`;
      const s = i % 2 === 0 ? 1 : -1, pb = boardAt(i);
      if (!pb.getLegalMoves().length) {
        const term = pb.isInCheck(pb.turn) ? -10000 * s : 0;
        evals.push({ whiteCp: term, bestMove: '', bestSan: '' });
        evalTimeline[i] = term; continue;
      }
      const res = await evalOnce(revW, uciList.slice(0, i), targetDepth, mt);
      const wCp = res.score * s;
      evals.push({ whiteCp: wCp, bestMove: res.bestMove, bestSan: uciToSanOnBoard(pb, res.bestMove) });
      evalTimeline[i] = wCp;
      if (i % 3 === 0 || i === uciList.length) renderReportGraph();
    }

    const winCurve = evals.map((e) => cpToWin(e.whiteCp));
    const winSize = Math.max(2, Math.min(8, Math.floor(winCurve.length / 10)));
    const plyVolatility = (idx) => {
      const start = Math.max(0, Math.min(winCurve.length - winSize, idx - Math.floor(winSize / 2)));
      const slice = winCurve.slice(start, start + winSize);
      const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
      const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / slice.length;
      return Math.max(0.5, Math.min(12, Math.sqrt(variance)));
    };

    moveRatings = [];
    const wAccs = [], wWeights = [], bAccs = [], bWeights = [];
    const wCnt = {}, bCnt = {};
    for (const k of STAT_ORDER) { wCnt[k] = 0; bCnt[k] = 0; }

    for (let i = 0; i < uciList.length; i++) {
      const isW = i % 2 === 0, bCp = evals[i].whiteCp, aCp = evals[i + 1].whiteCp;
      const drop = Math.max(0, (isW ? winCurve[i] : 100 - winCurve[i]) - (isW ? winCurve[i + 1] : 100 - winCurve[i + 1]));
      const prefix = uciList.slice(0, i + 1).join(' ');
      const label = classify(drop, uciList[i], evals[i].bestMove, bCp, aCp, isW, prefix);
      moveRatings.push({ label, winDrop: drop, bestUci: evals[i].bestMove, bestSan: evals[i].bestSan, afterCp: aCp });
      if (label in wCnt) (isW ? wCnt : bCnt)[label]++;
      if (label !== 'Book') {
        const acc = Math.min(100, Math.max(0, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669));
        const vol = plyVolatility(i);
        if (isW) { wAccs.push(acc); wWeights.push(vol); } else { bAccs.push(acc); bWeights.push(vol); }
      }
    }

    const wAcc = calcPlayerAccuracy(wAccs, wWeights);
    const bAcc = calcPlayerAccuracy(bAccs, bWeights);
    const wRat = estimateRating(wAcc), bRat = estimateRating(bAcc);
    lastReviewSummary = { wAcc: wAcc.toFixed(1), bAcc: bAcc.toFixed(1), wRating: wRat, bRating: bRat, wCnt, bCnt };

    $('repWAcc').textContent = wAcc.toFixed(1);
    $('repBAcc').textContent = bAcc.toFixed(1);
    $('repWRating').textContent = wRat;
    $('repBRating').textContent = bRat;

    $('repStatsBody').innerHTML = STAT_ORDER.map((k) => {
      const col = RATING_META[k].text, wv = wCnt[k], bv = bCnt[k];
      return `<div class="stat-row"><span class="stat-num ${wv ? '' : 'zero'}" style="${wv ? `color:${col}` : ''}">${wv}</span><span class="stat-mid">${getRatingBadgeSvg(k, 18)}<span>${k}</span></span><span class="stat-num ${bv ? '' : 'zero'}" style="${bv ? `color:${col}` : ''}">${bv}</span></div>`;
    }).join('');

    const ins = computeGameInsights(history, sanHistory, moveRatings, evalTimeline);
    keyMoments = ins.keyMoments; keyMomentCursor = 0;

    $('coachBubbleText').textContent = keyMoments.length
      ? `I spotted ${keyMoments.length} turning point${keyMoments.length > 1 ? 's' : ''} (${ins.majorCount} major). Step through them to sharpen your play.`
      : `Clean game! White ${wAcc.toFixed(1)}% vs Black ${bAcc.toFixed(1)}%.`;
    $('coachActionBtn').textContent = keyMoments.length ? 'Show me' : 'Inspect Lines';

    $('insightsEmpty').style.display = 'none';
    $('insightsContent').style.display = 'flex';
    $('insWinPct').textContent = `White ${ins.whiteWinPct}%`;
    $('insWinBar').style.width = `${ins.whiteWinPct}%`;
    $('insOpeningList').innerHTML = ins.opening.map((x) => `<div class="prin-item"><span>${x.label}</span><span class="prin-val ${x.good ? 'good' : 'bad'}">${x.w}</span></div>`).join('');
    $('insMiddleList').innerHTML = ins.middlegame.map((x) => `<div class="prin-item"><span>${x.label}</span><span class="prin-val ${x.good ? 'good' : 'bad'}">${x.w}</span></div>`).join('');
    $('insPhaseBody').innerHTML = ins.phases.map((p) =>
      `<div class="phase-row"><span>${p.w !== null ? `${getRatingBadgeSvg(p.wBadge, 16)} ${p.w}%` : '-'}</span><span style="color:var(--muted);font-size:12px;">${p.name}</span><span>${p.b !== null ? `${p.b}% ${getRatingBadgeSvg(p.bBadge, 16)}` : '-'}</span></div>`
    ).join('');

    render();
    toast('Game Review complete');
  } catch (err) {
    toast(err.message);
  } finally {
    if (revW) { revW.terminate(); revW = null; }
    isReviewing = false;
    prog.classList.remove('show');
    $('analyzeBtn').textContent = 'Review Game (Stockfish)';
    $('coachActionBtn').disabled = false;
    if (isEngineVisible()) triggerLive();
  }
}

$('coachActionBtn').onclick = () => {
  if (!moveRatings.length) return runReview();
  if (!keyMoments.length) return switchTab('analysis');
  const km = keyMoments[keyMomentCursor % keyMoments.length];
  keyMomentCursor++;
  jumpTo(km.ply);
  toast(`Move ${Math.ceil(km.ply / 2)}: ${km.san} (${km.label})`);
};

// --- Simple Share PGN Modal ---
function buildPgnString() {
  if (!sanHistory.length) return '';
  const { w, b } = resolvePlayerNames();
  const endBoard = boardAt(history.length);
  let result = '*';
  if (!endBoard.getLegalMoves().length) {
    result = endBoard.isInCheck(endBoard.turn) ? (endBoard.turn === 'w' ? '0-1' : '1-0') : '1/2-1/2';
  }
  const d = new Date();
  const dateStr = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  let moves = '';
  for (let i = 0; i < sanHistory.length; i += 2) {
    moves += `${i / 2 + 1}. ${sanHistory[i]}${sanHistory[i + 1] ? ' ' + sanHistory[i + 1] : ''} `;
  }
  return `[Event "Kadence Game"]\n[Date "${dateStr}"]\n[White "${w}"]\n[Black "${b}"]\n[Result "${result}"]\n\n${moves.trim()} ${result}`;
}

async function copyTextReliable(text, textareaEl = null) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const el = textareaEl || document.createElement('textarea');
    if (!textareaEl) {
      el.value = text;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
    }
    el.focus();
    el.select();
    el.setSelectionRange(0, el.value.length);
    const ok = document.execCommand('copy');
    if (!textareaEl) el.remove();
    return ok;
  } catch {
    return false;
  }
}

function openSharePgn() {
  const out = $('sharePgnOutput');
  const pgn = buildPgnString();
  out.value = pgn;
  $('copyPgnModalBtn').textContent = 'Copy PGN';
  $('copyPgnModalBtn').disabled = !pgn;
  $('shareModal').classList.add('open');
  if (pgn) {
    out.focus();
    out.select();
  }
}

$('openShareBtn').onclick = openSharePgn;
if ($('repShareBtn')) $('repShareBtn').onclick = openSharePgn;
$('closeShareBtn').onclick = () => $('shareModal').classList.remove('open');
$('shareModal').addEventListener('click', (e) => { if (e.target === $('shareModal')) $('shareModal').classList.remove('open'); });
$('sharePgnOutput').onclick = (e) => e.target.select();

$('copyPgnModalBtn').onclick = async () => {
  const out = $('sharePgnOutput');
  if (!out.value) return toast('No moves to copy.');
  const ok = await copyTextReliable(out.value, out);
  if (ok) {
    $('copyPgnModalBtn').textContent = 'Copied!';
    toast('PGN copied to clipboard');
    setTimeout(() => { $('copyPgnModalBtn').textContent = 'Copy PGN'; }, 1500);
  } else {
    out.focus();
    out.select();
    toast('Highlighted — press Ctrl+C to copy');
  }
};
// --- Engine & Depth Selectors ---
$('engineSelect').value = selectedEngine;
$('depthSelect').value = String(targetDepth);
updateEngineBadge();

$('engineSelect').onchange = (e) => {
  selectedEngine = e.target.value;
  localStorage.setItem('kadence_engine', selectedEngine);
  if (botW) { botW.terminate(); botW = null; }
  updateEngineBadge();
  toast(`Engine switched to ${ENGINE_META[selectedEngine].label}`);
  initLive();
};
$('depthSelect').onchange = (e) => {
  targetDepth = Number(e.target.value) || 14;
  localStorage.setItem('kadence_depth', String(targetDepth));
  updateEngineBadge();
  toast(`Search depth set to ${targetDepth}`);
  if (isEngineVisible()) triggerLive();
};

// --- Drawer, PGN, Chess.com, Auth, Friend Rooms ---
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
$('openOptsBtn').onclick = () => openDrawer('tabOpts', 'Options & Themes');

function loadPgn(pgn, autoReview = true, players = null) {
  const wM = pgn.match(/\[White\s+"([^"]+)"\]/), bM = pgn.match(/\[Black\s+"([^"]+)"\]/);
  gamePlayers = players || { white: wM ? wM[1] : 'White', black: bM ? bM[1] : 'Black' };
  const toks = pgn.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/\d+\.+/g, ' ').replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ').trim().split(/\s+/).filter(Boolean);
  const tmp = new ChessBoard(), parsed = [], sans = [];
  for (const t of toks) { const m = sanToLegalMove(tmp, t); if (!m) break; sans.push(moveToSan(tmp, m)); tmp.applyMove(m); parsed.push(m); }
  if (!parsed.length) return toast('No legal moves found in PGN.');
  botOn = false; activeRoom = null;
  board = tmp; history = parsed; sanHistory = sans; viewPly = history.length;
  moveRatings = []; lastReviewSummary = null; evalTimeline = Array(history.length + 1).fill(0); selectedIdx = null;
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
  updatePlayerHeader(board);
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
  analysisUnlocked = false; gamePlayers = { white: 'White', black: 'Black' };
  updateModeTag(); syncEngineVisibility(); switchTab('analysis');
  const url = `${location.origin}/?room=${code}`;
  $('roomInfo').innerHTML = `Code: <b style="color:var(--text)">${code}</b><br/>Link: <span style="color:var(--gold)">${url}</span>`;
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
  copyTextReliable(buildPgnString()).then((ok) => toast(ok ? 'PGN copied' : 'Open Share PGN to copy'));
};

$('ccBtn').onclick = async () => {
  const u = $('ccUser').value.trim(); if (!u) return;
  const list = $('ccList'); list.innerHTML = '<div style="font-size:12px;color:var(--muted);">Fetching...</div>';
  const r = await fetch(`/api/chesscom/${encodeURIComponent(u)}`);
  const d = await r.json();
  if (!r.ok || !d.games?.length) { list.innerHTML = `<div style="font-size:12px;color:#fca5a5;">${d.error || 'No recent games found.'}</div>`; return; }
  list.innerHTML = '';
  for (const g of d.games) {
    const it = document.createElement('div'); it.className = 'd-item';
    it.innerHTML = `<div class="d-meta"><div class="d-name">${g.white} (${g.whiteRating}) vs ${g.black} (${g.blackRating})</div><div class="d-sub">${g.timeClass.toUpperCase()}</div></div>`;
    const b = document.createElement('button'); b.className = 'btn'; b.style.padding = '4px 8px'; b.textContent = 'Review';
    b.onclick = () => loadPgn(g.pgn, true, { white: `${g.white} (${g.whiteRating})`, black: `${g.black} (${g.blackRating})` });
    it.appendChild(b); list.appendChild(it);
  }
};

// --- Controls, Options & Theater Mode ---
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
  moveRatings = []; lastReviewSummary = null; evalTimeline = [0]; latestPv = []; selectedIdx = null;
  keyMoments = []; keyMomentCursor = 0;
  userMarks.clear(); userArrows = [];
  analysisUnlocked = false;
  $('repWAcc').textContent = '--'; $('repBAcc').textContent = '--';
  $('repWRating').textContent = '--'; $('repBRating').textContent = '--';
  $('coachBubbleText').textContent = 'Finish or import a game and run Stockfish Review to inspect your accuracy and turning points.';
  $('coachActionBtn').textContent = 'Run Game Review';
  $('insightsEmpty').style.display = 'block';
  $('insightsContent').style.display = 'none';
  renderEmptyStatTable();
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

const savedTheme = localStorage.getItem('kadence_theme') || 'walnut';
document.body.dataset.theme = savedTheme;
$('themeSelect').value = savedTheme;
$('themeSelect').onchange = (e) => {
  document.body.dataset.theme = e.target.value;
  localStorage.setItem('kadence_theme', e.target.value);
};

$('optLiveEngine').onchange = (e) => { engineAlwaysOn = e.target.checked; syncEngineVisibility(); };
$('optSound').onchange = (e) => { soundOn = e.target.checked; };
$('analyzeBtn').onclick = runReview;
$('flipBtn').onclick = () => { flipped = !flipped; render(); };
$('newBtn').onclick = () => { activeRoom = null; gamePlayers = { white: 'White', black: 'Black' }; updateModeTag(); resetGame(); };
$('undoBtn').onclick = () => {
  if (!history.length) return;
  stopAuto(); history.pop(); sanHistory.pop();
  if (botOn && board.turn !== botColor && history.length) { history.pop(); sanHistory.pop(); }
  viewPly = history.length; moveRatings = []; lastReviewSummary = null; evalTimeline = evalTimeline.slice(0, history.length + 1);
  board = boardAt(viewPly); render();
  if (isEngineVisible()) triggerLive();
};
$('firstBtn').onclick = () => { stopAuto(); jumpTo(0); };
$('prevBtn').onclick = () => { stopAuto(); jumpTo(viewPly - 1); };
$('nextBtn').onclick = () => { stopAuto(); jumpTo(viewPly + 1); };
$('lastBtn').onclick = () => { stopAuto(); jumpTo(history.length); };
$('stripPrevBtn').onclick = () => { stopAuto(); jumpTo(viewPly - 1); };
$('stripNextBtn').onclick = () => { stopAuto(); jumpTo(viewPly + 1); };
$('playBtn').onclick = toggleAuto;

window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  if (e.key === 'Escape') { closeDrawer(); $('shareModal').classList.remove('open'); }
  else if (e.key === 'ArrowLeft') { stopAuto(); jumpTo(viewPly - 1); }
  else if (e.key === 'ArrowRight') { stopAuto(); jumpTo(viewPly + 1); }
  else if (e.key === 'ArrowUp') { stopAuto(); jumpTo(0); }
  else if (e.key === 'ArrowDown') { stopAuto(); jumpTo(history.length); }
  else if (e.key.toLowerCase() === 't') setTheater(!document.body.classList.contains('theater'));
  else if (e.key.toLowerCase() === 'f') { flipped = !flipped; render(); }
  else if (e.code === 'Space') { e.preventDefault(); toggleAuto(); }
});

// Boot
$('coachHeroAv').innerHTML = getCoachAvatarSvg();
renderEmptyStatTable();
syncAuth();
syncEngineVisibility();
render();
initLive();

const params = new URLSearchParams(window.location.search);
if (params.get('sim') === '1') loadPgn(DEMO_GAME_UCI.join(' '), true);
if (params.get('g')) {
  const moves = String(params.get('g') || '').split('.').filter((s) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(s));
  if (moves.length) loadPgn(moves.join(' '), false);
}
if (params.get('room')) {
  fetch(`/api/rooms/${params.get('room').toUpperCase()}`).then((r) => r.ok ? r.json() : null).then((d) => {
    if (d) enterRoom(d.code, d.hostColor === 'w' ? 'b' : 'w');
  });
}


