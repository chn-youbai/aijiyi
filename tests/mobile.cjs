const {server,db}=require('./local.cjs'),pw=require('playwright'), assert=require('node:assert/strict');
const active=[],errors=[];
async function phone(ios){
  const b=await (ios?pw.webkit:pw.chromium).launch(ios?{}:{executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
  active.push(b);
  const c=await b.newContext({...pw.devices[ios?'iPhone 13':'Pixel 7'],acceptDownloads:true});
  const p=await c.newPage();p.setDefaultTimeout(6500);
  p.on('pageerror',e=>{console.log('page error',e);errors.push(e)});
  p.on('dialog',d=>d.accept());
  p.on('request',r=>{if(r.postData()?.includes('秘密')||r.postData()?.includes('this is test'))errors.push('plaintext in request')});
  await p.goto(base);await p.waitForSelector('#code');
  if(ios)await p.screenshot({path:require('node:os').tmpdir()+'/shiji-ios.png'});
  return p;
}
const pass='this is test passphrase 3488';
async function pair(p,first,code='a'.repeat(48)){
  await p.fill('#code',code);await p.click('#connect');
  await p.fill('#pass',pass);if(first)await p.fill('#confirmPass',pass);
  await p.click('#enter');await ready(p);
}
const ready=p=>p.waitForFunction(()=>!document.querySelector('#home').hidden&&!busy);
async function add(p,title,text){
  await p.click('#add');await p.fill('#name',title);await p.fill('#body',text);await p.click('#save');
  await p.waitForSelector('#panel',{state:'hidden'});await ready(p);
}
async function sync(p){await p.click('#sync');await ready(p)}
let base;
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
  assert.equal((await fetch(base+'/api/header')).status,401);
  assert.equal((await fetch(base+'/api/pull',{headers:{Authorization:'Bearer '+'b'.repeat(48)}})).status,401);
  const a=await phone(true),b=await phone(false);
  await pair(a,true);console.log('iOS engine created');
  await add(a,'示例：对话偏好','秘密内容 A <b>原文</b>\n回答时先列出行动建议。');
  assert.equal(db.prepare('SELECT count(*) c FROM vault').get().c,2);
  const {provision}=await import('../setup-login.mjs');
  const {pub}=JSON.parse(db.prepare("SELECT box FROM delivery WHERE id='keys'").get().box);
  Object.assign(require('./local.cjs').env,provision(pub,'a'.repeat(48),'123456'));
  for(const ios of [true,false]){
    const extra=await phone(ios);await pair(extra,false,'123456');assert.equal(await extra.locator('.entry').count(),1);
    await extra.click('#lock');await extra.waitForSelector('#switchUnlock');
    await extra.fill('#pass','123450');await extra.click('#enter');
    await extra.waitForFunction(()=>state.quick.failures===1);
    assert.equal(await extra.isVisible('#home'),false);
    await extra.fill('#pass','123456');await extra.click('#enter');await ready(extra);
    assert.equal(await extra.evaluate(()=>state.quick.failures===0&&!state.quick.deviceKey.extractable&&!('quick' in backupData())),true);
    await extra.click('#settings');await extra.click('#disableQuick');await extra.waitForFunction(()=>!state.quick);
    await extra.click('#close');await extra.click('#lock');await extra.waitForSelector('#pass');
    await extra.check('#trust');await extra.fill('#localPin','012345');await extra.fill('#pass',pass);
    await extra.click('#enter');await ready(extra);
    await extra.click('#lock');await extra.waitForSelector('#switchUnlock');
    await extra.fill('#pass','012345');await extra.click('#enter');await ready(extra);
    await extra.close();
  }
  console.log('Persistent code verified twice');
  await a.click('#settings');await a.click('#makePin');await a.waitForSelector('#digits');
  const pin=await a.innerText('#digits');assert.match(pin,/^\d{6}$/);
  await a.click('#makePin');await a.click('#close');
  await b.click('#codeShow');assert.equal(await b.getAttribute('#code','type'),'text');await b.click('#codeShow');
  await pair(b,false,pin);
  assert.equal((await fetch(base+'/api/pair-use',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin})})).status,401);
  console.log('PIN paired, reuse rejected');assert.equal(await b.locator('.entry').count(),1);
  await b.screenshot({path:require('node:os').tmpdir()+'/shiji-android.png'});
  await b.fill('#query','没有匹配');assert.equal(await b.locator('.entry').count(),0);
  await b.fill('#query','秘密');assert.equal(await b.locator('.entry').count(),1);
  await b.click('#carry');await b.check('.choice input');assert.match(await b.inputValue('#preview'),/秘密内容 A/);await b.click('#grant');await b.waitForSelector('#panel',{state:'hidden'});
  const lookup=async term=>(await require('node:util').promisify(require('node:child_process').execFile)(process.execPath,['read.mjs',term],{env:{...process.env,SHIJI_TEST_ORIGIN:base}})).stdout;
  assert.match(await lookup('秘密'),/秘密内容 A/);
  assert.equal(JSON.parse(await lookup('not-found')).results.length,0);
  for(const x of ['a','b'])assert.equal((await fetch(base+'/api/recall',{headers:{Authorization:'Bearer '+x.repeat(48)}})).status,401);
  const saved=db.prepare('select box from ai_share').get().box;
  assert(!saved.includes('秘密'));
  await b.click('#settings');await b.click('#revoke');await b.waitForFunction(()=>document.querySelector('#grantStatus').textContent.includes('未授权'));await b.click('#close');
  assert.match(await lookup(''),/无有效授权/);
  db.prepare('INSERT INTO ai_share VALUES(1,1,?)').run(saved);
  assert.match(await lookup(''),/无有效授权/);console.log('Grant search, expiry and revoke passed');
  console.log('Sync, search, selection OK');
  await a.click('.entry');await a.fill('#body','秘密内容 iPhone 版本');
  await b.click('.entry');await b.fill('#body','秘密内容 安卓版本');await b.click('#save');await ready(b);
  await a.click('#save');await ready(a);
  assert.equal(await a.locator('.entry').count(),2);await sync(b);assert.equal(await b.locator('.entry').count(),2);
  console.log('Concurrent edits retained');
  await b.click('#settings');await b.uncheck('#auto');await ready(b);await b.click('#close');
  for(let i=0;i<9;i++)await add(b,'第 '+i+' 条','秘密内容 '+i);
  await sync(b);await sync(a);assert.equal(await a.locator('.entry').count(),11);
  assert(!JSON.stringify(db.prepare('SELECT * FROM vault').all()).includes('秘密'));
  assert(!JSON.stringify(await a.evaluate(()=>load())).includes('秘密'));
  await b.click('#settings');const done=b.waitForEvent('download');await b.click('#download');
  const file=await (await done).path();
  assert(!require('node:fs').readFileSync(file,'utf8').includes('秘密'));
  const reader=await b.context().newPage();
  await reader.goto(base+'/reader.html');await b.context().setOffline(true);
  await reader.setInputFiles('#file',file);await reader.fill('#pass',pass);await reader.click('#go');
  await reader.waitForSelector('article',{timeout:5000});
  assert.equal(await reader.locator('article').count(),11);await reader.close();await b.context().setOffline(false);
  console.log('Standalone reader verified');
  await b.click('#close');
  await a.locator('.entry').first().click();await a.click('#remove');await ready(a);await sync(b);
  assert.equal(await b.locator('.entry').count(),10);
  await b.click('#settings');const pick=b.waitForEvent('filechooser');await b.click('#restore');await (await pick).setFiles(file);
  await b.fill('#oldPass',pass);await b.click('#merge');await b.waitForSelector('#panel',{state:'hidden'});await ready(b);
  assert.equal(await b.locator('.entry').count(),11);
  console.log('Pagination, deletion, encrypted export and merge OK');
  await b.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  await b.reload();await b.waitForSelector('#pass');
  await b.context().setOffline(true);await b.reload();await b.waitForSelector('#pass');
  await b.fill('#pass','bad');await b.click('#enter');await b.waitForSelector('#toast');assert.match(await b.textContent('#toast'),/不正确/);
  await b.fill('#pass',pass);await b.click('#enter');await ready(b);
  await add(b,'离线保存','秘密内容 offline');await b.context().setOffline(false);await sync(b);await sync(a);
  assert.equal(await a.locator('.entry').count(),12);
  await a.click('#lock');await a.waitForSelector('#pass');
  assert.equal(await a.inputValue('#pass'),'');
  const folder=require("node:fs").mkdtempSync(require("node:os").tmpdir()+"/delivery-");const code=folder+"/test";require("node:fs").writeFileSync(code,"b".repeat(48));
  await new Promise((ok,fail)=>{const child=require("node:child_process").execFile(process.execPath,["send.mjs","测试投递"],{env:{...process.env,SHIJI_URL:base,SHIJI_CODE_FILE:code}},e=>e?fail(e):ok());child.stdin.end("秘密投递文字")});
  await sync(b);assert.match(await b.locator("#list").innerText(),/秘密投递文字/);assert.equal(db.prepare("SELECT count(*) n FROM delivery").get().n,1);console.log("Delivery passed");
  assert.deepEqual(errors,[]);console.log('Offline, wrong password, lock and reconnect OK');
})().catch(async e=>{
  console.error(e);
  for(const b of active)for(const p of b.contexts().flatMap(c=>c.pages()))console.log(await p.locator('body').innerText({timeout:1000}).catch(()=>''));process.exitCode=1
}).finally(async()=>{await Promise.all(active.map(b=>b.close()));server.close()});
