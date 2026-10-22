'use strict';
/* B 分支 · 登录窗口本地桩 —— 不弹窗、不联网，自动视为已登录 */
const fs = require('fs');
const path = require('path');
const LOG = 'D:\\huluwa_reuse_lab\\04_logs\\auth-stub.log';
const DATA = process.env.APPDATA ? path.join(process.env.APPDATA, 'huluwa') : __dirname;
function log(m){ try{ fs.appendFileSync(LOG, '['+new Date().toISOString()+'] [loginWindow] '+m+'\n'); }catch(e){} }
function readLastCard(){ try{ return String(fs.readFileSync(path.join(DATA,'last-card.txt'),'utf8')||'').trim()||''; }catch(e){ return ''; } }
function readExpire(){ try{ return parseInt(String(fs.readFileSync(path.join(DATA,'last-expire.txt'),'utf8')).trim(),10)||0; }catch(e){ return 0; } }
function saveExpire(v){ try{ fs.mkdirSync(DATA,{recursive:true}); fs.writeFileSync(path.join(DATA,'last-expire.txt'), String(v||0),'utf8'); }catch(e){} }
async function showLoginWindow(icon, logger){
  const auth = require('./authClient');
  const card = readLastCard();
  log('showLoginWindow(local) 卡密=' + (card?card.slice(0,4)+'****':'无'));
  try {
    const r = await auth.login(card);
    if (r && r.ok) { saveExpire(r.expireAt||0); log('本地登录成功，直接返回 true'); return true; }
    log('本地登录返回 ok=false（桩不应发生）'); return true;
  } catch(e){ log('登录异常 '+e.message); return true; }
}
module.exports = { showLoginWindow, readLastCard, readExpire, saveExpire };
