'use strict';
/* ============================================================
 * B 分支 · 本地授权桩 (local auth stub) v3
 * 目的：剥离远程授权与上报，保留原版全部业务功能
 * 原则：不联网 / 不上报 / 不修改任何原厂逻辑文件
 *
 * v3 变更（2026-10-23 03:20）：parse() 以 raw 明文为主，缓存只作兜底
 * ------------------------------------------------------------
 * 链路：driver(注入微信) → relay(/api/source) → auth.parse({kind,raw,meta})
 *       → 期望返回 {ok:true, kind:'detail', count:N, items:[...]}
 *
 * v2 的错误：把 raw 当成「请求 ID 列表」，只拿 id 去查本地缓存文件，
 *            于是 raw 里本来已经带着的 info/productSkus 被丢掉了；
 *            没缓存过的商品必然 count=0 → driver 报「服务器解析失败」。
 *
 * v3 的正确做法（三条路，按优先级）：
 *   ① raw 里已经是完整商品（含 info / productSkus / title）→ 直接规范化返回
 *   ② raw 只是 ID 列表 → 用 ID 去本地缓存目录查已抓过的商品 JSON
 *   ③ 两者都没有 → count=0（诚实返回空，不联网、不编造）
 *
 * 另外：每个 raw 都落一份样本到 04_logs\raw-samples\，用于确认 driver 真实送来的形状。
 *
 * 缓存目录：COLLECTOR_OUTPUT（环境变量）\指定链接解析\
 * 回滚：用同目录 authClient.js.v2 覆盖本文件即可
 * ============================================================ */
const fs = require('fs');
const path = require('path');

const LAB = 'D:\\huluwa_reuse_lab';
const DUMP = path.join(LAB, '02_audit', 'server-scripts-dump.json');
const LOG = path.join(LAB, '04_logs', 'auth-stub.log');
const SAMPLES = path.join(LAB, '04_logs', 'raw-samples');
const FAR_EXPIRE = 4102415999;          // 2099-12-31，远期有效
const SAMPLE_KEEP = 60;                 // 最多保留多少份 raw 样本
const RAW_STR_LIMIT = 4 * 1024 * 1024;  // 单条 raw 落样上限，防爆盘

function log(m) {
  try { fs.appendFileSync(LOG, '[' + new Date().toISOString() + '] ' + m + '\n'); } catch (e) {}
}

let cfg = { enabled: true, server: 'LOCAL-STUB', serverPub: 'LOCAL-STUB', appVersion: '1.0.1.3' };
let state = {
  loaded: false, token: 'B-LOCAL', machine: 'B-LOCAL-STUB', expireAt: FAR_EXPIRE, version: '',
  scripts: null, scriptVersion: 0, scriptKey: '', scriptEnc: false,
  lastError: '', update: null, speed: null,
};

/* ---------- 本地缓存目录 ---------- */
function cacheDirs() {
  const out = [];
  try {
    if (process.env.COLLECTOR_OUTPUT) out.push(path.join(process.env.COLLECTOR_OUTPUT, '指定链接解析'));
  } catch (e) {}
  out.push('G:\\Users\\Administrator\\Documents\\葫芦娃采集数据\\指定链接解析');
  return out;
}

function readCache(id) {
  for (const dir of cacheDirs()) {
    const f = path.join(dir, id + '.json');
    try {
      if (fs.existsSync(f)) {
        const d = JSON.parse(fs.readFileSync(f, 'utf8'));
        if (d && typeof d === 'object') return d;
      }
    } catch (e) { log('cache read fail ' + id + ': ' + e.message); }
  }
  return null;
}

/* ---------- raw 落样（诊断用，可用 HULUWA_NO_SAMPLE=1 关闭） ---------- */
let sampleCount = 0;
function dumpSample(kind, raw) {
  if (process.env.HULUWA_NO_SAMPLE === '1') return;
  if (sampleCount > 200) return;            // 单进程上限
  try {
    fs.mkdirSync(SAMPLES, { recursive: true });
    const files = fs.readdirSync(SAMPLES).filter((f) => f.endsWith('.json')).sort();
    while (files.length >= SAMPLE_KEEP) {
      try { fs.unlinkSync(path.join(SAMPLES, files.shift())); } catch (e) { break; }
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    let body;
    try { body = JSON.stringify(raw, null, 2); } catch (e) { body = String(raw); }
    if (body == null) body = 'null';
    if (body.length > RAW_STR_LIMIT) body = body.slice(0, RAW_STR_LIMIT) + '\n...TRUNCATED';
    fs.writeFileSync(path.join(SAMPLES, kind + '-' + stamp + '.json'), body, 'utf8');
    sampleCount++;
  } catch (e) { log('dumpSample fail: ' + e.message); }
}

/* ---------- 判定：这是不是一件已经带数据的商品 ---------- */
function looksLikeProduct(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
  const id = o.productId || o.pid || o.id || (o.productKey && o.productKey.productId);
  if (!id) return false;
  return !!(o.info || o.title || o.productSkus || o.product || o.name);
}

/* 取一件商品的 id */
function itemId(o) {
  if (!o || typeof o !== 'object') return '';
  const v = o.productId || o.pid || o.id ||
            (o.productKey && o.productKey.productId) ||
            (o.product && o.product.baseInfo && o.product.baseInfo.productId);
  return v == null ? '' : String(v).trim();
}

/* 取一件商品的 appid */
function itemAppid(o) {
  if (!o || typeof o !== 'object') return '';
  const v = o.appid || o.appId ||
            (o.productKey && o.productKey.appid) ||
            (o.info && o.info.appid) || '';
  return v == null ? '' : String(v).trim();
}

/* 把一件商品整理成 driver 认识的最小结构：{productId, appid, info, productSkus} */
function shapeProduct(o) {
  const productId = itemId(o);
  if (!productId) return null;
  // 已经是 detail.batch 产出的形状
  if (o.info || o.productSkus) {
    return {
      productId,
      appid: itemAppid(o),
      info: o.info || {},
      productSkus: o.productSkus || [],
    };
  }
  // 嵌在 product 里（GetProductFirstScreen 的原始响应）
  if (o.product && (o.product.info || o.product.baseInfo)) {
    return {
      productId,
      appid: itemAppid(o),
      info: o.product.info || o.product.baseInfo || {},
      productSkus: o.product.productSkus || [],
    };
  }
  // 只有 title 之类，包一层 info 交给 driver
  return {
    productId,
    appid: itemAppid(o),
    info: o,
    productSkus: o.productSkus || o.skus || [],
  };
}

/* 从任意候选数组里挑出「带数据的商品」 */
function pickProducts(arr, out) {
  let n = 0;
  for (const el of arr) {
    if (looksLikeProduct(el)) {
      const p = shapeProduct(el);
      if (p) { out.push(p); n++; }
    }
  }
  return n;
}

const ARR_KEYS = ['items', 'list', 'data', 'result', 'products', 'respData', 'productList'];

/* 从 raw 里找出所有「候选商品数组」 —— 不管嵌几层 */
function collectProductArrays(node, out, depth) {
  if (node == null || depth > 6) return;
  if (Array.isArray(node)) {
    pickProducts(node, out);
    for (const el of node) {
      if (el && typeof el === 'object') collectProductArrays(el, out, depth + 1);
    }
    return;
  }
  if (typeof node === 'object') {
    for (const k of Object.keys(node)) {
      const v = node[k];
      if (v && typeof v === 'object') collectProductArrays(v, out, depth + 1);
    }
  }
}

/* 从 raw 里抠出 ID 列表（raw 只有请求参数时走这条） */
function collectIds(raw) {
  const ids = [];
  const push = (id, appid) => {
    const s = String(id == null ? '' : id).trim();
    if (s && /^\d{6,}$/.test(s)) ids.push({ id: s, appid: String(appid || '').trim() });
  };
  const walk = (o, depth) => {
    if (o == null || depth > 6) return;
    if (typeof o === 'string' || typeof o === 'number') {
      const s = String(o);
      const m = s.match(/^\s*(\d{6,})\s*$/);
      if (m) push(m[1], '');
      return;
    }
    if (Array.isArray(o)) { o.forEach((x) => walk(x, depth + 1)); return; }
    if (typeof o === 'object') {
      const id = o.i != null ? o.i : (o.productId != null ? o.productId : (o.id != null ? o.id : null));
      if (id != null) push(id, o.a != null ? o.a : (o.appid || ''));
      else {
        for (const k of ['reqList', 'items', 'list', 'products', 'productKey']) {
          if (o[k] != null) walk(o[k], depth + 1);
        }
      }
    }
  };
  walk(raw, 0);
  return ids;
}

/* ---------- 生命周期桩 ---------- */
function loadConfig(dir, allowOverride) {
  state.machine = 'B-LOCAL-STUB';
  state.expireAt = FAR_EXPIRE;
  state.loaded = true;
  try {
    const d = JSON.parse(fs.readFileSync(DUMP, 'utf8'));
    if (d && d.scripts && Object.keys(d.scripts).length) {
      state.scripts = d.scripts;
      state.scriptKey = d.scriptKey || '';
      state.scriptVersion = d.scriptVersion || 0;
      state.scriptEnc = !!d.scriptEnc;
      log('loadConfig: 载入本地脚本 ' + Object.keys(d.scripts).length + ' 段 (ver=' + state.scriptVersion + ')');
    } else { log('loadConfig: dump 无脚本'); }
  } catch (e) { log('loadConfig: dump 读取失败 ' + e.message); }
  log('loadConfig ok, expireAt=' + FAR_EXPIRE);
  return cfg;
}

function isEnabled() { return true; }

function login(code) {
  log('login(local) card=' + String(code || '').slice(0, 4) + '****');
  state.token = 'B-LOCAL-' + Date.now().toString(36);
  state.expireAt = FAR_EXPIRE;
  state.lastError = '';
  state.update = { latest: '', minimum: '', updateURL: '', updateNotes: '', notice: '', mustUpdate: false };
  return Promise.resolve({ ok: true, token: state.token, expireAt: FAR_EXPIRE, mustUpdate: false, notice: '' });
}
function unbind() { log('unbind(local)'); return Promise.resolve({ ok: true }); }
function heartbeat() { return Promise.resolve({ ok: true, notice: '', speed: null }); }
/* 所有上报（含 detectSniffers 的抓包检测上报 + 截图）在此被吞掉 */
function report(kind, detail) { log('report(swallowed) kind=' + kind + ' detail=' + String(detail || '').slice(0, 120)); return Promise.resolve({ ok: true }); }
function fetchScripts() {
  if (state.scripts && Object.keys(state.scripts).length) {
    log('fetchScripts → 本地 ' + Object.keys(state.scripts).length + ' 段');
    return Promise.resolve(state.scripts);
  }
  log('fetchScripts → 无脚本');
  return Promise.resolve(null);
}

/* ---------- 把 raw 变成原版落盘格式（37 字段） ---------- */
/* driver 会把我返回的 items 原样落盘，所以这里必须吐「成品」，
 * 而不是把 raw 的 {productId,appid,info,productSkus} 直接透传。 */
const RAW_WHITELIST = ['afterSaleInfo','barCodeType','brandId','canAddShopBag','canAddUserFavory',
  'canGenOrder','canGiveGroupPresent','canGivePresent','category','customConfig','deliverMethod',
  'detail','expressInfo','extraService','givePresentInfo','headImg','headImgInfos','hideBottomBar',
  'iconTags','isDuplicatedInShop','lastEditDraftTime','lastUpdateUseruin','listingTime',
  'maxPresaleEndTime','nodeCatId','orderIconTags','originNodeCatId','originUploadSource','param',
  'presaleTag','presaleTagType','productHeadimgInfo','productSaleAttrs','productType','recommendBrand',
  'releaseMode','serviceDesc','shortTitle','showPresentBtn','skuIdList','skuList','snapshotInfo',
  'spuCode','spuLimited','spuTotalStock','subTitle','title','totalSoldNum','totalStockNum','uniqueId','uploadSource',
  'headVideoInfo'];

function fen2yuanStr(v) {              // 27100 -> "271.00"
  const n = Number(v);
  return isNaN(n) ? '' : (n / 100).toFixed(2);
}
function fen2yuan(v) {                 // 27100 -> 271
  const n = Number(v);
  return isNaN(n) ? 0 : Math.round(n / 100 * 100) / 100;
}

/* 从 productSkus 取每个 SKU 的属性名值对，如 ["颜色","蓝色"] */
function skuValues(sku) {
  const out = [];
  const sp = (sku && sku.productSkuInfo && sku.productSkuInfo.saleParam) || [];
  for (const p of sp) {
    for (const c of (p.categorys || [])) {
      if (c && c.name != null) out.push(String(c.name));
    }
  }
  return out;
}

/* 抽出商品视频地址：可播放 > 源地址 > H265，去重保序。
 * 来源优先级：detail.batch 补丁直给的 videoUrls → item.headVideoInfo → info.headVideoInfo
 * 注意：headVideoInfo 在真实数据里既可能是对象，也可能是「对象数组」，两种都要吃。 */
function videoUrlsOf(item, info) {
  const out = [];
  const push = (u) => {
    const s = String(u == null ? '' : u).trim();
    if (!s || !/^https?:\/\//i.test(s)) return;
    if (out.indexOf(s) < 0) out.push(s);
  };
  const eat = (h) => {
    if (!h) return;
    if (Array.isArray(h)) { h.forEach(eat); return; }
    if (typeof h !== 'object') return;
    push(h.playableVideoUrl);
    push(h.videoUrl);
    push(h.videoH265Url);
    push(h.h264Url);
  };
  if (item && Array.isArray(item.videoUrls)) item.videoUrls.forEach(push);
  if (item) eat(item.headVideoInfo);
  if (info) eat(info.headVideoInfo);
  return out;
}

function buildProduct(item) {
  const info = (item && item.info) || {};
  const skus = (item && item.productSkus) || info.productSkus || [];
  const L = info.skuList || {};

  const saleAttrs = (info.productSaleAttrs || []).map(function (a) {
    return { key: a.key, values: (a.items || []).map(function (i) { return i.value; }) };
  });
  const saleAttrsText = saleAttrs.map(function (a) {
    return a.key + ':' + a.values.join('/');
  }).join(' | ');

  const skuAttrs = [];
  const skuSpecs = [];
  for (const s of skus) {
    const skuId = (s.skuKey && s.skuKey.skuId) || s.skuId || '';
    const vals = skuValues(s);
    const price = (s.productSkuInfo && s.productSkuInfo.salePrice);
    skuAttrs.push({ skuId: skuId, values: vals });
    skuSpecs.push({
      originPrice: fen2yuanStr(price),
      price: fen2yuanStr(price),
      skuId: skuId,
      spec: vals.length >= 2 ? (vals[0] + ':' + vals.slice(1).join('/')) : vals.join('/'),
    });
  }

  const raw = {};
  for (const k of RAW_WHITELIST) { if (info[k] !== undefined) raw[k] = info[k]; }
  raw.productSkus = skus;

  // 服务承诺：有售后信息即视为标准承诺（无售后信息则留空，不编造）
  const services = info.afterSaleInfo ? '7天无理由/极速退款/换货' : '';

  return {
    _raw: raw,
    _src: 'detail',
    appid: item.appid || '',
    brandId: info.brandId || '',
    catId: (info.category || []).map(function (c) { return c.catId; }).filter(Boolean).join('/'),
    detailImgCount: (((info.detail || {}).detailImg) || []).length,
    estimatePrice_yuan: fen2yuanStr(L.estimatePrice),
    headImg: info.headImg || [],
    headImgs: info.headImg || [],
    itemId: item.productId,
    listingTime: info.listingTime || '',
    maxPrice: fen2yuan(L.maxPrice),
    maxPrice_yuan: fen2yuanStr(L.maxPrice),
    minDiscountPrice: fen2yuan(L.discountedPrice),
    minEstimatePrice: fen2yuan(L.estimatePrice),
    minPrice: fen2yuan(L.minPrice),
    minPrice_yuan: fen2yuanStr(L.minPrice),
    params: '',
    productId: item.productId,
    saleAttrs: saleAttrs,
    saleAttrsText: saleAttrsText,
    services: services,
    shortTitle: info.shortTitle || '',
    skuAttrs: skuAttrs,
    skuCount: (((info.skuIdList || {}).skuIds) || []).length,
    skuSpecs: skuSpecs,
    subTitle: info.subTitle || '',
    title: info.title || '',
    totalOrder: info.totalOrderNum || '',
    totalSold: info.totalSoldNum || '',
    totalStock: info.totalStockNum || '',
    totalVisit: info.totalVisitNum || '',
    videoUrls: videoUrlsOf(item, info),
    evalCount: 0,
    evalGood: 0,
    evalBad: 0,
    evalImg: 0,
  };
}

/* ---------- 核心：本地解析 ---------- */
async function parse(o) {
  const kind = (o && o.kind) || '';
  let raw = (o && o.raw) != null ? o.raw : null;

  dumpSample(kind || 'unknown', raw);

  // raw 可能是 JSON 字符串，先尝试解析
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (t && (t[0] === '[' || t[0] === '{')) {
      try { raw = JSON.parse(t); } catch (e) { /* 保持原样 */ }
    }
  }

  if (kind !== 'detail' && kind !== 'mem') {
    log('parse(local) 未知 kind=' + kind);
  }

  // ① raw 本身就是带数据的商品
  //    kind=mem 时 raw 是单件对象 {productId, info, productSkus}，不是数组
  const items = [];
  if (looksLikeProduct(raw)) items.push(raw);
  else collectProductArrays(raw, items, 0);

  // ② raw 只是 ID → 查本地缓存
  let viaCache = 0;
  const missed = [];
  if (items.length === 0) {
    const ids = collectIds(raw);
    const seen = new Set();
    for (const it of ids) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      const d = readCache(it.id);
      if (d) { items.push(d); viaCache++; } else missed.push(it.id);
    }
  }

  // ③ 按 productId 去重 + 转成原版落盘格式
  const uniq = [];
  const seenId = new Set();
  for (const p of items) {
    const shaped = shapeProduct(p) || p;
    const pid = itemId(shaped);
    if (!pid || seenId.has(pid)) continue;
    seenId.add(pid);
    // 已经是原版成品（缓存文件自带 _raw + title）→ 原样透传，不二次包装
    if (p._raw && p.title !== undefined) { uniq.push(p); continue; }
    uniq.push(buildProduct(shaped));
  }

  log('parse(local) kind=' + kind + ' raw件=' + items.length + ' 缓存件=' + viaCache +
      ' 去重后=' + uniq.length + (missed.length ? ' 未命中=' + missed.slice(0, 5).join(',') : ''));

  return { ok: true, kind: kind, count: uniq.length, items: uniq };
}

function getUpdateInfo() { return Object.assign({ appVersion: cfg.appVersion, server: 'LOCAL-STUB' }, state.update || {}); }
function setAppVersion(v) { if (v) cfg.appVersion = String(v); }

module.exports = {
  loadConfig, isEnabled, login, unbind, heartbeat, report, fetchScripts, parse,
  getUpdateInfo, setAppVersion,
  getState: () => state,
  getConfig: () => cfg,
  getMachine: () => state.machine,
};
