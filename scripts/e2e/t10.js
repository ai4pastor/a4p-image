const out = {};
if (!app.vault.getAbstractFileByPath('연구/지도')) await app.vault.createFolder('연구/지도');
const maps = [['성경지도 예루살렘과 주변 성읍.png', '#a33', ['예루살렘', '여리고', '베들레헴', '헤브론']], ['성경지도_나사렛에서 가버나움으로.png', '#3a3', ['나사렛', '가버나움']], ['성경지도_블레셋의 다섯 성읍.png', '#33a', ['가드', '아스돗', '에그론', '가사', '아스글론']]];
for (const [name, color] of maps) {
  if (!app.vault.getAbstractFileByPath('연구/지도/' + name)) await app.vault.createBinary('연구/지도/' + name, await (await makePng(color, name.slice(0, 8), 300, 200)).arrayBuffer());
}
const notes = [];
for (const [name, , places] of maps) for (const place of places) notes.push(await ensureNote(`지리/${place}.md`, `# ${place}\n\n![[${name}|740]]\n\n설명 문단\n`));
await sleep(1500); // 메타데이터 캐시
const fp = async () => Promise.all(notes.map(async (n) => sha({ path: n.path, ...n }) ));
const contentHashes = async () => Promise.all(notes.map(async (n) => { const t = await app.vault.read(n); const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join(''); }));
function folderMenu(folder) {
  const items = [];
  const menu = { addItem(cb) { const it = { setTitle(t) { this.title = t; return this; }, setIcon() { return this; }, setSection() { return this; }, onClick(f) { this.click = f; return this; } }; cb(it); items.push(it); return this; }, addSeparator() { return this; } };
  app.workspace.trigger('file-menu', menu, folder, 'file-explorer');
  return items;
}
async function openRegister() {
  const item = folderMenu(app.vault.getAbstractFileByPath('지리')).find((i) => (i.title || '').includes('A4P Image'));
  item.click();
  return waitFor(() => document.querySelector('.a4p-image-register'), 8000);
}
const before = await contentHashes();
// 1) 링크 유지 등록
let modal = await openRegister();
out.menuOk = !!modal;
out.summary = modal.querySelector('p')?.innerText;
out.defaultMode = [...modal.querySelectorAll('.a4p-image-register-mode')].find((m) => m.querySelector('input').checked)?.innerText.split('\n')[0];
const puts0 = ST.puts.length;
[...modal.querySelectorAll('button')].find((b) => b.innerText.startsWith('등록 실행')).click();
await waitFor(() => ST.puts.length >= puts0 + 3, 15000);
await sleep(1000);
out.keepLocal = { puts: ST.puts.length - puts0, bodiesUnchanged: JSON.stringify(await contentHashes()) === JSON.stringify(before), putTypes: ST.puts.slice(puts0).map((p) => p.type) };
// 2) 다시 등록 → 업로드 0
modal = await openRegister();
out.rowLabels = [...modal.querySelectorAll('.a4p-image-register-row .dedup')].map((d) => d.innerText.split(' · ').pop());
const puts1 = ST.puts.length;
[...modal.querySelectorAll('button')].find((b) => b.innerText.startsWith('등록 실행')).click();
await sleep(3000);
out.rerunPuts = ST.puts.length - puts1;
// 3) URL 방식으로 예루살렘 한 노트만
modal = await openRegister();
[...modal.querySelectorAll('.a4p-image-register-mode')][1].querySelector('input').click();
await sleep(300);
modal = document.querySelector('.a4p-image-register');
const noteRows = [...modal.querySelectorAll('h4')].find((h) => h.innerText.includes('바꿀 노트')).nextElementSibling.querySelectorAll('.a4p-image-register-row');
const target = [...noteRows].find((r) => r.innerText.includes('예루살렘.md'));
target.querySelector('input').click();
await sleep(200);
const runBtn = [...modal.querySelectorAll('button')].find((b) => b.innerText.startsWith('등록하고 링크 변경'));
out.urlButton = runBtn.innerText;
runBtn.click();
await sleep(3000);
const after = await contentHashes();
out.urlOneNote = { changed: after.filter((h, i) => h !== before[i]).length, jerusalem: (await app.vault.read(notes[0])).split('\n')[2].replace(/\(https:[^)]+\)/, '(URL)') };
return JSON.stringify(out, null, 1);
