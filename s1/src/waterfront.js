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
  const spots=[
    ['Мира',0,0,'priest'],['Кузнец Бран',3.5,-5.4,'warrior'],['Портной',-2.9,-5,'mage'],
    ['Торговец Лев',-6,1,'wanderer'],['Банкир',6,1,'guardian'],['Рада · таверна',-3,4,'rogue'],
    ['Маг Элиан',0,-6,'mage'],['Конюх',4,4,'archer'],['Причал',0,7],['Дом',7,6],
    ['Староста',-4.1,-1.6,'priest'],['Дозорный',4.4,-1.25,'guardian']
  ];
  const C={account:null,net:null,update,say,online:()=>!!live?.online,leaveSquare,identify};
  const exchange=A.enabled?window.makeExchange(A,O,C):null;
  let live=null,lastCheck=0,arriving=false;
  const layout=()=>document.dispatchEvent(new Event('village-layout'));
  function identify(d,id){
    d.id=id;d.classList.add('hVillageUI');
    if(!d.classList.contains('hHaven'))d.dataset.layoutElement='';
    const x=d.querySelector('.heartX');x.id=id+'Close';x.setAttribute('aria-label','Закрыть · '+d.getAttribute('aria-label'));
    d.addEventListener('cancel',e=>{if(document.body.classList.contains('layEdit'))e.preventDefault()});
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
    for(const l of w.lamps)l.visible=false;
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
    tag(d.body,'p','Другие игроки увидят имя, облик и перемещения героя. У рынка можно торговать эскизами, а в таверне собрать отряд.');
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
        w.action=null;w.keys.clear();w.goal.set(data.spawn.x,0,data.spawn.z);w.player.root.position.copy(w.goal)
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
      for(const [i,l] of w.lamps.entries()){l.visible=!!data.lamps[i]}
      if(!w.panel)exchange.sync(data)
    }catch(e){offline(w,e.message)}
    finally{w.busy=false}
  }
  function go(i){
    if(!live)return;const [,x,z]=spots[i];live.goal.set(x,0,z+.86);live.action=i;live.keys.clear()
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
      const d=identify(passage.mira(),'villageMira');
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

    const [label]=spots[index],d=identify(modal('Деревня · Гавань Рассвета',label),'villageNPC'+index),b=d.body,s=A.state();
    const link=(text,fn,key=text)=>{
      const a=btn(b,text,fn,'hEntry');
      a.id=d.id+'-'+key.toLowerCase().replace(/[^а-яёa-z0-9]+/g,'-');
      return a
    };
    const mirror=()=>{O.open();const sub=document.querySelector('.hAtelier');sub.addEventListener('close',()=>{
      if(live!==w)return;
      updateHero(w)
    })};
    const panel=id=>{d.close();heroPanel(w,id)};

    if(index===1){

      link('Кузнец · заточка оружия и брони',()=>stock('forge'));
      link('Оружейник · коллекция клинков',mirror);
      link('Ювелир · заточка колец и амулета',()=>stock('jewels'))
    }
    if(index===2){

      link('Примерить облик',mirror);
      tag(b,'p','Меч открывает эскиз даже при автоматической продаже и переплавке. Нужен одноручный меч в одной из рук. Новые узоры брони открываются с редкостью находок.')
    }
    if(index===3){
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

    }
    if(index===4){
      link('Банкир · положить в сундук',()=>stock('deposit'));
      link('Забрать из сундука',()=>stock('withdraw'));
      if(C.online())link('Монеты гавани и торги',()=>exchange.market());
      tag(b,'small','Боевые вещи и золото принадлежат этому герою.'+(C.online()?' На сервере гавани хранятся эскизы и отдельные монеты.':''))
    }
    if(index===5){

      if(C.online())link('Путники · друзья и отряды',exchange.crowd);
      else if(A.enabled)link('Общая площадь',()=>{d.close();w.players.click()});
      else tag(b,'p','Чтобы встречаться с другими игроками, открой игру через ВК.');
      link('Открыть рюкзак',()=>panel('charPanel'));
    }
    if(index===6){
      link('Навыки и книги',()=>panel('skillPanel'));
      link('Зал павших и память героев',()=>passage.mira());
      if(C.online()&&A.moderator())link('Проверить надписи',review);
      if(A.life())link('Моё завещание',()=>A.will());

    }
    if(index===7){
      link('Питомцы и ездовые животные',()=>panel('petPanel'));
      tag(b,'p','С тобой в походе · '+s.pets.length+'. В меню питомцев выбери спутника и проверь, можно ли оседлать его.')
    }
    if(index===8){

      link(destination(),()=>{d.close();close()},'return');
      if(C.online())tag(b,'p','Фонари в память о героях · '+(C.net?.lamps.join(', ')||'ещё никто не зажёг свой огонь'));
      else link('Память героев',()=>passage.mira())
    }
    if(index===9){
      tag(b,'p','Ключ от дома остаётся у следующего героя на этом устройстве. Вместе с домом он получит семейную летопись и коллекцию обликов.');
      const row=tag(b,'div','Цвет огня','heartRow');
      ['Янтарь','Лазурь','Мята'].forEach((t,i)=>btn(row,t,()=>{preference('hearth',i);w.hearth.color.setHex([0xffae51,0x6da4ff,0x56efc4][i]);say('В доме зажжён новый огонь')}));
      for(const r of A.fallenList().slice(0,20))link(r.name+' · '+r.level+' ур. · '+r.depth+' гл.',()=>A.funeral(r));
      link('Семейный гардероб',mirror)
    }
    if(index===10){
      tag(b,'p','Мы в безопасности. У Брана можно заточить снаряжение, у портного сменить облик. Элиан поможет с навыками.');
      link('Найти жителя',()=>{d.close();directory()});
      link('Снаряжение и характеристики',()=>panel('charPanel'))
    }
    if(index===11){
      tag(b,'p','Домик рядом с картой возвращает сюда из любой точки вне боя. Портал ведёт обратно к месту похода.');
      link(destination(),()=>{d.close();close()},'return')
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
    const s=A.state(),titles={sell:'Продажа',deposit:'Положить в сундук',withdraw:'Забрать вещи',forge:'Кузнец',jewels:'Ювелир'},d=modal('Гавань   /   Мастерские',titles[mode]),b=d.body;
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
        act.disabled=!!(forge&&(it.plus>=10||s.gold<price)||mode==='sell'&&(it.lock||it.tier>1||it.plus>0||M.questGear(it)))
      }
      if(!shown)tag(b,'small','Здесь пока нет подходящих вещей.')
    }
    draw()
  }
  function directory(){
    const d=identify(modal('Деревня · Локация 1','Куда пойти?'),'villageDirectory'),grid=tag(d.body,'div',null,'hDirectory');
    const info=['Память героев','Заточка и клинки','Облики и краски','Рынок и алхимик','Сундук и торги','Друзья и отряды','Навыки и книги','Питомцы','Причал памяти','Семейная летопись','Помощь и снаряжение','Портал в бой'];
    spots.forEach(([name],i)=>{const a=btn(grid,name,()=>{d.close();go(i)});a.id='villageGo'+i;tag(a,'small',info[i])})
  }
  function close(){live?.d.close()}
  function open(initial=false){
    if(live||!A.idle()||!A.ready()||document.querySelector('dialog[open]'))return;
    if(!A.canVisit())return feedback('Сначала выйдите с арены.');
    const reason=!initial&&A.prepareHome();if(reason)return feedback(reason);
    feedback('');
    const s=A.state(),paused=s.paused;
    s.paused=true;A.pause();gate.hidden=true;
    const w=live={keys:new Set(),scene:new T.Scene(),camera:new T.PerspectiveCamera(43,1,.1,95),goal:new T.Vector3(0,0,1.65),action:null,visitors:new Map(),pins:[],figures:[],lamps:[],owned:new Set(),until:0};
    w.fromField=!initial;
    C.net=C.account=null;
    w.consent=preference(A.squareKey)===true;
    const d=w.d=identify(modal('Локация 1 · Безопасная зона','Деревня Рассвета',()=>{
      if(w.d.open||w!==live)return;
      cancelAnimationFrame(w.req);clearInterval(w.interval);exchange?.reset();
      if(w.online||w.connecting)A.disconnect();
      for(const a of [w.player,...w.figures,...Array.from(w.visitors.values(),v=>v.actor)])a?.dispose();
      for(const r of [...(w.village?.resources||[]),...w.owned])r?.dispose?.();
      w.renderer?.dispose();w.renderer?.forceContextLoss();live=null;
      A.pause();s.paused=paused;s.villageJournal.inVillage=false;A.save();layout();w.after?.()
    },'hHaven'),'villageHub');
    d.querySelector('.heartX').title=destination();
    const cv=w.cv=tag(d.body,'canvas',null,'hHarborCanvas');cv.setAttribute('aria-label','Площадь деревни');w.layer=tag(d.body,'div',null,'hLabels');
    w.note=tag(d.body,'div','','hNote');
    C.account=heritage();

    btn(d.foot,'Куда пойти?',directory).id='villageResidents';
    btn(d.foot,'Герой',()=>heroPanel(w,'charPanel')).id='villageHero';
    if(A.enabled){
      w.players=btn(d.foot,'Общая площадь',()=>w.online?exchange.crowd():w.consent||!A.remote?join(w):consent(w));
      w.players.id='villagePeople';w.players.setAttribute('aria-description','Встречи с игроками ВК');
    }
    const back=btn(d.foot,destination(),close,'heartGold');
    back.id='villagePortal';back.title=(initial?'В бой':'Вернуться на место перехода')+' · '+A.game().b.title;
    try{
      const renderer=w.renderer=new T.WebGLRenderer({canvas:cv,antialias:true});
      renderer.setPixelRatio(Math.min(1.55,devicePixelRatio));w.village=A.assets.village(true);w.scene.add(w.village.root);
      decorate(w);w.player=O.actor(O.look());w.scene.add(w.player.root);w.player.root.position.copy(w.goal);
      controls(w);
      if(A.enabled){if(!A.remote||w.consent)join(w);w.interval=setInterval(()=>sync(w),360)}
      if(!s.villageJournal.inVillage){s.villageJournal.inVillage=true;A.save()}
      M.sfx('portal');
      say(!initial?'Поход на паузе. Портал вернёт тебя на то же место.':
        A.enabled&&!w.consent&&A.remote?'Для встречи с игроками нажми «Общая площадь».':'Выбери жителя или отправляйся в бой.');
      w.last=performance.now();w.req=requestAnimationFrame(t=>frame(w,t));
    }catch(err){console.error(err);d.close();feedback('Не удалось открыть деревню. Повторите попытку.')}
  }
  function controls(w){
    const v=new T.Vector2(),ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0),0),dest=new T.Vector3();
    const canvas=w.cv;
    let drag=false;
    const steer=e=>{
      const r=canvas.getBoundingClientRect();
      v.set(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height);ray.setFromCamera(v,w.camera);
      if(e.type==='pointerdown'&&ray.intersectObject(w.portal).length){drag=false;close();return}
      plane.constant=-w.player.root.position.y;
      if(ray.ray.intersectPlane(plane,dest)){
        w.goal.set(Math.max(-8.3,Math.min(8.3,dest.x)),0,Math.max(-6.3,Math.min(9.3,dest.z)));w.action=null
      }
    };
    canvas.onpointerdown=e=>{if(e.button||!e.isPrimary||!w.width)return;drag=true;canvas.setPointerCapture(e.pointerId);steer(e)};
    canvas.onlostpointercapture=()=>drag=false;canvas.onpointermove=e=>{if(drag)steer(e)};
    w.d.onkeydown=e=>{
      if(document.body.classList.contains('layEdit'))return;
      if(!/^(Key[WASD]|Arrow.*|KeyE)$/.test(e.code))return;
      e.preventDefault();w.action=null;w.keys.add(e.code);
      if(e.code==='KeyE'&&w.near>=0&&!e.repeat)visit(w.near)
    };
    w.d.onkeyup=e=>w.keys.delete(e.code);w.d.onfocusout=()=>w.keys.clear()
  }
  function decorate(w){
    const scene=w.scene,height=w.village.height;
    const sky=w.sky=new T.HemisphereLight(0xffefd6,0x807888,1.55),sun=w.sun=new T.DirectionalLight(0xffdca1,1.48);
    sun.position.set(-5,9,-4);scene.add(sky,sun);scene.background=new T.Color(0xe4b295);scene.fog=new T.FogExp2(0xd1a885,.031);
    function own(r){w.owned.add(r);return r}
    const cube=own(new T.BoxGeometry()),paint=new Map(),atlas=O.surfaces(own);
    function part(c,x,y,z,width,h,l,g=cube,bright=false){
      const rock=[0x5b575a,0x283039,0x656373].includes(c),oak=[0x885738,0x98603f,0x634027].includes(c);
      if(!paint.has(c))paint.set(c,own(bright?new T.MeshBasicMaterial({color:c}):new T.MeshStandardMaterial({color:rock?0xa9a7a5:oak?0xeac5a5:c,map:rock?atlas.stone:oak?atlas.wood:null,roughness:.74})));
      const m=new T.Mesh(g,paint.get(c));m.position.set(x,y,z);m.scale.set(width,h,l);scene.add(m);return m
    }
    const gold=0xb98343,granite=0x5b575a,disc=own(new T.CylinderGeometry(.5,.53,1,16));
    const ring=own(new T.TorusGeometry(.52,.047,6,40)),jewel=own(new T.OctahedronGeometry());
    const fountain=height(0,-.8);
    for(let i=0;i<24;i++){
      const a=i/12*Math.PI;
      part(granite,1.06*Math.sin(a),fountain+.27,-.8+1.06*Math.cos(a),.265,.55,.24).rotation.y=a
    }
    part(granite,0,fountain+.19,-.8,2,.48,2,disc);
    part(granite,0,fountain+.77,-.8,.42,.71,.42,disc);
    for(const y of [.56,1.08])part(gold,0,fountain+y,-.8,.6,.08,.6,disc);
    w.crystal=part(0x6abbd2,0,fountain+1.54,-.8,.24,.42,.24,jewel);
    w.crystal.material.emissive.setHex(0x135e69);
    w.circle=part(0xfde5a6,0,0,0,1,1,1,ring,true);w.circle.rotation.x=-Math.PI*.5;
    // The village end of the return portal. Its surface is the click target.
    const tx=2.19,tz=-2.31,ty=height(tx,tz)+1.28;
    part(granite,tx,ty-1.23,tz,2.24,.24,1.12,disc);
    part(gold,tx,ty,tz,1.88,2.52,2.24,ring);
    part(0x91fbed,tx,ty,tz,1.68,2.3,1.3,ring,true);
    // Both ends of the fountain use one painted, rotating texture.
    const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d'),glow=ctx.createRadialGradient(128,128,1,128,128,128);
    for(const [k,tint] of [[0,'#0c1538'],[.38,'#123c65'],[.7,'#0f768d'],[.92,'#35d9df'],[1,'#ebffff']])glow.addColorStop(k,tint);
    ctx.fillStyle=glow;ctx.fillRect(0,0,256,256);
    ctx.translate(128,128);ctx.globalCompositeOperation='lighter';
    for(let i=0;i<64;i++){
      const a=i*2.4,r=114-(i%11)*4;
      ctx.strokeStyle=i%4?'#5cbbff26':'#a8ffe973';ctx.lineWidth=1+i%3;
      ctx.beginPath();ctx.moveTo(r,0);
      ctx.bezierCurveTo(r,65,16,92,-20-i%7,32+i%15);ctx.stroke();
      ctx.fillStyle='#fffbda';ctx.beginPath();ctx.arc(r*Math.cos(a),r*Math.sin(a),.6+i%3*.4,0,Math.PI*2);ctx.fill();
      ctx.rotate(.7854+.022*Math.sin(a));
    }
    const vortex=own(new T.CanvasTexture(canvas));vortex.colorSpace=T.SRGBColorSpace;
    w.portal=new T.Mesh(own(new T.CircleGeometry(1,36)),own(new T.MeshBasicMaterial({map:vortex,side:T.DoubleSide})));
    w.portal.scale.set(.89,1.21,1);w.portal.position.set(tx,ty,tz);scene.add(w.portal);
    const pool=new T.Mesh(w.portal.geometry,w.portal.material);
    pool.position.set(0,fountain+.49,-.8);pool.rotation.x=-Math.PI*.5;pool.scale.setScalar(.96);scene.add(pool);
    vortex.center.set(.5,.5);
    const shade=own(new T.MeshBasicMaterial({color:0x211109,transparent:true,opacity:.43,depthWrite:false})),oval=own(new T.CircleGeometry(.46,20));
    for(const [i,[name,spotX,z,cls]] of spots.entries()){
      // Mira stands beside the basin. The interaction point stays at its front.
      const x=i===0?-1.48:spotX;
      const y=height(x,z);
      if(cls){
        const shadow=new T.Mesh(oval,shade);shadow.rotation.x=-Math.PI*.5;shadow.position.set(x,y+.04,z);scene.add(shadow);
        const a=O.actor({cls,gen:[0,2,5].includes(i)?'f':'m',clothes:{},appearance:{dye:i%4}});
        a.root.position.set(x,y,z);a.root.rotation.y=x*-.18;scene.add(a.root);w.figures.push(a)
      }
      const node=btn(w.layer,name,()=>go(i),'hPin');node.dataset.spot=i;node.id='villager'+i;
      w.pins.push({node,at:new T.Vector3(x,y+2.35,z)})
    }
    const y=height(0,8.5);
    w.sea=part(0x267c89,0,y+.12,17.4,18,.28,14);
    for(let j=0;j<20;j++)part(j%2?0x885738:0x98603f,0,y+.34,8.1+j*.31,2.7,.15,.29);
    for(let i=0;i<5;i++){
      const x=i%2?1.36:-1.36,z=8.3+i*1.25;
      part(0x634027,x,y+.55,z,.2,1.89,.2);w.lamps.push(part(0xffcd6b,x,y+1.69,z,.26,.4,.26,jewel,true))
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
      w.camera.aspect=W/H;w.camera.updateProjectionMatrix()
    }
    const key=(a,b)=>+(keys.has(a)||keys.has('Arrow'+b)),x=key('KeyD','Right')-key('KeyA','Left'),z=key('KeyS','Down')-key('KeyW','Up');
    if(x||z)w.goal.set(Math.max(-8.4,Math.min(8.4,p.x+x*.56)),0,Math.max(-6.4,Math.min(9.4,p.z+z*.56)));
    const dx=w.goal.x-p.x,dz=w.goal.z-p.z,dist=Math.hypot(dx,dz),step=Math.min(1,dt*6.7/(dist||1));
    if(dist>.035){root.rotation.y=Math.atan2(dx,dz);p.x+=dx*step;p.z+=dz*step}
    else if(w.action!==null){const i=w.action;w.action=null;root.rotation.y=Math.PI;visit(i)}
    p.y=height(p.x,p.z);w.circle.position.set(p.x,p.y+.065,p.z);w.player.tick(dt,sec,dist>.035);
    const cam=w.camera,f=cam.aspect<1?1.25:cam.aspect>2 ? .82 : 1;
    cam.position.set(p.x,p.y+8.8*f,p.z+10.2*f);cam.lookAt(p.x,p.y+.65,p.z-.6);cam.updateMatrixWorld();
    w.crystal.rotation.y=sec;
    w.portal.material.map.rotation=sec*.34;
    const day=.68+.32*Math.cos(sec*.034);w.sun.intensity=day*.96;w.sky.intensity=.4+day*.47;
    w.scene.fog.color.setRGB(.22*day,.18*day,.17*day);w.scene.fog.density=.016;
    const rain=Math.sin(sec*.078)<-.61;
    w.motes.rotation.y=rain?0:sec*.047;w.motes.material.color.setHex(rain?0x9edcef:0xffdf96);
    const pos=w.motes.geometry.attributes.position;
    for(let j=1;j<pos.array.length;j+=3)pos.array[j]=(pos.array[j]+dt*(rain?-9:.25)+8)%8;pos.needsUpdate=true;
    const px=3.1+Math.sin(sec)*1.58,pz=3.5+Math.cos(sec)*.7;
    w.pet.position.set(px,height(px,pz)+Math.abs(Math.sin(sec*6))*.15,pz);w.pet.rotation.y=sec+Math.PI*.5;
    w.sea.position.y+=dt*Math.sin(sec*2)*.069;
    w.figures.forEach((v,i)=>{v.tick(dt,sec);v.root.rotation.y=-v.root.position.x*.18+.24*Math.sin(sec+i)});
    const vec=new T.Vector3(),labels=[];
    function show(node,at,offset=0){
      vec.copy(at);vec.y+=offset;vec.project(cam);
      if(vec.z>1||Math.abs(vec.x)>.98||Math.abs(vec.y)>.96){
        labels.push({node,off:true});return
      }
      const scale=parseFloat(node.style.scale)||1;
      const dx=node.style.translate.split(' ');
      labels.push({node,w:node.offsetWidth*scale,h:node.offsetHeight*scale,
        x:(1+vec.x)*W/2,y:(1-vec.y)*H/2,ox:parseFloat(dx[0])||0,oy:parseFloat(dx[1])||0})
    }
    w.near=-1;let nearest=1.96;
    w.pins.forEach(({node,at},i)=>{
      const r=Math.hypot(at.x-p.x,at.z-p.z);
      if(r<nearest){nearest=r;w.near=i}
      show(node,at);
    });
    for(const v of w.visitors.values()){
      const pt=v.actor.root.position,dx=v.x-pt.x,dz=v.z-pt.z,moving=Math.hypot(dx,dz)>.15;
      if(moving)v.actor.root.rotation.y=Math.atan2(dx,dz);
      pt.x+=dx*Math.min(1,dt*7);pt.z+=dz*Math.min(1,dt*7);pt.y=height(pt.x,pt.z);v.actor.tick(dt,sec,moving);show(v.badge,pt,2.7)
    }
    const used=[];
    // Customised controls can extend into the play area. Keep name buttons clear.
    const box=w.layer.getBoundingClientRect();
    for(const button of w.d.querySelectorAll('header button,footer button')){
      const b=button.getBoundingClientRect();
      if(b.top<box.bottom&&b.bottom>box.top)used.push({l:b.left-box.left,r:b.right-box.left,top:b.top-box.top,bottom:b.bottom-box.top})
    }
    const floor=H-w.note.offsetHeight-13;
    // Reserve room for visitors first. All residents remain reachable via the directory.
    for(let i=labels.length-1;i>=0;i--){
      const {node,off,w:bw,h:bh,x,y,ox,oy}=labels[i];
      let rect;
      if(!off&&bw<W-8){
        const l=Math.max(4,Math.min(W-bw-4,x+ox-bw/2));
        for(const shift of [0,-1,1,-2,2]){
          const top=Math.max(3,Math.min(floor-bh,y+oy-bh+shift*(bh+4)));
          if(top+bh>floor||used.some(b=>l<b.r+3&&l+bw+3>b.l&&top<b.bottom+3&&top+bh+3>b.top))continue;
          rect={l,r:l+bw,top,bottom:top+bh};used.push(rect);break
        }
      }
      node.style.visibility=rect?'visible':'hidden';
      if(rect){node.style.left=(rect.l+bw/2-ox)+'px';node.style.top=(rect.bottom-oy)+'px'}
    }
    if(w.until<t){
      const note=w.near>=0?(navigator.maxTouchPoints?'Коснись имени · ':'E · ')+spots[w.near][0]:'Иди касанием или клавишами WASD';
      if(w.note.textContent!==note)w.note.textContent=note
    }
    w.renderer.render(w.scene,cam)
  }
  return {open,close,hud,start,active:()=>!!live}
};
