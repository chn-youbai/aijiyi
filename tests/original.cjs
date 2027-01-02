const {server}=require('./local.cjs'),pw=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const temp=fs.mkdtempSync(require('node:os').tmpdir()+'/shiji-roundtrip-');
const run=(code,...args)=>require('node:child_process').execFileSync('python3',['-c',code,...args],{cwd:temp});
run(`import json,zipfile
with zipfile.ZipFile('fixture.zip','w') as z:
 for i in range(2):
  z.writestr(f'conversations-{i:03}.json',json.dumps([{'id':str(i),'title':'case','is_do_not_remember':bool(i),'mapping':{'a':{'parent':None},'b':{'parent':'a'},'c':{'parent':'a'}}}]))
 z.writestr('file.dat',bytes(830000))`);
const file=process.argv[2]||temp+'/fixture.zip';
let b;
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 b=await pw.chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
 const p=await b.newPage({...pw.devices['Pixel 7'],acceptDownloads:true,serviceWorkers:'block'});
 p.setDefaultTimeout(15000);p.on('dialog',d=>d.accept());
 await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
 await p.goto(base);await p.fill('#code','a'.repeat(48));await p.click('#connect');
 for(const id of ['pass','confirmPass'])await p.fill('#'+id,'example passphrase 2026');
 await p.uncheck('#initialAuto');await p.click('#enter');await p.waitForSelector('#home');
 async function save(){
   await p.waitForSelector('#review');
   assert(!await p.isChecked('#reviewCards input'));await p.check('#reviewCards input');
   await p.click('#commitImports');await p.waitForSelector('#panel',{state:'hidden'});
   assert.equal(await p.locator('.entry').count(),0);
   await p.click('#migrate');await p.click('#tabOut');
 }
 async function download(selector,name){
   const event=p.waitForEvent('download');await p.click(selector);await (await event).saveAs(temp+'/'+name);
 }
 await p.click('#migrate');await p.setInputFiles('#originalFile',file);await save();
 const buttons='#originalList button';
 await download(buttons+' >> nth=0','copy.zip');
 assert(fs.readFileSync(file).equals(fs.readFileSync(temp+'/copy.zip')));
 await p.locator(buttons).nth(1).click();await p.click('#allHandoff');
 await download('#toJSON','copy.json');
 run(`import json,zipfile,re,sys
z=zipfile.ZipFile(sys.argv[1])
allrows=[c for n in z.namelist() if re.search('conversations([-_][0-9]+)?[.]json$',n) and 'sectioned' not in n for c in json.loads(z.read(n))]
assert json.load(open('copy.json'))==[c for c in allrows if not c.get('is_do_not_remember')]`,file);
 console.log('Original ZIP and selected JSON verified');
 await download('#secureZip','secure.zip');
 await p.locator(buttons).nth(2).click();await p.waitForSelector(buttons,{state:'detached'});
 await p.click('#tabIn');await p.setInputFiles('#sourceFile',temp+'/secure.zip');
 await p.fill('#zipPassword','example passphrase 2026');await p.click('#openArchive');await save();
 await download(buttons+' >> nth=0','restored.zip');
 assert(fs.readFileSync(file).equals(fs.readFileSync(temp+'/restored.zip')));
 console.log('Encrypted roundtrip verified');
})().catch(e=>{console.error(e.message.slice(0,220));process.exitCode=1}).finally(async()=>{
 if(b)await b.close();server.close();fs.rmSync(temp,{recursive:true,force:true});
});
