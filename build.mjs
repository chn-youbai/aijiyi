import {readFileSync as read, writeFileSync as write} from 'node:fs';
const assets={};
for(const [file,type] of Object.entries({'action.json':'application/json','index.html':'text/html; charset=utf-8','app.js':'text/javascript; charset=utf-8','zip-core.js':'text/javascript; charset=utf-8','migration.js':'text/javascript; charset=utf-8','style.css':'text/css','sw.js':'text/javascript','manifest.webmanifest':'application/manifest+json','icon.png':'image/png','chatgpt-test.zip':'application/zip','claude-test.zip':'application/zip'}))
  assets[file==='index.html'?'/':'/'+file]=[type,read('web/'+file,(file.endsWith('png')||file.endsWith('zip'))?'base64':'utf8')];
write('bundle.mjs','const ASSETS='+JSON.stringify(assets)+';\n'+read('mcp.js','utf8')+'\n'+read('actions.js','utf8')+'\n'+read('worker.mjs','utf8'));
