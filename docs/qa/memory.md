# QA 메모리

## 현재 상태
- 2026-12-01: Drizzle PoC(`poc/drizzle` @ `f8d2991`) 코드 리뷰 완료 — 🔴0 🟠2 🟡12, 설계 이슈 3. 보고서 `docs/qa/reports/2026-12-01-poc-drizzle.md`
- 2026-12-01: 재검사 1회차(PR (b)안, 미커밋 변경) — 🔴0 🟠0, 새 🟡5. **PR 생성 가능.** 같은 보고서 "재검사 1회차" 절
- 2026-12-01: 재검사 2회차(Copilot 리뷰 반영, HEAD b31ea19 + 미커밋) — 🔴0 🟠0 새 🟡2(M1·M2). N2·N4 해소, N3 재발(PM). **커밋 가능.** 같은 보고서 "재검사 2회차" 절
- 2026-12-02: 0-5 B1(shared 기반, 미커밋) 검사 — 블로커0 주요0 경미6 참고5, 설계 이슈 3(D-1 coerce 관대함, D-2 00-common 문서 동기화, D-3 MEMBERSHIP_INACTIVE↔state). **통과.** 보고서 `docs/qa/reports/2026-12-02-0-5-b1-shared.md`
- 2026-12-02: B1 재검사 1회차 — B-1~B-6·D-1(십진수 숫자열 `positiveIntParam`)·agy 반영 확인, 새 🟡 R1-1(`'0'`→INVALID_FORMAT vs 0→OUT_OF_RANGE). **통과.** 같은 보고서 "재검사 1회차" 절
- 2026-12-02: 0-5 B2(DB 기반, `feat/0-5-b2-db` 미커밋) 검사 — 블로커0 주요2(B2-1 잘못된 URL이면 ERR_INVALID_URL `input`에 비밀번호 원문 로그, B2-2 maxIdle=connectionLimit이라 idleTimeout 무효) 경미3. M1·N5·Q-9 해소, Q-7 부분. **수정 필요.** 보고서 `docs/qa/reports/2026-12-02-0-5-b2-db.md`
- 2026-12-02: B2 재검사 1회차 — B2-1·B2-2·B2-5·agy 2~7 해소, 새 🟡 R1-1(e2e 주석 타이머 주기) R1-2(connectionLimit≤2면 maxIdle=limit로 유휴 정리 꺼짐) R1-3(.env.example 쿼리 불가 안내) ⚪ R1-4(URL 쿼리 거부 → drizzle-kit generate·check도 실패, 실서버 TLS는 ssl 옵션·dbCredentials 객체 필요). **통과.** 같은 보고서 "재검사 1회차" 절
- 2026-12-02: 0-5 frontend PR A(worktree agent-a71f3bb0aae8a391c) 검사 — 블로커0 주요2(A-1 brand-outline 배지 점선→설계 실선, A-2 Banner 닫기 28px<모바일 44) 경미9 참고6, 설계 확인 4. **수정 필요.** 보고서 `docs/qa/reports/2026-12-02-0-5-a-ui.md`
- 2026-12-02: PR A 재검사 1회차 — 13건 모두 확인, **통과** (🟡1 R1-A watch CSS 전체 삭제 후 복사, ⚪6). B-1(test:e2e·Playwright) PM 결정 대기, 설계 확인 Z-1~Z-4(Pretendard Variable 표기, on-inverse 흰색 투명도, 비색상 토큰 이름 등록, 웹뷰 확대 허용). 보고서 같은 파일 "재검사 1회차" 절
- PR B·C 검사 때 확인: 로딩 라이브 영역(B-3), IconButton 툴팁 기본값(B-6), turbo test:e2e·Playwright 계산 스타일 비교(B-1), 글꼴 CSS 크기 결정(B-8), expo-doctor(react-dom 선언)
- 2026-12-02: 0-5 backend B3(HTTP 기반, 메인 폴더 feat/0-5-b3-http) 검사 — 🟠1(B3-1 필수/선택 재검증 O(n²): null 2만 개 100KB 본문 → 130초 이벤트 루프 정지, fieldErrors 상한 없음) 🟡4 ⚪6, 설계 이슈 3(S-1 1969→503, S-2 임시 문구 3개, S-3 root field ''). **수정 필요.** 보고서 `docs/qa/reports/2026-12-02-0-5-b3-http.md`. 이월 Q-1·B2-3·B2-4·R1-1 처리 확인
- 2026-12-02: B3 재검사 1회차 — 12건 해소 확인(null×20000 130초→24ms, 로거 방어선, no-store 대소문자, CORS 순서 실측). 새 🟡 R1-1: 재검증 캐시(인덱스→*)가 union·refine·튜플 원소별 필수 여부를 섞음(순서 의존) — 상한 50으로 이미 재검증 ≤50회라 캐시 불필요. **통과**(R1-1 수정 권장). 같은 보고서 "재검사 1회차" 절
- 2026-12-02: B3 재검사 2회차 — R1-1 캐시 제거 확인(4케이스 정상), 1969·1205→503(1205 재시도 대상 아님 — 충돌 없음), 임시 문구·field ''·ko 로캘(입력값 0건 실측)·00-common 5.5 일치. **통과, 재검사 불필요.** 새 ⚪ record 키가 field에 노출, ko 문구 영문 타입명
- 2026-12-02~03: 0-5 B4(보안 기반, feat/0-5-b4-security 미커밋) 검사 — 🔴0 🟠0 🟡4(Y1 큰 PORT 영문·중복 issue, Y2 CORS 항목 번호가 빈 항목 제외, Y3 @Throttle 누락이 요청 때만 500 → B5 메타데이터 검사, Y4 AppConfig DI 미등록·nodeEnv 미사용) ⚪7, 설계 이슈 S-1(Vite 프록시로 개발 중 IP 제한 한 버킷) S-2(계획 편차 ①~⑤ 승인 기록). **통과.** 보고서 `docs/qa/reports/2026-12-02-0-5-b4-security.md`. B3-8 해소
- 2026-12-03: B4 재검사 1회차 — Y1·Y2·W3·W6·agy#1·#3·#4 해소(실서버 실측), Y4·편차 ①~⑤ 계획에 기록. 새 ⚪ R1-1(NODE_ENV trim: AppConfig는 trim, env.ts는 정확 비교 → ' production '이면 .env 읽음) R1-2(00-common 상단 상태 표기 미갱신 — PM) R1-3(spec try/catch). **통과, 재검사 불필요.** B5 확인: Y3 @Throttle 메타데이터 검사, agy#2 AppLogger 중첩 Error
- 1-1 검사 때 확인: throttler 실패만 세기·키 2종(W7), trust proxy를 켜면 XFF 우회 회귀 테스트, AppConfig 주입(Y4), 파일 제공 시 CORP same-origin(W2)
- (B3에서 확인 완료 — R1-1 통일, 같은 칸 첫 issue만, 원본 값 기준 REQUIRED 판정 동작) 기존 메모: R1-1 코드 불일치, 같은 칸 중복 fieldErrors(B1 B-2), REQUIRED 판정이 coerce 스키마의 ''/null(→0→too_small)을 원본 값으로 판정하는지
- 미해결로 추적할 것 (정식 구현 첫 PR에서 재검사): Q-1(B3에서 필터 경로 해소, Nest 내부 로그 경로는 B3-2로 추적), N5(main.ts loadLocalEnv가 ESM import 평가 뒤 실행 — 모듈 최상위 env 읽기 금지), Q-7(풀 설정·기동 확인), Q-12(단위 테스트 DB 차단), M1(drizzle.config가 DB_NAME 오류를 삼킴)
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
- **비밀정보 노출은 message·stack만 보지 말 것**: Node `ERR_INVALID_URL`은 `input` 속성에 URL 원문(비밀번호 포함), Nest ExceptionHandler가 inspect로 속성까지 출력. 실제 프로세스 로그를 grep하거나 `util.inspect(error)`로 검사
- **mysql2 유휴 정리**: 타이머 주기는 고정 1000ms, `maxIdle` 초과분은 idleTimeout과 무관하게 즉시 정리, `maxIdle >= connectionLimit`이면 타이머 자체 없음 (pool.js:50, 321-343)
- **설정값 테스트 ≠ 동작**: mysql2 `idleTimeout`은 `maxIdle < connectionLimit`일 때만 동작(lib/base/pool.js:50). 풀 옵션은 동작으로 확인
- **UI 공용 컴포넌트 크기가 제품 토큰을 안 따름**: web·mobile 공용 컴포넌트의 고정 rem 크기 → 모바일 44×44 터치 영역 위반 여부
- **설계 문서 최신본 위치**: designer 미커밋 변경이 메인 폴더에만 있을 수 있음 → worktree 사본과 diff 후 최신본 기준으로 대조
- **라이브 영역**: role=status/alert를 내용과 함께 새로 마운트하면 읽히지 않을 수 있음(영역 상시 + 내용 변경이 안전)
- **문서 상태 표기**: 코드 주석이 "승인됨"을 근거로 드는 문서의 상단 상태가 갱신됐는지
- 접근성 수정(라이브 영역 지연 등)은 jsdom으로 "영역 먼저" 구조만 확인 가능 → 실제 스크린리더 읽힘은 tester 실기기 시나리오로 넘긴다. 비차단 로드처럼 성능 수정은 크기뿐 아니라 표시 시점·CLS 측정 여부를 확인
- 라이브러리 기능을 "다시 구현"한 곳은 부모가 가진 보호 장치(예: Nest 파이프 maxErrorMessagesLength)가 빠졌는지 확인 — 입력 크기에 비례하는 반복 작업은 실측(B3-1)
- 로그 정리를 "예외 필터 한 곳"에 두면 Nest 내부 로그(RouterResponseController 등)가 우회한다 → 로거 단 방어선 여부 확인(B3-2). Express 라우팅은 대소문자 무시 → 경로 문자열 비교 미들웨어는 대문자 경로로 확인(B3-3)
- 성능 수정에 "캐시·일반화 키"가 들어오면 정확성 회귀(원소별로 다른 결과를 하나로 묶음)를 먼저 의심하고, 상한만으로 이미 경계가 생기는지 확인(B3 R1-1)

- **설정 검증 오류 경로**: 앱 로캘(`configureZodLocale`) 설정 전에 도는 Zod 검증은 `error` 없는 검사가 영문으로 나온다(B4 Y1). 값 대신 번호로 알리는 오류는 번호 기준(필터 전/후)을 확인(B4 Y2)
- **"실수하면 500" 장치**: 요청 시점에만 드러나는지 → 메타데이터 검사로 기동/테스트 때 잡게 권장(B4 Y3)
- **같은 환경변수를 두 곳에서 판정**(예: NODE_ENV — AppConfig vs env.ts): trim·대소문자 규칙이 같은지 확인(B4 R1-1)
- **레이트 리밋 키**: `req.ip`가 프록시(Vite·실서버) 뒤에서 하나로 묶이는지, trust proxy 설정 시 XFF 위조 우회 여부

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
- 기동 실패 실측: `cd apps/api && DATABASE_URL='mysql://u:SECRET@127.0.0.1:<포트|문자>/academy_test' PORT=3999 node dist/main.js 2>&1 | grep SECRET`, 종료 코드 확인(Nest 초기화 실패 = exit 1)
- drizzle.config 판정: `node --require $(node -e "console.log(require.resolve('tsx/cjs',{paths:['.']}))") -e "require('./drizzle.config.ts')"`를 `env -i NODE_ENV=production ...`으로(.env 로드 건너뜀). drizzle-kit 명령은 실행하지 않아 journal 생성 없음
- worktree 검사: worktree 폴더에서 `corepack pnpm install --frozen-lockfile`·`build/typecheck/lint/test --force`. React 사본은 `find . -path '*/node_modules/react/package.json'`와 `pnpm why -r react`. 빌드 CSS 크기·글꼴 조각은 `apps/web/dist/assets`에서 gzip·`@font-face` 수 측정
- 보안 경계 실측: 스크래치 `.mjs`에서 `createRequire(apps/api/package.json)`로 Nest 로드, 데코레이터를 함수로 적용(`Get('t')(C.prototype,'t',desc)`) + dist `configureApp`으로 작은 앱을 `listen(0)` → fetch로 CSRF·throttle 우회 시험(DB 불필요)
- **서버 종료는 PID로**(`pkill -f dist/main.js` 금지 — 다른 에이전트 서버까지 죽일 수 있음). 출력 파일은 /tmp 말고 스크래치에
- 런타임 확인: 루트에서 `PORT=<임의> node apps/api/dist/main.js` → `/health`, SIGTERM. production 분기는 `env -i NODE_ENV=production`

## 작업 로그
- 2026-12-01 Drizzle PoC 리뷰: typecheck·lint·test(17)·test:e2e(17) 모두 통과. 정식 코드(database/db.module/transaction/test setup/compose) 큰 결함 없음. PR 전 3건(src/poc dist 포함, 요구사항 변경 혼합 커밋, engines >=22.12), 설계 이슈 D-1(PoC 코드·마이그레이션 main 병합 여부) D-2(교차 학원 참조) D-3(login_id 대소문자)
- 2026-12-01 재검사 1회차: typecheck·lint·test(42)·test:e2e(11, 4회 연속)·build 통과, e2e 전후 두 DB 테이블 0개. Q-2·Q-3·Q-5·Q-6·Q-8·Q-11·agy#1~#10 해소, Q-4 조건부(미커밋 requirements 변경 N3). 새 🟡 N1(check가 journal 생성) N2(probe 잔여) N3(요구사항 혼입) N4(문서 상태·.nvmrc) N5(env 로드 순서). PR 가능
- 2026-12-01 재검사 2회차: typecheck·lint·test(61)·test:e2e(11, 2회)·build 통과, 전후 두 DB 0개. 잔여 probe 재현→globalSetup 1개 삭제 실측. N2·N4 해소, N1 대부분 해소, N3 재발(requirements +1줄·designer 미추적). 새 🟡 M1(drizzle.config catch) M2(backend memory 해시 오기). 커밋 가능
- 2026-12-02 0-5 B1 shared: build·test(52)·typecheck --force(8)·lint --force(5)·루트 test(shared 52, api 61) 통과. ENUM 8종 DBA 8장·DDL 대조 일치, ErrorCode 29 = 5.3 28 + CSRF_REJECTED, domain 진입점 zod 미로드(ESM 훅)·web 번들 zod 없음, 락파일 의도 범위. 경미 B-1~B-6, 설계 이슈 D-1~D-3. 통과
- 2026-12-02 B1 재검사 1회차: build·typecheck --force(8)·lint --force(5)·test --force(shared 138, api 61) 통과. turbo dry-run으로 shared#test←shared#build 확인. D-1 edge case(16진수·지수·공백·선행0·개행·전각·boolean·배열·null·2^53) 전부 거부, issue 1개. 락파일 +@types/node만. shared lint 없음은 PM 결정으로 남김
- 2026-12-02 0-5 B2: build·typecheck --force(8)·lint --force(5)·test(shared 138, api 81)·test:e2e(16, 3회) 통과, e2e 전후 두 DB 0개, drizzle/ 없음. 기동 실패 7가지 실측(형식 오류 URL·포트 오타에서 비밀번호 노출). idleTimeout 무효 실측(maxIdle 10→유휴 3 유지, 9→0), 서버 wait_timeout 끊김은 mysql2가 감지(실측). 수정 필요
- 2026-12-02 B2 재검사 1회차: build·typecheck --force(8)·lint --force(5)·test --force(shared 138, api 121)·test:e2e(22, 3회 연속) 통과, e2e 전후 두 DB 0개, drizzle/ 없음. 기동 실패 12가지 실측(형식 오류·포트·쿼리·#·%ZZ·호스트 공백 등) 비밀번호·호스트 0회, 정상 기동 /health 200. drizzle.config tsx 로드로 쿼리 URL 거부 확인. 통과
- 2026-12-02 0-5 PR A(ui): install(frozen, 경고0)·build 6·typecheck 10·lint 7·test 8(ui 69) 통과. React 19.3.0 1쌍, lockfile 의도 범위, 토큰 값 design-system 전부 일치·컴포넌트 hex/원시 토큰 0. 웹 CSS 180KB(gzip 62KB, @font-face 276)·woff 276개 dist 포함. check-tokens는 이름 오타만 검출(원시 토큰·hex 미검출) 실측. 수정 필요
- 2026-12-02 PR A 재검사 1회차: 명령 전부 통과(ui 85). check-tokens에 틀린 CSS(hex·rgb·px·원시 토큰·줄바꿈 var·주석/문자열 무시·제품 짝) 실측 통과. 글꼴 CSS 48KB 분리·woff2 92·dist 3.3MB, 개발 서버 ?url 동작 확인. tsconfig Prettier 경고는 b66c44b부터 있던 것
- 2026-12-02 B3: build 5·typecheck 8·lint·test(api 254, shared 141)·e2e 51 통과. dist를 scratchpad 스크립트로 불러 재검증 경계(du·union·default·refine·transform-pipe·preprocess)·O(n²)·no-store 대소문자·스트리밍 중 오류 로그 실측
- 2026-12-02 B3 재검사 1회차: 명령 전부 통과(e2e 53). 캐시 오판 4종·상한 성능·로거(스트림·nested·stack 인자)·CORS/no-store/CL 실측
- 2026-12-02 B3 재검사 2회차: 전체 명령 통과(e2e 54). 캐시 회귀 4케이스·ko 로캘 13 issue 입력값 표식 실측
- 2026-12-02~03 0-5 B4: typecheck --force 10·lint --force 7·test(api 292, shared 141, ui 88)·e2e 68(2회)·build 통과, e2e 전후 두 DB 0개. 설정 오류 7종 값 노출 0·exit 1, CSRF 경계 10종·XFF/대소문자/끝 슬래시 throttle 우회 불가, 실서버 설정 반영 확인. 통과
- 2026-12-03 B4 재검사 1회차: typecheck --force 10·lint --force 7(오류 0)·test(api 308)·e2e 68(2회)·build 통과, 전후 두 DB 0개. 설정 오류 8종 실서버 실측 SECRET 0회·exit 1, 정규화 출처 CORS/CSRF 정상. 서버 종료는 PID로(SIGTERM 시 exit 143은 Nest 종료 훅의 재신호 — 정상). 통과
