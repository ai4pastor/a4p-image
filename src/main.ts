import { FileSystemAdapter, Menu, Notice, Platform, Plugin, TAbstractFile, TFile, TFolder, normalizePath } from "obsidian";
import { A4pImageSettingTab, A4pImageSettings, DEFAULT_SETTINGS, mergeNamingSettings } from "./settings";
import { ManifestIO, ManifestStore } from "./manifest";
import { R2Client } from "./r2/client";
import { Uploader } from "./uploader";
import { registerPasteHandlers } from "./paste-handler";
import { openRegisterModal } from "./convert-modal";
import { GalleryView, VIEW_TYPE_A4P_IMAGE_GALLERY } from "./gallery-view";
import { runRetryCommand, runTrashUnusedCommand, runUnusedReportCommand } from "./commands";
import { MigrateUrlModal } from "./migrate-modal";
import { registerEditorTracker } from "./insert";
import { EagleClient } from "./eagle/client";
import { EagleSearchModal } from "./eagle/modal";
import { NameReservations } from "./naming";
import { RecoveryModal, RecoveryStore } from "./recovery";
import { Inserter } from "./insert-batch";
import { NativeAttachmentWatcher } from "./native-watcher";
import { openRenameModal } from "./rename-modal";
import { openCollisionRepair } from "./collision-modal";
import { OfflineFallback } from "./offline-fallback";

interface PersistedState {
  settings: A4pImageSettings;
}

export default class A4pImagePlugin extends Plugin {
  settings!: A4pImageSettings;
  manifestStore!: ManifestStore;
  r2!: R2Client;
  uploader!: Uploader;
  eagle!: EagleClient;
  /** 업로더·감시·이름 정리가 같이 쓰는 이름 예약 */
  reservations = new NameReservations();
  /** 볼트에 사본 없이 실패한 붙여넣기 이미지 (세션 동안 메모리) */
  recovery = new RecoveryStore();
  inserter!: Inserter;
  watcher!: NativeAttachmentWatcher;
  /** 클라우드 그림이 안 뜰 때 화면에서만 볼트 사본으로 바꿔 보여 준다 (0.4.0) */
  offline!: OfflineFallback;

  async onload() {
    await this.loadState();

    this.r2 = new R2Client(() => this.settings.r2);
    this.manifestStore = new ManifestStore(this.createManifestIO());
    const loaded = await this.manifestStore.load();
    if (loaded.kind === "recovered") {
      new Notice(
        `A4P Image: 업로드 목록(index.json)이 손상돼 원문을 ${loaded.backupPath}에 보관하고 새 목록으로 시작했습니다.`,
        0,
      );
    } else if (loaded.kind === "read-only") {
      new Notice(
        `A4P Image: 업로드 목록(index.json)을 읽지 못해 이번 실행 동안 목록을 저장하지 않습니다(기존 기록 보호). 원인: ${loaded.error}`,
        0,
      );
    }
    this.uploader = new Uploader(this);
    this.inserter = new Inserter(this);
    this.eagle = new EagleClient(() => this.settings.eagle.apiUrl);
    this.watcher = new NativeAttachmentWatcher(this);
    this.watcher.register();
    this.offline = new OfflineFallback(this);
    this.offline.register();

    if (Platform.isDesktopApp) {
      this.uploader.onUploaded = async (entry) => {
        const { enabled, registerOnUpload, folderId } = this.settings.eagle;
        if (!enabled || !registerOnUpload || !entry.localPath) return;
        if (!(await this.eagle.isAvailable())) return; // Eagle 미실행 — 조용히 스킵
        const adapter = this.app.vault.adapter;
        if (!(adapter instanceof FileSystemAdapter)) return;
        const absPath = adapter.getFullPath(entry.localPath);
        const name = entry.localPath.split("/").pop() ?? entry.localPath;
        await this.eagle.addFromPath(absPath, name, folderId || undefined);
      };
    }

    this.addSettingTab(new A4pImageSettingTab(this.app, this));
    registerPasteHandlers(this);
    registerEditorTracker(this); // 갤러리(사이드 패널)에서도 본문 에디터에 삽입할 수 있게 추적

    // 로컬 백업 경로·노트 경로 추적 — 외부 플러그인의 rename에도 매핑 유지, 지워진 노트의 링크 작업은 버림
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        if (file instanceof TFile) this.manifestStore.handleRename(oldPath, file.path);
      }),
    );
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        if (file instanceof TFile) this.manifestStore.handleDelete(file.path);
      }),
    );

    this.registerView(VIEW_TYPE_A4P_IMAGE_GALLERY, (leaf) => new GalleryView(leaf, this));
    this.addRibbonIcon("image", "A4P Image 갤러리", () => {
      void this.activateGalleryView();
    });

    this.addCommand({
      id: "open-gallery",
      name: "이미지 갤러리 열기",
      callback: () => void this.activateGalleryView(),
    });

    this.addCommand({
      id: "retry-failed-uploads",
      name: "실패한 업로드 재시도",
      callback: () => void runRetryCommand(this),
    });

    this.addCommand({
      id: "recover-failed-pastes",
      name: "실패한 붙여넣기 이미지 복구",
      callback: () => new RecoveryModal(this.app, this).open(),
    });

    this.addCommand({
      id: "repair-collided-urls",
      name: "주소가 겹친 이미지 복구 (미리보기·선택)",
      callback: () => void openCollisionRepair(this),
    });

    this.addCommand({
      id: "rename-note-images",
      name: "현재 노트의 이미지 이름 정리 (미리보기·선택)",
      editorCallback: (_editor, ctx) => {
        if (!ctx.file) {
          new Notice("활성 노트가 없습니다.");
          return;
        }
        void openRenameModal(this, ctx.file);
      },
    });

    this.addCommand({
      id: "register-note-images",
      name: "현재 노트의 이미지 클라우드 등록 (링크 유지·선택 변환)",
      editorCallback: (_editor, ctx) => {
        if (!ctx.file) {
          new Notice("활성 노트가 없습니다.");
          return;
        }
        void openRegisterModal(this, [ctx.file], { scopeLabel: `현재 노트: ${ctx.file.basename}`, defaultMode: "keep-local", allNotesChecked: false });
      },
    });

    this.addCommand({
      id: "convert-current-note",
      name: "현재 노트의 로컬 이미지 → 클라우드 변환",
      editorCallback: (_editor, ctx) => {
        const file = ctx.file;
        if (!file) {
          new Notice("활성 노트가 없습니다.");
          return;
        }
        void openRegisterModal(this, [file], { scopeLabel: `현재 노트: ${file.basename}`, defaultMode: "url", allNotesChecked: true });
      },
    });

    this.addCommand({
      id: "convert-vault",
      name: "볼트 전체의 로컬 이미지 → 클라우드 변환",
      callback: () => {
        void openRegisterModal(this, this.app.vault.getMarkdownFiles(), { scopeLabel: "볼트 전체", defaultMode: "url", allNotesChecked: true });
      },
    });

    // 파일 탐색기 우클릭 — 노트·폴더·여러 노트 선택
    this.registerEvent(
      this.app.workspace.on("file-menu", (menu: Menu, file: TAbstractFile) => {
        const notes = notesUnder(file);
        if (notes.length === 0) return;
        menu.addItem((item) =>
          item
            .setTitle(file instanceof TFolder ? "A4P Image: 폴더 노트의 이미지 클라우드 등록…" : "A4P Image: 이미지 클라우드 등록…")
            .setIcon("upload-cloud")
            .onClick(() => void openRegisterModal(this, notes, { scopeLabel: file.name, defaultMode: "keep-local", allNotesChecked: false })),
        );
      }),
    );
    this.registerEvent(
      this.app.workspace.on("files-menu", (menu: Menu, files: TAbstractFile[]) => {
        const notes = [...new Set(files.flatMap((f) => notesUnder(f)))];
        if (notes.length === 0) return;
        menu.addItem((item) =>
          item
            .setTitle(`A4P Image: 선택한 노트 ${notes.length}개의 이미지 클라우드 등록…`)
            .setIcon("upload-cloud")
            .onClick(() =>
              void openRegisterModal(this, notes, { scopeLabel: `선택한 노트 ${notes.length}개`, defaultMode: "keep-local", allNotesChecked: false }),
            ),
        );
      }),
    );

    this.addCommand({
      id: "migrate-base-url",
      name: "이미지 주소 일괄 변경 (도메인 전환·주소 복구)",
      callback: () => new MigrateUrlModal(this.app, this).open(),
    });

    this.addCommand({
      id: "unused-report",
      name: "미사용 이미지·첨부 리포트 생성",
      callback: () => void runUnusedReportCommand(this),
    });

    this.addCommand({
      id: "trash-unused",
      name: "미사용 이미지·첨부 휴지통 이동 (선택·승인 필요)",
      callback: () => void runTrashUnusedCommand(this),
    });

    if (Platform.isDesktopApp) {
      this.addCommand({
        id: "eagle-search-insert",
        name: "Eagle에서 이미지 검색·삽입",
        editorCheckCallback: (checking, editor, ctx) => {
          if (!this.settings.eagle.enabled) return false;
          if (checking) return true;
          void EagleSearchModal.open(this, editor, ctx.file ?? null);
          return true;
        },
      });
    }
  }

  onunload() {
    this.watcher?.destroy();
    this.offline?.restoreAll();
    void this.manifestStore.flush();
  }

  /** 열려 있는 갤러리 뷰 전체 갱신 — 삭제 등 매니페스트 변경 후 호출 */
  refreshGalleryViews(): void {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_A4P_IMAGE_GALLERY)) {
      if (leaf.view instanceof GalleryView) leaf.view.refresh();
    }
  }

  async activateGalleryView(): Promise<void> {
    const { workspace } = this.app;
    let leaf: import("obsidian").WorkspaceLeaf | null =
      workspace.getLeavesOfType(VIEW_TYPE_A4P_IMAGE_GALLERY)[0] ?? null;
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
      if (!leaf) return;
      await leaf.setViewState({ type: VIEW_TYPE_A4P_IMAGE_GALLERY, active: true });
    }
    void workspace.revealLeaf(leaf);
  }

  /**
   * index.json 입출력 — 파일 없음(null)과 읽기 실패(throw)를 구분한다.
   * 손상된 원문은 index.corrupt-날짜.json으로 먼저 보관한다 (덮어쓰지 않는다).
   */
  private createManifestIO(): ManifestIO {
    const dir = this.manifest.dir ?? normalizePath(`${this.app.vault.configDir}/plugins/${this.manifest.id}`);
    const indexPath = normalizePath(`${dir}/index.json`);
    const adapter = this.app.vault.adapter;
    return {
      read: async () => {
        if (!(await adapter.exists(indexPath))) return null;
        return adapter.read(indexPath);
      },
      write: (content) => adapter.write(indexPath, content),
      backup: async (content) => {
        const d = new Date();
        const pad = (n: number) => String(n).padStart(2, "0");
        const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
        let path = normalizePath(`${dir}/index.corrupt-${stamp}.json`);
        for (let i = 2; await adapter.exists(path); i++) path = normalizePath(`${dir}/index.corrupt-${stamp}-${i}.json`);
        await adapter.write(path, content);
        return path;
      },
    };
  }

  async loadState() {
    const raw = ((await this.loadData()) ?? {}) as Partial<PersistedState>;
    const saved = raw.settings ?? ({} as Partial<A4pImageSettings>);
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...saved,
      r2: { ...DEFAULT_SETTINGS.r2, ...(saved.r2 ?? {}) },
      naming: mergeNamingSettings(saved.naming),
      compress: { ...DEFAULT_SETTINGS.compress, ...(saved.compress ?? {}) },
      eagle: { ...DEFAULT_SETTINGS.eagle, ...(saved.eagle ?? {}) },
    };
  }

  async persist() {
    const payload: PersistedState = { settings: this.settings };
    await this.saveData(payload);
  }
}

/** 노트면 그 노트, 폴더면 안의 모든 노트 */
function notesUnder(file: TAbstractFile): TFile[] {
  if (file instanceof TFile) return file.extension === "md" ? [file] : [];
  if (file instanceof TFolder) {
    const out: TFile[] = [];
    const walk = (f: TFolder) => {
      for (const c of f.children) {
        if (c instanceof TFolder) walk(c);
        else if (c instanceof TFile && c.extension === "md") out.push(c);
      }
    };
    walk(file);
    return out;
  }
  return [];
}
