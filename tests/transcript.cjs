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
 async function generated(button,format){
   await p.selectOption('#gemFormat',format);
   const wait=p.waitForEvent('download');await p.click(button);const download=await wait;
   if(button==='#gemSample'&&process.env.SAMPLE_DIR)await download.saveAs(process.env.SAMPLE_DIR+'/'+format+'-test.zip');
   const raw=require('node:child_process').execFileSync('python3',['-c',`import sys,zipfile,json
z=zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
assert all(i.compress_type==8 and not i.flag_bits&8 and not i.extra for i in z.infolist())
if 'export_manifest.json' in z.namelist():
 manifest=json.loads(z.read('export_manifest.json'))
 assert {f['path']:f['size_bytes'] for f in manifest['export_files']}=={i.filename:i.file_size for i in z.infolist() if i.filename!='export_manifest.json'}
 assert json.loads(z.read('user.json'))=={} and json.loads(z.read('user_settings.json'))==[]
 assert b'<script' not in z.read('index.html')
else: assert set(z.namelist())=={'users.json','projects.json','conversations.json'}
print(z.read('conversations.json').decode())`,await download.path()]);
   const data=JSON.parse(raw);assert.equal(data.length,1);
   const c=data[0];
   if(format==='claude')return c.chat_messages.map(m=>[m.sender==='human'?'user':m.sender,m.text]);
   const turns=[];let n=c.mapping[c.current_node];
   while(n.message){
     turns.unshift([n.message.author.role,n.message.content.parts[0]]);
     const prev=c.mapping[n.parent];assert(prev&&prev.id===n.parent);n=prev;
     assert(turns.length<=messages.length);
   }
   return turns;
 }
 for(const format of ['chatgpt','claude']){
   assert.deepEqual(await generated('#gemBuild',format),messages.map(m=>[m.role,m.text]));
   const sample=await generated('#gemSample',format);
   assert.equal(sample.length,2);assert(!JSON.stringify(sample).includes('你好'));
 }
 await p.click('#gemLocal');await p.check('#gemChoices input');
 assert.deepEqual(await generated('#gemBuild','chatgpt'),messages.map(m=>[m.role,m.text]));
 console.log('Both Gemini ZIP formats, sample isolation and local grouping verified');
 for(const target of ['claude','perplexity','business','chatgpt']){
   await p.selectOption('#targetAI',target);
   const event=p.waitForEvent('download');await p.click('#gemBuild');const file=await event;
   const json=require('node:child_process').execFileSync('python3',['-c',`import sys,json,zipfile
z=zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
target=sys.argv[2]
if target=='chatgpt':
 assert z.namelist()==['conversations.json']
 print(json.dumps([n['message']['content']['parts'][0] for n in json.loads(z.read('conversations.json'))[0]['mapping'].values() if n['message']]))
else:
 prefix='shiji-context/' if target!='perplexity' else ''
 assert z.namelist()==[prefix+'SKILL.md',prefix+'references/history.json']
 guide=z.read(prefix+'SKILL.md').decode()
 assert guide.startswith('---\\nname: shiji-context\\ndescription: ') and '你好' not in guide
 print(json.dumps([m['text'] for m in json.loads(z.read(prefix+'references/history.json'))[0]['messages']]))`,await file.path(),target]);
   assert.deepEqual(JSON.parse(json),messages.map(m=>m.text));
 }
 const direct=p.waitForEvent('download');await p.click('#directJSON');const exported=await direct;
 assert.equal(exported.suggestedFilename(),'conversations.json');
 await p.setInputFiles('#gemFile',{name:'conversations.json',mimeType:'application/json',buffer:fs.readFileSync(await exported.path())});
 await p.waitForSelector('#gemChoices input');await p.check('#gemChoices input');
 for(const m of messages)assert((await p.inputValue('#gemText')).includes(m.text));
 await p.selectOption('#targetAI','generic');
 const generic=p.waitForEvent('download');await p.click('#gemBuild');
 const txt=require('node:child_process').execFileSync('python3',['-c',`import sys,zipfile
z=zipfile.ZipFile(sys.argv[1])
assert z.namelist()==['conversation-0001.txt']
print(z.read(z.namelist()[0]).decode())`,await (await generic).path()]).toString();
 for(const m of messages)assert(txt.includes(m.text));
 console.log('Claude, Perplexity, ChatGPT, Business, TXT and direct JSON reimport passed');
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
