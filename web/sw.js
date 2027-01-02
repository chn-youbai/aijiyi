const CACHE='shiji-10-4';
const files=['/','/app.js?v=104','/zip-core.js?v=104','/migration.js?v=104','/style.css?v=104','/icon.png','/manifest.webmanifest'];
self.addEventListener('install',ev=>ev.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(files.map(path=>new Request(path,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',ev=>ev.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(k=>k.startsWith('shiji-')&&k!==CACHE).map(k=>caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',ev=>{
  const req=ev.request,url=new URL(req.url);
  if(url.origin!==location.origin||req.method!=='GET')return;
  if(url.pathname==='/'&&req.mode==='navigate'){
    ev.respondWith((async()=>{
      try{
        const page=await fetch(req,{cache:'no-store'});
        if(page.status<500)return page;
      }catch{}
      return await caches.match('/',{cacheName:CACHE})||Response.error();
    })());
  }else if(files.includes(url.pathname+url.search)){
    ev.respondWith(caches.match(req,{cacheName:CACHE}).then(hit=>hit||fetch(req)));
  }
});
