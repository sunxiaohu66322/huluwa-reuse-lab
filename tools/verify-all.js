const D='D:\\huluwa_reuse_lab\\app_reuse\\resources\\app\\src\\auth\\';
for(const f of ['authClient.js','loginWindow.js','updater.js']){
  try{ const m=require(D+f); console.log(f+' → '+Object.keys(m).join(', ')); }
  catch(e){ console.log(f+' → 失败 '+e.message); }
}
(async()=>{
  const auth=require(D+'authClient.js'), lw=require(D+'loginWindow.js'), up=require(D+'updater.js');
  auth.loadConfig('D:\\huluwa_reuse_lab\\app_reuse',true);
  console.log('showLoginWindow →', await lw.showLoginWindow(null,null));
  console.log('checkAndUpdate  →', await up.checkAndUpdate({appVersion:'1.0.1.3'},null,null));
  console.log('readLastCard    →', lw.readLastCard().slice(0,4)+'****');
  console.log('scripts         →', Object.keys(auth.getState().scripts||{}).length+' 段');
})();
