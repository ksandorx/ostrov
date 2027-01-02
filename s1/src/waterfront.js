window.makeWaterfront=function(A,O,passage){
  'use strict';
  const T=THREE,{tag,btn,modal,preference,api,market:M}=A;
  const row=document.getElementById('nbar');
  const gate=btn(row,'',()=>open(false),'btn nb hudIcon');gate.id='havenDoor';gate.hidden=true;
  document.getElementById('tideMap')?.after(gate);
  gate.title='Домой · Деревня Рассвета. Вне боя можно вернуться на это же место.';
  gate.setAttribute('aria-label','Портал домой в Деревню Рассвета');
  // Direct feedback on a button press remains available with loot notices off.
  const notice=tag(document.getElementById('stage'),'div','');
  notice.id='havenFeedback';notice.setAttribute('role','status');
  let clearNotice;
  function feedback(text){
    clearTimeout(clearNotice);notice.textContent=text;
    if(text)clearNotice=setTimeout(()=>{notice.textContent=''},3000);
  }
  gate.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11 12 3l9 8M5 10v10h5v-5a2 2 0 0 1 4 0v5h5V10"/><path d="M9 10h6"/></svg><span>Домой</span>';
  // Stable numbers keep saved layouts and the village directory compatible.
  const spots=[null,['Кузнец',-5.8,-3,'warrior'],['Портной',5.8,-3,'mage'],
    ['Торговец',-5.8,2,'wanderer'],null,null,['Мастер навыков',5.8,2,'mage']];
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));

  const C={account:null,net:null,update,say,online:()=>!!live?.online,leaveSquare,identify};
  const exchange=A.enabled?window.makeExchange(A,O,C):null;
  let live=null,lastCheck=0,arriving=false;
  const layout=()=>document.dispatchEvent(new Event('village-layout'));
  A.identify=identify;
  function identify(d,id){
    d.id=id;d.classList.add('hVillageUI');
    if(!d.classList.contains('hHaven'))d.dataset.layoutElement='';
    const x=d.querySelector('.heartX');x.id=id+'Close';x.setAttribute('aria-label','Закрыть · '+d.getAttribute('aria-label'));
    d.addEventListener('cancel',e=>{if(document.body.classList.contains('layEdit'))e.preventDefault()});
    // Closing a nested sheet makes the previous button row interactive again.
    d.addEventListener('close',layout,{once:true});
    queueMicrotask(layout);
    return d
  }
  // The village is location 1. Combat depth and the player's score are independent.
  document.addEventListener('sunset-play-started',()=>{
    const saved=A.state().villageJournal?.inVillage;
    arriving=A.one()&&(saved===true||saved==null&&A.game()?.depth===1)
  });
  function start(){
    if(!arriving)return false;
    if(!A.ready())return false;
    if(!A.canVisit()){arriving=false;return false}
    if(!A.idle()||document.querySelector('dialog[open]'))return false;
    arriving=false;open(true);return !!live
  }
  // Keep the journal and unlocked appearance, without loading the puzzle scene.
  function heritage(){
    const earned=A.state().villageJournal.lighthouse||{seals:0};
    if(earned.treasure)O.learn([{skin:24}]);
    return earned;
  }
  function hud(){
    if(performance.now()-lastCheck<150)return;lastCheck=performance.now();
    const hidden=!!(live||!A.ready()||!A.canVisit());
    if(gate.hidden!==hidden)gate.hidden=hidden;
    const menu=document.getElementById('hudQuick-home');
    if(menu&&menu.hidden!==hidden)menu.hidden=hidden;
  }
  function say(text){if(live){live.note.textContent=text;live.until=performance.now()+3600}}
  function update(data){
    if(!live||!data?.bag)return;
    // Only copy puzzle milestones from the server to the hero. A 4.3.0 save
    // never imports money or creates a tradable copy of a local cosmetic.
    const q=heritage(),before=JSON.stringify(q);
    q.seals|=data.seals;
    for(const k of ['clue','scouted','opened','treasure'])if(data[k])q[k]=true;
    if(q.seals===7)q.clue=true;
    if(JSON.stringify(q)!==before){A.state().villageJournal.lighthouse=q;A.save()}
    live.server=data;
    C.account={...data,...q};O.learn(data.bag);
  }
  function location(){
    const pos=live.player.root.position;
    return {x:Math.round(pos.x*10),z:Math.round(pos.z*10)}
  }
  function offline(w,message){
    if(w!==live)return;
    w.online=false;w.server=C.net=null;
    exchange?.reset();A.disconnect();
    for(const v of w.visitors.values()){v.actor.dispose();v.badge.remove()}
    w.visitors.clear();
    for(const light of w.gifts)light.visible=false;
    C.account=heritage();
    w.players.textContent=w.consent?'Подключиться':'Общая площадь';say(message)
  }
  function leaveSquare(){
    if(!live)return;
    live.consent=false;preference(A.squareKey,false);
    offline(live,'Ты в деревне один. Чтобы встретить игроков, открой общую площадь.')
  }
  function consent(w){
    if(w.connecting)return;
    const d=identify(modal('Деревня','Общая площадь'),'villageConsent');
    tag(d.body,'p','Другие игроки увидят имя, облик и перемещения героя. У торговца можно обмениваться эскизами, а через список игроков собрать отряд.');
    tag(d.body,'small','Вход через ВК. Монеты площади и эскизы хранятся на сервере. Золото героя остаётся при нём.');
    tag(d.body,'p','При возвращении в деревню ты снова будешь в сети. В списке игроков можно выбрать «Остаться одному».');
    btn(d.foot,'Остаться одному',()=>d.close()).id='villageSolo';
    btn(d.foot,'Войти на площадь',()=>{d.close();w.consent=true;preference(A.squareKey,true);join(w)},'heartGold').id='villageJoin'
  }
  async function join(w){
    if(w.connecting||w!==live||!A.enabled)return;
    w.connecting=true;
    const returning=w.online;
    w.players.textContent='Подключение…';w.players.disabled=true;
    try{
      await A.connect();
      if(w!==live||!w.d.open)return;
      const data=await api('arrive',{name:A.state().hname||'Странник',look:O.look(),run:A.life()?.id});
      if(w!==live||!w.d.open){if(!live)api('depart').catch(()=>{});return}
      if(!returning){
        w.fullPier=!!data.fullPier;
        w.keys.clear();walkTarget(w,data.spawn.x,data.spawn.z);w.player.root.position.copy(w.goal)
      }
      update(data);w.online=true;w.players.textContent='На площади · 1';
      if(!returning)say('Ты на общей площади. Нажми на имя игрока, чтобы познакомиться.');
      layout();sync(w)
    }catch(e){offline(w,e.message)}
    finally{w.connecting=w.players.disabled=false}
  }
  async function sync(w){
    if(w!==live||w.busy||!w.online)return;
    w.busy=true;
    try{
      const data=await api('walk',location());if(w!==live||!w.online)return;
      C.net=data;
      const count='На площади · '+(1+data.people.length)+(data.group?' · отряд':'');
      if(w.players.textContent!==count){w.players.textContent=count;layout()}
      for(const [id,p] of w.visitors)if(!data.people.some(t=>t.id===id)){p.actor.dispose();p.badge.remove();w.visitors.delete(id)}
      for(const v of data.people){
        let p=w.visitors.get(v.id);
        const key=JSON.stringify(v.look);
        if(!p||key!==p.key){
          p?.actor.dispose();p?.badge.remove();
          const actor=O.actor(v.look);w.scene.add(actor.root);actor.root.position.set(v.x,0,v.z);
          const badge=btn(w.layer,v.name,()=>exchange.inspect(v),'hPin hVisitor');
          p={actor,badge,key};w.visitors.set(v.id,p)
        }
        p.x=v.x;p.z=v.z;
      }
      w.gifts.forEach((light,i)=>light.visible=!!data.lamps?.[i]);
      if(!w.panel)exchange.sync(data)
    }catch(e){offline(w,e.message)}
    finally{w.busy=false}
  }
  function go(i){
    if(!live)return;const [,x,z]=spots[i];live.goal.set(x-Math.sign(x)*.94,0,z);live.action=i;live.keys.clear()
  }
  // Keep the expedition paused and the socket alive while using normal hero panels.
  function heroPanel(w,id){
    if(w!==live||w.panel)return;
    w.action=null;w.keys.clear();w.panel=true;
    w.d.close();w.d.show();w.d.inert=true;w.d.classList.add('villageBackdrop');
    M.openPanel(id);
  }
  function updateHero(w){
    const pos=w.player.root.position.clone();
    w.player.dispose();w.player=O.actor(O.look());w.scene.add(w.player.root);w.player.root.position.copy(pos);
    if(w.online)join(w)
  }
  function destination(){return (live?.fromField?'Назад':'В бой')+' · глубина '+A.game().depth}
  function visit(index){
    const w=live;if(!w)return;
    if(index===0){
      const d=identify(passage.mira(),'villageMemorial');
      // Memorial gifts are independent of the retired lighthouse puzzle.
      if(w.online)api('visit').then(data=>{
        if(live!==w||!w.online)return;
        update(data);
        if(!d.open)return;
        if(data.newGift){
          tag(d.body,'blockquote',data.newGift+' оставил дар в память о своём походе.');
          M.sfx('level')
        }
        if(data.mail?.length)tag(d.body,'small','Дары памяти · '+data.mail.map(r=>r.from+' — '+(r.kind==='key'?'ключ':'янтарь')).join(', '))
      }).catch(()=>{if(d.open)tag(d.body,'small','Дары памяти пока недоступны.')});
      return d
    }

    const label=index===9?'Дом':spots[index][0],d=identify(modal('Деревня · Гавань Рассвета',label),'villageNPC'+index),b=d.body,s=A.state();
    const link=(text,fn,key=text)=>{
      const a=btn(b,text,fn,'hEntry');
      a.id=d.id+'-'+key.toLowerCase().replace(/[^а-яёa-z0-9]+/g,'-');
      return a
    };
    const mirror=()=>{const sub=O.open();sub.addEventListener('close',()=>{
      if(live!==w)return;
      updateHero(w);
      if(sub.dataset.applied){d.close();say('Облик надет')}
    })};
    const panel=id=>{d.close();heroPanel(w,id)};

    if(index===1){

      link('Кузнец · заточка оружия и брони',()=>stock('forge'));
      link('Оружейник · коллекция клинков',mirror);
      link('Ювелир · заточка колец и амулета',()=>stock('jewels'))
    }
    if(index===2){

      link('Примерить облик',mirror);
      link('? Как открыть облики',O.help,'outfitsHelp');
      tag(b,'p','Цвет одежды можно менять сразу. Для особых доспехов и клинков собирай эскизы в Глубинах.')
    }
    if(index===3){
      link('Магазин · Авто всё',store,'store');
      if(C.online())link('Аукцион эскизов',()=>exchange.market());
      link('Торговец · продать вещи',()=>stock('sell'));
      link('Алхимик · переплавка Ци',()=>{
        const page=modal('Рынок   /   Для монаха','Переплавка Ци');
        tag(page.body,'small','Монах может переплавить неподходящее снаряжение. Предметы с замком и заточкой защищены. Подтверждение откроется после выхода из гавани.');
        s.bag.forEach((it,i)=>{if(M.mayMelt(it))btn(page.body,M.itemName(it),()=>{
          page.close();d.close();w.after=()=>{if(s.bag[i]===it)M.meltConfirm(i)};close()
        },'hEntry')});
        if(!page.body.querySelector('button'))tag(page.body,'p','В рюкзаке нет подходящих вещей.')
      });

      link('Положить в сундук',()=>stock('deposit'),'deposit');
      link('Забрать из сундука',()=>stock('withdraw'));
      tag(b,'small','Боевые вещи и золото принадлежат этому герою.'+(C.online()?' На сервере гавани хранятся эскизы и отдельные монеты.':''))
    }

    if(index===6){
      link('Навыки и книги',()=>panel('skillPanel'));
      link('Зал павших и память героев',()=>visit(0),'memory');
      if(C.online()&&A.moderator())link('Проверить надписи',review);
      if(A.life())link('Моё завещание',()=>A.will());

    }
    if(index===9){
      tag(b,'p','Ключ от дома остаётся у следующего героя на этом устройстве. Вместе с домом он получит семейную летопись и коллекцию обликов.');
      const row=tag(b,'div','Цвет огня','heartRow');
      ['Янтарь','Лазурь','Мята'].forEach((t,i)=>btn(row,t,()=>{preference('hearth',i);w.hearth.color.setHex([0xffae51,0x6da4ff,0x56efc4][i]);say('В доме зажжён новый огонь')}));
      for(const r of A.fallenList().slice(0,20))link(r.name+' · '+r.level+' ур. · '+r.depth+' гл.',()=>A.funeral(r));
      link('Семейный гардероб',mirror)
    }
  }
  function review(){
    const d=modal('Храм   /   Модерация','Надписи и жалобы'),b=d.body;
    async function refresh(){
      b.replaceChildren();tag(b,'p','Получаю очередь…');
      try{
        const rows=await api('review');if(!d.open)return;
        b.replaceChildren();
        if(!rows.length)tag(b,'p','Все надписи проверены.');
        for(const row of rows){
          tag(b,'strong',row.name+' · глубина '+row.depth+' · жалоб '+row.reports);
          tag(b,'blockquote',row.words);
          const actions=tag(b,'div',null,'heartRow');
          for(const [verdict,label] of [['approve','Разрешить'],['reject','Отклонить']]){
            btn(actions,label,async()=>{
              for(const button of b.querySelectorAll('button'))button.disabled=true;
              try{await api('moderate',{id:row.id,revision:row.revision,verdict});await refresh()}
              catch(err){tag(actions,'small',err.message)}
            })
          }
        }
      }catch(err){b.replaceChildren();tag(b,'p',err.message)}
    }
    btn(d.foot,'Обновить',refresh);refresh()
  }
  function stock(mode){
    const s=A.state(),titles={sell:'Продажа',deposit:'Положить в сундук',withdraw:'Забрать вещи',forge:'Кузнец',jewels:'Ювелир'};
    const d=identify(modal('Деревня · Мастерские',titles[mode]),'villageStock-'+mode),b=d.body;
    function draw(){
      b.replaceChildren();const forge=['forge','jewels'].includes(mode);
      tag(b,'p','Золото · '+s.gold+'   /   Рюкзак · '+s.bag.length+' из '+s.bagMax);
      if(forge)tag(b,'small','Заточка может не удаться. С +6 при неудаче теряется один уровень заточки.');
      const list=forge?s.eq:mode==='withdraw'?s.stash:s.bag;
      let shown=0;for(const [k,it] of Object.entries(list)){
        if(!it||forge&&(mode==='jewels')!==/^(ring|amulet)/.test(k))continue;
        shown++;const line=tag(b,'article',null,'hEntry');
        tag(line,'b',M.itemName(it)+'  ');
        const price=forge?M.sharpCost(it):mode==='sell'?M.sellPrice(it):0;
        const act=btn(line,mode==='sell'?'Продать за '+price:forge?(it.plus>=10?'Предел':'Заточить за '+price):titles[mode],()=>{
          if(list[k]!==it)return draw();
          if(forge)M.sharpen(k);else if(mode==='sell')M.sellBag(+k);else if(mode==='deposit')M.toStash(+k);else M.fromStash(+k);
          A.save();M.refreshAll();draw()
        });
        act.id=d.id+'-'+(forge?k:it.id??k);
        act.setAttribute('aria-label',titles[mode]+' · '+M.itemName(it));
        act.disabled=!!(forge&&(it.plus>=10||s.gold<price)||mode==='sell'&&(it.lock||it.tier>1||it.plus>0||M.questGear(it)))
      }
      if(!shown)tag(b,'small','Здесь пока нет подходящих вещей.')
      queueMicrotask(layout)
    }
    draw()
  }
  function routeTitle(){
    const n=A.game().depth;
    return A.canDescend()?'Глубина '+(n+1):'Глубина '+n
  }
  function travel(){
    if(!live||!A.ready())return;
    if(A.canDescend())live.after=A.descend;
    close()
  }
  function bloodGate(){
    const w=live;if(!w||!A.ready())return;
    const d=identify(modal('Арена · Волны противников','Кровавые врата'),'villageArena');
    const config=A.townArena;
    tag(d.body,'p','За каждую зачищенную волну получишь сундуки. Арена не повышает глубину.'+(A.life()?' В «Одной жизни» гибель окончательна.':''));
    const label=tag(d.body,'label'),value=tag(label,'b'),range=tag(label,'input');
    range.type='range';range.min=1;range.max=100;range.value=config.difficulty();range.id='villageArenaDifficulty';
    range.oninput=()=>value.textContent='Сложность '+range.value+' · '+config.name(+range.value);
    range.oninput();
    tag(d.body,'p','Выбери число волн, чтобы войти');
    const choices=tag(d.body,'div',null,'hDirectory');
    for(const count of [10,30,100,1000]){
      btn(choices,count+' волн',()=>{
        if(live!==w||!A.ready())return;
        d.close();w.after=()=>config.enter(+range.value,count);close()
      },'heartGold').id='villageArenaWaves'+count
    }
    btn(d.foot,'Остаться в деревне',()=>d.close()).id='villageArenaCancel'
  }
  function directory(){
    const w=live,d=identify(modal('Безопасная зона','Деревня Рассвета'),'villageDirectory');
    const grid=tag(d.body,'div',null,'hDirectory');
    const action=(id,title,fn)=>{
      const b=btn(grid,title,()=>{d.close();fn()});b.id=id;return b
    };
    action('villageDirectoryPortal',routeTitle(),travel);
    action('villageDirectoryBlood','Кровавые врата',bloodGate);
    const info={1:'Заточка и клинки',2:'Облики и краски',3:'Продажа, сундук и алхимия',6:'Навыки и книги'};
    spots.forEach((v,i)=>{if(v)tag(action('villageGo'+i,v[0],()=>go(i)),'small',info[i])});
    action('villageHero','Герой',()=>heroPanel(w,'charPanel'));
    action('villagePets','Питомцы и ездовые животные',()=>heroPanel(w,'petPanel'));
    action('villageDirectoryHome','Дом',()=>visit(9));
    action('villageDirectoryMemory','Зал павших',()=>visit(0));
    action('villageHelp','Обучение',guide);
    action('villageShop','Магазин',store);
    if(w.players)grid.append(w.players);
    if(w.fromField)action('villageReturn',destination(),close)
  }
  function close(){live?.d.close()}
  function open(initial=false){
    if(live||!A.idle()||!A.ready()||document.querySelector('dialog[open]'))return;
    if(!A.canVisit())return feedback('Сначала выйдите с арены.');
    const reason=!initial&&A.prepareHome();if(reason)return feedback(reason);
    feedback('');
    const s=A.state(),paused=s.paused;
    s.paused=true;A.pause();gate.hidden=true;
    const view=initial?{yaw:0,tilt:.86,distance:innerWidth/innerHeight<.6?22:18}:A.townView.read();
    const w=live={keys:new Set(),scene:new T.Scene(),camera:new T.PerspectiveCamera(45,1,.1,130),...view,
      goal:new T.Vector3(0,0,3.55),action:null,visitors:new Map(),pins:[],figures:[],gates:[],gifts:[],owned:new Set(),until:0};
    w.fromField=!initial;
    C.net=C.account=null;
    w.consent=preference(A.squareKey)===true;
    const d=w.d=identify(modal('Локация 1 · Безопасная зона','Деревня Рассвета',()=>{
      if(w.d.open||w!==live)return;
      cancelAnimationFrame(w.req);w.resetInput?.();clearInterval(w.rankingTimer);
      for(const m of w.statues||[])m.actor?.dispose();
      clearInterval(w.interval);exchange?.reset();
      if(w.changedView)A.townView.apply(w);
      if(w.online||w.connecting)A.disconnect();
      for(const a of [w.player,...w.figures,...Array.from(w.visitors.values(),v=>v.actor)])a?.dispose();
      for(const r of [...(w.village?.resources||[]),...w.owned])r?.dispose?.();
      w.renderer?.dispose();w.renderer?.forceContextLoss();live=null;
      A.pause();s.paused=paused;s.villageJournal.inVillage=false;A.save();layout();w.after?.()
    },'hHaven'),'villageHub');
    const head=d.querySelector('header'),exit=head.querySelector('.heartX');
    head.firstElementChild.remove();d.foot.remove();
    exit.title=destination();exit.setAttribute('aria-label','Выйти из деревни · '+destination());
    const menu=btn(head,'☰',directory);menu.id='villageResidents';
    menu.title='Меню деревни';menu.setAttribute('aria-label',menu.title);head.prepend(menu);
    const cv=w.cv=tag(d.body,'canvas',null,'hHarborCanvas');cv.setAttribute('aria-label','Площадь деревни');w.layer=tag(d.body,'div',null,'hLabels');
    w.note=tag(d.body,'div','','hNote');w.note.setAttribute('role','status');
    C.account=heritage();
    if(A.enabled){
      w.players=btn(document.createDocumentFragment(),'Общая площадь',()=>{
        w.players.closest('dialog')?.close();
        if(w.online)exchange.crowd();else if(w.consent||!A.remote)join(w);else consent(w)
      });
      w.players.id='villagePeople';w.players.setAttribute('aria-description','Встречи с игроками ВК');
    }
    try{
      const renderer=w.renderer=new T.WebGLRenderer({canvas:cv,antialias:true});
      renderer.setPixelRatio(Math.min(1.55,devicePixelRatio));w.village=A.assets.village(true);w.scene.add(w.village.root);
      decorate(w);w.player=O.actor(O.look());w.scene.add(w.player.root);w.player.root.position.copy(w.goal);
      controls(w);
      if(A.enabled){if(!A.remote||w.consent)join(w);w.interval=setInterval(()=>sync(w),360)}
      if(!s.villageJournal.inVillage){s.villageJournal.inVillage=true;A.save()}
      M.sfx('portal');
      if(initial&&!s.villageJournal.townGuide){
        say('Синий портал ведёт в Глубины. Подсказки — в меню ☰');
        s.villageJournal.townGuide=true;A.save()
      }
      w.last=performance.now();w.req=requestAnimationFrame(t=>frame(w,t));
    }catch(err){console.error(err);d.close();feedback('Не удалось открыть деревню. Повторите попытку.')}
  }
  // The dock is walkable. Approach its entrance first when coming from either bank.
  function onDock(x,z){return Math.abs(x)<=1.17&&z>6.35}
  function ground(w,x,z){
    return onDock(x,z)?w.village.plaza+.16:w.village.height(x,z)
  }
  function walkTarget(w,x,z){
    x=clamp(x,-8.4,8.4);
    // Older shared squares only accept the original shoreline rectangle.
    const oldBounds=w.online&&!w.fullPier;
    const limit=Math.abs(x)<=1.17?14.1:w.village.shore(x)-1.5;
    z=clamp(z,oldBounds?-6.4:-7.55,oldBounds?Math.min(limit,9.4):limit);
    w.goal.set(x,0,z);w.action=null
  }
  function controls(w){
    const v=new T.Vector2(),ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0),0),dest=new T.Vector3();
    const canvas=w.cv,pointers=new Map(),view=A.townView;
    const base=tag(w.d.body,'div',null,'villageStick'),knob=tag(base,'i');
    base.hidden=true;
    function release(){base.hidden=true;w.stick=null}
    function reset(){pointers.clear();w.keys.clear();release()}
    window.addEventListener('blur',reset);
    w.resetInput=()=>{reset();window.removeEventListener('blur',reset)};
    const gap=()=>{const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y)};
    const click=e=>{
      const r=canvas.getBoundingClientRect();
      v.set(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height);ray.setFromCamera(v,w.camera);
      for(const gate of w.gates)if(ray.intersectObject(gate.disc).length){gate.open();return}
      const hit=ray.intersectObjects(w.figures.map(a=>a.root),true)[0];
      if(hit){
        let n=hit.object;while(n&&n.userData.merchant==null)n=n.parent;
        if(n){go(n.userData.merchant);return}
      }
      plane.constant=-w.village.plaza;
      if(ray.ray.intersectPlane(plane,dest))walkTarget(w,dest.x,dest.z)
    };
    canvas.oncontextmenu=e=>e.preventDefault();
    canvas.onpointerdown=e=>{
      if(!w.width||document.body.classList.contains('layEdit'))return;
      e.preventDefault();canvas.setPointerCapture(e.pointerId);
      const touch=e.pointerType==='touch',r=canvas.getBoundingClientRect();
      const p={x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,moved:e.button!==0,touch,left:touch&&e.clientX-r.left<r.width*.45};
      pointers.set(e.pointerId,p);
      if(pointers.size>1){release();for(const q of pointers.values())q.moved=q.pinched=true}
      else if(p.left){
        base.style.left=p.x-r.left+'px';base.style.top=p.y-r.top+'px';
        knob.style.transform='';base.hidden=false
      }else if(!touch&&e.button===0)click(e)
    };
    canvas.onpointermove=e=>{
      const p=pointers.get(e.pointerId);if(!p)return;
      const dx=e.clientX-p.x,dy=e.clientY-p.y;
      const before=pointers.size===2?gap():0;
      p.x=e.clientX;p.y=e.clientY;
      if(pointers.size>1){
        if(before>5&&gap()>5){w.distance=clamp(w.distance*before/gap(),5,42);w.wheel=null;w.changedView=true}
        return
      }
      if(p.pinched)return;
      if(p.touch){
        const x=p.x-p.sx,y=p.y-p.sy,n=Math.hypot(x,y);
        if(n<10&&!p.moved)return;
        p.moved=true;
        if(p.left){
          const m=Math.max(48,n);
          w.stick={x:x/m,z:y/m};knob.style.transform='translate('+x*48/m+'px,'+y*48/m+'px)';return
        }
      }
      if(p.moved){Object.assign(w,view.orbitAngles(w.yaw,w.tilt,dx,dy));w.changedView=true}
    };
    canvas.onpointerup=e=>{
      const p=pointers.get(e.pointerId);pointers.delete(e.pointerId);
      if(p?.left)release();
      if(p?.touch&&!p.moved&&!pointers.size)click(e)
    };
    canvas.onlostpointercapture=canvas.onpointercancel=e=>{pointers.delete(e.pointerId);release()};
    canvas.onwheel=e=>{
      e.preventDefault();
      const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1);
      w.wheel=view.wheelDistance(w.wheel??w.distance,pixels);w.changedView=true
    };
    w.d.onkeydown=e=>{
      if(document.body.classList.contains('layEdit')||e.target.matches('input,textarea,select'))return;
      if(e.code==='KeyM'&&!e.repeat){e.preventDefault();directory();return}
      if(!/^(Key[WASD]|Arrow.*|KeyE)$/.test(e.code))return;
      e.preventDefault();
      if(e.code==='KeyE'){
        if(!e.repeat&&w.near!=null)w.near();
        return
      }
      w.keys.add(e.code)
    };
    w.d.onkeyup=e=>w.keys.delete(e.code);w.d.onfocusout=reset
  }
  function guide(){
    const d=identify(modal('Деревня Рассвета','Как играть'),'villageGuide');
    for(const [name,text] of [
      ['1. Осмотрись','Клик или касание — идти. На ПК двигайся клавишами WASD, вращай камеру правой кнопкой мыши или стрелками ← →. На телефоне тяни слева для ходьбы, справа для обзора. Масштаб меняется колёсиком или двумя пальцами.'],
      ['2. Подготовься','Нажми имя мастера или открой ☰. У кузнеца заточи вещи, у торговца продай или убери в сундук. Мастер поможет с навыками, портной — с обликом. Питомцы доступны в ☰.'],
      ['3. В бой','Коснись синего портала или нажми E рядом с ним. Победи босса у алтаря, чтобы открыть следующую глубину. Красные врата ведут на арену с выбором числа волн.'],
      ['4. Авто всё','В бою нажми А справа сверху для запуска и остановки. Чтобы включить каждый шаг, выбери шестерёнку → Авто всё → Всё сразу. В режиме «Одна жизнь» гибель окончательна.'],
      ['5. Возвращение','Вне боя нажми «Домой». В деревне поход на паузе. Крестик вернёт тебя на прежнее место. После победы синий портал ведёт на одну глубину дальше.'],
      ['6. Статуи','Три лучших результата сезона по глубине. В зачёт идёт победа над боссом. Герой с именем «Тест» играет вне рейтинга.']
    ]){
      const line=tag(d.body,'div',null,'hEntry');
      tag(line,'b',name);tag(line,'p',text)
    }
    btn(d.foot,'Понятно',()=>d.close(),'heartGold').id='villageGuideDone'
  }
  function store(){
    const d=identify(modal('Магазин','Авто всё'),'villageStore');
    A.mountAutoStore(d.body,'village')
  }


  function shoreline(w,own,cube,disc){
    const {shore,plaza:y}=w.village;
    // The first strip intersects the sloping bank. Keep the surf tied to the same curve as the height grid.
    const vertices=[],edge=[],faces=[],cols=100;
    for(const dz of [-2,1.8,7,100])for(let i=0;i<=cols;i++){
      const x=(i-cols/2)*.7;
      vertices.push(x,y-.56,shore(x)+dz);edge.push(dz);
      const n=edge.length-1;
      if(dz!==-2&&i)faces.push(n-cols-2,n-1,n,n-cols-2,n,n-cols-1)
    }
    const seaGeo=own(new T.BufferGeometry());
    seaGeo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    seaGeo.setAttribute('bank',new T.Float32BufferAttribute(edge,1));seaGeo.setIndex(faces);
    let seed=81245;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const data=new Uint8Array(128*128*4);
    for(let i=0;i<data.length;i++)data[i]=random()*256;
    const noise=own(new T.DataTexture(data,128,128));
    noise.wrapS=noise.wrapT=T.RepeatWrapping;
    noise.magFilter=T.LinearFilter;noise.minFilter=T.LinearMipmapLinearFilter;noise.generateMipmaps=true;noise.needsUpdate=true;
    const water=own(new T.ShaderMaterial({
      uniforms:{time:{value:0},ripples:{value:noise}},
      vertexShader:`
        attribute float bank;
        varying vec3 pos;
        varying float depth;
        void main(){
          pos=position;depth=bank;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        uniform float time;
        uniform sampler2D ripples;
        varying vec3 pos;
        varying float depth;
        void main(){
          vec2 uv=pos.xz;
          vec3 a=texture2D(ripples,uv*vec2(.014,.032)+time*vec2(.003,.006)).rgb;
          vec3 b=texture2D(ripples,uv*vec2(.049,.15)-time*vec2(.005,.012)+a.xy*.012).rgb;
          float d=depth+.23*(a.g-.5)+.095*sin(uv.x*2.+time);
          vec3 view=normalize(cameraPosition-pos);
          float fresnel=pow(1.-clamp(view.y,0.,1.),3.);
          vec3 shallow=vec3(.27,.69,.65)+.13*(a.r-.5);
          vec3 sea=mix(shallow,vec3(.045,.31,.41),smoothstep(.0,7.,d+a.b));
          sea=mix(sea,vec3(.085,.225,.34),smoothstep(5.,22.,d));
          sea+=.056*(a.g+b.g-1.)+.085*(b.r-.5);
          sea=mix(sea,vec3(.84,.80,.69),fresnel*.87);
          float glint=smoothstep(.72,.93,b.r*.68+a.r*.32);
          float sun=exp(-.027*pow(abs(uv.x+2.+uv.y*.1),2.));
          sea+=vec3(1.,.85,.56)*glint*(.24+.61*sun);
          float foam=(1.-smoothstep(.01,.19,abs(d-.06-a.r*.21)))*(.4+.56*b.b);
          foam+=max(0.,1.-abs(d-.88-.24*sin(time+uv.x*.8))*10.)*.53*smoothstep(.34,.7,a.g);
          sea=mix(sea,vec3(.83,.99,.94),min(1.,foam));
          sea*=.74+.26*smoothstep(1.32,1.82,max(abs(uv.x+.14),uv.y-13.25));
          gl_FragColor=vec4(sea,1.);
        }`
    }));
    w.sea=new T.Mesh(seaGeo,water);w.scene.add(w.sea);
    // Group repeated parts into one draw per material. Grain follows each plank.
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=64;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#dca878';ctx.fillRect(0,0,512,64);
    for(let j=0;j<175;j++){
      const r=random()*64,x=random()*600-150;
      ctx.strokeStyle=j%3?'#71351a47':'#ffebc135';
      ctx.lineWidth=.25+random()*1.7;ctx.beginPath();ctx.moveTo(x,r);
      ctx.bezierCurveTo(x+60,r+2,x+128,r-3,x+160+random()*270,r);ctx.stroke()
    }
    for(const x of [19,493])for(const z of [13,51]){
      ctx.fillStyle='#422414';ctx.beginPath();ctx.arc(x,z,3.8,0,6.3);ctx.fill()
    }
    const grain=own(new T.CanvasTexture(canvas));grain.colorSpace=T.SRGBColorSpace;
    const matrix=new T.Matrix4(),color=new T.Color();
    function batch(geometry,material,parts){
      const mesh=new T.InstancedMesh(geometry,own(material),parts.length);own(mesh);
      parts.forEach(([x,h,z,b,t,l,c],i)=>{
        matrix.makeScale(b,t,l);matrix.setPosition(x,y+h,z);
        mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color.setHex(c))
      });w.scene.add(mesh)
    }
    const boards=[],poles=[],caps=[],lights=[],rocks=[];
    for(let i=0;i<26;i++){
      boards.push([0,.076,6.44+.304*i,2.89+random()*.08,.17,.291,[0xc5ac91,0x927c71,0xaf9981,0xa18d79][i%4]])
    }
    for(const side of [-1,1]){
      const x=side*1.38;
      poles.push([side*1.1,-.12,10.22,.19,.3,7.88,0x714028]);
      for(let j=0;j<5;j++){
        const z=6.6+j*1.86;
        caps.push([x,-.36,z,.245,2.75,.245,0x855336],[x,.87,z,.26,.115,.26,0xdbac71]);
        if(!(j%2)){
          caps.push([x,1.04,z,.34,.09,.34,0x432d24],[x,1.44,z,.4,.12,.4,0x643a22]);
          lights.push([x,1.24,z,.215,.34,.215,0xffdb8a])
        }
        if(j<4)poles.push([x,.72,z+.93,.1,.115,1.84,0x98633e])
      }
      for(let i=0;i<75;i++){
        const rx=side*(1.72+random()*17),z=shore(rx)+random()*.97-.69,k=.08+random()**3*.49;
        rocks.push([rx,w.village.height(rx,z)-y-.055,z,k,k*.68,k*.84,[0x967f6a,0x70645c,0x4c5555,0xb4a386][i%4]])
      }
    }
    batch(cube,new T.MeshLambertMaterial({map:grain}),boards);
    batch(cube,new T.MeshLambertMaterial(),poles);
    batch(disc,new T.MeshLambertMaterial(),caps);
    batch(cube,new T.MeshBasicMaterial(),lights);
    batch(own(new T.DodecahedronGeometry(1)),new T.MeshLambertMaterial(),rocks)
  }
  function decorate(w){
    const scene=w.scene,height=w.village.height;
    const sky=w.sky=new T.HemisphereLight(0xffefd6,0x807888,1.55),sun=w.sun=new T.DirectionalLight(0xffdca1,1.48);
    sun.position.set(-5,9,-4);scene.add(sky,sun);scene.background=new T.Color(0xe4b295);scene.fog=new T.FogExp2(0xd1a885,.031);
    function own(r){w.owned.add(r);return r}
    const paint=new Map(),atlas=O.surfaces(own),cube=own(new T.BoxGeometry());
    function part(c,x,y,z,width,h,l,g=cube,bright=false){
      const rock=[0x5b575a,0x283039,0x656373].includes(c),oak=[0x885738,0x98603f,0x634027].includes(c);
      if(!paint.has(c))paint.set(c,own(bright?new T.MeshBasicMaterial({color:c}):new T.MeshStandardMaterial({color:rock?0xa9a7a5:oak?0xeac5a5:c,map:rock?atlas.stone:oak?atlas.wood:null,roughness:.74})));
      const m=new T.Mesh(g,paint.get(c));m.position.set(x,y,z);m.scale.set(width,h,l);scene.add(m);return m
    }
    const gold=0xb98343,granite=0x5b575a,disc=own(new T.CylinderGeometry(.5,.53,1,16));
    const ring=own(new T.TorusGeometry(.52,.047,6,40)),jewel=own(new T.OctahedronGeometry());
    // The three pedestals reuse the same depth standings as the season window.
    const metal=own(new T.MeshStandardMaterial({color:0xffc449,emissive:0x754109,metalness:.4,roughness:.27}));
    w.statues=[];
    const classes=[['монах','monk'],['маг','mage'],['воин','warrior'],['страж','guardian'],['лучник','archer'],['жрец','priest'],['разбойник','rogue']];
    for(const [place,x,z,h] of [[1,0,-9.6,1.15],[2,-3.3,-9,.77],[3,3.3,-9,.62]]){
      const y=height(x,z);
      part(granite,x,y+.095,z,1.99,.23,1.99,disc);
      part(gold,x,y+.24,z,1.83,.08,1.83,disc);
      part(granite,x,y+.21+h/2,z,1.63,h,1.63,disc);
      part(gold,x,y+.25+h,z,1.78,.13,1.78,disc);
      const node=tag(w.layer,'span',place+' · Загрузка…','hPin hChampion');
      const marker={node,at:new T.Vector3(x,y+.22,z+1.12),place,x,y:y+.32+h,z};
      w.statues.push(marker)
    }
    function crown(m,row,error){
      const cls=classes.find(([k])=>row?.c.toLowerCase().includes(k))?.[1]||['warrior','guardian','mage'][m.place-1];
      if(!m.actor||m.cls!==cls){
        m.actor?.dispose();m.cls=cls;
        const a=m.actor=O.actor({cls,gen:'m',clothes:{},appearance:{dye:0},monument:metal});
        a.root.position.set(m.x,m.y,m.z);a.root.rotation.y=-m.x*.14;
        a.root.scale.setScalar(m.place===1?1.18:1.04);scene.add(a.root)
      }
      m.node.textContent=m.place+' · '+(row?row.n+' · '+row.d:(error?'Нет связи':'Место свободно'));
      m.node.title=row?row.mode+' · '+row.c+' · Глубина '+row.d:'';
    }
    w.refresh=async()=>{
      const rows=await A.leaders();
      if(w!==live)return;
      w.statues.forEach(m=>crown(m,rows?.[m.place-1],!rows));
    };
    w.refresh();
    w.rankingTimer=setInterval(()=>{if(!document.hidden&&w.d.open)w.refresh()},65000);
    w.circle=part(0xfde5a6,0,0,0,1,1,1,ring,true);w.circle.rotation.x=-Math.PI*.5;
    function makeGate(tx,blood){
      const tz=-1.05,ty=height(tx,tz)+1.4;
      part(granite,tx,ty-1.33,tz,2.45,.24,1.66,disc);
      part(blood?0xa64625:gold,tx,ty,tz,2.12,2.58,2.24,ring);
      part(blood?0xff8046:0x91fbed,tx,ty,tz,1.93,2.36,1.3,ring,true);
      for(const side of [-1,1]){
        const pillarX=tx+side*1.12;
        part(granite,pillarX,ty-.9,tz,.32,.93,.4,disc);
        part(gold,pillarX,ty-.46,tz,.36,.1,.44,disc);
        part(blood?0xff6929:0x83fffb,pillarX,ty-.18,tz,.16,.29,.16,jewel,true)
      }
      // The portal has a rotating painted texture.
      const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
      const ctx=canvas.getContext('2d'),glow=ctx.createRadialGradient(128,128,1,128,128,128);
      const hues=blood?['#240a21','#740329','#bd2323','#ff6121','#ffefb5']:['#0c1538','#123c65','#0f768d','#35d9df','#ebffff'];
      hues.forEach((v,i)=>glow.addColorStop([0,.38,.7,.92,1][i],v));
      ctx.fillStyle=glow;ctx.fillRect(0,0,256,256);
      ctx.translate(128,128);ctx.globalCompositeOperation='lighter';
      for(let i=0;i<64;i++){
        const a=i*2.4,r=114-(i%11)*4;
        ctx.strokeStyle=blood?(i%4?'#ff742426':'#ffaf5e73'):(i%4?'#5cbbff26':'#a8ffe973');ctx.lineWidth=1+i%3;
        ctx.beginPath();ctx.moveTo(r,0);
        ctx.bezierCurveTo(r,65,16,92,-20-i%7,32+i%15);ctx.stroke();
        ctx.fillStyle='#fffbda';ctx.beginPath();ctx.arc(r*Math.cos(a),r*Math.sin(a),.6+i%3*.4,0,Math.PI*2);ctx.fill();
        ctx.rotate(.7854+.022*Math.sin(a));
      }
      const vortex=own(new T.CanvasTexture(canvas));vortex.colorSpace=T.SRGBColorSpace;
      const surface=new T.Mesh(own(new T.CircleGeometry(1,36)),own(new T.MeshBasicMaterial({map:vortex,side:T.DoubleSide})));
      surface.scale.set(1.02,1.24,1);surface.position.set(tx,ty,tz);scene.add(surface);
      vortex.center.set(.5,.5);
      const open=blood?bloodGate:travel;
      const node=btn(w.layer,blood?'Кровавые врата':routeTitle(),open,'hPin');
      node.id=blood?'villageBlood':'villagePortal';
      node.title=blood?'Арена · Выбрать сложность и волны':A.canDescend()?'Перейти на следующую глубину':'Продолжить поход. Для следующей глубины победи босса';
      node.setAttribute('aria-label',(blood?'':'Синий портал · ')+node.textContent);
      w.gates.push({node,open,disc:surface,at:new T.Vector3(tx,ty+1.6,tz),speed:blood?-.4:.34})
    }
    makeGate(-1.85,false);makeGate(1.85,true);
    const shade=own(new T.MeshBasicMaterial({color:0x211109,transparent:true,opacity:.43,depthWrite:false})),oval=own(new T.CircleGeometry(.46,20));
    for(const [i,spot] of spots.entries()){
      if(!spot)continue;
      const [name,x,z,cls]=spot;
      const y=height(x,z);
      if(cls){
        const shadow=new T.Mesh(oval,shade);shadow.rotation.x=-Math.PI*.5;shadow.position.set(x,y+.04,z);scene.add(shadow);
        const a=O.actor({cls,gen:[0,2,5].includes(i)?'f':'m',clothes:{},appearance:{dye:i%4}});
        a.root.userData.merchant=i;a.root.position.set(x,y,z);a.root.rotation.y=x*-.26;scene.add(a.root);w.figures.push(a)
      }
      const node=btn(w.layer,name,()=>go(i),'hPin');node.dataset.spot=i;node.id='villager'+i;
      node.setAttribute('aria-label',name);
      w.pins.push({node,index:i,at:new T.Vector3(x,y+2.35,z)})
    }
    shoreline(w,own,cube,disc);
    for(let i=0;i<5;i++){
      const light=part(0xffe399,(i%2?1:-1)*1.38,w.village.plaza+1.65,6.6+i*1.86,.09,.16,.09,jewel,true);
      light.visible=false;w.gifts.push(light)
    }
    w.hearth=new T.PointLight([0xffae51,0x6da4ff,0x56efc4][preference('hearth')||0],3,6);w.hearth.position.set(7,height(7,6)+1.4,6);scene.add(w.hearth);
    const motes=new Float32Array(810);for(let i=0;i<motes.length;i+=3){motes[i]=Math.random()*22-11;motes[i+1]=Math.random()*8;motes[i+2]=Math.random()*22-10}
    const g=own(new T.BufferGeometry());g.setAttribute('position',new T.BufferAttribute(motes,3));
    w.motes=new T.Points(g,own(new T.PointsMaterial({color:0xffe399,size:.045,transparent:true,opacity:.77})));scene.add(w.motes);
    const pet=w.pet=new T.Group();scene.add(pet);
    const wool=own(new T.SphereGeometry(1,10,8));
    for(const [x,a,z,r,k,l,c] of [[0,.22,0,.2,.17,.28,0xc58245],[0,.4,.17,.15,.14,.15,0xe29b55],[-.07,.58,.14,.046,.16,.05,0xfcbb81],[.07,.58,.14,.046,.16,.05,0xfcbb81],[0,.26,-.27,.1,.1,.1,0xffd4a0]]){
      const o=part(c,x,a,z,r,k,l,wool);pet.add(o)
    }
  }
  function frame(w,t){
    if(w!==live||!w.d.open)return;
    w.req=requestAnimationFrame(t=>frame(w,t));
    const dt=Math.min(.09,(t-w.last)/1000);w.last=t;
    if(w.panel){
      if(document.querySelector('.panel:not([hidden]),#nhub:not([hidden]),#lookWin:not([hidden]),#artPop:not([hidden]),#bfPop:not([hidden]),dialog[open]:not(.hHaven)'))return;
      w.panel=false;w.d.close();w.d.inert=false;w.d.classList.remove('villageBackdrop');w.d.showModal();
      updateHero(w);layout();A.save()
    }
    if(document.querySelector('.heartPane[open]:not(.hHaven)')){w.keys.clear();return}
    const sec=t*.001,root=w.player.root,p=root.position,height=w.village.height,keys=w.keys;
    const W=w.cv.clientWidth,H=w.cv.clientHeight;if(!W||!H)return;
    if(w.width!==W||w.height!==H){
      w.renderer.setSize(W,H,false);w.width=W;w.height=H;
      w.camera.aspect=W/H;w.camera.fov=W/H<.9?62:45;w.camera.updateProjectionMatrix();
      const trainer=w.pins.find(m=>m.index===6);
      trainer.node.textContent=W<520?'Навыки':spots[6][0]
    }
    const turn=+keys.has('ArrowRight')-keys.has('ArrowLeft');
    if(turn){w.yaw+=turn*dt*1.6;w.changedView=true}
    if(w.wheel!=null){
      w.distance+=(w.wheel-w.distance)*(1-Math.exp(-20*dt));
      if(Math.abs(w.wheel-w.distance)<.01){w.distance=w.wheel;w.wheel=null}
    }
    const sin=Math.sin(w.yaw),cos=Math.cos(w.yaw);
    const x=+keys.has('KeyD')-keys.has('KeyA')+(w.stick?.x||0);
    const z=+(keys.has('KeyS')||keys.has('ArrowDown'))-+(keys.has('KeyW')||keys.has('ArrowUp'))+(w.stick?.z||0);
    const len=Math.hypot(x,z),manual=len>.15;
    if(manual){
      let nextX=p.x+(x*cos+z*sin)*.68/len;
      if(onDock(p.x,p.z)&&p.z>6.55)nextX=clamp(nextX,-1.17,1.17);
      walkTarget(w,nextX,p.z+(z*cos-x*sin)*.68/len)
    }
    let tx=w.goal.x,tz=w.goal.z;
    if(!manual&&onDock(p.x,p.z)&&p.z>6.5&&Math.abs(tx)>1.17){
      tx=p.x;tz=6.3
    }else if(!manual&&onDock(tx,tz)&&Math.abs(p.x)>1.17){
      tx=0;tz=6.3
    }
    const dx=tx-p.x,dz=tz-p.z,dist=Math.hypot(dx,dz),step=Math.min(1,dt*6.7/(dist||1));
    if(dist>.035){
      root.rotation.y=Math.atan2(dx,dz);
      p.x+=dx*step;p.z+=dz*step;
      if(!onDock(p.x,p.z))p.z=Math.min(p.z,w.village.shore(p.x)-1.5);
      if(manual)w.goal.copy(p)
    }else if(w.action!==null){const i=w.action;w.action=null;root.rotation.y=Math.atan2(spots[i][1]-p.x,spots[i][2]-p.z);visit(i)}
    p.y=ground(w,p.x,p.z);w.circle.position.set(p.x,p.y+.065,p.z);w.player.tick(dt,sec,dist>.035);
    const cam=w.camera;
    w.target??=new T.Vector3(p.x,p.y+1,p.z);
    const focus=w.target,k=Math.min(1,dt*7);
    focus.x+=(p.x-focus.x)*k;focus.y+=(p.y+1-focus.y)*k;focus.z+=(p.z-focus.z)*k;
    A.townView.positionOrbit(cam,focus,w.yaw,w.tilt,w.distance);
    cam.position.y=Math.max(cam.position.y,height(cam.position.x,cam.position.z)+1.6);
    cam.lookAt(focus);cam.updateMatrixWorld();
    for(const g of w.gates)g.disc.material.map.rotation=sec*g.speed;
    const day=.88+.12*Math.cos(sec*.034);w.sun.intensity=day*1.12;w.sky.intensity=.71+day*.43;
    w.scene.fog.color.copy(w.scene.background);w.scene.fog.density=.012;
    const rain=Math.sin(sec*.078)<-.61;
    w.motes.rotation.y=rain?0:sec*.047;w.motes.material.color.setHex(rain?0x9edcef:0xffdf96);
    const pos=w.motes.geometry.attributes.position;
    for(let j=1;j<pos.array.length;j+=3)pos.array[j]=(pos.array[j]+dt*(rain?-9:.25)+8)%8;pos.needsUpdate=true;
    const px=3.1+Math.sin(sec)*1.58,pz=3.5+Math.cos(sec)*.7;
    w.pet.position.set(px,height(px,pz)+Math.abs(Math.sin(sec*6))*.15,pz);w.pet.rotation.y=sec+Math.PI*.5;
    w.sea.material.uniforms.time.value=sec%4096;
    w.figures.forEach((v,i)=>{v.tick(dt,sec);v.root.rotation.y=-v.root.position.x*.26+.24*Math.sin(sec+i)});
    const vec=new T.Vector3(),labels=[];
    function show(node,at,offset=0){
      vec.copy(at);vec.y+=offset;vec.project(cam);
      if(vec.z>1||vec.z< -1||Math.abs(vec.x)>.98||Math.abs(vec.y)>.96){
        labels.push({node,off:true});return
      }
      const scale=parseFloat(node.style.scale)||1;
      const dx=node.style.translate.split(' ');
      labels.push({node,w:node.offsetWidth*scale,h:node.offsetHeight*scale,
        x:(1+vec.x)*W/2,y:(1-vec.y)*H/2,ox:parseFloat(dx[0])||0,oy:parseFloat(dx[1])||0})
    }
    w.near=null;let nearest=2.1;
    w.pins.forEach(({node,at,index:i})=>{
      const r=Math.hypot(at.x-p.x,at.z-p.z);
      if(r<nearest){nearest=r;w.near=()=>visit(i)}
      show(node,at);
    });
    for(const m of w.statues){
      if(Math.hypot(m.x-p.x,m.z-p.z)<8.6)show(m.node,m.at);
      else m.node.style.visibility='hidden'
    }
    for(const v of w.visitors.values()){
      const pt=v.actor.root.position,dx=v.x-pt.x,dz=v.z-pt.z,moving=Math.hypot(dx,dz)>.15;
      if(moving)v.actor.root.rotation.y=Math.atan2(dx,dz);
      pt.x+=dx*Math.min(1,dt*7);pt.z+=dz*Math.min(1,dt*7);pt.y=ground(w,pt.x,pt.z);v.actor.tick(dt,sec,moving);show(v.badge,pt,2.7)
    }
    for(const g of w.gates){
      const r=Math.hypot(g.at.x-p.x,g.at.z-p.z);
      if(r<nearest){nearest=r;w.near=g.open}
      show(g.node,g.at)
    }
    const used=[];
    // Customised controls can extend into the play area. Keep name buttons clear.
    const box=w.layer.getBoundingClientRect();
    for(const button of w.d.querySelectorAll('header button')){
      const b=button.getBoundingClientRect();
      if(b.top<box.bottom&&b.bottom>box.top)used.push({l:b.left-box.left,r:b.right-box.left,top:b.top-box.top,bottom:b.bottom-box.top})
    }
    const floor=H-w.note.offsetHeight-13;
    // Keep the clickable surfaces of both gates clear even on a narrow phone.
    const gates=[];
    for(const {disc} of w.gates){
      vec.copy(disc.position).project(cam);
      if(Math.abs(vec.z)>1)continue;
      const x=(1+vec.x)*W/2,y=(1-vec.y)*H/2;
      const size=H*.55/(cam.position.distanceTo(disc.position)*Math.tan(cam.fov*Math.PI/360));
      gates.push({l:x-size,r:x+size,top:y-size,bottom:y+size})
    }
    for(let i=labels.length-1;i>=0;i--){
      const {node,off,w:bw,h:bh,x,y,ox,oy}=labels[i];
      let rect;
      if(!off&&bw<W-8){
        const gate=i>=labels.length-w.gates.length;
        const overlaps=b=>l<b.r+3&&l+bw+3>b.l&&top<b.bottom+3&&top+bh+3>b.top;
        let l,top;
        search:for(const shift of [0,-1,1,-2,2]){
          top=clamp(y+oy-bh+shift*(bh+4),3,floor-bh);
          for(const slide of [0,-12,12,-24,24,-36,36]){
            l=clamp(x+ox-bw/2+slide,4,W-bw-4);
            if(top+bh>floor||used.some(overlaps)||!gate&&gates.some(overlaps))continue;
            rect={l,r:l+bw,top,bottom:top+bh};used.push(rect);break search
          }
        }
      }
      node.style.visibility=rect?'visible':'hidden';
      if(rect){node.style.left=(rect.l+bw/2-ox)+'px';node.style.top=(rect.bottom-oy)+'px'}
    }
    if(w.until<t&&w.note.textContent)w.note.textContent='';
    w.renderer.render(w.scene,cam)
  }
  return {open,close,hud,start,active:()=>!!live}
};
