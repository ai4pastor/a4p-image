// T30 볼트 사본으로 보여 주기 (0.4.0) — 가짜 R2 주소(mock-r2.invalid)는 늘 실패하므로 오프라인과 같은 조건이다.
// 느린 연결은 scripts/e2e/hang-server.py(받기만 하고 답하지 않는 서버, 포트 48731)를 먼저 띄워 둔다.
const out = {};
const dir = '폴백';
if (!app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir);
const att = '_첨부';
if (!app.vault.getAbstractFileByPath(att)) await app.vault.createFolder(att);
const stamp = Date.now();
const isLocal = (src) => !!src && !/^https?:\/\/(?!localhost)/.test(src);
const state = (i) => ({ local: isLocal(i.getAttribute('src')), w: i.naturalWidth, kept: i.getAttribute('data-a4p-remote') ? 'remote' : null });
const imgsOf = (view, sel) => [...view.contentEl.querySelectorAll(sel)].filter((i) => i.getAttribute('src'));
const setMode = async (leaf, st) => { const vs = leaf.getViewState(); vs.state = { ...vs.state, ...st }; await leaf.setViewState(vs); await sleep(600); };
const localPng = async (name, color) => {
  const path = `${att}/${name}`;
  const buf = await (await makePng(color, name.slice(0, 6), 120, 70)).arrayBuffer();
  const f = app.vault.getAbstractFileByPath(path);
  if (f) await app.vault.modifyBinary(f, buf); else await app.vault.createBinary(path, buf);
  return { path, size: buf.byteLength };
};
const addEntry = (tag, url, key, local, hash) => P.manifestStore.add({
  id: `t30-${stamp}-${tag}`, localPath: local ? local.path : null, r2Key: key, url, hash: hash ?? `t30-${stamp}-${tag}`,
  size: local ? local.size : 10, mime: 'image/png', createdAt: stamp, uploadedAt: stamp, status: 'uploaded',
  sourceNote: `${dir}/여러 경우.md`, origin: 'paste', eagleId: null,
});
out.settingDefault = P.settings.offlineFallback;

// A) 붙여넣기 → 노트에는 공개 주소, 라이브 프리뷰 화면에는 볼트 사본
const noteA = await ensureNote(`${dir}/붙여넣기 ${stamp}.md`, '# 폴백\n\n');
const { leaf: leafA, view: viewA } = await openNote(noteA);
await setMode(leafA, { mode: 'source', source: false });
viewA.editor.setCursor(viewA.editor.offsetToPos(viewA.editor.getValue().length));
paste(viewA, [await makePng('#8e44ad', '폴백', 120, 70)]);
const urlA = await waitFor(() => (viewA.editor.getValue().match(/!\[[^\]]*\]\((https:\/\/mock-r2\.invalid\/[^)\s]+)\)/) || [])[1], 15000);
out.A_url = urlA ? decodeURI(urlA).slice(0, 80) : null;
viewA.editor.setCursor({ line: 0, ch: 0 });
const tA = Date.now();
const okA = await waitFor(() => { const l = imgsOf(viewA, '.cm-content img'); return l.length > 0 && l.every((i) => isLocal(i.getAttribute('src')) && i.naturalWidth > 0); }, 12000);
out.A_livePreview = { ok: !!okA, ms: Date.now() - tA, imgs: imgsOf(viewA, '.cm-content img').map(state) };
// 편집기 자동 저장을 기다린 뒤 디스크의 본문을 본다 — 공개 주소만 있고 사본 주소·표시 속성은 없어야 한다
const textA = await waitFor(async () => { const t = await app.vault.read(noteA); return urlA && t.includes(urlA) ? t : null; }, 8000);
out.A_noteUnchanged = !!textA && !textA.includes('app://') && !textA.includes('data-a4p');

// B) 읽기 화면
await setMode(leafA, { mode: 'preview' });
const okB = await waitFor(() => { const l = imgsOf(viewA, '.markdown-preview-view img'); return l.length > 0 && l.every((i) => isLocal(i.getAttribute('src')) && i.naturalWidth > 0); }, 12000);
out.B_reading = { ok: !!okB, imgs: imgsOf(viewA, '.markdown-preview-view img').map(state) };

// C~E) 바꾸면 안 되는 경우 + 느린 연결
const ok1 = await localPng(`폴백-정상-${stamp}.png`, '#27ae60');
const col1 = await localPng(`폴백-겹침1-${stamp}.png`, '#c0392b');
const col2 = await localPng(`폴백-겹침2-${stamp}.png`, '#2980b9');
const slow1 = await localPng(`폴백-느림-${stamp}.png`, '#f39c12');
const kOk = `obsidian/2026/12/폴백 정상-${stamp}.png`;
const kCol = `obsidian/2026/12/폴백겹침-${stamp}.png`;
const kNone = `obsidian/2026/12/폴백없음-${stamp}.png`;
const uOk = P.r2.publicUrl(kOk), uCol = P.r2.publicUrl(kCol), uNone = P.r2.publicUrl(kNone);
const uSlow = `http://127.0.0.1:48731/obsidian/slow-${stamp}.png`;
addEntry('ok', uOk, kOk, ok1);
addEntry('col1', uCol, kCol, col1, `t30-${stamp}-colA`);
addEntry('col2', uCol, kCol, col2, `t30-${stamp}-colB`);
addEntry('none', uNone, kNone, null);
addEntry('slow', uSlow, `obsidian/slow-${stamp}.png`, slow1);
const noteC = await ensureNote(`${dir}/여러 경우.md`,
  `# 여러 경우\n\n![정상|100](${uOk})\n\n![남의것](https://other-host.invalid/x.png)\n\n![겹침](${uCol})\n\n![사본없음](${uNone})\n\n![느림](${uSlow})\n`);
const leafC = app.workspace.getLeaf('tab');
await leafC.openFile(noteC, { active: true });
await setMode(leafC, { mode: 'preview' });
const viewC = leafC.view;
const tC = Date.now();
const byAlt = () => Object.fromEntries(imgsOf(viewC, '.markdown-preview-view img').map((i) => [i.getAttribute('alt'), { ...state(i), width: i.getAttribute('width') }]));
const slowAt = await waitFor(() => (byAlt()['느림']?.local ? Date.now() - tC : null), 20000);
out.C_cases = byAlt();
out.C_slowSwapMs = slowAt;

// F) 끄면 모두 원래 주소로, 꺼 둔 동안은 안 바뀜, 다시 켜면 주기 점검이 바꿈
P.settings.offlineFallback = false;
out.F_restored = P.offline.restoreAll();
await sleep(4500);
out.F_off = byAlt()['정상'];
P.settings.offlineFallback = true;
const tF = Date.now();
const okF = await waitFor(() => byAlt()['정상']?.local, 8000);
out.F_onAgain = { ok: !!okF, ms: Date.now() - tF };

// G) 다시 연결됨(online) → 원래 주소로 되돌렸다가, 여전히 실패하면 다시 사본
window.dispatchEvent(new Event('online'));
out.G_rightAfterOnline = byAlt()['정상'];
const okG = await waitFor(() => byAlt()['정상']?.local, 6000);
out.G_swappedAgain = !!okG;
out.readingHtml = (viewC.contentEl.querySelector('.markdown-preview-view img[alt="정상"]')?.outerHTML ?? '').replace(/app:\/\/[^"]+/, 'app://…').slice(0, 220);

// I) 플러그인을 내리면 모두 원래 주소로
await app.plugins.disablePlugin('a4p-image');
await sleep(300);
out.I_afterDisable = { marked: document.querySelectorAll('img[data-a4p-remote]').length, normal: byAlt()['정상'] };
await app.plugins.enablePlugin('a4p-image');
const okI = await waitFor(() => byAlt()['정상']?.local, 8000);
out.I_afterEnable = !!okI;
out.note = '플러그인을 다시 읽었으므로 다음 시험 전에 mock.js를 다시 실행할 것';
return JSON.stringify(out);
