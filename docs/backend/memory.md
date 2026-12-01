# Backend 메모리

## 현재 상태
- 브랜치 `poc/drizzle`: (b)안 정리본이 커밋·push되어 **PR #1(main 대상, 미병합)** 로 올라가 있음 — main PR에는 계속 쓸 코드만. PoC 전체는 `poc/drizzle-archive`에 보관. Copilot 리뷰 반영분(아래 작업 로그 2026-12-01 마지막 줄)은 로컬 미커밋
- `apps/api`: NestJS 12 (ESM). `GET /health`, CORS(`CORS_ORIGINS`), DB 연결(`DbModule`, `@nestjs/drizzle` 0.0.2)
  - `src/db/env.ts`: `loadLocalEnv()`·`resolveDatabaseUrl(env?)` — **DBA와 합의한 계약(이름·경로 고정)**, drizzle.config.ts에서도 import. Node 내장 모듈만 사용
  - `src/db/database.ts`(풀·시간대 훅·타입), `db.module.ts`(`@InjectDb()`), `transaction.ts`(`runInTransaction`, `getDbErrno`)
  - `test/setup/**`(안전장치·globalSetup: 남은 교착 probe 테이블 정리 → migrate, 폴더 비면 건너뜀), `test/db.e2e-spec.ts`(PoC 테이블 없이 연결·시간대·트랜잭션·교착 검증)
  - PoC 코드(`src/poc/**`, `src/db/poc/**`, PoC e2e, `test/support/**`, `drizzle/` 마이그레이션 폴더) 모두 삭제됨. `src/db/schema/`는 `_columns.ts`·`index.ts`만 남음(DBA 소유). `drizzle.config.ts`는 DBA의 정식 설정으로 `src/db/env.ts`(`loadLocalEnv`·`resolveDatabaseUrl`)를 사용
- `packages/shared`: `MemberRole`, `SystemRole`, `WEB_ROLES`, `MOBILE_ROLES`, `DEFAULT_ATTENDANCE_RULE`, `AttendanceStatus`
- 인증 없음, 승인된 API 명세 없음
- **0-3 공통 API 규칙 승인됨 (2026-12-01)**: `docs/backend/api/00-common.md` — Q1~Q12 모두 추천안으로 결정(18장 결정 기록). 코드 변경 없음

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
- 테스트 임시 테이블 접두사는 `test/setup/test-database-url.ts` 상수로 공유. information_schema LIKE는 `ESCAPE '!'` 명시(sql_mode 무관) + 정규식으로 재확인 후 DROP

## 조사에서 알게 된 사실 (2026-11-30 기준)
- (2026-12-01) 설치된 Nest 12.6.3: `StandardSchemaValidationPipe`(@Body/@Query/@Param `{schema}`, 전역 등록 시 schema 있는 파라미터만), `StandardSchemaSerializerInterceptor`, 쿠키 내장(`@Cookies`, `httpAdapter.setCookie` — maxAge **초**, cookie-parser 불필요), `app.enableCsrfProtection({trustedOrigins})`(Fetch Metadata, CORS 출처 자동 신뢰 안 함 → same-site 교차 출처도 trustedOrigins 필요), `app.useSecurityHeaders()`, ConsoleLogger `json`. 요청 ID 기능은 없음
- (2026-12-01) npm: @nestjs/throttler 6.8.0(Nest 12 OK), @nestjs/authentication 0.1.8(2026-09 공개, 웹=서버 세션 쿠키 모델), @nestjs/idempotency 0.0.4, zod 4.6.7, jose 6.2.19
- DrizzleQueryError는 `stack` 첫 줄에도 params가 들어감 → 로그에 stack도 금지. mysql2 1062 sqlMessage에 중복 값 포함
- `drizzle-orm` latest 0.45.4, 1.0은 `rc` 태그. `@nestjs/drizzle` 0.0.2(얇음: db 주입 + 종료 시 `$client.end()`)
- Drizzle `db.query`는 MariaDB LATERAL 미지원(#2007), `drizzle-kit push`는 CHECK 버그(#5550)
- MariaDB 11.6.2+ REPEATABLE READ 잠금 시 오류 1020 가능
- drizzle-kit 0.31은 설정 파일을 tsx CJS 로더로 읽음 → `import.meta.dirname` undefined, `import.meta.url`은 있음 (2026-12-01 실측)

## 미해결 / 할 일
- [ ] 이후 검토: 다른 기기 로그아웃(세션 목록·개별 폐기) — Q2 메모
- [ ] 0-3 이후 1-1 설계 때: `docs/backend/decisions/auth.md`(jose 직접 vs @nestjs/authentication 0.1.x — 사용자 정의 클레임 확인), 01-auth.md 명세
- [ ] 0-3 🔎 확인 필요(정식 구현 첫 PR에서 실측): Safari localhost Secure 쿠키, 웹뷰 Web Locks, Zod 4.6 issue 코드·`z.iso.time({precision:-1})`, Nest CSRF 거부 예외 구분, hoisted zod 사본 1개
- [ ] DBA 요청(00-common 17.2): auth_session·refresh_token 테이블, 마지막 활성 학원(product별?), D-Q3·D-Q4 컬럼
- (2026-11-30 사용자 결정) 권한 모델: 원장 ⊃ 강사(원장이 담당 강의실 운영 가능), 원장은 전체 강의실 출석·퀴즈·성적 조회 전용. 원장·강사 웹 알림은 웹 헤더 알림 목록(notification 재사용, Phase 1-2). 학원 승인 결과는 별도 알림 없이 재접속 시 확인
- [ ] 사용자 결정 대기: `@nestjs/config` 도입 여부
- [ ] 정식 구현 첫 작업: QA Q-1(예외 필터에서 DrizzleQueryError params 제거), Q-7(풀 queueLimit·타임아웃, 기동 시 연결 확인), Q-14 — orm.md 부록 C2
- [ ] 코딩 규칙 문서화, turbo에 `test:e2e`(DB 필요) 분리, e2e 격리(TRUNCATE) 검토
- [x] globalSetup "건너뜀" 경로 실제 실행 확인 (drizzle/ 없음 → `적용할 마이그레이션 없음`, 2026-12-01)
- [ ] DBA 요청: PoC 임시 ENUM 13개를 shared `domain/`으로 이동(backend 작업, DBA 검토)
- [x] 루트 `engines` `>=22.12` 명시 검토 — 반영 확인(루트 package.json `engines.node` `>=22.12`, `.nvmrc` `22.12`)
- [ ] 가족 합류 정식 명세에서 정할 것: 학부모 수에 PENDING 포함 여부, 코드 정규화, 오류 코드
- [ ] ERD 지적: `bill_item` UNIQUE(`session_id`, 청구 학생) → DBA A2(생성 컬럼)로 구현 가능 확인됨, 정책 결정 대기

## 작업 로그
- 2026-11-30: (PM) 뼈대 구성. 템플릿이 넣은 @nestjs/observe·@nestjs/mau 제거함
- 2026-11-30: ORM 조사·추천 초안 작성 (`docs/backend/decisions/orm.md`). 1순위 Drizzle(PoC 조건부), 2순위 TypeORM
- 2026-12-01: Drizzle PoC backend 파트. DbModule·재시도 헬퍼·정답률 쿼리·가족 합류 서비스·e2e globalSetup migrate. 전부 통과, isConfig 버그 발견·우회. orm.md 부록 추가
- 2026-12-01: Drizzle 확정 후 (b)안 정리. PoC 코드 삭제, A1(tx 전달 차단)·A2(`src/db/env.ts` 통일)·A3(시간대 실패 로그)·A5(방어 코드) 반영, PoC 없는 `test/db.e2e-spec.ts` 작성. orm.md 상태 "채택 확정", 부록 C 추가
- 2026-12-01: PR #1 Copilot 리뷰 반영(사용자 승인). `resolveDatabaseUrl` DB_NAME 검증+테스트, globalSetup에서 남은 교착 probe 테이블 정리(QA N2 해소, 접두사 상수 공유), memory 현재 상태 정정. .env.example·orm.md는 사용자가 원격에서 처리(.env.example 621c8bd, orm.md 31d8a95; b31ea19는 DBA 문서의 generate·check journal 설명 수정)
- 2026-12-01: Phase 0-3 공통 API 규칙 설계(`docs/backend/api/00-common.md`, 제안). URL·응답/에러 형식·401/403/학원 상태 분기(session.state)·토큰 저장·회전·CSRF·가드·페이지네이션·시간대·Zod 공유·로깅. Nest 12.6.3 설치본으로 API 확인. 사용자 결정 Q1~Q12 정리
- 2026-12-01: 0-3 사용자 결정(Q1~Q12 추천안) 반영 — 00-common.md 18장 결정 기록·18.1 미결(Q12 1-1 이월, 🔎 6건 첫 PR 실측), Q2 세션 목록 메모, 상태 승인됨(PM 지시)
