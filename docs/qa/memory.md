# QA 메모리

## 현재 상태
- 2026-12-01: Drizzle PoC(`poc/drizzle` @ `f8d2991`) 코드 리뷰 완료 — 🔴0 🟠2 🟡12, 설계 이슈 3. 보고서 `docs/qa/reports/2026-12-01-poc-drizzle.md`
- 2026-12-01: 재검사 1회차(PR (b)안, 미커밋 변경) — 🔴0 🟠0, 새 🟡5. **PR 생성 가능.** 같은 보고서 "재검사 1회차" 절
- 2026-12-01: 재검사 2회차(Copilot 리뷰 반영, HEAD b31ea19 + 미커밋) — 🔴0 🟠0 새 🟡2(M1·M2). N2·N4 해소, N3 재발(PM). **커밋 가능.** 같은 보고서 "재검사 2회차" 절
- 2026-12-02: 0-5 B1(shared 기반, 미커밋) 검사 — 블로커0 주요0 경미6 참고5, 설계 이슈 3(D-1 coerce 관대함, D-2 00-common 문서 동기화, D-3 MEMBERSHIP_INACTIVE↔state). **통과.** 보고서 `docs/qa/reports/2026-12-02-0-5-b1-shared.md`
- 2026-12-02: B1 재검사 1회차 — B-1~B-6·D-1(십진수 숫자열 `positiveIntParam`)·agy 반영 확인, 새 🟡 R1-1(`'0'`→INVALID_FORMAT vs 0→OUT_OF_RANGE). **통과.** 같은 보고서 "재검사 1회차" 절
- B3 검사 때 확인: R1-1 코드 불일치, 같은 칸 중복 fieldErrors(B1 B-2), REQUIRED 판정이 coerce 스키마의 ''/null(→0→too_small)을 원본 값으로 판정하는지
- 미해결로 추적할 것 (정식 구현 첫 PR에서 재검사): Q-1(DrizzleQueryError params 로그, 🟠), N5(main.ts loadLocalEnv가 ESM import 평가 뒤 실행 — 모듈 최상위 env 읽기 금지), Q-7(풀 설정·기동 확인), Q-12(단위 테스트 DB 차단), M1(drizzle.config가 DB_NAME 오류를 삼킴)
- 설계 이슈 D-2(교차 학원 참조)·D-3(login_id 대소문자)는 Phase 0~1 스키마 제안서에서 결정 여부 확인

## 반복되는 문제 유형 (검사 시 우선 확인)
- **DB 오류 로그의 개인정보**: Drizzle `DrizzleQueryError` 메시지에 `params` 값이 들어간다. 전역 예외 필터가 params를 제거하는지 매번 확인
- **트랜잭션 헬퍼 우회/중첩**: 직접 `db.transaction` 호출, `runInTransaction(tx, ...)` 중첩, 콜백 안 외부 부수효과(푸시 등)
- **학원 경계**: FK만으로는 다른 학원 소속 참조를 막지 못함 → 서비스에서 academy_id 일치 검증하는지 확인 (설계 이슈 D-2 결정 대기)
- **SUM/AVG**: `.mapWith(Number)` 누락, NULL 처리
- **raw SQL UPDATE**: `updated_at` 직접 설정 여부 (`$onUpdate`는 Drizzle UPDATE에서만 동작)
- **PoC/임시 코드 산출물 포함**: `tsconfig.build.json` exclude 확인
- 공용 상수 대신 문자열 리터럴 역할값(`'PARENT'` 등)
- **미커밋 요구사항·문서 변경 혼입**: PR 대상이 작업 폴더일 때 `docs/pm/requirements.md`, `docs/designer/` 등 범위 밖 변경이 섞였는지 `git status`로 확인
- **env 로드 순서**: ESM import 끌어올림 때문에 `main.ts`의 `loadLocalEnv()`보다 모듈 평가가 먼저 → 모듈 최상위 `process.env` 읽기 grep
- **예외를 통째로 삼키는 catch**: 새 검증을 추가하면 기존 `catch {}`(예: drizzle.config `databaseUrlOrEmpty`)가 그 오류도 숨기는지 확인
- **메모리·문서의 커밋 해시·완료 표기**: 에이전트 메모리의 커밋 참조·체크박스가 실제와 맞는지
- **zod coerce 관대함**: `z.coerce.number()`는 `0x1F`·`1e2`·앞뒤 공백·`true`·`[5]`를 숫자로 통과시킴. 숫자 쿼리·경로 변수 스키마마다 확인
- **zod 4 `.int()` + `.max(MAX_SAFE_INTEGER)` 중복**: issue 2개 → 같은 칸 fieldErrors 중복
- **shared 스키마의 영문 기본 문구**: `error` 없는 `.max()` 등 → fieldErrors에 영문 노출
- **테스트 이름과 내용 불일치**: "A·B면 거부" 이름인데 A만 검사
- **문서 상태 표기**: 코드 주석이 "승인됨"을 근거로 드는 문서의 상단 상태가 갱신됐는지

## 검사 방법 메모
- e2e: Docker MariaDB `127.0.0.1:3307`, 루트 `.env`. `corepack pnpm --filter @academy/api test:e2e`. 실행 전후 `academy_test` 행 수를 `docker exec ... mariadb` 읽기 조회로 비교
- 타입 가설 검증은 스크래치 폴더에 파일 만들고 절대 경로 import로 `tsc` (제품 폴더에 파일 쓰지 않기)
- 테스트 DB 안전장치(`_test` 접미사 + 로컬 호스트): mysql2 3.24.6 parseUrl은 host·port·database·user·password를 쿼리 파라미터로 덮어쓰지 않음 → URL 쿼리 우회 불가 확인됨
- **주의: `drizzle-kit check`도 `apps/api/drizzle/meta/_journal.json`을 만든다**(out 폴더 없을 때). QA가 실행하면 직후 생성물 삭제·`git status` 확인. 가급적 스크래치 설정(`out`을 스크래치 절대 경로, `NODE_PATH=<repo>/node_modules`)으로 실행
- 잔여 테이블 정리 검증: 테스트 DB에 정리 대상 이름의 테이블을 CREATE만 하고 e2e로 코드가 지우는지 확인(QA는 DROP 직접 실행 안 함). LIKE 의미는 `SELECT 'x' LIKE '...' ESCAPE '!'` 식 평가로 확인
- drizzle-kit 설정 로더(tsx CJS)에서 `import.meta.dirname`=undefined, `import.meta.url`은 있음(실측)
- shared dist 확인: `apps/api`에서 `node --input-type=module -e "import * as s from '@academy/shared'..."`로 스키마 edge case 실측. zod 로드 여부는 `node:module` `registerHooks` resolve 훅으로 URL 수집(require.cache는 require(esm) 모듈을 안 보여 판단 불가)
- 번들 트리 셰이킹: `apps/web`에서 `pnpm exec vite build --outDir <스크래치>` 후 `ZodError` grep
- turbo 캐시 때문에 `pnpm typecheck --force`로 재실행해 기록
- 런타임 확인: 루트에서 `PORT=<임의> node apps/api/dist/main.js` → `/health`, SIGTERM. production 분기는 `env -i NODE_ENV=production`

## 작업 로그
- 2026-12-01 Drizzle PoC 리뷰: typecheck·lint·test(17)·test:e2e(17) 모두 통과. 정식 코드(database/db.module/transaction/test setup/compose) 큰 결함 없음. PR 전 3건(src/poc dist 포함, 요구사항 변경 혼합 커밋, engines >=22.12), 설계 이슈 D-1(PoC 코드·마이그레이션 main 병합 여부) D-2(교차 학원 참조) D-3(login_id 대소문자)
- 2026-12-01 재검사 1회차: typecheck·lint·test(42)·test:e2e(11, 4회 연속)·build 통과, e2e 전후 두 DB 테이블 0개. Q-2·Q-3·Q-5·Q-6·Q-8·Q-11·agy#1~#10 해소, Q-4 조건부(미커밋 requirements 변경 N3). 새 🟡 N1(check가 journal 생성) N2(probe 잔여) N3(요구사항 혼입) N4(문서 상태·.nvmrc) N5(env 로드 순서). PR 가능
- 2026-12-01 재검사 2회차: typecheck·lint·test(61)·test:e2e(11, 2회)·build 통과, 전후 두 DB 0개. 잔여 probe 재현→globalSetup 1개 삭제 실측. N2·N4 해소, N1 대부분 해소, N3 재발(requirements +1줄·designer 미추적). 새 🟡 M1(drizzle.config catch) M2(backend memory 해시 오기). 커밋 가능
- 2026-12-02 0-5 B1 shared: build·test(52)·typecheck --force(8)·lint --force(5)·루트 test(shared 52, api 61) 통과. ENUM 8종 DBA 8장·DDL 대조 일치, ErrorCode 29 = 5.3 28 + CSRF_REJECTED, domain 진입점 zod 미로드(ESM 훅)·web 번들 zod 없음, 락파일 의도 범위. 경미 B-1~B-6, 설계 이슈 D-1~D-3. 통과
- 2026-12-02 B1 재검사 1회차: build·typecheck --force(8)·lint --force(5)·test --force(shared 138, api 61) 통과. turbo dry-run으로 shared#test←shared#build 확인. D-1 edge case(16진수·지수·공백·선행0·개행·전각·boolean·배열·null·2^53) 전부 거부, issue 1개. 락파일 +@types/node만. shared lint 없음은 PM 결정으로 남김
