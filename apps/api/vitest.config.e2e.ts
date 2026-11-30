import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // 테스트 DB 안전장치 검사 + 마이그레이션 적용(이미 적용됐거나 폴더가 비어 있으면 건너뜀) + 접속 URL 전달
    globalSetup: ['./test/setup/global-setup.ts'],
    setupFiles: ['./test/setup/db-env.ts'],
    // 실제 DB를 공유하므로 파일 단위 직렬 실행 (격리 방식은 docs/backend/decisions/orm.md 부록 참고)
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
