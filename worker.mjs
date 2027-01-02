// The deployment bundle prepends ASSETS. The Worker never gets the encryption password.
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
  if(url.pathname==='/api/device-result'&&req.method==='POST'){
    if(Number(req.headers.get('Content-Length'))>120)return json({},400);
    const {id}=await req.json();
    if(!/^[a-f0-9]{64}$/.test(id))return json({},400);
    const row=await env.DB.prepare('SELECT envelope FROM device_approval WHERE id=? AND expires>?').bind(id,Date.now()).first();
    return row?json(row):json({},410);
  }
  if(url.pathname==='/api/pair-use'||url.pathname==='/api/pair-create'){
    const n=Number(req.headers.get('Content-Length'));
    if(req.method!=='POST'||req.headers.get('Content-Type')!=='application/json'||!n||n>500)return json({},400);
    if(url.pathname==='/api/pair-use'){
      const {pin,spki}=await req.json();
      if(typeof pin!=='string'||!/^\d{6}$/.test(pin))return json({},400);
      const hash=await pinHash(pin);
      if(env.LOGIN_HASH&&env.LOGIN_BOX){
        const epoch=Math.floor(Date.now()/900000);
        const allowed=await env.DB.prepare(`INSERT INTO login_limit VALUES(1,?,1)
          ON CONFLICT(slot) DO UPDATE SET hits=CASE WHEN epoch=excluded.epoch THEN hits+1 ELSE 1 END,epoch=excluded.epoch
          WHERE epoch<>excluded.epoch OR hits<10 RETURNING hits`).bind(epoch).first();
        if(!allowed)return json({},429);
        if(crypto.subtle.timingSafeEqual(new TextEncoder().encode(hash),new TextEncoder().encode(env.LOGIN_HASH))){
          if(spki!==undefined){
            if(typeof spki!=='string'||!/^[A-Za-z0-9+/]{392}$/.test(spki))return json({},400);
            const id=await pinHash(spki);
            await env.DB.prepare('DELETE FROM device_approval WHERE expires<=?').bind(Date.now()).run();
            await env.DB.prepare('INSERT INTO device_approval VALUES(?,?,?,NULL)').bind(id,spki,Date.now()+180000).run();
            return json({id});
          }
          const head=await env.DB.prepare("SELECT box FROM vault WHERE id='header'").first();
          const keys=await env.DB.prepare("SELECT box FROM delivery WHERE id='keys'").first();
          return json({head:head.box,sealed:{wrapped:env.LOGIN_BOX,priv:JSON.parse(keys.box).priv}});
        }
      }
      const row=await env.DB.prepare(`UPDATE pairing SET attempts=CASE WHEN digest=? THEN 0 ELSE attempts-1 END
        WHERE slot=1 AND attempts>0 AND expires>? RETURNING CASE WHEN digest=? THEN device ELSE NULL END AS sealed`).bind(hash,Date.now(),hash).first();
      if(!row?.sealed)return json({},401);
      const head=await env.DB.prepare("SELECT box FROM vault WHERE id='header'").first();
      return json({sealed:row.sealed,head:head.box});
    }
  }

  const token=(req.headers.get('Authorization')||'').match(/^Bearer ([a-f0-9]{48})$/)?.[1];
  const sending=url.pathname==='/api/send'||url.pathname==='/api/public-key';
  const hash=url.pathname==='/api/recall'?env.READ_HASH:sending?env.SEND_HASH:env.ACCESS_HASH;
  if(!token||!hash) return json({},401);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
  const expected=Uint8Array.from(hash.match(/../g),h=>parseInt(h,16));
  if(!crypto.subtle.timingSafeEqual(digest,expected)) return json({},401);
  const db=env.DB;
  if(url.pathname==='/api/action-config')return actionConfig(req,db);
  if(url.pathname==='/api/device-list'&&req.method==='GET'){
    return json((await db.prepare('SELECT id,public_key FROM device_approval WHERE expires>? AND envelope IS NULL ORDER BY expires DESC LIMIT 10').bind(Date.now()).all()).results);
  }
  if(url.pathname==='/api/device-approve'&&req.method==='POST'){
    if(Number(req.headers.get('Content-Length'))>600)return json({},400);
    const {id,envelope}=await req.json();
    if(!/^[a-f0-9]{64}$/.test(id)||typeof envelope!=='string'||!/^[A-Za-z0-9+/]{342}==$/.test(envelope))return json({},400);
    const result=await db.prepare('UPDATE device_approval SET envelope=? WHERE id=? AND expires>? AND envelope IS NULL').bind(envelope,id,Date.now()).run();
    return result.meta.changes?json({ok:true}):json({},410);
  }
  if(url.pathname==='/api/links')return manageLinks(req,db);
  if(url.pathname==='/api/pair-create'){
    const {device}=await req.json();
    if(typeof device!=='string'||!/^[a-zA-Z0-9+/=]{104}$/.test(device))return json({},400);
    let value;
    do{value=crypto.getRandomValues(new Uint32Array(1))[0]}while(value>=4294000000);
    const pin=String(value%1000000).padStart(6,'0');
    await db.prepare("INSERT OR REPLACE INTO pairing VALUES(1,?,?,?,5)").bind(await pinHash(pin),device,Date.now()+300000).run();
    return json({pin});
  }

  if(url.pathname==='/api/recall'||url.pathname==='/api/grant'){
    const now=Date.now();
    if(req.method==='GET'){
      await db.prepare('DELETE FROM ai_share WHERE expires<=?').bind(now).run();
      const row=await db.prepare('SELECT box,expires FROM ai_share WHERE expires>?').bind(now).first();
      if(url.pathname==='/api/recall')return json(row||{});
      return json({pub:JSON.parse(env.READER_PUBLIC),now,expires:row?.expires||0});
    }
    if(url.pathname!=='/api/grant'||req.method!=='POST')return json({},405);
    const n=Number(req.headers.get('Content-Length'));
    if(!n||n>1000000||req.headers.get('Content-Type')!=='application/json')return json({},400);
    const {box,expires,revoke}=await req.json();
    if(revoke===true){
      await db.prepare('DELETE FROM ai_share WHERE slot=1').run();
    }else{
      if(typeof box!=='string'||box.length<550||box.length>980000||!Number.isSafeInteger(expires)||expires<=now||expires>now+900000)return json({},400);
      await db.prepare('INSERT OR REPLACE INTO ai_share VALUES (1,?,?)').bind(expires,box).run();
    }
    return json({ok:true});
  }

  if(url.pathname==='/api/public-key'){
    const row=await db.prepare("SELECT box FROM delivery WHERE id='keys'").first();
    return json({pub:row?JSON.parse(row.box).pub:null});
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
    if(typeof box!=='string'||box.length<400||box.length>640000)return json({},400);
    if(url.pathname==='/api/delivery-key'){
      if(box.length>12000)return json({},400);
      await db.prepare("INSERT OR IGNORE INTO delivery VALUES('keys',?)").bind(box).run();
      return json(await db.prepare("SELECT box FROM delivery WHERE id='keys'").first());
    }
    const res=await db.prepare("INSERT OR IGNORE INTO delivery SELECT ?,? WHERE (SELECT count(*) FROM delivery)<201 AND EXISTS(SELECT 1 FROM delivery WHERE id='keys')").bind(id,box).run();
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
  try{
    if(url.pathname==='/actions/pair')return await savePair(req,env);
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
