const fs=require('fs');
const s=fs.readFileSync(process.argv[2],'utf8');
const keys=['authClient','isEnabled','heartbeat','fetchScripts','expireAt','loginWindow','machineId','notice'];
for(const k of keys){
  let i=-1,n=0;
  while((i=s.indexOf(k,i+1))>-1 && n<3){
    n++;
    console.log('=== ['+k+'] @'+i+' ===');
    console.log(s.slice(Math.max(0,i-180), i+280).replace(/\s+/g,' '));
    console.log('');
  }
}
console.log('LEN', s.length);
