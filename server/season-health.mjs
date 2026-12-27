// Сезон 1. В памяти только счётчики за 24 часа или до перезапуска.
// Ни профили игроков, ни произвольный текст не принимаются.
const allowed=new Set(('SCRIPT_LOAD SCRIPT_ERROR PROMISE_ERROR GPU_LOST ENGINE_ERROR INVALID_STATE CAMP_COUNT BOSS_UNCREDITED CRYSTAL_MISSING OUTPOST_MISSING PORTAL_MISSING PORTAL_DARK TRAVEL_STUCK SAVE_FAILED QUEST_STEP RANK_UNAVAILABLE').split(' '));
const origins=new Set(['https://ksandorx.github.io']);
const groups=new Map();
let bucket=0,count=0;
export async function health(req,res){
  const now=Date.now();
  const headers={'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff'};
  const origin=req.headers.origin;
  if(origins.has(origin))headers['Access-Control-Allow-Origin']=origin;
  const reply=(status,v={})=>res.writeHead(status,headers).end(JSON.stringify(v));
  for (const [k,v] of groups)if(now-v.since>=86400000)groups.delete(k);
  if(req.method==='GET')return reply(200,{release:'3.1.0',season:1,reports:[...groups.values()]});
  if(req.method!=='POST'||!origins.has(origin))return reply(403);
  const minute=Math.floor(now/60000);
  if(bucket!==minute){bucket=minute;count=0}
  if(++count>240)return reply(429);
  if((req.headers['content-type']||'').split(';')[0]!=='text/plain')return reply(415);
  if(Number(req.headers['content-length'])>160)return reply(413);
  let raw='';
  try{
    for await(const part of req){
      raw+=part.toString('utf8');
      if(raw.length>160)return reply(413)
    }
    const a=JSON.parse(raw);
    if(!a||a.v!=='3.1.0'||!allowed.has(a.code)||Object.keys(a).some(k=>!['v','code','line'].includes(k))
      ||!Number.isInteger(a.line)||a.line<0||a.line>40000)return reply(400);
    const line=['SCRIPT_ERROR','PROMISE_ERROR'].includes(a.code)?a.line:0;
    const k=a.code+'/'+line;
    if(!groups.has(k)&&groups.size>=256)return reply(429);
    const row=groups.get(k)||{code:a.code,line,count:0,since:now};
    row.count++;row.last=now;groups.set(k,row);
    return reply(200,{ok:true})
  }catch{return reply(400)}
}
