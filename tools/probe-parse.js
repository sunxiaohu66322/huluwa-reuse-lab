const fs=require('fs');
const s=fs.readFileSync(process.argv[2],'utf8');
for(const k of ['parse','onSessionLost','showLoginWindow','g_scripts']){
  let i=-1,n=0;
  while((i=s.indexOf(k,i+1))>-1 && n<5){
    n++;
    console.log('=== ['+k+'] @'+i+' ===');
    console.log(s.slice(Math.max(0,i-200), i+320).replace(/\s+/g,' '));
    console.log('');
  }
}
