const CACHE='shiji-8-1';
self.addEventListener('install',ev=>ev.waitUntil(caches.open(CACHE).then(c=>c.addAll(['/','/app.js','/zip-core.js','/migration.js','/style.css','/icon.png','/manifest.webmanifest']))));
self.addEventListener('activate',ev=>ev.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('shiji-')&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener('fetch',ev=>{
  const url=new URL(ev.request.url);
  if(url.origin!==location.origin||url.pathname.startsWith('/api/')||ev.request.method!=='GET')return;
  ev.respondWith(caches.match(ev.request).then(r=>r||fetch(ev.request)));
});
