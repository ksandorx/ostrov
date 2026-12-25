// Same encounter rules in a private walk and on the village server.
export class WatchRoad {
  constructor(){
    this.patrols=[[-2,-16],[2,-22],[0,-49],[-40,-40],[40,0],[40,-80],[-40,-80],[0,40]];
    this.enemies=this.patrols.map(([x,z],id)=>({id,x,z,hp:72,hit:new Set(),next:0,back:0}));
    this.people=new Map();
  }
  join(id){this.people.set(id,{hp:100,next:0,skill:new Map(),guard:0,dash:0,heal:0,prizes:[],revive:0})}
  leave(id){this.people.delete(id);for(const m of this.enemies)m.hit.delete(id)}
  defend(p,action,now){
    const u=this.people.get(p.id);
    if(!u?.hp||!p.road)return;
    if(action==='slide'&&now>=u.dash){u.dash=now+1400;u.safe=now+270}
    if(action==='shield'&&now>=u.guard){u.guard=now+6000;u.protection=now+3500}
    if(action==='heal'&&now>=u.heal){u.heal=now+6000;u.hp=Math.min(100,u.hp+22)}
  }
  strike(p,id,now,hit={}){
    const u=this.people.get(p.id),m=this.enemies.find(a=>a.id===id);
    const skill=hit.skill===true;
    const reach=skill?23:hit.ranged===true?16:3.4;
    if(!u?.hp||!p.road||!m?.hp||Math.hypot(m.x-p.x,m.z-p.z)>reach)return;
    if(skill){
      if(now<(u.skill.get(id)||0))return;
      u.skill.set(id,now+145);
    }else{
      if(now<u.next)return;
      u.next=now+Math.min(850,Math.max(120,Number(hit.delay)||380));
    }
    const amount=Number.isFinite(hit.power)?Math.min(skill?54:36,Math.max(1,Math.round(hit.power))):24;
    m.hit.add(p.id);m.hp=Math.max(0,m.hp-amount);
    if(skill&&hit.stun&&now>=(m.resist||0)){m.stunned=now+1150;m.resist=now+4200;m.windup=0}
    if(m.hp===0){
      m.back=now+7500;
      for(const key of m.hit)this.people.get(key)?.prizes.push({x:m.x,z:m.z,gold:18+id,xp:12});
      m.hit.clear();
    }
  }
  tick(players,now){
    for(const p of players){
      const u=this.people.get(p.id);
      if(!u.hp&&now>=u.revive){u.hp=100;u.returned=true}
      if(!p.road)u.hp=100;
      if(u.hp&&now>u.revive+1800)u.hp=Math.min(100,u.hp+1);
    }
    for(const m of this.enemies){
      const [x,z]=this.patrols[m.id];
      if(!m.hp){
        if(now<m.back)continue;
        Object.assign(m,{hp:72,x:x+6,z,back:0,next:now+1200});
      }
      if(now<m.stunned)continue;
      if(m.windup){
        if(now<m.windup)continue;
        m.windup=0;
        for(const victim of players){
          const u=this.people.get(victim.id);
          if(!victim.road||!u.hp||now<u.safe||Math.hypot(victim.x-m.tx,victim.z-m.tz)>1.65)continue;
          u.hp=Math.max(0,u.hp-(now<u.protection?3:12));
          u.revive=now+(u.hp?1200:3000);
        }
        m.next=now+1050;continue;
      }
      let target,range=8;
      for(const p of players){
        if(!p.road||!this.people.get(p.id).hp||Math.hypot(p.x-x,p.z-z)>10)continue;
        const d=Math.hypot(p.x-m.x,p.z-m.z);
        if(d<range){target=p;range=d}
      }
      const dx=(target?.x??x+3*Math.sin(now/2150+m.id))-m.x;
      const dz=(target?.z??z+1.6*Math.cos(now/1850+m.id))-m.z;
      m.face=Math.atan2(dx,dz);
      if(range<(m.id%3===1?6:1.55)){
        if(now>=m.next){m.windup=now+730;m.tx=target.x;m.tz=target.z}
      }else{
        const k=Math.min(1,(target?.24:.16)/(Math.hypot(dx,dz)||1));
        m.x+=dx*k;m.z+=dz*k;
      }
    }
    return this.enemies.map(({id,x,z,face,hp,windup,tx,tz})=>({id,x,z,face,hp,warning:windup>now,tx,tz}));
  }
  personal(p){
    const u=this.people.get(p.id);
    u.prizes=u.prizes.slice(-16);
    const taken=u.prizes.filter(d=>Math.hypot(d.x-p.x,d.z-p.z)<3.6);
    u.prizes=u.prizes.filter(d=>!taken.includes(d));
    const data={hp:u.hp,returned:u.returned,taken,loot:u.prizes};
    u.returned=false;return data;
  }
}
