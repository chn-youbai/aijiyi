import {writeFileSync} from 'node:fs';
import {generateKeyPairSync,randomBytes,createHash} from 'node:crypto';
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:3072});
const token=randomBytes(24).toString('hex');
writeFileSync(process.argv[2],JSON.stringify({token,priv:privateKey.export({format:'jwk'})}),{flag:'wx',mode:0o600});
writeFileSync(process.argv[3],JSON.stringify({hash:createHash('sha256').update(token).digest('hex'),pub:publicKey.export({format:'jwk'})}),{flag:'wx'});
