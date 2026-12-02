/* Generated cache version follows the application files, never the user's settings. */
'use strict';
const PREFIX='zsd-app:'+new URL(self.registration.scope).pathname+':';
const CACHE=PREFIX+'f6bbf6b2eaba4d0f';
const FILES=["index.html","style.css","data.js","engine.js","app.js","pwa.js","manifest.webmanifest","icons/icon.svg","icons/icon-192.png","icons/icon-512.png","icons/apple-touch-icon.png","guide/poster.jpg","guide/index.html","guide/guide.vtt","guide/guide.srt"];
const url=file=>new URL(file,self.registration.scope).href;
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES.map(file=>new Request(url(file),{cache:'reload'})))));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const names=await caches.keys();
    await Promise.all(names.filter(name=>name.startsWith(PREFIX)&&name!==CACHE).map(name=>caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const requested=new URL(event.request.url),scope=new URL(self.registration.scope);
  if(requested.origin!==scope.origin||!requested.pathname.startsWith(scope.pathname))return;
  const relative=requested.pathname.slice(scope.pathname.length);
  const navigation=event.request.mode==='navigate'&&(relative===''||relative==='index.html');
  if(!navigation&&!FILES.includes(relative))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    return await cache.match(url(navigation?'index.html':relative))||fetch(event.request);
  })());
});
