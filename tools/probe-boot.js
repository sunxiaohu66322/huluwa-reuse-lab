const fs=require('fs');
const s=fs.readFileSync(process.argv[2],'utf8');
// 打印 40000-43200 区间，观察 boot 分支结构
const seg=s.slice(39900,43200).replace(/\s+/g,' ');
// 按 ; 分句，便于阅读
seg.split(';').forEach((x,i)=>{ if(x.trim().length>8) console.log('['+i+'] '+x.trim().slice(0,300)); });
