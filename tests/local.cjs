// Test harness: use Node 24 Web Crypto and SQLite with the Worker interface.
const {DatabaseSync}=require('node:sqlite'), http=require('node:http'),fs=require('node:fs'),cryptoNode=require('node:crypto');
const db=new DatabaseSync(':memory:');db.exec(fs.readFileSync('schema.sql','utf8'));
db.exec(fs.readFileSync('inbox.sql','utf8'));
crypto.subtle.timingSafeEqual=cryptoNode.timingSafeEqual;
db.exec(fs.readFileSync('grants.sql','utf8'));
db.exec(fs.readFileSync('pair.sql','utf8'));
db.exec(fs.readFileSync('approval.sql','utf8'));
db.exec(fs.readFileSync('actions.sql','utf8'));
db.exec(fs.readFileSync('login.sql','utf8'));
db.exec(fs.readFileSync('mcp.sql','utf8'));
const tmp=fs.mkdtempSync(require('node:os').tmpdir()+'/reader-');
process.env.SHIJI_READER=tmp+'/key';
require('node:child_process').execFileSync(process.execPath,['init-reader.mjs',tmp+'/key',tmp+'/pub']);
const reader=JSON.parse(fs.readFileSync(tmp+'/pub'));
const env={READ_HASH:reader.hash,READER_PUBLIC:JSON.stringify(reader.pub),SEND_HASH:cryptoNode.createHash('sha256').update('b'.repeat(48)).digest('hex'),ACCESS_HASH:cryptoNode.createHash('sha256').update('a'.repeat(48)).digest('hex'),DB:{
  prepare(sql){
    const stmt=db.prepare(sql);
    let params=[];
    return {bind(...a){params=a;return this},first(){return stmt.get(...params)},all(){return{results:stmt.all(...params)}},run(){return{meta:stmt.run(...params)}}};
  }
}};
const server=http.createServer(async(req,res)=>{
  let data=[];for await(const chunk of req)data.push(chunk);
  try{
    if(req.url==='/reader.html'){res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});res.end(fs.readFileSync('reader.html'));return}
    const worker=(await import('../bundle.mjs')).default;
    const r=await worker.fetch(new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,body:data.length?Buffer.concat(data):undefined}),env);
    res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
  }catch(e){console.error(e);res.writeHead(500);res.end()}
});
module.exports={db,server,env};
