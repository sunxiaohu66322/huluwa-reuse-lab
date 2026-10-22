'use strict';
/* ============================================================
 * B 分支 · 本地授权桩 (local auth stub) v2
 * 目的：剥离远程授权与上报，保留原版全部业务功能
 * 原则：不联网 / 不上报 / 不修改任何原厂逻辑文件
 *
 * v2 变更（2026-10-23 03:00）：
 *   parse() 从「原样回传」改为「按 driver 契约本地解析」：
 *   driver → relay(/api/source) → auth.parse({kind,raw,meta}) → 期望
 *     {ok:true, kind, count:N, items:[...]}
 *   本地解析优先级：
 *     ① 本地缓存目录（已抓成功过的商品 JSON，原样回传）
 *     ② 命中则 count>0，driver 正常落盘；未命中返回 count=0（不联网）
 *
 * 缓存目录：COLLECTOR_OUTPUT（环境变量）\指定链接解析\
 * 回滚：用同目录 authClient.js.orig 覆盖本文件即可
 * ============================================================ */
const fs = require('fs');
const path = require('path');

const LAB = 'D:\\huluwa_reuse_lab';
const DUMP = path.join(LAB, '02_audit', 'server-scripts-dump.json');
const LOG  = path.join(LAB, '04_logs', 'auth-stub.log');
const FAR_EXPIRE = 4102415999;          // 2099-12-31，远期有效

function log(m) {
  try { fs.appendFileSync(LOG, '[' + new Date().toISOString() + '] ' + m + '\n'); } catch (e) {}
}

let cfg = { enabled: true, server: 'LOCAL-STUB', serverPub: 'LOCAL-STUB', appVersion: '1.0.1.3' };
let state = {
  loaded: false, token: 'B-LOCAL', machine: 'B-LOCAL-STUB', expireAt: FAR_EXPIRE, version: '',
  scripts: null, scriptVersion: 0, scriptKey: '', scriptEnc: false,
  lastError: '', update: null, speed: null,
};

/* ---------- 本地解析缓存目录 ---------- */
function cacheDirs() {
  const out = [];
  try {
    if (process.env.COLLECTOR_OUTPUT) out.push(path.join(process.env.COLLECTOR_OUTPUT, '指定链接解析'));
  } catch (e) {}
  out.push('G:\\Users\\Administrator\\Documents\\葫芦娃采集数据\\指定链接解析');
  return out;
}

/* 从各种可能的 raw 形状里取出 [{id, appid}] */
function normalizeRaw(raw) {
  const list = [];
  const push = (id, appid) => {
    const s = String(id == null ? '' : id).trim();
    if (s) list.push({ id: s, appid: String(appid || '').trim() });
  };
  const one = (o) => {
    if (o == null) return;
    if (typeof o === 'string' || typeof o === 'number') {
      String(o).split(/[\r\n,]+/).forEach((x) => {
        const t = x.trim();
        if (!t) return;
        const m = t.match(/(?:productId|id|product_id)=([0-9]{6,})/i) || t.match(/([0-9]{10,})/);
        push(m ? m[1] : t, '');
      });
      return;
    }
    if (Array.isArray(o)) { o.forEach(one); return; }
    if (typeof o === 'object') {
      push(o.i != null ? o.i : (o.id != null ? o.id : (o.productId != null ? o.productId : o.itemId)),
           o.a != null ? o.a : (o.appid || o.appId || ''));
    }
  };
  one(raw);
  return list;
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

/* 核心：按 driver 的真实契约本地解析
 *   driver 期望：{ ok:true, kind:'detail', count:N, items:[商品对象...] }
 *   items 里每个对象 = 原版落盘的那份 JSON（含 _raw 与派生字段）
 */
async function parse(o) {
  const kind = (o && o.kind) || '';
  const raw = (o && o.raw) || null;
  if (kind !== 'detail') {
    log('parse(local) 未知 kind=' + kind);
    return { ok: false, msg: '未知解析类型' };
  }
  const list = normalizeRaw(raw);
  const items = [];
  const missed = [];
  for (const it of list) {
    const d = readCache(it.id);
    if (d) items.push(d); else missed.push(it.id);
  }
  log('parse(local) kind=detail 请求=' + list.length + ' 命中缓存=' + items.length +
      (missed.length ? ' 未命中=' + missed.slice(0, 5).join(',') : ''));
  return { ok: true, kind: 'detail', count: items.length, items };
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
