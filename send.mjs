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
const input=readFileSync(0,'utf8'),s=crypto.subtle;
const pk=await s.importKey('jwk',pub,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
async function send(payload,id=crypto.randomUUID()){
  const serialized=JSON.stringify(payload);
  if(Buffer.byteLength(serialized)>460000)throw Error('单条消息超过 460 KB，未发送，请保留源文件');
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await s.generateKey({name:'AES-GCM',length:256},true,['encrypt']);
  const wrapped=Buffer.from(await s.encrypt({name:'RSA-OAEP'},pk,await s.exportKey('raw',key))).toString('base64');
  const cipher=await s.encrypt({name:'AES-GCM',iv,additionalData:Buffer.from('shiji/v1/send/'+id)},key,Buffer.from(serialized));
  const body=Buffer.concat([iv,Buffer.from(cipher)]).toString('base64');
  const result=await call('send',{id,box:JSON.stringify({wrapped,body})});
  if(!result.ok||result.id!==id)throw Error('未确认收件，请重试');
  console.log(JSON.stringify(result));
}
if(process.argv[2]==='--transcript'){
  let session;
  try{session=JSON.parse(input)}catch{throw Error('输入须为会话 JSON')}
  const {conversation_id,title,messages}=session||{};
  const label=v=>typeof v==='string'&&v.trim()&&v.length<=512;
  if(!label(conversation_id)||!label(title)||!Array.isArray(messages)||!messages.length)throw Error('需要 conversation_id、title、messages');
  for(const [index,m] of messages.entries()){
    if(!label(m?.id)||!Number.isSafeInteger(m.sequence)||m.sequence<1||
      !['user','assistant'].includes(m.role)||typeof m.text!=='string'||
      (m.parent_id!=null&&!label(m.parent_id))||
      (m.timestamp!=null&&(typeof m.timestamp!=='string'||!Number.isFinite(Date.parse(m.timestamp))))||
      (m.model!=null&&!label(m.model))||
      (m.attachments!=null&&(!Array.isArray(m.attachments)||!m.attachments.every(label)))||
      (!m.text.length&&!m.attachments?.length))throw Error('第 '+(index+1)+' 条源消息字段无效，未发送');
  }
  const {createHmac}=await import('node:crypto');
  for(const m of messages){
    const turn={conversation_id,title,id:m.id,sequence:m.sequence,role:m.role,parent_id:m.parent_id??null,
      timestamp:m.timestamp??null,model:m.model??null,attachments:m.attachments??[]};
    const shortTitle=title.slice(0,120);
    const payload={title:(typeof shortTitle.toWellFormed==='function'?shortTitle.toWellFormed():shortTitle)+' · '+m.sequence+' · '+(m.role==='user'?'我':'AI'),text:m.text,turn};
    const h=createHmac('sha256',token).update(JSON.stringify(payload)).digest('hex');
    const id=[h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20,32)].join('-');
    await send(payload,id);
  }
}else{
  if(!input.trim()||Buffer.byteLength(input)>440000)throw Error('请选择非空且小于 440 KB 的内容');
  await send({title:process.argv[2]||'对话记录',text:input});
}
