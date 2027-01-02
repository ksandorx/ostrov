// Run from the repository root with node --test server/harbor.test.mjs.
// All identities, connections and database responses below are local fixtures.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {EventEmitter,once} from 'node:events';
import {createHmac,randomBytes} from 'node:crypto';
import {createHarbor} from './harbor.mjs';
import {harborStore} from './harbor-store.mjs';
import {createOstrovAutoAllAccess} from './ostrov-auto-all.mjs';
const origin='https://ksandorx.github.io',secret=randomBytes(32);
const env={OSTROV_HARBOR_MODERATORS:'303',OSTROV_HARBOR_ORIGINS:origin};
const verify=createOstrovAutoAllAccess({secret,freeIds:''}).verifyUser;
function launch(id,ts=Math.floor(Date.now()/1000)){
  const s=new URLSearchParams({vk_app_id:'54884719',vk_ts:String(ts),vk_user_id:String(id)});
  s.set('sign',createHmac('sha256',secret).update(s.toString()).digest('base64url'));
  return s.toString()
}
class Channel extends EventEmitter{
  constructor(service,from=origin){
    super();this.seq=0;this.readyState=1;this.bufferedAmount=0;
    service(this,{headers:{origin:from},socket:{remoteAddress:'127.0.0.1'}});
  }
  send(data){this.emit('reply',JSON.parse(data))}
  close(){this.readyState=3;this.emit('close')}
  async call(act,params={}){
    const waiting=once(this,'reply',{signal:AbortSignal.timeout(2500)});
    this.emit('message',Buffer.from(JSON.stringify({req:++this.seq,act,...params})),false);
    const [r]=await waiting;
    if(!r.ok)throw Error(r.error);return r.data;
  }
}
function db(){
  let data={users:{},stones:{},lots:{},reports:[],gifts:[]};
  const storage={read:async()=>structuredClone(data),save:async s=>{if(storage.fail)throw Error('offline');data=structuredClone(s)}};
  let service;
  const start=()=>{service=createHarbor(null,{verify,env,storage})};
  start();
  async function login(id){
    const ch=new Channel(service);
    const profile=await ch.call('hello',{launch:launch(id)});
    assert(!profile.key);assert.equal(profile.moderator,id===303);
    const call=ch.call.bind(ch);
    return Object.assign(call,{close:()=>ch.close(),id:profile.id})
  }
  return {login,start,storage,service}
}
test('Public mode requires storage, a permitted origin and signed, fresh VK data',async()=>{
  const {service,login}=db();
  assert.equal(new Channel(createHarbor(null,{verify,env})).readyState,3);
  assert.equal(new Channel(service,'https://other.invalid').readyState,3);
  const c=new Channel(service);
  for(const payload of [{},{key:'local'},{launch:launch(101,1)},{launch:launch(101)+'&vk_user_id=102'}])
    await assert.rejects(c.call('hello',payload));
  const a=await login(101),b=await login(101);
  assert.equal(a.id,b.id);await a('arrive',{name:'Мира'});
  await assert.rejects(b('arrive',{name:'Свет'}));a.close();
  assert.equal((await b('arrive',{name:'Свет'})).coins,100);
});
test('A visitor can walk to the last plank, but cannot leave the pier into the water',async t=>{
  let time=Date.now();
  t.mock.method(Date,'now',()=>time);
  const {login}=db(),walker=await login(101),viewer=await login(202);
  const town=await walker('arrive',{name:'Иван'});
  const {spawn}=await viewer('arrive',{name:'Гость'});
  assert.equal(town.fullPier,true);
  time+=2400;
  await walker('walk',{x:0,z:141});
  await assert.rejects(walker('walk',{x:14,z:140}),/Подойди ближе/);
  const data=await viewer('walk',{x:Math.round(spawn.x*10),z:Math.round(spawn.z*10)});
  assert.equal(data.people.find(p=>p.id===walker.id).z,14.1);
  time+=3000;
  await walker('walk',{x:0,z:-76});
  walker.close();viewer.close()
});
test('Conflicting revisions and failed writes cannot confirm a transfer',async()=>{
  const {storage,login,start}=db();
  const a=await login(101),b=await login(202);await a('arrive',{name:'Лис'});
  const args={to:b.id,amount:7,transfer:0};
  await a('gold',args);await assert.rejects(a('gold',args));
  storage.fail=true;
  await assert.rejects(a('gold',{...args,transfer:1}));
  storage.fail=false;start();
  const p=await login(101),q=await login(202);
  assert.equal((await p('arrive',{name:'Лис'})).coins,93);
  assert.equal((await q('arrive',{name:'Лев'})).coins,107);
});
test('Bound gift, movement, single recipient, no repeat award, private purchase and offline seller',async()=>{
  const {login,start}=db(),a=await login(101),b=await login(202),c=await login(303);
  const run={run:'abc2345-1234',name:'Олег'};
  await assert.rejects(a('legacy',run));
  const bag=(await a('arrive',run)).bag;
  await assert.rejects(a('walk',{x:-70,z:60}));
  await b('arrive',{name:'Мира'});await c('arrive',{name:'Лев'});
  const lot=await a('list',{item:bag[0].id,to:b.id,price:8,buy:30});
  await assert.rejects(a('list',{item:bag[0].id,price:8,buy:30}));
  await assert.rejects(c('buy',lot));await a('depart');
  await assert.rejects(b('legacy',run));
  await a('legacy',run);await a('legacy',run);a.close();
  const found=await Promise.all([b('visit'),c('visit')]);
  assert.equal(found.filter(v=>v.newGift).length,1);
  assert.equal((await c('visit')).mail.length+(await b('visit')).mail.length,1);
  await b('buy',lot);await assert.rejects(b('buy',lot));
  assert.equal((await b('trade')).coins,70);
  start();const back=await login(101);
  assert.equal((await back('arrive',run)).coins,130)
});
test('Review is opt-in, private until approved, revisions must match, reports can be rejected',async()=>{
  const {login}=db(),a=await login(101),b=await login(202),admin=await login(303);
  const depth=10,entry={name:'Мира',level:7,depth,words:'Помни меня'};
  const {id}=await a('words',entry);
  const review=async()=>{const [r]=await admin('review');return {id,revision:r.revision,verdict:'approve'}};
  assert.deepEqual(await b('read',{depth}),[]);
  await assert.rejects(b('review'));const old=await review();
  await assert.rejects(b('moderate',old));await assert.rejects(b('remove',{id}));
  await a('words',{id,words:'Береги друзей'});
  await assert.rejects(admin('moderate',old));
  await admin('moderate',await review());
  assert.equal((await b('read',{depth}))[0].words,'Береги друзей');
  await b('report',{id});await b('report',{id});
  assert.equal((await admin('review'))[0].reports,1);
  await admin('moderate',{...await review(),verdict:'reject'});
  assert.deepEqual(await (await login(404))('read',{depth}),[]);
  await a('remove',{id});
});
test('A duel requires current consent, ends on disconnect and never touches character saves',async()=>{
  const {login,start}=db();
  const a=await login(101),b=await login(202);
  const before=await a('arrive',{name:'Иван'});
  const second=await b('arrive',{name:'Мира'});
  assert.notDeepEqual(before.spawn,second.spawn);
  const poll=p=>p('walk',{x:0,z:16});
  async function duel(){
    await a('invite',{mode:'duel',to:b.id});
    const {invite}=await poll(b);
    await assert.rejects(b('reply',{id:'old',yes:true}));
    await b('reply',{id:invite.id,yes:true});
    return invite.id
  }
  const id=await duel();
  for(const round of [1,2]){
    await a('move',{id,round,choice:2});
    assert.equal((await poll(b)).duel.choice||0,0);
    await assert.rejects(a('move',{id,round,choice:1}));
    await b('move',{id,round,choice:1});
  }
  assert.equal((await poll(b)).duel.live,false);
  assert.equal((await poll(a)).champions[0].points,1);
  const next=await duel();
  await assert.rejects(b('yield',{id}));
  await a('move',{id:next,round:1,choice:1});b.close();
  assert.equal((await poll(a)).duel.left,true);
  start();
  const back=await login(101);
  assert.deepEqual(await back('arrive',{name:'Иван'}),before);
  assert.equal((await poll(back)).champions[0].points,1);
  assert.equal((await poll(back)).duel,undefined)
});
test('Simultaneous buyers cannot both receive the same sketch. Outbid coins are returned',async()=>{
  const {login}=db(),a=await login(101),b=await login(202),c=await login(303);
  const item=(await a('arrive',{name:'Иван'})).bag[0].id;
  await b('arrive',{name:'Мира'});await c('arrive',{name:'Олег'});
  const lot=await a('list',{item,price:8,buy:30});
  await b('bid',{...lot,amount:10});await c('bid',{...lot,amount:11});
  assert.equal((await b('trade')).coins,100);
  const sales=await Promise.allSettled([b('buy',lot),c('buy',lot)]);
  assert.equal(sales.filter(s=>s.status==='fulfilled').length,1);
  const buyers=await Promise.all([b('trade'),c('trade')]);
  assert.equal(buyers.flatMap(s=>s.bag).filter(it=>it.id===item).length,1);
  assert.equal(buyers[0].coins+buyers[1].coins,170);
  assert.equal((await a('trade')).coins,130)
});
test('Owner access is exclusive to one signed VK id. A list or alias cannot enable it',async()=>{
  const {storage,login}=db();
  for(const name of ['','303,404','@owner','-303']){
    const service=createHarbor(null,{verify,storage,env:{...env,OSTROV_HARBOR_MODERATORS:name}});
    assert.equal(new Channel(service).readyState,3)
  }
  const owner=await login(303),user=await login(404);
  await user('arrive',{name:'Модератор'});
  await assert.rejects(user('review'));
  const own=await owner('words',{name:'Свет',words:'В добрый путь',depth:1,level:2});
  assert.deepEqual(await owner('review'),[]);
  await assert.rejects(owner('moderate',{id:own.id,revision:1,verdict:'approve'}));
  assert.deepEqual(await user('read',{depth:1}),[])
});
test('Broken database settings disable only the harbor',()=>{
  assert.equal(createHarbor(null,{verify,env:{...env,OSTROV_HARBOR_DB_URL:'invalid',OSTROV_HARBOR_DB_KEY:'fixture'}}).ready(),false)
});
test('A shared project is opt-in and URL and credential cannot be mixed',async()=>{
  const existing={OSTROV_PAYMENTS_DB_URL:'https://existing.invalid',OSTROV_PAYMENTS_DB_KEY:'fixture'};
  const shared={...existing,OSTROV_HARBOR_SHARED_DB:'1'};
  assert.equal(harborStore(existing),null);
  assert.equal(harborStore({...existing,OSTROV_HARBOR_DB_URL:'https://other.invalid'}),null);
  assert.equal(harborStore({...shared,OSTROV_HARBOR_DB_URL:'https://other.invalid'}),null);
  assert.equal(harborStore({...shared,OSTROV_HARBOR_DB_KEY:'other'}),null);
  const store=harborStore(shared,async(url,opt)=>{
    assert.equal(new URL(url).origin,'https://existing.invalid');
    assert.equal(new URL(url).pathname,'/rest/v1/ostrov_harbor');
    assert.equal(opt.headers.apikey,'fixture');
    assert.equal(opt.redirect,'error');
    return Response.json([{revision:0,state:{users:{},stones:{},lots:{},reports:[],gifts:[]}}]);
  });
  assert.deepEqual((await store.read()).users,{});
});
test('Store requires exactly one persisted revision and rejects a stale writer',async()=>{
  let rev=4;
  const store=harborStore({OSTROV_HARBOR_DB_URL:'https://test.invalid',OSTROV_HARBOR_DB_KEY:'fixture'},async(url,opts)=>{
    const state={users:{},stones:{},lots:{},gifts:[],reports:[]};
    if(opts.method==='PATCH'){
      if(!url.includes('revision=eq.'+rev))return Response.json([]);
      rev=JSON.parse(opts.body).revision;
    }
    return Response.json([{state,revision:rev}]);
  });
  const state=await store.read();await store.save(state);assert.equal(rev,5);
  rev=6;await assert.rejects(store.save(state))
})
