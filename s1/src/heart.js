// Heart of the island. Display names and epitaphs only through text nodes.
window.createHeart=function(A){
  'use strict';
  const words=window.islandWords, tales=window.islandTales;
  function tag(host,name,text,cls){
    const n=document.createElement(name);if(cls)n.className=cls;
    if(text!=null)n.textContent=text;host.append(n);return n;
  }
  function btn(host,label,fn,cls=''){
    const b=tag(host,'button',label,cls);b.type='button';b.onclick=fn;return b;
  }
  function modal(kicker,title,after,more=''){
    const d=tag(document.body,'dialog',null,'heartPane '+more);
    d.setAttribute('aria-label',title);
    const head=tag(d,'header'),area=tag(head,'div');
    tag(area,'small',kicker);tag(area,'h2',title);
    btn(head,'×',()=>d.close(),'heartX').setAttribute('aria-label','Закрыть');
    d.body=tag(d,'section');d.foot=tag(d,'footer');
    d.addEventListener('keydown',e=>e.stopPropagation());
    // Switching the village between modal and backdrop queues a late close event.
    d.onclose=()=>{if(d.open)return;d.onclose=null;d.remove();after?.()};d.showModal();return d;
  }
  function preference(key,value){
    try{if(value!==undefined)A.store.setItem('dawn-'+key,JSON.stringify(value));return JSON.parse(A.store.getItem('dawn-'+key))}catch{return null}
  }
  const mode=document.querySelector('meta[name=island-heart]')?.content;
  const local=mode==='local'&&location.protocol==='http:'&&location.hostname==='127.0.0.1';
  const remote=mode==='vk'&&location.origin==='https://ksandorx.github.io';
  function launchParams(){
    if(!remote)return '';
    for(const part of [location.search,location.hash]){
      const params=new URLSearchParams(part.slice(1)),signed=new URLSearchParams();
      if(params.get('vk_app_id')!=='54884719'||!params.has('sign')||!params.has('vk_user_id'))continue;
      for(const [k,v] of params)if(k.startsWith('vk_')||k==='sign')signed.append(k,v);
      return signed.toString()
    }
    return ''
  }
  const launch=launchParams();
  const enabled=local||!!launch;
  let socket,opening,uid,moderator=false,seq=0,generation=0;
  const waiting=new Map();
  function disconnect(){
    const ws=socket;generation++;
    socket=opening=uid=null;moderator=false;
    for(const done of waiting.values())done({error:'Связь прервалась. Проверь результат после входа.'});
    waiting.clear();
    ws?.close()
  }
  function send(act,data={}){
    return new Promise((ok,no)=>{
      if(socket?.readyState!==1)return no(Error('Нет связи с гаванью.'));
      const req=++seq,alarm=setTimeout(()=>{waiting.delete(req);no(Error('Гавань не ответила. Проверь запись ещё раз.'));disconnect()},8500);
      waiting.set(req,r=>{clearTimeout(alarm);if(r.ok)ok(r.data);else no(Error(r.error))});
      socket.send(JSON.stringify({...data,req,act}));
    });
  }
  async function connect(){
    if(!enabled)throw Error('Сетевая гавань не подключена.');
    if(opening)return opening;
    const connecting=generation;
    opening=(async()=>{
      if(!local){
        // The old room service must never receive harbor credentials.
        let response;
        try{
          const res=await fetch('https://ostrov-coop.onrender.com/harbor/health',{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(9000)});
          if(res.ok)response=await res.json()
        }catch{}
        if(response?.ready!==true||response.protocol!==1)throw Error('Общая площадь пока недоступна. Жители и мастерские на месте.')
      }
      if(connecting!==generation)throw Error('Подключение отменено.');
      return new Promise((yes,no)=>{
      const ws=socket=new WebSocket(local?'ws://'+location.host+'/coop?harbor':'wss://ostrov-coop.onrender.com/coop?harbor');
      const alarm=setTimeout(()=>{if(socket===ws){no(Error('Гавань пока недоступна. Попробуй подключиться позже.'));ws.close()}},16000);
      ws.onmessage=e=>{
        if(ws!==socket)return;
        try{const r=JSON.parse(e.data);waiting.get(r.req)?.(r);waiting.delete(r.req)}catch{ws.close()}
      };
      ws.onopen=async()=>{try{
        if(socket!==ws)throw Error('Подключение отменено.');
        const r=await send('hello',local?{key:preference('key')}:{launch});
        if(socket!==ws||ws.readyState!==1)throw Error('Связь прервалась.');
        if(!r?.id||!local&&r.key)throw Error('Обнови страницу игры.');
        uid=r.id;moderator=r.moderator===true;
        if(local&&preference('key',r.key)!==r.key)throw Error('Включи сохранения браузера.');
        clearTimeout(alarm);
        yes();
      }catch(err){ws.close();no(err)}};
      ws.onclose=()=>{clearTimeout(alarm);if(socket===ws)disconnect();no(Error('Нет связи с гаванью.'))};
      })
    })();
    const attempt=opening;
    attempt.catch(()=>{if(opening===attempt)disconnect()});
    return opening;
  }
  async function api(act,args){
    if(['arrive','read','words','remove','hide','report','legacy'].includes(act))await connect();
    // Never replay a trade, a duel move or a walk on a new socket.
    else if(!uid)throw Error('Связь с площадью прервалась.');
    return send(act,args)
  }
  function write(id,patch){
    const list=A.fallenList(),row=list.find(v=>v.id===id);if(!row)throw Error('Запись недоступна на этом устройстве.');
    Object.assign(row,patch);
    const data=JSON.stringify(list);
    A.progressSetting(A.HALL_KEY,data);
    if(A.progressRead(A.HALL_KEY)!==data)throw Error('Не удалось записать изменения. Освободи место в браузере.');
    return row;
  }
  const look=()=>{const v=A.state();return {cls:v.cls,gen:v.gen,appearance:{...v.appearance},clothes:{}}};
  // Sharing the square is a per-VK-account choice, independent of the selected hero.
  const squareKey=launch?'square-'+new URLSearchParams(launch).get('vk_user_id'):'square-local';
  const kit={...A,preference,squareKey,tag,btn,modal,api,connect,disconnect,write,enabled,remote,myId:()=>uid,moderator:()=>moderator,look};
  const outfits=window.makeOutfits?.(kit);
  if(outfits)kit.look=outfits.look;
  function remember(r,rows){
    const recent=rows.filter(v=>v.id!==r.id).sort((a,b)=>b.end-a.end).slice(0,99).map(a=>a.tale);
    r.tale=tales.choose(r,recent);r.look=kit.look();
    const draft=A.life()?.lastWords;
    r.words=draft&&!words.check(draft)?draft:tales.parts(r).story;r.source=draft?'own':'tale';
    r.pending=true;
  }
  function will(life=A.life(),label){
    const d=modal('Одна жизнь   /   Письмо в будущее','Завещание');
    tag(d.body,'p','Представь, что кто-то остановился у твоего камня. Что ему нужно знать, прежде чем идти дальше?');
    const text=tag(d.body,'textarea');text.rows=6;text.placeholder='Если ты читаешь эти строки…';
    text.setAttribute('aria-label','Завещание');
    text.value=(life?life.lastWords:preference('draft'))||'';
    const status=tag(d.body,'small','','heartCount');
    tag(d.body,'p',enabled?'Черновик увидишь только ты. После гибели сможешь дописать его и решить, кому показать.':'После гибели героя ты сможешь дописать письмо. Следующий герой в этом браузере услышит его у могилы.');
    const save=btn(d.foot,'Сохранить черновик',()=>{
      if(life){life.lastWords=text.value;A.save()}else preference('draft',text.value);
      if(label)label.textContent=text.value?'Изменить завещание':'Оставить завещание';
      d.close()
    },'heartGold');
    text.oninput=()=>{const err=text.value?words.check(text.value):'';status.textContent=err||Array.from(text.value).length+' / 600';save.disabled=!!err};
    text.oninput()
  }
  function promise(d){
    const bar=tag(d.querySelector('section'),'div',null,'hDraft');d.querySelector('footer').before(bar);
    tag(bar,'span','Когда твой путь закончится, что услышит следующий герой?');
    const b=btn(bar,preference('draft')?'Изменить завещание':'Оставить завещание',()=>will(null,b));
  }
  function sign(life){
    const draft=preference('draft');
    if(draft&&!words.check(draft)){life.lastWords=draft;preference('draft','')}
  }
  function funeral(r){
    const d=modal('Гавань Рассвета   /   Последний огонь',r.name);
    const sea=tag(d.body,'div',null,'hSea');tag(sea,'i');
    tag(d.body,'p','Мира зажигает фонарь. «Я сохраню твоё имя. И твои слова».');
    tag(d.body,'blockquote',r.words||'Минута тишины');
    tag(d.body,'small','Волны уносят свет за пределы гавани. В Зале павших остаётся запись об этом походе.');
    btn(d.foot,'Проститься',()=>d.close(),'heartGold')
  }
  function farewell(d,r){
    const footer=d.querySelector('footer'),home=d.querySelector('#hallHome'),again=d.querySelector('#hallNew');
    const card=tag(d,'section',null,'hLast');footer.before(card);
    function update(){
      card.replaceChildren();home.hidden=again.hidden=!!r.pending&&!r.volatile;
      footer.hidden=home.hidden;
      if(r.pending&&!r.volatile){
        tag(card,'strong','Этот поход окончен. Какими словами тебя запомнят?');
        tag(card,'small',r.source==='own'?'Твоё завещание уже здесь. Его можно изменить.':'Оставь письмо следующему герою или выбери готовую легенду.');
        const row=tag(card,'div',null,'heartRow');
        btn(row,'Последние слова',()=>editor(r,data=>{Object.assign(r,data);update();inscription(d,r,r)}),'heartQuill hallGold');
        btn(row,r.source==='own'?'Оставить завещание':'Оставить легенду',()=>{
          try{Object.assign(r,write(r.id,{pending:false}));update();inscription(d,r,r)}catch(e){tag(card,'small',e.message)}
        });
      }else if(!r.volatile){
        btn(card,'Проводы с Мирой',()=>funeral(r));tag(card,'small','Имя и послание сохранены. Новый герой начнёт с первого уровня.');
        if(enabled&&!r.donated){
          const give=btn(card,'Завещать дар незнакомцу',async()=>{
            give.disabled=true;
            try{
              await api('legacy',{name:r.name,run:String(r.id)});
              Object.assign(r,write(r.id,{donated:true}));update()
            }catch(e){give.disabled=false;tag(card,'small',e.message)}
          });
          tag(card,'small',(remote?'Один дар в сутки на аккаунт ВК. Герою нужно при жизни зайти в сетевую гавань. ':'')+'Мира зажжёт фонарь и передаст памятный дар другому игроку. Письмо останется у тебя.')
        }else if(r.donated)tag(card,'small','Мира приняла твой дар. В гавани горит ещё один фонарь.');
      }
    }
    update();
    const restart=again.onclick;
    again.onclick=()=>{if(!r.pending||r.volatile)restart()};
  }
  document.addEventListener('click',e=>{
    if(!e.target.closest?.('#wStart,#charCreate')||document.getElementById('lifeHall'))return;
    const pending=A.fallenList().find(row=>row.pending);
    if(pending){e.stopImmediatePropagation();e.preventDefault();A.hall(pending)}
  },true);
  function editor(row,refresh){
    const r=A.fallenList().find(v=>v.id===row.id)||row;
    const d=modal('Зал павших   /   '+r.name,'Последние слова'),b=d.body;
    tag(b,'p',r.cause?'Последний удар · '+r.cause:'Глубина '+r.depth,'heartFact');
    tag(b,'p','Дух повторит твои слова даже после мести. Не указывай контакты и личные данные.');
    const area=tag(b,'textarea');area.value=r.words??tales.parts(r).story;
    area.placeholder='Что скажешь следующему путнику?';area.rows=6;area.setAttribute('aria-label','Слова героя');
    const status=tag(b,'small','', 'heartCount'),buttons=tag(b,'div',null,'heartRow');
    let tale=r.tale??tales.choose(r),source=r.source||'tale';
    const choose=btn(buttons,'Другая легенда',()=>{tale=(tale+37)%tales.stories.length;area.value=tales.stories[tale];source='tale';validate()});
    const mute=btn(buttons,r.pending?'Короткая фраза':'Молчание',()=>{area.value=r.pending?'Я дошёл до этого камня. Дальше твой путь.':'';source=r.pending?'own':'quiet';pub.checked=false;validate()});
    const pub=document.createElement('input');pub.type='checkbox';
    if(enabled){
      const check=tag(b,'label',null,'heartCheck');pub.checked=!!r.onlineId;
      check.append(pub,'Показывать другим игрокам у могилы');
    }
    tag(b,'small',enabled?'Сервер получит имя, уровень, глубину, облик и послание. '+(remote?'Новые и изменённые надписи появятся у других после проверки.':'Управлять публикацией можно из этого браузера.'):'Послание сохранится в Зале павших в этом браузере.');
    const note=tag(b,'p','','heartIssue');note.setAttribute('role','status');
    const save=btn(d.foot,'Сохранить',async()=>{
      if(!validate())return;
      const updated=A.fallenList().find(v=>v.id===r.id);
      if(!updated||updated.words!==r.words||updated.onlineId!==r.onlineId){note.textContent='Запись изменилась. Открой её снова.';return}
      const content=area.value,shared=enabled&&pub.checked;
      const patch={words:content,source:content?source:'quiet',tale,pending:false};
      for(const control of [area,choose,mute,save,pub])control.disabled=true;
      note.textContent='Сохраняю…';
      try{
        if(shared)patch.onlineId=(await api('words',{id:r.onlineId,words:content,name:r.name,level:r.level,depth:r.depth,look:r.look})).id;
        else if(enabled&&r.onlineId){await api('remove',{id:r.onlineId});patch.onlineId=null}
        const data=write(r.id,patch);Object.assign(row,data);refresh(data);d.close();
      }catch(e){for(const control of [area,choose,mute,save,pub])control.disabled=false;validate();note.textContent=e.message}
    },'heartGold');
    function validate(){
      const n=Array.from(area.value).length;
      status.textContent=(source==='tale'?'Легенда · вымысел':n?'Своими словами':'Дух промолчит')+'   '+n+' / 600';
      note.textContent=n||r.pending?words.check(area.value):'';
      pub.disabled=!enabled||!n;if(!n)pub.checked=false;
      save.textContent=pub.checked?(remote?'На проверку':'Опубликовать'):enabled&&r.onlineId?'Снять с публикации':'Сохранить для себя';
      save.disabled=!!note.textContent;return !save.disabled;
    }
    area.oninput=()=>{source='own';validate()};pub.onchange=validate;validate();
  }
  function inscription(d,row,latest){
    const host=d.querySelector('footer small');host.replaceChildren();
    if(!latest?.pending)btn(host,row.source==='own'?'Моё послание':'Последние слова',()=>editor(row,r=>inscription(d,r,latest)),'heartQuill');
    const info=row.avenged?'Отомщён · '+row.avenged:enabled&&row.onlineId?(remote?'Передано в гавань':'Видно другим'):row.source==='quiet'?'Молчание':row.source==='own'?'Личное послание':'Легенда';
    tag(host,'span',info);
    const h=d.querySelector('#hallCause');
    h.textContent=row.cause?'Последний удар · '+row.cause:'';
    if(row.avenged)tag(h,'div','Отомщён · '+row.avenged);
    if(row.words)tag(h,'div',Array.from(row.words).slice(0,65).join('')+(Array.from(row.words).length>65?'…':''),'heartExcerpt');
  }
  Object.assign(kit,{will,funeral});
  const passage=window.makePassage?.(kit,outfits);
  const city=window.makeWaterfront?.(kit,outfits,passage);
  return {inscription,remember,passage,city,outfits,promise,will,sign,farewell,funeral};
};
