const {server,db}=require('./local.cjs'),assert=require('node:assert/strict'),pw=require('playwright');
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
let b;
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
  b=await pw.chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
  const p=await b.newPage({...pw.devices['Pixel 7']});p.setDefaultTimeout(5000);
  p.on('pageerror',e=>console.error(e));p.on('dialog',d=>d.accept());
  await p.goto(base);await p.fill('#code','a'.repeat(48));await p.click('#connect');
  for(const el of ['pass','confirmPass'])await p.fill('#'+el,'local test key 30298');
  const ready=()=>p.waitForFunction(()=>!document.querySelector('#home').hidden&&!busy);
  await p.click('#enter');await ready();
  for(const text of ['秘密不分享','测试偏好']){
    await p.click('#add');await p.selectOption('#kind','偏好');await p.fill('#body',text);await p.click('#save');await ready();
  }
  const create=async write=>{
    await p.click('#carry');await p.locator('.choice input').first().check();await p.click('#longLink');
    await p.fill('#linkName','测试');if(write)await p.check('#canWrite');
    await p.click('#createLink');await p.waitForSelector('#pairAI');const grant=await p.inputValue('#claimCode'),token=await p.inputValue('#bearerCode');
    await p.click('#close');return {grant,token}
  };
  const {grant,token}=await create(false);
  const row=JSON.stringify(db.prepare('select * from mcp_links').all());
  assert(!row.includes(token)&&!row.includes('测试偏好')&&!row.includes(grant));
  const callback='https://chatgpt.com/connector_platform_oauth_redirect';
  const post=(url,fields)=>fetch(base+url,{method:'POST',headers:{Origin:base},body:new URLSearchParams(fields),redirect:'manual'});
  const client=await (await fetch(base+'/oauth/register',{method:'POST',body:JSON.stringify({redirect_uris:[callback]})})).json();
  const verifier='z'.repeat(64),challenge=require('node:crypto').createHash('sha256').update(verifier).digest('base64url');
  const fields={client_id:client.client_id,redirect_uri:callback,resource:base+'/mcp'};
  const url='/oauth/authorize?'+new URLSearchParams({...fields,state:'test',code_challenge:challenge,code_challenge_method:'S256',response_type:'code'});
  assert.equal((await fetch(base+url)).status,200);
  assert.equal((await post(url,{claim:'x'})).status,400);
  const redirect=await post(url,{claim:grant});assert.equal(redirect.status,303);
  assert.equal((await post(url,{claim:grant})).status,400);
  const code=new URL(redirect.headers.get('location')).searchParams.get('code');
  const payload={...fields,code,grant_type:'authorization_code',code_verifier:verifier};
  assert.equal((await post('/oauth/token',{...payload,code_verifier:'w'.repeat(64)})).status,400);
  assert.equal((await (await post('/oauth/token',payload)).json()).access_token,token);
  assert.equal((await post('/oauth/token',payload)).status,400);
  console.log('OAuth, PKCE and replay controls OK');
  async function connect(t){
    const client=new Client({name:'test',version:'1.0.0'});
    await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+t}}}));
    return client;
  }
  const ai=await connect(token);
  assert.equal((await ai.listTools()).tools.length,3);
  const call=async(name,args={})=>JSON.parse((await ai.callTool({name,arguments:args})).content[0].text);
  assert.equal((await call('get_preferences')).preferences[0].text,'测试偏好');
  assert.equal((await call('search',{query:'秘密'})).results.length,0);
  const id=(await call('search',{query:'测试'})).results[0].id;
  assert.equal((await call('fetch',{id})).text,'测试偏好');
  await assert.rejects(ai.callTool({name:'save_memory',arguments:{title:'拒绝',text:'只读'}}));
  await p.locator('.entry').first().click();await p.fill('#body','新偏好');await p.click('#save');await ready();
  assert.equal((await call('fetch',{id})).text,'新偏好');
  console.log('MCP SDK, scoping, read-only and sync OK');
  await p.click('#settings');await p.click('#connections button');await p.waitForSelector('#connections button',{state:'detached'});await p.click('#close');
  const status=async t=>(await fetch(base+'/mcp',{method:'POST',headers:{Authorization:'Bearer '+t},body:'{}'})).status;
  assert.equal(await status(token),401);await ai.close();
  const write=await create(true),other=await connect(write.token);
  const reply=await other.callTool({name:'save_memory',arguments:{title:'测试保存',text:'新摘要'}});
  assert(!reply.isError);await p.click('#sync');await ready();
  assert.match(await p.innerText('#list'),/新摘要/);
  await p.locator('.entry').filter({hasText:'新偏好'}).first().click();
  await p.click('#remove');await ready();
  const empty=await other.callTool({name:'search',arguments:{query:''}});
  assert.deepEqual(JSON.parse(empty.content[0].text).results,[]);
  assert.equal(db.prepare('select length(snapshot) n from mcp_links').get().n,40);
  console.log('Deleted selection removed, new records not shared');
  db.exec('update mcp_links set expires=1');assert.equal(await status(write.token),401);await other.close();
  console.log('Revoke, opt-in encrypted delivery and expiry OK');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(b)await b.close();server.close()});
