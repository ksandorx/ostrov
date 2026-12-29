// Single-writer harbour. A stale server may never overwrite a newer revision.
export function harborStore(env=process.env, request=fetch) {
  // Use the existing server-side Supabase project only on explicit opt-in.
  // A partial override must never send a shared credential to a different host.
  const shared=env.OSTROV_HARBOR_SHARED_DB==='1';
  if(shared&&(env.OSTROV_HARBOR_DB_URL||env.OSTROV_HARBOR_DB_KEY))return null;
  const url=shared?env.OSTROV_PAYMENTS_DB_URL:env.OSTROV_HARBOR_DB_URL;
  const key=shared?env.OSTROV_PAYMENTS_DB_KEY:env.OSTROV_HARBOR_DB_KEY;
  if(!url||!key)return null;
  const endpoint=new URL('/rest/v1/ostrov_harbor',url);
  if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password)throw Error('Harbor database configuration');
  let revision;
  async function rows(filter,opts={}) {
    const res=await request(endpoint.href+'?id=eq.1&'+filter,{
      ...opts,redirect:'error',signal:AbortSignal.timeout(4500),
      headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',Prefer:'return=representation'}
    });
    if(!res.ok)throw Error('Harbor storage unavailable');
    const arr=await res.json();
    if(!Array.isArray(arr)||arr.length!==1||!Number.isSafeInteger(arr[0].revision))throw Error('Harbor storage conflict');
    return arr[0];
  }
  return {
    async read(){
      const record=await rows('select=revision,state');
      revision=record.revision;
      const s=record.state;
      if(!s?.users||!s.stones||!s.lots||!Array.isArray(s.reports)||!Array.isArray(s.gifts))throw Error('Invalid harbor record');
      return s;
    },
    async save(state){
      if(!Number.isSafeInteger(revision))throw Error('Load harbor first');
      const next=revision+1;
      const saved=await rows('revision=eq.'+revision+'&select=revision',{
        method:'PATCH',body:JSON.stringify({revision:next,state})
      });
      if(saved.revision!==next)throw Error('Harbor revision mismatch');
      revision=next;
    }
  };
}
