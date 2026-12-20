import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createOstrovAutoAllAccess } from './ostrov-auto-all.mjs';
import { createAutoAllPayments } from './auto-all-payments.mjs';
import { createVkAutoAllPayments } from './vk-auto-all-payments.mjs';

import { createAutoCodes } from './auto-all-codes.mjs';

const autoCodes = createAutoCodes(process.env);
const lanHost = process.env.OSTROV_LAN_HOST;
const site = fileURLToPath(new URL('../site', import.meta.url));
const confirmedAutoAll = new Set((process.env.OSTROV_AUTO_ALL_PAID_IDS || '').split(',').map(id => id.trim()).filter(id => /^[1-9]\d*$/.test(id)));
const autoPayments = process.env.OSTROV_ENABLE_RUB_CHECKOUT === '1' ? createAutoAllPayments(process.env) : null;
const vkPayments = createVkAutoAllPayments(process.env);
const checkAutoAll = process.env.VK_APP_SECRET && createOstrovAutoAllAccess({
  secret: process.env.VK_APP_SECRET,
  hasPaidAccess: async id => confirmedAutoAll.has(id) ||
    (vkPayments && await vkPayments.hasAccess(id)) || (autoPayments ? await autoPayments.hasAccess(id) : false)
});
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  if (req.url === '/health') { res.writeHead(200).end(); return; }
  if (['/auto-all/redeem', '/auto-all/access', '/auto-all/checkout', '/auto-all/yookassa', '/auto-all/vk-payment'].includes(req.url) && req.method === 'POST') {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };
    if (!checkAutoAll) { res.writeHead(503, headers).end('{}'); return; }
    try {
      let raw = '';
      for await (const chunk of req) {
        raw += chunk.toString();
        if (raw.length > 8192) { res.writeHead(413, headers).end('{}'); return; }
      }
      if (req.url === '/auto-all/vk-payment') {
        if (!vkPayments) { res.writeHead(503, headers).end('{}'); return; }
        const result = await vkPayments.callback(raw);
        res.writeHead(200, headers).end(JSON.stringify(result));
        return;
      }
      if (req.url === '/auto-all/yookassa') {
        if (!autoPayments) { res.writeHead(503, headers).end('{}'); return; }
        await autoPayments.webhook(JSON.parse(raw));
        res.writeHead(200, headers).end('{}');
        return;
      }
      const id = checkAutoAll.verifyUser(raw);
      if (typeof id !== 'string') { res.writeHead(401, headers).end('{}'); return; }
      if (req.url === '/auto-all/redeem') {
        if (!autoCodes) { res.writeHead(503, headers).end('{}'); return; }
        const code = new URLSearchParams(raw).get('promo') || '';
        const expiresAt = await autoCodes.redeem(id, code);
        res.writeHead(expiresAt ? 200 : 404, headers).end(JSON.stringify({ expiresAt }));
        return;
      }
      const access = await checkAutoAll(raw);
      const expiresAt = autoCodes && req.url === '/auto-all/access'
        ? await autoCodes.expiresAt(id).catch(() => null) : null;
      if (req.url === '/auto-all/access' || access.unlocked) {
        res.writeHead(200, headers).end(JSON.stringify({ ...access, expiresAt, priceVotes: vkPayments?.price || null }));
      } else if (autoPayments) {
        res.writeHead(200, headers).end(JSON.stringify(await autoPayments.checkout(id)));
      } else res.writeHead(503, headers).end('{}');
    } catch { res.writeHead(503, headers).end('{}'); }
    return;
  }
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
const distance = (a, b) => Math.hypot((a.x - b.x) * 30, (a.y - b.y) * 21);
const bound = n => Math.max(0.03, Math.min(0.97, n));
// Те же четыре дома, которые buildVillageHouses ставит вокруг лагеря (4.2, -1.8).
const villageHouses = [-0.7, 9.1].flatMap(x => [-6.7, 3.1].map(z => ({ x: x / 30 + 0.5, y: z / 21 + 0.5 })));
function moveVillage(actor, goal, step) {
  const gap = distance(actor, goal);
  if (!gap || step <= 0) return;
  const dx = (goal.x - actor.x) * 30 / gap, dz = (goal.y - actor.y) * 21 / gap;
  const length = Math.min(gap, step);
  for (const turn of [0, 0.7, -0.7, 1.25, -1.25]) {
    const c = Math.cos(turn), s = Math.sin(turn);
    const next = { x: bound(actor.x + (dx*c-dz*s)*length/30), y: bound(actor.y + (dx*s+dz*c)*length/21) };
    if (villageHouses.some(house => distance(next, house) < 1.9 && distance(next, house) <= distance(actor, house))) continue;
    actor.x = next.x;
    actor.y = next.y;
    return;
  }
}
const weakestHero = room => [...room.players.values()].reduce((a, b) => a.level <= b.level ? a : b);
const send = (ws, data) => {
  if (ws.readyState === 1 && ws.bufferedAmount < 65536) ws.send(JSON.stringify(data));
};
function nextWave(room, now) {
  room.wave++;
  const weakest = weakestHero(room);
  room.level = weakest.level;
  room.depth = weakest.depth;
  const count = Math.min(12, room.players.size + room.wave + 1);
  const hp = 42 + room.wave * 9 + Math.floor(Math.log2(room.level + 1) * 4);
  room.mobs = Array.from({ length: count }, (_, i) => {
    const angle = 2 * Math.PI * i / count;
    return { id: room.wave + ':' + i, x: 0.5 + 0.36 * Math.cos(angle),
      y: 0.5 + 0.36 * Math.sin(angle), hp, maxHp: hp, attackAt: now + 1300 };
  });
  room.nextWaveAt = 0;
}
function simulate(room, now) {
  if (!room.mobs.length && now >= room.nextWaveAt) nextWave(room, now);
  const players = [...room.players.values()];
  for (const p of players) {
    if (!p.hp && now >= p.reviveAt) { p.hp = 100; p.x = 0.5; p.y = 0.5; }
    p.loot = p.loot.filter(drop => drop.expires > now);
  }
  for (const mob of room.mobs) {
    let target, nearest = Infinity;
    for (const p of players) {
      if (!p.hp) continue;
      const gap = distance(mob, p);
      if (gap < nearest) { target = p; nearest = gap; }
    }
    if (!target) continue;
    if (nearest > 1.15) {
      moveVillage(mob, target, 0.16);
    } else if (now >= mob.attackAt) {
      target.hp = Math.max(0, target.hp - Math.min(18, 5 + room.wave));
      if (!target.hp) target.reviveAt = now + 3000;
      mob.attackAt = now + 900;
    }
  }
}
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
    if (msg.type === 'create' || msg.type === 'join' || msg.type === 'quick') {
      if (ws.room) return;
      let room = msg.type === 'join' ? rooms.get(msg.code) : undefined;
      if (msg.type === 'quick') {
        room = [...rooms.values()].filter(r => r.public && r.players.size < 4)
          .sort((a, b) => b.players.size - a.players.size)[0];
      }
      if (!room && msg.type !== 'join') {
        let code;
        do { code = randomBytes(3).toString('hex'); } while (rooms.has(code));
        room = { code, public: msg.type === 'quick' || msg.public === true, players: new Map(), mobs: [], wave: 0, nextWaveAt: now + 3000 };
      }
      if (!room || room.players.size >= 4) {
        send(ws, { type: 'error', message: 'Комната исчезла или уже заполнена.' });
        return;
      }
      const stat = n => Number.isSafeInteger(n) && n > 0 ? Math.min(n, 10000000) : 1;
      const index = [0, 1, 2, 3].find(i => ![...room.players.values()].some(p => p.index === i));
      room.players.set(ws, { id: ws.id, index, level: stat(msg.level), depth: stat(msg.depth),
        x: 0.45 + 0.10 * (index % 2), y: 0.46 + 0.08 * Math.floor(index / 2),
        hp: 100, gold: 0, loot: [], attackAt: 0, moveAt: now });
      if (!room.wave) Object.assign(room, { level: weakestHero(room).level, depth: weakestHero(room).depth });
      rooms.set(room.code, room);
      ws.room = room;
      send(ws, { type: 'joined', id: ws.id, code: room.code });
      return;
    }
    const room = ws.room;
    const player = room && room.players.get(ws);
    if (!player || !player.hp) return;
    if (msg.type === 'move' && Number.isFinite(msg.x) && Number.isFinite(msg.y)) {
      const goal = { x: bound(msg.x), y: bound(msg.y) };
      moveVillage(player, goal, Math.min(150, now - player.moveAt) * 0.0075);
      player.moveAt = now;
    } else if (msg.type === 'attack' && now >= player.attackAt) {
      const mob = room.mobs.find(m => m.id === msg.id);
      if (!mob || distance(player, mob) > 2.45) return;
      player.attackAt = now + 420;
      mob.hp = Math.max(0, mob.hp - 20);
      if (mob.hp) return;
      room.mobs = room.mobs.filter(m => m !== mob);
      for (const participant of room.players.values()) {
        participant.loot.push({ id: mob.id, x: mob.x, y: mob.y, gold: 7 + room.wave * 3, expires: now + 60000 });
      }
      if (!room.mobs.length) room.nextWaveAt = now + 3500;
    } else if (msg.type === 'collect') {
      const index = player.loot.findIndex(drop => drop.id === msg.id && drop.expires > now && distance(player, drop) < 1.8);
      if (index >= 0) player.gold += player.loot.splice(index, 1)[0].gold;
    }
  });
});
const frames = setInterval(() => {
  for (const room of rooms.values()) {
    simulate(room, Date.now());
    const players = [...room.players.values()].map(({ id, x, y, hp }) => ({ id, x, y, hp }));
    const state = { type: 'state', code: room.code, players, level: room.level, depth: room.depth,
      wave: room.wave, mobs: room.mobs };
    for (const [ws, player] of room.players) send(ws, { ...state, loot: player.loot, gold: player.gold });
  }
}, 100);
server.on('close', () => clearInterval(frames));
server.listen(Number(process.env.PORT || 8080), lanHost || undefined);
