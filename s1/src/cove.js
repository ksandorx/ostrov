window.makeCove=function(A,O,C){
  'use strict';
  const T=THREE,{tag,btn,modal}=A;
  // The hero's journal holds only the lighthouse puzzle. No exchange item or wallet.
  function solo(action='read',args={}){
    const journal=A.state().villageJournal;
    const q=journal.lighthouse??={seals:0};
    switch(action){
      case 'read':case 'visit':break;
      case 'seal':
        if(![0,1,2].includes(args.index))throw Error('Подойди к печати.');
        q.seals|=1<<args.index;
        q.clue=q.seals===7;
        break;
      case 'clue':
        if(!q.clue)throw Error('Сначала собери три печати.');
        q.scouted=true;
        break;
      case 'crypt':
        if(!q.scouted||!q.clue)throw Error('Забери карту у Миры.');
        q.opened=true;
        break;
      case 'chest':
        if(!q.opened||q.treasure)throw Error('Проверь саркофаг.');
        if(args.code!=='312')throw Error('Свет погас. Вспомни рисунок Миры.');
        q.treasure=true;
        break;
      default:throw Error('Неизвестное действие у маяка.');
    }
    if(q.treasure&&(action==='chest'||action==='read'))O.learn([{skin:24}]);
    if(action!=='read'&&action!=='visit')A.save();
    return q
  }
  function chart(d){
    const map=tag(d.body,'div',null,'hMap');
    tag(map,'strong','Усыпальница хранителя маяка');
    const chart=tag(map,'canvas');chart.width=840;chart.height=346;
    const g=chart.getContext('2d');
    g.strokeStyle='#86603f';g.fillStyle='#59401e';g.lineWidth=2;
    for(let i=0;i<8;i++){g.beginPath();g.moveTo(76+i*49,34);g.lineTo(76+i*49,312);g.stroke()}
    for(let i=0;i<7;i++){g.beginPath();g.moveTo(76,36+i*46);g.lineTo(419,36+i*46);g.stroke()}
    g.fillStyle='#864021';g.font='bold 25px Georgia';g.fillText('Мира',439,46);
    g.strokeStyle='#af3d1c';g.lineWidth=6;g.setLineDash([9,8]);g.beginPath();g.moveTo(419,36);g.lineTo(76,36);g.lineTo(76,312);g.stroke();g.setLineDash([]);
    g.beginPath();g.arc(419,36,9,0,Math.PI*2);g.fill();
    g.beginPath();g.moveTo(62,298);g.lineTo(90,326);g.moveTo(90,298);g.lineTo(62,326);g.stroke();
    g.font='bold 28px Georgia';g.fillText('7 на запад',165,92);g.fillText('6 к югу',101,201);
    g.fillStyle='#462e21';g.fillText('Память камня',527,137);
    const disc=(x,c)=>{g.beginPath();g.arc(x,215,32,0,Math.PI*2);g.fillStyle=c;g.fill()};
    disc(535,'#2a4452');disc(550,'#e1bd80');disc(645,'#c77722');
    for(let i=0;i<8;i++){const a=i*.7854;g.beginPath();g.moveTo(645+36*Math.sin(a),215+36*Math.cos(a));g.lineTo(645+44*Math.sin(a),215+44*Math.cos(a));g.stroke()}
    g.strokeStyle='#24696a';for(let i=0;i<3;i++){g.beginPath();g.moveTo(718,205+i*12);g.bezierCurveTo(745,172+i*12,768,228+i*12,799,195+i*12);g.stroke()}
    tag(map,'span','От Миры иди к отметке X. Печати зажигай слева направо по рисунку.');
    tag(d.body,'small','На площади запад слева, юг внизу. Ищи точку X −7, Z +6. Если забудешь порядок знаков, разверни карту снова.')
  }
  async function mira(){
    const d=modal('Гавань   /   Площадь','Мира у фонтана'),b=d.body;
    btn(d.foot,'Эхо павших',()=>C.passage.mira());
    if(A.life())btn(d.foot,'Завещание',()=>A.will());
    tag(b,'blockquote','«На берегу стоит дверь без ручки. Когда погас последний маяк, я спрятала ключ в трёх печатях».');
    try{
      const data=await C.submit('visit');
      if(!d.open)return;
      if(data.newGift){
        const gift=data.mail.at(-1),name=gift.kind==='key'?'ключ от усыпальницы':'талисман с янтарной каплей';
        tag(b,'blockquote','«Возможно, ваши пути никогда не пересекались. '+gift.from+' оставил дар для первого путника, которого я встречу. Сегодня это ты. Держи '+name+'».');
        A.market.sfx('level')
      }
      if(!data.clue){
        tag(b,'p','Собери печати у фонтана, в кузнице и у портного. У каждого места нажми «Взять печать».');
        seal(d,0);
      }else{
        tag(b,'p','Ключ хранителя у тебя. Забери рисунок, чтобы прочитать координаты двери.');
        const reveal=btn(b,data.scouted?'Развернуть карту':'Получить карту',async()=>{
          reveal.disabled=true;
          try{await C.submit('clue');reveal.remove();chart(d);d.body.lastChild.scrollIntoView({block:'nearest'})}catch(err){reveal.disabled=false;tag(b,'p',err.message)}
        },'heartGold')
      }
      if(data.mail?.length)tag(tag(b,'p'),'small','Дары памяти · '+data.mail.map(r=>r.from+' — '+(r.kind==='key'?'ключ':'янтарь')).join(', '));
    }catch{tag(b,'small','Сервер гавани не отвечает. Вернись к Мире после подключения.')}
  }
  function seal(d,i){
    if(!C.account||C.account.clue)return;
    const b=d.body,has=C.account.seals&(1<<i);
    if(has){tag(b,'small','Печать уже у тебя');return}
    const button=btn(b,'Взять печать',async()=>{
      button.disabled=true;
      try{
        const data=await C.submit('seal',{index:i});
        A.market.sfx('coin');button.textContent='Печать получена';
        tag(b,'p',data.clue?'Печати сложились в ключ. Вернись к Мире за картой.':'Остались места · '+['фонтан Миры','кузница','мастерская портного'].filter((s,n)=>!(data.seals&(1<<n))).join(', '))
      }catch(e){button.disabled=false;tag(b,'small',e.message)}
    },'heartGold')
  }
  function marker(){
    const a=C.account;
    if(!a)return 'Мира у фонтана';
    if(a.treasure)return 'Тайник найден';
    if(a.scouted)return 'Карта хранителя';
    if(a.clue)return 'За картой к Мире';
    return 'Печати · '+[1,2,4].filter(i=>a.seals&i).length+' / 3'
  }
  function quest(){
    const a=C.account,d=modal('Секрет берега','Ключ хранителя'),b=d.body;
    if(!a){tag(b,'p','Без связи с сервером ключ недоступен.');return}
    if(a.scouted){
      chart(d);
      if(a.treasure)tag(b,'p','Ты нашёл эскиз «Голос глубин». Портной покажет, как выглядит меч.')
    }else{
      tag(b,'p',a.clue?'Ключ готов. Осталось забрать у Миры рисунок.':'Три печати сложатся в ключ. '+(C.online()?'У Миры можно получить и готовый ключ, если его завещал другой герой.':'Выбери, к кому пойти за следующей печатью.'));
      ['Мира','Кузнец','Портной'].forEach((label,i)=>{
        if(a.clue&&i)return;
        btn(b,label+(a.seals&(1<<i)?' · взято':''),()=>{d.close();C.go(i)},'hEntry')
      })
    }
  }
  async function enter(){
    try{await C.submit('crypt')}catch(e){C.say(e.message);return}
    const d=modal('Хранилище прилива   /   Под берегом','Усыпальница маяка',null,'hCrypt');
    const b=d.body,cv=tag(b,'canvas',null,'hRoom');
    const renderer=new T.WebGLRenderer({canvas:cv,antialias:true}),scene=new T.Scene(),camera=new T.PerspectiveCamera(42,1,.1,65);
    const owner=O.actor(O.look()),pivot=new T.Vector3(),ray=new T.Raycaster(),pad=new T.Vector2(),target=new T.Vector3(0,0,2.4);
    scene.background=new T.Color(0x0b121e);scene.fog=new T.FogExp2(0x091323,.072);
    scene.add(new T.HemisphereLight(0x9be2ff,0x423153,1),owner.root);
    owner.root.position.copy(target);owner.root.rotation.y=Math.PI;
    const materials=new Map(),geos=new Set(),tiles=[],light=[],runes=[];
    const block=new T.BoxGeometry(1,1,1),atlas=O.surfaces(o=>{geos.add(o);return o});
    function stone(x,y,z,w,h,l,c,g=block,glow=false){
      const metal=c===0xb58445;
      if(!materials.has(c))materials.set(c,glow?new T.MeshBasicMaterial({color:c}):new T.MeshStandardMaterial({map:metal?null:c===0x593528?atlas.wood:atlas.stone,color:metal?c:new T.Color(c).multiplyScalar(5.3),roughness:metal?.36:.74,metalness:metal?.62:0})); 
      geos.add(g);const mesh=new T.Mesh(g,materials.get(c));mesh.scale.set(w,h,l);mesh.position.set(x,y,z);scene.add(mesh);return mesh
    }
    const cyan=0x5ef7e6,brass=0xb58445;
    for(let i=-5;i<=5;i++)for(let j=-5;j<=4;j++)tiles.push(stone(i,-.14,j,.985,.28,.985,[0x485261,0x535363,0x45495a][Math.abs(i*11+j*7)%3]));
    for(let i=-6;i<=6;i++)for(let j=0;j<7;j++){
      const n=i+(j%2?.5:0);stone(n,j*.64+.32,-5.7,.975,.61,.8,0x3e4659);
      for(const s of [-1,1])stone(5.5*s,j*.64+.32,n,.8,.61,.97,0x2d3e52)
    }
    for(const s of [-1,1])for(const z of [-4,-1,2.6]){
      const x=4.2*s;
      stone(x,1.9,z,.95,4,.95,0x594f56,new T.CylinderGeometry(.42,.54,1,10));
      for(const y of [.22,.56,3.31,3.75])stone(x,y,z,1.25,.25,1.25,y===.56?brass:0x777589);
      stone(x-s*.56,1.72,z,.25,.38,.28,0xffbc53,new T.OctahedronGeometry(),true);
      const torch=new T.PointLight(0xff9a42,2,6);torch.position.set(x-s*.88,1.8,z);scene.add(torch);light.push(torch)
    }
    for(let i=0;i<17;i++){
      const a=i/16*Math.PI;stone(2.35*Math.cos(a),1.68+2.35*Math.sin(a),-5,.56,.45,.82,i===8?brass:0x767488).rotation.z=a
    }
    for(const r of [2.2,1.88,1.15])stone(0,1.88,-4.95,1,1,1,r===1.88?cyan:brass,new T.TorusGeometry(r,.039,6,56),r===1.88);
    const keyLight=new T.PointLight(0x69e4ff,3.8,8);keyLight.position.set(0,2.1,-3);scene.add(keyLight);
    const stud=new T.OctahedronGeometry();
    for(let i=0;i<24;i++){
      const a=i/12*Math.PI;
      stone(1.48*Math.sin(a),1.88+1.48*Math.cos(a),-4.85,.064,.136,.045,i%3?brass:cyan,stud,i%3===0).rotation.z=-a
    }
    for(let i=-4;i<=4;i++)for(let j=-2;j<5;j++){
      stone(i+.498,.006,j,.022,.021,1,brass);
      if(j%2===0)stone(i,.006,j+.49,1,.021,.022,brass)
    }
    for(let i=0;i<3;i++)stone(0,.14+i*.28,-2.8,4-i*.44,.28,2.3-i*.25,0x6a6774);
    const lid=stone(0,1.14,-2.8,2.8,.21,1.46,0x645670);
    for(const x of [-1.12,-.9,.9,1.12])stone(x,.95,-2.8,.074,.29,1.37,brass);
    for(const j of [-1,1])stone(0,.82+j*.17,-2.8,2.64,.058,1.33,brass);
    stone(0,.936,-2.104,.13,.14,.08,cyan,stud,true);
    stone(0,.93,-2.8,2.56,.49,1.27,0x593528);
    for(let i=0;i<3;i++){
      const x=(i-1)*2.65;
      stone(x,.33,-.55,1.05,.66,1.05,0x766c67,new T.CylinderGeometry(.4,.6,1,8));
      const shard=stone(x,1,-.55,.18,.39,.18,[0xffd469,0x60baff,0xd7d5ff][i],new T.OctahedronGeometry(),true);
      runes.push(shard)
    }
    const hint=tag(b,'p','Подойди к трём камням. Выбери первый знак внизу.'),row=tag(b,'div',null,'heartRow');
    let code='',busy=false,won=C.account.treasure,auto=null,req,last=performance.now();
    function finish(){row.replaceChildren();hint.textContent='Саркофаг открыт. Эскиз меча «Голос глубин» хранится в коллекции.'}
    async function strike(n){
      code+=n;
      hint.textContent='Свет камней · '+Array.from(code,i=>['','Солнце','Волна','Луна'][i]).join(' → ');
      if(code.length<3)return;
      busy=true;
      try{await C.submit('chest',{code});won=true;A.market.sfx('level');finish()}
      catch(e){code='';hint.textContent=e.message}
      finally{busy=false}
    }
    if(won)finish();
    else ['Солнце','Волна','Луна'].forEach((t,i)=>btn(row,t,()=>{if(!busy&&!auto){auto=i+1;target.set((i-1)*2.65,0,.49)}}));
    btn(d.foot,'Карта',quest);btn(d.foot,'В гавань',()=>d.close(),'heartGold');
    cv.onpointerdown=e=>{
      const r=cv.getBoundingClientRect();pad.set(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height);ray.setFromCamera(pad,camera);
      const hit=ray.intersectObjects(tiles)[0];if(hit){auto=null;target.set(Math.max(-3.3,Math.min(3.3,hit.point.x)),0,Math.max(.4,Math.min(3.4,hit.point.z)))}
    };
    function frame(t){
      if(!d.open)return;
      const dt=Math.min(.09,(t-last)/1000),time=t/1000;last=t;
      const w=cv.clientWidth,h=cv.clientHeight;if(!w||!h){req=requestAnimationFrame(frame);return}
      if(cv.width!==w*2||cv.height!==h*2)renderer.setSize(w*2,h*2,false);
      camera.aspect=w/h;camera.position.set(0,5.5,Math.max(8.7,9/camera.aspect));camera.lookAt(0,1,-.9);camera.updateProjectionMatrix();
      const p=owner.root.position; pivot.subVectors(target,p);const step=pivot.length();
      if(step>.06){p.addScaledVector(pivot,Math.min(1,dt*6/step));owner.root.rotation.y=Math.atan2(pivot.x,pivot.z)}
      else if(auto){const v=auto;auto=null;owner.root.rotation.y=Math.PI;strike(v)}
      owner.tick(dt,time,step>.06);light.forEach((v,i)=>v.intensity=2.3+.33*Math.sin(time*16+i*7));
      runes.forEach((n,i)=>{n.position.y=1.13+.075*Math.sin(time*3+i);n.rotation.y=time*2;n.scale.y=code.includes(i+1)?.58:.34});
      if(won){lid.position.y+=dt*(1.9-lid.position.y)*3;lid.rotation.x=-.37}
      renderer.render(scene,camera);req=requestAnimationFrame(frame)
    }
    req=requestAnimationFrame(frame);d.addEventListener('close',()=>{cancelAnimationFrame(req);owner.dispose();for(const m of [...materials.values(),...geos])m.dispose();renderer.dispose();renderer.forceContextLoss()})
  }
  return {enter,mira,quest,marker,seal,solo}
};
