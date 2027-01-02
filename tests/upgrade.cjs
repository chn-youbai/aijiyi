const {server}=require('./local.cjs'),http=require('node:http'),pw=require('playwright'),assert=require('node:assert/strict');
let old=true,b;
// Mimic the installed V7 cache-first shell, keeping a tab open during upgrade.
const oldSW=`self.oninstall=e=>e.waitUntil(caches.open('shiji-7').then(c=>c.addAll(['/','/app.js','/migration.js','/style.css'])));
self.onfetch=e=>e.respondWith(caches.match(e.request).then(hit=>hit||fetch(e.request)))`;
const host=http.createServer((req,res)=>{
 if(old){
  res.setHeader('Content-Type',req.url.endsWith('.js')?'application/javascript':'text/html');
  return res.end(req.url==='/sw.js'?oldSW:'old');
 }
 server.emit('request',req,res);
});
(async()=>{
 await new Promise(r=>host.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+host.address().port;
 b=await pw.chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
 const ctx=await b.newContext(pw.devices['Pixel 7']),first=await ctx.newPage();
 await first.goto(url);await first.evaluate(async()=>{await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready});
 old=false;
 const p=await ctx.newPage();p.setDefaultTimeout(12000);await p.goto(url);
 assert.equal(await p.innerText('body'),'old');
 await p.goto(url+'/?open=zip&v=97');
 await p.waitForSelector('#code');
 await p.evaluate(async()=>{await commit({head:btoa('{"format":"shiji-open-v1","v":10}'),items:[{id:'v10-demo'}],cursor:9})});
 await p.reload();
 await p.waitForSelector('#code');
 assert.match(await p.innerText('#intro'),/单独加密/);
 await p.fill('#code','a'.repeat(48));await p.click('#connect');
 for(const id of ['pass','confirmPass'])await p.fill('#'+id,'example passphrase 2026');
 await p.uncheck('#initialAuto');await p.click('#enter');await p.waitForSelector('#targetAI');
 assert.deepEqual(await p.evaluate(async()=>{
   const snapshot=await new Promise(resolve=>{
     const r=db.transaction('data').objectStore('data').get('v10-cache-'+state.stamp);
     r.onsuccess=()=>resolve(r.result);
   });
   return [(await unseal(key,'v10-cache',snapshot.box)).items[0].id,state.items.length];
 }),['v10-demo',0]);
 await p.waitForFunction(async()=>!(await caches.keys()).includes('shiji-7'));
 await ctx.setOffline(true);await p.goto(url);await p.fill('#pass','example passphrase 2026');await p.click('#enter');
 await p.click('#quickZip');await p.waitForSelector('#targetAI');
 console.log('Old cache bypass, direct ZIP launch, offline unlock and updated home button passed');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(b)await b.close();host.close()});
