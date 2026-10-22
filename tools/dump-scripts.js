// B 分支：用现有有效卡密登录一次，把服务器下发的真实脚本 dump 到本地（仅执行一次）
const fs=require('fs'), path=require('path');
const LAB='D:\\\\huluwa_reuse_lab';
const APP=path.join(LAB,'app_reuse','resources','app');
const LOG=path.join(LAB,'04_logs','dump.log');
function log(m){const s='['+new Date().toISOString()+'] '+m+'\n';try{fs.appendFileSync(LOG,s)}catch{};console.log(m);}

(async()=>{
  try{
    const auth=require(path.join(APP,'src','auth','authClient.js'));
    const cfg=auth.loadConfig(APP,false);
    log('loadConfig: server='+cfg.server+' enabled='+cfg.enabled+' ver='+cfg.appVersion);
    log('isEnabled='+auth.isEnabled()+'  machine='+auth.getMachine());
    const card=fs.readFileSync(path.join(process.env.APPDATA,'huluwa','last-card.txt'),'utf8').trim();
    log('使用卡密: '+card.slice(0,4)+'****'+card.slice(-4));
    const r=await auth.login(card);
    log('login → ok='+r.ok+' msg='+(r.msg||'')+' expireAt='+(r.expireAt||0));
    if(!r.ok) { log('登录失败，终止'); process.exit(2); }
    const st=auth.getState();
    log('state: expireAt='+st.expireAt+' version='+st.version+' scriptEnc='+st.scriptEnc);
    const s=await auth.fetchScripts();
    if(!s){ log('fetchScripts → null（服务器未下发）'); process.exit(3); }
    const out=path.join(LAB,'02_audit','server-scripts-dump.json');
    fs.writeFileSync(out, JSON.stringify({
      fetchedAt:new Date().toISOString(),
      appVersion:cfg.appVersion,
      server:cfg.server,
      scriptKey:st.scriptKey, scriptVersion:st.scriptVersion, scriptEnc:st.scriptEnc,
      keys:Object.keys(s),
      scripts:s
    },null,2),'utf8');
    log('★ 已保存 '+out+'  段数='+Object.keys(s).length);
    for(const k of Object.keys(s)) log('  - '+k+': '+String(s[k]).length+' 字符');
  }catch(e){ log('异常: '+(e&&e.stack||e)); process.exit(1); }
})();
