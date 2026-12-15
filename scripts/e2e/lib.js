const P = app.plugins.plugins['a4p-image'];
if (app.vault.getName() !== 'dev-test-vault') throw new Error('시험 볼트가 아님: ' + app.vault.getName());
if (!P.r2.signedRequest.__mock) throw new Error('모의 R2 장치가 없습니다 — mock.js 먼저');
const ST = window.__a4pTest;
window.activeWindow = window; window.activeDocument = document;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 15000, step = 100) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await sleep(step); }
  return null;
}
async function makePng(color, label = '', w = 80, h = 50, name = 'image.png') {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); ctx.fillStyle = color; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff'; ctx.font = '12px sans-serif'; ctx.fillText(label, 4, 20);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  return new File([blob], name, { type: 'image/png' });
}
async function ensureNote(path, text) {
  const dir = path.split('/').slice(0, -1).join('/');
  if (dir && !app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir);
  let f = app.vault.getAbstractFileByPath(path);
  if (!f) f = await app.vault.create(path, text); else await app.vault.modify(f, text);
  return f;
}
async function openNote(file, leaf) {
  leaf = leaf ?? app.workspace.getLeaf('tab');
  await leaf.openFile(file, { active: true });
  await sleep(300);
  const view = leaf.view;
  view.editor.setCursor(view.editor.offsetToPos(view.editor.getValue().length));
  return { leaf, view };
}
function transfer(files, data = {}) {
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(f);
  for (const [k, v] of Object.entries(data)) dt.setData(k, v);
  return dt;
}
function paste(view, files, data = {}) {
  const ev = new ClipboardEvent('paste', { clipboardData: transfer(files, data), bubbles: true, cancelable: true });
  view.editor.cm.contentDOM.dispatchEvent(ev);
  return ev.defaultPrevented;
}
function drop(view, files, data = {}) {
  const r = view.editor.cm.contentDOM.getBoundingClientRect();
  const ev = new DragEvent('drop', { dataTransfer: transfer(files, data), bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 });
  view.editor.cm.contentDOM.dispatchEvent(ev);
  return ev.defaultPrevented;
}
function filesIn(folder) {
  const f = app.vault.getAbstractFileByPath(folder);
  return f && f.children ? f.children.filter((c) => c.extension).map((c) => c.name).sort() : [];
}
async function sha(file) {
  const buf = await app.vault.readBinary(file);
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const noMarkers = (view) => !view.editor.getValue().includes('a4pimg://');
