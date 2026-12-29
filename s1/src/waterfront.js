window.makeWaterfront=function(A,O,passage){
  'use strict';
  const T=THREE,{tag,btn,modal,preference,api,market:M}=A;
  const gate=btn(document.body,'Гавань',open,'heartBtn');gate.id='havenDoor';gate.hidden=true;
  const spots=[['Мира',0,0,'priest'],['Кузнец',4,-4,'warrior'],['Портной',-4,-4,'mage'],['Рынок',-6,1,'wanderer'],['Сокровищница',6,1,'guardian'],['Таверна',-3,4,'rogue'],['Храм',1,-6,'priest'],['Конюшня',4,4,'archer'],['Причал',0,7,'wanderer'],['Дом',7,6],['Каменная дверь',-7,6]];
  const C={account:null,net:null,passage,go,update,say,submit,online:()=>!!live?.online};
  const exchange=A.enabled?window.makeExchange(A,O,C):null,secret=window.makeCove(A,O,C);
  let live=null,lastCheck=0;
  function hud(){
    if(performance.now()-lastCheck<150)return;lastCheck=performance.now();
    gate.hidden=!!(live||!A.one()||!A.ready()||!A.deep()||!A.idle()||document.querySelector('dialog[open]'));
  }
  function say(text){if(live){live.note.textContent=text;live.until=performance.now()+3600}}
  function update(data){
    if(!live||!data?.bag)return;
    // Only copy puzzle milestones from the server to the hero. A 4.3.0 save
    // never imports money or creates a tradable copy of a local cosmetic.
    const q=secret.solo(),before=JSON.stringify(q);
    q.seals|=data.seals;
    for(const k of ['clue','scouted','opened','treasure'])if(data[k])q[k]=true;
    if(q.seals===7)q.clue=true;
    if(JSON.stringify(q)!==before)A.save();
    live.server=data;
    C.account={...data,...q};O.learn(data.bag);live.quest.textContent=secret.marker()
  }
  function location(){
    const pos=live.player.root.position;
    return {x:Math.round(pos.x*10),z:Math.round(pos.z*10)}
  }
  async function submit(action,args){
    const w=live;
    if(!w)throw Error('Гавань закрыта.');
    const prerequisite={clue:'clue',crypt:'scouted',chest:'opened'}[action];
    if(!w.online||prerequisite&&!w.server?.[prerequisite]){
      const spot=action==='seal'?args.index:action==='crypt'||action==='chest'?10:0;
      const [,x,z]=spots[spot],pos=live.player.root.position;
      if(Math.hypot(pos.x-x,pos.z-z)>=2.35)throw Error('Подойди ближе.');
      C.account={...w.server,...secret.solo(action,args)};
      live.quest.textContent=secret.marker();
      return C.account
    }
    await api('walk',location());
    if(w!==live||!w.online)throw Error('Проверь связь с площадью.');
    const data=await api(action,args);
    if(w!==live||!w.online)throw Error('Открой гавань снова.');
    update(data);return C.account
  }
  function offline(w,message){
    if(w!==live)return;
    w.online=false;w.server=C.net=null;
    exchange?.reset();A.disconnect();
    for(const v of w.visitors.values()){v.actor.dispose();v.badge.remove()}
    w.visitors.clear();
    for(const l of w.lamps)l.visible=false;
    for(const s of w.statues){s.actor?.dispose();s.actor=null;s.key=null}
    C.account=secret.solo();w.quest.textContent=secret.marker();
    w.players.textContent='Подключиться';say(message)
  }
  function consent(w){
    if(w.connecting)return;
    const d=modal('Гавань Рассвета','Общая площадь');
    tag(d.body,'p','Другие игроки увидят имя, облик и перемещения героя. У рынка можно торговать эскизами, а в таверне вызвать друга на дуэль без потери жизни.');
    tag(d.body,'small','Вход через ВК. Монеты площади и эскизы хранятся на сервере. Золото героя остаётся при нём. Задание маяка можно пройти и одному.');
    btn(d.foot,'Остаться одному',()=>d.close());
    btn(d.foot,'Войти на площадь',()=>{d.close();w.consent=true;join(w)},'heartGold')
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
      update(data);w.online=true;w.players.textContent='На площади · 1';sync(w)
    }catch(e){offline(w,e.message)}
    finally{w.connecting=w.players.disabled=false}
  }
  async function sync(w){
    if(w!==live||w.busy||!w.online)return;
    w.busy=true;
    try{
      const data=await api('walk',location());if(w!==live||!w.online)return;
      C.net=data;w.players.textContent='На площади · '+(1+data.people.length)+(data.group?' · отряд':'');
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
      for(let i=0;i<3;i++){
        const c=data.champions[i],s=w.statues[i],key=JSON.stringify(c);
        if(s.key===key)continue;
        s.key=key;s.actor?.dispose();s.actor=null;
        if(!c)continue;
        s.actor=O.actor(c.look);w.scene.add(s.actor.root);s.actor.root.position.copy(s.at);s.actor.root.scale.setScalar(.85)
      }
      exchange.sync(data)
    }catch(e){offline(w,e.message)}
    finally{w.busy=false}
  }
  function go(i){
    if(!live)return;const [,x,z]=spots[i];live.goal.set(x,0,z+.86);live.action=i;live.keys.clear()
  }
  function visit(index){
    const w=live;if(!w)return;
    if(index===0)return secret.mira();
    if(index===10)return secret.enter();
    const [label]=spots[index],d=modal('Гавань Рассвета',label),b=d.body,s=A.state();
    const link=(text,fn)=>btn(b,text,fn,'hEntry');
    const mirror=()=>{O.open();const sub=document.querySelector('.hAtelier');sub.addEventListener('close',()=>{
      if(live!==w)return;
      const pos=w.player.root.position.clone();w.player.dispose();w.player=O.actor(O.look());w.player.root.position.copy(pos);w.scene.add(w.player.root);
      if(w.online)join(w)
    })};
    const panel=id=>{d.close();w.after=()=>M.openPanel(id);close()};
    const alumni=s.villageJournal.harborGuilds??={};
    function guild(hunters){
      const card=modal('Таверна   /   Поручение',hunters?'Гильдия убийц':'Гильдия искателей');
      const id=hunters?'hunters':'seekers',completed=hunters?alumni.drills>=3:C.account?.treasure;
      tag(card.body,'p',hunters?'Трижды парируй удар на тренировке. Ошибка не сбрасывает удачные попытки.':(C.online()?'Найди три печати или получи ключ в наследство.':'Собери три печати и забери карту у Миры.')+' Найди подземный зал у маяка и открой саркофаг.');
      if(alumni[id])tag(card.body,'strong','Звание в гавани · '+alumni[id]);
      else if(completed)btn(card.body,'Принять в гильдию',()=>{
        alumni[id]=hunters?'Тихий клинок':'Хранитель берега';A.save();card.close();say('Твоё звание · '+alumni[id])
      },'heartGold');
      else{
        if(hunters)tag(card.body,'p','Парирований · '+(alumni.drills||0)+' / 3');
        btn(card.body,hunters?'Начать тренировку':'К заданию',()=>{card.close();hunters?practice():secret.quest()},'heartGold')
      }
      tag(card.body,'small','Гильдия выдаёт почётное звание на время жизни героя.')
    }
    if(index===1){
      secret.seal(d,1);
      link('Кузнец · заточка оружия и брони',()=>stock('forge'));
      link('Оружейник · коллекция клинков',mirror);
      link('Ювелир · заточка колец и амулета',()=>stock('jewels'))
    }
    if(index===2){
      secret.seal(d,2);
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
      link('Доска поручений',()=>{
        const board=modal('Рынок','Поручения');
        btn(board.body,'Усыпальница хранителя маяка',()=>guild(false),'hEntry');
        btn(board.body,'Три удара наставника',()=>guild(true),'hEntry')
      })
    }
    if(index===4){
      link('Банкир · положить в сундук',()=>stock('deposit'));
      link('Забрать из сундука',()=>stock('withdraw'));
      if(C.online())link('Монеты гавани и торги',()=>exchange.market());
      tag(b,'small','Боевые вещи и золото принадлежат этому герою.'+(C.online()?' На сервере гавани хранятся эскизы и отдельные монеты.':''))
    }
    if(index===5){
      link('Гильдия искателей · задание Миры',()=>guild(false));
      link('Гильдия убийц · тренировка',()=>guild(true));
      if(C.online())link('Путники · друзья, отряды и дуэли',exchange.crowd);
      tag(b,'p',C.online()?'В безопасной гавани поединки проходят только по согласию. Здесь даже в «Одной жизни» никто не погибнет.':'На тренировке можно ошибаться сколько угодно. В «Одной жизни» герой останется жив.')
    }
    if(index===6){
      link('Зал павших и память героев',()=>passage.mira());
      if(C.online()&&A.moderator())link('Проверить надписи',review);
      if(A.life())link('Моё завещание',()=>A.will());
      link('Наставник · к навыкам героя',()=>panel('skillPanel'));
      link('Отработать парирование',practice)
    }
    if(index===7){
      link('Питомцы и ездовые животные',()=>panel('petPanel'));
      tag(b,'p','С тобой в походе · '+s.pets.length+'. В меню питомцев выбери спутника и проверь, можно ли оседлать его.')
    }
    if(index===8){
      link('Карта хранителя',secret.quest);
      link('Вернуться к походу',()=>{d.close();close()});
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
  function practice(){
    const d=modal('Тренировка у наставника','Парирование');
    const line=tag(d.body,'blockquote','Дождись замаха. Нажми в момент вспышки.');
    let start=0,timer;
    const ready=()=>{start=0;line.textContent='Противник готовится…';timer=setTimeout(()=>{line.textContent='Удар!';start=performance.now()},750+1200*Math.random())};
    btn(d.foot,'Парировать',()=>{
      clearTimeout(timer);const ms=Math.round(performance.now()-start);
      line.textContent=!start?'Рано!':ms<460?'Успех · '+ms+' мс':'Поздно · '+ms+' мс';
      if(start&&ms<460){
        const v=A.state().villageJournal.harborGuilds;
        v.drills=Math.min(3,(v.drills||0)+1);line.textContent+=' · '+v.drills+' / 3';M.sfx('coin');A.save()
      }
      start=0;timer=setTimeout(ready,1300)
    },'heartGold');
    ready();d.addEventListener('close',()=>clearTimeout(timer))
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
    const d=modal('Указатель   /   Площадь','Куда пойти?'),grid=tag(d.body,'div',null,'hDirectory');
    const info=['Печать, письма, эхо','Печать, ювелир, оружейник','Печать, облики и краски',C.online()?'Торги, алхимик, поручения':'Торговец, алхимик, поручения','Банкир и сундук',C.online()?'Гильдии и дуэли':'Гильдии и тренировки','Наставник, Зал павших','Питомцы','Причал памяти','Семейная летопись'];
    spots.slice(0,10).forEach(([name],i)=>{const a=btn(grid,name,()=>{d.close();go(i)});tag(a,'small',info[i])})
  }
  function close(){live?.d.close()}
  function open(){
    if(live||!A.idle()||!A.ready()||!A.deep())return;
    if(!A.safe())return A.toast('Вернись к началу локации или к костру. Заверши бой и спешься.');
    const s=A.state(),paused=s.paused;
    s.paused=true;A.pause();gate.hidden=true;
    const w=live={keys:new Set(),scene:new T.Scene(),camera:new T.PerspectiveCamera(43,1,.1,95),goal:new T.Vector3(0,0,1.65),action:null,visitors:new Map(),pins:[],figures:[],lamps:[],statues:[],owned:new Set(),until:0};
    C.net=C.account=null;
    const d=w.d=modal('Безопасная зона','Гавань Рассвета',()=>{
      cancelAnimationFrame(w.req);clearInterval(w.interval);exchange?.reset();
      if(w.online||w.connecting)A.disconnect();
      for(const a of [w.player,...w.figures,...Array.from(w.visitors.values(),v=>v.actor),...w.statues.map(v=>v.actor)])a?.dispose();
      for(const r of [...(w.village?.resources||[]),...w.owned])r?.dispose?.();
      w.renderer?.dispose();w.renderer?.forceContextLoss();live=null;
      A.pause();s.paused=paused;A.save();w.after?.()
    },'hHaven');
    const cv=w.cv=tag(d.body,'canvas',null,'hHarborCanvas');w.layer=tag(d.body,'div',null,'hLabels');
    w.note=tag(d.body,'div','Зажигаем фонари…','hNote');w.loc=tag(d.body,'span','','hPosition');
    C.account=secret.solo();
    w.quest=btn(d.foot,secret.marker(),secret.quest);
    btn(d.foot,'Куда пойти?',directory,'heartGold');
    if(A.enabled)w.players=btn(d.foot,'Общая площадь',()=>w.online?exchange.crowd():w.consent||!A.remote?join(w):consent(w));
    btn(d.foot,'В поход',close);
    try{
      const renderer=w.renderer=new T.WebGLRenderer({canvas:cv,antialias:true});
      renderer.setPixelRatio(Math.min(1.55,devicePixelRatio));w.village=A.assets.village(true);w.scene.add(w.village.root);
      decorate(w);w.player=O.actor(O.look());w.scene.add(w.player.root);w.player.root.position.copy(w.goal);
      controls(w);
      if(A.enabled){if(!A.remote)join(w);w.interval=setInterval(()=>sync(w),360)}
      M.sfx('coin');
      say('Нажми на имя или выбери место внизу');w.last=performance.now();w.req=requestAnimationFrame(t=>frame(w,t));
    }catch(err){console.error(err);d.close();A.toast('Не удалось открыть гавань.')}
  }
  function controls(w){
    const v=new T.Vector2(),ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0),0),dest=new T.Vector3();
    const canvas=w.cv;
    let drag=false;
    const steer=e=>{
      const r=canvas.getBoundingClientRect();
      v.set(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height);ray.setFromCamera(v,w.camera);
      plane.constant=-w.player.root.position.y;
      if(ray.ray.intersectPlane(plane,dest)){
        w.goal.set(Math.max(-8.3,Math.min(8.3,dest.x)),0,Math.max(-6.3,Math.min(9.3,dest.z)));w.action=null
      }
    };
    canvas.onpointerdown=e=>{drag=true;canvas.setPointerCapture(e.pointerId);steer(e)};
    canvas.onlostpointercapture=()=>drag=false;canvas.onpointermove=e=>{if(drag)steer(e)};
    w.d.onkeydown=e=>{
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
    part(granite,0,fountain+.19,-.8,2,.48,2,disc);part(0x489eaa,0,fountain+.45,-.8,1.8,.1,1.8,disc);
    part(gold,0,fountain+.77,-.8,.42,.71,.42,disc);w.crystal=part(0x7affea,0,fountain+1.53,-.8,.24,.46,.24,jewel,true);
    w.circle=part(0xfde5a6,0,0,0,1,1,1,ring,true);w.circle.rotation.x=-Math.PI*.5;
    const shade=own(new T.MeshBasicMaterial({color:0x211109,transparent:true,opacity:.43,depthWrite:false})),oval=own(new T.CircleGeometry(.46,20));
    for(const [i,[name,spotX,z,cls]] of spots.entries()){
      // Mira stands beside the basin. The interaction point stays at its front.
      const x=i===0?-1.48:spotX;
      const y=height(x,z);
      if(cls){
        const shadow=new T.Mesh(oval,shade);shadow.rotation.x=-Math.PI*.5;shadow.position.set(x,y+.04,z);scene.add(shadow);
        const a=O.actor({cls,gen:[0,2,6].includes(i)?'f':'m',clothes:{},appearance:{dye:i%4}});
        a.root.position.set(x,y,z);a.root.rotation.y=x*-.18;scene.add(a.root);w.figures.push(a)
      }
      const node=btn(w.layer,name,()=>go(i),'hPin');node.dataset.spot=i;
      w.pins.push({node,at:new T.Vector3(x,y+2.35,z)})
    }
    for(let i=0;i<3;i++){
      const x=-3.05+i*1.52,z=-7.65,y=height(x,z),h=i===1?1.12:.84;
      part(granite,x,y+h*.5,z,1.18,h,1.18,disc);part([0xa3b7c8,gold,0x955238][i],x,y+h,z,1.39,.12,1.39,disc);
      part(granite,x,y+.08,z,1.42,.22,1.42,disc);
      part(gold,x,y+h-.2,z,1.27,.045,1.27,disc);
      w.statues.push({at:new T.Vector3(x,y+h+.06,z)})
    }
    const h=height(-7,6);
    for(const s of [-1,1])for(let i=0;i<5;i++)part(granite,-7+s*.91,h+i*.42+.21,6,.45,.414,.64);
    for(let i=0;i<=12;i++){
      const a=i*Math.PI/12;part(granite,-7+.92*Math.cos(a),h+2.05+.92*Math.sin(a),6,.55,.232,.74).rotation.z=a
    }
    for(let i=-4;i<=4;i++)part(0x634027,-7+i*.16,h+1.42-.013*i*i,6,.15,2.84-.026*i*i,.41);
    for(const y of [.24,.76,2.05])part(gold,-7,h+y,6.21,1.42,.062,.047);
    part(gold,-7,h+1.5,6.23,.54,.54,.54,ring);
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
    const f=w.camera.aspect<1?1.25:1,cam=w.camera;cam.position.set(p.x,p.y+8.8*f,p.z+10.2*f);cam.lookAt(p.x,p.y+.65,p.z-.6);cam.updateMatrixWorld();
    w.crystal.rotation.y=sec;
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
    w.statues.forEach(v=>v.actor?.tick(0,sec));
    const vec=new T.Vector3(),show=(node,at,offset=0)=>{
      vec.copy(at);vec.y+=offset;vec.project(cam);
      node.hidden=vec.z>1||Math.abs(vec.x)>.87||Math.abs(vec.y)>.85;
      if(!node.hidden){node.style.left=(vec.x+1)*50+'%';node.style.top=(1-vec.y)*50+'%'}
    };
    w.near=-1;let nearest=1.96;
    w.pins.forEach(({node,at},i)=>{
      const r=Math.hypot(at.x-p.x,at.z-p.z);
      if(i===10&&(!C.account?.scouted||r>2.35)){node.hidden=true;return}
      if(r<nearest){nearest=r;w.near=i}
      show(node,at);
    });
    for(const v of w.visitors.values()){
      const pt=v.actor.root.position,dx=v.x-pt.x,dz=v.z-pt.z,moving=Math.hypot(dx,dz)>.15;
      if(moving)v.actor.root.rotation.y=Math.atan2(dx,dz);
      pt.x+=dx*Math.min(1,dt*7);pt.z+=dz*Math.min(1,dt*7);pt.y=height(pt.x,pt.z);v.actor.tick(dt,sec,moving);show(v.badge,pt,2.7)
    }
    w.loc.textContent='X '+Math.round(p.x)+'   Z '+Math.round(p.z);
    if(w.until<t)w.note.textContent=w.near>=0?(navigator.maxTouchPoints?'Коснись имени · ':'E · ')+spots[w.near][0]:'Иди касанием или клавишами WASD';
    w.renderer.render(w.scene,cam)
  }
  return {open,close,hud,active:()=>!!live}
};
