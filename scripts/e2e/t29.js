// T29 겹친 주소 복구 (0.3.1) — 0.2.x + Paste image rename 피해 모양을 재현해 갤러리 경고 → 복구 창 → 실행까지
const out = {};
const dir = '충돌';
if (!app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir);
const att = '_첨부';
const key = 'obsidian/2026/12/충돌시험_1.png';
const url = P.r2.publicUrl(key);
const stamp = Date.now();
const ids = [];
let thirdHash = '';
for (const [i, color] of ['#c0392b', '#27ae60', '#2980b9'].entries()) {
  const f = await makePng(color, `충돌 ${i + 1}`, 90, 60);
  const buf = await f.arrayBuffer();
  const path = `${att}/충돌시험-${i + 1}.png`;
  let file = app.vault.getAbstractFileByPath(path);
  if (file) await app.vault.modifyBinary(file, buf);
  else file = await app.vault.createBinary(path, buf);
  const id = `t29-${stamp}-${i}`;
  P.manifestStore.add({
    id, localPath: path, r2Key: key, url, hash: `input-${stamp}-${i}`, size: buf.byteLength, mime: 'image/png',
    createdAt: stamp - 60000 + i, uploadedAt: stamp + 60000 + i, status: 'uploaded',
    sourceNote: `${dir}/강의안.md`, origin: 'paste', eagleId: null,
  });
  ids.push(id);
  if (i === 2) {
    ST.objects.set(key, buf.slice(0)); // 마지막 업로드가 덮어씀
    thirdHash = await sha(file);
  }
}
const note = await ensureNote(`${dir}/강의안.md`, `# 충돌 시험\n\n![충돌시험-1](${url})\n\n![충돌시험_1|200](${url})\n`);

// 갤러리 경고
app.commands.executeCommandById('a4p-image:open-gallery');
await sleep(1500);
const gal = app.workspace.getLeavesOfType('a4p-image-gallery-view')[0]?.view;
gal?.refresh?.();
await sleep(800);
out.badgesBefore = gal ? gal.containerEl.querySelectorAll('.a4p-img-badge.collided').length : null;

// 복구 창
ST.puts.length = 0;
app.commands.executeCommandById('a4p-image:repair-collided-urls');
const modal = await waitFor(() => document.querySelector('.a4p-image-collision-modal'), 10000);
if (!modal) return JSON.stringify({ ...out, error: '복구 창이 열리지 않음' });
const group = [...modal.querySelectorAll('.a4p-image-collision-group')].find((g) => g.querySelector('h4')?.textContent.includes('충돌시험_1.png'));
out.groupCount = modal.querySelectorAll('.a4p-image-collision-group').length;
out.heading = group.querySelector('h4').textContent;
out.nowText = group.querySelector('.a4p-image-collision-now-text')?.textContent;
out.nowThumb = !!group.querySelector('.a4p-image-collision-now img');
out.members = [...group.querySelectorAll('.a4p-image-collision-member .a4p-image-collision-info')].map((r) => r.textContent.trim().replace(/\s+/g, ' ').slice(0, 90));
out.checks = [...group.querySelectorAll('.a4p-image-collision-check input')].map((c) => c.checked);
const selects = [...group.querySelectorAll('.a4p-image-collision-link select')];
out.selectsDefault = selects.map((s) => s.options[s.selectedIndex]?.text);
selects[1].value = ids[1];
selects[1].dispatchEvent(new Event('change'));
const run = modal.querySelector('.a4p-image-collision-buttons .mod-cta');
out.runText = run.textContent;
run.click();
await waitFor(() => modal.querySelector('h3')?.textContent === '복구 결과', 15000);
out.report = [...modal.querySelectorAll('li')].map((l) => l.textContent);
modal.querySelector('.mod-cta')?.click();
await sleep(300);

// 결과
const text = await app.vault.read(note);
const ms = P.manifestStore;
const es = ids.map((id) => ms.get(id));
out.entries = es.map((e) => ({ key: e.r2Key.split('/').pop(), former: (e.formerR2Keys ?? []).map((k) => k.split('/').pop()), collided: ms.isCollided(e) }));
out.puts = ST.puts.map((p) => ({ key: p.key.split('/').pop(), inm: p.inm }));
out.noteLines = text.split('\n').filter((l) => l.startsWith('!['));
out.noteOk = text.includes(`![충돌시험-1](${es[0].url})`) && text.includes(`![충돌시험_1|200](${es[1].url})`);
const old = ST.objects.get(key);
out.oldObjectStillThird = old ? [...new Uint8Array(await crypto.subtle.digest('SHA-256', old))].map((b) => b.toString(16).padStart(2, '0')).join('') === thirdHash : false;
gal?.refresh?.();
await sleep(800);
out.badgesAfter = gal ? gal.containerEl.querySelectorAll('.a4p-img-badge.collided').length : null;
return JSON.stringify(out, null, 1);
