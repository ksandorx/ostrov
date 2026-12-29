import {createHarbor} from './harbor.mjs';
import {health as seasonHealth} from './season-health.mjs';
import {enterRaid} from './kingdom.mjs';
import {WatchRoad} from './watch-road.mjs';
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
const harborSocket=createHarbor(undefined,{verify:checkAutoAll?.verifyUser});
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  if (req.url === '/season/health') return seasonHealth(req,res);
  if(req.url==='/harbor/health' && req.method==='GET'){
    const ready=harborSocket.ready();
    res.writeHead(ready?200:503,{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':'*'});
    res.end(JSON.stringify({version:'4.4.0',protocol:1,ready}));return;
  }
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
    if(lanHost==='127.0.0.1'&&path==='/coop-config.json'){
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({url:'ws://127.0.0.1:'+server.address().port+'/coop'}));return;
    }
    const file = resolve(site, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(site + sep) || !(await stat(file)).isFile()) throw new Error();
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file).on('error', () => res.destroy()).pipe(res);
  } catch {
    res.writeHead(404).end();
  }
});
const sockets = new WebSocketServer({ server, path: '/coop', maxPayload: 10000 });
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
const species=new Set(['slime','rabbit','wolf','owl','fox','turtle','dragon','lynx','stag','raccoon']);
function readPets(input){
  if(!Array.isArray(input))return [];
  return input.slice(0,3).filter(p=>p && species.has(p.kind)).map(p=>({
    kind:p.kind,color:Number.isInteger(p.color)&&p.color>=0&&p.color<=11?p.color:0,
    ...(p.kind==='dragon'&&Number.isInteger(p.stage)&&p.stage>=0&&p.stage<=3?{stage:p.stage}:{}),
    size:Number.isFinite(p.size)?Math.max(.15,Math.min(2.7,p.size)):1
  }));
}
function followPets(p){
  const angle=p.facing||0, cos=Math.cos(angle), sin=Math.sin(angle);
  p.pets.forEach((pet,i)=>{
    const side=[1.55,-2,3.2][i],back=[3,3.8,4.1][i];
    const x=bound(p.x+(cos*side-sin*back)/30),y=bound(p.y-(sin*side+cos*back)/21);
    if(pet.x===undefined||distance(p,pet)>12){pet.x=x;pet.y=y}
    else moveVillage(pet,{x,y},.85);
  });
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
// Village presence is separate from four-person combat parties.
const villages = new Set();
// Cosmetic data is optional for clients from earlier releases.
const roomClasses = new Set(['wanderer','monk','warrior','guardian','mage','rogue','priest','archer']);
const appearanceLimits = {face:4,cut:4,locks:5,beard:3,suit:3,dye:6,color:6,tone:6};
function roomLook(msg) {
  if (!roomClasses.has(msg.cls)) return {};
  const appearance = {};
  for (const [key,max] of Object.entries(appearanceLimits)) {
    const n = msg.appearance?.[key];
    if (Number.isInteger(n) && n > 0 && n <= max) appearance[key] = n;
  }
  return {cls:msg.cls, gen:msg.gen === 'f' ? 'f' : 'm', appearance};
}
const hubLimit = 8;
function enterVillage(ws,msg) {
  let group = [...villages].find(g=>g.size<hubLimit);
  if(!group) villages.add(group=new Map());
  const slots = new Set([...group.values()].map(p=>p.slot));
  let slot=0;
  while(slots.has(slot))slot++;
  const name=String(msg.name||'').replace(/[<>\x00-\x1f]/g,'').trim().slice(0,16)||'Странник';
  const p={id:ws.id,slot,name,device:msg.device==='phone'?'phone':'pc',
    x:4.2+(slot%4-1.5)*1.3,z:-5.5-2*Math.floor(slot/4),face:Math.PI,pets:readPets(msg.pets)};
  group.road??=new WatchRoad();group.road.join(p.id);
  group.set(ws,p);
  ws.village=group;
  send(ws,{type:'welcome',...p,limit:hubLimit});
}
function villageMessage(ws,msg,now){
  const group=ws.village,p=group.get(ws);
  if(msg.type==='position' && [msg.x,msg.z,msg.face].every(Number.isFinite)){
    p.road=msg.road===true;
    if(p.road){p.x=Math.max(-179,Math.min(179,msg.x));p.z=Math.max(-179,Math.min(179,msg.z))}
    else{p.x=Math.max(-12,Math.min(10,msg.x));p.z=Math.max(-24,Math.min(6,msg.z))}
    p.face=msg.face%(Math.PI*2);
  }
  if(msg.type==='strike')group.road.strike(p,msg.id,now,msg);
  if(msg.type==='defend')group.road.defend(p,msg.action,now);
  if(msg.type==='pets')p.pets=readPets(msg.pets);
  if(msg.type==='say' && typeof msg.text==='string' && now-(ws.chatAt||0)>800){
    const text=msg.text.replace(/[\x00-\x1f]/g,' ').trim().slice(0,160);
    if(!text)return;
    ws.chatAt=now;
    for(const peer of group.keys())send(peer,{type:'say',name:p.name,text});
  }
}
function leave(ws) {
  if(ws.village){
    ws.village.road.leave(ws.id);ws.village.delete(ws);
    if(!ws.village.size)villages.delete(ws.village);
    ws.village=null;
  }
  if (!ws.room) return;
  const room = ws.room;
  room.players.delete(ws);
  if (!room.players.size) rooms.delete(room.code);
  ws.room = null;
}
sockets.on('connection', (ws,req) => {
  if(req.url==='/coop?harbor')return harborSocket(ws,req);
  ws.on('message',raw=>{if(raw.length>2048)ws.terminate()});
  if(req.url.split('?')[1]==='kingdom')return enterRaid(ws);
  ws.id = randomBytes(8).toString('hex');
  ws.on('error', () => leave(ws));
  ws.on('close', () => leave(ws));
  ws.on('message', raw => {
    if(raw.length>2048)return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    const now = Date.now();
    if(ws.village){
      if(msg.type==='position' && now-(ws.lastPos||0)<65)return;
      if(msg.type==='position')ws.lastPos=now;
      villageMessage(ws,msg,now);return;
    }
    if(!ws.room && msg.type==='village'){enterVillage(ws,msg);return}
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
          .sort((a,b)=>{
            const match=r=>Number(!!msg.name && [...r.players.values()].some(p=>p.name===msg.name && p.device!==msg.device));
            return match(b)-match(a)||b.players.size-a.players.size;
          })[0];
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
      room.players.set(ws, { id: ws.id, index, look:roomLook(msg), device:msg.device==="phone"?"phone":msg.device==="pc"?"pc":"", pets:readPets(msg.pets), waiting:msg.waiting===true, name:typeof msg.name==='string'?msg.name.replace(/[<>\x00-\x1f]/g,'').trim().slice(0,16):'', level: stat(msg.level), depth: stat(msg.depth),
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
    if(player && msg.type==='pets'){player.pets=readPets(msg.pets);return}
    if (!player || !player.hp) return;
    if (msg.type === 'move' && Number.isFinite(msg.x) && Number.isFinite(msg.y)) {
      const goal = { x: bound(msg.x), y: bound(msg.y) };
      player.facing=Math.atan2((goal.x-player.x)*30,(goal.y-player.y)*21);
      moveVillage(player, goal, Math.min(150, now - player.moveAt) * 0.0075);
      player.moveAt = now;
    } else if (msg.type === 'attack' && now >= player.attackAt) {
      const mob = room.mobs.find(m => m.id === msg.id);
      if (!mob || distance(player, mob) > 2.45) return;
      player.facing = Math.atan2((mob.x-player.x)*30,(mob.y-player.y)*21);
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
  for(const group of villages){
    const state={type:'village',players:[...group.values()]};
    const enemies=state.players.some(p=>p.road)?group.road.tick(state.players,Date.now()):[];
    for(const [peer,p] of group)send(peer,p.road?{...state,enemies,...group.road.personal(p)}:state);
  }
  for (const room of rooms.values()) {
    if(room.players.size>1)for(const member of room.players.values())member.waiting=false;
    if(![...room.players.values()].every(p=>p.waiting))simulate(room, Date.now());
    const players = [...room.players.values()].map(p=>{
      followPets(p);
      const {id,x,y,hp,name,pets,device}=p;
      const action = p.attackAt > Date.now() ? {strike:p.attackAt} : {};
      return {id,x,y,hp,name,pets,device,level:p.level,...p.look,...action,
        facing:Math.round((p.facing || 0)*100)/100};
    });
    const state = { type: 'state', public:room.public, code: room.code, players, level: room.level, depth: room.depth,
      wave: room.wave, mobs: room.mobs };
    for (const [ws, player] of room.players) send(ws, { ...state, loot: player.loot, gold: player.gold });
  }
}, 100);
server.on('close', () => clearInterval(frames));
server.listen(Number(process.env.PORT || 8080), lanHost || undefined);
