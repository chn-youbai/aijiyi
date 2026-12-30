// The deployment bundle prepends ASSETS. The Worker never gets the encryption password.
const headers = {
  'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'none'; connect-src 'self'; img-src 'self' data:",
  'Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
  'Permissions-Policy':'camera=(),microphone=(),geolocation=()'
};
const json=(body,status=200)=>Response.json(body,{status,headers});
async function api(req,env,url){
  const token=(req.headers.get('Authorization')||'').match(/^Bearer ([a-f0-9]{48})$/)?.[1];
  if(!token||!env.ACCESS_HASH) return json({},401);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
  const expected=Uint8Array.from(env.ACCESS_HASH.match(/../g),h=>parseInt(h,16));
  if(!crypto.subtle.timingSafeEqual(digest,expected)) return json({},401);
  const db=env.DB;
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
     typeof box!=='string'||box.length<40||box.length>1040000||!/^[a-zA-Z0-9+/=]+$/.test(box)||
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
  if(url.pathname.startsWith('/api/')){
    try{return await api(req,env,url)}catch{return json({},503)}
  }
  const item=Object.hasOwn(ASSETS,url.pathname)&&ASSETS[url.pathname];
  if(!item||!['GET','HEAD'].includes(req.method)) return new Response('Not found',{status:404,headers});
  const [type,body]=item;
  const content=type==='image/png'?Uint8Array.from(atob(body),c=>c.charCodeAt(0)):body;
  return new Response(req.method==='HEAD'?null:content,{headers:{...headers,'Content-Type':type,'Cache-Control':'no-cache'}});
}};
