import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const lanHost = process.env.OSTROV_LAN_HOST;
const site = fileURLToPath(new URL('../site', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  if (req.url === '/health') { res.writeHead(200).end(); return; }
  if (!lanHost || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404).end(); return; }
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = resolve(site, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(site + sep) || !(await stat(file)).isFile()) throw new Error();
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file).on('error', () => res.destroy()).pipe(res);
  } catch {
    res.writeHead(404).end();
  }
});
const sockets = new WebSocketServer({ server, path: '/coop', maxPayload: 2048 });
const rooms = new Map();
const send = (ws, data) => {
  if (ws.readyState === 1 && ws.bufferedAmount < 65536) ws.send(JSON.stringify(data));
};
const snapshot = room => {
  const players = [...room.players.values()];
  const weakest = players.reduce((a, b) => a.level <= b.level ? a : b);
  return { type: 'state', code: room.code, players, level: weakest.level, depth: weakest.depth };
};
function leave(ws) {
  if (!ws.room) return;
  const room = ws.room;
  room.players.delete(ws);
  if (!room.players.size) rooms.delete(room.code);
  ws.room = null;
}
sockets.on('connection', ws => {
  ws.id = randomBytes(8).toString('hex');
  ws.on('error', () => leave(ws));
  ws.on('close', () => leave(ws));
  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    const now = Date.now();
    if (now - (ws.lastMessage || 0) < 35) return;
    ws.lastMessage = now;
    if (msg.type === 'list') {
      send(ws, { type: 'list', rooms: [...rooms.values()].filter(r => r.public && r.players.size < 4)
        .slice(0, 30).map(r => ({ code: r.code, count: r.players.size })) });
      return;
    }
    if (msg.type === 'create' || msg.type === 'join') {
      if (ws.room) return;
      const code = msg.type === 'create' ? randomBytes(8).toString('hex') : msg.code;
      const room = msg.type === 'create'
        ? { code, public: msg.public === true, players: new Map() } : rooms.get(code);
      if (!room || room.players.size >= 4) {
        send(ws, { type: 'error', message: 'Комната исчезла или уже заполнена.' });
        return;
      }
      const stat = n => Number.isSafeInteger(n) && n > 0 ? Math.min(n, 10000000) : 1;
      room.players.set(ws, { id: ws.id, level: stat(msg.level), depth: stat(msg.depth), x: 0.5, y: 0.5 });
      rooms.set(code, room);
      ws.room = room;
      send(ws, { type: 'joined', id: ws.id, code });
      return;
    }
    const player = ws.room && ws.room.players.get(ws);
    if (msg.type !== 'move' || !player || !Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return;
    const bound = n => Math.max(0.03, Math.min(0.97, n));
    player.x = bound(msg.x);
    player.y = bound(msg.y);
  });
});
const frames = setInterval(() => {
  for (const room of rooms.values()) {
    const state = snapshot(room);
    for (const ws of room.players.keys()) send(ws, state);
  }
}, 100);
server.on('close', () => clearInterval(frames));
server.listen(Number(process.env.PORT || 8080), lanHost || undefined);
