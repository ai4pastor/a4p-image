#!/bin/bash
# T31 세 단계 — 시험 서버를 켜고(a) 끄고(b) 다시 켠다(c). 사용: scripts/e2e/run-t31.sh (시험 볼트가 옵시디언에 열려 있어야 한다)
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SERVED="${TMPDIR:-/tmp}/a4p-t31-served"
mkdir -p "$SERVED"
python3 - "$SERVED/ok.png" <<'EOF'
import struct, sys, zlib
w, h = 200, 100
raw = b"".join(b"\x00" + bytes([52, 152, 219]) * w for _ in range(h))
def chunk(t, d):
    return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")
open(sys.argv[1], "wb").write(png)
EOF
serve() { (python3 -m http.server 48732 --bind 127.0.0.1 --directory "$SERVED" >/dev/null 2>&1 &); }
stop() { pkill -f "http.server 48732" ; }
phase() {
  obsidian vault=dev-test-vault eval code="window.__a4pT31Phase='$1'; 'phase $1'" >/dev/null 2>&1
  bash "$ROOT/scripts/e2e/run.sh" dev-test-vault "$ROOT/scripts/e2e/t31.js" 60 | tail -1
}
bash "$ROOT/scripts/e2e/run.sh" dev-test-vault "$ROOT/scripts/e2e/mock.js" 30 | tail -1 | cut -c1-40
serve
for i in 1 2 3 4 5 6 7 8 9 10; do curl -s -o /dev/null "http://127.0.0.1:48732/ok.png" && break; perl -e 'select(undef,undef,undef,0.3)'; done
phase a
stop
for i in 1 2 3 4 5 6 7 8 9 10; do curl -s -o /dev/null "http://127.0.0.1:48732/ok.png" || break; perl -e 'select(undef,undef,undef,0.3)'; done
phase b
serve
for i in 1 2 3 4 5 6 7 8 9 10; do curl -s -o /dev/null "http://127.0.0.1:48732/ok.png" && break; perl -e 'select(undef,undef,undef,0.3)'; done
phase c
stop
echo "서버 끔"
