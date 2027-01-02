// An Action may only enqueue complete text pairs. Never log requests or echo content.
async function actionConfig(req,db){
  if(!sized(req,256))return json({},400);
  const {digest}=await req.json();
  if(digest===null)await db.prepare('DELETE FROM action_access WHERE slot=1').run();
  else if(validKey(digest))await db.prepare('INSERT OR REPLACE INTO action_access VALUES(1,?)').bind(digest).run();
  else return json({},400);
  return json({ok:true});
}
async function savePair(req,env){
  const db=env.DB;
  const secret=req.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1];
  if(!secret)return json({error:'unauthorized'},401);
  const link=await db.prepare('SELECT digest FROM action_access WHERE slot=1').first();
  if(!link||!crypto.subtle.timingSafeEqual(utf.encode(await pinHash(secret)),utf.encode(link.digest)))return json({error:'unauthorized'},401);
  if(req.method!=='POST'||!req.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'json_required'},400);
  const input=await req.text();
  if(utf.encode(input).length>96000)return json({error:'too_large'},413);
  let data;
  try{data=JSON.parse(input)}catch{return json({error:'invalid_json'},400)}
  const {archive,round,question,answer}=data||{};
  if(!/^[a-zA-Z0-9_-]{12,64}$/.test(archive)||typeof archive!=='string'||
     !Number.isSafeInteger(round)||round<1||round>100000||
     ![question,answer].every(t=>typeof t==='string'&&t.trim()&&t.length<=32000)||
     Object.keys(data).length!==4)return json({error:'invalid_pair'},400);
  if(/-----BEGIN .*PRIVATE KEY-----|\b(?:sk-|ghp_|github_pat_|Bearer\s+)[A-Za-z0-9_.-]{12,}|(?:密码|口令|连接码|密钥|password|api[_ -]?key|pin)\s*(?:是|[:=：])\s*\S+|\b[a-f0-9]{48,64}\b/i.test(question+'\n'+answer))return json({error:'possible_secret'},422);
  const pair={archive,round,question,answer};
  const mac=await crypto.subtle.importKey('raw',utf.encode(env.SEND_HASH),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const h=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',mac,utf.encode('action/v1/'+JSON.stringify(pair)))),b=>b.toString(16).padStart(2,'0')).join('');
  const id=[h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20,32)].join('-');
  const duplicate=()=>json({status:'duplicate',archive,round,receipt:id});
  if(await db.prepare("SELECT 1 FROM vault WHERE id=? UNION ALL SELECT 1 FROM delivery WHERE id=? LIMIT 1").bind(id,id).first())return duplicate();
  const keys=await db.prepare("SELECT box FROM delivery WHERE id='keys'").first();
  if(!keys)return json({error:'no_delivery_key'},503);
  const pk=await crypto.subtle.importKey('jwk',JSON.parse(keys.box).pub,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
  const raw=hexKey();
  const wrapped=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.encrypt({name:'RSA-OAEP'},pk,hexData(raw)))));
  const body=await encodeBox(raw,'send/'+id,{actionPair:pair});
  const result=await db.prepare('INSERT OR IGNORE INTO delivery SELECT ?,? WHERE (SELECT count(*) FROM delivery)<201').bind(id,JSON.stringify({wrapped,body})).run();
  if(result.meta.changes)return json({status:'queued',archive,round,receipt:id});
  if(await db.prepare('SELECT 1 FROM delivery WHERE id=?').bind(id).first())return duplicate();
  return json({error:'queue_full'},409);
}
