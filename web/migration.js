'use strict';
(()=>{
const promptText='请根据本次可见的历史对话和你能调用的记忆，为我写一份可携带的个人档案。每个独立事项另起一行，使用「[偏好] 标题」「[项目] 标题」「[工具] 标题」或「[对话] 标题」作为小标题，正文放在下一行。个人资料、明确的长期要求和纠正归入偏好，进度、原因、下一步归入项目，工具只写名称和用途。没有信息的分类请跳过。区分原话和摘要，不要猜测，注明可见范围。省略密码、密钥、他人隐私和不允许带走的信息。只返回整理后的文本。';
const MB=1024*1024,MAX=64*MB,MAX_RECORDS=5000;
let batch=[],mode,encrypted,displayLimit,session=0;
function screen(out){
  $('tabIn').setAttribute('aria-pressed',!out);$('tabOut').setAttribute('aria-pressed',out);
  $('fromAI').hidden=out;$('toAI').hidden=!out;
}
function start(out=false){
  session++;batch=[];encrypted=null;
  screen(out);panel('migration','记忆迁移中心');
}
$('panel').addEventListener('close',()=>{
  session++;batch=[];encrypted=null;
  $('zipPassword').value=$('pasted').value=$('sourceFile').value='';
  $('reviewCards').replaceChildren();
});
handle('migrate',()=>start());
handle('returnMigrate',()=>start(mode==='export'));
handle('tabIn',()=>screen(false));handle('tabOut',()=>screen(true));
handle('askAI',async()=>{
  try{await navigator.clipboard.writeText(promptText);toast('已复制，请发给原对话中的 AI')}
  catch{$('promptFallback').hidden=false;$('promptFallback').value=promptText;$('promptFallback').select();toast('请长按选中文字复制')}
});
const fallback=node('textarea');fallback.id='promptFallback';fallback.readOnly=true;fallback.hidden=true;
$('askAI').parentNode.after(fallback);
function classify(s){
  if(/偏好|习惯|希望你|我喜欢|默认|回答风格|个人资料|自定义指令/.test(s))return '偏好';
  if(/项目|进度|下一步|待办|决定/.test(s))return '项目';
  if(/工具|插件|常用软件|账号清单/.test(s))return '工具';
  return '对话';
}
const str=s=>typeof s==='string'?s:'';
function date(t){
  const n=typeof t==='number'?(t<1e11?t*1000:t):Date.parse(t);
  return Number.isFinite(n)&&n>0&&n<8640000000000000?n:Date.now();
}
function add(target,text,title,space,time,kind='对话'){
  if(!str(text).trim())return;
  const name=(str(title).trim()||text.trim().split('\n')[0]).slice(0,160);
  const parts=[];
  if(enc.encode(JSON.stringify(text)).length>775000){
    let buf='';
    for(const ch of text){
      buf+=ch;
      if(buf.length>=100000){parts.push(buf);buf=''}
    }
    if(buf)parts.push(buf);
  }else parts.push(text);
  parts.forEach((part,i)=>{
    if(target.length>=MAX_RECORDS)problem('记录超过 5000 条，请分批导入');
    target.push({kind:kinds.includes(kind)?kind:'对话',title:name+(parts.length>1?' · '+(i+1)+'/'+parts.length:''),text:part,space:str(space).slice(0,80),time:date(time)});
  });
}
handle('parsePaste',()=>{
  const raw=$('pasted').value.trim();
  if(!raw)problem('请粘贴 AI 的回答');
  if(raw.length>2000000)problem('请分段粘贴');
  const rows=[],lines=raw.replace(/\r\n?/g,'\n').split('\n');
  let group,heading='',body=[];
  function flush(){
    const text=body.join('\n').trim()||heading;
    if(!group){
      for(const part of text.split(/\n\s*\n/))add(rows,part,'','AI 整理',null,classify(part.slice(0,100)));
    }else add(rows,text,heading,'AI 整理',null,group);
    body=[];
  }
  for(const line of lines){
    const m=line.match(/^\s*(?:#{1,5}\s*|[-*]\s+)?(?:\*\*)?[【\[]\s*(偏好|项目|工具|对话|个人资料|长期指令)\s*[】\]]\s*(.*)$/);
    if(!m){body.push(line);continue}
    flush();group=kinds.includes(m[1])?m[1]:'偏好';heading=m[2].replace(/\*\*/g,'').trim();
  }
  flush();review(rows,'粘贴的回答，请核对分类');
});
function parts(c){
  if(typeof c==='string')return c;
  if(Array.isArray(c))return c.map(v=>typeof v==='string'?v:str(v?.text)).filter(Boolean).join('\n');
  return str(c?.text)||parts(c?.parts||[]);
}
function message(role,content){
  if(!['user','human','assistant','model'].includes(role))return '';
  const text=parts(content);
  return text.trim()?(['user','human'].includes(role)?'我':'AI')+'\n'+text:'';
}
function chatGPT(o){
  const map=o.mapping,seen=new Set(),lines=[];
  let id=o.current_node;
  if(!Object.hasOwn(map,id)){
    let best=-Infinity;
    for(const [k,v] of Object.entries(map)){
      const stamp=Number(v?.message?.create_time)||0;
      if(!v?.children?.length&&stamp>=best){id=k;best=stamp}
    }
  }
  while(id&&Object.hasOwn(map,id)&&!seen.has(id)){
    seen.add(id);
    const n=map[id],m=n?.message;
    if(m&&!m.metadata?.is_visually_hidden_from_conversation)lines.push(message(m.author?.role,m.content));
    id=n?.parent;
  }
  return lines.reverse().filter(Boolean).join('\n\n');
}
function geminiText(html){
  const t=document.createElement('template');t.innerHTML=html;
  t.content.querySelectorAll('script,style,iframe,object,link,svg').forEach(n=>n.remove());
  t.content.querySelectorAll('br,p,div,li').forEach(n=>n.after('\n'));
  return t.content.textContent.trim();
}
function parseJSON(data,rows,source){
  if(data?.format==='shiji-portable-v1'){
    if(!Array.isArray(data.records))problem('拾记资料包不完整');
    for(const r of data.records){
      if(!str(r?.text).trim()||!kinds.includes(r.kind)||!str(r.title))problem('资料包记录格式异常');
      add(rows,r.text,r.title,r.space,r.time,r.kind);
    }
    source.add('拾记');return;
  }
  const list=Array.isArray(data)?data:Array.isArray(data?.conversations)?data.conversations:[data];
  for(const o of list){
    if(!o||typeof o!=='object')continue;
    if(o.mapping&&typeof o.mapping==='object'){
      add(rows,chatGPT(o),o.title,'ChatGPT',o.update_time||o.create_time);source.add('ChatGPT · 当前分支');
    }else if(Array.isArray(o.chat_messages)){
      add(rows,o.chat_messages.map(m=>message(m?.sender,str(m?.text)||m?.content)).filter(Boolean).join('\n\n'),o.name,'Claude',o.updated_at||o.created_at);source.add('Claude');
    }else if(Array.isArray(o.chunkedPrompt?.chunks)||Array.isArray(o.contents)&&o.contents.some(c=>c?.role==='model')){
      const text=(o.chunkedPrompt?.chunks||o.contents).filter(m=>!m?.isThought).map(m=>message(m?.role,m?.parts||m?.text)).filter(Boolean).join('\n\n');
      add(rows,text,o.title||o.name,'Gemini',o.time);source.add('Gemini');
    }else if(/gemini|bard/i.test(str(o.header)+' '+(Array.isArray(o.products)?o.products.join(' '):''))&&str(o.title)){
      const reply=Array.isArray(o.safeHtmlItem)?o.safeHtmlItem.map(x=>geminiText(str(x?.html))).filter(Boolean).join('\n'):'';
      add(rows,o.title+(reply?'\n\nAI\n'+reply:''),o.title,'Gemini 活动',o.time);source.add('Gemini 活动 · 按条目');
    }
  }
}
function parseActivities(text,name,rows,source){
  // A detached template keeps Takeout markup inert. Only plain text leaves it.
  const t=document.createElement('template');t.innerHTML=text;
  t.content.querySelectorAll('script,style,iframe,object,link,svg').forEach(n=>n.remove());
  for(const cell of t.content.querySelectorAll('.outer-cell')){
    const header=cell.querySelector('.header-cell')?.textContent||'';
    if(!/gemini|bard/i.test(header)&&!(header.trim()===''&&/gemini|bard/i.test(name)))continue;
    const content=cell.querySelector('.content-cell');
    if(!content)continue;
    content.querySelectorAll('br,p,div,li').forEach(n=>n.after('\n'));
    add(rows,content.textContent.trim(),'','Gemini 活动');
    source.add('Gemini 活动 · HTML 条目');
  }
}
function parseText(text,name,rows,source){
  if(/\.html$/i.test(name))return parseActivities(text,name,rows,source);
  if(/\.(md|txt)$/i.test(name)){add(rows,text,name,'文件');source.add('文本');return}
  let data;
  try{data=JSON.parse(text.replace(/^\uFEFF/,''))}catch{problem('文件不是有效的 UTF-8 JSON')}
  if(data?.format==='shiji-v1'){
    if(!Array.isArray(data.items)||data.items.length>MAX_RECORDS||typeof data.head!=='string')problem('备份异常或超过 5000 条');
    encrypted=data;return;
  }
  parseJSON(data,rows,source);
}
async function readZip(file,rows,source){
  if(!window.zip)problem('ZIP 组件未加载，请刷新重试');
  const reader=new zip.ZipReader(new zip.BlobReader(file),{useWebWorkers:false});
  try{
    const targets=[];let count=0;
    for await(const e of reader.getEntriesGenerator()){
      if(++count>30000)problem('压缩包文件过多，请先提取对话 JSON');
      if(e.directory||/(^|\/)__MACOSX\//.test(e.filename))continue;
      const name=e.filename.split('/').pop();
      if(/^(?:conversations?(?:[-_]\d+)?|MyActivity|我的活动|我的活動|memories|gemini|chat_history)\.json$|\.shiji$/i.test(name)||/gemini.*\.json$/i.test(e.filename)||/^(MyActivity|我的活动|我的活動)\.html$/i.test(name))targets.push(e);
    }
    if(!targets.length)problem('未找到支持的对话 JSON 或拾记备份。请解压后单独选择对应 JSON');
    if(targets.length>1&&targets.some(e=>/\.shiji$/i.test(e.filename)))problem('请解压后单独选择一份拾记备份');
    let budget=MAX;
    for(const e of targets){
      if(e.encrypted)problem('请先在本机解开外层 ZIP 密码，再选择其中的文件');
      if(e.uncompressedSize>budget)problem('目标文件展开后超过 64 MiB，请分批选择 JSON');
      const chunks=[];
      const sink=new WritableStream({write(chunk){
        budget-=chunk.byteLength;
        if(budget<0)problem('解压内容过大');
        chunks.push(chunk);
      }});
      await e.getData(sink,{checkSignature:true,useWebWorkers:false});
      parseText(await new Blob(chunks).text(),e.filename,rows,source);
    }
  }finally{await reader.close()}
}
handle('chooseZip',()=>{$('sourceFile').value='';$('sourceFile').click()});
$('sourceFile').onchange=async()=>{
  const f=$('sourceFile').files[0];if(!f)return;
  const s=++session,rows=[],source=new Set();
  encrypted=null;
  $('fileStatus').textContent='正在本机解析…';$('chooseZip').disabled=true;
  try{
    if(/\.zip$/i.test(f.name))await readZip(f,rows,source);
    else{
      if(f.size>MAX)problem('单次读取上限 64 MiB，请分批选择文件');
      parseText(await f.text(),f.name,rows,source);
    }
    if(s!==session)return;
    if(encrypted)panel('zipUnlock','解密备份');
    else review(rows,[...source].join('、'));
  }catch(e){if(s===session)toast(e.name==='Error'?e.message:'读取失败，请检查格式，或解压后选择 JSON')}
  finally{$('chooseZip').disabled=false;$('fileStatus').textContent='只处理可识别的文字，附件和其他文件会跳过。'}
};
handle('openArchive',async()=>{
  const s=session,data=encrypted,k=await unlock($('zipPassword').value,data.head),rows=[];
  for(const item of data.items){
    const r=await readRecord(k,item);
    if(!r.deleted)rows.push(r);
  }
  if(s===session){$('zipPassword').value='';review(rows,'拾记加密备份')}
});
function signature(r){
  return JSON.stringify([r.kind,r.title,r.space,r.text.trim().replace(/\r\n?/g,'\n')]);
}
function dedup(rows){
  const seen=new Set(records.map(signature));
  return rows.filter(r=>{
    const sig=signature(r);
    if(seen.has(sig))return false;
    seen.add(sig);return true;
  });
}
function review(rows,source,exporting=false){
  if(!rows.length)problem('没有可用文字，请检查来源格式或先收录记录');
  mode=exporting?'export':'import';
  const unique=exporting?rows:dedup(rows);
  batch=unique.map(({kind,title,text,space,time})=>({kind,title,text,space,time,checked:!exporting}));
  $('originNote').textContent=exporting?'只勾选允许带走的记录，导出内容没有加密。':source+'。提取 '+rows.length+' 条，已跳过 '+(rows.length-batch.length)+' 条重复记录。点击摘要查看全文。';
  displayLimit=30;$('commitImports').textContent=exporting?'导出所选明文 ZIP':'确认导入';
  redraw();panel('review',exporting?'选择导出内容':'预览导入');
}
function count(){
  const selected=batch.filter(r=>r.checked).length;
  $('importCount').textContent='已选 '+selected+' / '+batch.length;
  $('commitImports').disabled=!selected;
}
function redraw(){
  $('reviewCards').replaceChildren();
  for(const r of batch.slice(0,displayLimit)){
    const card=node('article'),head=node('div','','row'),label=node('label','','row'),box=node('input');
    box.type='checkbox';box.checked=r.checked;
    box.onchange=()=>{r.checked=box.checked;count()};
    label.append(box,node('span',r.title));head.append(label);
    if(mode==='import'){
      const sel=node('select');sel.setAttribute('aria-label','记录分类');
      kinds.forEach(k=>sel.append(new Option(k,k)));sel.value=r.kind;sel.onchange=()=>r.kind=sel.value;
      head.append(sel);
    }else head.append(node('small',r.kind));
    const detail=node('details');
    detail.append(node('summary',r.text.slice(0,90)));
    detail.ontoggle=()=>{
      if(detail.open)detail.append(node('pre',r.text));else detail.querySelector('pre')?.remove();
    };
    card.append(head,node('small',[r.space,new Date(r.time).toLocaleDateString()].filter(Boolean).join(' · ')),detail);
    $('reviewCards').append(card);
  }
  $('nextPage').hidden=displayLimit>=batch.length;count();
}
$('selectImports').onclick=()=>{batch.forEach(r=>r.checked=true);redraw()};
$('clearImports').onclick=()=>{batch.forEach(r=>r.checked=false);redraw()};
$('nextPage').onclick=()=>{displayLimit+=30;redraw()};
async function archive(entries,name){
  let total=0;
  const zipOut=new zip.ZipWriter(new zip.BlobWriter('application/zip'),{useWebWorkers:false,level:0});
  for(const [path,text] of entries){
    total+=enc.encode(text).length;
    if(total>128*MB||(/\.(json|shiji)$/i.test(path)&&enc.encode(text).length>MAX))problem('档案过大，请分批导出，或在同步与备份中下载 .shiji 文件');
    await zipOut.add(path,new zip.TextReader(text));
  }
  const blob=await zipOut.close();
  const a=node('a');a.href=URL.createObjectURL(blob);a.download='shiji-'+name+'-'+new Date().toISOString().slice(0,10)+'.zip';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  toast('请在下载列表核对 ZIP 文件');
}
handle('secureZip',async()=>{
  if(!records.length)problem('本机还没有可备份的记录');
  if(records.length>MAX_RECORDS)problem('记录超过 5000 条，请在同步与备份中下载原始备份');
  await archive([['archive.shiji',JSON.stringify(backupData())],['README.txt','在拾记的记忆迁移中心选择本 ZIP，输入备份时的口令。也可解压后，用拾记离线阅读器打开 archive.shiji。此备份不含连接凭据。']],'encrypted');
});
handle('portableZip',()=>review(records,'',true));
handle('commitImports',async()=>{
  const rows=batch.filter(r=>r.checked).map(({checked,...r})=>r);
  if(!rows.length)return;
  if(mode==='export'){
    if(rows.length>MAX_RECORDS)problem('一次最多导出 5000 条');
    if(!confirm('将生成含 '+rows.length+' 条记录的明文 ZIP。拿到文件的人都可以阅读，确定继续？'))return;
    const entries=[['memories.json',JSON.stringify({format:'shiji-portable-v1',records:rows})],
      ['README.txt','本文件包未加密。memories.json 可导回拾记。Markdown 按分类整理，选取必要内容粘贴或上传到有权限的 AI 对话。此包不是任何第三方的官方导出文件。']];
    for(const [kind,path] of Object.entries({'偏好':'preferences','项目':'projects','工具':'tools','对话':'conversations'})){
      const docs=rows.filter(r=>r.kind===kind);
      if(docs.length)entries.push([path+'.md',docs.map(r=>'## '+r.title+'\n\n'+new Date(r.time).toISOString()+' · '+r.space+'\n\n'+r.text).join('\n\n---\n\n')]);
    }
    await archive(entries,'plaintext');return;
  }
  if(busy)problem('请等本次同步结束再确认');
  const s=session,pending=[];
  for(const r of dedup(rows)){
    if(s!==session)return;
    pending.push(await pack({...r,id:uid()}));
  }
  if(s!==session)return;
  if(pending.length)await update(pending);
  closePanel();filter='全部';$('query').value='';render();toast('已在本机保存 '+pending.length+' 条，未覆盖原记录');
  if(state.auto&&pending.length)await sync();
});
})();
