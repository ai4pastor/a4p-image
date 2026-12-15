const out = {};
const fs = require('fs');
const base = app.vault.adapter.basePath;
const leaf = app.workspace.getLeaf('tab');
const L = await ensureNote('시험/강의안 L.md', '# 강의안 L\n');
const l = await openNote(L, leaf);
async function externalPng(rel, color) {
  const f = await makePng(color, 'map', 120, 80);
  fs.writeFileSync(base + '/' + rel, Buffer.from(await f.arrayBuffer()));
  return rel;
}
const exists = (rel) => !!app.vault.getAbstractFileByPath(rel);

// T09-1 감시 끔: 강의안을 연 채 외부 프로그램이 지도 생성 → 이름 그대로
P.settings.naming.watchNative = false;
const m1 = await externalPng('_첨부/성경지도_시험 지도1.png', '#264');
await sleep(2500);
out.T09_watchOff = { kept: exists(m1), attach: filesIn('_첨부').filter((n) => n.includes('지도') || n.includes('강의안 L')) };

// T09-2 감시 켬: 이벤트가 없으므로 여전히 그대로
P.settings.naming.watchNative = true;
const m2 = await externalPng('_첨부/외부도구 지도2.png', '#462');
await sleep(2500);
out.T09_watchOn = { kept: exists(m2) };

// T13-A4P 단독: 감시 켬 + 글 섞인 붙여넣기 → 옵시디언 기본 처리 파일을 이 노트 규칙으로 (바이트 증명)
const before = filesIn('_첨부');
paste(l.view, [await makePng('#777', 'native')], { 'text/plain': '설명 글' });
const renamed = await waitFor(() => filesIn('_첨부').some((n) => n.startsWith('강의안 L_')) && !filesIn('_첨부').some((n) => n.startsWith('Pasted image') && !before.includes(n)), 15000, 200);
await sleep(800);
out.T13_nativeWatch = { renamed: !!renamed, newFiles: filesIn('_첨부').filter((n) => !before.includes(n)), editor: l.view.editor.getValue() };

// T19: 글 섞인 붙여넣기 직후 외부 지도 생성 + 그 노트에 참조 추가 → 외부 지도는 바꾸지 않음
const before19 = filesIn('_첨부');
paste(l.view, [await makePng('#7a7', 'native2')], { 'text/plain': '또 설명' });
const m3 = await externalPng('_첨부/외부도구 지도3.png', '#a77');
await sleep(400);
await app.vault.process(L, (t) => t + '\n![[외부도구 지도3.png]]\n');
await sleep(4000);
out.T19 = { externalKept: exists(m3), newFiles: filesIn('_첨부').filter((n) => !before19.includes(n)) };
P.settings.naming.watchNative = false;
return JSON.stringify(out, null, 1);
