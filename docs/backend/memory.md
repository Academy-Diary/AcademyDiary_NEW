# Backend 메모리

## 현재 상태
- 브랜치 `poc/drizzle`: (b)안 정리본이 커밋·push되어 **PR #1(main 대상, 미병합)** 로 올라가 있음 — main PR에는 계속 쓸 코드만. PoC 전체는 `poc/drizzle-archive`에 보관. Copilot 리뷰 반영분(아래 작업 로그 2026-12-01 마지막 줄)은 로컬 미커밋
- `apps/api`: NestJS 12 (ESM). `GET /health`, CORS(`CORS_ORIGINS`), DB 연결(`DbModule`, `@nestjs/drizzle` 0.0.2)
  - `src/db/env.ts`: `loadLocalEnv()`·`resolveDatabaseUrl(env?)` — **DBA와 합의한 계약(이름·경로 고정)**, drizzle.config.ts에서도 import. Node 내장 모듈만 사용
  - `src/db/database.ts`(풀·시간대 훅·타입), `db.module.ts`(`@InjectDb()`), `transaction.ts`(`runInTransaction`, `getDbErrno`)
  - `test/setup/**`(안전장치·globalSetup: 남은 교착 probe 테이블 정리 → migrate, 폴더 비면 건너뜀), `test/db.e2e-spec.ts`(PoC 테이블 없이 연결·시간대·트랜잭션·교착 검증)
  - PoC 코드(`src/poc/**`, `src/db/poc/**`, PoC e2e, `test/support/**`, `drizzle/` 마이그레이션 폴더) 모두 삭제됨. `src/db/schema/`는 `_columns.ts`·`index.ts`만 남음(DBA 소유). `drizzle.config.ts`는 DBA의 정식 설정으로 `src/db/env.ts`(`loadLocalEnv`·`resolveDatabaseUrl`)를 사용
- `packages/shared`: `MemberRole`, `SystemRole`, `WEB_ROLES`, `MOBILE_ROLES`, `DEFAULT_ATTENDANCE_RULE`, `AttendanceStatus` + (B1) `UserStatus`·`AuthProduct`·`RefreshTransport`·`SessionRevokeReason`·`AcademyStatus`·`MemberStatus`, `ErrorCode`(29개, `CSRF_REJECTED` 포함)·`ACADEMY_STATE_ERROR_CODES`·`FieldErrorCode`·`ApiErrorBodySchema`·`FieldErrorSchema`, `IsoDateTimeResponse/Request`·`IsoDate`·`IsoTime`, `IdParamSchema`, `PageQuerySchema`·`CursorQuerySchema`·`pageSchema`·`cursorPageSchema`·`listSchema`·`Page/CursorPage/ListResponse`, `SessionState`
- 인증 없음, 승인된 API 명세 없음
- **0-3 공통 API 규칙 승인됨 (2026-12-01)**: `docs/backend/api/00-common.md` — Q1~Q12 모두 추천안으로 결정(18장 결정 기록). 코드 변경 없음
- **0-5 공통 기반 구현 계획 승인됨 (2026-12-02, ② 계획 승인, Q1~Q11 모두 추천안)**: `docs/backend/plans/0-5-common-infra.md` 10.1 결정 기록. PR B1(shared) → B2(DB: Q-9·Q-7·M1·N5) → B3(HTTP: 접두사·요청 ID·예외 필터 Q-1·검증 파이프·직렬화) → B4(보안·throttler·AppConfig) → B5(test:e2e·Q-12·Q-14·schema 검사)
- **B1 구현 완료(미커밋, 브랜치 `feat/0-5-b1-shared`)**: 루트 `pnpm-workspace.yaml` 기본 catalog `zod: 4.6.7`(frontend가 react 등 같은 catalog에 추가 예정), shared `zod: catalog:`·`sideEffects: false`·`./domain` 하위 진입점·vitest 테스트(`test/`, src 밖), domain ENUM 6개(account.ts·academy.ts), `api/common`(error-codes·error·datetime·params·pagination·session). build·typecheck·lint·test 통과
- **B2 구현 완료(미커밋, 브랜치 `feat/0-5-b2-db`, main b66c44b 기준)**: Q-9 `SESSION_SETTINGS_SQL`(`SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci, time_zone = ?`, `applySessionTimeZone`→`applySessionSettings`), Q-7 `POOL_DEFAULTS`(connectionLimit 10·maxIdle 2·queueLimit 100·connectTimeout 10s·idleTimeout 60s·keepAlive 10s·multipleStatements false, `buildPoolOptions`) + `verifyConnection`/`connectDatabase`(기동 시 `SELECT 1`, 실패 시 풀 닫고 `DatabaseConnectionError`(errno·code만, cause 없음) → Nest 종료 코드 1), M1 `MissingDatabaseConfigError`·`isMissingDatabaseConfigError`·`DB_CONFIG_MISSING`(env.ts), N5 `src/load-env.ts`(main.ts 첫 import). DBA의 `drizzle.config.ts` M1 수정 대기
- **B3 구현 완료(미커밋, 브랜치 `feat/0-5-b3-http`, main 5d5210a 기준)**: `src/app.setup.ts`(`configureApp`: app.use 요청 컨텍스트→no-store→JSON 전용 검사, `/api/v1` 접두사(health 제외), 전역 `AllExceptionsFilter`·`AppValidationPipe`·`StandardSchemaSerializerInterceptor` / `initApp`: init 뒤 접두사 밖 404 평면 처리기), `src/common/{request-context,logging,errors,validation,http}/**`, `main.ts`(AppLogger·configureApp·initApp, CORS는 configureApp 뒤 — B4에서 이동), `db/database.ts` 세션 SET에 `max_statement_time = 10`, shared `positiveIntParam` R1-1(`'0'`·`'-1'` 문자열도 too_small), api `zod: catalog:` 추가(테스트 컨트롤러·spec용). e2e `test/support/test-app.ts`(createTestApp·captureOutput·TestController), `test/common-infra.e2e-spec.ts`. 단위 254·shared 141·e2e 51 통과
- **B4 구현 완료(미커밋, 브랜치 `feat/0-5-b4-security`, main 203f8d6 기준)**: `src/config/app-config.ts`(Zod `loadAppConfig`: PORT·CORS_ORIGINS·LOG_FORMAT·NODE_ENV, 빈 값=기본값, 출처 정규화·중복 제거, `AppConfigError`는 변수 이름·규칙만), `configureApp(app, { corsOrigins })`(요청 컨텍스트→no-store→보안 훅(헤더→CSRF)→CORS(허용·노출 헤더)→JSON 전용), `@nestjs/throttler` 6.8.0 + `common/throttling/app-throttler.ts`(`AppThrottlerGuard`, 기본 throttler 수치 없음=@Throttle 필수, setHeaders:false, Retry-After 직접), `main.ts`는 AppConfig 사용, `resolveLogFormat` 삭제, `.env.example` 갱신, `test/security.e2e-spec.ts`. 단위 292·e2e 68 통과. **리뷰 반영(2026-12-03)**: production에서 `CORS_ORIGINS` 비면 기동 실패, `normalizeOrigin` `@`·포트 0 거부, `normalizeOriginList`(원래 위치 번호) 공용, `configureApp`이 `resolveCorsOrigins`로 재검증·정규화(CORS·CSRF 같은 목록), PORT `^[0-9]{1,5}$`+`.int({error})`, e2e W3 이름 정리, `src/app.setup.spec.ts` 신설. 단위 308·e2e 68 통과
- **B5 구현 완료(미커밋, 브랜치 `chore/0-5-b5`, main 4783621 기준)**: turbo `test:e2e`(루트 cache false, env 통과 목록은 `apps/api/turbo.json`) + 루트 `pnpm test:e2e`, `test/setup/unit-env.ts`(Q-12: `DATABASE_URL`·`TEST_DATABASE_URL` → `127.0.0.1:1`), lint 범위(api `vitest.config*.ts`, shared lint 신설 + `.oxlintrc.json`·oxlint devDeps), `test/support/route-metadata.ts` + `test/route-metadata.spec.ts`(schema·`@Throttle` 메타데이터 검사, AppModule 트리 + TestController, 허용 목록), `AppLogger` 중첩 Error 재귀 정리(`redactNestedErrors` 깊이 5·순환 표식, 메시지 Error 요약은 `error` 키가 차 있으면 `messageError`), e2e `createTestApp` 통일(app·db e2e, fail fast 테스트만 모듈 컴파일), `docs/backend/conventions.md`(초안). 단위 327·shared 141, e2e 68 ×2회 + 루트 `pnpm test:e2e` 1회(api 68·web Playwright 7) 통과(PM 지시 후 실행)
- main `9e45d3f` 기준: DBA Phase 0~1 스키마 제안서 승인(2026-12-02), ERD v1.1. 스키마 TS·마이그레이션은 아직 없음(① account_core는 1-1 설계 승인 후)

- **1-1 인증 설계 초안 (2026-12-03, 브랜치 `feat/1-1-auth-design`, herdr 워크트리, 미커밋)**: `docs/backend/api/01-auth.md`(엔드포인트 5개·가드·세션 state·전환 규칙·요청 제한·형식 규칙·AppConfig·00-common 변경 제안 C1~C15·사용자 질문 Q1~Q12·designer 확인 D1~D14), `docs/backend/decisions/auth.md`(추천: jose 직접 + Node 내장 argon2id, `@nestjs/authentication` 0.1.8 미채택 — 동시 재발급 = family 폐기, 단일 refresh ttl + 절대 만료). 코드·00-common 변경 없음. 사용자 ① 설계 승인 대기
  - (맞추기 1회차, 2026-12-03) designer `screens/01-auth.md` B-1~B-13 답: 비밀번호 변경 `POST /me/password`·`user.passwordMustChange`·403 `PASSWORD_CHANGE_REQUIRED`(`@AllowPasswordChangeRequired`) 추가(Q1 추천 = 1-1 포함), MEMBERSHIP_INACTIVE → L-S6d 화면(Q3 추천 변경, 재발급은 소속 행 있으면 LEFT도 유지), `selectable` = APPROVED∧ACTIVE(원장 예외 삭제)·정렬은 화면, WEB은 NO_ACADEMY가 CONSENT_PENDING보다 먼저, 변경 후 지금 세션 유지(C16), 현재 비밀번호 실패 userId 15분 5회, 임시 문구 3개 designer안 채택. 남은 확인: D4·D6·D10·D13·`switchable`→`selectable` 이름
  - (2회차) 사용자 결정 2026-12-03 → 01-auth 13.1. Q1 = 1-6 결정(2026-12-03) → 01-auth 16장 이월. 1-1 사용자 질문 없음

- **1-1 A1 shared 인증 스키마 구현 완료(미커밋, 브랜치 `feat/1-1-a1-shared-auth`, main 4783621 기준)**: `api/common/session.ts`(`SessionState.MEMBERSHIP_INACTIVE` NO_ACADEMY 다음, `SessionUserSchema`·`ActiveAcademySchema`·`SessionMembershipSchema`(`selectable`)·`SessionResponseSchema`), `api/common/entity-id.ts`(내부, `EntityId`), `api/auth/{token-fields(내부),login,refresh,switch-academy,logout,index}.ts`(판별 유니온 COOKIE → `z.null()`), `validation/{login-id,password,index}.ts`(7장 문구·도움말), `ACADEMY_NOT_SELECTABLE`(ErrorCode 30개), api `error-messages.ts` 신규 코드 + 멱등 문구 2개 확정안. 루트 진입점에서만 export(하위 진입점 추가 없음). shared 249·api 312 통과. 줄 수 ~700

- **1-1 A2 설정·비밀번호 해시 구현 완료(미커밋, 브랜치 `feat/1-1-a2-config-hash`, main 99f704b 기준)**: `AppConfig`를 필드만 있는 추상 클래스(= DI 토큰)로, `trustProxy`·`auth{jwtAccessSecret, accessTokenTtlSeconds, refreshTokenTtlSeconds{WEB,MOBILE}, cookieSecure}` 추가(01-auth 8장 검증), `AppConfigModule.forRoot`(@Global, 깊은 freeze 복사본), `AppModule.forRoot(config)`(정적 @Module은 유지 — 메타데이터 검사용), `configureApp({ corsOrigins, trustProxy })`(재검사 후 Express `set('trust proxy')`), `auth/password/password-hasher.ts`(`PasswordHasher`·`hashPassword`·`assertArgon2Available`), `createTestApp({ config })`·`testAppConfig()`, TestController `GET __test/ip`, `.env.example`. **jose 설치 안 함(계획상 A3)**. 단위 415 통과, e2e 미실행. **변경 1,006줄 → 분할 보고(A2a 설정·DI·trust proxy ~620 / A2b 해시 ~385)**
- A2 사실: Node 24 `crypto.argon2`는 namespace로 접근(이름 import는 없는 빌드에서 링크 오류), 빈 message 허용, memory 최소 8·p. proxy-addr은 `/0`·틀린 주소를 **값이 든 메시지**로 던짐 → AppConfig가 먼저 거부. `@Ip()`는 Express `req.ip`(trust proxy 반영). Nest 12 `HttpServer.getInstance()`는 타입 인자 없음

## 결정 사항 (승인됨)
- (2026-12-01) 0-3 공통 API 규칙: 토큰 활성 학원+재발급에 academyId / access 15분·refresh 웹 7일·앱 60일 / 셸 secureStore+BODY / envelope 없음 / 평면 에러(code 분기) / 문구는 서버 기본+프론트 code 덮어쓰기, 필드 문구는 shared 스키마 / Zod 4 shared 공유+pnpm catalog / 응답 스키마+직렬화 인터셉터 / 오프셋+누적 목록 커서 / 요청 ID 5xx만 / throttler 도입 / 인증 라이브러리는 1-1(잠정 jose)
- API 명세는 백엔드가 `docs/backend/api/<기능>.md`로 설계 → 승인 후 구현
- **ORM: Drizzle 최종 확정 (2026-12-01)** — drizzle-orm 0.45.4 + drizzle-kit 0.31.11 + mysql2 3.24.6 + `@nestjs/drizzle` 0.0.2. `docs/backend/decisions/orm.md` "채택 확정"
- PR 방식 (b)안: main에는 유지 코드만, PoC는 보관 브랜치 (2026-12-01)

## 코딩 규칙 (PoC에서 확인, 정식 문서화 예정)
- 트랜잭션은 `runInTransaction`만 (READ COMMITTED, 1213·1020 최대 3회 재시도, 1205 재시도 안 함). 콜백 안에서 외부 부수효과 금지
- `runInTransaction`에는 최상위 `Database`만 (tx 넘기면 컴파일 오류 + 런타임 TypeError). 트랜잭션 안의 하위 함수는 `DbOrTx`로 tx를 받는다
- 환경변수는 `src/db/env.ts`로만 해석. 빈 문자열 = 미설정. .env는 파일 위치 기준(cwd 무관), production에서는 읽지 않음
- 로그에 쿼리 파라미터·접속 정보·오류 메시지 원문을 넣지 않는다 (errno·code만)
- `drizzle()`에 `schema`·`mode`를 넘기지 않는다: schema 없음 → `db.query` 타입 오류로 금지 강제 / `mode`만 넘기면 0.45.4 `isConfig()` 버그로 설정 객체를 클라이언트로 오인
- SUM/AVG는 `.mapWith(Number)` (안 붙이면 타입·값 모두 문자열). `mapWith`는 NULL에 적용 안 됨 → NULL 가능 집계는 coalesce
- errno는 `DrizzleQueryError.cause.errno` → `getDbErrno()` 사용
- mysql2 promise 풀 `connection` 이벤트는 실제로 core(콜백형) 연결을 넘김(타입 선언과 다름)
- DB 테스트는 `*.e2e-spec.ts`(실제 `academy_test`, 파일 직렬, 만든 행·테이블만 정리, 정리는 try/finally로 app.close 보장). `pnpm test`는 DB 없이
- 테스트 DB 안전장치: `<이름>_test` + 로컬 호스트만(원격은 `ALLOW_REMOTE_TEST_DB=true`)
- `DB_NAME`은 `^[A-Za-z0-9_]+$`만 허용(URL path에 그대로 붙음). `DATABASE_URL` 경로는 검사하지 않음
- 접속 URL: `assertDatabaseUrlFormat`(mysql: 스킴·호스트·포트 1~65535·쿼리 문자열/# 거부) — 형식 오류는 값 없는 Error, `ERR_INVALID_URL`(input에 URL 원문)을 그대로 던지거나 cause로 잇지 않는다. 오류 노출 검사는 `util.inspect(error, {showHidden:true})` 기준
- mysql2 유휴 정리 타이머는 `maxIdle < connectionLimit`일 때만 켜진다(lib/base/pool.js). 켜지면 idleTimeout 넘게 쉰 연결은 maxIdle 이하여도 닫힌다
- 테스트 임시 테이블 접두사는 `test/setup/test-database-url.ts` 상수로 공유. information_schema LIKE는 `ESCAPE '!'` 명시(sql_mode 무관) + 정규식으로 재확인 후 DROP

## 조사에서 알게 된 사실 (2026-11-30 기준)
- (2026-12-02 B4 실측) Nest 12.6.3 `useSecurityHeaders`·`enableCsrfProtection`은 한 훅을 **처음 호출한 위치**에 `app.use()`로 등록(init 전·1회만), 거부는 `next(ForbiddenException)` → 전역 필터. `useSecurityHeaders`는 express `x-powered-by`도 disable. throttler는 **모듈에 등록된 이름의 throttler에만** `@Throttle` 값을 적용(`throttlers: []`면 경고만 하고 아무것도 제한 안 함), blockDuration 기본 = ttl, `timeToBlockExpire`는 초(올림). ThrottlerModule은 @Global, ESM named import 동작. `cors` 패키지는 출처 불일치여도 Allow-Credentials·Expose-Headers는 붙임
- (2026-12-03 1-1 실측) `@nestjs/authentication` 0.1.8: claims·refresh 매퍼로 사용자 클레임 지원, **refresh 동시 사용 = 재사용 → family 폐기(유예 없음)**, refresh ttl 1개(기본 30d)+absoluteTtl 90d, 브라우저는 서버 세션 쿠키 `__Host-sid`, JwtBearerProvider는 폐기 확인 안 함, 로그인 실패 제한 없음(throttler 몫), PasswordHasher = scrypt N=2^17 PHC 형식. 2026-09-29~11-26 10회 릴리스
- (2026-12-03) Node 24.7+ `crypto.argon2` 내장(OpenSSL 3.2+, 로컬 24.23/OpenSSL 3.5.9). M3 실측: argon2id m=19MiB t=2 12ms / scrypt N=2^17 166ms·128MiB. jose 6.2.19 ESM 0 deps, 오류 코드 `ERR_JWT_EXPIRED`·`ERR_JWS_SIGNATURE_VERIFICATION_FAILED`, 검증 0.02ms
- (2026-12-03) throttler 6.8.0 `ThrottlerStorage`는 `increment()`만(확인·초기화 없음), 가드가 요청마다 먼저 셈, tracker = `normalizeIp(req.ip)`. Vite 8.4.1 프록시 = http-proxy-3, `xfwd: true`면 X-Forwarded-For 뒤에 실제 주소를 덧붙임 → Express `trust proxy: 'loopback'`으로 실기기 IP 구분
- (2026-12-02 B3 실측) **MariaDB `max_statement_time`은 SELECT만이 아니라 모든 문장**(INSERT…SELECT·UPDATE·DELETE·ALTER 메타데이터 잠금 대기·행 잠금 대기)에 적용, 저장 프로시저 안 문장만 제외(공식 문서). errno 1969, sqlState 70100, mysql2에 code 이름 없음. 트랜잭션은 그 문장만 실패하고 열린 채 남음. `DO SLEEP(n)`은 오류 없이 중단. 세션 변수라 migrate·globalSetup 연결은 영향 없음. "SELECT만"은 MySQL `max_execution_time`
- (2026-12-02 B3 실측) Express body-parser 오류는 Nest 12 ExpressAdapter `mapException`이 HttpException(cause=원본)으로 바꿔 전역 필터에 온다. `app.use()`는 init 전 호출 시 본문 파서보다 앞. 접두사 밖 없는 경로는 Nest 404 처리가 없어 Express HTML 404 → init 뒤 처리기 필요. Nest 접두사 404 라우터의 route.path는 `*path`. ALS는 본문 파싱 뒤 핸들러까지 유지됨(Node 24). `DrizzleQueryError`는 name이 'Error'(생성자 이름으로 판별)
- (2026-12-01) 설치된 Nest 12.6.3: `StandardSchemaValidationPipe`(@Body/@Query/@Param `{schema}`, 전역 등록 시 schema 있는 파라미터만), `StandardSchemaSerializerInterceptor`, 쿠키 내장(`@Cookies`, `httpAdapter.setCookie` — maxAge **초**, cookie-parser 불필요), `app.enableCsrfProtection({trustedOrigins})`(Fetch Metadata, CORS 출처 자동 신뢰 안 함 → same-site 교차 출처도 trustedOrigins 필요), `app.useSecurityHeaders()`, ConsoleLogger `json`. 요청 ID 기능은 없음
- (2026-12-02) zod 4.6.7 tarball: issue 코드 11종 확인(00-common 5.4와 일치), `z.iso.time({precision:-1})` = HH:mm만, **Standard Schema validate는 옵션을 안 받고 issue에서 `input`을 제거** → REQUIRED 판정은 파이프가 원본 값을 path로 조회해야 함
- (2026-12-02) Nest CSRF 거부 = `ForbiddenException` + 메시지 2종(전용 클래스 없음). 직렬화 실패 = 일반 Error('Serialization failed: …'). schema는 ROUTE_ARGS_METADATA에 저장
- (2026-12-02) @nestjs/throttler 6.8.0은 CJS, 이름 있는 throttler 헤더는 `Retry-After-<name>` → setHeaders:false + 직접 설정. @nestjs/config 12.1.1 ESM(deps dotenv 등 3개). `crypto.randomUUIDv7`는 Node 24.16+(2차 자료), 루트 engines는 >=24.11
- (2026-12-01) npm: @nestjs/throttler 6.8.0(Nest 12 OK), @nestjs/authentication 0.1.8(2026-09 공개, 웹=서버 세션 쿠키 모델), @nestjs/idempotency 0.0.4, zod 4.6.7, jose 6.2.19
- DrizzleQueryError는 `stack` 첫 줄에도 params가 들어감 → 로그에 stack도 금지. mysql2 1062 sqlMessage에 중복 값 포함
- `drizzle-orm` latest 0.45.4, 1.0은 `rc` 태그. `@nestjs/drizzle` 0.0.2(얇음: db 주입 + 종료 시 `$client.end()`)
- Drizzle `db.query`는 MariaDB LATERAL 미지원(#2007), `drizzle-kit push`는 CHECK 버그(#5550)
- MariaDB 11.6.2+ REPEATABLE READ 잠금 시 오류 1020 가능
- drizzle-kit 0.31은 설정 파일을 tsx CJS 로더로 읽음 → `import.meta.dirname` undefined, `import.meta.url`은 있음 (2026-12-01 실측)

## 미해결 / 할 일
- [x] A1 질문 해소(2026-12-03 사용자): S-1 = maxLength + 문구 지정(반영), 켈빈 기호 = 그대로. (원문) 로그인 `loginId` 30자·`password` 128자 초과 문구 미지정 → Zod 한국어 기본 문구("string이 너무 큽니다: 30문자 이하여야 합니다")가 나감. designer 문구 필요 여부 / `loginIdSchema`가 소문자 변환 뒤 검사라 켈빈 기호(U+212A)가 `k`로 바뀌어 통과(저장값은 ASCII라 무해) — 변환 전 ASCII 검사 추가 여부
- [x] (A1 리뷰 반영) 빈 본문 → 재발급·로그아웃 스키마 `.prefault({})`, 공백뿐 문자열 → 파이프가 `''`과 같게(REQUIRED/선택이면 INVALID_FORMAT)
- [ ] A6·A7: `refreshToken: ''`는 "본문에 있음" → 재발급 401 `AUTH_REFRESH_INVALID`(쿠키로 넘어가지 않음), 로그아웃은 ①에서 못 찾음 → ② 쿠키 → ③ Bearer 순서 계속, 결과 204. e2e로 고정
- [x] 00-common 5.4 "공백만 있는 문자열 = 빈 문자열" 반영(사용자 결정 F1-P1 2026-12-03)
- [ ] 이후 검토: 다른 기기 로그아웃(세션 목록·개별 폐기) — Q2 메모
- [x] 1-1 설계 초안: `decisions/auth.md`·`api/01-auth.md` 작성(2026-12-03) — ① 승인 대기. Q1~Q12(범위·전환 허용·MEMBERSHIP_INACTIVE state·refresh null·요청 제한 수치·실패 카운터·Vite xfwd·TRUST_PROXY·아이디/비밀번호 규칙·라이브러리·정리 배치·해시)
- [ ] 1-1 승인 후: 00-common 반영(C1~C15, B4 담당과 충돌 주의), designer D1~D14 답 반영, DBA ① account_core generate 요청, frontend에 Vite `xfwd: true`·`activeAcademyId` 비교·셸 409 재읽기 전달
- [ ] `@nestjs/authentication` 1.0 공개 시 재비교(동시 재발급 유예·제품별 refresh 수명 지원 여부)
- [ ] 0-3 🔎 확인 필요(정식 구현 첫 PR에서 실측): Safari localhost Secure 쿠키, 웹뷰 Web Locks, Zod 4.6 issue 코드·`z.iso.time({precision:-1})`, Nest CSRF 거부 예외 구분, hoisted zod 사본 1개
- [ ] DBA 요청(00-common 17.2): auth_session·refresh_token 테이블, 마지막 활성 학원(product별?), D-Q3·D-Q4 컬럼
- (2026-11-30 사용자 결정) 권한 모델: 원장 ⊃ 강사(원장이 담당 강의실 운영 가능), 원장은 전체 강의실 출석·퀴즈·성적 조회 전용. 원장·강사 웹 알림은 웹 헤더 알림 목록(notification 재사용, Phase 1-2). 학원 승인 결과는 별도 알림 없이 재접속 시 확인
- [x] `@nestjs/config` 도입 안 함(0-5 Q1, 2026-12-02) — Zod AppConfig(B4)
- [x] 0-5 계획 사용자 결정 Q1~Q11 — 모두 추천안(2026-12-02)
- [x] B1 QA·agy 리뷰 반영(2026-12-02): B-2~B-6, agy 2·4·5·6·7, D-2(00-common 동기화 + 20장 변경 이력), D-3 → 00-common 18.1(1-1 이월)
- [x] D-1 = A(2026-12-02): `positiveIntParam` 헬퍼(십진수 숫자열 `^[1-9][0-9]*$` / 양의 안전 정수 number만, issue 1개, 형식 invalid_format·타입 invalid_type·범위 too_small/too_big). B3: 빈 문자열·null은 원본 값 기준 REQUIRED
- [ ] N-3(연도 1000 미만 통과, MariaDB DATE 하한 1000-01-01): 기능별 범위 검증으로 처리(1-4 생년월일 등)
- [x] B5: shared lint 스크립트(oxlint) 추가 (2026-12-03)
- [x] B3: optional 필드 빈 문자열 → INVALID_FORMAT (칸을 지운 입력으로 재검증해 필수/선택 판정)
- [ ] B1 후속: DBA ENUM 6개 검토, frontend에 export 목록 전달. 🔎 #3(Zod issue·precision -1)·#6(zod 사본 1개, `node_modules/zod` 4.6.7만) B1에서 확인 — frontend zod 추가 후 #6 재확인
- [x] B2(DB 기반) 구현 (2026-12-02) — DBA `drizzle.config.ts` M1 수정은 같은 브랜치에서 DBA가
- [x] B3(QA B2-3): `max_statement_time = 10`(사용자 결정) 세션 SET에 추가, 1969 → 503 `SERVICE_UNAVAILABLE`(PM 확인 요청). mysql2 풀에는 대기열 대기 시간 제한 없음(그대로)
- [x] B3(QA B2-4): 풀 문구 3종(`Queue limit reached.`·`Pool is closed.`·`Can't add new command when connection is in closed state`) → 503, mysql2 소스 문구 고정 테스트. (`DatabaseConnectionError` reason 표시는 미착수)
- [x] B3 사용자 결정(2026-12-02, 모두 추천안): 1969·1205 → 503, 임시 문구 3개(1-1 인증 설계 때 designer 확정), 본문 없음·객체 전체 검사 field `''`(폼 상단 배너), api `configureApp`에서 `z.config(z.locales.ko())`, api zod 의존성 B3에 둠. 00-common 5.1~5.5·변경 이력 반영
- [x] (B4 완료) B4 메모: CORS는 B3 리뷰 반영으로 이미 `configureApp({ cors })` 안(요청 컨텍스트·no-store 뒤, JSON 전용 검사 앞) — 보안 훅·AppConfig 추가 시 이 순서 유지. `X-Powered-By`는 useSecurityHeaders로 제거, CSRF 판별은 필터에 이미 있음(e2e 실측만). `CORS_ORIGINS` 빈 값·공백 trim은 AppConfig에서
- [x] (B5 conventions.md 1.2~1.6·2.3·6장에 반영 2026-12-03) B5 conventions 메모(B3 리뷰): ① 요청 스키마에서 경로를 바꾸는 transform·pipe 금지, refine·transform 부작용(DB 조회 등) 금지(필수/선택 재검증으로 최대 50회 더 실행됨) ② `strictObject`를 쓰면 `unrecognized_keys` 문구 지정(기본 문구에 입력 키 이름) ③ shared 스키마 `error`에 입력값을 쓰는 함수형 문구 금지(직렬화 실패 메시지가 로그에 남음) ④ api `zod`를 dependencies로 둘지(지금은 spec·test만 import, 1-1부터 src 사용 예정) ⑤ 로그 params에 Error를 중첩해 넣지 않는다(AppLogger는 메시지·params 최상위 Error만 요약 — QA R1-C), 오류는 `summarizeErrorForLog()`를 거쳐 넣는다
- [x] globalSetup·drizzle-kit migrate 연결 SET NAMES 없음 — DBA 판단: DDL 영향 없음(VIEW·TRIGGER 등은 COLLATE 명시), drizzle.config 주석에 기록
- [x] 풀 수치 확정(사용자 승인 2026-12-02): connectionLimit 10·queueLimit 100·connectTimeout 10s·maxIdle 2·idleTimeout 60s·keepAlive 10s·multipleStatements false — 바꾸지 않는다. `buildPoolOptions`는 maxIdle < connectionLimit 강제(기본 min(2, limit-1), QA R1-2). mysql2 정리 타이머는 1초 고정 주기
- [ ] 메모(QA R1-6): 세션 설정 실패 기록(`lastSessionSettingsError` WeakMap)은 풀 수명 동안 남는다 → `verifyConnection`을 헬스 체크 등에 재사용하면 다른 원인도 `SESSION_SETTINGS`로 표시될 수 있으니 기록 초기화·시각 비교 필요
- [ ] 메모(QA R1-4): 실서버(원격 DB·TLS) 이전 시 URL `?ssl=`는 거부됨 → 앱은 `buildPoolOptions`에 `ssl` 옵션, drizzle-kit은 `dbCredentials`를 URL 대신 host/user/password/database/ssl 객체로(DBA 소유)
- 참고: `packages/shared/dist/index.cjs`는 11-30자 오래된 산출물(git 무시, exports가 가리키지 않음) — 정리 여부 PM 판단
- [x] B4 계획 편차 사용자 결정(2026-12-03): ① 수치 없는 default throttler 승인, ②③⑤ 유지, ④ AppConfig DI는 1-1 첫 소비자 때 등록(nodeEnv는 그때까지 검증·production CORS 필수 판정만)
- [x] (B5 반영 2026-12-03) B5(B4 리뷰 이월, 계획 5장 B5 행·4.5 표에 기록): agy B4 #2 `AppLogger` 중첩 Error 재귀 정리(+`params.error` 덮어쓰기), QA B4 Y3 `@Throttle` 메타데이터 검사
- [ ] 1-1 (B4 리뷰 이월): QA S-1 개발 중 Vite 프록시로 모든 요청이 127.0.0.1 → IP 기준 제한이 한 버킷(개발 완화 방법 제안 → 사용자 결정, `trust proxy`는 X-Forwarded-For 위조 주의) / QA W7 로그인 "실패만 세기"·한 경로 키 2종(아이디·IP) — 이름 붙은 throttler 추가(모든 가드 경로가 그 이름 수치도 지정) 또는 실패 카운터 직접 구현 / QA W2 보안 헤더 `Cross-Origin-Resource-Policy: same-origin` — 파일 제공(공지 첨부·프로필 이미지) 설계 때 경로별 `cross-origin` 필요 여부
- [x] 1-1 메모: 실패 횟수 제한 → 01-auth 6.2 직접 카운터(`LoginFailureLimiter`, throttler 저장소에 확인·초기화 API 없음 실측), SessionResponse·형식 규칙 → 01-auth 3.4·7장
- [x] QA Q-1(B3): 예외 필터 + `summarizeErrorForLog`, 1062 회귀 e2e(로그 전체 검사). Q-14는 B5
- [x] 코딩 규칙 문서화(conventions.md 초안), turbo `test:e2e` 분리 — B5 (2026-12-03)
- [ ] e2e 격리(TRUNCATE) 검토 — ① 적용 PR에서
- [x] B5 결정(PM 2026-12-03): Q1 e2e 실행 완료 / Q2 루트 `pnpm test:e2e`가 web Playwright도 실행 — 유지 / Q4 `drizzle.config.ts` lint 포함은 B5에서 제외(DBA 동의는 D1 쪽에서)
- [ ] (B5 Q3 보류) 메타데이터 검사를 `@SerializeOptions` 누락까지 확장 — 1-1 A6(첫 응답 있는 운영 경로) 때 제외 목록과 함께 결정
- [ ] (B5 Q4) `drizzle.config.ts`를 api lint 범위에 추가 — D1에서 DBA 동의 받은 뒤
- [ ] (B5 Q5) `docs/backend/conventions.md` — QA 검사 뒤 승인(PM)
- [x] globalSetup "건너뜀" 경로 실제 실행 확인 (drizzle/ 없음 → `적용할 마이그레이션 없음`, 2026-12-01)
- [ ] DBA 요청: PoC 임시 ENUM 13개를 shared `domain/`으로 이동(backend 작업, DBA 검토)
- [x] 루트 `engines` `>=22.12` 명시 검토 — 반영 확인(루트 package.json `engines.node` `>=22.12`, `.nvmrc` `22.12`)
- [ ] 가족 합류 정식 명세에서 정할 것: 학부모 수에 PENDING 포함 여부, 코드 정규화, 오류 코드
- [ ] ERD 지적: `bill_item` UNIQUE(`session_id`, 청구 학생) → DBA A2(생성 컬럼)로 구현 가능 확인됨, 정책 결정 대기

## 작업 로그
- 2026-12-03: A2 리뷰 반영(QA 2026-12-03-1-1-a2-config-hash) — S-1=A TRUST_PROXY CIDR 하한 v4 /8·v6 /16(01-auth 6.3·이력), Y-2 `PasswordHasher.warmUp()`(A6 `AuthModule.onModuleInit`에서 await할 것, 실패 시 캐시 비움), Y-3 needsRehash 병렬도 차이, Y-4 `__test/ip` 제거(단위 trust-proxy 유지), I-1·I-2(v=19만)·I-5. I-3(설정 객체 로그 금지)은 A3, I-4는 A5~A7 확인. 분할 A2a/A2b 승인, jose는 A3. 단위 419 통과
- 2026-12-03: 1-1 A2 구현 — AppConfig 인증·TRUST_PROXY 항목, 전역 DI, trust proxy(실제 Express 단위 테스트), argon2id 해시(PHC·needsRehash·더미 검증·저장 해시 범위 상한). typecheck·lint·test 통과. 1,006줄로 기준 초과 → 커밋 경계 분할안 PM 보고. 개발자 `.env`에 `JWT_ACCESS_SECRET` 필요(없으면 기동 실패)
- 2026-12-03: B5 QA(2026-12-03-0-5-b5-tests) 반영 — Y1 Map·Set 재귀·클래스 인스턴스 `[객체: 이름]`·Date/RegExp 유지, Y2 getter 미호출(`getContextAndMessagesToPrint` 재정의로 최상위도)·읽기 실패 표식·정리/출력 실패 시 고정 문구(로그 호출 무예외), W2 기본 ThrottlerGuard 직접 사용 검사, conventions 2.3·3장·근거(QA B5, `.claude/agents/backend.md`). 단위 338. e2e는 이번 지시에 없어 미실행. W3(Docker 끈 확인)은 unit-env spec으로 갈음 — 사용자 보고 대상(PM)
- 2026-12-03: B5 e2e 실행(PM 지시, 워크트리 루트 .env 복사본 사용) — api e2e 68 ×2회, 루트 test:e2e(api 68·web 7) 통과, probe 잔여 0. PM 결정 Q2 유지·Q3 A6 보류·Q4 제외·Q5 QA 뒤 승인 기록
- 2026-12-03: 0-5 B5 구현 — test:e2e·unit-env·lint 범위·메타데이터 검사(변이 확인: schema·@Throttle 제거 시 실패)·AppLogger 중첩 Error·createTestApp 통일·conventions.md. typecheck·lint·test 통과, e2e 미실행(DB 변경 금지 지시). 변경 ~520줄(lockfile 제외)
- 2026-12-03: F1-P1 결정 반영 — 00-common 5.4·20장, 01-auth 15장 S-1 이력
- 2026-12-03: A1 리뷰 반영 2 — S-1 길이 초과 문구 2개(shared 스키마)·01-auth 3.1 문구·maxLength 줄, 테스트. F1-P1(공백뿐=REQUIRED)은 사용자 결정 대기, 구현 유지
- 2026-12-03: A1 리뷰 반영 — agy(빈 본문 `prefault({})`), QA Y-1(파이프: 공백뿐 문자열 = 빈 문자열), Y-2(테스트 4건), Y-3(`''` = 본문에 있음, 스키마 유지 + 고정 테스트). shared 256·api 315 통과
- 2026-12-03: 1-1 A1 shared 인증 스키마 — 세션·로그인·재발급·전환·로그아웃 스키마, 형식 규칙 2개, `ACADEMY_NOT_SELECTABLE`, 임시 문구 교체. 실측: Zod 4 스키마 수준 `error` 문자열은 `.max()` 등 검사 issue에도 적용됨 → 타입 오류에만 필수 문구를 주는 함수형 `error`로 바꿈. typecheck·lint·test 통과
- 2026-12-03: 1-1 ② 계획 승인(Q1~Q5 A, 1,000줄에 테스트 포함) — plans/1-1-auth.md 8.1 결정·8.2 frontend 요청(.env.example 안내·TRUST_PROXY 예시는 A2, 상태별 시드는 D2에서 DBA와 확정). 다음: A1 shared 인증 스키마
- 2026-12-03: 1-1 구현 계획 초안 `docs/backend/plans/1-1-auth.md` — A1 shared → (B5·D1·A2 병행) → A3 토큰·카운터 → A4 세션 계산 → A5 가드 → A6 로그인·세션·로그아웃 → A7 재발급·전환, dba D1(0000_account_core)·D2(시드). 새 의존성 jose 6.2.19. 질문 Q1~Q5
- 2026-12-03: 1-1 승인 후 00-common에 01-auth C1~C15 반영(7.3~7.6·7.10·5.3·6·8·14·16·18.1·20장), C12 throttler는 B4 방식(default + @Throttle)으로 표현, 01-auth 12장 반영 완료 표시. C16·C17은 1-6
- 2026-12-03: 사용자 결정 — 소속 목록은 세션 memberships 유지(상세 필요 시 GET /me/memberships 추가), 비밀번호 형식 오류 문구 한 문장(한글 별도 안내 없음, ASCII 규칙 유지)
- 2026-12-03: 1-1 교차 확인 반영 — null 방어 문구 designer안, 11.2 해소, 13장 머리말, designer 4회차(2.8 CSRF 배너·D-4) 맞춰 3.2·4.3 보강
- 2026-12-03: 1-1 설계 4회차 — Q2 결정(원장 대기·반려 학원 selectable=true·전환 허용, 정지·강사 대기 409)과 어긋난 0장·2.6·3.3·3.4 예시·13.1·B-3 문구(404/409 분리) 정리
- 2026-12-03: 사용자 결정 Q1 = 1-6 — 01-auth에서 비밀번호 변경 API·passwordMustChange·PASSWORD_CHANGE_REQUIRED·현재 비밀번호 제한·테스트·C16·C17·dba ③을 16장 '1-6 이월'로 옮김(보존). 1-1은 엔드포인트 5개, 사용자 질문 없음
- 2026-12-03: 1-1 맞추기 2회차 — 사용자 결정 반영(Q2 원장 대기·반려 학원 선택 가능, Q3 L-S6d·배너 없음, B-4 WEB은 CONSENT_PENDING 건너뜀, Q4~Q12 추천안 확정(Q6은 B)). Q1만 미결(표기 "Q1 = 1-1일 때 / Q1 = 1-6일 때"로 designer와 통일). passwordMustChange는 user 필드만(state 아님), 정렬은 화면 유지, 10.1 구현 순서(shared 세션·재발급 스키마 1단계)
- 2026-12-03: 1-1 설계 맞추기 1회차 — designer 문서와 충돌 4건 정리(범위·L-S6d·변경 후 세션·passwordMustChange 모두 designer 안 수용), 01-auth.md 재작성(엔드포인트 6개, 12장 C16·C17 추가, 13장 AU-Q 참조)
- 2026-12-03: Phase 1-1 인증 설계 초안 — 01-auth.md(엔드포인트 5개, state에 MEMBERSHIP_INACTIVE 추가 제안, selectable 3단계, refresh 응답 activeAcademyId, 실패 카운터·throttler 수치, Vite xfwd/TRUST_PROXY, AppConfig 항목·DI), decisions/auth.md(jose + argon2id 추천, tarball·실행 실측). 00-common은 수정하지 않고 12장 변경 제안으로
- 2026-11-30: (PM) 뼈대 구성. 템플릿이 넣은 @nestjs/observe·@nestjs/mau 제거함
- 2026-11-30: ORM 조사·추천 초안 작성 (`docs/backend/decisions/orm.md`). 1순위 Drizzle(PoC 조건부), 2순위 TypeORM
- 2026-12-01: Drizzle PoC backend 파트. DbModule·재시도 헬퍼·정답률 쿼리·가족 합류 서비스·e2e globalSetup migrate. 전부 통과, isConfig 버그 발견·우회. orm.md 부록 추가
- 2026-12-01: Drizzle 확정 후 (b)안 정리. PoC 코드 삭제, A1(tx 전달 차단)·A2(`src/db/env.ts` 통일)·A3(시간대 실패 로그)·A5(방어 코드) 반영, PoC 없는 `test/db.e2e-spec.ts` 작성. orm.md 상태 "채택 확정", 부록 C 추가
- 2026-12-01: PR #1 Copilot 리뷰 반영(사용자 승인). `resolveDatabaseUrl` DB_NAME 검증+테스트, globalSetup에서 남은 교착 probe 테이블 정리(QA N2 해소, 접두사 상수 공유), memory 현재 상태 정정. .env.example·orm.md는 사용자가 원격에서 처리(.env.example 621c8bd, orm.md 31d8a95; b31ea19는 DBA 문서의 generate·check journal 설명 수정)
- 2026-12-01: Phase 0-3 공통 API 규칙 설계(`docs/backend/api/00-common.md`, 제안). URL·응답/에러 형식·401/403/학원 상태 분기(session.state)·토큰 저장·회전·CSRF·가드·페이지네이션·시간대·Zod 공유·로깅. Nest 12.6.3 설치본으로 API 확인. 사용자 결정 Q1~Q12 정리
- 2026-12-01: 0-3 사용자 결정(Q1~Q12 추천안) 반영 — 00-common.md 18장 결정 기록·18.1 미결(Q12 1-1 이월, 🔎 6건 첫 PR 실측), Q2 세션 목록 메모, 상태 승인됨(PM 지시)
- 2026-12-02: 0-5 공통 기반 구현 계획 초안(`docs/backend/plans/0-5-common-infra.md`, 제안). PR B1~B5, 설치 2개(zod 4.6.7 catalog, @nestjs/throttler ^6.8.0), 🔎 6건 중 2건(Zod issue·precision, CSRF 구분) 정적 확인. 사용자 결정 Q1~Q11. 코드·설치 변경 없음
- 2026-12-02: 0-5 계획 승인 반영(10.1 결정 기록, 승인됨). B1 shared 기반 구현 — catalog zod 4.6.7, domain ENUM 6개·`./domain` 진입점(zod 없음, CJS require 확인), api/common, 테스트 52개. `pnpm build && typecheck && lint && test` 통과
- 2026-12-02: B1 리뷰 반영 — `.max(MAX_SAFE_INTEGER)` 제거(issue 1개), 커서 base64url·500자·한국어 문구(`MAX_CURSOR_LENGTH`), status 400~599, `AcademyStateErrorCode`, `@types/node`, domain 검사 재귀+dist import/require 훅 검사(+대조군), shared `turbo.json`(test가 자기 build에 의존), 00-common 동기화. 테스트 84개, 전체 검증 통과
- 2026-12-02: D-1 반영 — `positiveIntParam`(params.ts)로 IdParam·page·size 통일, `test/params.spec.ts`, 00-common 3장·9.2·변경 이력 갱신. shared 테스트 138개
- 2026-12-02: B2 DB 기반 — Q-9 SET NAMES 훅, Q-7 풀 상한·기동 시 SELECT 1(fail fast), M1 `MissingDatabaseConfigError`(drizzle-kit CJS 로더에서 instanceof·code 모두 동작 실측), N5 `load-env.ts`. 단위 81·e2e 16, `pnpm build && typecheck && lint && test && test:e2e` 통과. 실측 중 drizzle-kit check가 만든 `apps/api/drizzle/meta/_journal.json`은 삭제함
- 2026-12-02: B2 리뷰 반영(QA B2-1·B2-2·B2-5, agy 1~7) — URL·포트 형식 검증(값 없는 오류), maxIdle 2로 유휴 정리 실제 동작(e2e 대조군 포함), 세션 설정 실패 원인을 `DatabaseConnectionError.stage/errno`에 반영, `multipleStatements:false`, URL 쿼리 거부, loadLocalEnv·import 검사·교착 배리어·풀 동작 테스트 보강. 단위 121·e2e 22(3회 연속), 전체 검증 통과
- 2026-12-02: B2 재검사 1회차 경미 정리 — R1-1 e2e 주석(타이머 1초 고정), R1-2 maxIdle < connectionLimit 강제·테스트 정정, R1-3 `.env.example` URL 형식 안내. R1-4·R1-6 메모
- 2026-12-02: B3 HTTP 기반 — 접두사·요청 ID(ALS)·접근 로그(route 패턴)·평면 예외 필터(Q-1 로그 정리, 503 판별)·검증 파이프(REQUIRED/선택 빈 문자열/중복 칸)·직렬화·no-store·JSON 전용 400, max_statement_time 10초(적용 범위 실측: 모든 문장), R1-1 통일. 전체 검증 통과(단위 254·shared 141·e2e 51)
- 2026-12-02: B3 리뷰 반영(QA B3-1~4·9·11, agy 1~7) — fieldErrors 상한 50(재검증 최대 50회)·재검증 예외는 필수, DB 태그에서 HttpException 제외·코드 형식 판별, AggregateError 순회, AppLogger의 Error 요약·스택 정리, no-store 대소문자 무시, Content-Length 0 판정, 접근 로그 aborted, valueAtPath 자체 속성, 스택 머리 제거, 1053·1927 → 503, CORS를 JSON 전용 검사 앞으로. 단위 269·e2e 53 통과
- 2026-12-02: B3 재검사 R1-1 — 재검증 캐시(인덱스 `*` 묶음) 제거(원소별 필수 여부가 다른 배열에서 순서 따라 오판), 실제 칸마다 판정. QA 실측 4케이스 회귀 테스트, R1-C는 B5 conventions 메모
- 2026-12-02: B3 사용자 결정 반영 — 1205도 503, `configureZodLocale()`(configureApp), 00-common 5.1·5.2·5.3·5.4·5.5(신설: DB 오류 → 응답, max_statement_time 적용 범위)·변경 이력
- 2026-12-02: B4 보안 기반 — AppConfig(Zod), 보안 헤더·CSRF(trustedOrigins=CORS 목록)·CORS 허용/노출 헤더, throttler(경로별 가드, 수치 없는 기본 throttler), e2e 14건. 실측: 보안 훅 거부는 전역 필터 경유(CSRF 🔎 종결, 계획 9장 #4 갱신), cors 패키지는 비허용 출처에도 Allow-Credentials·Expose-Headers를 붙임(Allow-Origin 없음 → 무해)
- 2026-12-03: B4 리뷰 반영(agy #1·#3·#4, QA Y1·Y2·W3) — production CORS 필수, 출처 `@`·포트 0 거부, configureApp 재검증, PORT 자릿수 제한, 오류 위치 번호. 문서: 00-common 7.8·14·18.1·20, 계획 4.2·4.4·4.5·5(B5)·9 #1. agy #2·Y3은 B5, S-1·W7·W2는 1-1로. 단위 308·e2e 68 통과
- 2026-12-03: QA 0-5 B-web B-3 — issue-to-field-error.spec의 벽시계 기준(2초) 성능 테스트를 작업량 기준(재검증 횟수 = 50 정확히·issue 읽기 ≤ MAX_ISSUES_SCANNED, 계수 래퍼·Proxy)으로 교체 + 같은 칸 2만 issue 케이스 추가. 상한 제거 변이 2종 모두 실패 확인. 병렬 pnpm test 3회 연속 통과(단위 309), e2e 68
