const a=require('./authClient.js');
a.loadConfig(__dirname,true);
(async()=>{
  for(const raw of ['10000063699119', [{i:'10000739114646',a:'wxff29d28164179111'}], [{productId:'99999999999999'}]]){
    const r=await a.parse({kind:'detail', raw});
    console.log('raw='+JSON.stringify(raw).slice(0,60)+' -> ok='+r.ok+' count='+r.count+' items='+(r.items?r.items.length:0)+(r.items&&r.items[0]?(' title='+String(r.items[0].title).slice(0,20)):''));
  }
  process.exit(0);
})();
