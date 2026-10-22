(function(){/*16c6d62b*/
  try{
    var ITEMS=__ITEMS__;
    var S=globalThis.__LBDET={done:false,err:'',got:0,total:ITEMS.length,js:'',n:0};
    var pl=require('main/common/cgi/productLogic/request');var g=(pl&&pl.default)||pl;
    var reqList=ITEMS.map(function(it){return {productKey:{productId:String(it.i),appid:String(it.a||'')}};});
    g({method:'GetProductFirstScreen',data:{scene:0,reqList:reqList}}).then(function(rr){
      var list=(rr&&rr.list)||[];var out=[];
      for(var k=0;k<list.length;k++){var e=list[k];if(!e||e.errcode)continue;var pid=(e.productKey&&e.productKey.productId)||(ITEMS[k]&&ITEMS[k].i);var p=e.product;if(!p||!p.info||!p.info.title)continue;out.push({productId:String(pid),appid:String((e.productKey&&e.productKey.appid)||(ITEMS[k]&&ITEMS[k].a)||''),info:p.info,productSkus:p.productSkus||[]});}
      S.got=out.length;S.js=JSON.stringify(out);S.n=S.js.length;S.done=true;
    }).catch(function(e){S.err=String((e&&e.message)||e);S.done=true;});
  }catch(e){globalThis.__LBDET={done:true,err:'outer:'+(e&&e.message),js:'',n:0,got:0};}
  return 'ok';
})()
