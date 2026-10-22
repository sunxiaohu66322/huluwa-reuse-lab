'use strict';
// 全局公告：后台「版本更新 → 全局公告」填的字，登录后弹给用户看。
//
// 以前服务端下发了 notice、authClient 也收下存进 state.update 了，但没有任何地方显示它，
// 后台那个框等于填了个寂寞。这里补上显示。
//
// 只弹一次：同一条公告反复弹会让人烦到不看，真有急事反而被忽略。所以记住上次弹过的内容，
// 内容变了才再弹。判重用内容哈希而不是原文，公告可能很长、也可能带换行和特殊字符。

const { dialog, app } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function seenFile() {
  try { return path.join(app.getPath('userData'), 'last-notice.txt'); } catch { return ''; }
}

function hashOf(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex').slice(0, 16);
}

function readSeen() {
  try { return fs.readFileSync(seenFile(), 'utf8').trim(); } catch { return ''; }
}

function saveSeen(h) {
  try { fs.writeFileSync(seenFile(), String(h || ''), 'utf8'); } catch {}
}

// 正在弹的时候别再弹：心跳 30 秒一次，而弹窗是同步阻塞的——用户没点掉之前，
// 后面几次心跳会一路排队，等他点掉就"啪啪啪"连弹好几个。
let showing = false;

// showNotice 登录后 / 每次心跳调用。info 来自 auth.getUpdateInfo()。
// force=true 时无视"已弹过"直接显示（留给"查看公告"这类主动触发的入口）。
// 返回 true=弹了，false=没弹（没配公告 / 这条已经看过了 / 正弹着）。
function showNotice(info, iconPath, force) {
  if (showing) return false;
  try {
    const text = String((info && info.notice) || '').trim();
    if (!text) return false;
    const h = hashOf(text);
    if (!force && readSeen() === h) return false;
    // 先记再弹：弹窗是同步阻塞的，万一用户此刻强杀进程，下次也不该重复弹同一条
    saveSeen(h);
    showing = true;
    dialog.showMessageBoxSync({
      type: 'info',
      title: '葫芦娃-微店截流 · 公告',
      noLink: true,
      buttons: ['我知道了'],
      defaultId: 0,
      message: '公告',
      detail: text,
      icon: iconPath && fs.existsSync(iconPath) ? iconPath : undefined,
    });
    return true;
  } catch (e) {
    return false; // 公告只是通知，出什么岔子都不该拦住用户进软件
  } finally {
    showing = false;
  }
}

module.exports = { showNotice };
