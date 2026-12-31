import {readFileSync,writeFileSync} from 'node:fs';
import {createHash,randomInt,publicEncrypt,createPublicKey} from 'node:crypto';
export function provision(pub,token,pin){
  const box=publicEncrypt({key:createPublicKey({key:pub,format:'jwk'}),oaepHash:'sha256',oaepLabel:Buffer.from('shiji-login-v1')},Buffer.from(token));
  return {LOGIN_BOX:box.toString('base64'),LOGIN_HASH:createHash('sha256').update(pin).digest('hex')};
}
if(import.meta.main){
  const token=readFileSync('../device-code.txt','utf8').trim();
  const resp=await fetch('https://shiji-ea0cd6cd.cenjing.workers.dev/api/delivery-key',{redirect:'error',headers:{Authorization:'Bearer '+token}});
  if(!resp.ok)throw Error('Unable to retrieve registered key');
  const {pub}=JSON.parse((await resp.json()).box);
  const pin=String(randomInt(100000,1000000));
  const values=provision(pub,token,pin);
  writeFileSync('../shiji-pin.txt',pin,{mode:0o600,flag:'wx'});
  writeFileSync('../scratch/login-vars.json',JSON.stringify(values),{mode:0o600,flag:'wx'});
}
