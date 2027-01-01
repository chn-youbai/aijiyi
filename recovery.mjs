// Build an offline reader so archived files remain usable independently of the server.
import {readFileSync as read,writeFileSync as write} from 'node:fs';
const app=read('web/app.js','utf8');
const cryptoCode=app.slice(app.indexOf('const bytes='),app.indexOf('function initDB'));
const migration=read('web/migration.js','utf8');
const originals=migration.slice(migration.indexOf('const originalLimit='),migration.indexOf('function originalRow'));
write('reader.html',`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<title>拾记 · 离线备份阅读器</title>
<style>${read('web/style.css','utf8')} pre{white-space:pre-wrap;font:inherit;overflow-wrap:anywhere}</style>
<main><h1>拾记 · 离线阅读</h1><p>在电脑浏览器中打开这个文件，选择 .shiji 备份并输入备份时的口令。解密在本机完成，无需连接码。使用后请关闭页面。</p>
<div class="card"><input type="file" id="file"><input id="pass" type="password" autocomplete="off" placeholder="原解密口令"><button class="full primary" id="go">读取备份</button><small id="note"></small></div>
<div id="results"></div></main>
<script>
const $=id=>document.getElementById(id),enc=new TextEncoder(),kinds=['对话','偏好','项目','工具'];
const problem=m=>{throw new Error(m)};
${cryptoCode}
const MB=1024*1024;
${originals}
$('go').onclick=async()=>{
  const f=$('file').files[0];if(!f){$('note').textContent='请先选择备份';return}
  $('go').disabled=true;$('results').replaceChildren();$('note').textContent='正在本机解密…';
  try{
    const d=JSON.parse(await f.text());
    if(d.format!=='shiji-v1')problem('格式不符');
    const k=await unlock($('pass').value,d.head),frag=document.createDocumentFragment(),parts=[];
    for(const row of d.items){
      const rec=await readRecord(k,row);if(rec.deleted)continue;
      if(rec.original){parts.push(rec);continue}
      const article=document.createElement('article');article.className='card';
      for(const [tag,text] of [['small',[rec.kind,rec.space,new Date(rec.time).toLocaleString()].join(' · ')],['h2',rec.title],['pre',rec.text]]){
        const el=document.createElement(tag);el.textContent=text;article.append(el);
      }
      frag.append(article);
    }
    for(const group of groupsOf(parts)){
      const a=document.createElement('a');
      try{
        const file=await rebuild(group);
        a.download=file.name;a.href=URL.createObjectURL(file);a.textContent='下载完整明文原档 · '+group[0].title;
      }catch{a.textContent='原档不完整，无法恢复'}
      a.style.display='block';frag.append(a);
    }
    $('note').textContent='共 '+frag.childElementCount+' 条 · 使用浏览器的查找功能搜索';$('results').append(frag);
  }catch{$('note').textContent='无法读取，请检查备份文件和口令，并用新版桌面浏览器打开。'}
  finally{$('pass').value='';$('go').disabled=false}
};
</script></html>`);
