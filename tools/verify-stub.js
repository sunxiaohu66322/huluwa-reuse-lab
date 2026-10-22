const path=require('path');
const A='D:\\huluwa_reuse_lab\\app_reuse\\resources\\app\\src\\auth\\authClient.js';
const a=require(A);
const cfg=a.loadConfig('D:\\huluwa_reuse_lab\\app_reuse',true);
console.log('isEnabled =', a.isEnabled());
console.log('machine   =', a.getMachine(), ' expireAt =', a.getState().expireAt);
console.log('scripts   =', a.getState().scripts?Object.keys(a.getState().scripts).length+' 段':'null');
(async()=>{
  const r=await a.login('QBQF8BQF7AFVQMRM');
  console.log('login     =', JSON.stringify(r).slice(0,120));
  const s=await a.fetchScripts();
  console.log('fetchScripts keys =', s?Object.keys(s).join(','):'null');
  const p=await a.parse({kind:'kw.extract',raw:{x:1}});
  console.log('parse     =', JSON.stringify(p));
  const rb=await a.heartbeat();
  console.log('heartbeat =', JSON.stringify(rb));
  console.log('report    =', JSON.stringify(await a.report('test','should be swallowed')));
})();
