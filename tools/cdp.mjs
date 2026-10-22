// 通用 CDP 工具（零依赖，用 Node 内置 fetch + WebSocket）
// 用法:
//   node cdp.mjs list
//   node cdp.mjs eval <targetId前缀|url子串> "<js表达式>"
//   node cdp.mjs nav  <targetId前缀|url子串> "<url>"
//   node cdp.mjs wait <targetId前缀|url子串> "<js表达式>" [超时ms]
const BASE = 'http://127.0.0.1:9222';

async function pages() {
  const r = await fetch(BASE + '/json/list');
  const list = await r.json();
  return list.filter(t => t.type === 'page');
}

function pick(list, arg) {
  const p = arg.startsWith('http')
    ? list.find(x => x.url.includes(arg))
    : list.find(x => x.id.startsWith(arg));
  if (!p) throw new Error('没找到目标标签: ' + arg + '\n现有:' + list.map(x => x.id.slice(0, 8) + ' ' + x.url.slice(0, 90)).join('\n'));
  return p;
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    let seq = 0;
    ws.addEventListener('message', ev => {
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    });
    ws.addEventListener('error', e => reject(new Error('WS 错误 ' + e.message)));
    ws.addEventListener('open', () => {
      resolve({
        send(method, params = {}) {
          const id = ++seq;
          return new Promise(res => { pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
        },
        close() { try { ws.close(); } catch {} }
      });
    });
  });
}

const [, , cmd, a1, a2, a3] = process.argv;

if (cmd === 'list') {
  const list = await pages();
  for (const p of list) console.log(p.id.slice(0, 8) + '  ' + (p.title || '').slice(0, 60) + '\n         ' + p.url.slice(0, 130));
  process.exit(0);
}

const list = await pages();
const target = pick(list, a1);
const c = await connect(target.webSocketDebuggerUrl);

try {
  if (cmd === 'evalfile') {
    const fs = await import('node:fs');
    const src = fs.readFileSync(a2, 'utf8');
    const r = await c.send('Runtime.evaluate', {
      expression: src, awaitPromise: true, returnByValue: true, userGesture: true
    });
    if (r.result && r.result.exceptionDetails) {
      console.error('JS 异常: ' + JSON.stringify(r.result.exceptionDetails, null, 2));
    }
    const v = r.result && r.result.result ? r.result.result.value : r.result;
    console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));
  } else if (cmd === 'eval') {
    const r = await c.send('Runtime.evaluate', {
      expression: a2, awaitPromise: true, returnByValue: true, userGesture: true
    });
    if (r.result && r.result.exceptionDetails) {
      console.error('JS 异常: ' + JSON.stringify(r.result.exceptionDetails, null, 2));
    }
    const v = r.result && r.result.result ? r.result.result.value : r.result;
    console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));
  } else if (cmd === 'nav') {
    const r = await c.send('Page.navigate', { url: a2 });
    console.log(JSON.stringify(r.result || r));
    await new Promise(r2 => setTimeout(r2, 2500));
    const t = await c.send('Runtime.evaluate', { expression: 'document.title + " | " + location.href', returnByValue: true });
    console.log('加载后: ' + (t.result?.result?.value || ''));
  } else if (cmd === 'wait') {
    const timeout = Number(a3 || 30000);
    const t0 = Date.now();
    let last = null;
    while (Date.now() - t0 < timeout) {
      const r = await c.send('Runtime.evaluate', { expression: a2, awaitPromise: true, returnByValue: true, userGesture: true });
      last = r.result?.result?.value;
      if (last !== undefined && last !== null && last !== false && last !== '') { console.log(typeof last === 'string' ? last : JSON.stringify(last, null, 2)); break; }
      await new Promise(r2 => setTimeout(r2, 600));
    }
    if (last === undefined || last === null || last === false || last === '') console.log('WAIT_TIMEOUT');
  } else {
    console.error('未知命令: ' + cmd);
  }
} finally {
  c.close();
}
