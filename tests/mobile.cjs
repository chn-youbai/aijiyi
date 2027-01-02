const {server,db}=require('./local.cjs'),pw=require('playwright'), assert=require('node:assert/strict');
const active=[],errors=[];
async function phone(ios){
  const b=await (ios?pw.webkit:pw.chromium).launch(ios?{}:{executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
  active.push(b);
  const c=await b.newContext({...pw.devices[ios?'iPhone 13':'Pixel 7'],acceptDownloads:true});
  const p=await c.newPage();p.setDefaultTimeout(6500);
  p.on('pageerror',e=>{console.log('page error',e);errors.push(e)});
  p.on('dialog',d=>d.accept());
  await p.goto(base);await ready(p);
  if(ios)await p.screenshot({path:require('node:os').tmpdir()+'/shiji-ios.png'});
  return p;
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
  assert.equal((await fetch(base+'/api/header')).status,200);
  const a=await phone(true),b=await phone(false);
  console.log('iOS engine created');
  await add(a,'示例：对话偏好','秘密内容 A <b>原文</b>\n回答时先列出行动建议。');
  assert.equal(db.prepare('SELECT count(*) c FROM vault').get().c,2);
  await sync(b);assert.equal(await b.locator('.entry').count(),1);
  await b.screenshot({path:require('node:os').tmpdir()+'/shiji-android.png'});
  await b.fill('#query','没有匹配');assert.equal(await b.locator('.entry').count(),0);
  await b.fill('#query','秘密');assert.equal(await b.locator('.entry').count(),1);
  await b.click('#carry');await b.check('.choice input');assert.match(await b.inputValue('#preview'),/秘密内容 A/);await b.click('#grant');await b.waitForSelector('#panel',{state:'hidden'});
  const lookup=async term=>(await require('node:util').promisify(require('node:child_process').execFile)(process.execPath,['read.mjs',term],{env:{...process.env,SHIJI_TEST_ORIGIN:base}})).stdout;
  assert.match(await lookup('秘密'),/秘密内容 A/);
  assert.equal(JSON.parse(await lookup('not-found')).results.length,0);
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
  await b.click('#settings');const done=b.waitForEvent('download');await b.click('#download');
  const file=await (await done).path();
  await b.click('#close');
  await a.locator('.entry').first().click();await a.click('#remove');await ready(a);await sync(b);
  assert.equal(await b.locator('.entry').count(),10);
  await b.click('#settings');const pick=b.waitForEvent('filechooser');await b.click('#restore');await (await pick).setFiles(file);
  await b.waitForSelector('#panel',{state:'hidden'});await ready(b);
  assert.equal(await b.locator('.entry').count(),11);
  console.log('Pagination, deletion, backup export and merge OK');
  await b.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  await b.reload();await ready(b);
  await b.context().setOffline(true);await b.reload();await ready(b);
  await add(b,'离线保存','秘密内容 offline');await b.context().setOffline(false);await sync(b);await sync(a);
  assert.equal(await a.locator('.entry').count(),12);
  await new Promise((ok,fail)=>{const child=require("node:child_process").execFile(process.execPath,["send.mjs","测试投递"],{env:{...process.env,SHIJI_URL:base,SHIJI_SEND_TOKEN:""}},e=>e?fail(e):ok());child.stdin.end("秘密投递文字")});
  await sync(b);assert.match(await b.locator("#list").innerText(),/秘密投递文字/);console.log("Delivery passed");
  assert.deepEqual(errors,[]);console.log('Offline, open sync and reconnect OK');
})().catch(async e=>{
  console.error(e);
  for(const b of active)for(const p of b.contexts().flatMap(c=>c.pages()))console.log(await p.locator('body').innerText({timeout:1000}).catch(()=>''));process.exitCode=1
}).finally(async()=>{await Promise.all(active.map(b=>b.close()));server.close()});
