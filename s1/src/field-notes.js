/* © Разработка игр CG · Остров Заката · 4.4.4 · vk.ru/craftgamescg · См. RIGHTS.txt */
'use strict';
window.islandField=(()=>{
  const lab=['http:','https:'].includes(location.protocol)&&!!document.querySelector('meta[name="island-lab"]');
  const party=lab&&new URLSearchParams(location.search).get('party')==='1';
  const base=window.islandStore;
  let ticket=null;
  if(party){
    try{ticket=JSON.parse(sessionStorage.getItem('ozParty:ticket'))}catch{}
    if(!ticket||!/^\d{6}$/.test(ticket.code)){location.replace('team.html');throw Error('Room required')}
    // The local solo profile is read only for controls and display preferences.
    const pref=k=>/^sunset-(layout-|device-|camsens|hud-|music|sound|graphics|zoom|fps)/.test(k);
    const pre='ozParty:profile:';
    const keys=()=>Object.keys(sessionStorage).filter(k=>k.startsWith(pre));
    window.islandStore={
      getItem:k=>sessionStorage.getItem(pre+k)??(pref(k)?base.getItem(k):null),
      setItem:(k,v)=>sessionStorage.setItem(pre+k,String(v)),removeItem:k=>sessionStorage.removeItem(pre+k),
      key:i=>keys()[i]?.slice(pre.length)??null,get length(){return keys().length},
      clear(){for(const k of keys())sessionStorage.removeItem(k)}
    };
  }
  async function send(data){
    if(!lab)throw Error('Локальный сервер недоступен');
    const cancel=new AbortController(),timer=setTimeout(()=>cancel.abort(),data.op==='sync'?13500:8500);
    try{
      const r=await fetch('/lab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:cancel.signal});
      const v=await r.json();if(!r.ok)throw Object.assign(Error(v.error),{status:r.status});return v
    }finally{clearTimeout(timer)}
  }
  let stage='старт',read=()=>({}),snap=null,last=0,sendBusy=false;
  const store=window.islandStore,db='watch-3.1.0';
  const get=(k,f)=>{try{return JSON.parse(store.getItem(k))??f}catch{return f}};
  const set=(k,v)=>{try{store.setItem(k,JSON.stringify(v));return true}catch{return false}};
  let reports=get(db,[]),opt=get('watch-opt',lab&&!document.querySelector('meta[name="island-private"]')&&base.getItem('watch-opt')!=='false'),stats=get('watch-stats',false);
  if(!Array.isArray(reports))reports=[];
  const notices=new Map();
  function record(code,extra={},manual=false){
    try{
      let s={};try{s=read()}catch{}const now=Date.now();
      const fingerprint=[code,extra.stage||stage,s.depth,extra.line,s.mode].join('/');
      if(!manual&&now-(notices.get(fingerprint)||0)<60000)return;
      if(notices.size>250)notices.clear();
      if(!manual)notices.set(fingerprint,now);
      const entry={id:crypto.randomUUID?.().replaceAll('-','')||now.toString(36)+Math.random().toString(36).slice(2),version:'4.4.4',
        date:new Date().toISOString(),code,stage,device:matchMedia('(pointer:coarse)').matches?'сенсор':'мышь',...s,...extra};
      window.seasonReports.enqueue(entry);
      const deliver=lab&&(manual||opt||(code==='METRIC'&&stats));
      reports.push({...entry,pending:deliver});
      reports=reports.slice(-100);
      const saved=set(db,reports);
      if(deliver)flush();
      return saved
    }catch{return false}
  }
  async function flush(){
    if(sendBusy||!lab)return;
    const r=reports.find(i=>i.pending&&(i.code==='FEEDBACK'||(i.code==='METRIC'?stats:opt)));
    if(!r)return;
    sendBusy=true;
    try{await send({op:'report',report:r});r.pending=false;delete r.picture;set(db,reports)}
    catch{}finally{sendBusy=false}
  }
  if(lab)setInterval(flush,6000);
  addEventListener('error',e=>{
    if(e.target!==window){if(e.target instanceof HTMLScriptElement)record('SCRIPT_LOAD');return}
    const kind=['SyntaxError','ReferenceError','RangeError','TypeError'].includes(e.error?.name)?e.error.name:'Error';
    const script=(e.filename||'').split(/[?#]/)[0].split('/').pop();
    record('SCRIPT_ERROR',{line:e.lineno||0,column:e.colno||0,kind,script:knownScript(script)})
  },true);
  function knownScript(s){return ['game.js','boot.js','field-notes.js','quay-lobby.js','three.js','GLTFLoader.js','local-assets.js'].includes(s)?s:''}
  addEventListener('unhandledrejection',e=>{
    const loc=String(e.reason?.stack||'').match(/\/([a-zA-Z-]+\.js)(?:\?[^:\s]*)?:(\d+):(\d+)/);
    record('PROMISE_ERROR',loc?{script:knownScript(loc[1]),line:+loc[2],column:+loc[3]}:{})
  });
  document.addEventListener('webglcontextlost',()=>record('GPU_LOST'),true);
  function element(tag,parent,text,cls){
    const el=document.createElement(tag);if(cls)el.className=cls;
    if(text!=null)el.textContent=text;parent.append(el);return el
  }
  function btn(parent,text,fn,cls=''){
    const b=element('button',parent,text,cls);b.type='button';b.onclick=fn;return b
  }
  function modal(){
    const d=element('dialog',document.body,null,'watchPanel');
    d.addEventListener('close',()=>d.remove(),{once:true});
    for(const ev of ['keydown','keyup','pointerdown','pointerup','wheel'])d.addEventListener(ev,e=>e.stopPropagation());
    return d
  }
  function check(el,text,value,save){
    const lab=element('label',el),box=element('input',lab);
    box.type='checkbox';box.checked=value;box.onchange=()=>save(box.checked);lab.append(text);return box
  }
  function feedback(){
    const d=modal();
    btn(d,'Закрыть',()=>d.close(),'watchClose');
    element('h2',d,'Сообщить о проблеме');
    const info=read();
    element('p',d,'Версия 4.4.4 · '+(info.mode||'запуск')+' · глубина '+(info.depth||'—')+' · '+stage);
    const text=element('textarea',d);text.placeholder='Что случилось? Например, босс побеждён, а портал не открылся.';text.maxLength=420;text.rows=3;
    const photo=check(d,'Приложить снимок 3D-сцены без окон и чата',false,()=>{});
    const note=element('p',d,'Без имени, переписки и сохранения. '+(lab?'Отзыв попадёт в журнал ведущего.':'Запись останется в этом браузере.'));
    const submit=btn(d,lab?'Записать в журнал':'Сохранить отзыв',async()=>{
      if(!text.value.trim()&&!photo.checked){note.textContent='Опиши проблему или приложи снимок.';return}
      submit.disabled=true;
      const extra={text:text.value.trim()};
      if(photo.checked){
        try{
          const gl=await snap(),c=document.createElement('canvas');
          c.width=Math.min(800,gl.width);c.height=Math.round(gl.height*c.width/gl.width);
          c.getContext('2d').drawImage(gl,0,0,c.width,c.height);
          extra.picture=c.toDataURL('image/jpeg',.65).split(',')[1];
          if(!extra.picture||extra.picture.length>460000)throw Error()
        }catch{note.textContent='Снимок недоступен. Сними галочку и повтори.';submit.disabled=false;return}
      }
      const ok=record('FEEDBACK',extra,true);
      note.textContent=ok?(lab?'Отзыв сохранён. Доставка в локальный журнал автоматическая.':'Отзыв сохранён в браузере.'):'Память заполнена. Скачай журнал ниже.';
      text.value='';photo.checked=false;
    },'watchGold');
    element('hr',d);
    if(lab){
      check(d,'Сохранять коды ошибок в журнале ведущего',opt,x=>{opt=x;set('watch-opt',x);try{base.setItem('watch-opt',JSON.stringify(x))}catch{}if(x)flush()});
      check(d,'Статистика теста на этом ПК · этапы, смерти, навыки и FPS',stats,x=>{stats=x;set('watch-stats',x)});
      if(!document.querySelector('meta[name="island-private"]')){
        const a=element('a',d,'Сводка и CSV ↗');a.href='team.html#reports';a.target='_blank';a.rel='noopener'
      }
    }
    check(d,'Автоматически отправлять коды ошибок разработчику',window.seasonReports.enabled(),window.seasonReports.set);
    element('p',d,'Уходят только версия, код ошибки и номер строки. Отзыв и снимок остаются на устройстве.');
    element('p',d,'Последние 100 записей в браузере. '+(reports.length?'Последняя · '+reports.at(-1).code:'Ошибок пока нет.'));
    btn(d,'Скачать журнал JSON',()=>{
      const u=URL.createObjectURL(new Blob([JSON.stringify(reports,null,2)],{type:'application/json'}));
      const a=element('a',d);a.href=u;a.download='ostrov-4.4.4.json';a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000)
    });
    d.showModal()
  }
  const metric=(name,extra)=>{if(stats&&lab)record('METRIC',{stage:name,...extra})};
  return {lab,ticket,party,send,squareId(){
    let id=window.localStorage.getItem('ozSquareId');
    if(!/^[a-f0-9]{32}$/.test(id||'')){
      id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
      window.localStorage.setItem('ozSquareId',id);
    }
    return id
  },forget(){
    try{const cache=JSON.parse(window.localStorage.getItem('ozReturn')||'{}');delete cache[ticket.profile+ticket.code];window.localStorage.setItem('ozReturn',JSON.stringify(cache))}catch{}
  },register(name){try{
    const cache=JSON.parse(window.localStorage.getItem('ozReturn')||'{}');
    if(cache[ticket.profile+ticket.code]){cache[ticket.profile+ticket.code].name=name;window.localStorage.setItem('ozReturn',JSON.stringify(cache))}
    const list=JSON.parse(window.localStorage.getItem('ozMarketNames')||'{}');list[ticket.profile]=name;window.localStorage.setItem('ozMarketNames',JSON.stringify(list))}catch{}},record,metric,feedback,element,btn,modal,
    setup(f,cam){read=f;snap=cam},stage(name){stage=name},
    skill(id){if(stats&&Date.now()-last>30000){metric('навык',{kind:String(id)});last=Date.now()}}}
})();

