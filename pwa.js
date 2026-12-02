(() => {
  'use strict';
  const $=id=>document.getElementById(id),status=$('offlineStatus'),install=$('installApp'),update=$('updateApp');
  let installPrompt=null,registration=null,updateRequested=false;
  const persistent=async()=>{try{await navigator.storage?.persist?.();}catch{}};
  $('exportSettings').addEventListener('click',()=>{
    const blob=new Blob([window.ZSD_SETTINGS.export()],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download='ЗСД-настройки.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    $('backupStatus').textContent='копия настроек сохранена в файл. её можно восстановить здесь после очистки данных или на другом устройстве.';
  });
  $('importSettings').addEventListener('click',()=>$('settingsFile').click());
  $('settingsFile').addEventListener('change',async event=>{
    const file=event.target.files[0];if(!file)return;
    try{
      if(file.size>2*1024*1024)throw new Error('файл слишком большой для копии настроек ЗСД.');
      window.ZSD_SETTINGS.restore(JSON.parse(await file.text()));
      $('backupStatus').textContent='настройки восстановлены из копии и сохранены на этом устройстве.';
    }catch(error){$('backupStatus').textContent=error instanceof SyntaxError?'не удалось прочитать копию: нужен файл настроек JSON.':error.message;}
    event.target.value='';
  });
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();installPrompt=event;install.hidden=false;
  });
  install.addEventListener('click',async()=>{
    if(!installPrompt)return;
    const prompt=installPrompt;installPrompt=null;install.hidden=true;
    try{await prompt.prompt();const choice=await prompt.userChoice;if(choice.outcome==='accepted')await persistent();}catch{}
  });
  window.addEventListener('appinstalled',()=>{installPrompt=null;install.hidden=true;persistent();});
  if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)$('appNoticeTitle').textContent='ЗСД установлено · настройки сохраняются здесь';
  if(location.protocol==='file:'){
    status.textContent='локальный HTML работает без интернета. для установки на главный экран открой опубликованную ссылку.';
    return;
  }
  if(!('serviceWorker' in navigator)||!window.isSecureContext){
    status.textContent='настройки сохраняются в браузере. работа без интернета здесь недоступна.';
    return;
  }
  const ready=()=>{status.textContent='готово к работе без интернета';};
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(updateRequested){location.reload();return;}
    ready();
  });
  update.addEventListener('click',()=>{
    if(!registration?.waiting)return;
    updateRequested=true;registration.waiting.postMessage({type:'SKIP_WAITING'});
  });
  navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(reg=>{
    registration=reg;
    const showUpdate=()=>{if(reg.waiting&&navigator.serviceWorker.controller)update.hidden=false;};
    showUpdate();
    reg.addEventListener('updatefound',()=>{
      const worker=reg.installing;
      worker?.addEventListener('statechange',()=>{
        if(worker.state==='installed')showUpdate();
        if(worker.state==='redundant'&&!reg.active)status.textContent='не удалось сохранить приложение для работы без интернета. открой эту ссылку ещё раз при подключении к сети.';
      });
    });
    navigator.serviceWorker.ready.then(ready);
  }).catch(()=>{status.textContent='не удалось подготовить работу без интернета. настройки по-прежнему сохраняются в браузере.';});
})();
