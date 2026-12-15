const out = {};
const leaf = app.workspace.getLeaf('tab');
// T04 드롭 — 기본 규칙(원본 이름 + 임의 4자), 드롭 위치
const A = await ensureNote('시험/T04 드롭.md', '첫 줄\n둘째 줄');
const a = await openNote(A, leaf);
const photo = await makePng('#e80', 'drop', 90, 60, '가족 사진.png');
out.dropPrevented = drop(a.view, [photo]);
await waitFor(() => noMarkers(a.view), 8000);
out.dropText = a.view.editor.getValue().replace(/\(https:[^)]+\)/g, '(URL)');
out.dropFiles = filesIn('_첨부').filter((n) => n.startsWith('가족 사진'));

// T04 혼합 붙여넣기 — 이미지 + 글 → 기본 처리 (가로채지 않음)
const B = await ensureNote('시험/T04 혼합.md', '');
const b = await openNote(B, leaf);
const before = filesIn('_첨부');
const mix = await makePng('#888', 'mix');
out.mixedPrevented = paste(b.view, [mix], { 'text/plain': '설교 요약 본문' });
await sleep(2500);
out.mixedText = b.view.editor.getValue();
out.mixedNewFiles = filesIn('_첨부').filter((n) => !before.includes(n));

// T14 — 이미지 + PDF 드롭, URL 문자열만 붙여넣기
const C = await ensureNote('시험/T14 비대상.md', '');
const c = await openNote(C, leaf);
const pdf = new File([new Uint8Array([37, 80, 68, 70, 45])], '주보.pdf', { type: 'application/pdf' });
const putsBefore = ST.puts.length;
out.pdfDropPrevented = drop(c.view, [await makePng('#111', 'p'), pdf]);
out.urlPastePrevented = paste(c.view, [], { 'text/plain': 'https://example.com/map.png' });
await sleep(1500);
out.T14 = { newPuts: ST.puts.length - putsBefore, text: c.view.editor.getValue().slice(0, 200) };

// 브라우저 '이미지 복사' — 그림 하나만 담은 HTML → 직접 처리
const D = await ensureNote('시험/T04 브라우저.md', '');
const d = await openNote(D, leaf);
out.browserCopyPrevented = paste(d.view, [await makePng('#0b5', 'web')], { 'text/html': '<meta charset="utf-8"><img src="https://example.com/a.png">' });
await waitFor(() => noMarkers(d.view), 8000);
out.browserCopyText = d.view.editor.getValue().replace(/\(https:[^)]+\)/g, '(URL)');
return JSON.stringify(out, null, 1);
