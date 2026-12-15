/**
 * 실패한 붙여넣기 이미지 보관함 — 세션 동안 메모리에만 둔다.
 *
 * 스크린샷처럼 다른 원본이 없는 입력은 로컬 저장과 업로드가 모두 실패하면 클립보드를 바꾸는 순간 사라진다.
 * 그래서 볼트에 사본이 없는 실패 입력의 바이트를 여기 보관하고, 노트에는 위치 표시 주석을 남겨
 * '실패한 붙여넣기 이미지 복구' 창에서 다시 시도·볼트에 저장·버리기를 고르게 한다.
 * 로컬 백업을 끈 사용자의 동의 없이 디스크에 사본을 만들지 않는다 (볼트에 저장은 사용자가 고를 때만).
 */
import { App, Modal, Notice, Setting } from "obsidian";
import type A4pImagePlugin from "./main";
import { formatBytes } from "./convert";
import { secureRandomId } from "./filename";
import { replaceMarker } from "./note-edit";

export interface RecoveryItem {
  id: string;
  /** 원본 파일 이름 */
  name: string;
  mime: string;
  buf: ArrayBuffer;
  /** 입력 바이트 해시 — 같은 이미지가 두 번 들어오지 않게 */
  hash: string;
  notePath: string | null;
  origin: "paste" | "drop" | "eagle";
  error: string;
  at: number;
  /** 노트에 남긴 위치 표시 주석 (없으면 null — 표식이 지워져 넣지 못함) */
  marker: string | null;
}

const MAX_ITEMS = 20;
const MAX_BYTES = 200 * 1024 * 1024;

export function recoveryMarker(id: string, name: string): string {
  const safe = name.replace(/%%/g, "%").replace(/[\r\n]+/g, " ").slice(0, 60);
  return `%%a4p-image 실패 ${id}: ${safe} — 명령 팔레트의 '실패한 붙여넣기 이미지 복구'에서 다시 시도하세요%%`;
}

export class RecoveryStore {
  private items: RecoveryItem[] = [];

  constructor(private onChange?: () => void) {}

  /** 보관 — 같은 노트에 같은 바이트가 이미 있으면 그 항목을 돌려준다 */
  add(item: Omit<RecoveryItem, "id" | "at" | "marker">): RecoveryItem {
    const same = this.items.find((i) => i.hash === item.hash && i.notePath === item.notePath);
    if (same) return same;
    const full: RecoveryItem = { ...item, id: secureRandomId(6), at: Date.now(), marker: null };
    full.marker = recoveryMarker(full.id, full.name);
    this.items.push(full);
    this.evict();
    this.onChange?.();
    return full;
  }

  private evict(): void {
    let total = this.items.reduce((s, i) => s + i.buf.byteLength, 0);
    while (this.items.length > MAX_ITEMS || (total > MAX_BYTES && this.items.length > 1)) {
      const dropped = this.items.shift();
      if (!dropped) break;
      total -= dropped.buf.byteLength;
      console.warn(`[a4p-image] 실패 보관함이 가득 차 가장 오래된 항목을 비웠습니다: ${dropped.name}`);
    }
  }

  list(): RecoveryItem[] {
    return [...this.items];
  }

  get(id: string): RecoveryItem | null {
    return this.items.find((i) => i.id === id) ?? null;
  }

  /** 노트에 위치 표시를 넣지 못했을 때 */
  clearMarker(id: string): void {
    const item = this.get(id);
    if (item) item.marker = null;
  }

  remove(id: string): void {
    this.items = this.items.filter((i) => i.id !== id);
    this.onChange?.();
  }

  get size(): number {
    return this.items.length;
  }
}

/** 실패 보관함 창 — 다시 시도 / 볼트에만 저장 / 버리기 */
export class RecoveryModal extends Modal {
  private urls: string[] = [];

  constructor(
    app: App,
    private plugin: A4pImagePlugin,
  ) {
    super(app);
  }

  onOpen(): void {
    this.render();
  }

  private render(): void {
    const { contentEl } = this;
    contentEl.empty();
    this.revokeUrls();
    contentEl.addClass("a4p-image-recovery");
    contentEl.createEl("h3", { text: "실패한 붙여넣기 이미지 복구" });
    const items = this.plugin.recovery.list();
    if (items.length === 0) {
      contentEl.createEl("p", { text: "보관 중인 실패 이미지가 없습니다." });
      return;
    }
    contentEl.createEl("p", {
      cls: "a4p-image-settings-status-line",
      text:
        "볼트에 사본이 없는 실패 이미지입니다. 옵시디언을 다시 시작하면 사라지니 지금 다시 시도하거나 볼트에 저장하세요. " +
        "성공하면 노트의 위치 표시 주석이 이미지로 바뀝니다.",
    });

    for (const item of items) {
      const row = contentEl.createDiv({ cls: "a4p-image-recovery-row" });
      const url = URL.createObjectURL(new Blob([item.buf], { type: item.mime }));
      this.urls.push(url);
      row.createEl("img", { cls: "a4p-image-recovery-thumb", attr: { src: url, alt: item.name } });
      const info = row.createDiv({ cls: "a4p-image-recovery-info" });
      info.createDiv({ text: `${item.name} · ${formatBytes(item.buf.byteLength)}` });
      info.createDiv({
        cls: "a4p-image-recovery-meta",
        text: `${item.notePath ?? "노트 미확정"} · ${new Date(item.at).toLocaleTimeString()} · ${item.error}`,
      });
      if (!item.marker) {
        info.createDiv({ cls: "a4p-image-recovery-meta", text: "노트에 위치 표시가 없어 성공하면 링크를 클립보드에 복사합니다." });
      }
      new Setting(row)
        .addButton((b) =>
          b
            .setButtonText("다시 시도")
            .setCta()
            .onClick(() => void this.retry(item, false)),
        )
        .addButton((b) => b.setButtonText("볼트에만 저장").onClick(() => void this.retry(item, true)))
        .addButton((b) =>
          b
            .setButtonText("버리기")
            .setWarning()
            .onClick(() => void this.discard(item)),
        );
    }
  }

  private async retry(item: RecoveryItem, localOnly: boolean): Promise<void> {
    const { plugin } = this;
    const outcome = await plugin.uploader.process(item.buf, {
      name: item.name,
      mime: item.mime,
      sourceNotePath: item.notePath,
      origin: item.origin,
      localOnly: localOnly || !plugin.r2.isConfigured(),
    });
    const text = await plugin.inserter.textForOutcome(outcome, item.notePath);
    if (outcome.status === "failed" && !outcome.localPath) {
      new Notice(`다시 실패했습니다: ${outcome.error}`, 8000);
      return;
    }
    await this.placeText(item, text);
    plugin.recovery.remove(item.id);
    this.render();
  }

  private async placeText(item: RecoveryItem, text: string): Promise<void> {
    if (item.marker) {
      const res = await replaceMarker(this.app, item.notePath, item.marker, text);
      if (res === "editor" || res === "file") {
        new Notice("노트의 위치 표시를 이미지로 바꿨습니다.");
        return;
      }
    }
    if (text) {
      await navigator.clipboard.writeText(text);
      new Notice("노트에서 위치 표시를 찾지 못해 이미지 링크를 클립보드에 복사했습니다.", 8000);
    }
  }

  private async discard(item: RecoveryItem): Promise<void> {
    if (item.marker) await replaceMarker(this.app, item.notePath, item.marker, "");
    this.plugin.recovery.remove(item.id);
    new Notice(`${item.name}을(를) 보관함에서 버렸습니다.`);
    this.render();
  }

  private revokeUrls(): void {
    for (const u of this.urls) URL.revokeObjectURL(u);
    this.urls = [];
  }

  onClose(): void {
    this.revokeUrls();
    this.contentEl.empty();
  }
}
