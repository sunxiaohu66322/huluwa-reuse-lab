const fs=require('fs'),path=require('path');
const asar=process.argv[2], out=process.argv[3];
const buf=fs.readFileSync(asar);
const pickleLen=buf.readUInt32LE(4);
const jsonLen=buf.readUInt32LE(12);
const json=buf.toString('utf8',16,16+jsonLen);
const header=JSON.parse(json);
const dataStart=8+pickleLen;
function walk(node,rel){
  for(const name of Object.keys(node.files||{})){
    const n=node.files[name], p=path.join(rel,name);
    if(n.files){ fs.mkdirSync(path.join(out,p),{recursive:true}); walk(n,p); }
    else if(n.link){ console.log('LINK '+p+' -> '+n.link); }
    else {
      fs.mkdirSync(path.dirname(path.join(out,p)),{recursive:true});
      const start=dataStart+parseInt(n.offset);
      fs.writeFileSync(path.join(out,p), buf.slice(start,start+n.size));
      console.log(p+'  '+n.size);
    }
  }
}
walk(header,'');
