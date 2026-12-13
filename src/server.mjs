import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');
const enginesDir = path.join(dataDir, 'engines');
const dbFile = path.join(dataDir, 'db.json');

if (!fs.existsSync(enginesDir)) fs.mkdirSync(enginesDir, { recursive: true });
if (!fs.existsSync(dbFile)) fs.writeFileSync(dbFile, JSON.stringify({ users: {} }, null, 2));

const rooms = new Map();

const ENGINE_SOURCES = {
  sf19: {
    'stockfish-19-lite-single.js': [
      'https://cdn.jsdelivr.net/npm/stockfish@19.0.1/bin/stockfish-19-lite-single.js',
      'https://unpkg.com/stockfish@19.0.1/bin/stockfish-19-lite-single.js',
    ],
    'stockfish-19-lite-single.wasm': [
      'https://cdn.jsdelivr.net/npm/stockfish@19.0.1/bin/stockfish-19-lite-single.wasm',
      'https://unpkg.com/stockfish@19.0.1/bin/stockfish-19-lite-single.wasm',
    ],
  },
  sf10: {
    'stockfish.js': [
      'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js',
    ],
  },
};

function readDb() {
  try { return JSON.parse(fs.readFileSync(dbFile, 'utf8')); }
  catch { return { users: {} }; }
}
function writeDb(db) { fs.writeFileSync(dbFile, JSON.stringify(db, null, 2)); }
function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2_000_000) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json; charset=utf-8',
};

const PORT = 3000;

http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = url.pathname;

  try {
    // --- Engine Proxy & Local Disk Cache (Same-Origin for WASM Workers) ---
    const engMatch = pathname.match(/^\/api\/engines\/(sf19|sf10)\/([a-z0-9._-]+)$/i);
    if (engMatch && req.method === 'GET') {
      const eng = engMatch[1].toLowerCase();
      const file = engMatch[2];
      const urls = ENGINE_SOURCES[eng]?.[file];
      if (!urls) { res.writeHead(404); return res.end('Unknown engine file'); }

      const cachePath = path.join(enginesDir, `${eng}_${file}`);
      if (!fs.existsSync(cachePath)) {
        let fetched = null;
        for (const u of urls) {
          try {
            const up = await fetch(u);
            if (up.ok) { fetched = Buffer.from(await up.arrayBuffer()); break; }
          } catch {}
        }
        if (!fetched) return sendJson(res, 502, { error: `Failed to download ${file}` });
        fs.writeFileSync(cachePath, fetched);
      }
      const ext = path.extname(file);
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'public, max-age=604800',
      });
      fs.createReadStream(cachePath).pipe(res);
      return;
    }

    // --- Saved Games by Username ---
    if (pathname === '/api/games' && req.method === 'GET') {
      const user = (url.searchParams.get('user') || '').trim().toLowerCase();
      if (!user) return sendJson(res, 400, { error: 'Username required' });
      const db = readDb();
      return sendJson(res, 200, { games: db.users[user] || [] });
    }

    if (pathname === '/api/games' && req.method === 'POST') {
      const body = await readBody(req);
      const user = String(body.user || '').trim().toLowerCase();
      if (!user || !Array.isArray(body.moves)) return sendJson(res, 400, { error: 'user and moves[] required' });
      const db = readDb();
      if (!db.users[user]) db.users[user] = [];
      const entry = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        title: String(body.title || `Game (${body.moves.length} plies)`).slice(0, 80),
        result: String(body.result || '*').slice(0, 40),
        moves: body.moves,
        savedAt: new Date().toISOString(),
      };
      db.users[user].unshift(entry);
      db.users[user] = db.users[user].slice(0, 40);
      writeDb(db);
      return sendJson(res, 201, { game: entry });
    }

    const delMatch = pathname.match(/^\/api\/games\/([a-z0-9]+)$/i);
    if (delMatch && req.method === 'DELETE') {
      const user = (url.searchParams.get('user') || '').trim().toLowerCase();
      if (!user) return sendJson(res, 400, { error: 'Username required' });
      const db = readDb();
      if (db.users[user]) {
        db.users[user] = db.users[user].filter((g) => g.id !== delMatch[1]);
        writeDb(db);
      }
      return sendJson(res, 200, { ok: true });
    }

    // --- Friend Rooms ---
    if (pathname === '/api/rooms' && req.method === 'POST') {
      const body = await readBody(req);
      const code = Math.random().toString(36).slice(2, 8).toUpperCase();
      const hostColor = body.color === 'b' ? 'b' : 'w';
      rooms.set(code, { code, host: String(body.user || 'Host'), hostColor, moves: [], updatedAt: Date.now() });
      return sendJson(res, 201, { code, yourColor: hostColor });
    }

    const roomMatch = pathname.match(/^\/api\/rooms\/([A-Z0-9]{4,10})(\/move)?$/i);
    if (roomMatch) {
      const code = roomMatch[1].toUpperCase();
      const isMove = Boolean(roomMatch[2]);
      const room = rooms.get(code);
      if (!room) return sendJson(res, 404, { error: 'Room not found' });
      if (!isMove && req.method === 'GET') return sendJson(res, 200, room);
      if (isMove && req.method === 'POST') {
        const body = await readBody(req);
        if (typeof body.uci !== 'string' || body.uci.length < 4) return sendJson(res, 400, { error: 'Invalid move' });
        if (body.expectedPly === room.moves.length) { room.moves.push(body.uci); room.updatedAt = Date.now(); }
        return sendJson(res, 200, room);
      }
    }

    // --- Chess.com Public API Proxy ---
    const ccMatch = pathname.match(/^\/api\/chesscom\/([a-zA-Z0-9_-]{2,40})$/);
    if (ccMatch && req.method === 'GET') {
      const username = ccMatch[1].toLowerCase();
      const headers = { 'User-Agent': 'KadenceChess/1.1 (local-studio)' };
      const archRes = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(username)}/games/archives`, { headers });
      if (!archRes.ok) return sendJson(res, archRes.status, { error: `Chess.com player "${username}" not found` });
      const archives = (await archRes.json()).archives || [];
      const collected = [];
      for (let i = archives.length - 1; i >= 0 && collected.length < 15; i--) {
        const gRes = await fetch(archives[i], { headers });
        if (!gRes.ok) continue;
        const list = ((await gRes.json()).games || []).filter((g) => g.pgn && g.rules === 'chess').reverse();
        for (const g of list) {
          collected.push({
            white: g.white?.username || 'White', whiteRating: g.white?.rating || '',
            black: g.black?.username || 'Black', blackRating: g.black?.rating || '',
            timeClass: g.time_class || 'chess', endTime: g.end_time || 0, pgn: g.pgn,
          });
          if (collected.length >= 15) break;
        }
      }
      return sendJson(res, 200, { games: collected });
    }

    // --- Static Files ---
    const filePath = pathname === '/'
      ? path.join(rootDir, 'public', 'index.html')
      : path.join(rootDir, pathname.replace(/^\/+/, ''));

    if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      return res.end('Not found');
    }

    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    sendJson(res, 500, { error: err.message || 'Server error' });
  }
}).listen(PORT, () => {
  console.log(`Kadence Chess running at http://localhost:${PORT}`);
});
