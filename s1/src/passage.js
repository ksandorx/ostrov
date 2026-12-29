window.makePassage=function(A,outfits){
  'use strict';
  const T=THREE,{tag,btn,preference,modal}=A;
  let site=null,skip=false;
  const quest=()=>A.state().villageJournal;
  function show(k,t,done){
    const paused=A.state().paused;A.state().paused=true;A.pause();
    const d=modal(k,t,()=>{if(!A.state().dead)A.state().paused=paused;done?.()});
    return d;
  }
  function trial(r){
    const d=show('Тренировка у Миры','Эхо последнего удара');
    tag(d.body,'p',r.cause?'Последний удар · '+r.cause:'Старый след остывает.');
    tag(d.body,'p','Запомни три замаха и повтори их по порядку. Ошибка здесь не отнимет жизнь.');
    const field=tag(d.body,'div','','hPractice'),keys=tag(d.body,'div',null,'heartRow');
    const slots=['Слева','Сверху','Справа'],seed=Array.from(r.id).reduce((a,c)=>a+c.charCodeAt(0),0);
    const moves=[seed%3,(seed+1)%3,Math.floor(seed/4)%3];
    let step=-1,alarm;
    function next(){
      step=-1;
      field.textContent=moves.map(i=>slots[i]).join('  ·  ');
      keys.replaceChildren();
      btn(keys,'Готов',()=>{step=0;field.textContent='Парируй · 1 / 3';keys.replaceChildren();
        slots.forEach((s,i)=>btn(keys,s,()=>{
          if(moves[step]!==i){field.textContent='Тень проскользнула мимо.';keys.replaceChildren();btn(keys,'Снова',next);return}
          if(++step<3){field.textContent='Парируй · '+(step+1)+' / 3';return}
          field.textContent='Эхо побеждено. Путь к могиле открыт.';keys.replaceChildren();
          quest().echoWon=r.id;A.save();btn(keys,'К Мире',()=>d.close(),'heartGold')
        }))
      },'heartGold')
    }
    next()
  }
  function mira(npc){
    const d=show('Гавань Рассвета   /   Память','Мира');
    const body=d.body,rows=A.fallenList();
    tag(body,'p',rows.length?'«Назови имя. Дороги меняются, но камень всегда будет недалеко от первого костра на глубине гибели».':'«Здесь я храню имена тех, кто выбрал одну жизнь. Пока все твои герои живы».');
    if(A.enabled){
      const label=tag(body,'label',null,'heartCheck'),check=tag(label,'input');check.type='checkbox';check.checked=!!preference('visitors');
      label.append('Читать послания других игроков');
      check.onchange=()=>{preference('visitors',check.checked);if(site)loadOthers(site)};
    }
    const selection=tag(body,'div');
    function list(){
      selection.replaceChildren();
      for(const row of rows){
        const div=tag(selection,'article',null,'hEntry');
        tag(div,'b',row.name+'  ·  '+row.title+'  ·  глубина '+row.depth);
        if(row.avenged){tag(div,'small','Отомщён · '+row.avenged);continue}
        tag(div,'small',row.cause?'Последний удар · '+row.cause:'Запись из Зала павших');
        const active=quest().echoId===row.id;
        const line=tag(div,'div',null,'heartRow');
        btn(line,active?'Отпустить':'Дать слово',()=>{
          quest().echoId=active?null:row.id;A.save();list();
        },active?'':'heartGold');
        if(active)btn(line,quest().echoWon===row.id?'Повторить бой с эхом':'Сразиться с эхом',()=>trial(row));
      }
    }
    list();
    tag(body,'small','Дай слово отомстить и победи босса на той же глубине. Тренировка добровольна. Вещи остаются у павшего.');
    if(npc)btn(d.foot,'О сюжете',()=>{d.addEventListener('close',()=>{skip=true;try{A.talk(npc)}finally{skip=false}},{once:true});d.close()});
    btn(d.foot,'Зал павших',()=>A.hall());return d
  }
  function summon(r,remote=false){
    const c=site;
    const d=show('Эхо павших   /   Глубина '+r.depth,r.name);
    const a=window.islandTales.parts(r);
    const b=d.body;
    if(outfits&&r.look)outfits.portrait(d,b,r.look,true);
    tag(b,'small',a.sight);
    const copy=r.words??a.story;
    if(copy){
      tag(b,'p',remote?'Послание игрока':r.source==='own'?'Слова героя':'Легенда · вымысел','heartFact');
      tag(b,'blockquote',copy)
    }else tag(b,'p','Дух молча склоняет голову.');
    if(!remote){
      if(r.avenged)tag(b,'p','Отомщён · '+r.avenged,'heartFact');
      const detail=tag(b,'details');
      tag(detail,'summary','Хроника похода');
      tag(detail,'p',[r.title+' · ур. '+r.level,'Побед · '+r.kills,'Пройдено глубин · '+r.cleared,r.cause&&'Последний удар · '+r.cause].filter(Boolean).join('\n'));
      if(r.source==='tale'||r.words==null){
        const more=tag(b,'details');tag(more,'summary','Что мне сделать для тебя?');tag(more,'p',a.wish+'\n'+a.bye);
      }
      if(!r.avenged&&quest().echoId!==r.id)btn(d.foot,'Я отомщу',e=>{quest().echoId=r.id;A.save();e.currentTarget.textContent='Слово дано';e.currentTarget.disabled=true},'heartGold');
      if(!r.avenged)tag(b,'small','Победа над боссом этой глубины исполнит данное слово.');
    }else{
      for(const [act,label] of [['hide','Скрыть'],['report','Пожаловаться']])btn(d.foot,label,async()=>{
        try{await A.api(act,{id:r.id});if(c===site){site.remote=site.remote.filter(a=>a.id!==r.id);place(c)}d.close()}
        catch(e){tag(b,'small',e.message)}
      });
    }
    btn(d.foot,'Покойся с миром',()=>d.close());
  }
  function visit(){
    const c=site;if(!c||!A.idle())return;
    if(c.mine.length+c.remote.length===1)return summon(c.mine[0]||c.remote[0],!c.mine.length);
    const d=show('Эхо павших','Имена на камне');
    for(const row of [...c.mine,...c.remote]){
      btn(d.body,row.name+' · ур. '+row.level+(c.remote.includes(row)?' · гость':''),()=>summon(row,c.remote.includes(row)),'hEntry')
    }
  }
  function askBoss(dragon){
    if(!site||site.waiting||A.state().paused||A.state().dead)return;
    const c=site;c.waiting=true;
    let go=false;
    const d=show('Одна жизнь   /   Глубина '+c.depth,'Вызвать босса?',()=>{
      c.waiting=false;
      if(!go||site!==c||A.state().dead||A.game().bossSpawned)return;
      c.accepted=true;
      if(dragon){c.held=false;c.fight.remove();A.summon()}else A.atAltar()
    });
    tag(d.body,'p','После вызова начнётся настоящий бой. Если погибнешь в «Одной жизни», вернуть героя будет нельзя.');
    btn(d.foot,'Позже',()=>d.close());btn(d.foot,'Вызвать босса',()=>{go=true;d.close()},'heartGold')
  }
  function leave(){
    if(!site)return;
    for(const node of [site.fight,site.tag,site.stone])if(node?.isObject3D)node.removeFromParent();else node?.remove();
    site=null;
  }
  function place(c){
    if(c!==site)return;
    const active=c.mine.length+c.remote.length>0;
    if(c.stone){c.stone.visible=active;c.tag.hidden=!active;return}
    if(!active)return;
    const {root,track,home,ground,free,canStand}=A.world(),stone=c.stone=new T.Group();
    let x=home.x,z=home.z;
    for(let i=0;i<16;i++){
      const a=i*.393;
      x=home.x-2.45*Math.cos(a);z=home.z+2.45*Math.sin(a);
      if(free(x,z)&&canStand(x,z))break;
    }
    stone.position.set(x,ground(x,z)-.06,z);root.add(stone);
    const slate=track(new T.MeshStandardMaterial({color:0x626071,roughness:.83})),metal=track(new T.MeshStandardMaterial({color:0xefbd67,metalness:.4,roughness:.39}));
    const block=track(new T.BoxGeometry()),light=track(new T.MeshBasicMaterial({color:0x87f6ff}));
    function part(m,x,y,z,w,h,b,r=0,geo=block){
      const a=new T.Mesh(geo,m);a.scale.set(w,h,b);a.position.set(x,y,z);a.rotation.z=r;stone.add(a);return a;
    }
    part(slate,0,.14,0,1.3,.28,.8);part(slate,0,.35,0,1.12,.18,.62);
    part(slate,0,.89,0,.85,1.04,.34);part(slate,0,1.4,0,.62,.62,.22,Math.PI/4);
    for(const side of [-.18,.18]){
      part(metal,0,.96,side,.049,.72,.025);part(metal,0,1.15,side,.39,.044,.03);
      for(const j of [-1,1])part(metal,.34*j,.9,side,.018,.84,.022)
    }
    c.flame=part(light,0,2,0,.107,.215,.107,0,track(new T.OctahedronGeometry()));
    c.tag=btn(document.body,'Призвать дух',visit,'heartBtn hStone');c.tag.id='echoStone';
    c.tag.hidden=true;
  }
  async function loadOthers(c){
    const n=c.revision=(c.revision||0)+1;
    c.remote=[];place(c);
    if(!preference('visitors')||!A.enabled)return;
    try{
      const data=await A.api('read',{depth:c.depth});
      if(c===site&&n===c.revision&&preference('visitors')){c.remote=data.filter(r=>!window.islandWords.check(r.words));place(c)}
    }catch{if(c===site)A.toast('Недоступны послания других игроков. Личные записи на месте.')}
  }
  function enter(depth){
    leave();if(!A.deep())return;
    const mine=A.fallenList().filter(r=>r.depth===depth&&r.id!==A.life()?.id);
    site={depth,mine,remote:[]};loadOthers(site)
  }
  function hold(){
    if(!site||!site.mine.length&&!(A.enabled&&preference('visitors')))return false;
    site.held=true;
    site.fight=btn(document.body,'Вызвать босса',()=>{if(A.idle())askBoss(true)},'heartBtn hBoss');
    return true
  }
  function render(){
    const c=site;
    if(!c)return;
    if(c.fight)c.fight.hidden=!A.idle();
    if(!c.stone)return;
    const {camera,hero}=A.world(),pt=c.stone.position.clone();pt.y+=2.23;pt.project(camera);
    c.flame.position.y=2+Math.sin(performance.now()*.0028)*.09;
    c.tag.hidden=!c.stone.visible||!A.idle()||Math.hypot(hero.x-c.stone.position.x,hero.z-c.stone.position.z)>6||pt.z>1||pt.z< -1;
    if(!c.tag.hidden){
      c.tag.style.left=Math.max(66,Math.min(innerWidth-66,(1+pt.x)*innerWidth/2))+'px';
      c.tag.style.top=Math.max(94,Math.min(innerHeight-95,(1-pt.y)*innerHeight/2))+'px';
    }
  }
  function win(g){
    if(!site||!g.lvlBoss||g!==A.game().boss||!quest().echoId)return;
    const row=site.mine.find(r=>r.id===quest().echoId&&!r.avenged);
    if(!row)return;
    try{
      const update=A.write(row.id,{avenged:A.state().hname||'Странник',victory:Date.now()});
      Object.assign(row,update);delete quest().echoId;
      A.toast('Слово исполнено. Зал павших хранит память о победе.','#ffd786')
    }catch{A.toast('Не удалось сохранить память о победе.')}
  }
  return {enter,leave,hold,render,win,mira,dragon:()=>!!site?.held,
    reposition(){
      if(!site?.stone||!A.game().galleryStart)return;
      const {home,ground}=A.world();
      site.stone.position.set(home.x+2.42,ground(home.x+2.42,home.z)-.06,home.z)
    },
    confirmAltar(){
      if(!site||site.accepted||!site.mine.length)return false;
      askBoss(false);return true
    },
    miraOffer(npc){if(skip||!A.deep()||!A.fallenList().length)return false;mira(npc);return true}
  }
};
