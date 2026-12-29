/* © Разработка игр CG · Остров Заката · 4.4.1 · vk.ru/craftgamescg · См. RIGHTS.txt */
'use strict';
// Use the existing window profiles. The stable section roots survive renderHero().
window.inventoryLayout = function ({panel,bar,profiles,key,save,fit}) {
  const blocks = [
    ['#charPanel .goldline','Золото и вместимость'],['#bagActs','Кнопки рюкзака'],['#bagFilt','Категории'],
    ['#bagSub','Подкатегории'],['#bagGrid','Предметы рюкзака'],['#stashHead','Заголовок сундука'],
    ['#stashGrid','Предметы сундука'],['#pickFilt','Сбор добычи'],
    ['#heroName','Имя героя'],['#heroCard','Класс и показатели'],['#gearSharpen','Заточка'],
    ['#eqList','Экипировка'],['#statGrid','Характеристики'],['#lookRow','Внешность'],
    ['#heroDetail','Сравнение'],['#selActs','Действия с вещью'],['#invAuto','Авторазбор'],['#invQuick','Быстрые действия']
  ].map(([selector,title],index)=>{
    const node=document.querySelector(selector);
    node.dataset.invBlock=selector;
    return {selector,title,node,index};
  });
  const button=bar.querySelector('[data-w=b]');
  button.textContent='Блоки';
  button.title='Настроить блоки инвентаря';
  button.setAttribute('aria-label',button.title);
  button.setAttribute('aria-expanded','false');
  const controls=document.createElement('div');
  controls.id='invBlockTools';
  controls.setAttribute('role','group');
  controls.setAttribute('aria-label','Настройки блока инвентаря');
  controls.innerHTML=
    '<select id="invBlockSelect" aria-label="Блок инвентаря"></select>'+
    '<select id="invBlockProperty" aria-label="Что изменить">'+
    '<option value="f">Текст</option><option value="z">Размер</option><option value="o">Видимость</option>'+
    '<option value="width">Ширина</option><option value="height">Высота</option></select>'+
    '<div class="invStep"><button type="button" id="invBlockLess" aria-label="Уменьшить выбранное значение">−</button>'+
    '<output id="invBlockValue" aria-live="polite"></output><button type="button" id="invBlockMore" aria-label="Увеличить выбранное значение">+</button></div>'+
    '<div class="invStep"><button type="button" id="invBlockUp" aria-label="Поднять блок" title="Поднять блок">↑</button>'+
    '<button type="button" id="invBlockDown" aria-label="Опустить блок" title="Опустить блок">↓</button></div>'+
    '<button type="button" id="invBlockReset" title="Сбросить выбранный блок">Сброс</button>'+
    '<button type="button" id="invBlockDone">Готово</button>';
  bar.append(controls);
  const el=id=>controls.querySelector('#invBlock'+id);
  const list=el('Select'),property=el('Property');
  let active=null,drag=null;
  const settings=b=>profiles[key(b.selector)]||{};
  const edit=b=>profiles[key(b.selector)] ||= {};
  const clamp=(n,min,max,base)=>Number.isFinite(n)?Math.min(max,Math.max(min,n)):base;
  const fields={f:[.7,2,1],z:[.65,1.8,1],o:[.3,1,1],width:[.45,1,1],height:[.2,1,1]};
  const value=(b,name)=>clamp(settings(b)[name],...fields[name]);
  function apply(b) {
    const {node,index}=b, o=settings(b), style=node.style;
    const z=value(b,'z'), w=value(b,'width'), h=value(b,'height');
    style.setProperty('--block-text',value(b,'f'));
    style.zoom=z===1?'':String(z);
    style.opacity=o.o==null?'':String(value(b,'o'));
    style.order=String(clamp(o.order,0,blocks.length,index));
    // Reserve real space in the column, including after a resolution change.
    // Old free offsets may never cover the next section or move it outside the scroll area.
    const width=o.width!=null?w*100+'%':o.w?Math.max(120,o.w/z)+'px':'';
    style.width=width;
    style.marginInlineStart=o.x&&width?'clamp(0px,'+(o.x/z)+'px, max(0px,100% - '+width+'))':'';
    style.marginBlockStart=o.y>0?Math.min(o.y/z,60)+'px':'';
    style.maxHeight=o.height!=null?(h<1?'max(70px,'+h*100+'%)':''):o.h?Math.max(70,o.h/z)+'px':'';
    style.overflow=style.maxHeight?'auto':'';
  }
  function visible(b){return b.node.offsetHeight>0 && b.node.offsetWidth>0}
  const group=b=>blocks.filter(x=>x.node.parentNode===b.node.parentNode)
    .sort((a,b)=>Number(a.node.style.order)-Number(b.node.style.order)||a.index-b.index);
  function paint() {
    if(!active)return;
    const k=property.value,v=value(active,k),siblings=group(active).filter(visible);
    el('Value').value=k==='height'&&v===1?'Авто':Math.round(v*100)+'%';
    el('Less').disabled=v<=fields[k][0];
    el('More').disabled=v>=fields[k][1];
    el('Up').disabled=siblings[0]===active;
    el('Down').disabled=siblings.at(-1)===active;
    list.value=active.selector;
  }
  function pick(b,reveal=true) {
    if(!b)return;
    active?.node.classList.remove('invSelected');
    active=b;
    b.node.classList.add('invSelected');
    paint();
    if(reveal)b.node.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function refresh() {
    const options=blocks.filter(visible);
    if(!options.length){close();return}
    list.replaceChildren(...options.map(b=>new Option(b.title,b.selector)));
    pick(options.includes(active)?active:options.find(b=>b.selector==='#bagActs')||options[0],false);
  }
  function open(){
    panel.classList.add('invEditing');
    bar.classList.add('invEditing');
    button.setAttribute('aria-expanded','true');
    fit();refresh();
    if(active)pick(active);
  }
  function close(){
    active?.node.classList.remove('invSelected');
    drag=active=null;
    bar.classList.remove('invEditing');
    panel.classList.remove('invEditing');
    button.setAttribute('aria-expanded','false');
    fit();
  }
  function move(to) {
    const row=group(active),start=Math.min(...row.map(b=>b.index));
    const i=row.indexOf(to);
    if(i<0||active===to)return;
    row.splice(row.indexOf(active),1);row.splice(i,0,active);
    row.forEach((b,j)=>{edit(b).order=start+j;apply(b)});
    save();pick(active);
  }
  function step(dir){
    if(!active)return;
    const k=property.value;
    edit(active)[k]=clamp(Math.round((value(active,k)+dir*.1)*100)/100,...fields[k]);
    apply(active);save();paint();
  }
  list.onchange=()=>pick(blocks.find(b=>b.selector===list.value));
  property.onchange=paint;
  for(const [suffix,dir] of [['Less',-1],['More',1]])el(suffix).onclick=()=>step(dir);
  for(const [suffix,dir] of [['Up',-1],['Down',1]])el(suffix).onclick=()=>{
    const row=group(active).filter(visible);move(row[row.indexOf(active)+dir]);
  };
  el('Reset').onclick=()=>{
    if(!active)return;
    const row=group(active).filter(b=>b!==active);
    const start=Math.min(active.index,...row.map(b=>b.index));
    row.splice(active.index-start,0,active);
    delete profiles[key(active.selector)];
    row.forEach((b,i)=>{if(b!==active)edit(b).order=start+i;apply(b)});
    save();pick(active);
  };
  el('Done').onclick=close;
  const find=node=>blocks.find(b=>b.node===node?.closest('[data-inv-block]'));
  panel.addEventListener('pointerdown',ev=>{
    if(!active||!ev.isPrimary||ev.button!==0)return;
    const b=find(ev.target);
    if(!b)return;
    pick(b,false);
    if(ev.pointerType==='mouse')drag={y:ev.clientY,id:ev.pointerId};
    ev.stopPropagation();
  },true);
  document.addEventListener('pointerup',ev=>{
    if(!drag||drag.id!==ev.pointerId)return;
    const to=find(document.elementFromPoint(ev.clientX,ev.clientY));
    if(to&&Math.abs(ev.clientY-drag.y)>6)move(to);
    drag=null;
  },true);
  panel.addEventListener('pointercancel',()=>{drag=null});
  panel.addEventListener('click',ev=>{
    if(!active)return;
    if(ev.target.closest('[data-inv-page]')){requestAnimationFrame(refresh);return}
    ev.preventDefault();ev.stopImmediatePropagation();
  },true);
  panel.addEventListener('wheel',ev=>{
    if(!active||!ev.shiftKey)return;
    ev.preventDefault();step(ev.deltaY<0?1:-1);
  },{passive:false});
  new MutationObserver(()=>{if(active&&panel.hidden)close()}).observe(panel,{attributes:true,attributeFilter:['hidden']});
  new ResizeObserver(()=>{if(active)refresh()}).observe(panel);
  const applyAll=()=>{blocks.forEach(apply);if(active)refresh()};
  applyAll();
  // The confirmation uses the native modal layer, so its controls must live inside it.
  function loot(dialog){
    const tools=document.createElement('details'),handle=dialog.querySelector('h2');
    tools.id='lootTune';
    tools.innerHTML='<summary>Настроить окно</summary><div>'+
      '<select id="lootPart" aria-label="Блок разбора"><option value="dialog">Разбор рюкзака</option><option value="lootNow">Только сейчас</option><option value="lootAuto">Разобрать и включить авто</option></select>'+
      '<select id="lootSetting" aria-label="Свойство"><option value="size">Размер</option><option value="text">Текст</option><option value="opacity">Видимость</option></select></div>'+
      '<div><button id="lootLess" aria-label="Уменьшить">−</button><output></output><button id="lootMore" aria-label="Увеличить">+</button>'+
      '<button id="lootSwap">Поменять местами</button><button id="lootReset">Сброс</button></div>';
    dialog.append(tools);
    const part=tools.querySelector('#lootPart'),property=tools.querySelector('#lootSetting');
    const get=()=>profiles[key('lootReview')]||{}, read=id=>get()[id]||{};
    const bounds=(n,lo,hi)=>Math.max(lo,Math.min(hi,Number(n)||0));
    const value=(id,k)=>bounds(read(id)[k]??100,k==='opacity'?40:75,k==='opacity'?100:165);
    function adjust(){
      const state=read('dialog'),edgeX=Math.max(0,(innerWidth-dialog.offsetWidth)/2-5),edgeY=Math.max(0,(innerHeight-dialog.offsetHeight)/2-5);
      dialog.style.translate=bounds(state.x,-edgeX,edgeX)+'px '+bounds(state.y,-edgeY,edgeY)+'px';
    }
    function draw(){
      dialog.style.width=4.4*value('dialog','size')+'px';
      dialog.style.fontSize=.14*value('dialog','text')+'px';
      dialog.style.opacity=value('dialog','opacity')/100;
      const now=dialog.querySelector('#lootNow'),auto=dialog.querySelector('#lootAuto');
      if(get().swapped?now.nextElementSibling:auto.nextElementSibling)now.parentNode.append(get().swapped?now:auto);
      for(const b of [now,auto]){
        b.style.minHeight=.48*value(b.id,'size')+'px';
        b.style.fontSize=value(b.id,'text')+'%';
        b.style.opacity=b.disabled?'':value(b.id,'opacity')/100;
      }
      tools.querySelector('output').textContent=value(part.value,property.value)+'%';
      adjust();
    }
    const write=()=>profiles[key('lootReview')]||=(Object.create(null));
    function change(amount){
      const o=write(),id=part.value,k=property.value;
      (o[id]||={})[k]=value(id,k)+amount;o[id][k]=value(id,k);draw();save();
    }
    tools.onchange=draw;
    tools.querySelector('#lootMore').onclick=()=>change(10);
    tools.querySelector('#lootLess').onclick=()=>change(-10);
    tools.querySelector('#lootSwap').onclick=()=>{write().swapped=!get().swapped;draw();save()};
    tools.querySelector('#lootReset').onclick=()=>{delete profiles[key('lootReview')];draw();save()};
    handle.title='Перетащи окно разбора рюкзака';
    let start=null;
    handle.onpointerdown=e=>{
      if(e.button)return;
      const r=dialog.getBoundingClientRect();
      start=[e.clientX-r.left+(innerWidth-r.width)/2,e.clientY-r.top+(innerHeight-r.height)/2];
      handle.setPointerCapture(e.pointerId);e.preventDefault();
    };
    handle.onpointermove=e=>{
      if(!start||!handle.hasPointerCapture(e.pointerId))return;
      Object.assign(write().dialog||=( {} ),{x:e.clientX-start[0],y:e.clientY-start[1]});adjust();
    };
    handle.onlostpointercapture=()=>{start=null;save()};
    const resize=new ResizeObserver(adjust);resize.observe(dialog);
    window.addEventListener('resize',draw);
    dialog.lootCleanup=()=>{
      resize.disconnect();window.removeEventListener('resize',draw);
      for(const k of ['translate','width','font-size','opacity'])dialog.style.removeProperty(k);
      delete dialog.lootCleanup;
    };
    draw();
  }
  return {applyAll,loot,action(a){
    if(a==='b'){active?close():open();return true}
    if(a==='br'){blocks.forEach(b=>delete profiles[key(b.selector)]);applyAll();save();return true}
    return false;
  }};
};
