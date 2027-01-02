// Public accounts require signed VK launch data. Local play uses isolated keys.
import {harborStore} from './harbor-store.mjs';
import {randomBytes,randomInt} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync, renameSync} from 'node:fs';
import {resolve} from 'node:path';
import words from './inscription.js';
const token=()=>randomBytes(24).toString('hex');
const now=()=>Date.now();
function demand(ok,message='Действие недоступно'){if(!ok)throw Error(message)}
function number(n,min,max){demand(Number.isSafeInteger(n)&&n>=min&&n<=max,'Неверное число');return n}
function clean(s,n){const err=words.check(s,n);demand(!err,err);return s}
function portrait(v={}){
  const cls=['monk','mage','warrior','guardian','wanderer','priest','archer','rogue'].includes(v.cls)?v.cls:'wanderer';
  const looks={};
  for(const key of ['cut','tone','face','locks','beard','suit','dye','color'])if(Number.isInteger(v.appearance?.[key]))looks[key]=number(v.appearance[key],0,18);
  const clothes={};
  for(const key of ['weapon','off','armor','boots','gloves','helm','pants','shoulders','amulet','ring']){
    const t=v.clothes?.[key];if(!t)continue;
    clothes[key]={tier:number(t.tier,0,6),wt:number(t.wt||0,0,8),ot:number(t.ot||0,0,4),id:number(t.id||0,0,1000000000),plus:number(t.plus||0,0,10),skin:number(t.skin||0,0,24),tint:number(t.tint||0,0,0xffffff)};
  }
  return {cls,gen:v.gen==='f'?'f':'m',appearance:looks,clothes,fold:!!v.fold,wings:v.wings?number(v.wings,1,3):0,cloak:!!v.cloak};
}
const initial=()=>({users:{},stones:{},lots:{},reports:[],gifts:[]});
const publicStone=s=>({id:s.id,name:s.name,depth:s.depth,level:s.level,words:s.words,look:s.look,stamp:s.stamp});
export function createHarbor(file=process.env.OSTROV_HARBOR_STORE,{verify,env=process.env,storage}={}){
  const local=env.OSTROV_LAN_HOST==='127.0.0.1';
  const hosts=(env.OSTROV_HARBOR_ORIGINS||'').split(',').map(s=>s.trim()).filter(v=>/^https:\/\/[a-z0-9.-]+$/.test(v));
  // One owner only. Never infer identity from a character name, VK alias or
  // payment exemptions. Reject accidentally configured lists of moderators.
  const ownerId=(env.OSTROV_HARBOR_MODERATORS||'').trim();
  // A misconfigured harbor must not prevent the existing co-op rooms from starting.
  let remote=null;
  if(!local)try{remote=storage??harborStore(env)}catch{console.warn('Проверь настройки хранилища гавани.')}
  const configured=local||!!(hosts.length&&verify&&remote&&/^[1-9]\d{0,15}$/.test(ownerId));
  let ready=local,writing=false,queue=Promise.resolve(),pending=0;
  const users=new Map(), buckets=new Map();
  const path=local&&file?resolve(file):null;
  let db=path&&existsSync(path)?JSON.parse(readFileSync(path,'utf8')):initial();
  async function restore(){
    if(!configured||!remote)return;
    try{db=await remote.read();ready=true}
    catch{
      ready=false;console.warn('Гавань недоступна. Проверь хранилище.');
      // Remain closed until a fresh snapshot is available, even after a cold start.
      setTimeout(()=>{queue=queue.then(restore)},30000).unref();
    }
  }
  if(!local)queue=restore();
  function identity(raw){
    const id=verify(raw);
    const issued=typeof id==='string'?Number(new URLSearchParams(raw).get('vk_ts')):0;
    const age=now()/1000-issued;
    demand(typeof id==='string'&&Number.isSafeInteger(issued)&&age>=-60&&age<86400,'Заново открой игру через ВК.');
    return id
  }
  const day=86400000,clients=()=>[...users.values()].filter(x=>x.inTown&&now()-x.seen<15000);
  const account=id=>Object.values(db.users).find(v=>v.id===id);
  const item=(skin=randomInt(1,24))=>({id:token().slice(0,20),skin});
  const invite=new Map(),groups=new Map(),duels=new Map();
  function depart(who){
    if(!who?.inTown)return;
    who.inTown=false;
    const id=who.id,d=duels.get(id);
    if(d?.live){const b=duels.get(d.other);if(b){b.live=false;b.left=true}}
    duels.delete(id);groups.delete(id);
    for(const [to,r] of invite)if(to===id||r.from===id)invite.delete(to);
  }
  function collect(){
    const due=Object.values(db.lots).filter(l=>l.until<=now());
    if(!due.length)return;
    transaction(()=>{for(const l of due)settle(l)})
  }
  function settle(l){
    const seller=account(l.owner),winner=l.bidder?account(l.bidder):seller;
    if(l.bidder)seller.coins+=l.price;
    winner.bag.push(l.item);
    delete db.lots[l.id];
  }
  function pack(id){
    const a=account(id);
    return {bag:a.bag,coins:a.coins,transfer:a.transfer||0,friends:a.friends,mail:a.mail,seals:a.seals||0,clue:a.clue,scouted:a.scouted,opened:a.opened,treasure:a.treasure};
  }
  function person(p){
    return {name:p.name,look:p.look,id:p.id,x:p.x,z:p.z,group:groups.get(p.id)};
  }
  function persist(){
    if(remote){writing=true;return}
    if(!path)return;
    writeFileSync(path+'.new',JSON.stringify(db),{mode:0o600});renameSync(path+'.new',path);
  }
  function transaction(fn){
    const previous=db;
    db=structuredClone(db);
    try{const result=fn();persist();return result}catch(err){db=previous;throw err}
  }
  const send=(ws,data)=>{if(ws.readyState===1&&ws.bufferedAmount<128000)ws.send(JSON.stringify(data))};
  function budget(key,max,interval){
    if(buckets.size>5000)for(const [k,v] of buckets)if(v.until<=now())buckets.delete(k);
    let b=buckets.get(key);if(!b||b.until<=now())buckets.set(key,b={left:max,until:now()+interval});
    demand(--b.left>=0,'Слишком часто. Сделай паузу.');
  }
  function handle(ws,m,ip){
    const who=users.get(ws);
    // A suspended tab may leave its socket open indefinitely. Release its duel,
    // group and invitations before processing any further actions in the square.
    for(const p of users.values())if(p.inTown&&now()-p.seen>=15000)depart(p);
    if(m.act==='hello'){
      demand(!who);
      const vk=local?null:identity(m.launch);
      let key=local?m.key:'vk:'+vk;
      if(local?!key:!Object.hasOwn(db.users,key)){
        budget('signup'+ip,24,60000);
        demand(Object.keys(db.users).length<5000,'Гавань заполнена.');
        if(local)key=token();
        transaction(()=>{db.users[key]={id:token().slice(0,20),hidden:[],friends:[],bag:[item(),item()],coins:100,mail:[]}});
      }
      if(local)demand(typeof key==='string'&&/^[a-f0-9]{48}$/.test(key)&&Object.hasOwn(db.users,key),'Нужен сохранённый ключ гавани.');
      const id=db.users[key].id,moderator=!local&&vk===ownerId;
      users.set(ws,{key,id,moderator,expires:local?Infinity:Number(new URLSearchParams(m.launch).get('vk_ts'))*1000+day});
      return local?{id,key}:{id,moderator};
    }
    demand(who);
    demand(now()<who.expires,'Заново открой игру через ВК.');
    const key=who.key,uid=who.id,me=()=>db.users[key];
    if(!local)budget('owner'+uid,60,5000);
    if(m.act==='review'||m.act==='moderate'){
      demand(who.moderator,'Нужен доступ модератора.');
      const count=s=>db.reports.filter(r=>r.id===s.id).length;
      if(m.act==='review')return Object.values(db.stones)
        .filter(s=>s.owner!==uid&&(s.status==='pending'||count(s)))
        .sort((a,b)=>a.stamp-b.stamp).slice(0,30)
        .map(s=>({...publicStone(s),revision:s.revision,reports:count(s)}));
      const s=typeof m.id==='string'&&Object.hasOwn(db.stones,m.id)&&db.stones[m.id];
      demand(s&&s.owner!==uid&&s.revision===m.revision&&['approve','reject'].includes(m.verdict),'Обнови очередь.');
      return transaction(()=>{
        const row=db.stones[m.id];
        row.hidden=m.verdict!=='approve';row.status=row.hidden?'rejected':'approved';
        row.revision++;row.reviewedBy=uid;row.reviewedAt=now();
        db.reports=db.reports.filter(v=>v.id!==m.id);return true
      })
    }
    if(m.act==='legacy'){
      budget('gift'+uid,4,60000);
      return transaction(()=>{
        const run=clean(m.run,64),name=clean(m.name,24);
        const gifts=db.gifts??=[];
        const old=gifts.find(g=>g.by===uid&&g.run===run);
        if(old)return {gift:old.kind};
        // Client deaths never mint currency or items. A signed account can
        // assign its daily memorial only to a run registered at the pier.
        if(!local){
          const visit=me().voyages?.find(v=>v.run===run);
          demand(visit&&visit.name===name,'Герой должен при жизни посетить гавань в ВК.');
          me().voyages=me().voyages.filter(v=>v.run!==run);
        }
        demand(!gifts.some(g=>g.by===uid&&g.at>now()-day),'Сегодня твой дар уже принят Мирой.');
        const kind=randomInt(10)===0?'key':'charm';
        gifts.push({by:uid,name,run,kind,at:now(),to:null});
        return {gift:kind}
      })
    }
    if(m.act==='arrive'){
      const name=clean(m.name,24),look=portrait(m.look);
      for(const p of users.values())if(p!==who&&p.inTown&&p.id===uid){
        demand(now()-p.seen>=15000,'Твой герой уже в гавани в другой вкладке.');depart(p)
      }
      demand(clients().length<24||who.inTown,'Площадь заполнена.');
      if(!local&&m.run){
        demand(typeof m.run==='string'&&/^[a-z0-9]{6,20}-[a-z0-9]{3,30}$/.test(m.run));
        if(!me().voyages?.some(v=>v.run===m.run)&&!db.gifts.some(g=>g.by===uid&&g.run===m.run)){
          budget('voyage'+uid,10,60000);
          transaction(()=>{me().voyages=[{run:m.run,name},...(me().voyages||[])].slice(0,30)})
        }
      }
      if(!who.inTown){
        const present=clients();
        const slots=[[0,1.65],[1.65,1.5],[-1.65,1.5],[1.8,0],[0,3.2],[1.6,3.2],[-1.6,3.2]];
        const [x,z]=slots.find(([x,z])=>present.every(v=>Math.hypot(v.x-x,v.z-z)>1.2))||slots[present.length%slots.length];
        Object.assign(who,{inTown:true,seen:now(),x,z,credit:2})
      }
      Object.assign(who,{name,look});
      return {...pack(uid),spawn:{x:who.x,z:who.z},fullPier:true}
    }
    if(m.act==='depart'){depart(who);return true}
    demand(who.inTown||['read','words','remove','hide','report'].includes(m.act),'Сначала войди в гавань.');
    const near=(x,z)=>Math.hypot(who.x-x,who.z-z)<2.35;
    if(m.act==='seal'){
      const n=number(m.index,0,2);
      demand(near(...[[0,0],[4,-4],[-4,-4]][n]),'Подойди к печати.');
      if(me().seals&(1<<n))return pack(uid);
      return transaction(()=>{
        me().seals=(me().seals||0)|(1<<n);
        if(me().seals===7)me().clue=true;
        return pack(uid)
      })
    }
    if(m.act==='visit'){
      demand(near(0,0),'Подойди к Мире.');
      if(me().received&&now()-me().received<day||!db.gifts.some(g=>!g.to&&g.by!==uid))return pack(uid);
      return transaction(()=>{
        const gifts=db.gifts||[];
        const gift=(!me().received||now()-me().received>=day)&&gifts.find(g=>!g.to&&g.by!==uid);
        if(gift){gift.to=uid;me().received=now();me().mail.push({kind:gift.kind,from:gift.name});if(gift.kind==='key')me().clue=true}
        return {newGift:gift?.name,...pack(uid)}
      })
    }
    if(m.act==='clue'){
      return transaction(()=>{demand(me().clue&&near(0,0));me().scouted=true;return pack(uid)})
    }
    if(m.act==='crypt'){
      return transaction(()=>{
        demand(me().clue&&me().scouted&&near(-7,6),'Проверь ключ и координаты входа.');
        me().opened=true;return pack(uid)
      })
    }
    if(m.act==='chest'){
      return transaction(()=>{
        demand(me().opened&&!me().treasure&&near(-7,6),'Проверь саркофаг.');
        demand(m.code==='312','Свет погас. Вспомни рисунок Миры.');
        me().treasure=true;me().bag.push(item(24));return pack(uid)
      })
    }
    if(m.act==='walk'){
      const x=number(m.x,-200,200)/10,z=number(m.z,-200,200)/10;
      if(!local){
        const distance=Math.hypot(who.x-x,who.z-z);
        const available=Math.min(24,who.credit+Math.max(0,now()-who.seen)*.0085);
        // Keep the old square accessible. Only the narrow wooden deck continues into the sea.
        const maxZ=Math.abs(x)<=1.2?14.1:9.4;
        demand(Math.abs(x)<=8.4&&z>=-7.6&&z<=maxZ&&distance<=available,'Подойди ближе.');
        who.credit=available-distance;
      }
      who.x=x;who.z=z;who.seen=now();
      const request=invite.get(uid);
      if(request&&request.until<now())invite.delete(uid);
      const champions=Object.values(db.wins||{}).sort((a,b)=>b.points-a.points).slice(0,3);
      return {champions,people:clients().filter(p=>p.id!==uid).slice(0,23).map(person),invite:invite.get(uid),group:groups.get(uid),duel:duels.get(uid),lamps:(db.gifts||[]).slice(-5).map(g=>g.name)}
    }
    if(m.act==='invite'){
      const to=clients().find(v=>v.id===m.to&&v.id!==uid);
      demand(to&&['friend','team','duel'].includes(m.mode),'Игрок ушёл.');
      budget('inv'+uid,8,60000);
      demand(!invite.has(to.id)&&!duels.get(uid)?.live&&!duels.get(to.id)?.live);
      invite.set(to.id,{id:token().slice(0,20),from:uid,name:who.name,mode:m.mode,until:now()+30000});return true;
    }
    if(m.act==='reply'){
      const r=invite.get(uid);
      demand(r&&m.id===r.id&&r.until>now()&&clients().some(v=>v.id===r.from),'Приглашение истекло.');
      invite.delete(uid);
      if(!m.yes)return true;
      if(r.mode==='friend')transaction(()=>{
        for(const [a,b] of [[uid,r.from],[r.from,uid]]){
          const user=account(a);if(!user.friends.includes(b))user.friends.push(b)
        }
      });
      if(r.mode==='team'){
        const g=groups.get(r.from)||token().slice(0,6);
        demand([...groups.values()].filter(x=>x===g).length<4);
        groups.set(uid,g);groups.set(r.from,g);
      }
      if(r.mode==='duel'){
        demand(!duels.get(uid)?.live&&!duels.get(r.from)?.live);
        for(const [to,p] of invite)if([uid,r.from].includes(to)||[uid,r.from].includes(p.from))invite.delete(to);
        for(const [a,b] of [[uid,r.from],[r.from,uid]])duels.set(a,{id:r.id,other:b,live:true,points:0,foe:0,turn:1})
      }
      return pack(uid);
    }
    if(m.act==='leaveGroup'){groups.delete(uid);return true}
    if(m.act==='move'||m.act==='yield'){
      const a=duels.get(uid),b=duels.get(a?.other);
      demand(a?.live&&m.id===a.id&&b?.other===uid&&b?.live);
      if(m.act==='yield'){b.points=2;a.foe=2;a.live=b.live=false;return true}
      demand(!a.choice&&m.round===a.turn);
      a.choice=number(m.choice,1,3);
      if(b.choice){
        const x=(a.choice-b.choice+3)%3;
        if(x===1){a.points++;b.foe++}else if(x===2){b.points++;a.foe++}
        a.live=b.live=Math.max(a.points,b.points)<2;a.turn++;b.turn++;a.choice=b.choice=0;
        if(!a.live)transaction(()=>{
          const winner=a.points===2?who:clients().find(p=>p.id===a.other);
          if(!winner)return;
          const wins=db.wins??={};
          wins[winner.id]={name:winner.name,look:winner.look,points:1+(wins[winner.id]?.points||0)}
        })
      }
      return true
    }
    if(m.act==='trade'){
      collect();
      const lots=Object.values(db.lots);
      return {...pack(uid),lots:[...lots.filter(l=>l.owner===uid||l.to===uid||l.bidder===uid),
        ...lots.filter(l=>!l.to&&l.owner!==uid&&l.bidder!==uid).slice(-150)]}
    }
    if(['list','cancel','bid','buy','gold'].includes(m.act)){
      budget('trade'+uid,45,60000);collect();
      return transaction(()=>{
        const user=me();
        if(m.act==='gold'){
          const other=account(m.to),amount=number(m.amount,1,1000000);
          if(!local)demand(m.transfer===(user.transfer||0),'Обнови баланс перед переводом.');
          user.transfer=(user.transfer||0)+1;
          demand(other&&other.id!==uid&&user.coins>=amount);user.coins-=amount;other.coins+=amount;return true
        }
        if(m.act==='list'){
          const j=user.bag.findIndex(x=>x.id===m.item);
          demand(j>=0&&Object.values(db.lots).filter(l=>l.owner===uid).length<10,'Предмет недоступен.');
          if(m.to)demand(m.to!==uid&&account(m.to));
          const id=token().slice(0,22),bid=number(m.price,1,1000000);
          db.lots[id]={id,owner:uid,to:m.to||null,name:who.name,item:user.bag.splice(j,1)[0],price:bid,buy:number(m.buy,bid,1000000),until:now()+day};
          return {id}
        }
        const l=Object.values(db.lots).find(x=>x.id===m.id);
        demand(l,'Торги закончены.');
        if(m.act==='cancel'){demand(l.owner===uid&&!l.bidder);settle(l);return true}
        demand(l.owner!==uid&&(!l.to||l.to===uid));
        const n=m.act==='buy'?l.buy:number(m.amount,l.price+(l.bidder?1:0),l.buy);
        if(l.bidder)account(l.bidder).coins+=l.price;
        demand(user.coins>=n,'Недостаточно монет гавани.');
        user.coins-=n;l.price=n;l.bidder=uid;
        if(n===l.buy)settle(l);return true;
      })
    }
    if(m.act==='read'){
      const d=number(m.depth,1,100000);
      return Object.values(db.stones).filter(s=>s.depth===d&&s.owner!==uid&&!me().hidden.includes(s.id)&&!s.hidden&&(local||s.status==='approved'))
        .sort((a,b)=>b.stamp-a.stamp).slice(0,12).map(publicStone);
    }
    if(m.act==='words'||m.act==='remove'){
      budget('inscribe'+ip,40,60000);
      return transaction(()=>{
        const id=m.id||token().slice(0,24);
        demand(typeof id==='string'&&/^[a-f0-9]{24}$/.test(id));
        if(m.id)demand(db.stones[id]?.owner===uid,'Изменить может только автор.');
        if(m.act==='remove'){demand(!!m.id);delete db.stones[id];db.reports=db.reports.filter(r=>r.id!==id);return true}
        const own=Object.values(db.stones).filter(s=>s.owner===uid);
        demand(m.id||own.length<50,'Уже опубликовано 50 надписей.');
        const old=db.stones[id];
        const record=old||{id,owner:uid,depth:number(m.depth,1,100000),level:number(m.level,1,1000000000),name:clean(m.name,24),look:portrait(m.look)};
        record.words=clean(m.words,600);record.stamp=now();db.stones[id]=record;
        if(!local){
          record.hidden=true;record.status='pending';record.revision=(record.revision||0)+1;
          db.reports=db.reports.filter(r=>r.id!==id);
        }
        return {id,status:record.status};
      });
    }
    if(m.act==='hide'||m.act==='report')return transaction(()=>{
      const s=typeof m.id==='string'&&Object.hasOwn(db.stones,m.id)&&db.stones[m.id];
      demand(s&&s.owner!==uid&&!s.hidden);
      if(!me().hidden.includes(s.id))me().hidden=[s.id,...me().hidden].slice(0,200);
      if(m.act==='report'&&!db.reports.some(r=>r.id===s.id&&r.by===uid)){
        db.reports=[{id:s.id,by:uid,time:now()},...db.reports].slice(0,500);
        if(!local)s.revision++;
        if(db.reports.filter(r=>r.id===s.id).length>=3){s.hidden=true;s.status='pending'}
      }
      return true;
    });
    throw Error('Нет такого действия');
  }
  // Only one snapshot may be in flight. A failed or ambiguous commit closes
  // all sessions before loading durable state again. Never acknowledge early.
  async function execute(ws,m,ip){
    if(ws.readyState!==1)return;
    const req=m.req;
    if(!ready){send(ws,{req,ok:false,error:'Хранилище гавани недоступно.'});return}
    let reply;
    writing=false;
    try{reply={req,ok:true,data:handle(ws,m,ip)}}
    catch(e){reply={req,ok:false,error:e.code||e instanceof TypeError?'Ошибка действия':String(e.message).slice(0,92)}}
    if(writing){
      try{await remote.save(db)}
      catch{
        ready=false;
        send(ws,{req,ok:false,error:'Проверь состояние гавани после подключения.'});
        for(const active of users.keys())active.close(1011);
        groups.clear();duels.clear();invite.clear();
        await restore();return;
      }
    }
    send(ws,reply)
  }
  const accept=(ws,req)=>{
    const from=req.headers.origin||'',ip=req.socket.remoteAddress;
    ws.on('error',()=>{});
    if(!configured||(local?from!=='http://127.0.0.1:'+req.socket.localPort:!hosts.includes(from))){
      ws.close(1008);return
    }
    const timer=setTimeout(()=>{if(!users.has(ws))ws.close(1008)},15000);
    timer.unref();
    const disconnect=()=>{clearTimeout(timer);const p=users.get(ws);if(p?.inTown)depart(p);users.delete(ws)};
    ws.on('error',disconnect);ws.on('close',disconnect);
    ws.on('message',(buf,binary)=>{
      let id;
      try{
        budget(ip,120,1000);demand(!binary&&buf.length<=10000&&pending<100);
        const m=JSON.parse(buf.toString());id=number(m.req,1,2147483647);
        demand(typeof m.act==='string');
        pending++;
        queue=queue.then(()=>execute(ws,m,ip)).catch(()=>ws.close(1011)).finally(()=>{pending--});
      }catch{send(ws,{req:id,ok:false,error:'Проверь запрос и повтори позже.'})}
    });
  };
  accept.ready=()=>ready;
  return accept;
}
