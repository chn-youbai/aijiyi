import {readFileSync} from 'node:fs';
import {existsSync} from 'node:fs';
const sibling=new URL('./send-code.txt',import.meta.url);
const file=process.env.SHIJI_CODE_FILE||(existsSync(sibling)?sibling:new URL('../send-code.txt',import.meta.url));
const token=(process.env.SHIJI_SEND_TOKEN||(existsSync(file)?readFileSync(file,'utf8'):'')).trim().replace(/^Bearer +/i,'').trim();
if(!/^[0-9a-f]{48}$/.test(token)){console.error('请将 48 位 AI 投递码存入 SHIJI_SEND_TOKEN 或 send-code.txt。');process.exit(1)}
const call=async(path,data)=>{
  const res=await fetch((process.env.SHIJI_URL||'https://shiji-ea0cd6cd.cenjing.workers.dev')+'/api/'+path,{
    method:data?'POST':'GET',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:data&&JSON.stringify(data)
  });
  if(res.status===401)throw Error('401 /api/'+path+'：请确认使用 send-code.txt 的 AI 投递码，检查 SHIJI_SEND_TOKEN 是否覆盖了文件。设备码、六位码和读取凭据均不可用。');
  if(res.status===409)throw Error('收件队列可能已满，请先在拾记同步。');
  if(!res.ok)throw Error('投递失败 /api/'+path+' '+res.status);
  return res.json();
};
const {pub}=await call('public-key');
if(!pub){console.log('请先在拾记解锁并立即同步一次');process.exit(2)}
if(process.argv.includes('--check')){console.log('投递就绪');process.exit(0)}
const text=readFileSync(0,'utf8'),title=process.argv[2]||'对话记录';
if(!text.trim()||Buffer.byteLength(text)>440000)throw Error('请选择非空且小于 440 KB 的内容');
const s=crypto.subtle,id=crypto.randomUUID(),iv=crypto.getRandomValues(new Uint8Array(12));
const key=await s.generateKey({name:'AES-GCM',length:256},true,['encrypt']);
const pk=await s.importKey('jwk',pub,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
const wrapped=Buffer.from(await s.encrypt({name:'RSA-OAEP'},pk,await s.exportKey('raw',key))).toString('base64');
const cipher=await s.encrypt({name:'AES-GCM',iv,additionalData:Buffer.from('shiji/v1/send/'+id)},key,Buffer.from(JSON.stringify({title,text})));
const body=Buffer.concat([iv,Buffer.from(cipher)]).toString('base64');
console.log(await call('send',{id,box:JSON.stringify({wrapped,body})}));
