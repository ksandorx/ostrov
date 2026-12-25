import {randomBytes} from 'node:crypto';

const raids=new Map();
const send=(s,m)=>{if(s.readyState===1&&s.bufferedAmount<16384)s.send(JSON.stringify(m))};
const titles=['Страж склепа','Некромант','Ледяной исполин','Пепельная виверна'];
function advance(r,at){
  r.stage=at;
  r.hp=r.max=[96,144,360,400][at];
  r.next=Date.now()+5000;
  r.round=0;
}
function notify(r){
  const party=[...r.members.values()];
  for(const [s,p] of r.members)send(s,{event:'raid',name:titles[r.stage],hp:r.hp,max:r.max,
    party:party.map(q=>[q.name,q.hp]),self:p.hp,shield:p.guard,energy:p.energy,
    hit:r.next-Date.now(),heavy:r.round%2===1,waiting:!r.started});
}
function finish(r,win){
  raids.delete(r.key);
  for(const [s,p] of r.members){
    send(s,{event:'end',win,earned:win&&p.actions>=2,world:r.world});
    s.close();
  }
  r.members.clear();
}
export function enterRaid(s){
  const fail=text=>{send(s,{event:'error',text});s.close()};
  let room;
  const timer=setTimeout(()=>{if(!room)s.close()},10000);
  s.on('error',()=>s.close());
  s.on('close',()=>{
    clearTimeout(timer);
    if(!room||!room.members.delete(s))return;
    if(!room.members.size)raids.delete(room.key);
    else if(room.started&&!room.world&&room.members.size<2)finish(room,false);
    else notify(room);
  });
  s.on('message',raw=>{
    let m;try{m=JSON.parse(raw)}catch{return}
    if(!m||typeof m!=='object'||s.readyState!==1)return;
    const now=Date.now();
    if(!room){
      if(m.action==='found'){send(s,{event:'guild',code:randomBytes(5).toString('hex').toUpperCase()});s.close();return}
      const world=m.action==='world';
      if(!world&&(m.action!=='crypt'||typeof m.code!=='string'||!/^[A-F0-9]{10}$/.test(m.code)))return fail('Проверь код гильдии');
      const key=world?'world':m.code;
      let r=raids.get(key);
      if(!r){
        r={key,world,members:new Map(),created:now,started:false};
        advance(r,world?2+Math.floor(now/300000)%2:0);raids.set(key,r);
      }
      if(r.members.size>=(world?16:4))return fail('Отряд полон');
      if(!world&&r.started)return fail('Отряд уже в склепе');
      room=r;
      r.members.set(s,{name:String(m.name||'Герой').slice(0,20),hp:100,energy:1,actions:0,ready:0,guard:false});
      if(world&&!r.started){r.started=true;r.next=now+5000}
      notify(r);return;
    }
    const r=room,p=r.members.get(s);
    if(!p||p.hp<=0||p.ready>now)return;
    if(!r.started){
      if(m.action==='start'&&r.members.size>=2){r.started=true;r.next=now+5000;notify(r)}
      return;
    }
    if(m.action==='strike'){
      r.hp=Math.max(0,r.hp-(p.energy===3?24:12));p.energy=p.energy===3?0:p.energy+1;
    }else if(m.action==='guard'&&!p.guard)p.guard=true;
    else if(m.action==='heal'&&p.energy>=2){
      p.energy-=2;
      for(const q of r.members.values())if(q.hp)q.hp=Math.min(100,q.hp+28);
    }else return;
    p.actions++;p.ready=now+800;
    if(!r.hp){
      if(r.stage===0)advance(r,1);
      else return finish(r,true);
    }
    notify(r);
  });
}
setInterval(()=>{
  const now=Date.now();
  for(const r of raids.values()){
    if(now-r.created>600000){finish(r,false);continue}
    if(!r.started||now<r.next)continue;
    for(const q of r.members.values()){
      q.hp=Math.max(0,q.hp-(q.guard?2:r.round%2?48:18));q.guard=false;
    }
    r.round++;r.next=now+5000;
    if([...r.members.values()].every(p=>!p.hp))finish(r,false);
    else notify(r);
  }
},200).unref();
