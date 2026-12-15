#!/usr/bin/env python3
"""
운영 자격증명이 없는 시험 볼트(dev-test-vault/)를 만들고 빌드 산출물을 복사한다.

- R2 값은 가짜(accountId a4p-test-invalid, 공개 주소 https://mock-r2.invalid) — 모의 장치가 풀려도 운영 버킷에 닿지 않는다.
- 플러그인은 심볼릭이 아니라 복사 (시험 볼트의 data.json이 프로젝트 루트의 개발 볼트 설정과 섞이지 않게).
- --pir-from <플러그인 폴더>: Paste image rename을 복사해 둔다 (꺼진 상태로 — T13 비교 때만 켠다).

사용: python3 scripts/dev-test-vault.py [--pir-from <경로>]
다시 실행하면 main.js·manifest.json·styles.css만 새로 복사한다 (노트·설정은 그대로).
"""
import argparse
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VAULT = ROOT / "dev-test-vault"
CONFIG = VAULT / ".obsidian"
PLUGIN = CONFIG / "plugins" / "a4p-image"

DATA = {
    "settings": {
        "r2": {
            "accountId": "a4p-test-invalid",
            "accessKeyId": "test-key",
            "secretAccessKey": "test-secret",
            "bucket": "test-bucket",
            "publicBaseUrl": "https://mock-r2.invalid",
            "keyPrefix": "obsidian",
        },
        "namingScheme": "note",
        "compress": {"enabled": True, "maxWidth": 1920, "quality": 0.85, "convertToWebp": True},
        "localBackup": True,
        "attachmentSubfolder": "",
        "fallbackToLocalEmbed": True,
        "eagle": {"enabled": False, "apiUrl": "http://localhost:41595", "registerOnUpload": False, "folderId": ""},
    }
}

APP = {
    "attachmentFolderPath": "_첨부",
    "alwaysUpdateLinks": True,
    "newLinkFormat": "shortest",
    "useMarkdownLinks": False,
}


def write_if_missing(path: Path, data) -> None:
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pir-from", help="Paste image rename 플러그인 폴더 (복사만, 켜지 않음)")
    args = ap.parse_args()

    for name in ("main.js", "manifest.json", "styles.css"):
        if not (ROOT / name).exists():
            print(f"빌드 산출물이 없습니다: {name} — 먼저 npm run build", file=sys.stderr)
            return 1

    PLUGIN.mkdir(parents=True, exist_ok=True)
    write_if_missing(CONFIG / "app.json", APP)
    write_if_missing(CONFIG / "community-plugins.json", ["a4p-image"])
    write_if_missing(PLUGIN / "data.json", DATA)
    for name in ("main.js", "manifest.json", "styles.css"):
        shutil.copy2(ROOT / name, PLUGIN / name)

    if args.pir_from:
        src = Path(args.pir_from).expanduser()
        dst = CONFIG / "plugins" / "obsidian-paste-image-rename"
        dst.mkdir(parents=True, exist_ok=True)
        for name in ("main.js", "manifest.json", "styles.css", "data.json"):
            if (src / name).exists():
                shutil.copy2(src / name, dst / name)

    readme = VAULT / "시험 볼트 안내.md"
    if not readme.exists():
        readme.write_text(
            "# A4P Image 시험 볼트\n\n운영 자격증명이 없는 시험용 볼트입니다. R2 주소는 https://mock-r2.invalid 로 가짜입니다.\n",
            encoding="utf-8",
        )
    print(f"시험 볼트 준비 완료: {VAULT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
