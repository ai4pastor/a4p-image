import { Notice, TFile } from "obsidian";
import type A4pImagePlugin from "./main";
import { buildLocalLookup, canonicalUrl, isLocalResourceSrc, isSvgUrl, judgeImg } from "./offline-plan";

/** 볼트 사본으로 바꿔 보여 주는 동안 원래 공개 주소를 적어 두는 속성 */
const REMOTE_ATTR = "data-a4p-remote";
const TICK_MS = 3000;
const LOOKUP_TTL_MS = 2000;
const NOTICE_GAP_MS = 5 * 60 * 1000;

/**
 * 볼트 사본으로 보여 주기 (0.4.0).
 *
 * 노트 본문은 건드리지 않는다 — 공개 주소 그대로다. 화면에 그려진 <img>만 본다:
 * - 클라우드 그림이 실패하면(error) 업로드 목록에서 그 주소의 볼트 사본을 찾아 src를 바꾼다.
 * - 플러그인이 켜지기 전에 이미 깨진 그림·오래 걸리는 그림은 주기 점검이 잡는다.
 * - 다시 연결되면(online) 원래 주소로 되돌린다.
 * 원래 주소는 data-a4p-remote에 남긴다. 끄거나 플러그인을 내리면 모두 되돌린다.
 */
export class OfflineFallback {
  private docs = new Set<Document>();
  private pendingSince = new WeakMap<HTMLImageElement, number>();
  private lookup: Map<string, string[] | null> | null = null;
  private lookupAt = 0;
  private lastNoticeAt = 0;

  constructor(private plugin: A4pImagePlugin) {}

  private get enabled(): boolean {
    return this.plugin.settings.offlineFallback;
  }

  register(): void {
    const { plugin } = this;
    const ws = plugin.app.workspace;
    this.attach(document, window);
    plugin.registerEvent(ws.on("window-open", (_w, win) => this.attach(win.document, win)));
    plugin.registerEvent(ws.on("window-close", (_w, win) => this.docs.delete(win.document)));
    plugin.registerInterval(window.setInterval(() => this.tick(), TICK_MS));
    ws.onLayoutReady(() => {
      // 이미 떠 있는 팝아웃 창
      ws.iterateAllLeaves((leaf) => {
        const doc = leaf.view.containerEl.ownerDocument;
        const win = doc.defaultView;
        if (win) this.attach(doc, win);
      });
      this.tick();
    });
  }

  private attach(doc: Document, win: Window): void {
    if (this.docs.has(doc)) return;
    this.docs.add(doc);
    // error는 위로 올라오지 않으므로 캡처 단계에서 받는다
    this.plugin.registerDomEvent(
      doc,
      "error",
      (evt) => {
        const target = evt.target as HTMLElement | null;
        if (target && target.tagName === "IMG") this.onImgError(target as HTMLImageElement);
      },
      true,
    );
    this.plugin.registerDomEvent(win, "online", () => this.restoreAll());
  }

  private onImgError(img: HTMLImageElement): void {
    if (!this.enabled) return;
    if (this.showingLocal(img)) return; // 볼트 사본도 못 읽었다 — 더 바꾸지 않는다
    this.trySwap(img);
  }

  /**
   * 지금 볼트 사본을 보여 주는 중인가 — 원래 주소를 적어 뒀고 src가 볼트 파일이다.
   * 표시는 남았는데 src가 다시 공개 주소면(편집으로 주소가 바뀌어 옵시디언이 같은 <img>를 다시 썼다)
   * 낡은 표시를 지우고 새 그림으로 본다.
   */
  private showingLocal(img: HTMLImageElement): boolean {
    if (!img.hasAttribute(REMOTE_ATTR)) return false;
    if (isLocalResourceSrc(img.getAttribute("src"))) return true;
    img.removeAttribute(REMOTE_ATTR);
    return false;
  }

  private trySwap(img: HTMLImageElement): boolean {
    const src = img.getAttribute("src");
    const file = this.localFor(src);
    if (!src || !file) return false;
    img.setAttribute(REMOTE_ATTR, src);
    img.src = this.plugin.app.vault.getResourcePath(file);
    this.pendingSince.delete(img);
    this.announce();
    return true;
  }

  private candidates(src: string | null): string[] | null {
    const key = canonicalUrl(src);
    if (!key) return null;
    const now = Date.now();
    if (!this.lookup || now - this.lookupAt > LOOKUP_TTL_MS) {
      this.lookup = buildLocalLookup(this.plugin.manifestStore.all());
      this.lookupAt = now;
    }
    return this.lookup.get(key) ?? null;
  }

  /** 이 공개 주소의 볼트 사본 — 업로드 목록에 있고 파일이 실제로 있을 때만 */
  private localFor(src: string | null): TFile | null {
    for (const path of this.candidates(src) ?? []) {
      const file = this.plugin.app.vault.getAbstractFileByPath(path);
      if (file instanceof TFile) return file;
    }
    return null;
  }

  /** 주기 점검 — 실패 이벤트를 놓친 그림(플러그인이 켜지기 전)과 오래 걸리는 그림 */
  private tick(): void {
    if (!this.enabled) return;
    const now = Date.now();
    for (const doc of this.docs) {
      for (const img of Array.from(doc.querySelectorAll<HTMLImageElement>('img[src^="http"]'))) {
        if (this.showingLocal(img)) continue;
        const src = img.getAttribute("src");
        if (!this.candidates(src)?.length) continue; // 우리가 올린 그림이 아니거나 사본이 없다
        let pendingForMs = 0;
        if (!img.complete) {
          const since = this.pendingSince.get(img);
          if (since === undefined) this.pendingSince.set(img, now);
          else pendingForMs = now - since;
        }
        const verdict = judgeImg({
          complete: img.complete,
          naturalWidth: img.naturalWidth,
          pendingForMs,
          isSvg: isSvgUrl(src ?? ""),
          lazy: img.loading === "lazy",
        });
        if (verdict === "swap") this.trySwap(img);
        else if (verdict === "ok") this.pendingSince.delete(img);
      }
    }
  }

  /** 볼트 사본으로 보여 주던 그림을 모두 원래 공개 주소로 되돌린다 — 다시 실패하면 다시 바뀐다 */
  restoreAll(): number {
    let count = 0;
    for (const doc of this.docs) {
      for (const img of Array.from(doc.querySelectorAll<HTMLImageElement>(`img[${REMOTE_ATTR}]`))) {
        const remote = img.getAttribute(REMOTE_ATTR);
        img.removeAttribute(REMOTE_ATTR);
        this.pendingSince.delete(img);
        // src가 이미 다른 공개 주소로 바뀌었으면 옛 주소로 덮어쓰지 않는다
        if (remote && isLocalResourceSrc(img.getAttribute("src"))) {
          img.setAttribute("src", remote);
          count++;
        }
      }
    }
    return count;
  }

  private announce(): void {
    const now = Date.now();
    if (now - this.lastNoticeAt < NOTICE_GAP_MS) return;
    this.lastNoticeAt = now;
    new Notice("A4P Image: 클라우드 그림을 불러오지 못해 볼트에 있는 사본으로 보여 줍니다. 노트의 주소는 바뀌지 않습니다.");
  }
}
