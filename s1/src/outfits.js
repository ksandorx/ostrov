window.makeOutfits=function(A){
  'use strict';
  const T=THREE,{tag,btn,preference,assets:B}=A;
  const blades=['Исход','Печать короля','Караул','Северный крест','Чёрный парус','Бриз','Клык рифа','Сабля капера','Тихий снег','Ива','Алый клён','Тень журавля','Дуэлянт','Последний довод','Игла','Шпага посла','Медный месяц','Коготь','Зуб титана','Кривой клык','Змеиный след','Ветер в камыше','Огненная волна','Голос глубин'];
  const styles=['Прямой меч','Сабля','Катана','Шпага','Тесак','Волнистый клинок'];
  const sets=['Походный','Зарница','Серебряная стража','Солнечный орден'],armor=['helm','armor','shoulders','boots','gloves','pants'];
  const paints=[0,0xff8251,0x6bb2ff,0x70e2ae,0xe99aff,0xffdb70,0xb6bacb];
  const journal=()=>A.state().villageJournal??={},prefs=()=>journal().atelier||{};
  const catalog=()=>preference('catalog')||{s1:true,a1:true},memo=new WeakMap();
  const compatible=it=>!!it&&(it.slot==='weapon'&&!it.wt||it.slot==='off'&&it.ot===1);
  function discover(it){
    if(!it)return;let key;
    if(compatible(it))key='s'+(1+Math.abs((it.id|0)+5*(it.tier||0))%23);
    else if(armor.includes(it.slot))key='a'+Math.min(3,1+Math.floor((it.tier||0)/2));
    else return;
    const c=catalog();if(c[key])return;
    c[key]=true;preference('catalog',c)
  }
  function transform(slot,it,c){
    if(!it||c['hide'+slot])return null;
    const isSword=compatible(it),skin=isSword?c.sword:armor.includes(slot)?c.set:0;
    return {...it,skin:skin||0,tint:(isSword?c.blade:c.paint)||0,plus:Math.min(it.plus||0,c.shine??10)}
  }
  function visual(slot,it){
    if(!it)return it;
    const c=A.state()?.villageJournal?.atelier;if(!c)return it;
    const prev=memo.get(it);
    if(prev&&prev.c===c&&prev.plus===it.plus&&prev.tier===it.tier)return prev.out;
    const out=transform(slot,it,c);memo.set(it,{c,plus:it.plus,tier:it.tier,out});return out
  }
  function look(c=prefs()){
    const s=A.state(),clothes={},sea=s.villageJournal?.island2?.ocean?.story;
    for(const slot of B.slots){
      const o=transform(slot,s.eq?.[slot],c);if(!o)continue;
      const {id,tier,wt,ot,skin,plus,tint}=o;
      clothes[slot]={id:(id>>>0)%1000000000,tier:tier||0,wt,ot,skin,plus,tint}
    }
    return {cls:s.cls,gen:s.gen,appearance:{...s.appearance},clothes,fold:!!(sea?.fold||c.hideWings),wings:sea?.wings?(sea.wingStyle||0)+1:0,cloak:!c.hideCloak}
  }
  function cape(frame,visible=!A.state().villageJournal?.atelier?.hideCloak){
    const entry=B.outfits.get(frame);if(!entry||!frame.userData.outfit)return;
    if(entry.cape&&entry.cape.parent)entry.cape.visible=visible;
    else if(entry.cape!==null||entry.outfit!==frame.userData.outfit){
      entry.cape=frame.getObjectByName('Hero_Cloak')||null;entry.outfit=frame.userData.outfit;
      if(entry.cape)entry.cape.visible=visible
    }
  }
  function actor(profile,spirit=false){
    const root=new T.Group(),frame=new T.Group();root.add(frame);
    let mixer,walk,idle,disposeGear,plumes,dead=false;
    const bones=[];
    B.costumeSource('hero.glb').then(gltf=>{
      if(dead)return;
      const model=gltf.scene.clone(true),src=[],dst=[];
      gltf.scene.traverse(n=>src.push(n));model.traverse(n=>dst.push(n));
      const map=new Map(src.map((n,i)=>[n,dst[i]]));
      src.forEach((s,i)=>{
        if(!s.isSkinnedMesh)return;
        const sk=new T.Skeleton(s.skeleton.bones.map(b=>map.get(b)),s.skeleton.boneInverses);
        dst[i].bind(sk,s.bindMatrix);bones.push(sk)
      });
      const box=new T.Box3().setFromObject(model);model.position.y-=box.min.y;
      frame.add(model);frame.scale.setScalar(1.9/Math.max(.01,box.max.y-box.min.y));
      const sword=model.getObjectByName('Longsword_Equipped');if(sword)sword.visible=false;
      B.dressHero(frame,profile);if(profile.cls==='monk')B.monkDetails(frame);
      disposeGear=B.replica(frame,profile);
      if(profile.wings&&!profile.fold&&window.SunsetWings){
        plumes=window.SunsetWings.create(T,profile.wings-1,false);plumes.position.set(0,1.34,-.16);root.add(plumes)
      }
      mixer=new T.AnimationMixer(model);
      const start=name=>mixer.clipAction(T.AnimationClip.findByName(gltf.animations,name)).play();
      idle=start('idle_sword');walk=start('km_walk_forward_sword');walk.weight=0;
      if(profile.monument){
        mixer.update(.4);
        frame.traverse(part=>{if(part.isMesh)part.material=profile.monument});
      }
    }).catch(e=>{root.userData.error=String(e);console.error(e)});
    function tick(dt,t,moving=false){
      if(!mixer)return;
      walk.weight+=((moving?1:0)-walk.weight)*Math.min(1,dt*12);idle.weight=1-walk.weight;
      mixer.update(dt);cape(frame,profile.cloak!==false);plumes?.userData.flight.update(t,0,0,.82);
      if(spirit)frame.position.y=.07+.043*Math.sin(t*2)
    }
    function dispose(){
      dead=true;root.parent?.remove(root);mixer?.stopAllAction();disposeGear?.();B.outfits.get(frame)?.dispose();B.outfits.delete(frame);bones.forEach(s=>s.dispose?.());plumes?.userData.flight.dispose()
    }
    return {root,frame,tick,dispose}
  }
  function portrait(d,b,p,ghost=false){
    const cv=tag(b,'canvas',null,'hFigure'+(ghost?' hSpirit':'')),renderer=new T.WebGLRenderer({canvas:cv,alpha:true,antialias:true});
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.05,30);
    scene.add(new T.HemisphereLight(ghost?0x9befff:0xffe6c6,0x777488,1.65));
    const key=new T.DirectionalLight(ghost?0x77edff:0xffe7cc,1.3);key.position.set(1,3,4);scene.add(key);
    const rim=new T.DirectionalLight(ghost?0x7affff:0xffa767,2.8);rim.position.set(-2,2,-3);scene.add(rim);
    let figure,angle=-.27,last=performance.now(),drag,req,zoom=1;
    function change(next){figure?.dispose();figure=actor(next,ghost);scene.add(figure.root);delete cv.dataset.ready}
    change(p);
    cv.onpointerdown=e=>{drag=e.clientX;cv.setPointerCapture(e.pointerId)};
    cv.onpointermove=e=>{if(drag!==undefined){angle+=(e.clientX-drag)*.016;drag=e.clientX}};
    cv.onlostpointercapture=()=>drag=undefined;
    cv.ondblclick=()=>zoom=zoom===1?.59:1;
    function draw(t){
      if(!d.open)return;
      const w=cv.clientWidth,h=cv.clientHeight;
      if(w&&h){
        if(cv.width!==w*2||cv.height!==h*2)renderer.setSize(w*2,h*2,false);
        camera.aspect=w/h;camera.updateProjectionMatrix();camera.position.set(0,1.12,zoom*Math.max(4.12,3.8*h/w));camera.lookAt(0,zoom===1?1.00:1.41,0);
        figure.root.rotation.y=angle;figure.tick(Math.min(.05,(t-last)/1000),t*.001);
        if(figure.frame.userData.outfit)cv.dataset.ready=figure.frame.userData.outfit;
        renderer.render(scene,camera)
      }
      last=t;req=requestAnimationFrame(draw)
    }
    req=requestAnimationFrame(draw);
    d.addEventListener('close',()=>{cancelAnimationFrame(req);figure.dispose();renderer.dispose();renderer.forceContextLoss()},{once:true});
    return change
  }
  function open(){
    const d=A.modal('Мастерская   /   Облики','Зеркало портного',null,'hAtelier'),wrap=tag(d.body,'div',null,'hStudio');
    const left=tag(wrap,'div'),c={...prefs()},s=A.state(),items=Object.values(s.eq);
    [...items,...s.bag,...s.stash].forEach(discover);
    const owned=catalog(),canBlade=items.some(compatible),hasArmor=armor.some(k=>s.eq[k]);
    const preview=portrait(d,left,look(c)),right=tag(wrap,'div');
    tag(left,'small','Потяни, чтобы повернуть. Двойной щелчок приближает.');
    const note=tag(d.body,'small'),apply=btn(d.foot,'Надеть облик',()=>{
      journal().atelier={...c};A.save();d.close()
    },'heartGold');
    function menu(label,values,k){
      const box=tag(right,'label',label),sel=tag(box,'select');
      for(const [i,t] of values.entries())sel.add(new Option(t,i));
      sel.value=c[k]||0;sel.onchange=()=>{c[k]=+sel.value;refresh()};return sel
    }
    function refresh(){
      const p=look(c);
      if(c.sword&&!canBlade)p.clothes.weapon={tier:2,skin:c.sword,tint:c.blade||0};
      if(c.set)for(const slot of armor)if(!p.clothes[slot]&&!c['hide'+slot])p.clothes[slot]={tier:1,tint:c.paint||0,skin:c.set};
      preview(p);
      const error=c.sword&&!owned['s'+c.sword]?(c.sword===24?'Клинок хранится в усыпальнице.':A.enabled?'Найди клинок или купи эскиз на торгах.':'Найди такой клинок в походе, чтобы открыть его облик.'):
        c.sword&&!canBlade?'Для этого облика нужен одноручный меч.':
        c.set&&!owned['a'+c.set]?'Найди часть брони '+(c.set===2?'редкого':'высшего')+' качества.':
        c.set&&!hasArmor?'Сначала надень доспехи.':'';
      apply.disabled=!!error;note.textContent=error||'Меняется только вид надетых вещей. В зеркале показан весь комплект.';
    }
    function build(){
      right.replaceChildren();
      menu('Клинок',['Как найден',...blades.map((n,i)=>(owned['s'+(i+1)]?'':'◇ ')+styles[i>>2]+' · '+n)],'sword');
      menu('Доспехи',sets.map((n,i)=>i&&!owned['a'+i]?'◇ '+n:n),'set');
      for(const [k,name] of [['blade','Сталь'],['paint','Отделка']]){
        const row=tag(right,'div',name,'heartRow');
        paints.forEach((v,i)=>{
          const sw=btn(row,'',()=>{c[k]=v;build();refresh()},'hPaint');sw.title=['Исходный','Медь','Лёд','Нефрит','Аметист','Янтарь','Сталь'][i];sw.setAttribute('aria-label',name+' · '+sw.title);sw.style.background=v?'#'+v.toString(16):'linear-gradient(45deg,#65393a,#efbb63,#406359)';sw.setAttribute('aria-pressed',(c[k]||0)===v)
        })
      }
      const limit=menu('Показывать заточку до',['Без сияния',...Array.from({length:10},(_,i)=>'+'+(i+1))],'shine');
      limit.value=c.shine??10;
      const checks=tag(right,'div',null,'heartRow');for(const [k,label] of [['helm','Шлем'],['Cloak','Плащ'],['Wings','Крылья'],['shoulders','Наплечники']]){
        const l=tag(checks,'label',null,'heartCheck'),box=tag(l,'input');box.type='checkbox';box.checked=!c['hide'+k];tag(l,'span',label);
        box.onchange=()=>{c['hide'+k]=!box.checked;refresh()}
      }
      const row=tag(right,'div','Образы','heartRow');
      for(let i=1;i<=3;i++){
        const key='style'+i,prior=preference(key);
        if(prior)btn(row,String(i),()=>{Object.keys(c).forEach(k=>delete c[k]);Object.assign(c,prior);build();refresh()});
        btn(row,'Записать '+i,()=>{preference(key,c);build()})
      }
    }
    build();refresh()
  }
  function learn(bag){
    const c=catalog();for(const it of bag)if(it.skin)c['s'+it.skin]=true;preference('catalog',c)
  }
  function surfaces(own){
    const stone=own(new T.TextureLoader().load('./s1/assets/hamlet.jpg',()=>{wood.needsUpdate=true}));
    const wood=own(stone.clone());
    for(const [img,x] of [[stone,.01],[wood,.51]]){
      img.offset.set(x,.012);img.repeat.set(.48,.475);
      if(T.SRGBColorSpace)img.colorSpace=T.SRGBColorSpace;else img.encoding=T.sRGBEncoding
    }
    return {wood,stone}
  }
  return {actor,portrait,open,visual,cape,look,blades,discover,learn,surfaces,fold:()=>!!A.state().villageJournal?.atelier?.hideWings}
};
