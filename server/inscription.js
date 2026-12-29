// Same rules on both sides. Match on a copy; display only the original text as text nodes.
(function(root){
  'use strict';
  const limit=600;
  const visual={'0':'о','1':'и','3':'з','4':'ч','6':'б','8':'в','@':'а','$':'с',
    a:'а',b:'в',c:'с',e:'е',h:'н',i:'и',j:'й',k:'к',m:'м',o:'о',p:'р',s:'с',t:'т',u:'у',x:'х',y:'у',
    і:'и',ї:'и',є:'е',ё:'е',ґ:'г',α:'а',ο:'о',χ:'х',ρ:'р',υ:'у',ϲ:'с',ε:'е'};
  const phonetic={...visual,b:'б',c:'к',d:'д',f:'ф',g:'г',h:'х',l:'л',n:'н',p:'п',q:'к',r:'р',v:'в',z:'з',y:'ы',9:'я'};
  const convert=(s,t)=>s.replace(/./gu,x=>t[x]||x);
  const severe=/п[ие]зд|бля[дт]|[уъ]еб|[её]блан|ебуч|ебнул|ебись|ху[йеяюи]|п[ие]д[оа]р|г[ао]ндон|муд[аи][кл]|залуп|шлюх|су[чщ]ар|говн|дерьм|дроч|мраз[ьи]|долбоеб|сволоч|жоп[аыеу]|шалав|выбляд/;
  const token=/^(?:[взс]|рас|раз|об|за|на|под|от|пере|про|вы|до|по|при)?(?:бля$|[её]б[ауеио]|су[кч][аиуое]|хер(?:н|а|у|ом|$)|хренов|педик|сос[иа]$|чмо$|шлюх|ублюд|сосать$|муда|пидр|дебил|сук$)/;
  const eng=/fuck|bitch|shit|nigg[ae]|cunt|dickhead|asshole/;
  const clean=x=>x.replace(/[\p{M}\p{Cf}\p{Cc}]/gu,'');
  function bad(s){
    const norm=clean(s.toLowerCase().normalize('NFKC').replace(/[\n\r\t]/g,' '));
    if(/(?:[\p{L}\d]\s*[*•_]\s*){3}[\p{L}\d]/u.test(norm))return true;
    const forms=[norm, norm.replace(/kh/g,'х').replace(/sh/g,'ш').replace(/ya|ja/g,'я').replace(/yu|ju/g,'ю').replace(/iy|ij|uy/g,m=>m[0]+'й')];
    const english=norm.replace(/[аесхоріктув01354]/g,x=>({'а':'a','е':'e','с':'c','х':'x','о':'o','р':'p','і':'i','к':'k','т':'t','у':'y','в':'b',0:'o',1:'i',3:'e',5:'s',4:'a'})[x]);
    if(eng.test(english.replace(/[^a-z]/g,'').replace(/(.)\1+/g,'$1')))return true;
    for(const src of forms)for(const map of [visual,phonetic,{...visual,u:'и',n:'п',b:'б'}]){
      const raw=convert(src,map).replace(/(.)\1+/gu,'$1');
      // Keep word boundaries for short ambiguous stems, including legitimate words such as "страхуй".
      const words=raw.split(/\s+/).map(w=>w.replace(/[^а-яй]/g,'')).filter(Boolean);
      const hard=w=>severe.test(w.replace(/(?:страху[йеяюи]|подстраху[йеяюи]|тиху[ю]|суху[ю]|глуху[ю]|плоху[ю]|муху[ю]|лиху[ю]|верх[у]ш|хулиган)/g,' '));
      const short=w=>!/^(себе|себестоим.*|сук)$/.test(w)&&token.test(w);
      if(words.some(w=>hard(w)||short(w)))return true;
      for(let i=0;i<words.length;i++){
        if(words[i].length>3)continue;
        let part=words[i];
        for(let j=i+1;j<words.length&&part.length<14;j++){
          if(words[j].length>3)break;
          part+=words[j];
          if(hard(part)||short(part))return true;
        }
      }
    }
    return false;
  }
  function check(value,n=limit){
    if(typeof value!=='string'||value.length>n*2||Array.from(value).length>n)return 'Сократи послание до '+n+' знаков.';
    if(!value.trim())return 'Напиши несколько слов или выбери молчание.';
    if(/[\p{Cf}\u0000-\u0009\u000b-\u001f\u007f<>]/u.test(value)||value.split('\n').length>16)return 'Убери разметку, скрытые знаки или лишние переносы.';
    if(/(?:https?:|www\.|(?:vk|t)\s*\.\s*(?:me|ru)|\S+@\S+\.\S+|(?:\d[\s()+-]*){10})/iu.test(value))return 'Оставь историю без ссылок и контактов.';
    if(bad(value))return 'Замени грубое слово. Разделители тоже учитываются.';
    return '';
  }
  const api=Object.freeze({limit,bad,check});
  if(typeof module==='object'&&module.exports)module.exports=api;else root.islandWords=api;
})(globalThis);
