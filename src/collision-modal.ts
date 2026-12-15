import { App, Modal, Notice } from "obsidian";
import type A4pImagePlugin from "./main";
import { formatBytes } from "./convert";
import { CollisionScan, RepairChoices, RepairReport, ScannedGroup, defaultChoices, executeCollisionRepair, scanCollisions } from "./collision-repair";

/** 명령·갤러리에서 부른다 — 겹친 주소를 찾아 미리보기 창을 연다 */
export async function openCollisionRepair(plugin: A4pImagePlugin): Promise<void> {
  if (!plugin.r2.isConfigured()) {
    new Notice("R2 설정이 없어 다시 올릴 수 없습니다. 설정에서 R2 정보를 입력하세요.");
    return;
  }
  const busy = new Notice("A4P Image: 겹친 주소를 찾는 중…", 0);
  let scan: CollisionScan;
  try {
    scan = await scanCollisions(plugin);
  } catch (e) {
    new Notice(`겹친 주소를 찾지 못했습니다: ${e instanceof Error ? e.message : String(e)}`);
    return;
  } finally {
    busy.hide();
  }
  if (scan.groups.length === 0) {
    new Notice("주소가 겹친 이미지가 없습니다.");
    return;
  }
  new CollisionRepairModal(plugin.app, plugin, scan).open();
}

const lastSegment = (key: string): string => key.split("/").pop() ?? key;

class CollisionRepairModal extends Modal {
  private choices: RepairChoices;
  private objectUrls: string[] = [];
  private running = false;

  constructor(
    app: App,
    private plugin: A4pImagePlugin,
    private scan: CollisionScan,
  ) {
    super(app);
    this.choices = defaultChoices(scan);
  }

  onOpen(): void {
    this.modalEl.addClass("a4p-image-collision-modal");
    this.render();
  }

  onClose(): void {
    this.revoke();
    this.contentEl.empty();
  }

  private revoke(): void {
    for (const u of this.objectUrls) URL.revokeObjectURL(u);
    this.objectUrls = [];
  }

  private thumb(parent: HTMLElement, bytes: ArrayBuffer | null, mime: string, alt: string): void {
    const box = parent.createDiv({ cls: "a4p-image-collision-thumb" });
    if (!bytes) {
      box.setText("없음");
      return;
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    this.objectUrls.push(url);
    box.createEl("img", { attr: { src: url, alt } });
  }

  private render(): void {
    this.revoke();
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h3", { text: "주소가 겹친 이미지 복구" });
    contentEl.createEl("p", {
      cls: "a4p-image-settings-status-line",
      text:
        "0.2.x 때 서로 다른 이미지가 같은 R2 주소에 덮어써진 묶음입니다. 지금 그 주소에 보이는 그림의 원본은 주소를 그대로 두고, " +
        "나머지는 로컬 원본을 새 주소로 다시 올립니다. 노트 속 링크는 아래에서 고른 그림으로만 바꿉니다. 예전 주소의 객체와 로컬 파일은 지우지 않습니다.",
    });
    for (const g of this.scan.groups) this.renderGroup(contentEl, g);
    contentEl.createDiv({ cls: "a4p-image-modal-buttons a4p-image-collision-buttons" });
    this.renderButtons();
  }

  private renderGroup(parent: HTMLElement, g: ScannedGroup): void {
    const box = parent.createDiv({ cls: "a4p-image-collision-group" });
    box.createEl("h4", { text: `${lastSegment(g.group.r2Key)} — 이미지 ${g.members.length}장이 한 주소를 같이 씀` });

    // 지금 주소가 보여 주는 그림
    const now = box.createDiv({ cls: "a4p-image-collision-now" });
    const mime = g.members[0]?.entry.mime ?? "image/webp";
    this.thumb(now, g.remoteBytes, mime, "지금 주소의 그림");
    const owner = g.members.find((m) => m.entry.id === g.ownerId);
    now.createDiv({
      cls: "a4p-image-collision-now-text",
      text: !g.remoteBytes
        ? "지금 이 주소의 그림을 받지 못했습니다 — 주소는 그대로 두고, 원본이 있는 이미지는 모두 새 주소로 올립니다."
        : owner
          ? `지금 이 주소에는 '${owner.name}'의 그림이 보입니다. 이 이미지는 주소를 그대로 씁니다.`
          : "지금 이 주소의 그림과 같은 로컬 원본이 없습니다 — 원본이 있는 이미지는 모두 새 주소로 올립니다.",
    });

    // 항목
    const list = box.createDiv({ cls: "a4p-image-plan-list" });
    for (const m of g.members) {
      const row = list.createDiv({ cls: "a4p-image-collision-member" });
      this.thumb(row, m.bytes, m.entry.mime, m.name);
      const info = row.createDiv({ cls: "a4p-image-collision-info" });
      info.createDiv({ text: m.name });
      const meta = info.createDiv({ cls: "dedup" });
      const when = new Date(m.entry.uploadedAt ?? m.entry.createdAt).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" });
      if (m.plan.kind === "owner") {
        meta.setText(`${formatBytes(m.entry.size)} · ${when} 올림 · 주소 그대로 (지금 보이는 그림)`);
      } else if (m.plan.kind === "unrecoverable") {
        meta.setText(`${formatBytes(m.entry.size)} · ${when} 올림 · ${m.plan.reason}`);
        row.addClass("is-disabled");
      } else {
        const label = info.createEl("label", { cls: "a4p-image-collision-check" });
        const cb = label.createEl("input", { attr: { type: "checkbox" } });
        cb.checked = this.choices.reupload.has(m.entry.id);
        label.appendText(" 새 주소로 다시 올리기");
        meta.setText(`${formatBytes(m.entry.size)} · ${when} 올림 · 로컬 원본 확인됨`);
        cb.addEventListener("change", () => {
          if (cb.checked) this.choices.reupload.add(m.entry.id);
          else {
            this.choices.reupload.delete(m.entry.id);
            // 이 그림을 고른 링크는 그대로 두기로 되돌린다
            for (const [id, t] of this.choices.targets) if (t === m.entry.id) this.choices.targets.delete(id);
          }
          this.render();
        });
      }
    }

    // 노트 속 링크
    if (g.links.length > 0) {
      box.createEl("h5", { text: `노트 속 링크 ${g.links.length}곳 — 각 링크가 보여 줄 그림` });
      const links = box.createDiv({ cls: "a4p-image-plan-list" });
      const options = g.members.filter((m) => m.plan.kind === "reupload" && this.choices.reupload.has(m.entry.id));
      for (const link of g.links) {
        const row = links.createDiv({ cls: "a4p-image-collision-link" });
        const info = row.createDiv({ cls: "a4p-image-collision-info" });
        info.createDiv({ text: `${link.notePath} · ${link.occ.line}번째 줄` });
        info.createDiv({ cls: "dedup", text: link.context });
        const select = row.createEl("select", { cls: "dropdown" });
        select.createEl("option", { text: owner ? `그대로 두기 ('${owner.name}' 그림)` : "그대로 두기", attr: { value: "" } });
        for (const m of options) select.createEl("option", { text: `'${m.name}'의 새 주소로`, attr: { value: m.entry.id } });
        select.value = this.choices.targets.get(link.id) ?? "";
        select.addEventListener("change", () => {
          if (select.value) this.choices.targets.set(link.id, select.value);
          else this.choices.targets.delete(link.id);
          this.renderButtons();
        });
      }
    } else {
      box.createEl("p", { cls: "a4p-image-settings-status-line", text: "이 주소를 이미지로 쓰는 노트가 없습니다." });
    }
    if (g.others.length > 0) {
      const p = box.createEl("p", { cls: "a4p-image-settings-warning" });
      p.setText(
        `⚠️ 이미지가 아닌 형태(일반 링크·HTML 등)로 이 주소를 쓴 곳 ${g.others.length}곳은 바꾸지 않습니다: ` +
          g.others.map((o) => `${o.notePath} ${o.occ.line}번째 줄`).join(", "),
      );
    }
  }

  private renderButtons(): void {
    const box = this.contentEl.querySelector(".a4p-image-collision-buttons") as HTMLElement | null;
    if (!box) return;
    box.empty();
    const uploads = [...this.choices.reupload].length;
    const links = [...this.choices.targets.values()].filter((t) => this.choices.reupload.has(t)).length;
    box.createEl("button", { text: "취소" }).addEventListener("click", () => this.close());
    const run = box.createEl("button", { text: `실행 — 다시 올리기 ${uploads}개 · 링크 ${links}곳 바꾸기`, cls: "mod-cta" });
    run.disabled = this.running || uploads === 0;
    run.addEventListener("click", () => void this.run());
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.renderButtons();
    let report: RepairReport;
    try {
      report = await executeCollisionRepair(this.plugin, this.scan, this.choices);
    } catch (e) {
      this.running = false;
      new Notice(`복구 중 오류: ${e instanceof Error ? e.message : String(e)}`, 10000);
      this.renderButtons();
      return;
    }
    this.renderReport(report);
  }

  private renderReport(r: RepairReport): void {
    this.revoke();
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h3", { text: "복구 결과" });
    const ul = contentEl.createEl("ul");
    ul.createEl("li", { text: `새 주소로 다시 올림: ${r.reuploaded.length}개` });
    ul.createEl("li", { text: `노트 링크 바꿈: ${r.linksChanged}곳` });
    for (const f of r.failed) ul.createEl("li", { cls: "a4p-image-settings-warning", text: `⚠️ ${f.name}: ${f.error}` });
    for (const p of r.notesSkipped) {
      ul.createEl("li", { cls: "a4p-image-settings-warning", text: `⚠️ ${p}: 미리 본 뒤 본문이 바뀌어 링크를 바꾸지 않았습니다. 다시 실행해 미리 보세요.` });
    }
    for (const k of r.groupsSkipped) {
      ul.createEl("li", { cls: "a4p-image-settings-warning", text: `⚠️ ${lastSegment(k)}: 주소의 그림이 미리 볼 때와 달라 손대지 않았습니다.` });
    }
    contentEl.createEl("p", { cls: "a4p-image-settings-status-line", text: "예전 주소의 객체와 로컬 파일은 그대로 있습니다." });
    const box = contentEl.createDiv({ cls: "a4p-image-modal-buttons" });
    box.createEl("button", { text: "닫기", cls: "mod-cta" }).addEventListener("click", () => this.close());
    new Notice(`A4P Image: 겹친 주소 복구 — 다시 올림 ${r.reuploaded.length}개, 링크 ${r.linksChanged}곳`);
  }
}
