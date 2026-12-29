/* © Разработка игр CG · Остров Заката · 4.4.6 · vk.ru/craftgamescg · См. RIGHTS.txt */
'use strict';
window.islandTrial=false;
window.islandStore = (function(){












  if(window.islandTrial){
    const ram=new Map();
    return {getItem:k=>ram.get(k)??null,setItem:(k,v)=>ram.set(k,String(v)),removeItem:k=>ram.delete(k),clear:()=>ram.clear(),key:i=>Array.from(ram.keys())[i]??null,get length(){return ram.size}};
  }
  const prefix='oz:season1:v1:';
  try {
    const store=window.localStorage;
    store.setItem(prefix+'probe','1');store.removeItem(prefix+'probe');
    const keys=()=>Object.keys(store).filter(k=>k.startsWith(prefix));
    return {
      getItem:k=>store.getItem(prefix+k), setItem:(k,v)=>store.setItem(prefix+k,v),
      removeItem:k=>store.removeItem(prefix+k),clear:()=>keys().forEach(k=>store.removeItem(k)),
      key:i=>keys()[i]?.slice(prefix.length)??null,get length(){return keys().length}
    };
  } catch (e) {
    window.sunsetTemporaryStorage = true;
    var mem = Object.create(null);
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
      setItem: function (k, v) { mem[k] = String(v); },
      removeItem: function (k) { delete mem[k]; },
      clear: function () { mem = Object.create(null); },
      key: function (i) { return Object.keys(mem)[i] || null; },
      get length () { return Object.keys(mem).length; }
    };
  }
})();

window.addEventListener('DOMContentLoaded', function () {
  if (!window.sunsetTemporaryStorage) return;
  var warning = document.createElement('div');
  warning.className = 'storage-warning';
  warning.setAttribute('role', 'status');
  warning.textContent = 'Браузер заблокировал сохранения. Открой игру в обычной вкладке и проверь доступ к данным сайтов.';
  document.body.appendChild(warning);
});

window.addEventListener('error',function(e){
 if(!e.message)return;
 var show=function(){var b=document.getElementById('gameErrorReport');if(!b){b=document.createElement('div');b.id='gameErrorReport';b.style.cssText='position:fixed;top:8px;left:8px;right:8px;z-index:2147483647;padding:14px;background:#401616;color:white;border:2px solid #ff9966;font:14px monospace;white-space:pre-wrap;pointer-events:none';document.body.appendChild(b);}b.textContent='Ошибка игры — пришли снимок этой строки:\n'+e.message+'\nСтрока '+e.lineno+'\n'+(e.error&&e.error.stack?e.error.stack.slice(0,1000):'');};
 if(document.body)show();else window.addEventListener('DOMContentLoaded',show,{once:true});
});

// Ник, VK ID, снимки, сохранения и текст сообщений сюда не попадают.
window.localAsset=u=>u;
window.seasonReports=(()=>{
  const store=window.islandStore;
  const key='s1-auto-codes';
  let on=store.getItem(key)==='yes',queue=[],sending=false,delay=10000,timer=0;
  const allowed=new Set(('SCRIPT_LOAD SCRIPT_ERROR PROMISE_ERROR GPU_LOST ENGINE_ERROR INVALID_STATE CAMP_COUNT BOSS_UNCREDITED CRYSTAL_MISSING OUTPOST_MISSING PORTAL_MISSING PORTAL_DARK TRAVEL_STUCK SAVE_FAILED QUEST_STEP RANK_UNAVAILABLE').split(' '));
  function set(flag){
    on=!!flag;try{store.setItem(key,on?'yes':'no')}catch{}
    if(!on){queue=[];clearTimeout(timer);timer=0}
  }
  function enqueue(entry){
    if(!on||!allowed.has(entry.code)||queue.length>=12)return;
    const line=Number.isInteger(entry.line)&&entry.line>0&&entry.line<=40000?entry.line:0;
    queue.push({v:'3.1.0',code:entry.code,line});drain();
  }
  async function drain(){
    if(!on||sending||timer||!queue.length)return;
    sending=true;
    const head=queue[0];
    try{
      const response=await fetch('https://ostrov-coop.onrender.com/season/health',{
        method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(head),
        credentials:'omit',referrerPolicy:'no-referrer',keepalive:true,signal:AbortSignal.timeout(55000)});
      if(response.ok||response.status===400){if(queue[0]===head)queue.shift();delay=1500}
      else throw Error('wait')
    }catch{delay=Math.min(300000,Math.max(15000,delay*2))}
    finally{sending=false;if(on&&queue.length)timer=setTimeout(()=>{timer=0;drain()},delay)}
  }
  return {enabled:()=>on,set,enqueue}
})();

document.addEventListener('DOMContentLoaded',()=>{
 const url=new URL('./classic.html',location.href);url.search=location.search;url.hash=location.hash;
 url.searchParams.delete('ostrov_open');url.searchParams.delete('ostrov_character');
 document.getElementById('seasonClassic').href=url.href;
});

// Проверяем только обычный запуск первого сезона. В игру или в отряд сразу
// входят по отдельной ссылке, там повторная навигация недопустима.
(()=>{
  const page=new URL(location.href);
  if(page.origin!=='https://ksandorx.github.io'||!/^\/ostrov\/(?:index\.html)?$/.test(page.pathname)||
     window.islandTrial||page.searchParams.has('ostrov_open')||page.searchParams.has('party'))return;

  // Одно обновление за запуск даже при запрете хранилища и устаревшем кэше CDN.
  // Не перекодируем подписанные параметры ВК через URLSearchParams.
  const retry=page.search.match(/[?&]oz_build=(\d+\.\d+\.\d+)-\d+$/);
  if(retry){
    page.search=page.search.slice(0,retry.index);
    try{history.replaceState(history.state,'',page.href)}catch{}
  }
  const controller=new AbortController(), {signal}=controller;
  const stop=()=>controller.abort();
  for(const event of ['pointerdown','keydown','click','sunset-play-started','pagehide']){
    window.addEventListener(event,stop,{capture:true,once:true,signal});
  }
  async function publishedVersion(){
    const timer=setTimeout(stop,4000);
    try{
      // Читаем только номер и ссылки из опубликованного HTML, без параметров игрока.
      const url=new URL('./index.html?oz_check='+Date.now(),page);
      const res=await fetch(url,{cache:'no-store',mode:'same-origin',credentials:'omit',
        referrerPolicy:'no-referrer',redirect:'error',signal});
      if(res.status!==200||!/^text\/html\b/i.test(res.headers.get('content-type')))return;
      const html=await res.text();
      const v=html.match(/<title>Остров Заката — ([1-9]\.\d\.(?:0|[1-9]\d{0,6})) · Сезон 1 · /u)?.[1];
      if(v&&html.includes('src="./s1/game.js?v='+v+'"')&&
         html.includes('src="./s1/src/field-notes.js?v='+v+'"')&&html.includes('</html>'))return v;
    }catch{}finally{clearTimeout(timer)}
  }
  const check=retry?Promise.resolve(retry[1]):publishedVersion();
  document.addEventListener('DOMContentLoaded',async()=>{
    const latest=await check;
    if(!latest||signal.aborted||document.querySelector('meta[name="island-lab"]'))return stop();
    function onMenu(){
      if(!document.documentElement.classList.contains('startup-ready'))return;
      stop();
      const current=window.GAME_VERSION, label=document.getElementById('welcomeVersion');
      if(!label||!label.closest('#welcome:not([hidden])')||window.__noSave||
         !/^\d+\.\d+\.\d+$/.test(current))return;
      const parts=current.split('.').map(Number);
      const delta=latest.split('.').map((n,i)=>Number(n)-parts[i]).find(n=>n!==0);
      if(!(delta>0))return;
      if(retry){
        label.textContent+=matchMedia('(pointer:coarse)').matches?' · Перезапусти игру':' · Ctrl + F5';
        return;
      }
      const next=new URL(location.href);
      next.search+=(next.search?'&':'?')+'oz_build='+latest+'-'+Date.now();
      label.textContent='Обновляем игру до '+latest+'…';
      location.replace(next.href);
    }
    // Восстановление облачного героя может закончиться после загрузки страницы.
    const observer=new MutationObserver(onMenu), timeout=setTimeout(stop,30000);
    signal.addEventListener('abort',()=>{observer.disconnect();clearTimeout(timeout)},{once:true});
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
    onMenu();
  },{once:true,signal});
})();
