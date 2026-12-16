// T31 온라인 ↔ 끊김 한 바퀴 (0.4.0) — 세 단계로 나눠 실행한다. 단계는 window.__a4pT31Phase로 고른다.
//   a: 시험 서버가 떠 있다 → 클라우드 그림 그대로 (사본으로 안 바꿈)
//   b: 서버를 끈 뒤 → 볼트 사본으로 바뀜
//   c: 서버를 다시 켠 뒤 online 신호 → 클라우드 그림으로 돌아옴
// 서버: 127.0.0.1:48732에서 200x100 ok.png를 준다. 볼트 사본은 120x70이라 너비로 어느 쪽인지 안다.
const phase = window.__a4pT31Phase ?? 'a';
const out = { phase };
const dir = '폴백';
const att = '_첨부';
for (const d of [dir, att]) if (!app.vault.getAbstractFileByPath(d)) await app.vault.createFolder(d);
const U = 'http://127.0.0.1:48732/ok.png';
const notePath = `${dir}/온라인 한 바퀴.md`;
const body = (v) => `# 온라인 한 바퀴\n\n![온라인](${U}?v=${v})\n`;
const isLocal = (src) => !!src && !/^https?:\/\/(?!localhost)/.test(src);
const snap = (view, sel) => {
  const i = [...view.contentEl.querySelectorAll(sel)].find((x) => x.getAttribute('src'));
  return i ? { local: isLocal(i.getAttribute('src')), w: i.naturalWidth, kept: i.getAttribute('data-a4p-remote') ? 'remote' : null } : null;
};
const setMode = async (leaf, st) => { const vs = leaf.getViewState(); vs.state = { ...vs.state, ...st }; await leaf.setViewState(vs); await sleep(600); };
const leafOf = () => app.workspace.getLeavesOfType('markdown').find((l) => l.view?.file?.path === notePath);

if (phase === 'a') {
  const localPath = `${att}/폴백-온라인.png`;
  const buf = await (await makePng('#16a085', '사본', 120, 70)).arrayBuffer();
  const f = app.vault.getAbstractFileByPath(localPath);
  if (f) await app.vault.modifyBinary(f, buf); else await app.vault.createBinary(localPath, buf);
  if (!P.manifestStore.has('t31-online')) {
    P.manifestStore.add({
      id: 't31-online', localPath, r2Key: 'ok.png', url: U, hash: 't31-online', size: buf.byteLength, mime: 'image/png',
      createdAt: Date.now(), uploadedAt: Date.now(), status: 'uploaded', sourceNote: notePath, origin: 'paste', eagleId: null,
    });
  }
  const note = await ensureNote(notePath, body(Date.now()));
  leafOf()?.detach();
  const leaf = app.workspace.getLeaf('tab');
  await leaf.openFile(note, { active: true });
  await setMode(leaf, { mode: 'source', source: false });
  await sleep(7000); // 주기 점검 두 번 + 느린 연결 제한 시간을 넘긴다
  out.livePreview = snap(leaf.view, '.cm-content img');
  await setMode(leaf, { mode: 'preview' });
  await sleep(7000);
  out.reading = snap(leaf.view, '.markdown-preview-view img');
} else if (phase === 'b') {
  const leaf = leafOf();
  if (!leaf) return JSON.stringify({ ...out, error: 'a 단계를 먼저 실행' });
  await app.vault.modify(leaf.view.file, body(Date.now() + 'b')); // 캐시를 피하려고 쿼리를 바꾼다
  await sleep(500);
  leaf.view.previewMode.rerender(true);
  const t0 = Date.now();
  const ok = await waitFor(() => snap(leaf.view, '.markdown-preview-view img')?.local, 15000);
  out.reading = snap(leaf.view, '.markdown-preview-view img');
  out.swapped = !!ok;
  out.ms = Date.now() - t0;
} else {
  const leaf = leafOf();
  if (!leaf) return JSON.stringify({ ...out, error: 'a 단계를 먼저 실행' });
  out.before = snap(leaf.view, '.markdown-preview-view img');
  window.dispatchEvent(new Event('online'));
  const ok = await waitFor(() => { const s = snap(leaf.view, '.markdown-preview-view img'); return s && !s.local && s.w === 200 && !s.kept; }, 8000);
  out.restored = !!ok;
  await sleep(7000);
  out.after7s = snap(leaf.view, '.markdown-preview-view img');
}
return JSON.stringify(out);
