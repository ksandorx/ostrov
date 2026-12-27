/* © Разработка игр CG · Остров Заката · 3.0.9 · vk.ru/craftgamescg · См. RIGHTS.txt */
'use strict';
const by=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const local=['http:','https:'].includes(location.protocol)&&!!document.querySelector('meta[name="island-lab"]');
const message=s=>by('msg').textContent=s;
const startTip='Для локального отряда и журнала открой «Запустить отряд.cmd» в папке игры.';
const privateMode=document.querySelector('meta[name="island-private"]')?.content;
const trial=!!document.querySelector('meta[name="island-trial"]');
const unlockHint=trial?'Введи личный код приглашения на вкладке «Отряд».':'Введи PIN сервера на вкладке «Отряд».';
if(privateMode)by('dataNotes').textContent='Отправка кодов ошибок на сервер по умолчанию выключена. В меню «Сообщить» можно включить её или отправить отзыв вручную.';
if(trial){
  document.querySelector('h1 + p').textContent='Закрытый тест для 1–4 игроков. Используй вымышленное имя.';
  by('pin').autocomplete='off';
  by('pin').maxLength=48;by('pin').inputMode='text';by('pin').parentNode.firstChild.nodeValue='Приглашение ';
  by('profile').parentNode.hidden=true;by('profile').parentNode.nextElementSibling.textContent='У каждого приглашения свой кошелёк. Результаты предварительные. Походы с пропуском боёв проверяются отдельно.';
}
if(privateMode)document.querySelector('[data-tab=reports]').hidden=true;
if(privateMode==='pin'){
  by('pinArea').hidden=false;
  by('login').onclick=async()=>{
    try{
      const answer=await (await fetch('/lab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'login',pin:by('pin').value})})).json();
      if(answer.ok)location.reload();else message(answer.error)
    }catch{message(startTip)}
  }
}
function tickets(){try{return JSON.parse(localStorage.getItem('ozReturn')||'{}')}catch{return {}}}
for(const [id,t] of Object.entries(tickets())){
  if(Date.now()-t.saved>86400000)continue;
  const opt=add(by('returnCode'),'option','Отряд '+t.code+' · '+(t.name||t.profile.slice(-4)));opt.value=id;
  by('resumeArea').hidden=false
}
by('resume').onclick=()=>enter('resume');
async function enter(op){
  if(privateMode==='pin')return message(unlockHint);
  const prev=op==='resume'?tickets()[by('returnCode').value]:{};
  if(!local)return message(startTip);
  const code=by('code').value.trim();
  if(op==='join'&&!/^\d{6}$/.test(code))return message('Введи шесть цифр кода.');
  by('create').disabled=by('join').disabled=true;
  try{
    const reply=await fetch('/lab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({invite:params.get('invite'),who:localStorage.getItem('ozSquareId'),profile:by("profile").value,size:+by('size').value,campaign:by('campaign').checked,hard:by('hard').checked,code,...prev,op})});
    const info=await reply.json();
    if(info.error)return message(info.error);
    for(const k of Object.keys(sessionStorage))if(k.startsWith('ozParty:'))sessionStorage.removeItem(k);
    const {frame,ack,slain,slot,point,...ticket}=info;
    const cache=tickets();
    for(const id of Object.keys(cache))if(Date.now()-cache[id].saved>86400000)delete cache[id];
    cache[ticket.profile+ticket.code]={...ticket,saved:Date.now()};
    localStorage.setItem('ozReturn',JSON.stringify(cache));
    sessionStorage.setItem('ozParty:ticket',JSON.stringify(ticket));
    if(frame){
      if(point)sessionStorage.setItem('ozParty:returnPoint',JSON.stringify(point));
      sessionStorage.setItem('ozParty:profile:'+slot,frame);
      if(slot.startsWith('sunset-travel'))sessionStorage.setItem('ozParty:profile:sunset-mode-preview-v1','travel');
      sessionStorage.setItem('ozParty:joined','1');sessionStorage.setItem('ozParty:seq',String(ack));
      sessionStorage.setItem('ozParty:slain',String(slain));
      location.replace('index.html?party=1&ostrov_character=1&ostrov_open=play');return
    }
    location.replace('index.html?party=1&ostrov_character=1&ostrov_open=new');
  }catch{message(startTip)}finally{by('create').disabled=by('join').disabled=false}
}
function add(parent,tag,text){const e=document.createElement(tag);e.textContent=text;parent.append(e);return e}
function grid(title,cols,rows){
  const el=by('rows');
  add(el,'h2',title);
  if(!rows.length){add(el,'p','Записей пока нет.');return}
  const hold=add(el,'div','');hold.className='scroll';
  const table=add(hold,'table','');
  for(const [i,row] of [cols,...rows].entries()){
    const tr=add(table,'tr','');for(const v of row)add(tr,i?'td':'th',String(v??''))
  }
}
async function tab(id){
  document.querySelectorAll('nav button').forEach(e=>e.classList.toggle('on',e.dataset.tab===id));
  const stats=id==='reports',hall=id==='hall';
  by('play').hidden=id!=='play';by('results').hidden=id==='play';by('filters').hidden=stats;
  by('life').hidden=hall;
  const rows=by('rows');rows.replaceChildren();message('');
  if(!local)return message(startTip);
  if(id==='play')return;
  if(privateMode==='pin')return message(unlockHint);
  if(stats&&privateMode)return message('Журнал остаётся на компьютере ведущего.');
  try{
    const d=await (await fetch(stats?'/reports':'/board')).json();
    if(!document.querySelector('[data-tab='+id+']').classList.contains('on'))return;
    if(stats){
      const a=add(rows,'a','Скачать CSV для таблицы');a.href='/reports.csv';a.download='ostrov-reports.csv';
      add(rows,'p','Только сообщения с этого компьютера. Снимки хранятся отдельно в папке журнала.');
      grid('Частые случаи',['Код','Этап','Глубина','Строка','Случаи'],d.counts);
      grid('Последние записи',['Время','Код','Уровень','Устройство','Описание'],d.latest.map(r=>[new Date(r.date).toLocaleString('ru'),r.code,r.level,r.device,[r.stage,r.kind,r.cls,r.text,r.picture,r.fps?r.fps+' FPS':''].filter(Boolean).join(' · ')]));
    }else{
      const data=(hall?d.fallen:d.best).filter(r=>r.size===+by('category').value&&(hall||r.hard===by('hardFilter').checked));
      grid(hall?'Зал павших':'Рекорды походов',hall?['Герой','Пал на глубине','Дата','Отряд']:['Место','Пройдено','Участники','Достижения'],data.map((r,i)=>hall?[r.who,r.where,new Date(r.date).toLocaleDateString('ru'),r.team.join(', ')]:[i+1,r.depth,r.team.join(', '),[...new Set(Object.values(r.awards).flat())].join(', ')||'—']));
    }
  }catch{message(startTip)}
}
try{for(const [token,name] of Object.entries(JSON.parse(localStorage.getItem('ozMarketNames')||'{}'))){
  const option=add(by('profile'),'option',name+' · '+token.slice(-4));option.value=token
}}catch{}
for(const [x,y] of [['hard','campaign'],['campaign','hard']])by(x).onchange=()=>{if(by(x).checked)by(y).checked=false};
if(/^\d{6}$/.test(params.get('join')||''))by('code').value=params.get('join');
if(params.get('hard')==='1')by('hard').checked=true;
if(params.get('invite'))message('Создай отряд на двоих или больше. Приглашение получит выбранный игрок, если он ещё в сети.');
by('create').onclick=()=>enter('create');by('join').onclick=()=>enter('join');
by('code').onkeydown=e=>{if(e.key==='Enter')enter('join')};
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>tab(b.dataset.tab);
by('category').onchange=by('hardFilter').onchange=()=>tab(document.querySelector('nav .on').dataset.tab);
tab(['reports','board','hall'].includes(location.hash.slice(1))?location.hash.slice(1):'play');

