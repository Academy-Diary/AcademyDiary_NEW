# Phase 0-5 백엔드 공통 기반 — 구현 계획

> 문서 상태: 승인됨 (2026-12-02) · 담당: backend · 작성: 2026-12-02 (계획 초안 작성은 사용자 승인됨 2026-12-02)
> 기준(모두 승인됨, main `9e45d3f`): `docs/backend/api/00-common.md`(2026-12-01, 특히 18.1 미결·🔎 6건), `docs/dba/changes/2026-12-01-phase1-initial-schema.md`(2026-12-02, 8장 ENUM·10.1 Q-9·10.2 M1·10.3 시드·12.1 backend 전달), `docs/qa/reports/2026-12-01-poc-drizzle.md`(이월 Q-1·Q-7·Q-12·Q-14·N5·M1), `docs/backend/decisions/orm.md` 부록 C2, `docs/frontend/decisions/frontend-stack.md` 11.2, `CLAUDE.md`, `apps/api/AGENTS.md`
> 범위: **계획 문서만.** 이 문서 승인(② 사용자 계획 승인) 전에는 코드·`package.json`·설치·루트 설정을 바꾸지 않는다.
> 표기: ✅ 승인된 설계에 이미 있는 것(계획만) · ❓ 사용자 결정 필요(10장) · 🔎 구현 PR에서 실측 · ✔ 이번 계획 작성 중 사전 확인함

---

## 0. 요약

| 단계 | PR | 한 줄 |
|---|---|---|
| B1 | shared 기반 | pnpm catalog(zod 4.6.7) + shared에 zod·도메인 ENUM 6개·`api/common`(ErrorCode·에러 본문·페이지·시각·SessionState) — **frontend가 MSW에서 바로 쓸 수 있게 가장 먼저** |
| B2 | DB 기반 | Q-9 `SET NAMES … , time_zone`, Q-7 풀 상한·기동 시 `SELECT 1`, M1 `MissingDatabaseConfigError`(env.ts — DBA의 drizzle.config.ts 수정과 같은 PR), N5 env 로드 순서 |
| B3 | HTTP 기반 | `/api/v1` 접두사, 요청 컨텍스트(AsyncLocalStorage)·요청 ID·접근 로그, 전역 예외 필터(평면 에러 + **Q-1 로그 정리**), 전역 Zod 검증 파이프·응답 직렬화 인터셉터, `Cache-Control: no-store` |
| B4 | 보안 기반 | `useSecurityHeaders`, CORS 헤더 목록, `enableCsrfProtection(trustedOrigins)`, JSON 전용 검사, throttler 모듈·429 형식, 앱 설정 검증(AppConfig), `.env.example` |
| B5 | 테스트·규칙 | turbo `test:e2e` 분리, 단위 테스트 DB 차단(Q-12), lint 범위(Q-14), "모든 `@Body/@Query/@Param`에 schema" 메타데이터 검사, 코딩 규칙 문서 |

- 1-1 인증으로 미루는 것: 인증 엔드포인트 전부, JWT·해시 라이브러리(Q12), 가드(`AuthGuard`·`AcademyGuard`·`AdminGuard`)의 실제 검증 로직, `SessionResponse` 필드, 경로별 레이트 리밋 수치 적용, 시드 스크립트(2장).
- 새로 설치하는 런타임 패키지는 **2개**(`zod`, `@nestjs/throttler`). 나머지(보안 헤더·CSRF·쿠키·검증·직렬화·JSON 로그·UUID)는 Nest 12 / Node 24 내장으로 해결(3장).

---

## 1. 사전 확인한 사실 (2026-12-02, ✔)

| 항목 | 확인 방법 | 결과 · 계획에 주는 영향 |
|---|---|---|
| 설치본 버전 | `node_modules/*/package.json` | Node 24.23.0, pnpm 10.34.9, `@nestjs/common`·`core`·`platform-express` 12.6.3, express 5.3.0, vitest 4.1.12, TypeScript 6.0.3. **zod 미설치** |
| 작업 트리 | `git status` | main `9e45d3f`, 변경 없음 |
| Zod 4.6.7 issue 코드 (🔎 1건 사전 확인) | `npm pack zod@4.6.7` → `v4/core/errors.d.ts` | `invalid_type`, `too_big`, `too_small`, `invalid_format`, `not_multiple_of`, `unrecognized_keys`, `invalid_union`, `invalid_key`, `invalid_element`, `invalid_value`, `custom` → 00-common 5.4 변환표에 쓴 이름과 일치. `not_multiple_of`·`invalid_union`·`invalid_key`·`invalid_element`·`unrecognized_keys`는 `INVALID`로 |
| `z.iso.time({ precision: -1 })` (🔎 사전 확인) | 같은 tarball `v4/core/regexes.js` `timeSource` | `precision === -1`이면 `HH:mm`만 허용(초 없음) → 00-common 10장 TIME 형식 그대로 사용 가능. B1 단위 테스트로 고정 |
| Zod의 Standard Schema `validate`가 입력값을 넘기는지 | `v4/core/schemas.js` `standardProps`, `util.js` `finalizeIssue` | `~standard.validate(value)`는 **옵션을 받지 않고**, 확정된 issue에서 `input`을 **제거**한다(`reportInput`일 때만 포함). → 좋은 점: 에러 응답·로그에 입력값이 섞이지 않음. 영향: 5.4의 `REQUIRED`("입력이 undefined/null/빈 문자열") 판정을 issue만으로 할 수 없다 → **검증 파이프가 원본 값을 issue `path`로 찾아 판정**(B3, 4.3) |
| Nest CSRF 거부 예외 구분 (🔎 사전 확인) | `@nestjs/core/security/cross-origin-protection.js` | 거부 시 `new ForbiddenException(DENIED_MESSAGES[reason])` — 전용 클래스는 없고 **메시지 2종**(`Cross-origin request detected from Sec-Fetch-Site header`, `Cross-origin request detected, and/or browser is out of date: …`)으로만 구분 가능. 보안 훅은 거부를 "exception layer"로 넘긴다고 주석에 있음 → 전역 필터 적용 여부는 B4 e2e로 실측. 구분 방식은 ❓Q4 |
| 응답 직렬화 실패 | `standard-schema-serializer.interceptor.js` | `throw new Error('Serialization failed: ' + issue 메시지들)` — 일반 `Error`라 500. 메시지에 입력값은 없음(위 `input` 제거) |
| 검증 파이프의 schema 메타데이터 | `route-params.decorator.js` | `@Body({ schema })` 등은 `ROUTE_ARGS_METADATA`에 `schema`를 저장 → "schema 없는 파라미터" 검사 테스트 가능(B5) |
| `@nestjs/throttler` 6.8.0 | `npm view`, tarball | peer `@nestjs/common`·`core` `^12` 포함, engines Node `>=24` 포함. **CJS**(`type` 없음, `__exportStar` 재내보내기 → Node ESM의 CJS named import 감지 대상, 🔎 B4에서 import 실측). 이름 있는 throttler는 헤더가 `Retry-After-<이름>`으로 붙는다 → 표준 `Retry-After`를 위해 `setHeaders: false` + 직접 설정(4.4) |
| `@nestjs/config` 12.1.1 | `npm view` | ESM, peer Nest 12 OK, 의존성 `dotenv`·`dotenv-expand`·`es-toolkit`·`@standard-schema/spec` → ❓Q1 |
| `@standard-schema/spec` | `node_modules` | 1.1.0이 이미 설치(Nest 의존성) — 따로 설치 불필요 |
| UUID v7 | Node 24.23 `crypto.randomUUIDv7` 존재. 2차 자료상 **24.16.0에서 추가**(공식 문서 `added:` 미확인) | 루트 engines `>=24.11`이라 24.11~24.15에서는 없음 → ❓Q5 |
| pnpm catalog | pnpm 10.34.9 | `pnpm-workspace.yaml`의 `catalog:` 지원(9.5+) |

---

## 2. 범위

### 2.1 0-5에 넣는 것 (모두 승인된 00-common·DBA 제안서·QA 이월 항목 범위 안)

| # | 항목 | 근거 | PR |
|---|---|---|---|
| 1 | pnpm catalog `zod: 4.6.7`, shared `dependencies.zod: catalog:`, `"sideEffects": false` | 00-common 11.2, Q7 | B1 |
| 2 | shared `domain/` ENUM 6개: `UserStatus`, `AcademyStatus`, `MemberStatus`, `AuthProduct`, `RefreshTransport`, `SessionRevokeReason` (값·순서는 DBA 8장 그대로, zod import 금지) | DBA 12.1-1 | B1 |
| 3 | shared `api/common/`: `ErrorCode`(5.3 공통 코드 전부)·`FieldErrorCode`(5.4)·`ApiErrorBody`(+스키마)·`PageQuery`/`CursorQuery`·`Page<T>`/`CursorPage<T>` 스키마 팩토리·`IsoDateTime`/`IsoDate`/`IsoTime`·`IdParam`·`SessionState` | 00-common 5·9·10·12장 | B1 |
| 4 | shared `validation/` 정규화 헬퍼 중 **정규화 규칙만**: `loginId`(trim+소문자), `email`(trim+소문자), `phone`(숫자만), 코드류(trim+대문자) — 형식 규칙(길이·허용 문자·문구)은 1-1·1-4 명세에서 확정 | DBA 12.1-2 | ❓Q6 (B1 또는 1-1) |
| 5 | Q-9 연결 훅 `SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci, time_zone = ?` + 테스트 | DBA 10.1, 12.1-3 | B2 |
| 6 | Q-7 풀 `queueLimit`·`connectTimeout`·`idleTimeout`·`enableKeepAlive`, 기동 시 `SELECT 1` | QA Q-7, orm.md C2-2 | B2 |
| 7 | M1 `env.ts`에 `MissingDatabaseConfigError` + `env.spec.ts` (DBA의 `drizzle.config.ts` 수정과 같은 PR) | DBA 10.2, 12.1-4 | B2 |
| 8 | N5 env 로드 순서: `main.ts` 첫 import를 부수효과 모듈(`load-env.ts`)로 | QA N5 | B2 |
| 9 | `/api/v1` 접두사(`/health` 제외) | 00-common 2.1 | B3 |
| 10 | 요청 컨텍스트(AsyncLocalStorage): `requestId`·`userId`·`academyId` 자리, 응답 헤더 `X-Request-Id`, 접근 로그 1줄, `LOG_FORMAT=json` | 00-common 15장 | B3 |
| 11 | 전역 예외 필터: 평면 에러 본문, 상태 매핑, 5xx만 error 로그, **Q-1 DB 오류 정리**, 라우트 없음·JSON 파싱·본문 크기 | 00-common 5·15장, QA Q-1 | B3 |
| 12 | `AppException(code, { fieldErrors?, details? })` — 서비스가 던지는 유일한 업무 예외 | 00-common 5.1 | B3 |
| 13 | 전역 `StandardSchemaValidationPipe` + `exceptionFactory`(issue → `fieldErrors`) | 00-common 11.3 | B3 |
| 14 | 전역 `StandardSchemaSerializerInterceptor` | 00-common 11.5 | B3 |
| 15 | `/api` 응답 `Cache-Control: no-store` | 00-common 4장 | B3 |
| 16 | `app.useSecurityHeaders()`, CORS(허용 헤더 `Authorization, Content-Type, Idempotency-Key`, 노출 `X-Request-Id, Retry-After`), `app.enableCsrfProtection({ trustedOrigins: CORS_ORIGINS })`, 상태 변경 요청 JSON 전용 | 00-common 7.7~7.9 | B4 |
| 17 | throttler 기반: 모듈(메모리 저장소) + 429 `RATE_LIMITED` + 표준 `Retry-After`. **경로별 수치는 1-1에서 적용** | 00-common 14장 | B4 |
| 18 | 앱 설정 검증(기동 시 1회, 실패하면 기동 중단) + `.env.example` 갱신 | 00-common 16장, orm.md C2-4 | B4 (❓Q1) |
| 19 | turbo `test:e2e`, 단위 테스트 DB 차단, lint 범위, schema 누락 검사, 코딩 규칙 문서(`docs/backend/conventions.md`) | orm.md C2-5·C2-6, QA Q-12·Q-14 | B5 |
| 20 | 🔎 6건 실측(9장) | 00-common 18.1 | B1·B3·B4 |

### 2.2 0-5에 넣지 않는 것

| 항목 | 넘기는 곳 | 이유 |
|---|---|---|
| `/auth/*` 엔드포인트, `SessionResponse` 필드, 로그인 요청 스키마 | 1-1 | 00-common 7.3 "세부는 1-1" |
| JWT·비밀번호 해시 라이브러리 선정(`decisions/auth.md`), `@nestjs/authentication` 사용자 정의 클레임 확인(🔎 1건) | 1-1 | Q12 이월 |
| `AuthGuard`·`AcademyGuard`·`AdminGuard` 검증 로직, `@CurrentAuth()`·`@Public()`·`@AcademyRoles()` | 1-1 | 테이블(`auth_session` 등)·토큰 형식이 1-1 마이그레이션 ①과 함께 생김. 0-5는 요청 컨텍스트에 자리만 둔다 |
| 경로별 레이트 리밋 수치(로그인 실패 per loginId 등) | 1-1·1-4·1-6 | 해당 경로가 없음. 참고: "아이디별 **실패** 횟수" 제한은 throttler의 요청 수 제한과 성격이 달라 1-1에서 `ThrottlerStorage` 직접 사용 등을 설계해야 함 |
| 나머지 ENUM 6개(`AcademyReviewAction`, `GuardianConsentStatus`, `EmailTokenPurpose`, `DevicePlatform`, …) | 해당 마이그레이션 전 | DBA 8장 "① 전에 6개, 나머지는 해당 마이그레이션 전에" |
| 시드 스크립트 `db:seed` | 마이그레이션 ① + 1-1 해시 함수 이후 | DBA 10.3 (스크립트 줄은 backend `package.json`, 시드 코드는 DBA 소유) |
| 정리 배치(7.2), 멱등 키(13장), `trust proxy` | 1-1 이후 / Phase 5 / 실서버 | |
| `/health`에 DB 확인 포함 | ❓Q3 | |

---

## 3. 설치 패키지

| 패키지 | 버전 | 넣는 곳 | 형식·호환 확인 | 이유 |
|---|---|---|---|---|
| `zod` | **4.6.7** (catalog 고정, `catalog:`로 참조) | `packages/shared` `dependencies`, `apps/api` `dependencies`(AppConfig 스키마·테스트 컨트롤러 스키마에서 직접 import — shared 경유 사본과 같은 catalog 버전) | ESM(`type: module`, CJS 빌드 동봉), 런타임 의존성 0 | 00-common Q7. web·mobile-web은 frontend가 같은 `catalog:`로 추가 |
| `@nestjs/throttler` | **^6.8.0** (현재 6.8.0) | `apps/api` `dependencies` | peer Nest `^12`, engines `>=24`, CJS(ESM에서 named import 🔎) | 00-common Q11 |
| `vitest` | `^4.1.2` (설치본 4.1.12, api와 동일 범위) | `packages/shared` `devDependencies` + `test` 스크립트 | hoisted라 api와 같은 사본 | shared 스키마 단위 테스트(B1). frontend-stack Q3 "4.1.x 통일"과 일치 |

설치하지 **않는** 것과 대체:

| 후보 | 대체 | 근거 |
|---|---|---|
| `helmet` | `app.useSecurityHeaders()` | Nest 12 내장(helmet 8 기본값) |
| `cookie-parser` | Nest 12 내장 `@Cookies`·`setCookie` | 00-common 1장 (쿠키는 1-1에서 사용) |
| `class-validator`·`class-transformer` | Zod + `StandardSchemaValidationPipe` | Q7 |
| `uuid` | `node:crypto` `randomUUID`(v4) 또는 `randomUUIDv7` | ❓Q5 |
| `nestjs-pino`·`pino` | `ConsoleLogger({ json })` | 00-common 15.2 "새 의존성 넣지 않음" |
| `@nestjs/terminus` | 기동 시 `SELECT 1` (+ ❓Q3) | 의존성 대비 이득 작음 |
| `@nestjs/config` | ❓Q1 (추천: 넣지 않음) | |
| `jose`·`@nestjs/jwt`·`@nestjs/authentication` | 1-1 | Q12 |

- 버전 표기: zod는 Q7대로 catalog 한 곳에 **정확한 버전**, 나머지는 기존 `@nestjs/*` 관례(`^`)를 따른다. 실제 해석 버전은 `pnpm-lock.yaml`로 고정된다.
- 설치 후 확인: `pnpm why zod`로 사본 1개(🔎), `pnpm --filter @academy/api exec node -e "import('@nestjs/throttler').then(m => console.log(typeof m.ThrottlerGuard))"`(🔎 CJS named export).

---

## 4. 파일 구조 · 설계 세부

### 4.1 `packages/shared` (B1)

```
packages/shared/
  package.json        + "sideEffects": false, dependencies.zod "catalog:", exports "./domain"(❓Q2), test 스크립트
  vitest.config.ts    (신규)
  src/
    index.ts          domain + api/common (+ validation) 재내보내기
    domain/
      index.ts        (신규) domain만 모은 진입점 — zod 없음
      role.ts         (기존)
      attendance.ts   (기존)
      account.ts      (신규) UserStatus, AuthProduct, RefreshTransport, SessionRevokeReason
      academy.ts      (신규) AcademyStatus, MemberStatus
    api/common/
      error-codes.ts  ErrorCode(5.3 전부 — 기본 message는 넣지 않음, 서버 소유), FieldErrorCode(5.4)
      error.ts        ApiErrorBodySchema, ApiErrorBody, FieldError
      pagination.ts   PageQuerySchema(page≥1 기본1, size 1~100 기본20), CursorQuerySchema, pageSchema(item), cursorPageSchema(item), listSchema(item)
      datetime.ts     IsoDateTimeResponse(z.iso.datetime()), IsoDateTimeRequest(offset: true), IsoDate, IsoTime(precision: -1)
      params.ts       IdParamSchema(z.coerce.number().int().positive())
      session.ts      SessionState (7.6 표의 8개 값) — SessionResponse는 1-1
      index.ts
    validation/       (❓Q6) normalize.ts — loginId·email·phone·code 정규화 전처리
```

- 상수 형식은 기존 `MemberRole`과 같게 `as const` 객체 + 같은 이름의 타입. Zod 쪽은 `z.enum(Object.values(X))`를 쓰되 **`domain/`에서는 만들지 않는다**(zod import 금지 — drizzle-kit이 CJS로 require, 00-common 11.2·DBA 8장).
- `z.config()`(전역 로캘)는 shared에서 호출하지 않는다(11.2). 필드 문구는 각 스키마의 `error` 파라미터.
- `ErrorCode`의 기본 message는 api 쪽 표(`apps/api/src/common/errors/error-messages.ts`)에 둔다. 프론트 문구는 frontend 소유(Q6).

### 4.2 `apps/api` (B2~B5)

```
apps/api/src/
  main.ts                  첫 줄 `import './load-env.js'` → bootstrap에서 loadAppConfig() → configureApp(app, { corsOrigins })
  load-env.ts              (신규, N5) loadLocalEnv() 호출만
  app.setup.ts             (신규) configureApp(app, config): 접두사·CORS·CSRF·보안 헤더·필터·파이프·인터셉터 — e2e가 같은 함수를 호출해 운영과 같은 구성으로 테스트
  app.module.ts            + CommonModule, ThrottlerModule, 요청 컨텍스트 미들웨어 등록
  config/
    app-config.ts          (신규) Zod 스키마로 env 파싱 → AppConfig (CORS_ORIGINS, PORT, LOG_FORMAT, NODE_ENV) — Q1.
                           DI 등록은 1-1에서 첫 소비자(JWT 비밀키 등)가 생길 때 한다. 그때까지 main.ts만 쓰고 nodeEnv는 검증(+production CORS 필수 판정)만 (편차 ④, 사용자 결정 2026-12-03)
    app-config.spec.ts
  common/
    request-context/
      request-context.ts         AsyncLocalStorage<{ requestId, userId|null, academyId|null, startedAt }>
      request-context.middleware.ts  요청 ID 생성·헤더 설정·als.run·접근 로그(res 'finish')
      *.spec.ts
    logging/
      app-logger.ts              ConsoleLogger 확장: 줄마다 requestId 포함, LOG_FORMAT=json이면 json: true
      sanitize-error.ts          로그용 오류 요약(Q-1): DB 오류는 {name, errno, code, sqlState}만
      *.spec.ts
    errors/
      app-exception.ts           AppException(code, { status?, fieldErrors?, details? }) — status는 ErrorCode 표에서
      error-messages.ts          ErrorCode → { status, message } (00-common 5.3)
      all-exceptions.filter.ts   전역 필터 (4.3)
      db-error.ts                getDbErrno 재사용 + 연결 오류 판별(503)
      *.spec.ts
    validation/
      validation.pipe.ts         StandardSchemaValidationPipe 확장 — REQUIRED 판정용 원본 값 조회(4.3)
      issue-to-field-error.ts    Zod issue → { field, code, message }
      *.spec.ts
    http/
      no-store.middleware.ts     /api/* Cache-Control: no-store
      json-only.middleware.ts    POST/PUT/PATCH/DELETE + 본문 있음 + Content-Type ≠ application/json → 400 BAD_REQUEST (❓Q7)
    throttling/
      app-throttler.ts           AppThrottlerGuard(ThrottlerGuard 확장: 표준 Retry-After 헤더 + AppException(RATE_LIMITED)) + 모듈 옵션(수치 없는 default throttler)
      *.spec.ts
  db/
    env.ts                 + MissingDatabaseConfigError (M1) — 이름·경로 계약 유지, Node 내장만
    database.ts            applySessionTimeZone → applySessionSettings (Q-9), 풀 옵션(Q-7)
    db.module.ts           + 기동 시 SELECT 1 (onApplicationBootstrap 또는 factory 안)
apps/api/test/
  setup/unit-env.ts        (신규, Q-12) 단위 테스트에서 DATABASE_URL을 접속 불가 값으로 고정
  support/test-app.ts      (신규) createTestApp(): AppModule + configureApp + 테스트 전용 컨트롤러 주입
  common-infra.e2e-spec.ts (신규) 4.5 e2e 목록
  db.e2e-spec.ts           + @@collation_connection 확인, 1062 회귀
```

### 4.3 전역 예외 필터 · 검증 파이프 (B3)

| 들어온 예외 | 응답 | 로그 |
|---|---|---|
| `AppException` | 그 code의 status·message, `fieldErrors`·`details`(있을 때) | 4xx 없음 / 5xx error |
| 검증 실패(파이프의 exceptionFactory가 만든 `AppException(VALIDATION_FAILED)`) | 400 + `fieldErrors` | 없음 |
| Nest `NotFoundException`(라우트 없음 포함) | 404 `NOT_FOUND` | 없음 |
| CSRF 거부 `ForbiddenException`(메시지 2종) | 403 `CSRF_REJECTED` 또는 `FORBIDDEN` (❓Q4) | 없음 |
| 그 밖 `ForbiddenException` | 403 `FORBIDDEN` | 없음 |
| `ThrottlerException` | 429 `RATE_LIMITED` (`Retry-After`는 가드가 설정) | 없음 |
| body-parser JSON 파싱 오류(`type: 'entity.parse.failed'`) | 400 `BAD_REQUEST` | 없음 — 🔎 Express 5 body-parser 오류가 Nest 필터까지 오는지 실측, 안 오면 Express 오류 미들웨어로 같은 본문 |
| 본문 크기 초과(`entity.too.large`) | 413 `PAYLOAD_TOO_LARGE` | 없음 |
| 그 밖 `HttpException` 4xx | status별 공통 코드(400 `BAD_REQUEST`, 401 `AUTH_REQUIRED`, 409 `STATE_CONFLICT` …) | 없음 |
| DB 연결 오류(`ECONNREFUSED`·`ETIMEDOUT`·`PROTOCOL_CONNECTION_LOST`·풀 대기열 초과·errno 1040 등) | 503 `SERVICE_UNAVAILABLE` | error: `{name, errno, code}`만 |
| `DrizzleQueryError`·mysql2 오류(1062·4025 등 서비스가 처리하지 않은 것) | 500 `INTERNAL_ERROR` | error: `{name, errno, code, sqlState}`만 — **`message`·`stack`·`params`·`sql`·`sqlMessage`·`cause.message` 금지** |
| 응답 직렬화 실패·그 밖 | 500 `INTERNAL_ERROR` | error: 이름 + 스택(우리 코드 메시지에는 입력값을 넣지 않는 규칙 전제). 원인 체인(`cause`)에 DB 오류가 있으면 DB 규칙 적용 |

- 본문은 항상 `{ status, code, message, requestId[, fieldErrors][, details] }`. 5xx `message`는 고정 문구.
- **필드 코드 변환**(00-common 5.4): 파이프가 검증 전 원본 값을 들고 있다가, issue의 `path`로 원본에서 값을 찾아 `undefined`·`null`·`''`(trim 전 공백 포함 여부는 스키마 기준)이면 `REQUIRED`. 나머지는 issue `code` + `origin`(문자열·배열 → `TOO_SHORT/LONG`, 숫자·날짜 → `OUT_OF_RANGE`)로. Standard Schema issue 타입에는 `code`가 없으므로 Zod issue인지 확인 후 사용, 아니면 `INVALID`.
- `field`는 `path.join('.')`. `@Query`·`@Param` 오류도 같은 형식(필드 이름 = 쿼리 키·경로 변수).
- 접근 로그·에러 로그 모두 requestId 포함. 4xx는 접근 로그 1줄만.

### 4.4 보안 · throttler (B4)

- 등록 순서(`configureApp`): `useSecurityHeaders()` → `enableCsrfProtection({ trustedOrigins })` → `enableCors(...)` → `setGlobalPrefix('api/v1', { exclude: ['health'] })` → 필터·파이프·인터셉터. Nest 문서상 보안 훅은 처음 호출된 위치에 등록되므로, 요청 ID 미들웨어보다 먼저 거부되는 요청에도 `X-Request-Id`가 붙는지 🔎 실측(안 붙으면 필터에서 생성).
- `trustedOrigins`·CORS `origin` = `CORS_ORIGINS` 같은 목록(00-common 7.7·7.8). 시작 시 목록 형식 검증(경로·와일드카드 있으면 기동 실패 — Nest도 검사함).
- throttler: **수치 없는 `default` throttler 하나**를 등록(`setHeaders: false`), **전역 가드 없음**(00-common 14장 "전역 기본 제한 두지 않음"). `AppThrottlerGuard`가 `throwThrottlingException`에서 `Retry-After: <초>`를 직접 설정하고 `AppException(RATE_LIMITED)`. 1-1부터 경로에 `@UseGuards(AppThrottlerGuard)` + **`@Throttle({ default: { limit, ttl } })` 필수** — 빠뜨리면 그 경로 요청이 500(조용히 제한 없음이 되지 않게). 처음 계획의 `throttlers: []`는 throttler 6.8.0이 모듈에 등록된 이름에만 `@Throttle` 값을 적용해 경로 제한이 동작하지 않으므로 바꿨다(편차 ①, 사용자 승인 2026-12-03).
- `CORS_ORIGINS`: AppConfig가 검증·정규화(http(s)만, 경로·쿼리·#·`@`·포트 0 거부, 중복 제거), 비면 development·test는 localhost 5173·5174, **production은 기동 실패**. `configureApp`은 받은 목록을 다시 검증·정규화해 CORS·CSRF에 같은 목록을 넘긴다(B4 리뷰 agy #1·#3·#4).
- B4 계획 편차 사용자 결정(2026-12-03): ① 수치 없는 default throttler — 승인 / ② `resolveLogFormat` 삭제·잘못된 `LOG_FORMAT` 기동 실패 — 유지 / ③ `CORS_ORIGINS` 스킴 http·https만 — 유지 / ④ `AppConfig` DI는 1-1 첫 소비자 때 등록, `nodeEnv`는 그때까지 검증만 / ⑤ `configureApp`의 `{ corsOrigins }` 필수 — 유지
- `.env.example` 추가: `LOG_FORMAT`(text|json), CORS 주석에 "CSRF 신뢰 목록 겸용, 실기기 LAN IP 출처 추가" — frontend의 Vite 프록시 결정(00-common 17.1-8)에 따라 문구 조정.

### 4.5 테스트 계획

**단위 (`pnpm test`, DB 없음)**

| 대상 | 핵심 케이스 |
|---|---|
| shared 스키마 | page/size 기본값·경계(0, 101 → 실패), cursor 빈 값, `IsoDateTimeRequest` 오프셋 없음 실패·`+09:00` 허용, `IsoTime` `19:00` 성공·`19:00:00` 실패, `IdParam` `"0"`·`"-1"`·`"1.5"`·`"abc"` 실패, ENUM 값·순서 스냅샷(DDL 순서 보호) |
| `issue-to-field-error` | Zod 4.6 issue 코드별 변환(5.4 표 전부), 중첩·배열 경로 `children.1.name`, 누락/null/빈 문자열 → `REQUIRED`, 응답에 입력값 없음 |
| `AllExceptionsFilter` | 각 예외 → 본문·status·헤더, `requestId` 포함, **가짜 `DrizzleQueryError`(params에 이메일·전화번호) → 응답·로그 어디에도 값·SQL 없음**, 1062·4025 → 500, 연결 오류 → 503, CSRF 메시지 → Q4 결정 코드 |
| `sanitize-error` | `cause` 체인, mysql2 `sqlMessage`, `stack` 첫 줄 제외 |
| 요청 컨텍스트 | 요청마다 다른 ID, 클라이언트 `X-Request-Id` 무시, 비동기 경계 넘어서 유지 |
| `AppThrottlerGuard` | 차단 시 `Retry-After` 정수 초, 코드 `RATE_LIMITED` |
| `app-config` | 빈 문자열 = 미설정, CORS 목록 파싱, 잘못된 값 → 기동 실패 메시지(값 자체는 출력 안 함) |
| `env.ts` (M1) | 접속 정보 없음 → `MissingDatabaseConfigError`(`code = DB_CONFIG_MISSING`), 잘못된 `DB_NAME` → 다른 `Error` |
| `database.ts` (Q-9) | SET 문·파라미터, 실패 시 destroy + errno만 로그(기존 테스트 확장) |
| schema 누락 검사 (B5) | 앱의 모든 컨트롤러 메서드에서 `@Body`·`@Query`·`@Param` 메타데이터에 `schema` 존재 — 없으면 실패. 의도적 예외는 허용 목록 |
| `@Throttle` 메타데이터 검사 (B5, QA B4 Y3) | `AppThrottlerGuard`가 붙은 모든 컨트롤러 메서드에 `THROTTLER:LIMITdefault`·`THROTTLER:TTLdefault` 존재 — 없으면 실패 |
| `AppLogger` 중첩 Error (B5, agy B4 #2) | params·plain object·배열 안의 Error도 요약(값·SQL·stack 없음), 순환 참조 안전, `params.error`와 메시지의 Error 요약이 함께 남음 |

**e2e (`pnpm --filter @academy/api test:e2e`, `academy_test`)** — 테스트 전용 컨트롤러를 `createTestApp()`으로 주입(운영 `AppModule`에는 넣지 않음)

| 케이스 | 확인 |
|---|---|
| **1062 회귀 (Q-1)** | 임시 테이블(기존 probe 접두사 규칙 재사용, try/finally로 DROP)에 UNIQUE 중복 INSERT를 처리 없이 던짐 → 500 `INTERNAL_ERROR`, 응답 본문과 **캡처한 로그 전체**에 넣은 값(예: `dup-<랜덤>@example.com`)·SQL·`Duplicate entry` 문자열 없음 |
| 연결 콜레이션 (Q-9) | `SELECT @@collation_connection, @@time_zone` → `utf8mb4_uca1400_ai_ci`, `+00:00` |
| 기동 확인 (Q-7) | 잘못된 포트로 앱 생성 → `init()` 실패(fail fast) |
| 접두사 | `/health` 200, `/api/v1/health` 404 `NOT_FOUND`, 없는 경로 404 평면 형식 |
| 검증 | 테스트 컨트롤러 `POST /api/v1/__test/echo` 필수 누락·형식 오류 → 400 + `fieldErrors`, 모르는 필드 strip |
| 직렬화 | 응답 스키마에 없는 필드(`passwordHash`) 제거, 스키마 불일치 → 500 |
| 보안 | 보안 헤더 존재·`X-Powered-By` 없음, `Cache-Control: no-store`, CORS 허용 출처/비허용 출처, CSRF: `Sec-Fetch-Site: same-site` + 신뢰 출처 → 통과 / 비신뢰 출처 → 403 코드, `Content-Type: text/plain` POST → 400 |
| JSON 파싱·크기 | 깨진 JSON → 400 `BAD_REQUEST`, 100kb 초과 → 413 |
| throttler | 테스트 컨트롤러에 limit 2 → 3번째 429 + `Retry-After` |
| 요청 ID | 모든 응답(에러·CSRF 거부 포함)에 `X-Request-Id`, 에러 본문 `requestId`와 같음 |

- e2e에서 앱을 여러 번 만들고 닫으므로 기존 규칙(정리는 try/finally, `app.close()` 보장) 유지.

---

## 5. 작업 순서 (작은 PR 단위)

| 순서 | PR(브랜치 예) | 변경 파일 | 선행 | 완료 기준 |
|---|---|---|---|---|
| 1 | **B1** `feat/shared-common` | `pnpm-workspace.yaml`(catalog — ❓Q8), `packages/shared/**`, `pnpm-lock.yaml` | ② 계획 승인 | `pnpm typecheck && pnpm lint && pnpm test` + `pnpm why zod` 1개 + shared 빌드 산출물에 domain 진입점이 zod를 import하지 않음(`dist/domain/*.js` grep). **DBA가 ENUM 6개 검토** |
| 2 | **B2** `feat/api-db-infra` | `apps/api/src/db/{env,database,db.module}.ts`(+spec), `src/load-env.ts`, `main.ts`, `test/db.e2e-spec.ts` + **DBA: `drizzle.config.ts`** | B1과 병행 가능 | 위 + `test:e2e` 통과, DBA가 M1 확인(10.2 4단계) |
| 3 | **B3** `feat/api-http-infra` | `apps/api/src/common/{request-context,logging,errors,validation,http}/**`, `app.setup.ts`, `app.module.ts`, `test/support/**`, `test/common-infra.e2e-spec.ts` | B1(ErrorCode) | 위 + 1062 회귀 통과. **QA Q-1 재검사 대상** |
| 4 | **B4** `feat/api-security-infra` | `apps/api/package.json`(throttler, zod), `src/common/throttling/**`, `src/config/**`, `app.setup.ts`, `.env.example` | B3 | 위 + CSRF·CORS·429 e2e |
| 5 | **B5** `chore/api-test-rules` | `turbo.json`·루트 `package.json`(`test:e2e` — ❓Q8), `apps/api/package.json`(lint 범위), `vitest.config.ts`(unit-env), schema 검사 spec, `docs/backend/conventions.md` + (B4 리뷰 이월) **`AppLogger` 중첩 Error 재귀 정리**(agy B4 #2: params·plain object·배열 안의 Error를 깊이 제한·순환 가드로 `summarizeErrorForLog` 치환, `params.error`가 앞의 오류 요약을 덮어쓰지 않게) · **`@Throttle` 메타데이터 검사**(QA B4 Y3: `AppThrottlerGuard`가 붙은 모든 컨트롤러 메서드에 `default` limit·ttl 메타데이터 존재 — schema 누락 검사와 같은 방식) | B3 | 위 + `pnpm test`가 DB 없이 통과(Docker 꺼진 상태에서 확인) |

- B1은 하루 안에 끝낼 수 있는 크기로 가장 먼저 올린다(frontend 차단 해소 — 8장).
- 각 PR 뒤 QA 코드 검사 → tester 실행 테스트(CLAUDE.md 흐름). 재검사 대상: Q-1(B3), N5·Q-7·M1(B2), Q-12(B5).
- PR을 하나로 묶기 원하면 B3+B4를 합칠 수 있다(❓Q9).

---

## 6. 검증 방법

1. 각 PR: `pnpm typecheck && pnpm lint && pnpm test` (루트, turbo — shared 빌드 선행).
2. DB가 닿는 PR(B2·B3·B4): `docker compose up -d` 후 `pnpm --filter @academy/api test:e2e`.
3. 수동 확인(B4 후, tester 시나리오 초안 제공):
   - `pnpm --filter @academy/api dev` → `curl -i localhost:3000/health`, `curl -i localhost:3000/api/v1/nope`(404 평면 형식·`X-Request-Id`), `curl -i -X POST -H 'Content-Type: application/json' -d '{bad' localhost:3000/api/v1/nope`.
   - 접속 정보를 틀리게 해 기동 → 즉시 실패하고 로그에 비밀번호·URL 없음.
   - `LOG_FORMAT=json`으로 기동 → 접근 로그 JSON 1줄에 쿼리 문자열 없음.
4. 로그 검사: 1062 회귀 e2e가 로거를 가로채 전체 출력 문자열을 검사(사람 눈 확인에 의존하지 않음).
5. 🔎 실측 결과는 9장 표를 갱신하고 00-common 18.1에서 지울 항목을 PM에게 보고(문서 상태 변경은 PM).

---

## 7. DBA와 겹치는 것

| 항목 | 소유 | 계획 |
|---|---|---|
| M1 `drizzle.config.ts` catch 수정 | **DBA** | backend가 B2에서 `MissingDatabaseConfigError`(`name`·`code = 'DB_CONFIG_MISSING'`)를 export → DBA가 같은 PR에서 `drizzle.config.ts`를 `code` 비교로 수정(`instanceof`는 tsx CJS 로더 이중 로드 대비 보조). DBA 10.2는 "① 마이그레이션과 같은 PR 추천"이었으나 env.ts 쪽이 0-5 범위라 **B2에서 함께 하는 것을 제안**(❓Q10) |
| shared `domain/` ENUM 6개 | backend 작성, **DBA 검토** | B1. 값·순서는 DBA 8장 그대로. 스키마 TS는 `@academy/shared/domain`(❓Q2)에서 import하도록 DBA에 안내 |
| Q-9 연결 훅 | backend | DBA 실측 SQL 그대로 사용, e2e로 `@@collation_connection` 확인 |
| `drizzle.config.ts`·`vitest.config*.ts` lint 범위 (Q-14) | lint 스크립트는 backend, `drizzle.config.ts` 내용은 DBA | B5에서 `oxlint`에 `vitest.config*.ts` 추가. `drizzle.config.ts`도 넣을지 DBA 동의 필요(lint 지적이 나오면 수정은 DBA) |
| 1062 회귀 테스트의 임시 테이블 | backend(test) | 업무 테이블 없음 → 기존 probe 테이블 접두사 규칙(`test/setup/test-database-url.ts`)을 재사용해 만들고 지움. globalSetup의 남은 probe 정리 대상에 자동 포함. DBA 규칙(앱 계정 DDL 권한 의존)은 로컬 한정으로 이미 수용됨 |
| 시드 `db:seed` | 코드 DBA, 스크립트 줄 backend | 0-5 아님(① + 1-1 해시 함수 이후). 그때 `package.json` 스크립트 협의 |
| e2e TRUNCATE 격리(orm.md C2-6) | backend(테스트) · DBA(테이블 목록) | 0-5에는 업무 테이블이 없어 보류, ① 적용 PR에서 결정 |

---

## 8. frontend가 쓸 shared 타입 — 제공 시점

| 제공물 | PR | frontend 사용처 |
|---|---|---|
| `ErrorCode`, `FieldErrorCode`, `ApiErrorBody`(+`ApiErrorBodySchema`) | B1 | fetch 래퍼의 오류 객체, MSW 에러 핸들러, `code` 분기(6장 표) |
| `PageQuerySchema`·`CursorQuerySchema`, `pageSchema(item)`·`cursorPageSchema(item)`, `Page<T>`·`CursorPage<T>` | B1 | 라우터 `validateSearch`, 표·무한 스크롤 |
| `IsoDateTime*`·`IsoDate`·`IsoTime` | B1 | 폼 검증, MSW 응답 |
| `SessionState` | B1 | 전체 화면 분기(L-S5·L-S6·L-S9) |
| 도메인 ENUM(`UserStatus`·`AcademyStatus`·`MemberStatus`·`AuthProduct`·`RefreshTransport`) | B1 | `packages/ui`의 라벨·색 `Record<…>` |
| `SessionResponse`, 로그인·재발급·전환 요청/응답 스키마 | **1-1** (01-auth 명세 승인 후) | — |

- **시점**: B1은 ② 계획 승인 직후 첫 PR로 올린다. 병합되면 frontend는 `@academy/shared`에서 바로 import한다.
- **그 전까지 병행 방법**: frontend는 00-common 4·5·9장 예시(본 문서 4.1 목록과 같은 이름)로 MSW 핸들러와 로컬 임시 타입을 만들고, B1 병합 후 import만 바꾼다. 이름을 미리 맞추기 위해 4.1의 export 이름을 확정안으로 본다(변경 시 PM 경유 통지).
- `SessionResponse`가 필요한 화면(앱 시작·전체 화면 분기)은 00-common 7.6 예시 JSON으로 MSW를 만들되, 필드 확정은 1-1(00-common 18.1).
- frontend에 받아야 할 것: ① Vite 프록시 사용 여부(→ `.env.example` CORS 문구, 00-common 17.1-8), ② zod를 web·mobile-web에 `catalog:`로 추가하는 시점(B1의 catalog가 먼저 main에 있어야 함), ③ 웹뷰 Web Locks 지원 실측 결과(🔎, frontend 담당).

---

## 9. 🔎 확인 필요 6건 처리 (00-common 18.1)

| # | 항목 | 담당 | 처리 | 상태 |
|---|---|---|---|---|
| 1 | Safari `http://localhost` Secure 쿠키 수용 | backend 준비 + 사용자 확인 | ~~B4에 테스트 전용 쿠키 경로~~ → Q11 결정(B): 1-1 로그인 구현 후 실제 쿠키로 tester 시나리오 → 사용자가 Safari에서 확인(자동화 불가). 결과가 "거부"면 1-1에서 `AUTH_COOKIE_SECURE=false` 개발 예외 사용 | **1-1로 이월 (Q11 결정 2026-12-02)** |
| 2 | 웹뷰 Web Locks API | **frontend** | 0-5 frontend 계획에서 실측 | backend 해당 없음 |
| 3 | Zod 4.6 issue 코드·`z.iso.time({ precision: -1 })` | backend | ✔ tarball로 사전 확인(1장). B1 단위 테스트로 고정 | B1에서 종결 |
| 4 | Nest CSRF 거부 예외 구분 | backend | ✔ 정적 확인: 메시지로만 구분 가능(1장). B4 e2e로 필터 경유 여부 실측 + 메시지 고정 테스트(Nest 업데이트로 문구가 바뀌면 실패해 알림) | **종결 (2026-12-02 B4 실측)**: 보안 훅 거부는 `next(error)`로 전역 필터를 거쳐 403 `CSRF_REJECTED` 평면 본문 + `X-Request-Id`·보안 헤더. 거부 문구 2종 모두 e2e(`test/security.e2e-spec.ts`)로 확인 |
| 5 | `@nestjs/authentication` 사용자 정의 클레임 | backend | **1-1 `decisions/auth.md`** 비교와 함께 (0-5 범위 밖) | 1-1 |
| 6 | hoisted 설치에서 zod 사본 1개 | backend | B1 설치 직후 `pnpm why zod`·`find node_modules -path '*/zod/package.json'`. frontend가 web·mobile-web에 추가한 뒤 한 번 더(그 PR에서 frontend가 확인) | B1에서 1차 |

---

## 10. 사용자 결정 질문

| # | 질문 | 선택지 | 추천 |
|---|---|---|---|
| Q1 | `@nestjs/config` 도입 (memory 미결, orm.md C2-4) | A. 도입하지 않고 `src/config/app-config.ts`에서 Zod로 env를 한 번 파싱해 `AppConfig` 주입 / B. `@nestjs/config` 12.1.1 도입(`validate`에 Zod) | **A** — `.env` 로딩은 이미 `env.ts`(`process.loadEnvFile`, 파일 위치 기준, production 제외)로 해결돼 있고 DBA 계약상 바꿀 수 없다. B는 dotenv 등 의존성 3개와 별도 `.env` 로딩 규칙이 생겨 두 규칙이 겹친다. A는 의존성 없이(zod는 이미 추가) 기동 시 검증·타입을 얻는다 |
| Q2 | shared에 zod 없는 하위 진입점 `@academy/shared/domain` 추가 | A. 추가(스키마 TS·drizzle-kit은 이것만 import) / B. 진입점 하나(`@academy/shared`) 유지 | **A** — 루트 진입점이 `api/common`(zod)을 재내보내므로, 스키마가 루트를 import하면 drizzle-kit(CJS 로더)이 zod까지 로드한다. 00-common 11.2·DBA 8장의 "ENUM 파일은 zod import 금지" 취지를 진입점 단위로 보장. 프론트는 지금처럼 루트 import |
| Q3 | `/health`에 DB 확인 포함 | A. `/health`는 프로세스 생존만(현행), DB는 **기동 시 `SELECT 1`** 로 fail fast / B. `/health`에서 매번 `SELECT 1`, 실패 시 503 | **A** — 로컬 개발만 하는 단계라 오케스트레이터가 없고, 기동 확인만으로 Q-7의 "접속 정보가 틀려도 기동" 문제가 해결된다. 실서버 이전 때 readiness 경로를 따로 검토. (현재 `/health` 응답의 `roles` 필드는 그대로 둔다) |
| Q4 | CSRF 거부의 에러 코드 | A. `CSRF_REJECTED`(403) 신설 — Nest 메시지 문구로 판별, 문구 고정 테스트 / B. `FORBIDDEN`으로 통일 | **A** — 00-common 5.2의 목표안. `FORBIDDEN`이면 프론트가 L-S4(권한 없음)를 보여 원인 파악이 어렵다. 기본 문구 제안 "요청을 처리하지 못했어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.", 프론트 처리 = 동작 실패 배너(전체 화면 아님). 문구 판별이 깨지면 테스트가 실패하고 그때까지는 B로 동작 |
| Q5 | 요청 ID 형식 | A. UUID v4(`crypto.randomUUID`, 모든 Node 24에서 동작) / B. UUID v7(`crypto.randomUUIDv7`, 시간순 정렬) — 루트 engines를 `>=24.16`으로 올려야 함 | **A** — 00-common은 "UUID"만 정했고 정렬이 필요한 곳이 없다. 단 frontend가 jsdom 31 때문에 engines 하한을 24.15로 올리자고 제안 중이므로, PM이 그 결정에서 24.16으로 올린다면 B도 비용이 없다 |
| Q6 | 정규화 헬퍼(`loginId` 소문자 등)를 0-5 B1에 넣을지 | A. B1에 정규화 전처리만 넣음 / B. 1-1·1-4 명세 때 형식 규칙과 함께 | **B** — 정규화만 떼어 두면 형식 규칙(허용 문자·길이·문구)이 정해질 때 다시 손대야 한다. DBA 12.1-2 규칙은 1-1 명세에 그대로 옮긴다 |
| Q7 | 상태 변경 요청의 `Content-Type`이 JSON이 아닐 때 응답 (00-common 7.7-3, 상태 코드 미정) | A. 400 `BAD_REQUEST`(기존 코드) / B. 415 + 새 코드 `UNSUPPORTED_MEDIA_TYPE` | **A** — 승인된 5.2·5.3 범위 안에서 해결, 공통 코드 추가 없음. 대상: POST·PUT·PATCH·DELETE 중 본문이 있는 요청(본문 없는 요청은 허용 — 00-common 3장). 파일 업로드 경로는 해당 명세에서 예외 지정 |
| Q8 | 루트 설정 파일 수정 주체 (`pnpm-workspace.yaml` catalog, `turbo.json`·루트 `package.json`의 `test:e2e`) | A. backend가 B1·B5 PR에서 수정(계획 승인 = 수정 승인) / B. PM이 별도 PR로 | **A** — 변경 내용이 이 계획에 정확히 적혀 있고 해당 PR의 테스트와 함께 움직여야 한다. 단 catalog에는 이번에 `zod`만 넣는다(다른 패키지 catalog화는 범위 밖) |
| Q9 | PR 묶음 | A. 5개(B1~B5) / B. 3개(B1 / B2 / B3+B4+B5) | **A** — QA 재검사 항목(Q-1, M1·Q-7, Q-12)이 PR별로 갈리고 리뷰 단위가 작다. 일정이 급하면 B |
| Q10 | M1 수정 시점 | A. 0-5 B2(env.ts) + DBA `drizzle.config.ts` 같은 PR / B. DBA 제안대로 마이그레이션 ① PR | **A** — env.ts가 0-5에서 바뀌므로(N5와 같은 파일 주변) 한 번에 정리하고, ① PR은 스키마만 남긴다. DBA 동의 필요 |
| Q11 | Safari Secure 쿠키 확인(🔎 1)을 0-5에서 할지 | A. B4에 테스트 전용 쿠키 경로(개발 모드 한정) + 사용자 Safari 확인 / B. 1-1 로그인 구현 후 실제 쿠키로 확인 | **B** — 0-5에 "설계에 없는 경로"를 넣지 않아도 되고, 1-1에서 실제 쿠키로 확인하는 편이 정확하다. 결과가 거부여도 `AUTH_COOKIE_SECURE=false` 개발 예외가 이미 설계에 있어 1-1 일정에 영향이 작다 |


### 10.1 결정 기록 (2026-12-02, 사용자 결정 — ② 계획 승인, 모두 추천안 채택)

| # | 결정 | 날짜 |
|---|---|---|
| Q1 | `@nestjs/config` 도입하지 않음 — `src/config/app-config.ts`에서 Zod로 env 파싱 | 2026-12-02 |
| Q2 | zod 없는 하위 진입점 `@academy/shared/domain` 추가 | 2026-12-02 |
| Q3 | `/health`는 프로세스 생존만, DB는 기동 시 `SELECT 1` | 2026-12-02 |
| Q4 | CSRF 거부 코드 `CSRF_REJECTED`(403) 신설, Nest 메시지 판별 + 문구 고정 테스트 | 2026-12-02 |
| Q5 | 요청 ID = UUID v4(`crypto.randomUUID`). 루트 engines `>=24.11` 유지 | 2026-12-02 |
| Q6 | 정규화 헬퍼는 1-1·1-4 명세 때 형식 규칙과 함께 (B1에 넣지 않음) | 2026-12-02 |
| Q7 | JSON이 아닌 Content-Type의 상태 변경 요청 → 400 `BAD_REQUEST` | 2026-12-02 |
| Q8 | 루트 설정(`pnpm-workspace.yaml` catalog, `turbo.json`·루트 `package.json` `test:e2e`)은 backend가 B1·B5에서 수정 | 2026-12-02 |
| Q9 | PR 5개(B1~B5) | 2026-12-02 |
| Q10 | M1은 0-5 B2에서 DBA `drizzle.config.ts` 수정과 같은 PR | 2026-12-02 |
| Q11 | Safari Secure 쿠키 확인은 1-1에서 실제 쿠키로 | 2026-12-02 |

---

## 11. 위험 · 주의

| 위험 | 대응 |
|---|---|
| Nest 12 보안 훅 거부가 전역 필터를 거치지 않을 수 있음 | B4 e2e에서 실측. 안 거치면 Express 오류 미들웨어에서 같은 본문을 만든다(필터와 같은 함수 재사용) |
| Express 5 body-parser 오류가 Nest 필터에 안 올 수 있음 | 위와 같은 방식 |
| CSRF 메시지 문구 의존(Q4 A) | 문구 고정 테스트 — Nest 업데이트 시 실패로 즉시 발견 |
| 응답 직렬화 비용·실수(스키마 없는 핸들러는 그대로 통과) | B5 메타데이터 검사를 `@SerializeOptions` 누락까지 확장할지 B5에서 판단(동적 응답·204 제외 목록 필요) |
| throttler CJS 패키지 | 🔎 named import 실측, 안 되면 default import 후 구조 분해 |
| zod 사본 중복(frontend가 다른 범위로 추가) | catalog 강제 + frontend PR에서 `pnpm why zod` 재확인 |
| 단위 테스트가 실수로 DB 접속 | B5 `unit-env.ts`로 접속 불가 URL 고정 |

---

## 12. 출처 (2026-12-02 확인)
- 저장소 설치본: `node_modules/@nestjs/common` 12.6.3 — `pipes/standard-schema-validation.pipe.d.ts`, `serializer/standard-schema-serializer.interceptor.{d.ts,js}`, `interfaces/http/csrf-protection-options.interface.d.ts`, `interfaces/nest-application.interface.d.ts`, `decorators/http/route-params.decorator.js`, `services/console-logger.service.d.ts`; `node_modules/@nestjs/core/security/{cross-origin-protection.js,http-security-hook.js}`; `node_modules/@standard-schema/spec` 1.1.0
- npm 레지스트리(`npm view`): zod 4.6.7(`type: module`), @nestjs/throttler 6.8.0(peer Nest `^12`, engines `>=24.0.0`), @nestjs/config 12.1.1(ESM, deps dotenv·dotenv-expand·es-toolkit·@standard-schema/spec), @nestjs/terminus 12.2.0, uuid 14.0.3
- tarball 확인(`npm pack`, 스크래치 폴더): zod 4.6.7 `v4/core/errors.d.ts`(issue 코드), `v4/core/regexes.js`(`timeSource` precision -1), `v4/core/schemas.js`(`standardProps`), `v4/core/util.js`(`finalizeIssue`의 `input` 제거), `v4/locales/ko.js`; @nestjs/throttler 6.8.0 `dist/throttler.guard.js`(`Retry-After-<name>`, `setHeaders`), `dist/throttler.exception.js`
- Node `crypto.randomUUIDv7`: 로컬 Node 24.23.0에서 존재 확인. 추가 버전 24.16.0은 2차 자료 — [kt3k Node.js changelog 2026-W14](https://kt3k.github.io/changelog/nodejs/node/2026-W14), [Node.js 24.16.0 LTS 소개](https://configdeck.pages.dev/en/article/nodejs/nodejs-24160-lts) (공식 문서 `added:` 미확인)
