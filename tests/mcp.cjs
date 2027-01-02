const {server,db}=require('./local.cjs'),assert=require('node:assert/strict'),pw=require('playwright');
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
let b;
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
  b=await pw.chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
  const p=await b.newPage({...pw.devices['Pixel 7']});p.setDefaultTimeout(5000);
  p.on('pageerror',e=>console.error(e));p.on('dialog',d=>d.accept());
  const ready=()=>p.waitForFunction(()=>!document.querySelector('#home').hidden&&!busy);
  await p.goto(base);await ready();
  for(const text of ['秘密不分享','测试偏好']){
    await p.click('#add');await p.selectOption('#kind','偏好');await p.fill('#body',text);await p.click('#save');await ready();
  }
  const callback='https://chatgpt.com/connector_platform_oauth_redirect';
  const client=await (await fetch(base+'/oauth/register',{method:'POST',body:JSON.stringify({redirect_uris:[callback]})})).json();
  const verifier='z'.repeat(64),challenge=require('node:crypto').createHash('sha256').update(verifier).digest('base64url');
  const fields={client_id:client.client_id,redirect_uri:callback,resource:base+'/mcp'};
  const url='/oauth/authorize?'+new URLSearchParams({...fields,state:'test',code_challenge:challenge,code_challenge_method:'S256',response_type:'code'});
  const redirect=await fetch(base+url,{redirect:'manual'});assert.equal(redirect.status,303);
  const code=new URL(redirect.headers.get('location')).searchParams.get('code');
  const tokenRes=await (await fetch(base+'/oauth/token',{method:'POST',body:new URLSearchParams({...fields,code,grant_type:'authorization_code',code_verifier:verifier})})).json();
  assert(tokenRes.access_token);
  console.log('Auto OAuth OK');
  const ai=new Client({name:'test',version:'1.0.0'});
  await ai.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp')));
  assert.equal((await ai.listTools()).tools.length,4);
  const call=async(name,args={})=>JSON.parse((await ai.callTool({name,arguments:args})).content[0].text);
  assert.equal((await call('get_preferences')).preferences.length,2);
  const id=(await call('search',{query:'测试'})).results[0].id;
  assert.equal((await call('fetch',{id})).text,'测试偏好');
  const reply=await ai.callTool({name:'save_memory',arguments:{title:'测试保存',text:'新摘要'}});
  assert(!reply.isError);await p.click('#sync');await ready();
  assert.match(await p.innerText('#list'),/新摘要/);
  await ai.close();
  console.log('Open MCP read and save_memory sync OK');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(b)await b.close();server.close()});
