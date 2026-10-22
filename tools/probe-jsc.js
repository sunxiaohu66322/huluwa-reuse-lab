const fs=require('fs');
const b=fs.readFileSync(process.argv[2]);
const s=b.toString('utf8');
function show(key,before,after){
  let i=s.indexOf(key);
  if(i<0){console.log('['+key+'] 未找到');return;}
  console.log('=== '+key+' @'+i+' ===');
  console.log(JSON.stringify(s.slice(Math.max(0,i-before), i+after)).slice(0,1800));
  console.log('');
}
show('extractScript',80,1200);
show('SHOP_EXTRACT_JS',80,900);
show('getCurrentPages',200,700);
