// The deployment bundle prepends ASSETS.
const headers = {
  'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'none'; connect-src 'self'; img-src 'self' data:",
  'Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
  'Permissions-Policy':'camera=(),microphone=(),geolocation=()'
};
const json=(body,status=200)=>Response.json(body,{status,headers});
async function pinHash(pin){
  const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(pin));
  return Array.from(new Uint8Array(d),n=>n.toString(16).padStart(2,'0')).join('');
}
async function api(req,env,url){
  const db=env.DB;
  if(url.pathname==='/api/links')return manageLinks(req,db);

  if(url.pathname==='/api/recall'||url.pathname==='/api/grant'){
    const now=Date.now();
    if(req.method==='GET'){
      await db.prepare('DELETE FROM ai_share WHERE expires<=?').bind(now).run();
      const row=await db.prepare('SELECT box,expires FROM ai_share WHERE expires>?').bind(now).first();
      if(url.pathname==='/api/recall')return json(row||{});
      return json({pub:env.READER_PUBLIC?JSON.parse(env.READER_PUBLIC):null,now,expires:row?.expires||0});
    }
    if(url.pathname!=='/api/grant'||req.method!=='POST')return json({},405);
    const n=Number(req.headers.get('Content-Length'));
    if(!n||n>1000000||req.headers.get('Content-Type')!=='application/json')return json({},400);
    const {box,expires,revoke}=await req.json();
    if(revoke===true){
      await db.prepare('DELETE FROM ai_share WHERE slot=1').run();
    }else{
      if(typeof box!=='string'||box.length<10||box.length>980000||!Number.isSafeInteger(expires)||expires<=now||expires>now+900000)return json({},400);
      await db.prepare('INSERT OR REPLACE INTO ai_share VALUES (1,?,?)').bind(expires,box).run();
    }
    return json({ok:true});
  }

  if(url.pathname==='/api/public-key'){
    return json({pub:null,plain:true});
  }
  if(url.pathname==='/api/delivery-key'&&req.method==='GET'){
    return json(await db.prepare("SELECT box FROM delivery WHERE id='keys'").first()||{});
  }
  if(url.pathname==='/api/pending'&&req.method==='GET'){
    return json(await db.prepare("SELECT count(*) AS pending FROM delivery WHERE id!='keys'").first());
  }
  if(url.pathname==='/api/inbox'&&req.method==='GET'){
    return json((await db.prepare("SELECT * FROM delivery WHERE id!='keys' ORDER BY rowid LIMIT 10").all()).results);
  }
  if(req.method==='POST'&&['/api/send','/api/delivery-key','/api/ack'].includes(url.pathname)){
    const len=Number(req.headers.get('Content-Length'));
    if(!len||len>650000||req.headers.get('Content-Type')!=='application/json')return json({},400);
    const {id,box}=await req.json();
    if(typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id))return json({},400);
    if(url.pathname==='/api/ack'){
      await db.prepare("DELETE FROM delivery WHERE id=?").bind(id).run();return json({ok:true});
    }
    if(typeof box!=='string'||box.length<10||box.length>640000)return json({},400);
    if(url.pathname==='/api/delivery-key'){
      if(box.length>12000)return json({},400);
      await db.prepare("INSERT OR IGNORE INTO delivery VALUES('keys',?)").bind(box).run();
      return json(await db.prepare("SELECT box FROM delivery WHERE id='keys'").first());
    }
    const res=await db.prepare("INSERT OR IGNORE INTO delivery SELECT ?,? WHERE (SELECT count(*) FROM delivery)<201").bind(id,box).run();
    if(res.meta.changes)return json({ok:true,id});
    if(await db.prepare('SELECT 1 FROM delivery WHERE id=?').bind(id).first())return json({ok:true,id,duplicate:true});
    return json({},409);
  }

  if(req.method==='GET' && url.pathname==='/api/header'){
    return json(await db.prepare("SELECT box FROM vault WHERE id='header'").first()||{});
  }
  if(req.method==='GET' && url.pathname==='/api/pull'){
    const after=Number(url.searchParams.get('after'));
    if(!Number.isSafeInteger(after)||after<0) return json({},400);
    const page=await db.prepare("SELECT * FROM vault WHERE seq>? AND id!='header' ORDER BY seq LIMIT 8").bind(after).all();
    return json(page.results);
  }
  if(req.method!=='POST'||url.pathname!=='/api/put'||req.headers.get('Content-Type')!=='application/json') return json({},400);
  const length=Number(req.headers.get('Content-Length'));
  if(!length||length>1050000) return json({},413);
  const data=await req.json().catch(()=>null);
  const {id,version,prev,box}=data||{};
  const uuid=v=>typeof v==='string'&&/^[0-9a-f-]{36}$/.test(v);
  if(!(uuid(id)||id==='header')||!uuid(version)||!(prev===''||uuid(prev))||
     typeof box!=='string'||box.length<10||box.length>1040000||!/^[a-zA-Z0-9+/=]+$/.test(box)||
     (id==='header'&&(prev!==''||box.length>256))) return json({},400);
  // A changed row gets a fresh sequence number. Compare previous versions atomically.
  const q=prev
    ? db.prepare("INSERT OR REPLACE INTO vault(id,version,box) SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM vault WHERE id=? AND version=?)").bind(id,version,box,id,prev)
    : db.prepare("INSERT OR IGNORE INTO vault(id,version,box) VALUES(?,?,?)").bind(id,version,box);
  const result=await q.run();
  if(result.meta.changes) return json({ok:true});
  const row=await db.prepare("SELECT version,box FROM vault WHERE id=?").bind(id).first();
  return row?.version===version && row.box===box ? json({ok:true}):json({},409);
}
export default {async fetch(req,env){
  const url=new URL(req.url);
  try{
    if(url.pathname==='/mcp')return await mcp(req,url,env.DB);
    if(url.pathname.startsWith('/oauth/')||url.pathname.startsWith('/.well-known/'))return await oauth(req,url,env.DB);
  }catch{return json({error:'invalid_request'},400)}
  if(url.pathname.startsWith('/api/')){
    try{return await api(req,env,url)}catch{return json({},503)}
  }
  const item=Object.hasOwn(ASSETS,url.pathname)&&ASSETS[url.pathname];
  if(!item||!['GET','HEAD'].includes(req.method)) return new Response('Not found',{status:404,headers});
  const [type,body]=item;
  const content=(type==='image/png'||type==='application/zip')?Uint8Array.from(atob(body),c=>c.charCodeAt(0)):body;
  return new Response(req.method==='HEAD'?null:content,{headers:{...headers,'Content-Type':type,'Cache-Control':'no-cache',...(type==='application/zip'?{'Content-Disposition':'attachment; filename="'+url.pathname.slice(1)+'"'}:{})}});
}};
