const {server}=require('./local.cjs'),pw=require('playwright'),assert=require('node:assert/strict');
let b;
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 b=await pw.chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const p=await b.newPage({...pw.devices['Pixel 7'],acceptDownloads:true});p.setDefaultTimeout(7500);
 p.on('dialog',d=>d.accept());p.on('pageerror',e=>console.error(e));
 await p.goto(base);await p.fill('#code','a'.repeat(48));await p.click('#connect');
 for(const id of ['pass','confirmPass'])await p.fill('#'+id,'example passphrase 2026');
 await p.click('#enter');await p.waitForFunction(()=>!busy&&!document.querySelector('#home').hidden);
 const messages=Array.from({length:13},(_,i)=>({id:'m'+i,sequence:i+1,role:i%2?'assistant':'user',text:'  你好\n<code>&😀 '+i+'  ',timestamp:'2026-01-01T12:34:56Z'})).filter(x=>x.sequence!==3);
 const send=()=>new Promise((ok,fail)=>{
  const c=require('node:child_process').execFile(process.execPath,['send.mjs','--transcript'],{env:{...process.env,SHIJI_URL:base,SHIJI_SEND_TOKEN:'b'.repeat(48)}},(e,out)=>e?fail(e):ok(out));
  c.stdin.end(JSON.stringify({conversation_id:'abc',title:'对话',messages}));
 });
 const fs=require('node:fs'),outbox=fs.mkdtempSync(require('node:os').tmpdir()+'/shiji-spool-');
 fs.writeFileSync(outbox+'/test.ready.json',JSON.stringify({conversation_id:'abc',title:'对话',messages}));
 const watch=()=>require('node:util').promisify(require('node:child_process').execFile)(process.execPath,['dot-watch.mjs','--once'],{env:{...process.env,SHIJI_URL:base,SHIJI_SEND_TOKEN:'b'.repeat(48),SHIJI_OUTBOX:outbox}});
 assert.match((await watch()).stdout,/12/);assert.equal((await watch()).stdout,'');
 assert.match(await send(),/duplicate/);
 await p.click('#migrate');await p.click('#tabOut');await p.click('#checkChats');await p.waitForSelector('#downloadChats');
 assert.match(await p.innerText('#coverage'),/12 条原文/);
 assert(await p.isDisabled('#toJSON'));
 await p.click('#allHandoff');assert.match(await p.innerText('#handoffCount'),/12 条原文/);
 for(const name of ['toJSON','toText']){
   const event=p.waitForEvent('download');await p.click('#'+name);const download=await event;
   const raw=fs.readFileSync(await download.path(),'utf8');
   if(name==='toJSON'){
     assert.equal(download.suggestedFilename(),'conversations.json');
     const map=JSON.parse(raw)[0].mapping;
     assert.deepEqual(Object.values(map).slice(1).map(n=>n.message.content.parts[0]),messages.map(m=>m.text));
   }else for(const m of messages)assert(raw.includes(m.text));
 }
 console.log('Direct JSON and TXT verified');
 const dl=p.waitForEvent('download');await p.click('#downloadChats');
 const path=await (await dl).path();
 await p.click('#gemStart');await p.setInputFiles('#gemFile',path);
 await p.waitForSelector('#gemResults');await p.check('#gemChoices input');
 const extracted=await p.inputValue('#gemText');
 for(const m of messages)assert(extracted.includes(m.text));
 console.log('Gemini local reader preserved all turns');
 const result=require('node:child_process').execFileSync('python3',['-c',`import sys,zipfile,json
z=zipfile.ZipFile(sys.argv[1])
r=json.loads(z.read('coverage.json'))
assert r['details'][0]['missing_sequences']==[[3,3]]
assert len(json.loads(z.read('conversations.json'))[0]['mapping'])==13
assert b'&lt;code&gt;' in z.read('chat.html')
assert json.loads(z.read("export_manifest.json"))["version"]==1 and z.read("index.html")==z.read("chat.html")
assert "m0" in json.loads(z.read("conversations.json"))[0]["mapping"]
print(z.read('shiji-originals.json').decode())`,path]);
 const actual=JSON.parse(result)[0].messages;
 messages.forEach((m,i)=>{for(const k of Object.keys(m))assert.equal(actual[i][k],m[k])});
 console.log('12 messages matched exactly, replay deduped, gap detected, inbox drained across pages');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(b)await b.close();server.close()});
