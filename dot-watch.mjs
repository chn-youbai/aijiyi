// Monitor only a dedicated folder explicitly configured for authorized messages.
import {readdir,readFile,writeFile,stat,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
if(!process.env.SHIJI_OUTBOX)throw Error('请设置专用的 SHIJI_OUTBOX 目录');
const dir=resolve(process.env.SHIJI_OUTBOX),receipts=join(dir,'.shiji-receipts');
await mkdir(receipts,{recursive:true,mode:0o700});
const once=process.argv.includes('--once');
async function upload(data){
  return new Promise((resolve,reject)=>{
    const p=spawn(process.execPath,[...process.execArgv,fileURLToPath(new URL('send.mjs',import.meta.url)),'--transcript'],{stdio:['pipe','pipe','inherit'],timeout:120000});
    let out='';
    p.stdout.on('data',d=>out+=d);
    p.on('error',reject);
    p.on('close',code=>code===0?resolve(out):reject(Error('未确认整批投递，保留原文件等待重试')));
    p.stdin.on('error',()=>{});p.stdin.end(data);
  });
}
do{
  const entries=await readdir(dir,{withFileTypes:true});
  for(const e of entries){
    if(!e.isFile()||!e.name.endsWith('.ready.json'))continue;
    try{
      const path=join(dir,e.name);
      if((await stat(path)).size>16*1024*1024)throw Error('输入文件超过 16 MiB，请分批');
      const data=await readFile(path),id=createHash('sha256').update(data).digest('hex');
      const receipt=join(receipts,id+'.jsonl');
      try{await stat(receipt);continue}catch(err){if(err.code!=='ENOENT')throw err}
      const out=await upload(data);
      await writeFile(receipt,out,{mode:0o600,flag:'wx'});
      console.log('已入队',out.trim().split('\n').length,'条，批次',id.slice(0,10));
    }catch(err){console.error(err.message);if(once)process.exitCode=1}
  }
  if(!once)await sleep(30000);
}while(!once);
