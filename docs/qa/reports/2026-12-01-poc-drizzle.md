# QA 코드 검사 — Drizzle ORM PoC (`poc/drizzle` @ `f8d2991`)

> 검사일: 2026-12-01 · 담당: qa · 대상: `git diff 4808845 f8d2991` (46개 파일)
> 기준: `CLAUDE.md`(ORM 규칙), `docs/backend/decisions/orm.md`(§5, 부록 PoC 결과), `docs/dba/changes/2026-11-30-orm-review.md`(C1~C7), `docs/dba/changes/2026-11-30-poc-drizzle.md`, `docs/dba/erd.md` v1.0
> 기능이 아닌 기술 검증 PoC라 화면·API 명세 대조는 없다. 작업 폴더의 미커밋 `docs/designer/`는 대상 아님.

## 0. 요약

| 심각도 | 개수 | 시점 구분 |
|---|---|---|
| 🔴 차단 | 0 | — |
| 🟠 수정 필요 | 2 | 정식 구현 전 2 |
| 🟡 개선 권장 | 12 | PR 병합 전 3 · 정식 구현 전 9 |
| 설계 이슈 (PM → 사용자) | 3 | |

- 표시: **[PR 전]** = 이 PR 병합 전에 고칠 것 / **[정식 전]** = Drizzle 확정 후 정식 구현(Phase 0~1) 시작 전에 고칠 것
- 정식 코드로 남을 부분(`database.ts`, `db.module.ts`, `transaction.ts`, `test/setup/**`, compose, env 예시)은 **큰 결함 없음**. 연결 풀 종료, 시간대 훅, 재시도 errno·횟수, 테스트 DB 안전장치 모두 코드와 실행으로 확인했다.
- 가장 중요한 지적: **`DrizzleQueryError` 메시지에 쿼리 파라미터 값이 그대로 들어가 Nest 기본 예외 로그로 개인정보가 남을 수 있다**(Q-1).

## 1. 실행 결과 (직접 실행)

| 명령 | 결과 |
|---|---|
| `corepack pnpm --filter @academy/api typecheck` | 통과 (exit 0) |
| `corepack pnpm --filter @academy/api lint` | 통과 (exit 0, 경고 없음) |
| `corepack pnpm --filter @academy/api test` | 통과 — 4 files / 17 tests |
| `corepack pnpm --filter @academy/api test:e2e` (MariaDB `127.0.0.1:3307`, 루트 `.env`, `apps/api/.env` 없음) | 통과 — 2 files / 17 tests, `[globalSetup] academy_test 마이그레이션 이력 1건 → 1건` |
| e2e 전후 `academy_test` 행 수 (읽기 전용 조회) | 전: user 44 / academy 2 / member 24 / family 12 / quiz 4 / quiz_answer 0 → 후: 동일. 정리 로직이 만든 행만 지우는 것 확인 |

추가로 확인한 것 (제품 코드 변경 없음, 스크래치 폴더에서 실행)
- 테스트 DB 안전장치: `TEST_DATABASE_URL=.../academy_dev` → 차단, `.../academy_dev?database=academy_test` → 차단, `/`(DB 없음) → 차단. `.../academy_test?database=academy_dev`는 검사를 통과하지만 mysql2 `ConnectionConfig.parseUrl`이 기본 키(`database` 등)를 쿼리 파라미터로 덮어쓰지 않으므로(`node_modules/mysql2/lib/connection_config.js:346-349`) 실제 접속 DB는 `academy_test` → **우회 불가 확인**.
- mysql2 promise 풀의 `connection` 이벤트는 새 물리 연결을 만들 때만, 연결을 호출자에게 넘기기 직전에 동기로 발생(`mysql2/lib/base/pool.js:102-104`) → `SET time_zone`이 그 연결의 첫 명령으로 큐에 들어간다는 주석은 사실. e2e(`poc-drizzle.e2e-spec.ts:60-81`)가 `+09:00`으로 연결 2개 모두 적용됨을 검증.
- Drizzle `transaction(fn, config)`는 `SET TRANSACTION ISOLATION LEVEL ...`(SESSION 없음 → 다음 트랜잭션에만 적용) 후 `begin`, 오류 시 `rollback` 후 재던짐, 풀 연결 반환(`drizzle-orm/mysql2/session.js:182-218`) → 격리 수준이 풀 연결에 남아 다른 요청으로 새지 않음.
- `@nestjs/drizzle` `onApplicationShutdown`이 `$client.end()` 호출(`@nestjs/drizzle/dist/drizzle-core.module.js:42-54`) + `main.ts`의 `enableShutdownHooks()` → 풀 종료 경로 확인. e2e가 `app.close()` 후 정상 종료.
- `nest build` 산출물(`tsc -p tsconfig.build.json --listFilesOnly`, 기존 `dist/`): `src/db/poc/**` 제외됨, `src/poc/**`는 포함됨(문서 B5 기술과 일치). `AppModule`은 `PocModule`을 import하지 않음. 정식 코드(`src/db/*.ts`, `schema/**`, `app.*`, `main.ts`)에서 PoC 모듈 import 없음.
- mysql2 연결의 세션 콜레이션: `@@collation_connection = utf8mb4_unicode_ci` (DB 기본 `utf8mb4_uca1400_ai_ci`와 다름) — Q-9 참고.

## 2. 이슈

### 🟠 Q-1 [정식 전] 쿼리 실패 시 파라미터 값(개인정보)이 로그로 노출될 수 있음
- 파일: `apps/api/src/db/database.ts:68-72`(Drizzle 인스턴스 생성), 영향은 앱 전체 / 원인 `node_modules/drizzle-orm/errors.js:10-19`
- 문제: Drizzle 0.45는 모든 드라이버 오류를 `DrizzleQueryError`로 감싸며 메시지가 ``Failed query: <SQL>\nparams: <값 목록>``이다. 이 오류가 서비스에서 처리되지 않고 Nest로 올라가면 기본 예외 필터가 메시지·스택을 `error` 로그로 남긴다 → `password_hash`, 휴대폰, 이메일, 생년월일, 토큰 값 등이 로그에 기록된다. 지금은 PoC 엔드포인트만 있어 실제 노출 경로는 없다.
- 근거: QA 검사 항목 "민감정보 로그", 요구사항 §2(학생·학부모 개인정보, 만 14세 미만 포함).
- 확인 방법: 아무 서비스에서 UNIQUE 위반(1062)을 처리하지 않은 채 HTTP로 호출 → 서버 콘솔에 `params: ...` 출력 확인.
- 권장: 정식 구현 첫 단계에서 전역 예외 필터(또는 로거)에서 `DrizzleQueryError`는 `cause.errno`/`cause.code`와 SQL 문만 남기고 `params`를 제거하는 규칙을 둔다. backend 코딩 규칙(orm.md B7-3)에 추가.
- 담당: backend

### 🟠 Q-2 [정식 전] `runInTransaction`에 트랜잭션 객체를 넘겨도 컴파일되어, 격리 수준·재시도가 조용히 무력화됨
- 파일: `apps/api/src/db/transaction.ts:50-59`
- 문제: 첫 인자 타입이 `Pick<Database, 'transaction'>`인데 `Transaction`(MySql2Transaction)의 `transaction(fn)`도 이 타입에 할당된다. 스크래치에서 `runInTransaction(db, async (tx) => runInTransaction(tx, ...))`가 **타입 오류 없이 컴파일됨**을 확인했다. 이 경우 안쪽은 SAVEPOINT가 되어 `isolationLevel`이 무시되고, 교착(1213) 시 InnoDB가 바깥 트랜잭션 전체를 롤백하므로 안쪽 `rollback to savepoint`가 실패(예상 errno 1305, 실측 안 함 — 확인 필요)해 원래 1213이 가려지고 재시도도 되지 않는다. 서비스 간 호출이 늘면(`DbOrTx`를 넘겨 쓰는 패턴, orm.md B7-4) 쉽게 생기는 실수다.
- 근거: CLAUDE.md "트랜잭션 READ COMMITTED + 1213·1020 오류 시 재시도", orm.md B7-3 "`runInTransaction`만 사용".
- 확인 방법: 위 코드 조각을 `apps/api` 안에서 `tsc --noEmit` → 오류 없음.
- 권장: 첫 인자를 `Database`(최상위 인스턴스)로 좁히거나 런타임에서 `MySqlTransaction` 인스턴스면 예외. 단위 테스트 추가.
- 담당: backend

### 🟡 Q-3 [PR 전] `src/poc/**`가 배포 산출물(dist)에 포함됨
- 파일: `apps/api/tsconfig.build.json:7`
- 문제: `exclude`에 `src/db/poc`만 있고 `src/poc`는 없다. `PocModule`이 AppModule에 등록되지 않아 라우트는 노출되지 않지만(확인함), 인증 없는 컨트롤러 코드가 `dist/poc/`에 들어간다. main에 병합되면 누가 실수로 import해도 막을 장치가 없다.
- 근거: PM 지시 "PoC 전용 코드의 배포 산출물 제외". orm.md B5는 "포함되지만 등록 안 됨"으로 기록(사실과 일치하나 제외가 더 안전).
- 확인 방법: `tsc -p apps/api/tsconfig.build.json --listFilesOnly | grep src/poc`
- 권장: `exclude`에 `src/poc` 추가(또는 설계 이슈 D-1 결정에 따라 PoC 코드를 main에 넣지 않음).
- 담당: backend

### 🟡 Q-4 [PR 전] 한 커밋에 PoC 코드와 요구사항 결정 변경이 섞임
- 파일: `docs/pm/requirements.md` (운영자 알림 발송, `notification.academy_id` NULL 허용, 원장의 담당 강사 지정 등 4개 항목 추가)
- 문제: "chore(api) Drizzle PoC" 커밋에 승인 문서(요구사항) 변경이 함께 들어가 PoC를 버리거나 되돌릴 때 요구사항까지 함께 되돌아갈 위험. 또 요구사항이 바뀌었는데 ERD(`erd.md` §5 `notification`)는 갱신되지 않았다(Q-10과 연결).
- 권장: PR 설명에 요구사항 변경을 명시하거나 별도 커밋으로 분리.
- 담당: PM

### 🟡 Q-5 [PR 전] Node 버전 조건 미반영 (DBA D12)
- 파일: 루트 `package.json:5-7` (`"node": ">=22"`), `.nvmrc`(`22`)
- 문제: DBA 결과 §3.11 — drizzle-kit이 ESM인 `@academy/shared` dist를 `require(esm)`으로 읽으므로 **Node 22.12 이상** 필요. 이 커밋으로 drizzle-kit이 들어왔지만 `engines`는 그대로.
- 권장: `"node": ">=22.12"`.
- 담당: PM(루트 파일) 또는 backend

### 🟡 Q-6 [정식 전] 세션 시간대 설정 실패가 조용히 처리됨
- 파일: `apps/api/src/db/database.ts:56-64`
- 문제: `SET time_zone` 실패 시 연결을 `destroy()`하는 것은 안전한 방향(이미 큐에 들어간 첫 쿼리는 오류로 끝남)이지만, 원인이 로그에 남지 않아 "간헐적 연결 오류"로만 보인다. 이 실패 경로의 단위 테스트도 없다.
- 권장: `Logger`로 errno만 기록(접속 URL·비밀번호 제외). 실패 경로 테스트 추가.
- 담당: backend

### 🟡 Q-7 [정식 전] 풀 설정·기동 시 연결 확인 부재
- 파일: `apps/api/src/db/database.ts:47-52`, `db.module.ts:20`
- 문제: `connectionLimit` 외 `connectTimeout`·`queueLimit`(기본 무제한)·`idleTimeout`·`enableKeepAlive`가 지정되지 않았고, 풀은 첫 쿼리 때 접속하므로 DB 접속 정보가 틀려도 앱이 정상 기동한다(`/health`도 DB를 보지 않음).
- 권장: 기동 시 `SELECT 1`(fail fast) 또는 헬스 체크에 DB 포함, 대기열 상한 결정.
- 담당: backend

### 🟡 Q-8 [정식 전] 접속 URL 해석 로직 중복·불일치, `.env` 경로가 실행 위치에 의존
- 파일: `apps/api/drizzle.config.ts:16-26` vs `apps/api/src/db/database.ts:26-37`, `apps/api/src/main.ts:6-8`
- 문제: ① drizzle.config는 호스트를 `127.0.0.1`로 고정하고 `MARIADB_HOST`를 무시, `DATABASE_URL`에 `??`(빈 문자열 허용) 사용 — `resolveDatabaseUrl`과 규칙이 다르다. ② drizzle.config는 `apps/api/.env`를 읽지 않으므로 앱과 drizzle-kit이 다른 DB를 볼 수 있다(문서상 의도인지 확인 필요). ③ `main.ts`는 `process.cwd()` 기준 `.env`를 읽어, 루트에서 실행하면 루트 `.env`(`MARIADB_ROOT_PASSWORD` 포함)를 읽는다.
- 권장: drizzle.config에서 `resolveDatabaseUrl` 재사용(drizzle-kit의 CJS 변환에서 import 가능한지 확인 필요), `main.ts`는 `import.meta.dirname` 기준 경로. orm.md B7-2(`@nestjs/config` 도입 여부)와 함께 정리.
- 담당: backend (drizzle.config는 dba 소유 → dba 협의)

### 🟡 Q-9 [정식 전] 연결 콜레이션이 DB 기본과 다름 (확인 필요)
- 파일: `apps/api/src/db/database.ts:47-52`
- 문제: mysql2 기본 핸드셰이크로 `@@collation_connection = utf8mb4_unicode_ci`(실측). 컬럼 vs 파라미터 비교는 컬럼 콜레이션이 우선이라 현재 테스트(가족 코드 대소문자 무시 등)에는 영향 없지만, 리터럴끼리의 비교·`CONCAT` 결과·임시 테이블 정렬은 `unicode_ci` 규칙을 따른다. CLAUDE.md는 `utf8mb4_uca1400_ai_ci`를 기준으로 한다.
- 권장: DBA가 영향 판단. 필요하면 연결 훅에서 `SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci` 추가(mysql2 `charset` 옵션이 MariaDB 전용 콜레이션 id를 지원하는지는 확인 필요).
- 담당: dba(판단) → backend(반영)

### 🟡 Q-10 [정식 전] `notification.academy_id`가 확정된 요구사항과 불일치
- 파일: `apps/api/src/db/schema/notification.ts:17-18` (`NOT NULL`)
- 문제: 이 커밋에서 요구사항이 "운영자 알림은 `notification.academy_id` NULL 허용"으로 확정(2026-12-01)됐으나 스키마·ERD는 NOT NULL/미기재. DBA 결과 §6·Q2에 PoC 임시값으로 기록돼 있으므로 PoC로서는 문제 없음.
- 권장: Phase 0~1 초기 스키마 제안서와 ERD에 반영.
- 담당: dba

### 🟡 Q-11 [정식 전] e2e 정리(afterAll) 실패 시 앱·풀이 닫히지 않음, 정리 누락 행이 남음
- 파일: `apps/api/test/poc-drizzle.e2e-spec.ts:42-45`, `apps/api/test/support/poc-fixtures.ts:141-159`
- 문제: `await fx.cleanup(); await app.close();` 순서라 정리 중 FK 오류(예: 테스트가 중간 실패해 서비스가 만든 `academy_member`를 `trackMember`하지 못한 경우 → `family`/`user` 삭제가 1451)가 나면 `app.close()`가 실행되지 않는다. 또 그 실행에서 만든 행이 `academy_test`에 남는다. PoC 픽스처는 삭제 예정이지만 "정식 테스트 헬퍼로 재작성"(orm.md B7-1) 시 같은 패턴이 이어질 수 있다.
- 권장: `try/finally`로 `app.close()` 보장. 정식 헬퍼는 orm.md B7-5의 globalSetup TRUNCATE 방식 검토.
- 담당: backend

### 🟡 Q-12 [정식 전] DB 안전장치가 e2e 경로에만 있음
- 파일: `apps/api/test/setup/test-database-url.ts:19-25`, `apps/api/vitest.config.ts`
- 문제: `_test` 검사는 e2e `globalSetup`에만 있다. 단위 테스트(`*.spec.ts`)에서 누가 `AppModule`/`DbModule`을 import하면 셸 환경의 `DATABASE_URL`(개발 DB일 수 있음)로 접속한다. 지금 그런 단위 테스트는 없음(확인함).
- 권장: 규칙 "DB가 필요한 테스트는 `*.e2e-spec.ts`"(orm.md B4)를 backend 코딩 규칙에 명시하고, 가능하면 단위 설정에 `DATABASE_URL`을 접속 불가 값으로 고정.
- 담당: backend

### 🟡 Q-13 [정식 전] PoC 스크립트 주석이 사실과 다름
- 파일: `apps/api/src/db/poc/_conn.ts:27-28`
- 문제: "세션 시간대를 서버 기본값에 맡기지 않고 명시"라고 하지만 mysql2 `timezone: 'Z'`는 드라이버 변환 기준일 뿐 세션 `time_zone`을 바꾸지 않는다. 따라서 DBA 결과 D5-session-tz(`+00:00`)는 서버 설정(`--default-time-zone=+00:00`) 덕분이다. 앱 연결(`database.ts`)은 별도로 SET하므로 정식 코드 영향 없음. PoC 정리 시 삭제되면 해소.
- 담당: dba

### 🟡 Q-14 [정식 전] 공용 타입 미사용·소소한 품질
- `apps/api/test/support/poc-fixtures.ts:30` — 역할을 `'CHIEF' | 'TEACHER' | ...` 문자열로 직접 선언(`MemberRole` 타입 미사용, 테스트 본문 `poc-drizzle.e2e-spec.ts:179`의 `'PARENT'`도 동일). CLAUDE.md "상수는 `@academy/shared`의 `MemberRole`".
- `apps/api/package.json:13` lint 대상이 `src/ test/`뿐이라 `drizzle.config.ts`, `vitest.config*.ts`는 검사되지 않음.
- `docker-compose.yml:48` — 앱 계정에 `ALL PRIVILEGES`(DDL 포함). 로컬 개발에선 마이그레이션 실행에 필요해 타당하나, 실서버 이전 시 마이그레이션 계정과 앱 계정(DML만) 분리 필요 — 실서버 결정 때 DBA 항목으로 기록 권장.
- 담당: backend / dba

## 3. 설계 이슈 (PM이 사용자에게 확인)

- **D-1. PoC 코드·마이그레이션을 main에 병합할지** — `0000_poc_init.sql`(Phase 2 이후 테이블 `lecture`·`quiz` 계열 포함)과 `src/poc/**`, `src/db/poc/**`, PoC 스키마가 그대로 main에 들어가면, 다른 환경에서 `drizzle-kit migrate` 시 PoC 테이블이 생기고, DBA §7의 "폐기 후 재생성" 계획이 C5("적용된 마이그레이션 파일 수정 금지")와 충돌하는 상황이 main 기준으로 생긴다(현재는 로컬 1대에만 적용). 선택지: (a) 그대로 병합 + DBA §7 정리 계획을 main 기준으로 확정, (b) 정식으로 남길 부분(`database.ts`, `db.module.ts`, `transaction.ts`, `test/setup/**`, compose, env 예시, 문서)만 병합하고 PoC 코드·마이그레이션은 브랜치에 보관.
- **D-2. 학원 경계를 DB가 보장하지 않는 교차 참조** — ERD 원칙 1은 "`academy_member.id` 참조로 학원 경계를 DB 수준에서 보장"이라 하지만, `academy_member.family_id`(다른 학원의 가족), `lecture.teacher_member_id`, `quiz.author_member_id`, `quiz_attempt.student_member_id`(다른 학원의 소속) 같은 참조는 FK만으로는 같은 학원임을 보장하지 못한다(`apps/api/src/db/schema/account.ts:108,127-131`, `lecture.ts:31,58-62`, `quiz.ts:53,136`). 서비스 레이어 검증으로 할지, 복합 FK(`(member_id, academy_id)` → `academy_member(id, academy_id)` + 해당 UNIQUE)로 DB에서 막을지 DBA·사용자 결정 필요. PoC 합류 서비스는 `family.academy_id`를 그대로 써서 문제 없음.
- **D-3. `user.login_id`의 대소문자 구분 정책** — 기본 콜레이션(`_ai_ci`)이라 `Kim`과 `kim`이 같은 아이디로 취급(UNIQUE 충돌)되고 악센트도 무시된다. 의도라면 문제 없음. 요구사항·ERD에 정책이 없어 확인 필요.

## 4. 문서 주장 대조 (PoC 결과가 코드·테스트로 뒷받침되는가)

| 주장 | 근거 위치 | 판정 |
|---|---|---|
| B1 `@nestjs/drizzle` 연결, `db` 옵션 방식 | `db.module.ts`, e2e | 확인 (e2e 통과) |
| B1-2 연결마다 `SET time_zone` | e2e `:60-81`, mysql2 코드 | 확인 |
| B1-3 `isConfig()` 버그 회피 + 회귀 테스트 | `database.ts:68-72`, `database.spec.ts:21-35` | 확인 (테스트 존재·통과. 버그 자체의 원인 분석은 drizzle 코드 미열람 — 확인 필요) |
| B1-4 `db.query` 타입 차단 | e2e `:83-86` `@ts-expect-error` + typecheck 통과 | 확인 |
| B1-5 SIGTERM 시 풀 종료 | `main.ts:17`, `@nestjs/drizzle` 코드 | 코드로 확인. `node dist/main.js` + SIGTERM 실측은 재현 안 함 — 확인 필요 |
| B2 정답률 타입 추론·raw SQL 없음, `mapWith(Number)` | `concept-accuracy.poc.service.ts`, e2e `:116-152` | 확인 |
| B3 2명 제한·동시 5건 중 2건 성공 | e2e `:187-242` | 확인. 단 300ms 대기 동안 5건 모두가 실제로 잠금 대기 중이었는지는 단언하지 않음(행 0건만 확인). 잠금이 없으면 이 단언이 실패하므로 `FOR UPDATE` 검증으로는 유효 |
| B3 실제 교착 1213 재시도 | e2e `:245-279` | 확인 |
| B3 1020·1205·초과·일반 오류 | `transaction.spec.ts` (가짜 db) | 단위 수준 확인. 실제 1020은 DBA D7에서만 |
| B4 globalSetup `migrate()` no-op, `_test` 안전장치 | 실행 로그, §1 추가 확인 | 확인. 빈 DB 적용은 미확인(문서에도 명시) |
| B4 실행 전후 행 수 동일 | §1 실측 | 확인 |
| B5 `dist/db/poc` 제외 | `tsc --listFilesOnly` | 확인 (`src/poc`는 포함 — Q-3) |
| DBA D1~D12, 43건 통과 | `src/db/poc/checks.poc.ts`, `migrator.poc.ts` | 스크립트 존재 확인. 재실행은 DB 데이터 변경(테스트 외)이 되어 하지 않음 — **확인 필요** |
| DBA D2 제약 이름 | `0000_poc_init.sql` | 확인: FK·UQ·IX·CK 모두 `fk_/uq_/ix_/ck_`. 접두어 없는 것은 PK 제약 이름(15개, MariaDB가 `PRIMARY`로 무시)뿐 |
| DBA §6 PoC 임시값에 코드 주석 표시 | 스키마 파일 | 대부분 확인. `academy.status DEFAULT PENDING`, `academy_checkin_enabled DEFAULT false`, `user.status` 기본값 없음은 문서 §6에만 있고 코드에 `PoC` 주석 없음(정리 시 누락 주의) |

## 5. 규칙 준수 (CLAUDE.md ORM 규칙)

| 규칙 | 결과 |
|---|---|
| `db.query` 금지 | 준수 — `drizzle()`에 schema 미전달, `relations()` 없음. PoC 스크립트(`_conn.ts`)만 schema 전달(검증용) |
| `push/pull` 금지 | 준수 — 스크립트·문서에 generate/migrate만 |
| 제약 이름 접두어 | 준수 (§4) |
| READ COMMITTED + 1213·1020 재시도 | 준수 — `transaction.ts`. 중첩 사용 시 무력화(Q-2) |
| DATETIME UTC / DATE·TIME KST 문자열 | 준수 — `_columns.ts`, `date(mode:'string')`, `time()` |
| ENUM 끝에 추가만 | 신규 정의라 해당 없음. 순서는 ERD와 일치 |
| 토큰류 `utf8mb4_bin` | 준수 — `device_token.token`, `lecture_session.qr_token` |
| ESM `.js` import, `import.meta.dirname` | 준수 |
| TS 6 | 변경 없음 (`typescript ^6.0.2` 기존 값) |
| 비밀값 하드코딩 | 없음. `.env.example`은 `change-me` 예시값, compose는 `:?`로 필수 강제, 포트 `127.0.0.1` 바인딩, `.env` gitignore. globalSetup 로그는 DB 이름만 출력 |

## 6. 재검사

- 🔴 없음. PR 병합 전 항목(Q-3, Q-4, Q-5)과 설계 이슈 D-1 결정 후 해당 부분만 확인하면 된다(재검사 범위 작음).
- 🟠 Q-1·Q-2는 정식 구현 첫 작업(공통 예외 필터·트랜잭션 헬퍼)에서 반영 후 재검사.

---

# 재검사 1회차 (2026-12-01)

> 대상: 브랜치 `poc/drizzle` HEAD `6aee840` + **작업 폴더의 미커밋 변경**(`git diff HEAD` + 새 파일). `docs/designer/`는 대상 아님.
> 기준: 사용자 승인 (b)안(main에는 계속 쓸 코드만, PoC는 `poc/drizzle-archive` `f8d2991`), 수정 범위 A1~A7, `docs/backend/decisions/orm.md` "부록: 확정 후 정리", `docs/dba/changes/2026-11-30-poc-drizzle.md` §11, agy 리뷰 1~10번.

## R0. 결론

**PR 생성 가능.** 🔴·🟠 없음. PR 병합 전 항목(Q-3·Q-5)은 해소, Q-4는 HEAD 커밋 분리로 해소됐으나 **작업 폴더에 요구사항 문서 추가 변경이 또 있어** 스테이징 시 PM이 분리해야 한다(R2-N3). A1~A3·A5 대응(Q-2·Q-6·Q-8·Q-11, agy #1~#9)은 모두 코드·테스트로 해소 확인.
새로 발견한 것은 모두 🟡(5건)이며 PR을 막지 않는다.

| 심각도 | 개수 |
|---|---|
| 🔴 차단 | 0 |
| 🟠 수정 필요 | 0 (지난 Q-1은 정식 구현 첫 작업으로 이월, Q-2는 해소) |
| 🟡 개선 권장 (새 이슈) | 5 — PR 전 PM 처리 2 (N3·N4), 정식 전 3 (N1·N2·N5) |
| 설계 이슈 | 새 것 없음. D-1 결정됨((b)안), D-2·D-3은 Phase 0~1 스키마 제안서로 이관(DBA §11.5) |

## R1. 실행 결과 (직접 실행, Node 22.16.0, DB: Docker `127.0.0.1:3307`, 루트 `.env`만 있음·`apps/api/.env` 없음)

| 명령 | 결과 |
|---|---|
| `corepack pnpm --filter @academy/api typecheck` | 통과 (exit 0) |
| `corepack pnpm --filter @academy/api lint` | 통과 (exit 0, 경고 없음) |
| `corepack pnpm --filter @academy/api test` | 통과 — 5 files / 42 tests |
| `corepack pnpm --filter @academy/api test:e2e` | 통과 — 2 files / 11 tests, `[globalSetup] academy_test 적용할 마이그레이션 없음 → migrate 건너뜀 (이력 0건)`. **4회 연속 실행 모두 통과**(실제 교착 테스트 안정) |
| `corepack pnpm --filter @academy/api build` | 통과. `dist`에 `app.*`, `main.js`, `db/{database,db.module,env,transaction}.js`, `db/schema/{_columns,index}.js`만 존재 — PoC 산출물 없음 |
| e2e 전후 테이블 (읽기 조회 `information_schema.tables`) | 전: `academy_dev`·`academy_test` 모두 0개 → 4회 실행 후: 모두 0개. `e2e_deadlock_probe_*` 잔여 없음 |

추가 확인 (제품 코드 변경 없음)
- **drizzle-kit CJS 로더 경로**: 스크래치 폴더의 설정 파일에서 `src/db/env.ts`를 import해 `drizzle-kit check` 실행 → 로더 안에서 `import.meta.dirname = undefined`, `import.meta.url = file://...`(실측). `LOCAL_ENV_FILES`가 `apps/api/.env`, 루트 `.env`로 올바르게 계산되고 `resolveDatabaseUrl()` = `mysql://academy:***@127.0.0.1:3307/academy_dev`. 실제 `apps/api/drizzle.config.ts`로도 `drizzle-kit check` → "Everything's fine".
- **실행 위치 무관 + 빌드 산출물**: 루트에서 `PORT=39181 node apps/api/dist/main.js` → `/health` 200(`dist/db/env.js` 기준 `../..` = `apps/api` 정상). SIGTERM → 프로세스 정상 종료.
- **listen 실패 경로**: 같은 포트로 두 번째 기동 → `EADDRINUSE`로 종료(멈추지 않음).
- **production 분기**: `env -i NODE_ENV=production`, cwd `/private/tmp`에서 기동 → `.env`를 읽지 않고 `DB 접속 정보가 없습니다...`로 기동 실패(메시지에 접속 정보 없음).
- **테스트 DB 안전장치 우회 가능성**: mysql2 3.24.6 `ConnectionConfig.parseUrl`(`connection_config.js:334-359`)은 `host`·`port`·`database`·`user`·`password`를 쿼리 파라미터로 덮어쓰지 않음 → `?host=원격`, `?database=academy_dev`로 우회 불가. 호스트 검사는 정확 일치(`127.0.0.1`/`localhost`/`[::1]`/`::1`)라 `127.0.0.1.evil.com` 같은 값도 거부. `TEST_DATABASE_URL`이 없을 때는 `DATABASE_URL`을 무시하고 `DB_NAME=academy_test`로 만들므로 `apps/api/.env`의 개발 DB URL이 테스트로 새지 않음. `setupFiles`가 검사를 통과한 바로 그 URL을 `DATABASE_URL`로 넣는다. 참고: `?socketPath=` 쿼리는 mysql2가 받아들여 호스트 대신 로컬 소켓으로 붙을 수 있으나 로컬 한정이고 DB 이름 검사는 그대로라 위험 낮음(이슈 아님).
- **QA 실수 기록**: 위 확인 중 `drizzle-kit check`(실제 설정)가 `apps/api/drizzle/meta/_journal.json`(빈 entries)을 **생성**했다. 생성 직후 내용 확인(`{"version":"7","dialect":"mysql","entries":[]}`) 후 QA가 만든 파일·폴더만 삭제해 원상 복구함(`git status`에 흔적 없음). 이 동작 자체는 N1로 기록.

## R2. 지난 항목 판정

### PR 병합 전 항목

| 항목 | 판정 | 근거 |
|---|---|---|
| Q-3 `src/poc` dist 포함 (agy #1) | **해소** | `src/poc/**`, `src/db/poc/**`, PoC 스키마·마이그레이션·`test/support/**` 삭제. `tsconfig.build.json` exclude 원래대로. 빌드 산출물에 PoC 없음(R1) |
| Q-4 요구사항 변경 혼합 커밋 | **해소 (조건부)** | HEAD `6aee840`이 요구사항 전용 커밋. 단 작업 폴더에 `docs/pm/requirements.md` 추가 변경(원장의 강의실 기본 정보 수정·담당 강사 변경·알림, +3줄)이 또 있음 → R3 N3 |
| Q-5 engines (DBA D12) | **해소** | 루트 `package.json` `"node": ">=22.12"`. 참고: `.nvmrc`는 `22` 그대로 → R3 N4 |

### A1~A3·A5 대응 항목

| 항목 | 판정 | 근거 |
|---|---|---|
| Q-2 / agy #3 `runInTransaction`에 tx 전달 | **해소** | `transaction.ts:54-61` 첫 인자 `Database`(= `MySql2Database & { $client }`) → tx는 `$client`가 없어 컴파일 오류. `transaction.spec.ts:95`·`db.e2e-spec.ts:133`의 `@ts-expect-error`가 typecheck 통과 = 실제로 오류가 남을 확인. 런타임 `instanceof MySqlTransaction` → `TypeError`, 실제 tx로 e2e 확인(안쪽 콜백 미실행) |
| Q-6 / agy #4 시간대 실패 로그 | **해소** | `database.ts:57-66` errno·code만 `Logger.error`, 연결 폐기. 단위(가짜 연결, 값 미포함) + e2e(`No/Such_Zone` → errno 1298, 값이 로그에 없음, 그 연결의 쿼리 실패) |
| Q-8 / agy #2 URL 규칙 중복·cwd 의존 | **해소** | 단일 `src/db/env.ts`를 `main.ts`·`db.module.ts`·`drizzle.config.ts`·`test-database-url.ts`가 사용. 파일 위치 기준 `apps/api/.env` → 루트 `.env`, 기존 값 미덮기(`process.loadEnvFile`), production 건너뜀, `MARIADB_HOST` 반영. drizzle-kit CJS 경로 실측(R1) |
| Q-11 e2e afterAll 정리 실패 시 앱 미종료 | **해소** | `db.e2e-spec.ts:41-49` `try/finally`로 `app?.close()` 보장. PoC 픽스처 삭제로 FK 역순 정리 문제 자체가 사라짐 |
| agy #5 빈 문자열 env | **해소** | `env.ts:46-49` 빈 값·공백 = 미설정. 단위 테스트 있음. (비밀번호는 trim하지 않음 — 의도에 맞음) |
| agy #6 `maxAttempts` 검증 | **해소** | `transaction.ts:62-65` 정수 ≥ 1 아니면 실행 전 `RangeError`. 0·-1·1.5·NaN·Infinity 테스트 |
| agy #7 테스트 DB 호스트·`_test` 검사 | **해소** | `test-database-url.ts:20-37` `_test` 단독 거부, 로컬 호스트만(원격은 `ALLOW_REMOTE_TEST_DB=true`). URL 파싱 실패 메시지에 원문(비밀번호) 미포함 테스트. 우회 가능성 검토(R1) |
| agy #8 `.env.example` 주석 불일치 | **해소** (앞 절반) | `TEST_DATABASE_URL` 주석 처리 + 안전장치 설명. 뒤 절반(앱 계정 DDL 권한·init SQL 치환)은 실서버 이전 시 DBA 항목으로 이월(orm.md C2-3) — 로컬 전용이라 수용 |
| agy #9 listen 실패 시 close | **해소** | `main.ts:16-22` + 실측(R1) |
| agy #10 / Q-13 PoC `_conn.ts` | **해소** | 파일 삭제 |
| Q-12 DB 안전장치가 e2e에만 | **미해소 (정식 전 유지)** | 코드 변경 없음, orm.md C2-5에 규칙·검토 항목으로 기록됨. 현재 DB에 붙는 단위 테스트 없음(확인함) — PR을 막지 않음 |

### 정식 구현으로 이월된 항목 (PR과 무관, 추적만)
- 🟠 Q-1 `DrizzleQueryError` params 로그 노출 — orm.md C2-1에 첫 작업으로 기록. **정식 구현 첫 PR에서 재검사.**
- 🟡 Q-7(풀 설정·기동 확인), Q-9(연결 콜레이션), Q-10(`notification.academy_id`), Q-14(lint 대상에 설정 파일 미포함 — 역할 문자열 부분은 PoC 픽스처 삭제로 해소) — orm.md C2·DBA §11.5에 기록 확인.

## R3. 새 이슈 (이번 수정으로 생긴 것·남은 것)

### 🟡 N1 [정식 전] `drizzle-kit check`도 빈 `drizzle/meta/_journal.json`을 만든다
- 파일: `apps/api/drizzle.config.ts:13-16` (주석), `docs/dba/changes/2026-11-30-poc-drizzle.md` §11.2
- 문제: 문서는 "빈 스키마에서도 **generate**는 journal을 만든다 → 삭제함"이라고만 적고, 설정 주석은 "generate·check는 DB에 접속하지 않는다"고 한다. 실측으로 **`check`도** `out` 폴더가 없으면 `drizzle/meta/_journal.json`(entries 빈 배열)을 만든다. 누가 check를 돌린 뒤 이 파일을 함께 커밋하면 "마이그레이션은 제안서 승인 후에만 생성" 규칙과 어긋나는 빈 폴더가 main에 들어간다. 기능 영향은 없다(globalSetup은 항목 0개면 건너뜀 — `countJournalEntries`로 확인).
- 확인: `apps/api/drizzle`가 없는 상태에서 `corepack pnpm --filter @academy/api exec drizzle-kit check` → `ls apps/api/drizzle/meta`.
- 권장: 설정 주석·DBA 문서에 "check도 journal을 만든다(빈 것이면 커밋하지 말 것)" 추가. PR 스테이징 시 `apps/api/drizzle/`이 없는지 확인(현재 없음).
- 담당: dba

### 🟡 N2 [정식 전] 교착 테스트 임시 테이블이 비정상 종료 시 남고, 다음 실행이 치우지 않는다
- 파일: `apps/api/test/db.e2e-spec.ts:31-32, 41-49, 170-174`
- 확인된 정상 동작: 이름 `e2e_deadlock_probe_<pid>_<ms>`(최대 약 40자 < 64), `CREATE` 성공 직후에만 `probeCreated = true`, `afterAll`이 **자기 이름의 테이블만** `DROP TABLE IF EXISTS`(식별자 이스케이프), 정리 실패해도 `app.close()`. 4회 실행 후 잔여 0개(R1).
- 문제: 프로세스가 강제 종료(Ctrl+C 두 번, 타임아웃 kill, 워커 크래시)되면 `afterAll`이 돌지 않아 `academy_test`에 테이블이 남는다. 이름이 매번 달라 다음 실행이 지우지 않으므로 누적된다. DBA가 확인한 "academy_test 테이블 0개" 상태가 깨지고, 향후 globalSetup TRUNCATE 방식(orm.md C2-6)·스키마 비교 때 잡음이 된다. 또 이 테스트는 앱 계정의 `CREATE/DROP` 권한에 의존한다(나중에 테스트 계정 권한을 줄이면 실패).
- 권장: globalSetup에서 `information_schema.tables`의 `e2e_deadlock_probe\_%` 중 오래된 것만 지우거나(접두어 한정), 최소한 orm.md 부록에 수동 정리 방법과 권한 의존을 기록.
- 담당: backend

### 🟡 N3 [PR 전, PM] 작업 폴더에 요구사항 문서 추가 변경이 섞여 있음
- 파일: `docs/pm/requirements.md:91-93` (미커밋 +3줄: 원장은 다른 강사 담당 강의실의 기본 정보만 수정, 담당 강사 변경, 지정·변경 시 알림)
- 문제: A7로 요구사항 커밋을 분리했지만 그 뒤의 결정이 또 미커밋으로 남아 있어, `git add -A`로 PR 커밋을 만들면 Q-4와 같은 혼합이 재발한다. 이 변경이 사용자 승인된 결정인지는 QA가 확인하지 못함 — **확인 필요**. 미커밋 `docs/designer/`, `docs/pm/memory.md`도 PR 범위에 넣을지 PM 판단.
- 권장: PR 커밋에서 제외하고 별도 커밋(요구사항 결정 기록)으로.
- 담당: PM

### 🟡 N4 [PR 전, PM/dba] 문서 상태·안내 문구 불일치 (소소)
- `docs/dba/changes/2026-11-30-poc-drizzle.md:3` 문서 상태가 `초안`인데 §11에 "§9 1~5 모두 승인"이 있고, `apps/api/src/db/schema/_columns.ts:4` 주석은 "§9 — 승인됨"을 근거로 든다. → PM이 문서 상태 표기를 갱신(CLAUDE.md: 문서 상태는 PM 소관).
- 루트 `.env.example:1` "apps/api/drizzle.config.ts가 읽는다" → 이제 앱(`main.ts`)·e2e도 읽는다(`env.ts`). 문구 갱신 권장 (dba).
- `.nvmrc`가 `22` → nvm은 설치된 22.x 중 최신을 고르므로 22.12 미만이 깔린 PC에서는 engines와 어긋날 수 있다. `22.12` 이상으로 명시 권장 (PM, 루트 파일).
- `docs/backend/decisions/orm.md` 본문 B1~B5에 삭제된 파일 경로(`src/poc/...`, `test/poc-drizzle.e2e-spec.ts` 등)와 옛 동작("main.ts는 apps/api/.env가 있으면 읽는다", "src/poc는 빌드에 포함")이 남아 있으나, 상단·부록에 "확정 전 기록, PoC 코드는 보관 브랜치에만"이 명시돼 있어 **수용**(링크 깨짐이지만 의도된 이력).

### 🟡 N5 [정식 전] `loadLocalEnv()`는 모든 import가 평가된 **뒤에** 실행된다
- 파일: `apps/api/src/main.ts:1-6`
- 문제: ESM의 `import`는 끌어올려져 `AppModule`·`DbModule` 등 모든 모듈이 먼저 평가되고 그다음 `loadLocalEnv()`가 실행된다. 지금은 env를 읽는 곳이 모두 함수 안(팩토리·`bootstrap`)이라 **문제 없음**(grep 확인: 모듈 최상위에서 `process.env`를 읽는 코드 없음). 정식 구현에서 모듈 최상위 상수(`const SECRET = process.env.JWT_SECRET`)나 데코레이터 인자에서 env를 읽으면 로컬에서 `.env` 값이 반영되지 않는 버그가 된다.
- 권장: `main.ts` 첫 줄을 부수효과 import(`import './load-env.js'`, 그 파일에서 `loadLocalEnv()` 호출)로 바꾸거나, "env는 함수 안에서만 읽는다" 규칙을 backend 코딩 규칙(orm.md C2-5)에 추가. `@nestjs/config` 도입(C2-4) 때 함께 정리.
- 담당: backend

## R4. main 결과물 점검

| 항목 | 결과 |
|---|---|
| PoC 잔재 (코드 참조) | 없음. `apps/api/src`·`test`에서 PoC 모듈·스키마 import 없음. 남은 "PoC" 단어는 근거 주석(실측 출처)과 `schema/index.ts`의 보관 브랜치 안내뿐 |
| 문서 링크 | 코드 주석이 가리키는 `docs/dba/changes/2026-11-30-poc-drizzle.md` §3.6·§8·§9, `2026-11-30-orm-review.md` 모두 존재. orm.md 본문 옛 경로는 N4 참고 |
| 마이그레이션 폴더 | `apps/api/drizzle/` 없음 (정상 — Phase 0~1 제안서 승인 후 생성). globalSetup이 없을 때 건너뜀 확인 |
| 비밀값 | 없음. `.env.example`(루트·api) 예시값 `change-me`, `.env`·`.env.*`는 gitignore(`!.env.example`만 예외). 로그·오류 메시지에 URL·비밀번호 미포함(테스트로 고정) |
| `_columns.ts` ↔ CLAUDE.md | 준수 — 부호 있는 BIGINT PK·FK(`mode: 'number'`, ERD "PK는 BIGINT AUTO_INCREMENT", orm-review "UNSIGNED 섞지 않음"), DATETIME UTC(`mode: 'date'` + 세션 `+00:00`), 토큰류 `utf8mb4_bin`(`binVarchar`), `updated_at` `$onUpdate`(DBA §9-1 승인 — raw SQL UPDATE는 직접 설정 규칙), JSON 방어형 customType(§9-2 승인). DATE·TIME 헬퍼는 없음(필요 시 `date/time(mode:'string')` 직접 사용 — 규칙은 주석에 있음). PoC 임시값 없음 |
| `db.query` 금지 | `drizzle({ client: pool })`(schema·mode 없음), e2e `@ts-expect-error`로 타입 차단 고정. CLAUDE.md ORM 항목에도 반영 |
| ESM `.js` import, `import.meta.dirname`, TS 6 | 준수. `env.ts`의 `import.meta.url` 대체는 drizzle-kit CJS 로더 때문(실측 근거 주석 있음) |
| 의존성 | `@nestjs/drizzle 0.0.2`, `drizzle-orm 0.45.4`, `mysql2 3.24.6`, `drizzle-kit 0.31.11` 정확한 버전 고정. lock 반영 확인 |

## R5. 재검사 필요 여부

- 이 PR: **재검사 불필요.** N1~N5는 🟡이고 PR 전 처리 대상(N3·N4)은 PM의 스테이징·문서 표기 작업이라 코드 재검사 대상이 아니다.
- 정식 구현 첫 PR에서 재검사: Q-1(🟠 params 로그), N5(env 로드 순서), Q-7, Q-12, N2.

---

# 재검사 2회차 (Copilot 리뷰 반영) — 2026-12-01

- 대상: `poc/drizzle` HEAD `b31ea19`(PR #1) + 미커밋 변경 (`apps/api/src/db/env.ts`·`env.spec.ts`, `apps/api/test/setup/{test-database-url,global-setup,test-database-url.spec}.ts`, `apps/api/test/db.e2e-spec.ts`, `docs/backend/memory.md`)
- 원격 커밋 확인: `621c8bd`(api `.env.example`의 `DATABASE_URL` 주석 처리), `31d8a95`(orm.md A2 "import 예정" → drizzle.config.ts 사용 완료로 정정), `b31ea19`(DBA 문서: generate·check 모두 빈 journal 생성, 커밋 금지) — 모두 1줄 문서·예시 변경, 내용이 실제 코드와 일치함(`drizzle.config.ts`가 `src/db/env.ts`를 import하는 것 확인)

## 요약

| 구분 | 건수 |
|---|---|
| 🔴 차단 | 0 |
| 🟠 수정 필요 | 0 |
| 🟡 개선 권장 (새 이슈) | 2 (M1 dba, M2 backend 문서) |
| 🟡 남은 이전 이슈 | N3(요구사항 미커밋 혼입, PM) 재발, N1 일부(설정 주석) |
| 설계 이슈 | 없음 |

**결론: 커밋 가능.** 코드 변경은 정확하고 안전장치를 우회하지 않는다. N2·N4 해소. 커밋 시 N3(범위 밖 문서) 제외만 주의.

## S1. 실행 결과 (직접 실행, DB: Docker `127.0.0.1:3307`)

| 명령 | 결과 |
|---|---|
| `corepack pnpm --filter @academy/api typecheck` | 통과 |
| `corepack pnpm --filter @academy/api lint` | 통과 (출력 경고 없음) |
| `corepack pnpm --filter @academy/api test` | 통과 — 5 files / **61 tests** (1회차 42) |
| `corepack pnpm --filter @academy/api test:e2e` | 통과 — 2 files / 11 tests, `[globalSetup] academy_test 남은 교착 probe 테이블 0개 삭제` → `적용할 마이그레이션 없음 → migrate 건너뜀` |
| 같은 명령 (잔여 probe 재현 후) | 통과 — `남은 교착 probe 테이블 1개 삭제` |
| `corepack pnpm --filter @academy/api build` | 통과, `dist`에 test 산출물 없음 |
| 테이블 수 (`information_schema.tables` 읽기 조회) | 전: `academy_dev`·`academy_test` 0개 → 후: 둘 다 0개 |

추가 확인 (제품 코드 변경 없음)
- **잔여 probe 정리 실측**: 강제 종료로 남은 상황을 흉내 내려고 `academy_test`에 `e2e_deadlock_probe_99999_1764547200000`을 `CREATE TABLE`(QA가 만든 유일한 객체) → e2e 실행 시 globalSetup이 1개 삭제 → 실행 후 0개. QA는 DROP을 직접 실행하지 않음.
- **LIKE ESCAPE 의미**: 읽기 전용 식 평가 `SELECT 'e2eXdeadlockXprobeX1_2' LIKE 'e2e!_deadlock!_probe!_%' ESCAPE '!'` → 0, `'e2e_deadlock_probe_1_2'` → 1. 현재 `sql_mode`에 `NO_BACKSLASH_ESCAPES` 없음 — `!` 사용으로 어느 쪽이든 무관. `ESCAPE`를 placeholder로 넘겨도 MariaDB가 받아들임(실측 성공).
- `apps/api/drizzle/` 없음 확인(실행 후에도 생성 안 됨). drizzle-kit은 실행하지 않음.

## S2. 변경 검사

### DB_NAME 검증 (`src/db/env.ts:51-82`)
- `^[A-Za-z0-9_]+$`, 빈 값은 `read()`가 미설정 처리 → 기본 `academy_dev`. `#`·`?`·`/`·공백·`-`·비ASCII 거부, 테스트 있음(`env.spec.ts:50-65`).
- 오류 메시지에 값·비밀번호 미포함 — 적절. 문구의 "루트 .env의 DB_NAME"은 `apps/api/.env`·셸 환경변수에서 온 값일 수도 있어 약간 좁지만 이슈 아님.
- `DATABASE_URL`·`TEST_DATABASE_URL` 경로는 검사하지 않음(주석·테스트로 명시). 테스트 경로는 `DB_NAME: 'academy_test'`를 고정 전달하므로 사용자 `DB_NAME`과 무관하고, `_test`+로컬 호스트 안전장치는 그대로 적용 — **우회 없음**.
- `drizzle.config.ts`는 `resolveDatabaseUrl()` 예외를 모두 삼켜 빈 URL로 둔다 → M1.

### 잔여 probe 정리 (`test/setup/test-database-url.ts:60-88`, `global-setup.ts:49-81`)
- 다른 테이블을 지울 가능성: ① `table_schema = DATABASE()` + `BASE TABLE`만(뷰 제외) ② LIKE에서 접두사의 `_`를 `!`로 이스케이프 ③ JS 정규식 `^e2e_deadlock_probe_\d+_\d+$`(`m` 플래그 없음, 앵커 양끝)로 재필터 ④ `sql.identifier`로 이스케이프한 `DROP TABLE IF EXISTS`. 업무 테이블·`__drizzle_migrations`·유사 이름이 걸릴 경로 없음. 경계 테스트 7건(`test-database-url.spec.ts:83-92`) 적절.
- 안전장치 순서: `resolveTestDatabaseUrl()`(이름 `_test` + 로컬) 통과 URL로만 접속 → `SELECT DATABASE()`가 URL의 DB 이름과 같고 `_test`로 끝나는지 재확인 → 그 뒤에만 DROP. **우회 없음.**
  - 참고(이슈 아님): `dbName`은 디코딩하지 않은 `pathname`이라 `TEST_DATABASE_URL`에 `%5F` 같은 인코딩이 있으면 재확인이 실패해 중단된다 — 안전한 쪽으로 실패.
- spec과 setup이 같은 상수·함수(`deadlockProbeTableName`)를 공유해 이름 형식이 어긋날 여지 없음. 이름 길이 최대 약 40자(< 64).
- 동시 실행 시 다른 실행의 probe를 지울 수 있음 — 주석에 "e2e는 직렬 실행 전제"로 명시. 로컬 개발 전용이라 수용.
- 오류 문구: 재확인 실패 메시지에 현재 DB 이름만 포함(비밀값 없음) — 적절.

### `docs/backend/memory.md` → M2

## S3. 이전 항목 재판정

| 항목 | 판정 | 근거 |
|---|---|---|
| **N2** 교착 probe 잔여 | **해소** | globalSetup이 접두사+형식 일치 테이블만 정리, 잔여 재현 후 실측 삭제(S1). 앱 계정 CREATE/DROP 권한 의존은 남음(로컬 전용, 기록만) |
| **N4** 문서 상태·안내 문구 | **해소** | 현재 커밋 기준 `docs/dba/changes/2026-11-30-poc-drizzle.md:3` = `승인됨 (2026-12-01)`, `.nvmrc` = `22.12`(루트 engines `>=22.12`와 일치), 루트 `.env.example:1` = "apps/api(앱·e2e 테스트·drizzle.config)가 읽는다". 모두 `1ca52c5`에 반영됨 |
| N1 check가 journal 생성 | **대부분 해소** | DBA 문서 §11.2에 "generate·check는 … journal을 만든다 → 삭제하고 커밋하지 말 것"(`b31ea19`). `drizzle.config.ts:16` 주석에는 아직 없음(🟡, dba, 급하지 않음) |
| N3 요구사항 문서 혼입 | **재발 (내용 다름)** | 1회차의 +3줄은 `605e78b`로 별도 커밋됨. 현재 작업 폴더에 `docs/pm/requirements.md:93` 미커밋 1줄(이전 담당 강사에게도 알림), `docs/pm/memory.md` 변경, `docs/designer/` 미추적 → PR 커밋에서 제외 필요(PM) |
| N5, Q-1, Q-7, Q-12 | 변동 없음 | 정식 구현 첫 PR에서 재검사 |

### 1회차 서술 정정
- R2 표 Q-5 행(위 221행)의 "참고: `.nvmrc`는 `22` 그대로 → R3 N4"는 1회차 당시 미커밋 상태 기준이다. **현재 커밋(`1ca52c5` 이후) 기준 `.nvmrc`는 `22.12`** 이므로 해당 참고는 더 이상 맞지 않음.
- R3 N4의 "문서 상태가 `초안`"·"`.nvmrc`가 `22`"·루트 `.env.example` 문구 지적도 위 S3대로 모두 해소됨.
- R3 N1의 "문서는 generate만 적었다"는 `b31ea19`로 해소됨.
- R3 N2의 "다음 실행이 치우지 않는다"는 이번 변경으로 해소됨.

## S4. 새 이슈

### 🟡 M1 [정식 전] `drizzle.config.ts`가 DB_NAME 검증 오류를 삼킨다
- 파일: `apps/api/drizzle.config.ts:24-30` (`databaseUrlOrEmpty`의 `catch {}`)
- 문제: generate·check를 위해 접속 정보 없음 예외를 빈 URL로 바꾸는데, 새로 생긴 DB_NAME 형식 오류도 같이 삼킨다. `DB_NAME=academy-dev`로 `drizzle-kit migrate`를 돌리면 "DB_NAME은 영문자·숫자·밑줄…" 대신 빈 URL에 대한 drizzle-kit 오류가 난다(정확한 문구는 **확인 필요** — migrate는 실행하지 않음). 잘못된 DB에 적용되지는 않으므로 안전 문제는 아니고 진단성 문제.
- 권장: catch에서 "접속 정보 없음" 경우만 빈 값으로 두고 나머지는 다시 던지거나, migrate 명령일 때는 예외를 그대로 노출.
- 담당: dba

### 🟡 M2 [문서] `docs/backend/memory.md` 소소한 부정확
- 작업 로그 마지막 줄 ".env.example·orm.md는 사용자가 원격에서 처리(b31ea19)" → 실제 커밋은 `621c8bd`(.env.example)·`31d8a95`(orm.md)이고 `b31ea19`는 DBA 문서.
- 미해결 질문의 "루트 `engines` `>=22.12` 명시 검토"는 이미 반영됨(루트 `package.json`) — 체크 처리 필요.
- 담당: backend (메모리라 PR을 막지 않음)

## S5. 재검사 필요 여부
- 이 PR: **재검사 불필요, 커밋 가능.** M1·M2·N1 잔여는 🟡. 커밋 시 범위 밖 파일(`docs/pm/requirements.md`, `docs/pm/memory.md`, `docs/designer/`) 분리만 PM이 확인.
- 정식 구현 첫 PR에서 재검사: Q-1(🟠), N5, Q-7, Q-12, M1.
