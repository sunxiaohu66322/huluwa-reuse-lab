const fs=require('fs');
const s=fs.readFileSync(process.argv[2],'utf8');
for(const k of ['g_scripts=','g_scripts =','afterLogin','booting']){
  let i=-1,n=0;
  while((i=s.indexOf(k,i+1))>-1 && n<4){
    n++;
    console.log('=== ['+k+'] @'+i+' ===');
    console.log(s.slice(Math.max(0,i-260), i+420).replace(/\s+/g,' '));
    console.log('');
  }
}
