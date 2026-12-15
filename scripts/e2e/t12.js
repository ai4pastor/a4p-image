const out = {};
// 설정 화면 — 탭 내용을 그려서 글자 확인
const tab = app.setting.pluginTabs.find((t) => t.id === 'a4p-image');
const holder = document.createElement('div');
tab.containerEl = holder;
tab.display();
await sleep(1500);
const text = holder.innerText;
out.settingsHeadings = [...holder.querySelectorAll('.setting-item-heading .setting-item-name')].map((e) => e.innerText);
out.example = holder.querySelector('.a4p-image-naming-example')?.innerText;
out.pirHelper = holder.querySelector('.a4p-image-pir-helper')?.innerText;
out.folderSuggestInputs = holder.querySelectorAll('input[type="text"]').length;
out.hasVerifyButtons = [...holder.querySelectorAll('button')].filter((b) => b.innerText === '검증').length;
// 갤러리
app.commands.executeCommandById('a4p-image:open-gallery');
await sleep(1500);
const gal = app.workspace.getLeavesOfType('a4p-image-gallery')[0]?.view;
out.galleryCards = gal ? gal.containerEl.querySelectorAll('.a4p-img-card, .a4p-img-listrow').length : null;
out.galleryNames = gal ? [...gal.containerEl.querySelectorAll('.a4p-img-card')].slice(0, 4).map((c) => c.title.split('\n')[0]) : null;
// 재시작(플러그인 다시 읽기) 전후 파일 목록 — 시작 때 이름이 바뀌면 안 됨
const listBefore = app.vault.getFiles().map((f) => f.path).sort();
const entriesBefore = P.manifestStore.all().length;
await P.manifestStore.flush();
await app.plugins.disablePlugin('a4p-image');
await app.plugins.enablePlugin('a4p-image');
await sleep(3000);
const P2 = app.plugins.plugins['a4p-image'];
const listAfter = app.vault.getFiles().map((f) => f.path).sort();
out.restart = { filesSame: JSON.stringify(listBefore) === JSON.stringify(listAfter), entriesBefore, entriesAfter: P2.manifestStore.all().length, loadState: P2.manifestStore.loadState.kind };
// 미사용 리포트 (재시작한 새 인스턴스 — R2 호출 없음)
app.commands.executeCommandById('a4p-image:unused-report');
const report = await waitFor(() => app.vault.getMarkdownFiles().find((f) => f.basename.startsWith('미사용 이미지·첨부 리포트')), 10000);
const rtext = report ? await app.vault.read(report) : '';
out.report = rtext.split('\n').filter((l) => l.startsWith('## ')).join(' | ');
out.reportFlagsUsedBackup = /T02 원래_1/.test(rtext);
return JSON.stringify(out, null, 1);
