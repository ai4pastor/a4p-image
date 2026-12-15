const out = {};
const fs = require('fs');
const base = app.vault.adapter.basePath;
const leaf = app.workspace.getLeaf('tab');
const N = await ensureNote('시험/강의안 N.md', '# 강의안 N\n');
const n = await openNote(N, leaf);
P.settings.naming.watchNative = true;
const before = filesIn('_첨부');
// 연속 두 번 글 섞인 붙여넣기 (10초 안)
paste(n.view, [await makePng('#135', 'n1')], { 'text/plain': '첫 설명' });
await sleep(1200);
paste(n.view, [await makePng('#531', 'n2')], { 'text/plain': '둘째 설명' });
// 그 직후 외부 도구가 지도를 만들고 이 노트에 참조를 넣음
const f = await makePng('#a77', 'ext', 140, 90);
fs.writeFileSync(base + '/_첨부/외부도구 지도4.png', Buffer.from(await f.arrayBuffer()));
await sleep(500);
await app.vault.process(N, (t) => t + '\n![[외부도구 지도4.png]]\n');
await waitFor(() => filesIn('_첨부').filter((x) => x.startsWith('강의안 N_')).length >= 2, 15000, 300);
await sleep(1500);
out.newFiles = filesIn('_첨부').filter((x) => !before.includes(x));
out.editor = n.view.editor.getValue();
P.settings.naming.watchNative = false;
return JSON.stringify(out, null, 1);
