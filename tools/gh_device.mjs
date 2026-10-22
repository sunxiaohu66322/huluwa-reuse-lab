// GitHub Device Flow：拿 user_code → 等授权 → 换 access_token
// 用法: node gh_device.mjs code     输出 user_code 并开始轮询（后台）
//       node gh_device.mjs poll     继续轮询（device_code 存在 .gh_device.json）
import fs from 'node:fs';
const CLIENT_ID = '178c6fc778ccc68e1d6a'; // GitHub CLI 的公开 OAuth App
const SCOPE = 'repo workflow read:org gist';
const STATE = 'D:\\huluwa_reuse_lab\\tools\\.gh_device.json';

const cmd = process.argv[2] || 'code';

if (cmd === 'code') {
  const r = await fetch('https://github.com/login/device/code', {
    method: 'POST',
    headers: { 'Accept': 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, scope: SCOPE })
  });
  const j = await r.json();
  if (!j.device_code) { console.error('申请失败: ' + JSON.stringify(j)); process.exit(1); }
  fs.writeFileSync(STATE, JSON.stringify(j, null, 2));
  console.log(JSON.stringify({ user_code: j.user_code, verification_uri: j.verification_uri, expires_in: j.expires_in, interval: j.interval }, null, 2));
} else if (cmd === 'poll') {
  const s = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  const started = Date.now();
  const limit = (s.expires_in || 900) * 1000;
  const iv = Math.max(s.interval || 5, 5) * 1000;
  while (Date.now() - started < limit) {
    await new Promise(r => setTimeout(r, iv));
    const r = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: CLIENT_ID, device_code: s.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' })
    });
    const j = await r.json();
    if (j.access_token) {
      fs.writeFileSync(STATE, JSON.stringify({ access_token: j.access_token, scope: j.scope, token_type: j.token_type, got_at: new Date().toISOString() }, null, 2));
      console.log('GOT_TOKEN ' + (j.access_token || '').slice(0, 4) + '...len=' + (j.access_token || '').length);
      process.exit(0);
    }
    if (j.error === 'authorization_pending') { continue; }
    if (j.error === 'slow_down') { await new Promise(r => setTimeout(r, 5000)); continue; }
    console.error('轮询失败: ' + JSON.stringify(j));
    process.exit(2);
  }
  console.error('超时：device code 已过期');
  process.exit(3);
}
