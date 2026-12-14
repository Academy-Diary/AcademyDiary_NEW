# Phase 1-1 인증 — 백엔드 구현 계획

> 문서 상태: 승인됨 (2026-12-03) · 담당: backend · 작성: 2026-12-03
> 기준(모두 승인됨): `docs/backend/api/01-auth.md`(2026-12-03 — 10.1 구현 순서, 5장 테스트), `docs/backend/decisions/auth.md`(jose + argon2id), `docs/backend/api/00-common.md`(2026-12-03 개정 — 7·8·14·16장), `docs/dba/changes/2026-12-01-phase1-initial-schema.md`(4장 ① `0000_account_core`, 10.3 시드), `docs/backend/plans/0-5-common-infra.md`(B5 남은 일), `CLAUDE.md`, `apps/api/AGENTS.md`
> 기준 코드: main `c10e929` + 1-1 설계 문서 커밋(`e210ad0`). B1~B4 병합됨, **B5 미착수**, DB 테이블 없음(`src/db/schema/index.ts`는 빈 진입점).
> 범위: **계획 문서만.** ② 계획 승인 전에는 코드·`package.json`·설치를 바꾸지 않는다.
> 규칙(사용자 지시): PR 하나의 변경은 **1,000줄 이하**(생성물 — `pnpm-lock.yaml`, drizzle `meta/*.json` 스냅샷 — 은 따로 표기하고 세지 않음). PR 안에서도 리뷰 단위로 커밋을 나눈다. 각 PR: 기능 브랜치 → agy 리뷰 → qa → (필요 시 tester) → PR.
> 표기: ✅ 승인된 설계에 이미 있는 것 · ❓ 사용자 결정 필요(8장) · 🔎 구현 PR에서 실측

---

## 0. 요약

| 순서 | PR | 담당 | 한 줄 | 예상 줄 수(생성물 제외) |
|---|---|---|---|---|
| 1 | **A1** shared 인증 스키마 | backend | `SessionResponse`·`RefreshResponse` 등 요청·응답 Zod 스키마, `SessionState.MEMBERSHIP_INACTIVE`, 형식 규칙, `ACADEMY_NOT_SELECTABLE` — **frontend가 app-core 임시 스키마를 바꿀 수 있게 가장 먼저** | ~750 |
| 1′ | **B5** 테스트·규칙(0-5 남은 일) | backend | turbo `test:e2e`, 단위 테스트 DB 차단, lint 범위, schema·`@Throttle` 메타데이터 검사, `AppLogger` 중첩 Error, conventions — A1과 병행, **A5 전에 병합** | ~700 (0-5 계획 범위 그대로) |
| 2 | **D1** ① `0000_account_core` | **dba** | `user`·`academy`·`family`·`academy_member`·`auth_session`·`refresh_token` 스키마 + generate → 검토 → migrate. 최신 main 위에서 | ~450 + 생성물(SQL·snapshot) |
| 3 | **A2** 설정·비밀번호 해시 | backend | AppConfig 항목·`@Global` DI·`trust proxy`·`.env.example`, argon2id 해시(시드가 import) | ~650 |
| 4 | **A3** 토큰·실패 카운터 | backend | `jose` 설치, access 발급·검증, refresh 생성·해시, `LoginFailureLimiter` (DB 없음) | ~800 + lockfile |
| 5 | **A4** 세션 상태 계산 | backend | 소속·학원 조회 + `state`·기본 학원·`selectable`·`activeAcademy` 계산(가드·세션이 공유) | ~800 |
| 6 | **A5** 가드 | backend | `AuthGuard`(전역)·`AcademyGuard`·`AdminGuard`·데코레이터·`@CurrentAuth`, 테스트 전용 컨트롤러 e2e | ~850 |
| 7 | **A6** 로그인·세션·로그아웃 | backend | `POST /auth/login`, `GET /auth/session`, `POST /auth/logout`, `ad_rt` 쿠키 | ~950 |
| 8 | **A7** 재발급·전환 | backend | `POST /auth/refresh`(회전·재사용·10초 유예), `POST /auth/switch-academy` | ~950 |
| 9 | **D2** 시드 | **dba** (+ backend 스크립트) | `db:seed`(ADMIN)·`db:seed:sample`, A2의 해시 함수 import | ~350 |

- 의존: A1 → (A4·A6·A7이 shared 스키마 사용). D1 → A4. A2 → A3(AppConfig) · D2(해시). A3·A4 → A5 → A6 → A7. B5 → A5(새 컨트롤러가 메타데이터 검사를 받도록).
- 병행 가능: **A1 ∥ B5 ∥ D1 ∥ A2** (서로 파일이 겹치지 않음. A2와 B5는 `apps/api/package.json`이 겹칠 수 있어 먼저 병합된 쪽 위로 rebase).
- 새 런타임 의존성: **`jose` 1개**(4장). 비밀번호 해시는 Node 내장 `crypto.argon2`, 쿠키는 Nest 내장(🔎 3.6).
- 1-1에서 하지 않는 것: 비밀번호 변경·`passwordMustChange`·`PASSWORD_CHANGE_REQUIRED`(1-6, 01-auth 16장), 만료 세션 정리 배치(2-2), 로그아웃 시 푸시 토큰 삭제(1-2).

---

## 1. 사전 확인한 사실 (2026-12-03, 작업 폴더 안에서)

| 항목 | 확인 위치 | 결과 |
|---|---|---|
| DB 스키마 | `apps/api/src/db/schema/index.ts` | 테이블 없음 → D1이 A4보다 먼저 |
| AppConfig | `apps/api/src/config/app-config.ts` 29행 | DI 등록은 "1-1에서 첫 소비자가 생길 때"(0-5 계획 편차 ④) → A2 |
| throttler | `apps/api/src/common/throttling/app-throttler.ts`, 00-common 14장 | 수치 없는 `default` + 경로별 `@Throttle` 필수(B4) → A6·A7은 이 방식(01-auth 본문 표기도 이 방식 — 2026-12-14, QA A6b D-1) |
| e2e | `apps/api/vitest.config.e2e.ts` | `globalSetup`이 마이그레이션 적용, `fileParallelism: false` → 인증 e2e는 파일 단위 직렬. 테이블 초기화 방식은 ❓Q3 |
| turbo | `turbo.json` | `test:e2e` 작업 없음 → B5 |
| shared | `packages/shared/src/api/common/session.ts` | `SessionState` 8개만, `SessionResponse` 없음 → A1 |
| 쿠키 | 0-5 계획 3장 | `cookie-parser` 대신 Nest 12 내장 `@Cookies`·`setCookie`로 계획됨. Express 5에서 요청 쿠키를 읽을 수 있는지는 🔎(이 워크트리에 `node_modules` 없음) → 3.6 |

---

## 2. dba 단계 (D1·D2)

| 단계 | 시점 | 내용 | backend가 줄 것 |
|---|---|---|---|
| D1-1 스키마 작성 | ② 승인 직후(A1과 병행) | 제안서 3.1~3.4·3.7·3.8 대로 `src/db/schema/{account,academy,family,academy-member,auth}.ts` (DBA 판단), ENUM은 shared `domain/` import | 없음(ENUM 6개는 B1에 있음) |
| D1-2 generate | **최신 main 위에서** | `drizzle-kit generate` → `drizzle/0000_account_core.sql` + `meta/` | — |
| D1-3 검토 | generate 직후 | DBA 자체 검토(제약 이름·`utf8mb4_bin` 토큰 열·순환 FK 순서) → agy → qa | 01-auth 9장 인덱스 표와 대조 결과 |
| D1-4 migrate | PR 병합 후 | 로컬 `academy_dev` 적용. 테스트 DB는 e2e `globalSetup`이 적용 | — |
| D2 시드 | A2 병합 후 | `src/db/seed/**`(DBA 소유): ADMIN(`SEED_ADMIN_PASSWORD` 필수)·sample(제안서 10.3 ②). 해시는 A2의 `hashPassword()` import | `package.json` 스크립트 `db:seed`·`db:seed:sample`(backend 소유 — D2 PR에 같이), `.env.example`의 `SEED_*` 줄 |

- D1은 마이그레이션 생성 규칙(CLAUDE.md)상 **다른 마이그레이션 PR과 겹치지 않게** PM이 병합 순서를 잡는다.
- 시드 샘플의 `password_must_change = TRUE` 사용자는 1-6 이월(01-auth 16.5)이라 넣지 않는다.

---

## 3. PR별 상세

> 줄 수는 추가+삭제 합계 예상치. 테스트는 각 PR의 완료 기준에 포함. 모든 PR 완료 기준: `pnpm typecheck && pnpm lint && pnpm test`(+ DB가 필요한 PR은 `pnpm --filter @academy/api test:e2e`).

### 3.1 A1 `feat/1-1-a1-shared-auth` — shared 인증 스키마 (~750)
| 커밋 | 파일 | 줄 |
|---|---|---|
| 1. 세션 응답 | `api/common/session.ts`(`MEMBERSHIP_INACTIVE` 추가 — 01-auth 2.4 순서, `SessionUserSchema`·`ActiveAcademySchema`·`SessionMembershipSchema`·`SessionResponseSchema`) + test | ~230 |
| 2. 인증 요청·응답 | `api/auth/{login,refresh,switch-academy,logout}.ts`, `api/auth/index.ts`(판별 유니온 `refreshTransport` — COOKIE면 `z.null()`) + test | ~280 |
| 3. 형식 규칙 | `validation/{login-id,password}.ts`(01-auth 7장 문구 그대로), `validation/index.ts` + test | ~150 |
| 4. 에러 코드 | `error-codes.ts`에 `ACADEMY_NOT_SELECTABLE`, api `common/errors/error-messages.ts` 기본 문구 + 00-common 5.3 확정 문구 3개 교체 + spec, `src/index.ts`·`package.json` exports(`./validation` 진입점 필요 시) | ~90 |

- 테스트: 판별 유니온(COOKIE에 문자열 → 실패), `selectable`·`activeAcademy: null` 허용, 형식 규칙 경계값(4/20자, 8/64자, 한글·공백·전각 거부), `loginId` trim·소문자, 로그인 스키마는 형식 검사 없음(01-auth 3.1).
- 병합 후 PM이 frontend에 알림: app-core 임시 세션·재발급 스키마 → `@academy/shared` 교체(01-auth 11.3-8).

### 3.2 B5 `chore/api-test-rules` — 0-5 계획 5장 B5 행 그대로 (~700)
- 범위·커밋은 0-5 계획 4.5·5장(turbo `test:e2e`, `unit-env`, lint 범위 Q-14, schema 메타데이터 검사, `@Throttle` 메타데이터 검사, `AppLogger` 중첩 Error, conventions.md, shared lint 스크립트).
- 1-1과의 관계: 메타데이터 검사가 먼저 있어야 A5~A7의 새 컨트롤러가 schema·`@Throttle` 누락을 바로 잡는다 → **A5 전에 병합**(❓Q2).

### 3.3 A2 `feat/1-1-a2-config-password` — 설정·비밀번호 해시 (~650)
| 커밋 | 파일 | 줄 |
|---|---|---|
| 1. AppConfig 항목 | `config/app-config.ts`(`JWT_ACCESS_SECRET` 32바이트 이상 필수, TTL 3개 `_SECONDS`, `AUTH_COOKIE_SECURE` production `false` 거부, `TRUST_PROXY` `true` 거부) + spec | ~260 |
| 2. DI 등록 | `config/app-config.module.ts`(`@Global` `forRoot(config)`), `app.module.ts`(`forRoot` 형태로), `main.ts`, `test/support/test-app.ts`(`createTestApp({ config })`) | ~110 |
| 3. trust proxy | `app.setup.ts`(`set('trust proxy', …)`), `ConfigureAppOptions`에 `trustProxy` + spec·e2e(`X-Forwarded-For` 위조가 `loopback` 밖에서 무시됨) | ~110 |
| 4. 비밀번호 해시 | `auth/password/password-hasher.ts`(argon2id m=19456·t=2·p=1, PHC 문자열, `verify`·`needsRehash`·더미 해시 검증) + spec, `.env.example` | ~170 |

- 🔎 `crypto.argon2` 비동기 API 모양·PHC 직렬화는 Node 24.11+ 설치본으로 확인(실험 표시 없음은 v24 문서로 확인함 — decisions/auth.md).

### 3.4 A3 `feat/1-1-a3-tokens` — 토큰·실패 카운터 (~800 + lockfile)
| 커밋 | 파일 | 줄 |
|---|---|---|
| 1. 의존성 | `apps/api/package.json` `jose`(4장) | ~3 + **lockfile(생성물)** |
| 2. access 토큰 | `auth/tokens/access-token.service.ts`(HS256만, `iss`·`aud`·`typ`·클레임 형식, 시계 오차 0, `ERR_JWT_EXPIRED` → `AUTH_TOKEN_EXPIRED`, 그 밖 → `AUTH_TOKEN_INVALID`, 로그아웃용 만료 허용 검증) + spec(`alg: none`·다른 키·`typ` 불일치 등) | ~330 |
| 3. refresh 토큰 | `auth/tokens/refresh-token.ts`(32바이트 base64url 43자, 형식 검사, SHA-256 hex) + spec | ~110 |
| 4. 실패 카운터 | `auth/rate-limit/login-failure-limiter.ts`(슬라이딩 15분·차단·`Retry-After` 올림, 키 1만 개 LRU, 1분 정리, 인터페이스) + spec(가짜 시계) | ~360 |

### 3.5 A4 `feat/1-1-a4-session-state` — 세션 상태 계산 (~800, D1 필요)
| 커밋 | 파일 | 줄 |
|---|---|---|
| 1. 조회 | `auth/session/membership.repository.ts`(소속+학원 1쿼리 — 01-auth 9장 인덱스, `db.query` 금지) | ~150 |
| 2. 계산(순수 함수) | `auth/session/session-state.ts`(2.4 순서·WEB `CONSENT_PENDING` 건너뜀, 2.5 기본 학원 4단계, 2.6 유지·목록·`selectable`, `activeAcademy` 원장 전용 필드) + spec(상태 9종·겹침·제품별·원장 예외) | ~450 |
| 3. 세션 조립 | `auth/session/session.service.ts`(`SessionResponse` 만들기) + e2e 픽스처 헬퍼 `test/support/auth-fixtures.ts`(❓Q3) | ~200 |

### 3.6 A5 `feat/1-1-a5-guards` — 가드 (~850, A3·A4·B5 필요)
| 커밋 | 파일 | 줄 |
|---|---|---|
| 1. 데코레이터 | `auth/decorators/{public,current-auth,academy-roles,allow-academy-states,admin-only}.ts` | ~120 |
| 2. AuthGuard | `auth/guards/auth.guard.ts`(전역 `APP_GUARD`, 세션 만료·`sub` 일치·`WITHDRAWN`) + spec | ~230 |
| 3. Academy·Admin | `auth/guards/{academy,admin}.guard.ts`(A4 함수 공유, `CHIEF ⊃ TEACHER`) + spec | ~230 |
| 4. 연결·e2e | `auth/auth.module.ts`, `app.module.ts`, 기존 `/health`·테스트 컨트롤러에 `@Public`, `test/auth-guards.e2e-spec.ts`(01-auth 4.4 표 — 테스트 전용 컨트롤러) | ~270 |

- 주의: 전역 `AuthGuard`가 들어가면 **`@Public` 없는 기존 경로가 모두 401**이 된다. 이 PR에서 기존 경로·e2e를 함께 고친다.

### 3.7 A6 `feat/1-1-a6-login-session-logout` (~950, A5 필요) — 3개 PR로 나눔(아래, PM 결정 2026-12-14)
원안:
| 커밋 | 파일 | 줄 |
|---|---|---|
| 1. 쿠키 | `auth/cookies.ts`(`ad_rt` 설정·삭제·읽기 — 🔎 Nest 내장으로 요청 쿠키 읽기, 안 되면 ❓Q4) + spec | ~100 |
| 2. 로그인 | `auth/auth.service.ts`(로그인 흐름 3.1 1~10, 트랜잭션), `auth/auth.controller.ts`(`@Throttle` 60/분) | ~300 |
| 3. 세션·로그아웃 | 컨트롤러·서비스에 `GET /auth/session`, `POST /auth/logout`(본문 → 쿠키 → 만료 허용 Bearer) | ~130 |
| 4. e2e | `test/auth-login.e2e-spec.ts`·`auth-session-logout.e2e-spec.ts`(01-auth 5장 login·session·logout 행 + CSRF·로그 전체 검사) | ~420 |

**나누기 (PM 결정 2026-12-14, QA A6a D-3)**
- 이월 항목(QA A2 Y-2·A4 I-1·I-2·A5 Y-4)을 더하면 ~1,450줄이라 A6a(로그인)와 A6b(세션·로그아웃)로 나눴다.
- A6a 구현이 1,320줄이 되어 다시 A6a-1(코드·단위)과 A6a-2(로그인 e2e)로 나눴다(Q1 = A안). QA는 두 PR을 함께 검사한다.
- 작업 폴더 `feat-api-login-session-logout` 하나에서 A6a-1 ← A6a-2 ← A6b 순서로 쌓는다(브랜치 `feat/api-login-session-logout`).

| PR | 커밋 | 파일 | 줄(실측) |
|---|---|---|---|
| A6a-1 | 1. 이월 기반 | `auth/auth-context.ts`(`tokenAcademyId` — A5 Y-4)와 가드·spec·e2e 개명, `auth/auth.module.ts`(해시·카운터 `useFactory` + `onModuleInit` warmUp — A2 Y-2), `session/session.service.ts`(`resolveLoginSession` 소속 1회 조회 — A4 I-2), 01-auth 4.1·4.2·00-common 8장 | 158 |
| | 2. 쿠키 | `auth/cookies.ts`(`RefreshCookie` — Nest 내장 `setCookie`·`clearCookie`, 읽기는 `@Cookies`) + spec | 97 |
| | 3. 로그인 | `auth/auth.repository.ts`·`auth.service.ts`(3.1 ③~⑩)·`auth.controller.ts`(`POST /auth/login`, `Set-Cookie`는 응답 스키마 검증 뒤 — A6a Y-2) + spec, `auth.module.ts` 등록, 01-auth 3.1 ☑️Q4 | 712 |
| A6a-2 | 4. 로그인 e2e | `test/auth-login.e2e-spec.ts`(5장 login 행 + 공통 행 + A6a Y-1 실제 DB 2건), `test/support/auth-fixtures.ts`(`passwordHash`), 이 계획 문서, backend memory | 473 |
| A6b | 1. 응답 스키마 검사(B5 Q3) | `test/support/route-metadata.ts`(`findRoutesWithoutResponseSchema` — 운영 `AppModule` 컨트롤러만, `@HttpCode(204)` 자동 제외, 허용 목록 없음) + spec 대조군, `app.controller.ts`(health 응답 스키마) + spec | 101 |
| | 2. 세션·로그아웃 | `auth.service.ts`(`session` — 토큰 `aid` 기준, `logout` — ① 본문 → ② 쿠키 → ③ 만료 허용 Bearer, 처음 찾은 세션 1개), `auth.controller.ts`(`GET auth/session` AuthGuard만, `POST auth/logout` `@Public`·204·쿠키 먼저 삭제) + spec. 리뷰 반영: 세션 조회 탈퇴 사용자 401(Gemini #1) | 345 |
| | 3. e2e | `test/auth-session-logout.e2e-spec.ts`(5장 session·logout 행, `refreshToken: ''`, 본문 없는 요청, CSRF, 5xx에도 쿠키 삭제, 로그 전체 검사, 응답 키 정확 비교. 리뷰 반영: 위조 서명 Bearer·폐기된 본문 토큰에서 멈춤(Gemini #2), DB 오류형 5xx) + `test/auth-login.e2e-spec.ts`(로그 검사에 refresh 해시 — QA A6b I-1) | 381 |
| | 4. 문서 | 01-auth throttler 표기 정리(QA A6a D-1, PM Q2)·3.5 쿠키 삭제 범위·에러 줄(QA A6b D-2)·15장 이력, 이 계획 문서(1장 낡은 문구 — D-1), backend memory | 45 |

### 3.8 A7 `feat/1-1-a7-refresh-switch` (~950, A6 필요)
| 커밋 | 파일 | 줄 |
|---|---|---|
| 1. 재발급 | 서비스 `refresh`(`FOR UPDATE`, 판정 표 3.2-5, 회전, 학원 유지, 401 쿠키 삭제, 폐기는 커밋 후 401), 컨트롤러(`@Throttle` 120/분) | ~300 |
| 2. 전환 | `switch-academy`(404/409, `last_*` 제품별, 같은 `sid`) | ~120 |
| 3. e2e | `test/auth-refresh.e2e-spec.ts`(10초 유예 — 가짜 시계 또는 `used_at` 직접 조정, 동시 요청), `auth-switch.e2e-spec.ts`(남의 학원·다른 제품 404, 원장 대기 200, 정지·강사 대기 409) | ~530 |

- 마지막 PR 뒤 tester: 실기기 셸 BODY·웹 COOKIE 시나리오(PM 경유, frontend 연결 후).

---

## 4. 새 의존성

| 패키지 | 버전 | 넣는 곳 | 근거 |
|---|---|---|---|
| `jose` | **`6.2.19` 정확 고정**(❓Q5) | `apps/api` `dependencies` | decisions/auth.md — ESM·의존성 0, 2026-12-03 실측 버전 |

- 넣지 않는 것: `@nestjs/jwt`·`jsonwebtoken`·`argon2`(npm)·`bcrypt`·`cookie-parser`(🔎 3.7 결과에 따라 ❓Q4)·`@nestjs/authentication`.

---

## 5. B5와의 순서 (❓Q2)

| 안 | 순서 | 장단점 |
|---|---|---|
| **A** | B5를 A1·D1·A2와 병행, **A5 전에 병합** | 새 컨트롤러가 처음부터 검사를 받음. 1-1 일정에 B5(~700줄) 리뷰가 끼어듦 |
| B | 1-1 전부 끝난 뒤 B5 | 1-1이 빨리 끝나지만, A5~A7 컨트롤러가 검사 없이 들어가 B5에서 한꺼번에 고칠 수 있음 |
| C | B5를 1-1보다 먼저 | 가장 깔끔하지만 A1(frontend 차단 해소)이 늦어짐 |

---

## 6. 검증 · 리뷰 흐름

- 각 PR: 기능 브랜치 → `pnpm typecheck && pnpm lint && pnpm test`(+e2e) → agy 리뷰 → qa → (A6·A7은 tester 실행 테스트) → PR → PM 병합.
- QA 중점: A3(토큰 검증 실패 경로), A5(권한 없는 접근·다른 학원 403/404 — CLAUDE.md 필수), A6·A7(로그·응답에 토큰·비밀번호 없음, CSRF, 429 `Retry-After`).
- 줄 수가 1,000을 넘을 것 같으면 그 PR을 커밋 경계에서 둘로 나누고 PM에 알린다(예: A7 → 재발급 / 전환).

## 7. frontend · dba · PM 전달

| 대상 | 내용 | 시점 |
|---|---|---|
| frontend | A1 병합 → app-core 임시 스키마를 shared로 교체. A6 병합 → 실제 로그인 연결 가능(재발급은 A7) | A1·A6·A7 병합 때 |
| dba | D1(① generate)·D2(시드) 일정, 해시 함수 이름 `hashPassword` | ② 승인 직후 |
| PM | D1과 다른 마이그레이션 PR 병합 순서, B5 순서(❓Q2) | ② 승인 때 |

## 8. 사용자 결정 질문

| # | 질문 | 선택지 | 추천 |
|---|---|---|---|
| Q1 | PR 나누기 | A. backend 7개(A1~A7) + B5 + dba 2개(D1·D2) / B. A2+A3, A4+A5를 합쳐 5개(각 ~1,400 — 규칙 초과라 불가) | **A** — 1,000줄 규칙 안에서 리뷰 단위가 작다 |
| Q2 | B5 순서 | A. 병행, A5 전에 병합 / B. 1-1 뒤 / C. 1-1 앞 | **A** |
| Q3 | 인증 e2e의 DB 격리 | A. 파일마다 `beforeEach`에서 계정 테이블 TRUNCATE(FK 끄고, 테스트 DB 이름 검사 후) / B. 테스트마다 고유 아이디로 쌓기만 | **A** — 기본 학원·소속 목록 판정은 "그 사용자의 소속 전체"를 보므로 남은 행이 결과를 흔들지 않게. 이미 `fileParallelism: false` |
| Q4 | (🔎 결과 Nest 내장으로 요청 쿠키를 못 읽으면) | A. `ad_rt` 하나만 읽는 작은 파서 직접(~20줄) / B. `cookie-parser` 추가 | **A** — 쿠키는 하나뿐, 의존성 추가 없음 |
| Q5 | `jose` 버전 표기 | A. `6.2.19` 정확 고정 / B. `^6.2.19` | **A** — 토큰 검증은 보안 경로라 업데이트를 명시적으로 |

### 8.1 결정 기록 (2026-12-03, 사용자 — ② 계획 승인, 모두 추천안 A)
| # | 결정 | 날짜 |
|---|---|---|
| Q1 | PR 나누기: backend A1~A7 + B5 + dba D1·D2. **1,000줄 기준에 테스트 포함, 생성물만 제외**(이 문서 줄 수가 그 기준) | 2026-12-03 |
| Q2 | B5는 1-1과 병행, **A5(가드) 전에 병합** | 2026-12-03 |
| Q3 | 인증 e2e는 파일마다 `beforeEach`에서 계정 테이블 TRUNCATE(테스트 DB 이름 검사 후) | 2026-12-03 |
| Q4 | 쿠키는 **자체 파서**(`ad_rt`만 읽는 작은 함수). `cookie-parser` 넣지 않음 — Nest 내장으로 읽히면 그것을 쓰고, 아니면 자체 파서(3.7 🔎) | 2026-12-03 |
| Q5 | `jose` **`6.2.19` 정확 고정** | 2026-12-03 |
| (공통) | shared 인증 스키마 **A1이 1-1 첫 PR**, 화면은 MSW로 병행. argon2는 Node 내장. 그 밖 frontend 쪽 결정(0-5 PR C를 1-1보다 먼저·따로·C1~C3, `react-hook-form`·`@hookform/resolvers`·`expo-splash-screen`, 셸 재발급 `secureStore` 저장 실패 시 1회 재시도 후 계속, 브리지 앱 버전 요청, 제안 P-1·P-2)은 `docs/frontend/plans/1-1-auth.md` | 2026-12-03 |

### 8.2 frontend 계획에서 받은 요청 (반영 위치)
| frontend 8장 요청 | 반영 |
|---|---|
| ① shared 스키마 PR을 1-1 첫 PR로(F1 선행) | A1 — 그대로 |
| ② 개발 `.env.example`에 `AUTH_COOKIE_SECURE=false` 안내(셸 밖 휴대폰 LAN http·Safari `http://localhost`) | A2 커밋 4(`.env.example`) — 주석으로 개발 전용·production 금지 함께 |
| ③ `TRUST_PROXY=loopback` 예시 | A2 커밋 4 |
| ④ 시드에 상태별 계정(원장 승인 대기·반려, 강사 대기, 학부모 2학원, 동의 대기 학생, `LEFT` 소속) | D2 — DBA 제안서 10.3 ② 샘플보다 넓다. **D2 착수 때 DBA와 목록 확정**(스키마 변경은 아님) |

## 9. 위험

| 위험 | 대응 |
|---|---|
| 전역 `AuthGuard` 도입으로 기존 경로 401 | A5에서 `@Public` 일괄 + e2e |
| D1이 늦어지면 A4 이후 막힘 | A1·A2·A3·B5는 DB 없이 진행 |
| 10초 유예 e2e가 시간에 흔들림 | 판정 함수를 시계 주입형으로, e2e는 `used_at`을 직접 과거로 조정 |
| argon2 비용으로 테스트 느림 | 테스트 설정에서 작은 비용 파라미터 주입(운영 값은 상수 테스트로 고정) |

## 10. 변경 이력
| 날짜 | 내용 |
|---|---|
| 2026-12-03 | 초안 |
| 2026-12-03 | ② 계획 승인 반영: 8.1 결정 기록, 8.2 frontend 요청 반영 위치 |
| 2026-12-14 | 3.7 A6 나누기 기록: A6a-1(커밋 1~3) / A6a-2(커밋 4, 로그인 e2e) / A6b (PM 결정 2026-12-14, QA A6a D-3) |
| 2026-12-14 | 3.7 A6b 커밋 구성·실측 줄 수 (B5 Q3 응답 스키마 검사, 세션·로그아웃, e2e, 문서), 1장 throttler 행의 낡은 문구 정리(QA A6b D-1) |
