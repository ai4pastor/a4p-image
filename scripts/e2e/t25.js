const out = {};
const leaf = app.workspace.getLeaf('tab');
// T25 — 표 안 폭·캡션·코드 블록
if (!app.vault.getAbstractFileByPath('_첨부/표지도.png')) await app.vault.createBinary('_첨부/표지도.png', await (await makePng('#456', 'tbl', 200, 120)).arrayBuffer());
const T = await ensureNote('시험/T25 표.md', ['| 지도 | 설명 |', '| --- | --- |', '| ![[표지도.png\\|300]] | 예루살렘 |', '', '![[표지도.png|예루살렘 지도]]', '', '```', '![[표지도.png]]', '```', ''].join('\n'));
await sleep(1200);
const cache = app.metadataCache.getFileCache(T);
out.cacheEmbeds = (cache.embeds || []).map((e) => ({ original: e.original, link: e.link, displayText: e.displayText }));
out.tableSection = (cache.sections || []).filter((s) => s.type === 'table').length;
await openNote(T, leaf);
app.commands.executeCommandById('a4p-image:convert-current-note');
const regModal = await waitFor(() => document.querySelector('.a4p-image-register'), 8000);
out.summary = regModal?.querySelector('p')?.innerText;
[...regModal.querySelectorAll('button')].find((b) => b.innerText.startsWith('등록하고 링크 변경')).click();
await sleep(3000);
out.after = (await app.vault.read(T)).replace(/\(https:[^)]+\)/g, '(URL)');

// 이름 정리 — Pasted image 두 개 + 공유 이미지 + HTML 언급
for (const [name, color] of [['Pasted image 20261215100000.png', '#911'], ['Pasted image 20261215100100.png', '#191'], ['공유 그림.png', '#119'], ['HTML 그림.png', '#999']]) {
  if (!app.vault.getAbstractFileByPath('_첨부/' + name)) await app.vault.createBinary('_첨부/' + name, await (await makePng(color, name.slice(0, 6), 60, 40)).arrayBuffer());
}
await ensureNote('시험/다른 노트.md', '![[공유 그림.png]]');
const R = await ensureNote('시험/정리 대상 강의.md', '![[Pasted image 20261215100000.png]]\n![[Pasted image 20261215100100.png|300]]\n![[공유 그림.png]]\n![[HTML 그림.png]]\n<img src="HTML 그림.png">\n');
await sleep(1200);
await openNote(R, leaf);
app.commands.executeCommandById('a4p-image:rename-note-images');
const renameModal = await waitFor(() => document.querySelector('.a4p-image-rename'), 15000);
out.renameRows = [...renameModal.querySelectorAll('.a4p-image-register-row')].map((row) => ({ text: row.querySelector('.a4p-image-register-info div')?.innerText, meta: row.querySelector('.dedup')?.innerText, enabled: !row.querySelector('input').disabled }));
[...renameModal.querySelectorAll('button')].find((b) => b.innerText.startsWith('이름 바꾸기')).click();
await sleep(3500);
out.renamedNote = await app.vault.read(R);
out.attach = filesIn('_첨부').filter((n) => n.startsWith('정리 대상') || n.startsWith('Pasted image 2026121510') || n.includes('그림'));
return JSON.stringify(out, null, 1);
