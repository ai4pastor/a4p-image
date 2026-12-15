const out = {};
const fs = require('fs');
const base = app.vault.adapter.basePath;
const leaf = app.workspace.getLeaf('tab');
const K = await ensureNote('시험/강의안 K.md', '# 강의안 K\n');
const k = await openNote(K, leaf);
await app.plugins.enablePlugin('obsidian-paste-image-rename'); // 저장하지 않는 켜기 (시험 볼트, 이 실행 동안만)
await sleep(800);
out.pirLoaded = !!app.plugins.plugins['obsidian-paste-image-rename'];
// 1) 외부 프로그램이 지도 생성 — 1초 안에 잡히도록 Obsidian API로 직접 생성 (외부 동기화·도구와 같은 create 이벤트)
const map = await makePng('#264', 'map', 120, 80);
await app.vault.createBinary('_첨부/성경지도_예루살렘 시험.png', await map.arrayBuffer());
await sleep(2500);
out.externalWithPIR = filesIn('_첨부').filter((n) => n.includes('예루살렘') || n.startsWith('강의안 K'));
// 2) A4P 직접 붙여넣기 두 번 — PIR이 A4P 파일 이름을 다시 바꾸는지, R2 키는 겹치지 않는지
const putsBefore = ST.puts.length;
paste(k.view, [await makePng('#c60', 'p1')]);
await waitFor(() => noMarkers(k.view), 8000);
await sleep(1500);
paste(k.view, [await makePng('#06c', 'p2')]);
await waitFor(() => noMarkers(k.view), 8000);
await sleep(1500);
const newPuts = ST.puts.slice(putsBefore).map((p) => p.key.split('/').pop());
const entries = P.manifestStore.all().filter((e) => (e.sourceNote ?? '').includes('강의안 K')).map((e) => ({ local: e.localPath?.split('/').pop(), key: e.r2Key.split('/').pop() }));
out.doubleProcessing = { localFiles: filesIn('_첨부').filter((n) => n.startsWith('강의안 K')), newPuts, entries, distinctKeys: new Set(newPuts).size === newPuts.length };
await app.plugins.disablePlugin('obsidian-paste-image-rename');
out.pirAfter = !!app.plugins.plugins['obsidian-paste-image-rename'];
// 3) PIR 끈 뒤 같은 상황 — A4P 단독이면 외부 지도 이름 그대로
const map2 = await makePng('#462', 'map2', 120, 80);
await app.vault.createBinary('_첨부/성경지도_가나안 시험.png', await map2.arrayBuffer());
await sleep(2500);
out.externalA4pOnly = filesIn('_첨부').filter((n) => n.includes('가나안'));
return JSON.stringify(out, null, 1);
