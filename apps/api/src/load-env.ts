/**
 * 로컬 .env 로드 (부수효과 전용 모듈, QA N5).
 *
 * ESM의 `import`는 끌어올려져 본문보다 먼저 평가된다. `main.ts` 본문에서 `loadLocalEnv()`를 부르면
 * AppModule 등 다른 모듈의 최상위 코드가 이미 실행된 뒤라, 모듈 최상위·데코레이터 인자에서 읽는 환경변수에
 * `.env` 값이 반영되지 않는다. → `main.ts`의 **첫 import**로 이 파일을 불러, 다른 모듈보다 먼저 실행되게 한다.
 *
 * 동작: `apps/api/.env` → 루트 `.env` (실행 위치 무관, 이미 설정된 값은 유지, `NODE_ENV=production`이면 건너뜀)
 */
import { loadLocalEnv } from './db/env.js';

loadLocalEnv();
