import { RATING_META, getRatingBadgeSvg, getPieceSvg } from '/public/ui-helpers.js?v=9';

function loadSvgImage(svgMarkup) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

export async function renderBoardPng({
  board, flipped, lastMove, lastRating, whiteName, blackName,
  whiteCap, blackCap, showEval, whiteCp, viewPly, totalPlies, engineLabel,
}) {
  const cs = getComputedStyle(document.body);
  const v = (name, fb) => cs.getPropertyValue(name).trim() || fb;

  const W = 980, H = 1110;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Background
  ctx.fillStyle = v('--bg', '#131315');
  ctx.fillRect(0, 0, W, H);

  // Header Brand
  ctx.fillStyle = '#eab308';
  roundRect(ctx, 48, 34, 14, 14, 3); ctx.fill();
  ctx.fillStyle = '#f3f3f5';
  ctx.font = '800 22px Inter, Segoe UI, sans-serif';
  ctx.fillText('KADENCE', 72, 49);
  ctx.fillStyle = '#94949f';
  ctx.font = '600 15px Inter, Segoe UI, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`Move ${Math.ceil(viewPly / 2)} · ${engineLabel}`, W - 48, 48);
  ctx.textAlign = 'left';

  // Player Pills
  const topW = flipped;
  const topName = topW ? whiteName : blackName;
  const botName = topW ? blackName : whiteName;
  const topCap = topW ? whiteCap : blackCap;
  const botCap = topW ? blackCap : whiteCap;

  const drawPill = (y, name, cap, isWhite) => {
    ctx.fillStyle = isWhite ? '#e8eaee' : '#1f1f24';
    roundRect(ctx, 48, y, W - 96, 52, 12); ctx.fill();
    ctx.strokeStyle = isWhite ? '#cfd3dc' : '#383842';
    ctx.lineWidth = 2; ctx.stroke();

    ctx.fillStyle = isWhite ? '#cfd3dc' : '#2d2d36';
    roundRect(ctx, 60, y + 10, 32, 32, 7); ctx.fill();
    ctx.fillStyle = isWhite ? '#16161a' : '#eab308';
    ctx.font = '800 16px Inter, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText((name[0] || 'P').toUpperCase(), 76, y + 32);

    ctx.textAlign = 'left';
    ctx.fillStyle = isWhite ? '#16161a' : '#f3f3f5';
    ctx.font = '700 19px Inter, Segoe UI, sans-serif';
    ctx.fillText(name, 106, y + 33);

    if (cap) {
      ctx.textAlign = 'right';
      ctx.fillStyle = isWhite ? '#555562' : '#eab308';
      ctx.font = '700 17px Inter, Segoe UI, sans-serif';
      ctx.fillText(cap, W - 66, y + 33);
      ctx.textAlign = 'left';
    }
  };

  drawPill(76, topName, topCap, topW);

  // Board + Eval Bar Geometry
  const boardY = 148;
  const barW = showEval ? 30 : 0;
  const gap = showEval ? 16 : 0;
  const boardSize = 840;
  const totalRowW = barW + gap + boardSize;
  const startX = Math.floor((W - totalRowW) / 2);
  const boardX = startX + barW + gap;

  if (showEval) {
    const pct = Math.abs(whiteCp) >= 9000
      ? (whiteCp > 0 ? 100 : 0)
      : 50 + (Math.max(-800, Math.min(800, whiteCp)) / 800) * 48;
    ctx.save();
    roundRect(ctx, startX, boardY, barW, boardSize, 7);
    ctx.clip();
    ctx.fillStyle = '#2d2d33';
    ctx.fillRect(startX, boardY, barW, boardSize);
    const whiteH = (pct / 100) * boardSize;
    ctx.fillStyle = '#f4f4f6';
    if (flipped) ctx.fillRect(startX, boardY, barW, whiteH);
    else ctx.fillRect(startX, boardY + boardSize - whiteH, barW, whiteH);
    ctx.restore();
    ctx.strokeStyle = '#3e3e46'; ctx.lineWidth = 2;
    roundRect(ctx, startX, boardY, barW, boardSize, 7); ctx.stroke();
  }

  // Board Frame
  ctx.fillStyle = v('--frame', '#362216');
  roundRect(ctx, boardX - 8, boardY - 8, boardSize + 16, boardSize + 16, 12); ctx.fill();
  ctx.strokeStyle = v('--frame-edge', '#5c3c27'); ctx.lineWidth = 2; ctx.stroke();

  const sqLight = v('--sq-light', '#f0d9b5');
  const sqDark = v('--sq-dark', '#b58863');
  const lastTint = v('--last-move', 'rgba(244,208,63,0.44)');
  const sq = boardSize / 8;

  // Preload unique piece SVGs
  const pieceCache = new Map();
  for (const p of board.squares) {
    if (!p) continue;
    const key = p.color + p.type;
    if (!pieceCache.has(key)) pieceCache.set(key, loadSvgImage(getPieceSvg(p.color, p.type)));
  }
  const badgePromise = lastRating ? loadSvgImage(getRatingBadgeSvg(lastRating.label, 48)) : null;

  ctx.save();
  roundRect(ctx, boardX, boardY, boardSize, boardSize, 6);
  ctx.clip();

  const inCheck = board.isInCheck(board.turn);
  const kingIdx = inCheck ? board.findKing(board.turn) : -1;

  for (let vis = 0; vis < 64; vis++) {
    const vr = Math.floor(vis / 8), vc = vis % 8;
    const r = flipped ? 7 - vr : vr;
    const c = flipped ? 7 - vc : vc;
    const idx = r * 8 + c;
    const x = boardX + vc * sq, y = boardY + vr * sq;

    ctx.fillStyle = (r + c) % 2 === 0 ? sqLight : sqDark;
    ctx.fillRect(x, y, sq, sq);

    if (lastMove && (idx === lastMove.from || idx === lastMove.to)) {
      ctx.fillStyle = lastTint;
      ctx.fillRect(x, y, sq, sq);
    }
    if (idx === kingIdx) {
      const grad = ctx.createRadialGradient(x + sq / 2, y + sq / 2, 6, x + sq / 2, y + sq / 2, sq * 0.65);
      grad.addColorStop(0, '#e5484d'); grad.addColorStop(1, 'rgba(155,28,28,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, sq, sq);
    }

    ctx.fillStyle = (r + c) % 2 === 0 ? sqDark : sqLight;
    ctx.font = '800 14px Inter, Segoe UI, sans-serif';
    if (vc === 0) ctx.fillText(String(8 - r), x + 6, y + 18);
    if (vr === 7) {
      ctx.textAlign = 'right';
      ctx.fillText(String.fromCharCode(97 + c), x + sq - 6, y + sq - 6);
      ctx.textAlign = 'left';
    }

    const p = board.squares[idx];
    if (p) {
      const img = await pieceCache.get(p.color + p.type);
      const pad = sq * 0.08;
      ctx.drawImage(img, x + pad, y + pad, sq - pad * 2, sq - pad * 2);
    }
    if (lastMove && lastRating && idx === lastMove.to && badgePromise) {
      const bImg = await badgePromise;
      const bs = sq * 0.34;
      ctx.drawImage(bImg, x + sq - bs - 3, y + 3, bs, bs);
    }
  }
  ctx.restore();

  drawPill(boardY + boardSize + 24, botName, botCap, !topW);

  // Footer
  ctx.fillStyle = '#7c7c88';
  ctx.font = '600 14px Inter, Segoe UI, sans-serif';
  const evStr = showEval
    ? (Math.abs(whiteCp) >= 9000 ? (whiteCp > 0 ? 'Forced Mate (White)' : 'Forced Mate (Black)') : `Eval: ${whiteCp >= 0 ? '+' : ''}${(whiteCp / 100).toFixed(2)}`)
    : `${totalPlies} plies played`;
  ctx.fillText(evStr, 48, H - 20);
  ctx.textAlign = 'right';
  ctx.fillText('Kadence Chess Studio', W - 48, H - 20);

  return new Promise((res) => canvas.toBlob((blob) => res({ blob, url: canvas.toDataURL('image/png') }), 'image/png'));
}

export async function renderReportPng({
  whiteName, blackName, wAcc, bAcc, wRating, bRating, wCnt, bCnt,
  statOrder, evalTimeline, cpToWin, engineLabel, depth,
}) {
  const W = 780, H = 980;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#141417';
  ctx.fillRect(0, 0, W, H);

  // Header
  ctx.fillStyle = '#eab308';
  roundRect(ctx, 44, 38, 14, 14, 3); ctx.fill();
  ctx.fillStyle = '#f3f3f5';
  ctx.font = '800 24px Inter, Segoe UI, sans-serif';
  ctx.fillText('KADENCE · GAME REVIEW', 68, 54);
  ctx.fillStyle = '#94949f';
  ctx.font = '700 14px Inter, Segoe UI, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${engineLabel} · Depth ${depth}`, W - 44, 52);
  ctx.textAlign = 'left';

  // Advantage Timeline
  const gx = 44, gy = 84, gw = W - 88, gh = 148;
  ctx.save();
  roundRect(ctx, gx, gy, gw, gh, 14);
  ctx.clip();
  ctx.fillStyle = '#2b2b30';
  ctx.fillRect(gx, gy, gw, gh);

  const n = Math.max(2, evalTimeline.length);
  ctx.beginPath();
  ctx.moveTo(gx, gy + gh);
  for (let i = 0; i < n; i++) {
    const win = cpToWin(evalTimeline[i] ?? 0);
    const px = gx + (i / (n - 1)) * gw;
    const py = gy + 10 + ((100 - win) / 100) * (gh - 20);
    ctx.lineTo(px, py);
  }
  ctx.lineTo(gx + gw, gy + gh);
  ctx.closePath();
  ctx.fillStyle = '#f1f1f4';
  ctx.fill();

  ctx.strokeStyle = 'rgba(130,130,145,0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(gx, gy + gh / 2); ctx.lineTo(gx + gw, gy + gh / 2); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#34343e'; ctx.lineWidth = 2;
  roundRect(ctx, gx, gy, gw, gh, 14); ctx.stroke();

  // Player Names & Avatars
  const drawSide = (cx, name, isGold) => {
    ctx.fillStyle = '#f3f3f5';
    ctx.font = '700 20px Inter, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(name.slice(0, 22), cx, 276);
    ctx.fillStyle = '#1e1e24';
    roundRect(ctx, cx - 32, 290, 64, 64, 14); ctx.fill();
    ctx.strokeStyle = isGold ? '#eab308' : '#42424d'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = isGold ? '#eab308' : '#f3f3f5';
    ctx.font = '800 28px Inter, Segoe UI, sans-serif';
    ctx.fillText((name[0] || 'P').toUpperCase(), cx, 333);
  };
  drawSide(195, whiteName, false);
  drawSide(W - 195, blackName, true);

  // Metric Boxes (Accuracy)
  const drawMetricRow = (y, leftVal, label, rightVal) => {
    ctx.fillStyle = '#1e1e24';
    roundRect(ctx, 88, y, 214, 54, 12); ctx.fill();
    ctx.strokeStyle = '#32323c'; ctx.lineWidth = 2; ctx.stroke();
    roundRect(ctx, W - 302, y, 214, 54, 12); ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 24px Inter, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(leftVal), 195, y + 36);
    ctx.fillText(String(rightVal), W - 195, y + 36);
    ctx.fillStyle = '#94949f';
    ctx.font = '700 17px Inter, Segoe UI, sans-serif';
    ctx.fillText(label, W / 2, y + 34);
  };

  drawMetricRow(378, `${wAcc}%`, 'Accuracy', `${bAcc}%`);

  // Stat Table Rows
  let ry = 466;
  for (const k of statOrder) {
    const col = RATING_META[k].text;
    const wv = wCnt[k] || 0, bv = bCnt[k] || 0;
    const icon = await loadSvgImage(getRatingBadgeSvg(k, 28));
    ctx.drawImage(icon, W / 2 - 72, ry - 20, 26, 26);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#b4b4c0';
    ctx.font = '600 18px Inter, Segoe UI, sans-serif';
    ctx.fillText(k, W / 2 - 36, ry);

    ctx.textAlign = 'center';
    ctx.font = '800 20px Inter, Segoe UI, sans-serif';
    ctx.fillStyle = wv ? col : '#52525c';
    ctx.fillText(String(wv), 195, ry);
    ctx.fillStyle = bv ? col : '#52525c';
    ctx.fillText(String(bv), W - 195, ry);
    ry += 46;
  }

  drawMetricRow(814, wRating, 'Game Rating', bRating);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#70707c';
  ctx.font = '600 14px Inter, Segoe UI, sans-serif';
  ctx.fillText('Generated locally by Kadence Chess Studio', W / 2, H - 32);

  return new Promise((res) => canvas.toBlob((blob) => res({ blob, url: canvas.toDataURL('image/png') }), 'image/png'));
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function copyPngBlob(blob) {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') return false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

export function encodeMovesToParam(uciMoves) {
  return uciMoves.join('.');
}

export function decodeMovesFromParam(param) {
  return String(param || '').split('.').filter((s) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(s));
}
