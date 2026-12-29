window.makeExchange=function(A,O,C){
  'use strict';
  const {tag,btn,api}=A;
  const windows=new Set();
  function modal(...args){
    const d=A.modal(...args);
    windows.add(d);d.addEventListener('close',()=>windows.delete(d),{once:true});
    return d
  }
  function reset(){
    current='';dialog=null;
    for(const d of windows)d.close();
    windows.clear()
  }
  function money(row,text,v){
    const l=tag(row,'label',text),i=tag(l,'input');i.type='number';i.value=v;i.min=1;i.max=1000000;return i
  }
  function action(host,title,fn,style){
    const b=btn(host,title,async()=>{
      b.disabled=true;
      try{await fn()}catch(err){tag(host,'small',err.message)}
      finally{b.disabled=false}
    },style);return b
  }
  function market(person){
    const d=modal('Монеты гавани   /   Торги на 24 часа',person?'Личная сделка · '+person.name:'Аукцион эскизов'),b=d.body;
    let version=0;
    async function refresh(){
      const n=++version;
      const data=await api('trade');
      if(!d.open||version!==n)return;
      C.update(data);b.replaceChildren();
      tag(b,'p','Баланс · '+data.coins+' монет гавани. Эскизы меняют внешний вид меча. Любой изученный облик остаётся в коллекции после продажи.');
      tag(b,'small','При ставке деньги хранятся на сервере до конца торгов или возврата. Продавец может выйти из игры.');
      if(person){
        const line=tag(b,'div',null,'heartRow'),pay=money(line,'Сумма перевода',5);
        action(line,'Передать монеты',async()=>{await api('gold',{amount:+pay.value,to:person.id,transfer:data.transfer});await refresh()})
      }
      tag(b,'h3',person?'Предложения друг другу':'Лоты');
      const lots=data.lots.filter(l=>person?(l.to===person.id||l.owner===person.id&&l.to):true);
      if(!lots.length)tag(b,'small','Пока нет лотов.');
      for(const l of lots){
        const card=tag(b,'article',null,'hEntry'),owner=l.owner===A.myId();
        tag(card,'strong',O.blades[l.item.skin-1]+' · '+l.name+(l.to?' · личная сделка':''));
        tag(card,'small',(l.bidder?'Ставка ':'Старт ')+l.price+' · до '+new Date(l.until).toLocaleString('ru-RU'));
        const row=tag(card,'div',null,'heartRow');
        if(owner){
          if(!l.bidder)action(row,'Снять с торгов',async()=>{await api('cancel',{id:l.id});await refresh()})
        }else{
          const bid=money(row,'Ставка',l.price+(l.bidder?1:0));
          action(row,'Сделать ставку',async()=>{await api('bid',{id:l.id,amount:+bid.value});await refresh()});
          action(row,'Выкупить за '+l.buy,async()=>{await api('buy',{id:l.id});await refresh()},'heartGold')
        }
      }
      tag(b,'h3','Мои эскизы');
      for(const item of data.bag){
        const card=tag(b,'article',null,'hEntry');
        tag(card,'strong',O.blades[item.skin-1]+' · '+(item.skin===24?'Усыпальница':'Оружейная гавани'));
        const line=tag(card,'div',null,'heartRow'),price=money(line,'Старт',10),buy=money(line,'Выкуп',30);
        action(line,person?'Предложить':'Выставить',async()=>{await api('list',{item:item.id,price:+price.value,buy:+buy.value,to:person?.id});await refresh()})
      }
    }
    action(d.foot,'Обновить',refresh);refresh().catch(e=>tag(b,'p',e.message))
  }
  function inspect(p){
    const d=modal('Площадь   /   Осмотр',p.name),b=d.body;O.portrait(d,b,p.look);
    const blade=p.look.clothes.weapon?.skin;
    if(blade)tag(b,'p',O.blades[blade-1]+' · '+(blade===24?'Усыпальница':'Коллекция клинков'));
    if(p.group)tag(b,'small','Отряд площади · '+p.group);
    const controls=tag(b,'div',null,'heartRow');
    for(const [mode,label] of [['friend','Дружба'],['team','В отряд'],['duel','Дуэль']]){
      if(mode==='friend'&&C.account.friends.includes(p.id)){tag(b,'small','В друзьях');continue}
      action(controls,label,async()=>{await api('invite',{mode,to:p.id});d.close();C.say('Приглашение отправлено')})
    }
    btn(controls,'Торговать',()=>market(p));
  }
  function crowd(){
    const d=modal('Общая гавань   /   Игроки','На площади'),b=d.body;
    const refresh=()=>{
      b.replaceChildren();
      if(!C.net){tag(b,'p','Для встреч нужен сервер гавани.');return}
      if(C.net.group){
        tag(b,'p','Твой отряд на площади · '+C.net.group);
        action(b,'Выйти из отряда',async()=>{await api('leaveGroup');d.close()})
      }
      if(!C.net.people.length)tag(b,'p','На площади пока только ты. Для встречи открой игру в другом профиле на этом же сервере.');
      for(const p of C.net.people)btn(b,p.name+(C.account.friends.includes(p.id)?' · друг':'')+(p.group&&p.group===C.net.group?' · отряд':''),()=>inspect(p),'hEntry');
      tag(b,'small','Отряды на площади существуют до выхода. Для совместного боя служат отдельные комнаты.');
      tag(b,'h3','Дуэли гавани');
      for(let i=0;i<3;i++){const c=C.net.champions[i];tag(b,'p',(i+1)+' · '+(c?c.name+' · побед '+c.points:'Место свободно'))}
    };
    btn(d.foot,'Обновить',refresh);refresh()
  }
  let current='',dialog;
  function sync(net){
    const v=net.invite,u=net.duel,hash=v?'i'+v.id:u?JSON.stringify(u):'';
    if(hash===current)return;
    current=hash;dialog?.close();
    if(v){
      const what={friend:'добавить друг друга в друзья',duel:'провести дуэль без потери жизни',team:'собрать отряд на площади'};
      const d=dialog=modal('Приглашение   /   30 секунд',v.name);
      tag(d.body,'p','Предлагает '+what[v.mode]+'.');
      for(const yes of [false,true])action(d.foot,yes?'Принять':'Отказаться',async()=>{
        const result=await api('reply',{id:v.id,yes});if(result?.bag)C.update(result);d.close()
      },yes?'heartGold':'');
    }else if(u){
      const d=dialog=modal('Дуэль   /   До двух очков',u.points+'  —  '+u.foe);
      if(!u.live){tag(d.body,'h3',u.left?'Соперник ушёл':u.points===2?'Победа!':'Поражение. Попробуй другую тактику.');return}
      d.querySelector('header button').hidden=true;d.oncancel=e=>e.preventDefault();
      tag(d.body,'p','Удар прерывает финт. Финт обходит блок. Блок отражает удар. Ходы открываются одновременно.');
      if(u.choice)tag(d.body,'p','Ждём хода соперника…');
      else {
        const row=tag(d.body,'div',null,'heartRow');
        ['Удар','Блок','Финт'].forEach((label,i)=>action(row,label,async()=>{
          for(const b of row.children)b.disabled=true;
          try{await api('move',{id:u.id,round:u.turn,choice:i+1})}
          catch(e){for(const b of row.children)b.disabled=false;throw e}
        }))
      }
      action(d.foot,'Уступить',()=>api('yield',{id:u.id}))
    }
  }
  return {sync,inspect,market,crowd,reset}
};
