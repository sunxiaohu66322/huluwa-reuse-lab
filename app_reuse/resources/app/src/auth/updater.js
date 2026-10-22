'use strict';
/* B 分支 · 更新检查本地桩 —— 不联网、不下载、不强制更新 */
const fs = require('fs');
const LOG = 'D:\\huluwa_reuse_lab\\04_logs\\auth-stub.log';
function log(m){ try{ fs.appendFileSync(LOG, '['+new Date().toISOString()+'] [updater] '+m+'\n'); }catch(e){} }
function verLess(a, b){
  const pa = String(a||'').split('.').map(n=>parseInt(n,10)||0);
  const pb = String(b||'').split('.').map(n=>parseInt(n,10)||0);
  for(let i=0;i<Math.max(pa.length,pb.length);i++){ const x=pa[i]||0,y=pb[i]||0; if(x<y) return true; if(x>y) return false; }
  return false;
}
async function checkAndUpdate(info, icon, logger){
  log('checkAndUpdate(local) 跳过远程检查 appVersion=' + (info&&info.appVersion));
  return 'ok';
}
async function _downloadFile(){ log('_downloadFile(local) 跳过'); return false; }
module.exports = { checkAndUpdate, verLess, _downloadFile };
