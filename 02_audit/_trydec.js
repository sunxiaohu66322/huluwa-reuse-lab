const fs=require('fs'), crypto=require('crypto'), path=require('path');
const d=JSON.parse(fs.readFileSync('D:\\huluwa_reuse_lab\\02_audit\\server-scripts-dump.json','utf8'));
console.log('scriptKey len=' + (d.scriptKey||'').length + ' val=' + (d.scriptKey||'').slice(0,20) + '...');
console.log('scriptEnc=' + d.scriptEnc + ' scriptVersion=' + d.scriptVersion);
console.log('keys=' + JSON.stringify(d.keys));
const keys=[];
if(d.scriptKey) keys.push(Buffer.from(d.scriptKey,'hex'));
if(d.scriptKey) keys.push(Buffer.from(d.scriptKey,'base64'));
if(/^[0-9a-f]{64}$/i.test(d.scriptKey||'')) keys.push(Buffer.from(d.scriptKey,'hex'));
function open(key,env){
  const buf=Buffer.from(env,'base64');
  const iv=buf.subarray(0,12), tag=buf.subarray(buf.length-16), ct=buf.subarray(12,buf.length-16);
  const dec=crypto.createDecipheriv('aes-256-gcm',key,iv);
  dec.setAuthTag(tag);
  return Buffer.concat([dec.update(ct),dec.final()]).toString('utf8');
}
let ok=0;
for(const k of Object.keys(d.scripts)){
  const v=d.scripts[k];
  const body=v.startsWith('ENC1:')?v.slice(5):v;
  let done=false;
  for(let i=0;i<keys.length;i++){
    try{ const out=open(keys[i],body); console.log('OK key#'+i+' '+k+' -> '+out.length+' chars'); fs.writeFileSync(path.join('D:\\huluwa_reuse_lab\\02_audit','dec_'+k+'.js'),out); ok++; done=true; break; }catch(e){}
  }
  if(!done) console.log('FAIL '+k+' ('+body.length+' b64)');
}
console.log('decrypted '+ok+'/'+Object.keys(d.scripts).length);
