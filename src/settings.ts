import { App, Modal, Notice, Platform, PluginSettingTab, Setting, normalizePath } from "obsidian";
import type A4pImagePlugin from "./main";
import type { CompressSettings } from "./compress";
import { DEFAULT_NAMING_RULES, DropRule, describeRule, validateTemplate, cleanDelimiter } from "./naming";
import { FolderSuggest, describeFolder } from "./folder-suggest";
import { PIR_PLUGIN_ID, PirSettings, importPirRules, parsePirSettings, pirExamples, pirRiskNotes } from "./pir-compat";

export interface NamingSettings {
  /** 붙여넣기 이름 템플릿 — 지원 변수 {{fileName}} */
  template: string;
  /** 번호 구분자 */
  delimiter: string;
  numberAtStart: boolean;
  numberFirst: boolean;
  /** 드롭 파일 이름: keep-suffix 원본+임의4자(기존) / keep 원본 그대로 / note 붙여넣기와 같은 규칙 */
  dropRule: DropRule;
  /** 이 글자로 시작하는 이미지는 이름·형식을 바꾸지 않는다 (붙여넣어도 로컬에만 저장) */
  protectPrefixes: string[];
  /** 이 폴더(로 들어가는) 이미지는 이름·형식을 바꾸지 않는다 */
  protectFolders: string[];
  /** R2 미설정이어도 이미지만 있는 붙여넣기·드롭을 직접 처리 (로컬 저장 + 이름) */
  handleWithoutR2: boolean;
  /** 기본 붙여넣기로 넘어간 이미지를 확실할 때만 이름 정리 */
  watchNative: boolean;
}

export interface A4pImageSettings {
  r2: {
    accountId: string;
    accessKeyId: string;
    secretAccessKey: string;
    bucket: string;
    /** 예: https://pub-xxxx.r2.dev 또는 커스텀 도메인 */
    publicBaseUrl: string;
    keyPrefix: string;
  };
  /** 붙여넣기 파일명 규칙 — note: {노트제목}_{번호}, timestamp: img-날짜-시간 */
  namingScheme: "note" | "timestamp";
  /** (0.3.0) 이미지 이름 규칙 — Paste image rename 통합 */
  naming: NamingSettings;
  /** 업로드 전 이미지 최적화 (리사이즈·WebP 변환·EXIF 제거) */
  compress: CompressSettings;
  /** false = 클라우드 온리 (볼트에 백업을 남기지 않음) */
  localBackup: boolean;
  /** "" = 볼트 첨부 설정(getAvailablePathForAttachment)을 그대로 따름 */
  attachmentSubfolder: string;
  /** 업로드 실패 시 ![[로컬]] 임베드로 폴백 */
  fallbackToLocalEmbed: boolean;
  /** (0.4.0) 클라우드 그림이 안 뜨면 화면에서만 볼트 사본으로 보여 준다 — 노트 본문은 바꾸지 않는다 */
  offlineFallback: boolean;
  imageExtensions: string[];
  /** 미사용 이미지 리포트 노트를 만들 폴더 ("" = 볼트 루트) */
  reportFolder: string;
  /** 미사용 분석·정리에 이미지 외 첨부 파일도 포함 */
  includeAttachments: boolean;
  /** 첨부로 간주할 확장자 허용 목록 — 여기 없는 확장자는 절대 정리 후보에 오르지 않음 */
  attachmentExtensions: string[];
  eagle: {
    enabled: boolean;
    apiUrl: string;
    registerOnUpload: boolean;
    folderId: string;
  };
}

export const DEFAULT_SETTINGS: A4pImageSettings = {
  r2: {
    accountId: "",
    accessKeyId: "",
    secretAccessKey: "",
    bucket: "",
    publicBaseUrl: "",
    keyPrefix: "obsidian",
  },
  namingScheme: "note",
  naming: {
    ...DEFAULT_NAMING_RULES,
    handleWithoutR2: false,
    watchNative: false,
  },
  compress: {
    enabled: true,
    maxWidth: 1920,
    quality: 0.85,
    convertToWebp: true,
  },
  localBackup: true,
  attachmentSubfolder: "",
  fallbackToLocalEmbed: true,
  offlineFallback: true,
  imageExtensions: ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"],
  reportFolder: "",
  includeAttachments: true,
  attachmentExtensions: [
    "pdf",
    "mp3",
    "m4a",
    "wav",
    "ogg",
    "mp4",
    "mov",
    "webm",
    "doc",
    "docx",
    "xls",
    "xlsx",
    "ppt",
    "pptx",
    "hwp",
    "hwpx",
    "zip",
  ],
  eagle: {
    enabled: false,
    apiUrl: "http://localhost:41595",
    registerOnUpload: false,
    folderId: "",
  },
};

/** 저장된 naming 값을 기본값과 합치며 타입을 확인한다 (손상·옛 값은 기본값으로) */
export function mergeNamingSettings(saved: unknown): NamingSettings {
  const d = DEFAULT_SETTINGS.naming;
  const s = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  const str = (v: unknown, fallback: string) => (typeof v === "string" ? v : fallback);
  const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const drop = s.dropRule === "keep" || s.dropRule === "note" || s.dropRule === "keep-suffix" ? s.dropRule : d.dropRule;
  return {
    template: str(s.template, d.template),
    delimiter: str(s.delimiter, d.delimiter),
    numberAtStart: bool(s.numberAtStart, d.numberAtStart),
    numberFirst: bool(s.numberFirst, d.numberFirst),
    dropRule: drop,
    protectPrefixes: list(s.protectPrefixes),
    protectFolders: list(s.protectFolders),
    handleWithoutR2: bool(s.handleWithoutR2, d.handleWithoutR2),
    watchNative: bool(s.watchNative, d.watchNative),
  };
}

interface PluginRegistry {
  enabledPlugins?: Set<string>;
  manifests?: Record<string, { version?: string }>;
}

function pluginRegistry(app: App): PluginRegistry {
  return ((app as unknown as { plugins?: PluginRegistry }).plugins ?? {}) as PluginRegistry;
}

export class A4pImageSettingTab extends PluginSettingTab {
  plugin: A4pImagePlugin;

  constructor(app: App, plugin: A4pImagePlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  /** 경로 입력 + 폴더 자동완성 + 검증 버튼 */
  private folderSetting(
    container: HTMLElement,
    name: string,
    desc: string,
    value: string,
    placeholder: string,
    onSave: (v: string) => Promise<void>,
  ): void {
    let statusEl: HTMLElement | null = null;
    let inputEl: HTMLInputElement | null = null;
    const setting = new Setting(container)
      .setName(name)
      .setDesc(desc)
      .addText((text) => {
        inputEl = text.inputEl;
        text
          .setPlaceholder(placeholder)
          .setValue(value)
          .onChange(async (v) => {
            await onSave(v.trim().replace(/\/+$/g, ""));
          });
        new FolderSuggest(this.app, text.inputEl);
      })
      .addButton((btn) =>
        btn.setButtonText("검증").onClick(() => {
          const v = inputEl?.value ?? "";
          const r = v.trim() ? describeFolder(this.app, v, this.plugin.settings.imageExtensions) : { ok: true, text: "비워 두면 기본 위치를 씁니다." };
          statusEl?.setText(r.text);
        }),
      );
    statusEl = setting.descEl.createDiv({ cls: "a4p-image-settings-status-line" });
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    const s = this.plugin.settings;

    new Setting(containerEl).setName("Cloudflare R2").setHeading();

    const r2Desc = containerEl.createEl("p", { cls: "a4p-image-settings-status-line" });
    r2Desc.setText(
      "Cloudflare 대시보드에서 R2 버킷 생성 → Public access(r2.dev 또는 커스텀 도메인) 활성화 → " +
        "API Token(Object Read & Write)을 만들어 아래에 입력하세요. 자세한 절차는 README 참고.",
    );

    new Setting(containerEl)
      .setName("Account ID")
      .setDesc("Cloudflare 대시보드 우측(또는 R2 개요)에 표시되는 계정 ID입니다.")
      .addText((text) =>
        text.setValue(s.r2.accountId).onChange(async (value) => {
          s.r2.accountId = value.trim();
          await this.plugin.persist();
        }),
      );

    new Setting(containerEl)
      .setName("Access Key ID")
      .setDesc("R2 API Token의 Access Key ID입니다.")
      .addText((text) =>
        text.setValue(s.r2.accessKeyId).onChange(async (value) => {
          s.r2.accessKeyId = value.trim();
          await this.plugin.persist();
        }),
      );

    new Setting(containerEl)
      .setName("Secret Access Key")
      .setDesc("R2 API Token의 Secret입니다. 이 값은 볼트의 플러그인 data.json에 저장되니 볼트를 공개 저장소에 올리지 마세요.")
      .addText((text) => {
        text.inputEl.type = "password";
        text.setValue(s.r2.secretAccessKey).onChange(async (value) => {
          s.r2.secretAccessKey = value.trim();
          await this.plugin.persist();
        });
      });

    new Setting(containerEl)
      .setName("버킷 이름")
      .setDesc("업로드할 R2 버킷 이름 (예: obsidian-images)")
      .addText((text) =>
        text.setValue(s.r2.bucket).onChange(async (value) => {
          s.r2.bucket = value.trim();
          await this.plugin.persist();
        }),
      );

    new Setting(containerEl)
      .setName("공개 base URL")
      .setDesc("버킷의 공개 접근 URL (예: https://pub-xxxx.r2.dev 또는 https://img.example.com). 노트에 삽입되는 링크의 앞부분이 됩니다.")
      .addText((text) =>
        text
          .setPlaceholder("https://pub-xxxx.r2.dev")
          .setValue(s.r2.publicBaseUrl)
          .onChange(async (value) => {
            s.r2.publicBaseUrl = value.trim();
            await this.plugin.persist();
          }),
      );

    let statusEl: HTMLElement;

    new Setting(containerEl)
      .setName("키 접두사")
      .setDesc(
        "R2 안에서 객체 키 앞에 붙는 폴더 경로입니다. 새 키는 {접두사}/{연도}/{월}/{파일 이름}-{식별자 8자}.{확장자} 형태입니다 " +
          "(0.3.0부터 — 같은 키에 다른 이미지가 올라가 덮어쓰는 일을 막습니다. 예전 키·주소는 그대로입니다).",
      )
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_SETTINGS.r2.keyPrefix)
          .setValue(s.r2.keyPrefix)
          .onChange(async (value) => {
            s.r2.keyPrefix = value.trim();
            await this.plugin.persist();
          }),
      )
      .addButton((btn) =>
        btn
          .setButtonText("연결 테스트")
          .setCta()
          .onClick(async () => {
            btn.setDisabled(true);
            statusEl.empty();
            statusEl.createEl("p", { text: "테스트 객체를 업로드하는 중…", cls: "a4p-image-settings-status-line" });
            const result = await this.plugin.r2.testConnection();
            btn.setDisabled(false);
            statusEl.empty();
            statusEl.createEl("p", {
              text: result.ok ? `✅ ${result.message}` : `❌ ${result.message}`,
              cls: "a4p-image-settings-status-line",
            });
          }),
      );

    statusEl = containerEl.createDiv({ cls: "a4p-image-settings-status" });

    new Setting(containerEl).setName("동작").setHeading();

    new Setting(containerEl)
      .setName("로컬 백업 유지")
      .setDesc(
        "켜면 업로드한 이미지를 볼트 첨부 폴더에도 저장합니다 (권장 — 클라우드 장애·서비스 종료에도 안전). " +
          "0.3.0부터는 로컬 저장이 실패하면 업로드하지 않고 알립니다(이미지가 서버에만 남지 않게). " +
          "끄면 노트에 URL만 남고 볼트에는 파일이 저장되지 않습니다.",
      )
      .addToggle((toggle) =>
        toggle.setValue(s.localBackup).onChange(async (value) => {
          s.localBackup = value;
          await this.plugin.persist();
        }),
      );

    this.folderSetting(
      containerEl,
      "첨부 폴더 오버라이드",
      "비우면 옵시디언의 첨부 파일 설정 위치를 그대로 따릅니다. 지정하면 그 폴더(볼트 루트 기준)에 저장합니다.",
      s.attachmentSubfolder,
      "예: 900. Settings/905. Attached file",
      async (v) => {
        s.attachmentSubfolder = v;
        await this.plugin.persist();
      },
    );

    new Setting(containerEl)
      .setName("업로드 실패 시 로컬 임베드 폴백")
      .setDesc(
        "오프라인 등으로 업로드가 실패하면 노트에 로컬 파일 링크를 대신 넣고, 나중에 '실패한 업로드 재시도'가 성공하면 그 노트의 그 링크만 공개 URL로 바꿉니다.",
      )
      .addToggle((toggle) =>
        toggle.setValue(s.fallbackToLocalEmbed).onChange(async (value) => {
          s.fallbackToLocalEmbed = value;
          await this.plugin.persist();
        }),
      );

    new Setting(containerEl)
      .setName("클라우드 그림이 안 뜰 때 볼트 사본으로 보여 주기")
      .setDesc(
        "오프라인이거나 클라우드에 닿지 않아 그림이 안 뜨면, 그 자리에 볼트에 저장해 둔 사본을 대신 보여 줍니다. " +
          "노트의 주소는 바꾸지 않고 화면에서만 바꾸며, 다시 연결되면 클라우드 그림으로 돌아갑니다. " +
          "이 기기의 볼트에 사본이 있고 업로드 목록에 기록된 그림만 됩니다('로컬 백업 유지'를 켜 두세요).",
      )
      .addToggle((toggle) =>
        toggle.setValue(s.offlineFallback).onChange(async (value) => {
          s.offlineFallback = value;
          await this.plugin.persist();
          if (!value) this.plugin.offline.restoreAll();
        }),
      );

    this.displayNaming(containerEl);
    this.displayPirHelper(containerEl);

    new Setting(containerEl).setName("이미지 최적화").setHeading();

    new Setting(containerEl)
      .setName("업로드 전 압축")
      .setDesc(
        "붙여넣는 이미지를 리사이즈·재인코딩해 용량을 크게 줄이고, EXIF(GPS 위치·기기 정보)를 제거합니다. " +
          "svg·gif, 보호 대상, 기존 파일 등록에는 적용하지 않습니다.",
      )
      .addToggle((toggle) =>
        toggle.setValue(s.compress.enabled).onChange(async (value) => {
          s.compress.enabled = value;
          await this.plugin.persist();
          this.display();
        }),
      );

    if (s.compress.enabled) {
      new Setting(containerEl)
        .setName("WebP로 변환")
        .setDesc("PNG/JPEG를 WebP로 변환합니다 (보통 용량 70~90% 절감). 끄면 원본 형식을 유지한 채 리사이즈·재인코딩만 합니다.")
        .addToggle((toggle) =>
          toggle.setValue(s.compress.convertToWebp).onChange(async (value) => {
            s.compress.convertToWebp = value;
            await this.plugin.persist();
            this.display();
          }),
        );

      new Setting(containerEl)
        .setName("최대 폭 (px)")
        .setDesc("이보다 넓은 이미지는 비율을 유지하며 축소합니다. 0이면 제한 없음. 기본 1920.")
        .addText((text) =>
          text
            .setPlaceholder("1920")
            .setValue(String(s.compress.maxWidth))
            .onChange(async (value) => {
              const n = parseInt(value, 10);
              s.compress.maxWidth = Number.isFinite(n) && n >= 0 ? n : 1920;
              await this.plugin.persist();
            }),
        );

      new Setting(containerEl)
        .setName("인코딩 품질")
        .setDesc("WebP/JPEG 품질 (50~100%). 기본 85% — 화면용으로는 차이가 거의 보이지 않습니다.")
        .addSlider((slider) =>
          slider
            .setLimits(50, 100, 5)
            .setValue(Math.round(s.compress.quality * 100))
            .setDynamicTooltip()
            .onChange(async (value) => {
              s.compress.quality = value / 100;
              await this.plugin.persist();
            }),
        );
    }

    this.folderSetting(
      containerEl,
      "리포트 폴더",
      "미사용 이미지·첨부 리포트 노트를 만들 폴더입니다. 비우면 볼트 루트에 만듭니다.",
      s.reportFolder,
      "예: image",
      async (v) => {
        s.reportFolder = v;
        await this.plugin.persist();
      },
    );

    new Setting(containerEl).setName("미사용 첨부 파일 정리").setHeading();

    new Setting(containerEl)
      .setName("첨부 파일도 분석에 포함")
      .setDesc(
        "미사용 리포트·정리에서 이미지 외 첨부 파일(PDF·오디오 등)도 함께 분석합니다. " +
          "어떤 노트도 링크·임베드하지 않는 파일만 후보에 오르며, 캔버스에서 쓰는 파일은 보호됩니다. " +
          "정리는 항상 볼트 .trash/ 이동(복구 가능)뿐입니다.",
      )
      .addToggle((toggle) =>
        toggle.setValue(s.includeAttachments).onChange(async (value) => {
          s.includeAttachments = value;
          await this.plugin.persist();
          this.display();
        }),
      );

    if (s.includeAttachments) {
      new Setting(containerEl)
        .setName("첨부로 간주할 확장자")
        .setDesc("쉼표로 구분합니다. 여기 나열된 확장자만 분석 대상이 됩니다 — 노트(md)·캔버스·설정 파일 등은 목록에 넣지 마세요.")
        .addTextArea((text) =>
          text
            .setPlaceholder(DEFAULT_SETTINGS.attachmentExtensions.join(", "))
            .setValue(s.attachmentExtensions.join(", "))
            .onChange(async (value) => {
              s.attachmentExtensions = value
                .split(",")
                .map((x) => x.trim().toLowerCase().replace(/^\./, ""))
                .filter((x) => x.length > 0 && x !== "md" && x !== "canvas");
              await this.plugin.persist();
            }),
        );
    }

    if (Platform.isDesktopApp) {
      new Setting(containerEl).setName("Eagle 연동 (데스크톱 전용)").setHeading();

      new Setting(containerEl)
        .setName("Eagle 연동 사용")
        .setDesc("Eagle 앱이 실행 중일 때 검색·등록 기능을 사용합니다. Eagle이 없으면 조용히 비활성화됩니다.")
        .addToggle((toggle) =>
          toggle.setValue(s.eagle.enabled).onChange(async (value) => {
            s.eagle.enabled = value;
            await this.plugin.persist();
            this.display();
          }),
        );

      if (s.eagle.enabled) {
        new Setting(containerEl)
          .setName("Eagle API 주소")
          .setDesc("Eagle 로컬 API 주소입니다. 기본값을 바꿀 일은 거의 없습니다.")
          .addText((text) =>
            text
              .setPlaceholder(DEFAULT_SETTINGS.eagle.apiUrl)
              .setValue(s.eagle.apiUrl)
              .onChange(async (value) => {
                s.eagle.apiUrl = value.trim() || DEFAULT_SETTINGS.eagle.apiUrl;
                await this.plugin.persist();
              }),
          );

        new Setting(containerEl)
          .setName("업로드 시 Eagle에도 등록")
          .setDesc("이미지를 R2에 업로드할 때 로컬 백업 파일을 Eagle 라이브러리에도 추가합니다 (로컬 백업이 켜져 있어야 함).")
          .addToggle((toggle) =>
            toggle.setValue(s.eagle.registerOnUpload).onChange(async (value) => {
              s.eagle.registerOnUpload = value;
              await this.plugin.persist();
            }),
          );

        new Setting(containerEl)
          .setName("Eagle 폴더 ID")
          .setDesc("등록할 Eagle 폴더 ID (선택). 비우면 라이브러리 루트(미분류)에 추가됩니다.")
          .addText((text) =>
            text.setValue(s.eagle.folderId).onChange(async (value) => {
              s.eagle.folderId = value.trim();
              await this.plugin.persist();
            }),
          );
      }
    }
  }

  // ─── 이미지 이름 규칙 ──────────────────────────────────────────

  private displayNaming(containerEl: HTMLElement): void {
    const s = this.plugin.settings;
    const n = s.naming;
    new Setting(containerEl).setName("이미지 이름 규칙 (Paste image rename 통합)").setHeading();
    containerEl.createEl("p", {
      cls: "a4p-image-settings-status-line",
      text:
        "붙여넣거나 드롭한 이미지를 이 규칙으로 저장합니다. 이름은 이미지를 넣은 그 노트를 기준으로 정하고, " +
        "다른 프로그램이 만든 파일·동기화로 들어온 파일·여러 노트가 같이 쓰는 파일은 바꾸지 않습니다.",
    });

    const exampleEl = containerEl.createDiv({ cls: "a4p-image-naming-example" });
    const refreshExample = () => {
      const ex = describeRule(this.plugin.uploader.namingRules());
      exampleEl.empty();
      exampleEl.createDiv({ text: `예시 — '설교 노트'에 붙여넣기: ${ex.paste.join(", ")}` });
      exampleEl.createDiv({ text: `'사진.jpg' 드롭: ${ex.drop}` });
      if (ex.protectedName) exampleEl.createDiv({ text: `보호 이름 예: ${ex.protectedName} (이름·형식 그대로, 볼트에만 저장)` });
      exampleEl.createDiv({
        cls: "a4p-image-settings-status-line",
        text: "확장자는 실제 저장 형식을 따릅니다(압축하면 webp). 같은 이름이 있으면 번호를 이어 갑니다.",
      });
    };

    new Setting(containerEl)
      .setName("붙여넣기 이름 방식")
      .setDesc("노트 제목: 템플릿과 번호로 짓습니다. 타임스탬프: img-날짜-시간 형식.")
      .addDropdown((drop) => {
        drop.addOption("note", "노트 제목 + 번호");
        drop.addOption("timestamp", "타임스탬프");
        drop.setValue(s.namingScheme).onChange(async (value) => {
          s.namingScheme = value as "note" | "timestamp";
          await this.plugin.persist();
          refreshExample();
        });
      });

    let templateMsg: HTMLElement | null = null;
    const templateSetting = new Setting(containerEl)
      .setName("이름 템플릿")
      .setDesc("{{fileName}}은 노트 제목으로 바뀝니다. 예: {{fileName}} 그림. 지금은 {{fileName}}만 지원합니다.")
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_NAMING_RULES.template)
          .setValue(n.template)
          .onChange(async (value) => {
            const check = validateTemplate(value);
            templateMsg?.setText(check.ok ? "" : `저장하지 않음 — ${check.error}`);
            if (!check.ok) return;
            n.template = value.trim();
            await this.plugin.persist();
            refreshExample();
          }),
      );
    templateMsg = templateSetting.descEl.createDiv({ cls: "a4p-image-settings-warning" });

    new Setting(containerEl)
      .setName("번호 구분자")
      .setDesc("이름과 번호 사이 글자입니다. A4P 기본은 _ (노트_1), Paste image rename 방식은 - (노트-1).")
      .addText((text) => {
        text.inputEl.maxLength = 3;
        text
          .setPlaceholder("_")
          .setValue(n.delimiter)
          .onChange(async (value) => {
            n.delimiter = cleanDelimiter(value);
            await this.plugin.persist();
            refreshExample();
          });
      });

    new Setting(containerEl)
      .setName("번호 위치")
      .addDropdown((drop) => {
        drop.addOption("end", "이름 뒤 (노트_1)");
        drop.addOption("start", "이름 앞 (1_노트)");
        drop.setValue(n.numberAtStart ? "start" : "end").onChange(async (value) => {
          n.numberAtStart = value === "start";
          await this.plugin.persist();
          refreshExample();
        });
      });

    new Setting(containerEl)
      .setName("첫 이미지에도 번호")
      .setDesc("끄면 첫 이미지는 번호 없이(노트.webp), 두 번째부터 번호를 붙입니다.")
      .addToggle((t) =>
        t.setValue(n.numberFirst).onChange(async (v) => {
          n.numberFirst = v;
          await this.plugin.persist();
          refreshExample();
        }),
      );

    new Setting(containerEl)
      .setName("드롭한 파일 이름")
      .setDesc("파일을 끌어다 놓을 때의 이름입니다. 지금까지 방식은 '원본 이름 + 임의 4자'였습니다.")
      .addDropdown((drop) => {
        drop.addOption("keep-suffix", "원본 이름 + 임의 4자 (지금까지 방식)");
        drop.addOption("keep", "원본 이름 그대로 (같은 이름이 있으면 번호)");
        drop.addOption("note", "붙여넣기와 같은 규칙");
        drop.setValue(n.dropRule).onChange(async (value) => {
          n.dropRule = value as DropRule;
          await this.plugin.persist();
          refreshExample();
        });
      });

    exampleEl.remove();
    containerEl.appendChild(exampleEl);
    refreshExample();

    new Setting(containerEl)
      .setName("보호 이름")
      .setDesc(
        "한 줄에 하나씩, 이 글자로 시작하는 이미지는 이름과 원본 형식을 바꾸지 않고 붙여넣어도 볼트에만 저장합니다(공개는 '이미지 클라우드 등록'으로). " +
          "끝의 공백도 글자로 봅니다. 성경 연구 지도 예: 성경지도 · 성경지도_ · 성경계보_ · 성경도표_",
      )
      .addTextArea((text) => {
        text.inputEl.rows = 4;
        text
          .setPlaceholder("성경지도_\n성경계보_")
          .setValue(n.protectPrefixes.join("\n"))
          .onChange(async (value) => {
            n.protectPrefixes = value
              .split(/\r?\n/)
              .map((line) => line.replace(/^\s+/, ""))
              .filter((line) => line.trim().length > 0);
            await this.plugin.persist();
            refreshExample();
          });
      });

    new Setting(containerEl)
      .setName("보호 폴더")
      .setDesc("이 폴더 안 이미지(이 폴더로 저장되는 이미지 포함)는 이름과 형식을 바꾸지 않고 클라우드에 자동으로 올리지 않습니다.");
    const folderList = containerEl.createDiv({ cls: "a4p-image-protect-folders" });
    const renderFolders = () => {
      folderList.empty();
      n.protectFolders.forEach((folder, i) => {
        let status: HTMLElement | null = null;
        const row = new Setting(folderList)
          .addText((text) => {
            text
              .setPlaceholder("예: 700. Reference/790. 성경 자료 연구/지도")
              .setValue(folder)
              .onChange(async (value) => {
                n.protectFolders[i] = value.trim().replace(/^\/+|\/+$/g, "");
                await this.plugin.persist();
              });
            new FolderSuggest(this.app, text.inputEl);
          })
          .addButton((b) =>
            b.setButtonText("검증").onClick(() => {
              status?.setText(describeFolder(this.app, n.protectFolders[i] ?? "", s.imageExtensions).text);
            }),
          )
          .addExtraButton((b) =>
            b
              .setIcon("trash")
              .setTooltip("목록에서 빼기 (폴더는 그대로)")
              .onClick(async () => {
                n.protectFolders.splice(i, 1);
                await this.plugin.persist();
                renderFolders();
              }),
          );
        status = row.descEl.createDiv({ cls: "a4p-image-settings-status-line" });
      });
      new Setting(folderList).addButton((b) =>
        b.setButtonText("보호 폴더 추가").onClick(async () => {
          n.protectFolders.push("");
          await this.plugin.persist();
          renderFolders();
        }),
      );
    };
    renderFolders();

    new Setting(containerEl)
      .setName("R2 없이도 붙여넣기 처리")
      .setDesc(
        "R2를 설정하지 않았을 때도 이미지만 있는 붙여넣기·드롭을 이 플러그인이 받아 위 규칙으로 볼트에 저장합니다(업로드 없음, 압축 설정 적용). " +
          "끄면 지금처럼 옵시디언 기본 붙여넣기로 넘깁니다.",
      )
      .addToggle((t) =>
        t.setValue(n.handleWithoutR2).onChange(async (v) => {
          n.handleWithoutR2 = v;
          await this.plugin.persist();
        }),
      );

    new Setting(containerEl)
      .setName("기본 붙여넣기 이미지 이름 정리 (실험)")
      .setDesc(
        "글이 섞인 붙여넣기처럼 옵시디언 기본 처리로 들어온 이미지를, 그 붙여넣기가 만든 파일임이 확실할 때만 위 규칙으로 바꿉니다 — " +
          "같은 노트의 붙여넣기 직후 생긴 파일이고, 내용(SHA-256)이 붙여넣은 파일과 같으며, 그 노트에 새로 생긴 링크가 그 파일을 가리키고, 다른 노트가 쓰지 않을 때. " +
          "모호하면 그대로 둡니다. 나머지는 '현재 노트의 이미지 이름 정리' 명령으로 미리 보고 바꾸세요.",
      )
      .addToggle((t) =>
        t.setValue(n.watchNative).onChange(async (v) => {
          n.watchNative = v;
          await this.plugin.persist();
        }),
      );
  }

  // ─── Paste image rename 전환 도우미 ──────────────────────────────────────────

  private displayPirHelper(containerEl: HTMLElement): void {
    new Setting(containerEl).setName("Paste image rename 전환 도우미").setHeading();
    const box = containerEl.createDiv({ cls: "a4p-image-pir-helper" });
    const reg = pluginRegistry(this.app);
    const installed = !!reg.manifests?.[PIR_PLUGIN_ID];
    const enabled = !!reg.enabledPlugins?.has(PIR_PLUGIN_ID);
    if (!installed) {
      box.createEl("p", {
        cls: "a4p-image-settings-status-line",
        text: "Paste image rename이 설치되어 있지 않습니다. A4P Image만으로 이름을 관리합니다.",
      });
      return;
    }
    box.createEl("p", {
      text: `Paste image rename ${reg.manifests?.[PIR_PLUGIN_ID]?.version ?? ""} — ${enabled ? "켜져 있음" : "꺼져 있음"}`,
    });
    const detail = box.createDiv();
    detail.setText("그 플러그인의 설정을 읽는 중…");
    const path = normalizePath(`${this.app.vault.configDir}/plugins/${PIR_PLUGIN_ID}/data.json`);
    void (async () => {
      let pir: PirSettings | null = null;
      try {
        if (await this.app.vault.adapter.exists(path)) pir = parsePirSettings(await this.app.vault.adapter.read(path));
      } catch {
        pir = null;
      }
      detail.empty();
      if (!pir) {
        detail.createEl("p", { cls: "a4p-image-settings-status-line", text: "그 플러그인의 설정 파일을 읽지 못했습니다(기본값 사용 중일 수 있음)." });
        return;
      }
      const a4p = describeRule(this.plugin.uploader.namingRules());
      const table = detail.createDiv({ cls: "a4p-image-pir-compare" });
      table.createDiv({ text: `Paste image rename: ${pirExamples(pir, "설교 노트").join(", ")}` });
      table.createDiv({ text: `A4P Image (지금 설정): ${a4p.paste.join(", ")}` });
      for (const note of pirRiskNotes(pir, enabled)) detail.createEl("p", { cls: "a4p-image-settings-warning", text: `⚠️ ${note}` });
      if (enabled) {
        detail.createEl("p", {
          cls: "a4p-image-settings-status-line",
          text: "두 플러그인을 함께 켜 두지 마세요. A4P Image 단독 동작을 확인한 뒤 설정 → 커뮤니티 플러그인에서 Paste image rename을 직접 끄세요. A4P는 다른 플러그인의 설정을 바꾸거나 끄지 않습니다.",
        });
      }
      new Setting(detail)
        .setName("그 규칙 가져오기")
        .setDesc("Paste image rename의 템플릿·구분자·번호 규칙을 A4P 설정으로 옮깁니다(그 플러그인 설정은 그대로). 바뀌는 점을 먼저 보여 줍니다.")
        .addButton((b) =>
          b.setButtonText("미리 보기").onClick(() => {
            new PirImportModal(this.app, this.plugin, pir as PirSettings, () => this.display()).open();
          }),
        );
    })();
  }
}

/** Paste image rename 규칙 가져오기 — 바뀌는 점·옮기지 못하는 점을 보여 주고 승인받는다 */
class PirImportModal extends Modal {
  constructor(
    app: App,
    private plugin: A4pImagePlugin,
    private pir: PirSettings,
    private onDone: () => void,
  ) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    const { patch, unsupported } = importPirRules(this.pir);
    const s = this.plugin.settings;
    contentEl.createEl("h3", { text: "Paste image rename 규칙 가져오기" });
    const before = describeRule(this.plugin.uploader.namingRules());
    const after = describeRule({ ...this.plugin.uploader.namingRules(), ...patch, scheme: "note" });
    const list = contentEl.createEl("ul");
    list.createEl("li", { text: `붙여넣기 이름: ${before.paste.join(", ")} → ${after.paste.join(", ")}` });
    if (s.namingScheme !== "note") list.createEl("li", { text: "붙여넣기 이름 방식: 타임스탬프 → 노트 제목 + 번호" });
    list.createEl("li", { text: `템플릿 ${s.naming.template} → ${patch.template}` });
    list.createEl("li", { text: `구분자 "${s.naming.delimiter}" → "${patch.delimiter}"` });
    list.createEl("li", { text: `번호 위치 ${patch.numberAtStart ? "이름 앞" : "이름 뒤"}, 첫 이미지 번호 ${patch.numberFirst ? "붙임" : "안 붙임"}` });
    for (const u of unsupported) contentEl.createEl("p", { cls: "a4p-image-settings-warning", text: `⚠️ ${u}` });
    contentEl.createEl("p", {
      cls: "a4p-image-settings-status-line",
      text: "이미 저장된 이미지 이름은 바뀌지 않습니다. 앞으로 붙여넣는 이미지에만 적용됩니다.",
    });
    const buttons = contentEl.createDiv({ cls: "a4p-image-modal-buttons" });
    buttons.createEl("button", { text: "취소" }).addEventListener("click", () => this.close());
    const ok = buttons.createEl("button", { text: "가져오기", cls: "mod-cta" });
    ok.addEventListener("click", async () => {
      Object.assign(s.naming, patch);
      s.namingScheme = "note";
      await this.plugin.persist();
      new Notice("Paste image rename 규칙을 A4P 설정으로 옮겼습니다.");
      this.close();
      this.onDone();
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
