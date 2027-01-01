const {server}=require('./local.cjs'),pw=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const temp=fs.mkdtempSync(require('node:os').tmpdir()+'/shiji-zip-');
const run=(...args)=>require('node:child_process').execFileSync('python3',['-c',...args],{cwd:temp});
run(`import json,zipfile
with zipfile.ZipFile('fixture.zip','w',zipfile.ZIP_DEFLATED) as z:
 def put(name,obj): z.writestr(name,json.dumps(obj))
 put('ChatGPT/conversations-001.json',[{'title':'ChatGPT','current_node':'a','mapping':{'u':{'message':{'author':{'role':'user'},'content':{'parts':['question']}}},'a':{'parent':'u','message':{'author':{'role':'assistant'},'content':{'parts':['safe answer']}}},'z':{'message':{'author':{'role':'assistant'},'content':{'parts':['excluded']}}}}}])
 put('Claude/conversations.json',[{'name':'Claude','chat_messages':[{'sender':'human','text':'hi'},{'sender':'assistant','content':[{'text':'hello'}]}]}])
 put('Takeout/My Activity/Gemini Apps/MyActivity.json',[{'header':'Gemini Apps','title':'Prompted my question','safeHtmlItem':[{'html':'<p>Gemini answer</p><img src="https://invalid.example/test">'}]}])
 z.writestr('assets/file.bin',b'wrong')
open('MyActivity.html','w').write('<div class="outer-cell"><div class="header-cell">Gemini Apps</div><div class="content-cell">old question<br>answer<script>alert(1)</script></div></div>')
`);
let b,base;const pass='correct password phrase',errors=[];
async function open(ios){
 b=await (ios?pw.webkit:pw.chromium).launch(ios?{}:{executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
 const p=await b.newPage({...pw.devices[ios?'iPhone 13':'Pixel 7'],acceptDownloads:true});p.setDefaultTimeout(5000);
 p.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('blob:'))errors.push(r.url())});
 p.on('pageerror',e=>{errors.push(e);console.error(e)});p.on('dialog',d=>d.accept());
 await p.goto(base);await p.fill('#code','a'.repeat(48));await p.click('#connect');
 await p.fill('#pass',pass);if(!ios)await p.fill('#confirmPass',pass);await p.uncheck('#initialAuto');await p.click('#enter');await p.waitForSelector('#home');
 return p;
}
async function load(p,name){
 await p.click('#migrate');await p.setInputFiles('#sourceFile',temp+'/'+name);
}
async function save(p,n){
 await p.click('#commitImports');await p.waitForSelector('#panel',{state:'hidden'});
 assert.equal(await p.locator('.entry').count(),n);
}
async function download(p,button,name){
 const event=p.waitForEvent('download');await p.click(button);await (await event).saveAs(temp+'/'+name);
}
let p;
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 p=await open(false);await load(p,'fixture.zip');await p.waitForSelector('#review');
 assert.equal(await p.locator('#reviewCards article').count(),3);assert.match(await p.innerText('#reviewCards'),/Gemini answer/);assert.doesNotMatch(await p.innerText('#reviewCards'),/excluded/);
 await save(p,3);await load(p,'fixture.zip');await p.waitForSelector('#review');assert.match(await p.innerText('#originNote'),/跳过 3/);await p.click('#close');
 await load(p,'MyActivity.html');await p.waitForSelector('#review');
 assert.match(await p.innerText('#reviewCards'),/old question/);assert.doesNotMatch(await p.innerText('#reviewCards'),/alert/);await p.click('#close');
 await p.click('#migrate');await p.fill('#pasted','[偏好] 简洁\n先给结论\n[项目] 拾记\n测试 ZIP');await p.click('#parsePaste');
 assert.equal(await p.locator('#reviewCards select').first().inputValue(),'偏好');await p.locator('#reviewCards input').last().uncheck();await save(p,4);
 await p.click('#migrate');await p.click('#tabOut');await download(p,'#secureZip','secure.zip');
 await p.click('#portableZip');await p.click('#selectImports');await download(p,'#commitImports','plain.zip');
 run(`import zipfile,json
a=zipfile.ZipFile('secure.zip')
assert b'safe answer' not in a.read('archive.shiji')
b=zipfile.ZipFile('plain.zip')
assert len(json.loads(b.read('memories.json'))['records'])==4 and b'safe answer' in b.read('conversations.md')
`);
 console.log('Deflate import, prompt, selection, dedup and both exports passed');
 await b.close();p=await open(true);
 await p.click('#migrate');await p.screenshot({path:temp+'/mobile.png'});console.log(temp);
 await p.setInputFiles('#sourceFile',temp+'/secure.zip');await p.fill('#zipPassword','bad');await p.click('#openArchive');await p.waitForSelector('#toast');assert.match(await p.innerText('#toast'),/口令/);
 await p.fill('#zipPassword',pass);await p.click('#openArchive');await p.waitForSelector('#review');await save(p,4);
 await p.click('#migrate');await p.click('#tabOut');await p.click('#gemStart');
 await p.setInputFiles('#gemFile',temp+'/plain.zip');await p.waitForSelector('#gemResults');
 assert.match(await p.innerText('#gemInfo'),/通用资料包/);
 assert.equal(await p.inputValue('#gemText'),'');
 await p.fill('#gemSearch','先给结论');await p.check('#gemChoices input');
// Also verify the optional one-thread migration.
 await download(p,'#gemMerge','merged.zip');
 run(`import json,zipfile
z=zipfile.ZipFile('merged.zip')
assert z.testzip() is None
c,=json.loads(z.read('conversations.json'))
assert len(c['mapping'])==3
a=c['mapping'][c['current_node']]
u=c['mapping'][a['parent']]
assert a['message']['author']['role']=='assistant' and '拾记自动生成' in str(a)
assert u['message']['author']['role']=='user' and '先给结论' in str(u)
assert 'safe answer' not in str(c)
assert a['message']['create_time']>=u['message']['create_time']>0`);
 await p.selectOption('#targetAI','claude');assert(!await p.isVisible('#gemMerge'));
 await p.selectOption('#targetAI','gemini');
 await download(p,'#gemBuild','converted.zip');
 run(`import json,zipfile
z=zipfile.ZipFile('converted.zip')
assert 'export_manifest.json' in z.namelist() and z.testzip() is None
c,=json.loads(z.read('conversations.json'))
assert c['title'].startswith('[拾记笔记]') and len(c['mapping'])==2
assert '先给结论' in str(c) and 'safe answer' not in str(c)
assert c['mapping'][c['current_node']]['message']['author']['role']=='user'`);
 assert.match(await p.inputValue('#gemText'),/先给结论/);
 await download(p,'#gemDownload','gem.txt');
 assert(!fs.readFileSync(temp+'/gem.txt','utf8').includes('safe answer'));
 await p.click('#close');assert.equal(await p.locator('.entry').count(),4);
 console.log('Gemini selection from portable ZIP isolated and verified');
 await load(p,'plain.zip');await p.waitForSelector('#review');assert.match(await p.innerText('#originNote'),/跳过 4/);await p.click('#close');
 await load(p,'fixture.zip');await p.waitForSelector('#review');assert.match(await p.innerText('#originNote'),/跳过 3/);
 assert.deepEqual(errors,[]); console.log('WebKit cross-device restore, password, privacy, both ZIP formats passed');
})().catch(async e=>{console.error(e);if(p)console.log((await p.locator('body').innerText({timeout:500}).catch(()=>'' )).slice(-430));process.exitCode=1}).finally(async()=>{if(b)await b.close();server.close()});
