#!/bin/bash
# 사용: run.sh <vault> <script.js> [timeout초] — lib.js를 앞에 붙여 실행 (mock.js는 단독)
V="$1"; F="$2"; T="${3:-60}"; D="$(cd "$(dirname "$0")" && pwd)"
if [ "$(basename "$F")" = "mock.js" ]; then BODY="$(cat "$F")"; else BODY="$(cat "$D/lib.js")
$(cat "$F")"; fi
CODE="(async () => { $BODY
})()"
perl -e "alarm $T; exec @ARGV" obsidian vault="$V" eval code="$CODE" 2>&1
