
/* Совместимость с sandboxed Preview: если браузер запрещает localStorage,
   используем временное хранилище только для текущего запуска. */
var localStorage = (function () {
  try {
    var real = window.localStorage;
    var probe = '__sunset_storage_probe__';
    real.setItem(probe, '1'); real.removeItem(probe);
    return real;
  } catch (e) {
    window.sunsetTemporaryStorage = true;
    var mem = Object.create(null);
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
      setItem: function (k, v) { mem[k] = String(v); },
      removeItem: function (k) { delete mem[k]; },
      clear: function () { mem = Object.create(null); },
      key: function (i) { return Object.keys(mem)[i] || null; },
      get length () { return Object.keys(mem).length; }
    };
  }
})();

window.addEventListener('DOMContentLoaded', function () {
  if (!window.sunsetTemporaryStorage) return;
  var warning = document.createElement('div');
  warning.className = 'storage-warning';
  warning.setAttribute('role', 'status');
  warning.textContent = 'Браузер заблокировал сохранения. Открой игру в обычной вкладке и проверь доступ к данным сайтов.';
  document.body.appendChild(warning);
});

window.addEventListener('error',function(e){
 if(!e.message)return;
 var show=function(){var b=document.getElementById('gameErrorReport');if(!b){b=document.createElement('div');b.id='gameErrorReport';b.style.cssText='position:fixed;top:8px;left:8px;right:8px;z-index:2147483647;padding:14px;background:#401616;color:white;border:2px solid #ff9966;font:14px monospace;white-space:pre-wrap;pointer-events:none';document.body.appendChild(b);}b.textContent='Ошибка игры — пришли снимок этой строки:\n'+e.message+'\nСтрока '+e.lineno+'\n'+(e.error&&e.error.stack?e.error.stack.slice(0,1000):'');};
 if(document.body)show();else window.addEventListener('DOMContentLoaded',show,{once:true});
});
