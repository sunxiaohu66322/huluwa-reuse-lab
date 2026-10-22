(() => {
  const r = {};
  const n = document.querySelector('#oauth_access_description');
  if (!n) return JSON.stringify({ error: 'note field not found', url: location.href });
  n.focus();
  n.value = 'dsh-huluwa-push-20261023';
  n.dispatchEvent(new Event('input', { bubbles: true }));
  n.dispatchEvent(new Event('change', { bubbles: true }));
  r.note = n.value;

  // 直接按 name + value 找，不用属性选择器拼引号
  const boxes = [...document.querySelectorAll('input[type=checkbox]')];
  const want = ['repo', 'workflow', 'read:org'];
  for (const w of want) {
    const el = boxes.find(b => b.value === w);
    if (!el) { r[w] = 'NOTFOUND'; continue; }
    if (!el.checked) el.click();
    r[w] = el.checked;
  }

  const btn = [...document.querySelectorAll('button[type=submit],input[type=submit]')]
    .find(b => ((b.innerText || b.value || '').includes('Generate')));
  r.btn = btn ? (btn.innerText || btn.value || '').trim() : 'NOTFOUND';
  if (btn) btn.click();
  r.clicked = true;
  return JSON.stringify(r);
})()
