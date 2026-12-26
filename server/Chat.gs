var OC_SHEETS = {
  online: ['id','ник','площадка','версия','уровень','глубина','последний визит','последнее сообщение','класс'],
  chat: ['id сообщения','время','id игрока','ник','площадка','текст','скрыто','обращение'],
  bans: ['id игрока','причина'],
  reports: ['время','id сообщения','id жалующегося']
};
var OC_CHAT_MAX = 2000;
function ocSheet_(name) {
  var ss=SpreadsheetApp.getActiveSpreadsheet(), s=ss.getSheetByName('oc_'+name);
  if(!s){s=ss.insertSheet('oc_'+name);s.appendRow(OC_SHEETS[name]);s.setFrozenRows(1);}
  return s;
}
function ocRows_(name){return ocSheet_(name).getDataRange().getValues().slice(1);}
function ocSafe_(v,max){return String(v||'').replace(/[\u0000-\u001f\u007f<>]/g,'').trim().slice(0,max);}
function ocCell_(v){return /^[=+@\-]/.test(v)?"'"+v:v;}
function ocBad_(v){
  var t=v.normalize('NFKC').toLowerCase().replace(/ё/g,'е');
  var map={'a':'а','e':'е','o':'о','p':'р','c':'с','x':'х','y':'у','0':'о','3':'з','@':'а'};
  var n=t.replace(/[aeopcxy03@]/g,function(c){return map[c];}).replace(/[^а-яa-z]/g,'');
  return /хуй|хуя|хуе|хуи|пизд|бляд|блят|ебан|ебат|ебал|ебуч|еблан|уеб|сука|сучар|пидор|пидар|мудак|залуп|шлюх/.test(n)||/fuck|shit|bitch|nigg/.test(t.replace(/[^a-z]/g,''));
}
function ocId_(token){
  if(!/^[a-f0-9]{64}$/.test(String(token||'')))throw Error('invalid_token');
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,token).map(function(x){return ('0'+((x+256)%256).toString(16)).slice(-2);}).join('').slice(0,24);
}
function ocReply_(rid,result){
  if(/^[a-f0-9]{32}$/.test(rid||''))CacheService.getScriptCache().put('oc_ack_'+rid,JSON.stringify(result),120);
  return out_(result);
}
// Public chat. Only explicit HTTPS links to a DNS name, no credentials,
// invisible delimiters or automatic previews. No network requests from Apps Script.
function ocLinkStatus_(text,id) {
  var count=0,invalid=false,external=false;
  var rest=text.replace(/https:\/\/[^\s<>"']+/ig,function(url){
    url=url.replace(/[.,!?;:»)\]]+$/,'');
    if(!/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?:[/?#][^\s\\]*)?$/i.test(url)||
       /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(url))invalid=true;
    if(!/^https:\/\/vk\.(ru|com)\/(craftgamescg|games\/app54884719)\/?$/i.test(url))external=true;
    count++;return ' ';
  });
  if(invalid||count>1||/https?:|www\.|(?:[a-zа-я0-9-]+\.)+(?:ru|com|net|org|io|me|рф)\b/i.test(rest))return -1;
  // Match a full, server-derived chat ID. Never authorize by display name or short tag.
  if(external&&PropertiesService.getScriptProperties().getProperty('OC_AUTHOR_ID')!==id)return -2;
  return count;
}
function ocClass_(id){
  return ['wanderer','monk','warrior','guardian','mage','rogue','priest','archer'].indexOf(id)>=0?id:'';
}
function ocPost_(d){
  var rid=String(d.request||''), lock=LockService.getScriptLock();
  if(!lock.tryLock(5000))return ocReply_(rid,{ok:false,error:'busy'});
  try{
    var cache=CacheService.getScriptCache(), old=cache.get('oc_ack_'+rid);
    if(old)return out_(JSON.parse(old));
    var id=ocId_(d.token), now=Date.now();
    if(ocRows_('bans').some(function(r){return String(r[0])===id;}))return ocReply_(rid,{ok:false,error:'banned'});
    var s=ocSheet_('online'), rows=ocRows_('online'), ix=rows.findIndex(function(r){return r[0]===id;}), row=ix<0?[]:rows[ix];
    if(d.action==='leave'){if(ix>=0)s.getRange(ix+2,7).setValue(0);return ocReply_(rid,{ok:true});}
    if(['beat','say','report'].indexOf(d.action)<0)return ocReply_(rid,{ok:false,error:'action'});
    var nick=ocSafe_(d.nick,24), platform=['itch.io','VK','локально','браузер'].indexOf(d.platform)>=0?d.platform:'браузер';
    if(!nick||ocBad_(nick))return ocReply_(rid,{ok:false,error:'nickname'});
    var last=+row[7]||0;
    if(d.action==='say'){
      var msg=String(d.text||'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f<>]/g,'').trim();
      if(!msg||msg.length>OC_CHAT_MAX)return ocReply_(rid,{ok:false,error:'length'});
      var links=ocLinkStatus_(msg,id);
      if(links===-2)return ocReply_(rid,{ok:false,error:'external_link'});
      if(links<0)return ocReply_(rid,{ok:false,error:'link'});
      if(ocBad_(msg))return ocReply_(rid,{ok:false,error:'language'});
      var targetId=String(d.poke||'');
      if(targetId&&(!/^[a-f0-9]{24}$/.test(targetId)||targetId===id||
         !rows.some(function(r){return r[0]===targetId&&now-Number(r[6])<180000;})))
        return ocReply_(rid,{ok:false,error:'absent'});
      // Sheet record deduplicates messages even if the acknowledgement cache expired.
      if(!/^[a-f0-9]{32}$/.test(rid))return ocReply_(rid,{ok:false,error:'request'});
      if(!ocRows_('chat').some(function(r){return r[0]===rid;})){
        if((links||targetId)&&cache.get('oc_special_'+id))return ocReply_(rid,{ok:false,error:'cooldown'});
        ocSheet_('chat').appendRow([rid,now,id,ocCell_(nick),platform,ocCell_(msg),'',targetId]);
        if(links||targetId)cache.put('oc_special_'+id,'1',30);
      }
      last=now;
    }
    if(d.action==='report'){
      var message=String(d.message||''), target=ocRows_('chat').find(function(r){return r[0]===message;});
      if(!target)return ocReply_(rid,{ok:false,error:'missing'});
      if(String(target[2])===id)return ocReply_(rid,{ok:false,error:'self_report'});
      if(cache.get('oc_report_'+id))return ocReply_(rid,{ok:false,error:'rate'});
      ocSheet_('reports').appendRow([now,message,id]);cache.put('oc_report_'+id,'1',60);
    }
    if(d.action!=='beat'||now-(+row[6]||0)>45000){
      var values=[id,ocCell_(nick),platform,'v'+ocSafe_(d.ver,15).replace(/^v/i,''),Math.max(1,Math.min(1e9,+d.lvl||1)),Math.max(1,Math.min(1e9,+d.depth||1)),now,last,ocClass_(d.cls)];
      if(ix<0)s.appendRow(values);else s.getRange(ix+2,1,1,values.length).setValues([values]);
    }
    cache.remove('oc_snapshot');
    return ocReply_(rid,{ok:true,id:id});
  }catch(err){console.error(err);return ocReply_(rid,{ok:false,error:'server'});}
  finally{lock.releaseLock();}
}
function ocGet_(e){
  var p=e.parameter||{}, cache=CacheService.getScriptCache();
  if(p.ready)return out_({protocol:1,chatMax:OC_CHAT_MAX,features:2});
  if(p.receipt){var ack=cache.get('oc_ack_'+String(p.receipt));return out_({protocol:1,receipt:ack?JSON.parse(ack):null});}
  var saved=cache.get('oc_snapshot');if(saved)return out_(JSON.parse(saved));
  var now=Date.now(), banned=ocRows_('bans').map(function(r){return r[0];});
  var online=ocRows_('online').filter(function(r){return now-(+r[6]||0)<180000&&banned.indexOf(r[0])<0;}).map(function(r){return {id:r[0],nick:r[1],platform:r[2],ver:r[3] instanceof Date?'':r[3],cls:ocClass_(r[8]),lvl:r[4],depth:r[5]};});
  var messages=ocRows_('chat').filter(function(r){return now-(+r[1]||0)<86400000&&!r[6]&&banned.indexOf(r[2])<0;}).slice(-60).map(function(r){return {id:r[0],at:r[1],player:r[2],nick:r[3],platform:r[4],text:r[5],poke:r[7]||''};});
  var result={protocol:1,chatMax:OC_CHAT_MAX,online:online,messages:messages};
  var encoded=JSON.stringify(result);
  if(encoded.length<30000)cache.put('oc_snapshot',encoded,10);
  return out_(result);
}
// Run once in the Apps Script editor, as the spreadsheet owner.
function ocSetup(){
  Object.keys(OC_SHEETS).forEach(ocSheet_);
  if(!ScriptApp.getProjectTriggers().some(function(t){return t.getHandlerFunction()==='ocCleanup';}))ScriptApp.newTrigger('ocCleanup').timeBased().everyDays(1).create();
}
function ocCleanup(){
  var lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    [['online',6,86400000],['chat',1,86400000],['reports',0,30*86400000]].forEach(function(spec){
      var s=ocSheet_(spec[0]), rows=ocRows_(spec[0]), cutoff=Date.now()-spec[2];
      for(var i=rows.length-1;i>=0;i--)if((+rows[i][spec[1]]||0)<cutoff)s.deleteRow(i+2);
    });CacheService.getScriptCache().remove('oc_snapshot');
  }finally{lock.releaseLock();}
}
