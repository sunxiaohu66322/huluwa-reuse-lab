const path=require('path');
const D='D:\\huluwa_reuse_lab\\app_reuse\\resources\\app\\src\\auth\\';
for(const f of ['loginWindow.js','updater.js']){
  try{
    const m=require(D+f);
    console.log(f+' → exports: '+Object.keys(m).join(', '));
  }catch(e){ console.log(f+' → require 失败: '+e.message.slice(0,120)); }
}
