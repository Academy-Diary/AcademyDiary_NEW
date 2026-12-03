# DBA 메모리

## 현재 상태
- **ERD v1.1 승인됨 (2026-12-02)** (`docs/dba/erd.md`) — Phase 0~1 초기 스키마 제안서(C-1~C-25) 반영, 변경 이력 표 신설
- ORM: **Drizzle 0.45.x 채택 확정 (2026-12-01)**. PoC 결과 §9 제안 1~5 승인. PR (b)안: PoC 코드는 `poc/drizzle-archive`(f8d2991)에만 보관
- **PoC 정리 완료 (2026-12-01, 브랜치 `poc/drizzle`, 미커밋)** — 결과 문서 `docs/dba/changes/2026-11-30-poc-drizzle.md` §11
  - 삭제: `src/db/poc/**`, `drizzle/0000_poc_init.sql`·`meta/**`(drizzle 폴더 없음), schema의 PoC 테이블 4파일·`enums.ts`
  - 남김: `schema/index.ts`(빈 진입점 `export {}`), `schema/_columns.ts`(idPk·bigintRef·utcDatetime·createdAt·updatedAt·binVarchar·jsonColumn)
  - `drizzle.config.ts` → backend `src/db/env.ts`의 `loadLocalEnv()`·`resolveDatabaseUrl()` 사용(QA Q-8 해소). 접속 정보 없으면 빈 URL
  - 루트 `docker-compose.yml`(mariadb:11.8.10), 루트 `.env.example`, 로컬 `.env`(이 PC `MARIADB_PORT=3307`)는 그대로
- 로컬 DB: 컨테이너 `academy-diary-mariadb-1` 실행 중(127.0.0.1:3307). `academy_dev`·`academy_test` 모두 **① `0000_account_core` 적용됨**(2026-12-03, 테이블 6 + 이력, 업무 행 0), `academy_poc_scratch` 삭제·권한 회수
- **Phase 0~1 초기 스키마 제안서 승인됨 (2026-12-02, U1~U13 모두 추천안)** — `docs/dba/changes/2026-12-01-phase1-initial-schema.md` (11.1 결정 기록). 스키마 TS·마이그레이션·DB 변경 아직 없음
- **QA M1 해소 (2026-12-02, 브랜치 `feat/0-5-b2-db`, 미커밋)** — `drizzle.config.ts`가 `isMissingDatabaseConfigError`일 때만 빈 URL, 나머지(DB_NAME 형식 등)는 재throw. 연결 콜레이션 판단 주석 추가
- **① `0000_account_core` generate·검토 완료, 미적용 (2026-12-03, 브랜치 `feat/1-1-d1-account-core`, 미커밋)** — 기록 `docs/dba/changes/2026-12-03-0000-account-core.md`
  - 스키마 `schema/account.ts`(user·academy·family·academy_member), `schema/auth.ts`(auth_session·refresh_token), `schema.spec.ts`(규칙 검사 9건)
  - `drizzle/0000_account_core.sql` + meta (`when` 1796259589973). 재generate 무변경, check 정상
  - **academy_test 적용 완료(2026-12-03, PM 지시)**: 4.3 확인 통과, 제약 거부 실측 R1~R19·Y3 전부 기대대로(기록 4.4, 트랜잭션 ROLLBACK). **academy_dev 적용 완료(2026-12-03, PR #17 병합 직후 main 99f704b)** — 덤프 `~/academy-diary-backups/academy_dev-20261203T060700Z.sql`(빈 DB), 4.3 확인·check 통과, DDL이 academy_test와 같음(기록 4.5)
  - Q-D1-1 결과: FK 자동 인덱스는 뒤이은 CREATE INDEX(같은 앞부분 열) 때 **제거됨** → 중복 없음, SQL 순서 조정·재적용 안 함
  - 되돌리기 SQL `DROP FOREIGN KEY IF EXISTS`(agy Low), Y-3 만료 세션 픽스처 주의를 `auth.ts` 주석·기록 4.4에. Y-1 e2e 테스트는 `apps/api/test/`가 DBA 범위 밖 → tester에 표 이관 권고
- **D2 시드 구현 완료, 미실행·미커밋 (2026-12-03, 브랜치 `feat/1-1-d2-seed`)** — `apps/api/src/db/seed/`(guard·sample-data·seed·cli + spec 2), api `package.json` `db:seed`·`db:seed:sample`(nest build → `node dist/db/seed/cli.js`), `.env.example` `SEED_*` 3줄
  - `db:seed` 운영자 1명(`SEED_ADMIN_PASSWORD` 필수, 아이디 `SEED_ADMIN_LOGIN_ID` 기본 admin). `db:seed:sample` 학원 5(승인 2·대기·반려·정지)·가족 2·계정 15, 비밀번호 `SEED_SAMPLE_PASSWORD` 하나. 세션 state 9개 중 8개는 로그인으로, `MEMBERSHIP_INACTIVE`는 수동 SQL(teacher_leaving)
  - 안전장치: production 거부, DB `academy_dev`·로컬 호스트만, 비밀번호는 shared `passwordSchema` 검사, 멱등(운영자 있으면 건너뜀 / 샘플 전부 있으면 건너뜀·일부만 있으면 오류)
  - **academy_dev 쓰기는 PM 지시 대기** — INSERT 경로(CHECK·FK 통과)는 아직 DB 실측 안 함
  - QA 통과(🟡5·⚪8) 반영 완료 — 기록 문서 `docs/dba/changes/2026-12-03-d2-seed.md`(실행 순서·계정 표·L-S6d 수동 SQL·편차·되돌리기). 시각 순서 `SAMPLE_TIMELINE`, 운영자 역할 확인·이메일 충돌 안내, 역할·상태 상수, production 대소문자 무관·DB 이름 원문 비교
- 다음: PM 지시 시 academy_dev에 `db:seed` → `db:seed:sample` 실행·확인. ②~⑤는 1-2·1-3·1-4·1-6 승인 때마다
- 0-3 공통 API 규칙 `docs/backend/api/00-common.md` 승인됨, main 병합(PR #5)

## 결정 사항 (승인됨)
- MariaDB 단일. 학원 범위 데이터는 `academy_member.id` 참조.
- 로컬/테스트 DB는 Docker MariaDB 11.8 LTS, `utf8mb4_uca1400_ai_ci`, 토큰류 `utf8mb4_bin`
- DATETIME=UTC, DATE·TIME=KST. 트랜잭션 READ COMMITTED + 1213·1020 재시도
- C1~C7: 제약 이름 명시, RC, 시각 규칙, DBA만 최신 main 위에서 generate, 적용 파일 수정 금지, ENUM 끝에만 추가, bin 콜레이션 customType
- 위치: 스키마 `apps/api/src/db/schema/**`, 마이그레이션 `apps/api/drizzle/**`, 설정 `apps/api/drizzle.config.ts`, 루트 compose (CLAUDE.md 반영됨)
- 스키마는 Phase별로 필요한 테이블만 추가

- (2026-12-01 승인) `updated_at`은 `$onUpdate`(raw UPDATE는 직접 설정), JSON customType 유지, 마이그레이션 작은 단위 + `academy_test` 먼저 적용·적용 전 덤프, FK 자동 인덱스(`fk_` 이름) 허용·조회용은 `ix_` 명시, PoC 마이그레이션 폐기
- drizzle.config 접속 규칙 = `src/db/env.ts` 단일 기준 (함수 이름·경로는 backend와 합의한 계약). 테스트 DB migrate는 `DB_NAME=academy_test`

- (2026-12-02 승인, 초기 스키마 U1~U13) 기능 단위 마이그레이션 5개, 학원 경계 = academy_id가 원래 있으면 복합 FK·없으면 서비스 검증+404 테스트, phone UNIQUE 없음, 가입 시 이메일 인증 없음·재설정 6자리 코드 HMAC, password_must_change, 감사 이력은 1-6, billing_mode는 Phase 5·academy_checkin_enabled는 Phase 3, academy_review_history, notification.type VARCHAR, 알림 보관 1년, 약관·동의 기록은 1-4 때 스키마 추가(요구사항 반영됨), 시드 경로 `apps/api/src/db/seed/**` DBA 범위(CLAUDE.md 반영됨)
- (2026-12-02 승인) 소프트 삭제 없음, ON DELETE 기본 RESTRICT·CASCADE는 auth_session/refresh_token/email_token/device_token, 식별자 정규화(login_id·email 소문자, 코드류 대문자)+bin+CHECK, 연결 SET NAMES uca1400(Q-9), notification.academy_id NULL

- (2026-12-03 PM 결정, D1) Q-D1-1 A(academy_test 적용 때 중복 인덱스 확인 후 필요 시 dev 적용 전 SQL 순서 조정 → 실측 결과 불필요), Q-D1-2 `schema.spec.ts` PR 포함, Q-D1-3 `refresh_token.used_at` 초 단위 유지 동의(backend 전달됨)
- (2026-12-03 DBA 의견) api lint 범위에 `drizzle.config.ts` 포함(B5 Q4) 동의 — 단 tsx CJS 로더로 읽히므로 `import.meta.dirname` 강제·`./src/db/env.js` import를 바꾸는 규칙은 이 파일만 예외

- (2026-12-03 사용자 결정, D1) academy_dev 적용은 **PR 병합 직후**(덤프 먼저, 기록 4.2), 제약 실측 22건(기록 4.4)의 e2e 이전은 **tester 담당**
- (2026-12-03 사용자·PM 결정, D2) 시드 계정 구성(운영자 + 15명) 승인, 실행은 **빌드 후 node**(tsx 미추가), 원격 호스트 거부 유지, 샘플 멱등 "전부 있으면 건너뜀·일부면 오류" 편차 승인(기록 문서 5장)

## DBA 제안 (미승인)
- 변경 제안 A(`bill_item` 중복 차감, 생성 컬럼 UNIQUE — D10에서 구현 가능 확인). 변경 제안 B는 초기 스키마로 대체·승인됨
- 의견서 §3.5 추가 CHECK들 (Phase 2 이후 테이블분)

## 확인된 사실 (2026-11-30 PoC 실측)
- Drizzle 0.45 MySQL `datetime`에 `onUpdateNow()` 없음(timestamp 전용) → `updated_at`은 `$onUpdate(() => sql\`CURRENT_TIMESTAMP\`)`, raw UPDATE는 갱신 안 됨
- mysql2 3.24.6 + MariaDB 11.8.10: 기본 `json()`도 객체 반환(드라이버 파싱). JSON 잘못 저장 → 4025
- RR + 잠금 전 일반 SELECT → 3번째 학부모 들어감(재현). RC는 안전
- 오류는 `DrizzleQueryError`, errno는 `e.cause.errno`. 1213·1020 재현됨(1020은 RR에서만)
- `sql<number>\`sum()\``은 실제 문자열 → `.mapWith(Number)` 필수. `count()`는 number
- 마이그레이터: 대기분 전부를 트랜잭션 1개로 실행하지만 DDL 암묵 커밋 → 파일 안 중간 실패 시 앞 문장 남고 이력 없음, 재실행 1050. 과거 시각 마이그레이션 조용히 건너뜀(재현)
- CHECK 식은 `\`테이블\`.\`컬럼\`` 한정으로 생성되나 MariaDB가 정규화해 수용. FK 자동 인덱스는 `fk_` 이름으로 생성(스냅샷에 없음)
- drizzle-kit `out` 절대 경로 버그(두 번째 generate 실패) → 상대 경로만
- drizzle-kit은 스키마를 CJS로 require → shared(ESM dist)는 Node 22.12+ `require(esm)` 필요, generate 전 shared 빌드 필요
- `generatedAlwaysAs(..., { mode: 'stored' })` → `GENERATED ALWAYS AS (...) STORED`, MariaDB 적용·UNIQUE 동작, 재generate 안정
- 이 PC 3306은 시스템 MySQL(`/usr/local/mysql`)이 사용 중
- (2026-12-01) drizzle-kit 0.31은 설정을 tsx CJS 로더로 읽음 → 설정에서 `import.meta.dirname` undefined. `./src/db/env.js` import는 동작(check·generate 확인)
- (2026-12-01) 빈 스키마에서도 `generate`는 `drizzle/meta/_journal.json`(entries [])을 만든다 → 지울 것
- (2026-12-01) DB 수준 GRANT는 `DROP DATABASE` 후에도 남는다 → DB 폐기 시 REVOKE 필요
- (2026-12-02) `utf8mb4_uca1400_ai_ci` 콜레이션 ID 2304 → mysql2 핸드셰이크(1바이트)로 지정 불가, `SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci, time_zone = ...` 한 문장 동작. bin에서 `x = LOWER(x)` CHECK가 대소문자를 실제로 구분(ci에선 무의미)
- (2026-12-02) 이 PC Docker 데몬이 꺼져 있을 수 있음 → `open -a Docker` 후 컨테이너 자동 기동(unless-stopped)
- (2026-12-02) M1 후 실측: `drizzle-kit check` 정상(exit 0), 접속 정보 없음(NODE_ENV=production+변수 해제)도 check exit 0, migrate는 `url: ''` 오류 exit 1. `DB_NAME=academy-dev`면 check·migrate 모두 env.ts 원문 오류로 exit 1
- (2026-12-02) **`drizzle-kit check`도 `drizzle/meta/_journal.json`(entries [])을 만든다** (generate뿐 아니라) → 실행 후 지울 것. 마이그레이션 폴더가 없으면 `migrate`는 "applying migrations..." 후 메시지 없이 exit 1, DB 변화 없음(academy_test 테이블 0 유지)
- (2026-12-02) drizzle 마이그레이터는 대기 마이그레이션이 없어도 `CREATE TABLE IF NOT EXISTS __drizzle_migrations`를 먼저 실행한다(dialect.js) → 저널만 있고 항목 0이면 이력 테이블이 생긴다. globalSetup의 "적용할 것 없으면 건너뜀"이 이를 막는다
- (2026-12-02) 연결 콜레이션(migrate·globalSetup은 SET NAMES 없음 → `utf8mb4_unicode_ci`): CREATE TABLE의 기본 콜레이션은 DB 기본(uca1400)을 따름, `컬럼 = '리터럴'`은 컬럼 콜레이션 우선(bin 값 vs 리터럴 비교가 대소문자 구분됨 실측). 영향은 리터럴끼리 비교·VIEW/TRIGGER/프로시저(생성 시 연결 콜레이션 저장)뿐 → 현재 조치 불필요, 그런 SQL은 COLLATE 명시
- (2026-12-03) user↔academy 순환 FK: 같은 파일에 두고 설정 콜백 반환 타입을 `MySqlTableExtraConfigValue[]`로 명시해야 TS7022가 안 남. drizzle-kit은 CREATE TABLE 전부 → FK ALTER → CREATE INDEX 순으로 생성. PK는 `CONSTRAINT \`<테이블>_id\` PRIMARY KEY`(MariaDB는 이름 무시)
- (2026-12-03) `uniqueConstraint.getName()` 타입이 `string | undefined`
- (2026-12-03 academy_test 실측) FK ALTER가 먼저 만든 자동 인덱스(fk_ 이름)는 같은 앞부분 열의 CREATE INDEX가 생기면 InnoDB가 제거한다 → drizzle 생성 순서(FK → INDEX) 그대로 둬도 중복 없음. SHOW CREATE TABLE은 ON DELETE RESTRICT(기본)를 표시하지 않음. CHECK의 `테이블`.`컬럼` 한정자는 저장 시 제거됨
- (이전 확인) innodb_snapshot_isolation 기본 ON(11.8), #6533은 MySQL 8만, MariaDB LTS 지원 기간

## 미해결 질문
- (1-2) notification 푸시 발송 상태·운영자 발송 기록 컬럼 / (1-4) 약관·개인정보·법정대리인 동의 기록 테이블 / (1-6) 비밀번호 초기화 감사 이력 테이블 — 각 설계 때 작은 개정으로
- ① generate 때 확인: user↔academy 순환 FK 생성 순서, 불리언 동치 CHECK·REGEXP CHECK 생성 SQL, 복합 FK가 uq_family_id_academy_id 참조, 생성 컬럼 STORED
- (2026-11-30 사용자 결정) 원장이 강사 기능 겸함 → `lecture.teacher_member_id`가 CHIEF 소속도 참조 가능해야 함. PoC 스키마는 역할 제한 없는 FK라 충돌 없음. Phase 2 스키마 때 확인
- 3306 시스템 MySQL 계속 사용 여부 (3307 유지 vs 3306 복귀)
- `quiz_answer` PK 방식, PoC 결과 §6의 ERD 미기재 타입들
- 청구서 취소 시 보강 미실시 차감을 다음 청구서로 재이월하는지 (변경 제안 A 형태 결정)
- `DRAFT` 청구서 재생성 시 기존 DRAFT 삭제 vs CANCELED
- 출석 인증번호 정규화 규칙 (Phase 3, 가족 코드·학원 키는 제안서에서 대문자 정규화로 제안)
- (낮음) migrate 연결에도 SET NAMES uca1400을 맞출지 — 현재 판단은 불필요. VIEW·TRIGGER를 도입하게 되면 재검토
- e2e 테스트 DB 격리 방식 (직렬 vs 워커별 DB — 워커별이면 앱 계정 DB 생성 권한 필요)

- (D2, QA Y-4) 시드 기대 state(`SAMPLE_USERS.expected`)와 판정 함수 대조 테스트 — **A4 PR 이후** backend에 권고(또는 academy_dev 실행 뒤 tester 15계정 로그인)
- (D2, QA S-2 → **1-4 설계 때 결정**) 만 14세 미만 동의 대기 학생의 소속 상태(PENDING vs ACTIVE)와 joined_at 기준(가입 vs 동의). 결정 후 시드 `student_consent` 맞춤
- (D2) 빌드 결과(dist)에 시드 CLI 포함(production 거부로 차단) — 실서버 배포 결정 때 재검토. `pnpm dev` 중 `nest build` 영향 확인 필요(QA I-4)
- (D2) 시드 INSERT 경로 DB 실측 — 첫 academy_dev 실행 때

## 작업 로그
- 2026-11-30: (PM) ERD v1.0 확정본 이관
- 2026-11-30: backend ORM 추천 DBA 검토 의견서 작성. Drizzle 0.45 조건부 동의, PoC 항목 D1~D12, 변경 제안 A·B 초안
- 2026-11-30: Drizzle PoC DBA 파트. compose·.env.example·drizzle.config·PoC 스키마 15테이블·마이그레이션 생성/적용, D1~D12 실측 전부 통과. 새 발견: datetime onUpdateNow 없음, 마이그레이션 부분 적용, out 절대경로 버그, 3306 충돌(3307 사용)
- 2026-12-01: Drizzle 확정 후 PoC 정리. PoC 스키마·마이그레이션·스크립트 삭제(archive 브랜치 보관), drizzle.config를 env.ts로 단일화(check·generate 무변경 확인), 로컬 dev/test DB DROP·재생성(scratch 삭제·권한 회수). api 전체 검사 통과, globalSetup 건너뜀 경로 확인
- 2026-12-02: Phase 0~1 초기 스키마 제안서 작성(11테이블, 분할 5개, ERD v1.1 변경안 25건, 질문 U1~U13). 로컬 DB는 SELECT·SET 세션 변수로 콜레이션·CHECK 식만 실측(테이블 0 유지)
- 2026-12-02: U1~U13 결정(모두 추천안) 반영 — 제안서 승인됨·결정 기록 11.1, erd.md v1.1 갱신(공통 규칙·1장·5장·미결·변경 이력)
- 2026-12-02: QA M1 수정(drizzle.config는 접속 정보 없음 오류만 빈 URL, 나머지 재throw). check·migrate 실측(check도 _journal.json 생성 → 삭제), academy_test 상태 변화 없음. 연결 콜레이션 unicode_ci가 DDL에 영향 없음 판단(세션 SELECT로 확인). 전체 typecheck·lint·test 통과
- 2026-12-03: ① `0000_account_core` 스키마 6테이블·규칙 테스트 작성, generate·SQL 검토(제약 34개 이름·bin 5열·CHECK 13·순환 FK 순서 OK), 적용 계획·되돌리는 SQL 기록. migrate는 PM 지시로 보류. 전체 typecheck·lint·test 통과
- 2026-12-03: (PM 지시) ① academy_test 적용·4.3 확인·제약 거부 실측 22건 통과, 중복 인덱스 없음(Q-D1-1 조치 불필요). 되돌리기 SQL IF EXISTS, Y-3 주석. academy_dev 미적용
- 2026-12-03: (QA N-5) 이 브랜치 test:e2e 1회 — globalSetup 이력 1→1(no-op), 68 tests 통과. academy_dev 미접촉
- 2026-12-03: (사용자 결정·PM 지시) PR #17 병합 후 academy_dev에 ① 적용 — 덤프(빈 DB) → migrate → 4.3 확인 → check·git status 변화 없음. DDL을 academy_test와 비교해 같음
- 2026-12-03: D2 시드 구현 — 운영자·샘플(학원 5·가족 2·계정 15, state 9개 대응), 안전장치·멱등, 단위 테스트 30건. 빌드 CLI로 가드 거부 4경로 확인(DB 미접촉). 전체 typecheck·lint·test 통과. academy_dev 실행은 PM 지시 대기
- 2026-12-03: D2 QA(통과, 🟡5·⚪8) 반영 — 기록 문서 작성(Y-1·S-1 편차), 시각 순서(Y-2), 운영자 멱등 역할·이메일(Y-3), 상수(Y-5), I-1~I-4. Y-4·S-2는 미해결로. DB 미접촉
