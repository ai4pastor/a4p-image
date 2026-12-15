import { defineConfig } from "vitest/config";
import { fileURLToPath } from "url";

// 순수 모듈은 obsidian 없이 돈다. 업로더·삽입 흐름 테스트만 obsidian을 모의 모듈로 바꾼다 (실제 서버·볼트 접근 없음).
export default defineConfig({
  resolve: {
    alias: {
      obsidian: fileURLToPath(new URL("./tests/mocks/obsidian.ts", import.meta.url)),
    },
  },
  test: {
    setupFiles: ["tests/setup.ts"],
  },
});
