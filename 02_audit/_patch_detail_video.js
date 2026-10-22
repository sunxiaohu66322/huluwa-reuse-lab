// 给 detail.batch 打补丁：追加「取商品视频」能力
// 用法: node _patch_detail_video.js [--dry]
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DUMP = 'D:\\huluwa_reuse_lab\\02_audit\\server-scripts-dump.json';
const DRY = process.argv.includes('--dry');

const d = JSON.parse(fs.readFileSync(DUMP, 'utf8'));
const key = Buffer.from(d.scriptKey, 'hex');
console.log('dump:', DUMP);
console.log('scriptKey len:', key.length, 'bytes  scriptEnc:', d.scriptEnc, ' scripts:', Object.keys(d.scripts).length);

function dec(s) {
  const b64 = String(s).replace(/^ENC1:/, '');
  const buf = Buffer.from(b64, 'base64');
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(buf.length - 16);
  const ct = buf.subarray(12, buf.length - 16);
  const x = crypto.createDecipheriv('aes-256-gcm', key, iv);
  x.setAuthTag(tag);
  return Buffer.concat([x.update(ct), x.final()]).toString('utf8');
}

function enc(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  const tag = c.getAuthTag();
  return 'ENC1:' + Buffer.concat([iv, ct, tag]).toString('base64');
}

// ---------- 新的 detail.batch ----------
// 在原有「GetProductFirstScreen 拿基础信息」之后，若商品没有视频，
// 依次试其它能带出 headVideoInfo 的接口/参数，取到就合并。
const NEW_DETAIL_BATCH = `(function(){/*16c6d62b-video*/
  try{
    var ITEMS=__ITEMS__;
    var S=globalThis.__LBDET={done:false,err:'',got:0,total:ITEMS.length,js:'',n:0};
    var pl=require('main/common/cgi/productLogic/request');var g=(pl&&pl.default)||pl;
    var reqList=ITEMS.map(function(it){return {productKey:{productId:String(it.i),appid:String(it.a||'')}};});
    var dbg=[];

    function vidOf(node){
      if(!node||typeof node!=='object')return null;
      var h=null;
      if(node.headVideoInfo&&typeof node.headVideoInfo==='object')h=node.headVideoInfo;
      else if(node.info&&node.info.headVideoInfo&&typeof node.info.headVideoInfo==='object')h=node.info.headVideoInfo;
      if(!h)return null;
      var u=h.playableVideoUrl||h.videoUrl||h.videoH265Url||h.h264Url||'';
      if(!u)return null;
      var arr=[];if(h.playableVideoUrl)arr.push(h.playableVideoUrl);if(h.videoUrl&&arr.indexOf(h.videoUrl)<0)arr.push(h.videoUrl);
      return {info:h,urls:arr};
    }

    // 候选接口：原接口拿不到视频时依次尝试
    var CANDS=[
      {m:'GetProductDetail2',s:0},
      {m:'GetProductDetail',s:0},
      {m:'GetProductFirstScreen',s:1},
      {m:'GetProductFirstScreen',s:2}
    ];

    function fetchCand(idx){
      if(idx>=CANDS.length)return Promise.resolve({});
      var c=CANDS[idx];
      var data={scene:c.s,reqList:reqList};
      return g({method:c.m,data:data}).then(function(rr){
        var list=(rr&&rr.list)||[];
        var acc={};var got=0;
        for(var k=0;k<list.length;k++){
          var e=list[k];if(!e||e.errcode)continue;
          var pid=String((e.productKey&&e.productKey.productId)||'');
          var v=vidOf(e.product||e);
          if(v&&pid){acc[pid]=v;got++;}
        }
        dbg.push(c.m+'/scene'+c.s+' -> '+got+'/'+list.length);
        if(got)return acc;
        return fetchCand(idx+1);
      }).catch(function(err){
        dbg.push(c.m+'/scene'+c.s+' !! '+String((err&&err.message)||err).slice(0,60));
        return fetchCand(idx+1);
      });
    }

    g({method:'GetProductFirstScreen',data:{scene:0,reqList:reqList}}).then(function(rr){
      var list=(rr&&rr.list)||[];var out=[];
      for(var k=0;k<list.length;k++){
        var e=list[k];if(!e||e.errcode)continue;
        var pid=(e.productKey&&e.productKey.productId)||(ITEMS[k]&&ITEMS[k].i);
        var p=e.product;if(!p||!p.info||!p.info.title)continue;
        var item={productId:String(pid),appid:String((e.productKey&&e.productKey.appid)||(ITEMS[k]&&ITEMS[k].a)||''),info:p.info,productSkus:p.productSkus||[]};
        var v0=vidOf(p);
        if(v0){item.headVideoInfo=v0.info;item.videoUrls=v0.urls;}
        out.push(item);
      }
      var need=out.filter(function(x){return !x.videoUrls||!x.videoUrls.length;});
      if(!need.length){
        dbg.push('FirstScreen 已自带视频 x'+out.length);
        S.got=out.length;S.js=JSON.stringify(out);S.n=S.js.length;S.done=true;return;
      }
      dbg.push('待补视频 '+need.length+'/'+out.length);
      return fetchCand(0).then(function(map){
        var filled=0;
        out.forEach(function(x){
          if(x.videoUrls&&x.videoUrls.length)return;
          var m=map[x.productId];
          if(m){x.headVideoInfo=m.info;x.videoUrls=m.urls;filled++;}
        });
        dbg.push('补到视频 '+filled+'/'+need.length);
        out.forEach(function(x){x._vidDbg=dbg.join(' ; ');});
        S.got=out.length;S.js=JSON.stringify(out);S.n=S.js.length;S.done=true;
      }).catch(function(err){
        dbg.push('补视频失败 '+String((err&&err.message)||err).slice(0,80));
        out.forEach(function(x){x._vidDbg=dbg.join(' ; ');});
        S.got=out.length;S.js=JSON.stringify(out);S.n=S.js.length;S.done=true;
      });
    }).catch(function(e){S.err=String((e&&e.message)||e);S.done=true;});
  }catch(e){globalThis.__LBDET={done:true,err:'outer:'+(e&&e.message),js:'',n:0,got:0,total:0};}
  return 'ok';
})()`;

// ---------- 执行 ----------
const plain = {};
for (const [name, val] of Object.entries(d.scripts)) {
  try { plain[name] = dec(val); } catch (e) { console.log('DEC FAIL', name, e.message); plain[name] = null; }
}
console.log('\n解密成功:', Object.values(plain).filter(Boolean).length, '/', Object.keys(plain).length);
console.log('原 detail.batch 明文长度:', (plain['detail.batch'] || '').length);
console.log('原 detail.batch 含 headVideoInfo:', (plain['detail.batch'] || '').includes('headVideoInfo'));

if (DRY) {
  console.log('\n[dry] 新 detail.batch 长度:', NEW_DETAIL_BATCH.length);
  console.log('[dry] 未写回');
  process.exit(0);
}

// 备份
const bak = DUMP + '.bak-' + new Date().toISOString().replace(/[:.]/g, '-');
fs.copyFileSync(DUMP, bak);
console.log('\n已备份:', bak);

// 替换并重新加密
d.scripts['detail.batch'] = enc(NEW_DETAIL_BATCH);
d.fetchedAt = new Date().toISOString();
// 校验能解回
const back = dec(d.scripts['detail.batch']);
if (back !== NEW_DETAIL_BATCH) { console.error('!! 加密回读不一致，未写回'); process.exit(1); }

fs.writeFileSync(DUMP, JSON.stringify(d, null, 2), 'utf8');
console.log('已写回 dump');
console.log('校验：重新解密 detail.batch 长度 =', back.length, ' 含 headVideoInfo =', back.includes('headVideoInfo'));
