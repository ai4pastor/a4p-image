const out = {};
const leaf = app.workspace.getLeaf('tab');
const origConfigured = P.r2.isConfigured;
// (a) R2 미설정 + 'R2 없이도' 끔 → 기본 처리 / 켬 → 볼트에만
P.r2.isConfigured = () => false;
const A = await ensureNote('시험/T05 미설정.md', '');
const a = await openNote(A, leaf);
P.settings.naming.handleWithoutR2 = false;
out.unconfiguredOffPrevented = paste(a.view, [await makePng('#555', 'off')]);
await sleep(1500);
out.unconfiguredOffText = a.view.editor.getValue();
P.settings.naming.handleWithoutR2 = true;
a.view.editor.setValue('');
const putsBefore = ST.puts.length;
out.unconfiguredOnPrevented = paste(a.view, [await makePng('#556', 'on')]);
await waitFor(() => noMarkers(a.view), 8000);
out.unconfiguredOnText = a.view.editor.getValue();
out.unconfiguredOnPuts = ST.puts.length - putsBefore;
P.settings.naming.handleWithoutR2 = false;
P.r2.isConfigured = origConfigured;

// (b) 오프라인 → 로컬 링크 + 링크 작업, 재시도하면 그 링크만 URL로
const B = await ensureNote('시험/T05 오프라인.md', '');
const b = await openNote(B, leaf);
ST.fail = 1;
paste(b.view, [await makePng('#077', 'off')]);
await waitFor(() => noMarkers(b.view), 8000);
out.offlineText = b.view.editor.getValue();
const entry = P.manifestStore.all().find((e) => e.status === 'failed');
out.offlineEntry = entry && { status: entry.status, jobs: entry.pendingLinks };
await sleep(2500); // 자동 저장
app.commands.executeCommandById('a4p-image:retry-failed-uploads');
await waitFor(() => !b.view.editor.getValue().includes('![['), 10000);
out.retryText = b.view.editor.getValue().replace(/\(https:[^)]+\)/, '(URL)');

// (c) 로컬 쓰기 실패 → 업로드 안 함, 바이트 보관 + 위치 표시, 복구 창에서 다시 시도
const C = await ensureNote('시험/T05 쓰기실패.md', '선택할 글');
const c = await openNote(C, leaf);
c.view.editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 5 });
const origCreate = app.vault.createBinary.bind(app.vault);
let failed = false;
app.vault.createBinary = async (...args) => { if (!failed) { failed = true; throw new Error('모의 디스크 오류'); } return origCreate(...args); };
const putsC = ST.puts.length;
paste(c.view, [await makePng('#a30', 'fail')]);
await waitFor(() => noMarkers(c.view), 8000);
app.vault.createBinary = origCreate;
out.writeFail = { text: c.view.editor.getValue(), putsDuringFailure: ST.puts.length - putsC, recovery: P.recovery.list().map((i) => ({ name: i.name, note: i.notePath, marker: !!i.marker, error: i.error })) };
app.commands.executeCommandById('a4p-image:recover-failed-pastes');
await sleep(500);
const retryBtn = [...document.querySelectorAll('.a4p-image-recovery button')].find((x) => x.innerText === '다시 시도');
out.recoveryModalOpen = !!retryBtn;
retryBtn?.click();
await waitFor(() => !c.view.editor.getValue().includes('%%a4p-image'), 8000);
out.afterRecovery = c.view.editor.getValue().replace(/\(https:[^)]+\)/, '(URL)');
out.recoveryLeft = P.recovery.list().length;
document.querySelector('.a4p-image-recovery')?.closest('.modal-container')?.querySelector('.modal-close-button')?.click();
return JSON.stringify(out, null, 1);
