const out = {};
// T02 — 세 장 붙여넣고 곧바로 같은 탭에서 다른 노트로 이동
ST.delay = 400;
const A = await ensureNote('시험/T02 원래.md', '시작\n');
const B = await ensureNote('시험/T02 옮긴.md', 'B 본문 그대로');
const { leaf, view } = await openNote(A);
const imgs = [await makePng('#c33', '1'), await makePng('#3c3', '2'), await makePng('#33c', '3')];
out.prevented = paste(view, imgs);
out.markersAfterPaste = (view.editor.getValue().match(/a4pimg:\/\//g) || []).length;
await leaf.openFile(B, { active: true });            // 처리 중 노트 전환
await sleep(200);
const ok = await waitFor(async () => !(await app.vault.read(A)).includes('a4pimg://') && ST.puts.length >= 4, 20000);
await sleep(600);
const a = await app.vault.read(A);
out.T02 = { done: !!ok, aImages: (a.match(/!\[([^\]]+)\]\(https:\/\/mock-r2\.invalid/g) || []).map((m) => m.slice(2, m.indexOf(']'))), bUnchanged: (await app.vault.read(B)) === 'B 본문 그대로', editorShowsB: leaf.view.editor.getValue() === 'B 본문 그대로' };

// T03a — 업로드 중 표식을 에디터에서 지움 → 다시 넣지 않음
const C = await ensureNote('시험/T03 표식삭제.md', '');
const c = await openNote(C, leaf);
paste(c.view, [await makePng('#999', 'del')]);
await sleep(50);
const v0 = c.view.editor.getValue();
const m = v0.match(/!\[업로드 중[^\]]*\]\(a4pimg:\/\/[^)]+\)/);
c.view.editor.setValue(v0.replace(m[0], '사용자가 지움'));
await sleep(1500);
out.T03_deleted = { editor: c.view.editor.getValue(), disk: await app.vault.read(C) };

// T03b — 업로드 중 커서 이동·앞에 글쓰기
const D = await ensureNote('시험/T03 커서.md', '');
const d = await openNote(D, leaf);
paste(d.view, [await makePng('#0aa', 'cur')]);
d.view.editor.setCursor({ line: 0, ch: 0 });
d.view.editor.replaceSelection('앞에 쓴 글 ');
await waitFor(() => noMarkers(d.view), 8000);
out.T03_cursor = d.view.editor.getValue().replace(/\(https:[^)]+\)/, '(URL)');

// T03c — 업로드 중 노트(탭) 닫기
const E = await ensureNote('시험/T03 닫기.md', '');
const leafE = app.workspace.getLeaf('tab');
const e = await openNote(E, leafE);
paste(e.view, [await makePng('#a0a', 'close')]);
await sleep(30);
leafE.detach();
await waitFor(async () => !(await app.vault.read(E)).includes('a4pimg://'), 10000);
out.T03_closed = (await app.vault.read(E)).replace(/\(https:[^)]+\)/, '(URL)');

// T06 — 같은 이미지를 두 노트에 동시에
ST.delay = 300;
const putsBefore = ST.puts.length;
const F1 = await ensureNote('시험/T06 하나.md', '');
const F2 = await ensureNote('시험/T06 둘.md', '');
const l1 = app.workspace.getLeaf('split');
const g1 = await openNote(F1, l1);
const g2 = await openNote(F2);
const same = await makePng('#123456', 'same');
paste(g1.view, [same]);
paste(g2.view, [same]);
await waitFor(() => noMarkers(g1.view) && noMarkers(g2.view), 10000);
const u1 = g1.view.editor.getValue().match(/\((https:[^)]+)\)/)?.[1];
const u2 = g2.view.editor.getValue().match(/\((https:[^)]+)\)/)?.[1];
out.T06 = { newPuts: ST.puts.length - putsBefore, sameUrl: !!u1 && u1 === u2 };
l1.detach();
ST.delay = 0;
return JSON.stringify(out, null, 1);
