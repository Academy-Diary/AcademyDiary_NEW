# Drizzle ORM PoC — DBA 파트 결과

> 문서 상태: **승인됨 (2026-12-01)** · 담당: dba · 작성일: 2026-11-30 · 브랜치 `poc/drizzle`

> 기준: `docs/dba/erd.md` v1.0(승인됨), `docs/dba/changes/2026-11-30-orm-review.md`(조건 C1~C7 승인됨), `docs/backend/decisions/orm.md` §5
> 검증 항목 번호는 **의견서 §7의 D1~D12**를 따른다. (PM 지시문의 "D1=DDL 대조, D2=재generate"는 의견서의 D2·D3에 해당)
> 이 문서는 PoC 결과 보고다. ERD는 수정하지 않았다.

---

## 0. 요약

- **D1~D12 전부 통과.** 검증 스크립트 실행 결과 43건 중 43건이 기대한 결과와 일치했다(`checks.poc.ts` 34건, `migrator.poc.ts` 9건). "통과"에는 의견서가 예측한 위험을 재현한 경우도 포함한다(D6 RR, D8, D11).
- 의견서의 예측과 다르거나 새로 발견된 것
  1. **Drizzle 0.45 MySQL `datetime`에는 `onUpdateNow()`가 없다**(timestamp 전용). `updated_at`의 DDL `ON UPDATE CURRENT_TIMESTAMP`를 만들 수 없음 → `$onUpdate(() => sql\`CURRENT_TIMESTAMP\`)`로 대체(ORM이 UPDATE 문에 넣음). **raw SQL UPDATE로는 갱신되지 않는다**(D5에서 확인).
  2. **JSON**: `mysql2` 3.24.6 + MariaDB 11.8.10 조합에서는 Drizzle 기본 `json()`도, mysql2 직접 조회도 **객체로 반환**된다(D4). 의견서의 "customType은 방어용" 판단이 맞았다. customType은 유지 권장(근거 §5 F3).
  3. **마이그레이터는 대기 중인 마이그레이션 전부를 트랜잭션 1개로 실행**하지만 MariaDB DDL은 암묵적으로 커밋되므로, 중간 실패 시 **앞 문장은 남고 이력은 안 남는다**. 수정 없이 재실행하면 1050(테이블 이미 있음)으로 다시 실패 → 수동 정리 필요(D11).
  4. drizzle-kit `generate`의 `out`에 **절대 경로를 주면 두 번째 실행에서 스냅샷 경로를 잘못 만든다**(`./` + 절대 경로). 본 설정은 상대 경로(`./drizzle`)라 영향 없음.
  5. 로컬 개발 PC의 **3306 포트를 시스템 MySQL(`/usr/local/mysql`, Docker 아님)이 쓰고 있다**. compose 기본값은 3306으로 두고 로컬 `.env`에서만 `MARIADB_PORT=3307`로 바꿔 실행했다.
- 정리: **Drizzle 0.45.4 + drizzle-kit 0.31.11 + mysql2 3.24.6 + MariaDB 11.8.10은 DBA 관점에서 채택 조건을 충족한다.** 남은 일은 backend 파트(§5 4~6: 연결 설정·재시도 래퍼·정답률 쿼리 타입·Vitest `globalSetup`) 결과 확인.

---

## 1. 만든 파일·변경

| 경로 | 내용 |
|---|---|
| `docker-compose.yml` (루트) | `mariadb:11.8.10`, 서버 옵션(문자셋·콜레이션·`+00:00`·READ-COMMITTED), 이름 있는 볼륨 `mariadb-data`, healthcheck(`healthcheck.sh --connect --innodb_initialized`), `127.0.0.1:${MARIADB_PORT:-3306}` 포트. 초기화 SQL은 compose `configs.content`로 파일 안에 둠(별도 파일 없음) → `academy_test` 생성 + 앱 계정 권한 |
| `.env.example` (루트) | `MARIADB_ROOT_PASSWORD`, `MARIADB_USER`, `MARIADB_PASSWORD`, `MARIADB_PORT` |
| `.env` (루트, 커밋 안 함) | 무작위 비밀번호로 생성, `MARIADB_PORT=3307` (§0-5) |
| `apps/api/drizzle.config.ts` | `dialect: 'mysql'`, schema `./src/db/schema/index.ts`, out `./drizzle`, `strict`, `breakpoints`, 이력 테이블 `__drizzle_migrations`. 접속 정보: `DATABASE_URL` 또는 루트 `.env` + `DB_NAME`(기본 `academy_dev`) |
| `apps/api/src/db/schema/_columns.ts` | 공통 컬럼(`idPk`, `bigintRef`, `utcDatetime`, `createdAt`, `updatedAt`), customType `binVarchar`(utf8mb4_bin), `jsonColumn<T>()` |
| `apps/api/src/db/schema/enums.ts` | ENUM 값 객체. `MemberRole`·`SystemRole`은 `@academy/shared`에서 재수출, 나머지 13개는 **PoC 임시**(shared에 아직 없음) |
| `apps/api/src/db/schema/account.ts` | `user`, `academy`, `family`, `academy_member`, `device_token` |
| `apps/api/src/db/schema/lecture.ts` | `lecture`, `lecture_schedule`, `lecture_session`(self FK) |
| `apps/api/src/db/schema/quiz.ts` | `concept`, `quiz`(CHECK), `quiz_question`(JSON), `quiz_question_concept`(복합 PK), `quiz_attempt`, `quiz_answer` |
| `apps/api/src/db/schema/notification.ts` | `notification`(JSON) |
| `apps/api/src/db/schema/index.ts` | 진입점 (relations() 없음 — `db.query` 금지) |
| `apps/api/drizzle/0000_poc_init.sql`, `meta/_journal.json`, `meta/0000_snapshot.json` | `drizzle-kit generate --name poc_init` 결과 (15개 테이블) |
| `apps/api/src/db/poc/_conn.ts` | PoC 전용 접속 헬퍼 |
| `apps/api/src/db/poc/checks.poc.ts` | PoC 전용: D2(런타임)·D4~D9 |
| `apps/api/src/db/poc/migrator.poc.ts` | PoC 전용: D10(적용)·D11 |
| `apps/api/src/db/poc/d10/schema.ts`, `d10/drizzle.config.ts` | PoC 전용: 생성 컬럼 가짜 테이블 `poc_bill_item`(ERD에 없음, 본 스키마에 미포함) |
| `apps/api/package.json` | `drizzle-orm` **0.45.4**, `mysql2` **3.24.6** (dependencies), `drizzle-kit` **0.31.11** (devDependencies) — 정확한 버전 고정(`-E`). `pnpm-lock.yaml`도 함께 바뀜 |

- PoC 스크립트 파일명은 `*.poc.ts`로 했다. Vitest `include: ['**/*.spec.ts']`에 걸리지 않아 `pnpm test`에서 실행되지 않는다(DB 필요).
- `mysql2` 3.24.6 선택 이유: 3.23.0+(MariaDB JSON 확장 메타데이터 파싱)를 만족하는 버전 중 출시 후 1개월 이상 지난 최신(2026-10-13). 3.25.0·3.26.0은 조사일 전날·당일 출시라 제외.

### 테이블 선정 (15개)

| 검증 요소 | 테이블 |
|---|---|
| 지시 권장 + Phase 0~1 | `user`, `academy`, `academy_member`, `family`, `notification`(JSON), `device_token`(utf8mb4_bin + UNIQUE, D9) |
| self FK | `lecture_session.makeup_for_session_id` (+ 의존 `lecture`, `lecture_schedule` — TIME 컬럼 D5도 겸함) |
| CHECK | `quiz.max_attempts >= 1` (ERD 명시) + 의견서 §3.5 제안 CHECK 4개(PoC 표시) |
| 복합 PK | `quiz_question_concept` |
| JSON (NOT NULL 배열) | `quiz_question.choices` |
| backend §5-5 정답률 쿼리용 | `concept`, `quiz_attempt`, `quiz_answer` |
| 생성 컬럼(D10) | 본 스키마 밖 `poc_bill_item` (scratch DB에서만) |

`lecture`·`quiz` 계열은 Phase 0~1 범위가 아니다. **PoC 마이그레이션은 실제 초기 마이그레이션으로 쓰지 않는다**(§7 정리 방법).

---

## 2. 실행 환경

| 항목 | 값 |
|---|---|
| Docker | Docker Desktop (Docker 29.9.3, Compose v5.7.0) |
| 컨테이너 | `academy-diary-mariadb-1`, `127.0.0.1:3307->3306` (healthy) |
| DB | `academy_dev`, `academy_test` (마이그레이션 `0000_poc_init` 적용), `academy_poc_scratch` (D10·D11 전용, root로 생성 + 앱 계정 권한) |
| Node | v22.16.0 / TypeScript 6.0.3 |
| 스크립트 실행기 | `tsx` 4.23.15 (drizzle-kit의 의존성으로 루트 `node_modules`에 설치됨, 직접 의존성 추가 안 함) |

실행 명령 (모두 `apps/api`에서)

```bash
corepack pnpm --filter @academy/shared build                      # 스키마가 shared dist를 import
corepack pnpm exec drizzle-kit generate --name poc_init
corepack pnpm exec drizzle-kit migrate                            # academy_dev
DB_NAME=academy_test corepack pnpm exec drizzle-kit migrate       # academy_test
../../node_modules/.bin/tsx src/db/poc/checks.poc.ts
POC_D10_OUT=<저장소 밖 상대 경로> corepack pnpm exec drizzle-kit generate --config src/db/poc/d10/drizzle.config.ts
../../node_modules/.bin/tsx src/db/poc/migrator.poc.ts <D10 산출 폴더> <임시 폴더>
```

---

## 3. D1~D12 결과

| # | 항목 | 상태 | 근거 (요지) |
|---|---|---|---|
| D1 | 서버 버전·설정 | **통과** | 아래 3.1 |
| D2 | 생성 DDL 전수 확인 | **통과** (주의 2건) | 3.2 |
| D3 | 두 번째 `generate`가 빈 결과 | **통과** | `No schema changes, nothing to migrate` (customType 2종·CHECK·복합 PK·self FK 포함). D10 생성 컬럼도 재실행 시 빈 결과 |
| D4 | JSON 왕복 | **통과** | 3.3 |
| D5 | 시각 왕복 | **통과** (주의 1건) | 3.4 |
| D6 | 격리 수준별 학부모 동시 가입 | **통과** (의견서 예측 재현) | 3.5 |
| D7 | 1020·1213 오류 코드 | **통과** | 3.6 |
| D8 | 금액 합계 타입 | **통과** (위험 재현) | 3.7 |
| D9 | 콜레이션 customType | **통과** | 3.8 |
| D10 | 생성 컬럼 | **통과** | 3.9 |
| D11 | 마이그레이션 실패·순서 | **통과** (위험 재현) | 3.10 |
| D12 | ESM 스키마 로드 | **통과** (조건 1건) | 3.11 |

### 3.1 D1 — 서버 설정

`SELECT @@version, @@innodb_snapshot_isolation, @@transaction_isolation, @@global.time_zone, @@system_time_zone, @@character_set_server, @@collation_server, @@sql_mode`

```
@@version: 11.8.10-MariaDB-ubu2404
@@innodb_snapshot_isolation: 1
@@transaction_isolation: READ-COMMITTED
@@global.time_zone: +00:00          @@system_time_zone: UTC
@@character_set_server: utf8mb4     @@collation_server: utf8mb4_uca1400_ai_ci
@@sql_mode: STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION
academy_dev  utf8mb4 utf8mb4_uca1400_ai_ci
academy_test utf8mb4 utf8mb4_uca1400_ai_ci
GRANT ALL PRIVILEGES ON `academy\_dev`.*  TO `academy`@`%`
GRANT ALL PRIVILEGES ON `academy\_test`.* TO `academy`@`%`
```

- 처음 작성한 초기화 SQL은 `academy_test`의 `_`를 이스케이프하지 않아 와일드카드 권한(`academy?test`와도 일치)이 됐다. compose 파일을 `academy\_test`로 고치고, 실행 중인 서버에서도 REVOKE 후 다시 GRANT했다.
- 초기화 SQL은 **볼륨이 비어 있을 때 한 번만** 실행된다(compose 파일 주석에 기록).

### 3.2 D2 — 생성 SQL ↔ `SHOW CREATE TABLE` 대조 (15개 테이블 전수)

| 확인 | 결과 |
|---|---|
| PK | `bigint AUTO_INCREMENT NOT NULL` → `bigint(20) NOT NULL AUTO_INCREMENT`. `serial` 없음 (#3333 회피 확인) |
| FK 이름 | 24개 모두 `fk_<테이블>_<컬럼>` 그대로. 최장 `fk_lecture_session_makeup_for_session_id`(40자) |
| UNIQUE 이름 | 10개 모두 `uq_...` 그대로. 최장 `uq_quiz_attempt_quiz_id_student_member_id_attempt_no`(52자, 64자 이내) |
| INDEX 이름 | `ix_...` 3개 그대로 |
| CHECK 이름 | `ck_...` 6개 그대로. JSON 자동 CHECK는 컬럼명(`data`, `choices`)으로 생성 → 접두사 규칙과 충돌 없음 |
| ENUM | 순서 = shared/로컬 객체의 키 순서. NULL 허용 ENUM(`makeup_status`)은 `DEFAULT NULL` |
| ON DELETE | `restrict` → SHOW CREATE에서는 생략(기본값), `cascade` 3개(`device_token`, `quiz_question_concept` 2개)는 `ON DELETE CASCADE`. ON UPDATE는 Drizzle이 `no action`을 항상 출력 |
| 콜레이션 customType | `varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin` 그대로 반영 |
| JSON | `json` → `longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin ... CHECK (json_valid(...))` |
| boolean | `tinyint(1)` |
| 테이블 문자셋 | 모두 `DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci`(DB 기본값 상속) |
| 이력 테이블 | `__drizzle_migrations(id bigint(20) unsigned AUTO_INCREMENT PK, hash text, created_at bigint)` — MariaDB에서 정상 생성 |
| dev ↔ test | 두 DB의 `SHOW CREATE TABLE` 결과 동일(AUTO_INCREMENT 값 제외) |

런타임 제약 동작 (`checks.poc.ts`)

```
PASS D2-check          ck_quiz_max_attempts 위반 → errno 4025
PASS D2-selffk         보강 회차 → 원회차 self FK 저장
PASS D2-selffk-bad     없는 회차 참조 → errno 1452
PASS D2-check-session  ck_lecture_session_time_range 위반 → errno 4025
PASS D2-cascade        user 삭제 후 device_token 0건
PASS D2-restrict       소속 있는 user 삭제 → errno 1451
```

주의
1. **CHECK 식이 테이블명으로 한정되어 생성된다**(`CHECK(\`lecture\`.\`monthly_fee\` >= 0)`). MariaDB 11.8은 받아들이고 저장 시 `\`monthly_fee\` >= 0`으로 정규화했다. 문제는 없으나 **테이블 이름 변경 시** 생성 SQL을 반드시 검토한다(#6533 계열).
2. **FK용 인덱스는 InnoDB가 FK 이름으로 자동 생성**한다(예: `KEY fk_academy_member_user_id`). Drizzle 스냅샷에는 없는 인덱스다. `push`/`pull`을 쓰지 않으므로 차이가 문제 되지는 않는다. FK 컬럼을 앞에 둔 `ix_` 인덱스를 명시하면 자동 인덱스는 생기지 않았다(`ix_academy_member_family_id_role`, `ix_lecture_session_lecture_id_starts_at`, `ix_notification_user_id_created_at`). → 규칙 제안: "FK 인덱스는 자동 생성 이름(`fk_...`)을 허용, 조회용 복합 인덱스가 필요하면 `ix_`로 명시".
- PK 제약 이름(`academy_id`, `quiz_question_concept_question_id_concept_id_pk`)은 Drizzle이 붙이지만 MariaDB는 항상 `PRIMARY`로 둔다 → 무시됨.

### 3.3 D4 — JSON

```
PASS D4-custom       customType 읽기 typeof=object
PASS D4-plain-json   Drizzle 기본 json() 읽기 typeof=object (드라이버가 파싱)
PASS D4-mysql2-raw   mysql2 직접 조회 typeof=object
PASS D4-choices      choices string[] 왕복 ["가","나","다","라"]
PASS D4-invalid      잘못된 JSON 저장 → errno 4025 (json_valid CHECK)
PASS D4-null         NULL 왕복 → null
```

- `mysql2` 3.24.6이 MariaDB 11.8.10의 확장 메타데이터를 보고 JSON을 파싱한다. 의견서 §2-7의 판단(customType "필수"가 아니라 "방어용")이 맞았다.
- **customType 유지를 권장한다**: 확장 메타데이터는 서버·프록시·드라이버 조합에 따라 빠질 수 있고, 그때 기본 `json()`은 조용히 문자열을 돌려준다. customType은 두 경우 모두 같은 결과이고 비용이 거의 없다. 컬럼별 타입은 `jsonColumn<T>()`의 제네릭으로 지정한다.

### 3.4 D5 — 시각

```
PASS D5-session-tz      session time_zone=+00:00, global=+00:00
PASS D5-utc-stored      Date(2026-12-01T00:30Z) 저장값 '2026-12-01 00:30:00'
PASS D5-utc-read        Drizzle 읽기 2026-12-01T00:30:00.000Z
PASS D5-default-now     DEFAULT CURRENT_TIMESTAMP = UTC_TIMESTAMP(), 앱 시각과 차이 < 1초
PASS D5-date-string     DATE mode:'string' 왕복 '2012-03-15'
PASS D5-time            TIME 왕복 '19:00:00'~'20:30:00'
PASS D5-updated-at-orm  Drizzle UPDATE 후 updated_at 갱신
PASS D5-updated-at-raw  raw UPDATE 후 updated_at '2000-01-01 00:00:00' 그대로 (예상 동작)
```

- 주의(새 발견): Drizzle 0.45 `datetime`에는 `onUpdateNow()`가 없다(`MySqlDateTimeBuilder extends MySqlColumnBuilder`, `onUpdateNow`는 timestamp 빌더에만 있음 — 처음 작성 시 `generate`가 `onUpdateNow is not a function`으로 실패). 그래서 `updated_at`은 `$onUpdate(() => sql\`CURRENT_TIMESTAMP\`)`로 정의했다. DB 시계 기준이라 `created_at`과 같은 UTC 기준이다.
  - 영향: **Drizzle을 거치지 않는 UPDATE(raw SQL, 수동 쿼리, 배치 SQL)는 `updated_at`을 직접 넣어야 한다.**
  - 대안(필요 시 별도 제안): customType으로 `datetime` 뒤에 `ON UPDATE CURRENT_TIMESTAMP`를 붙이는 방법. 컬럼 정의 순서가 `NOT NULL DEFAULT` 앞에 오게 되어 MariaDB 문법 호환 확인이 필요하므로 이번에는 시도하지 않았다.

### 3.5 D6 — 학부모 동시 가입 (기존 학부모 1명인 가족에 2명이 동시에 가입)

tx1: `family FOR UPDATE` → 학부모 수 확인 → 삽입 → 0.8초 대기 후 커밋. tx2: 0.2초 뒤 시작. `preread`는 tx2가 **잠금 전에** 일반 SELECT(학부모 수)를 한 번 하는 경우.

```
PASS D6-RC          최종 학부모 2명 — tx1 JOINED(count=1) / tx2 REJECTED(count=2)
PASS D6-RC-preread  최종 학부모 2명 — tx1 JOINED(count=1) / tx2 REJECTED(count=2)
PASS D6-RR          최종 학부모 2명 — tx1 JOINED(count=1) / tx2 REJECTED(count=2)
PASS D6-RR-preread  최종 학부모 3명 — tx1 JOINED(count=1) / tx2 JOINED(count=1)   ← 규칙 위반 재현
```

- 의견서 §3.9-2의 추론이 실제로 재현됐다: **REPEATABLE READ에서 잠금 전에 일반 읽기를 하면 스냅샷이 고정되어 잠금을 얻은 뒤에도 낡은 수(1)를 읽고 3번째 학부모가 들어간다.** 1020도 나지 않는다(잠근 `family` 행은 tx1이 수정하지 않았으므로).
- READ COMMITTED에서는 같은 코드가 안전하다 → **C2(앱 기본 READ COMMITTED) 유지 근거 확정.**
- Drizzle `db.transaction(fn, { isolationLevel })`와 `.for('update')`가 의도대로 동작했다.

### 3.6 D7 — 오류 코드

```
PASS D7-1213     교착 → 실패 1건 [{"name":"DrizzleQueryError","errno":1213}]
PASS D7-1020-RR  repeatable read: {"name":"DrizzleQueryError","errno":1020}
PASS D7-1020-RC  read committed: 오류 없음(커밋됨)
```

- Drizzle 0.45는 드라이버 오류를 **`DrizzleQueryError`로 감싸고 원래 오류를 `cause`에 둔다.** `errno`는 `e.cause.errno`에 있다(`e.errno`는 없음). 재시도 래퍼는 `cause`를 확인해야 한다.
- `db.transaction`이 오류를 던질 때 롤백이 끝난 상태다(교착에서 진 쪽의 변경은 남지 않음).

### 3.7 D8 — 합계 타입

```
PASS D8-sum-helper       sum() helper → "16" (typeof string, 타입도 string | null)
PASS D8-sql-number-lie   sql<number>`sum()` → "16" (실제 string, 타입 선언은 number) ← 위험 재현
PASS D8-mapWith          .mapWith(Number) → 16 (number)
PASS D8-count            count() → 2 (number)
```

- 규칙(확정 제안): **`SUM`/`AVG` 등 DECIMAL을 돌려주는 집계는 `.mapWith(Number)`를 붙인다.** `sql<number>`만 쓰면 타입은 number인데 값은 문자열이다. `count()`는 Drizzle이 숫자로 바꿔 준다.

### 3.8 D9 — 콜레이션

```
PASS D9-bin-unique   대소문자만 다른 토큰 2개 저장 성공 (device_token.token, utf8mb4_bin)
PASS D9-bin-lookup   소문자로 조회 시 0건
PASS D9-ci-unique    family.code(_ai_ci) 대소문자만 다른 값 → errno 1062 (의도: 같은 코드로 취급)
```

- customType이 DDL에 그대로 들어가고 D3에서 다시 잡히지 않는다.

### 3.9 D10 — 생성 컬럼 (`poc_bill_item`, scratch DB)

생성 SQL: `` `dedup_session_id` bigint GENERATED ALWAYS AS (IF(`voided_at` IS NULL, `session_id`, NULL)) STORED ``

```
PASS D10-apply          extra='STORED GENERATED', expr='if(`voided_at` is null,`session_id`,NULL)'
PASS D10-unique         같은 회차·학생 중복 → errno 1062
PASS D10-voided         기존 항목 voided_at 설정 후 같은 회차 재차감 저장 성공
PASS D10-other-student  다른 학생의 같은 회차 차감 저장 성공
PASS D10-readonly       생성 컬럼 직접 입력 거부 errno 1906
```

- 재 `generate` 빈 결과 확인. 변경 제안 A2는 **기술적으로 구현 가능**(채택 여부는 사용자 정책 결정 대기 그대로).

### 3.10 D11 — 마이그레이션 실패·순서 (scratch DB, Drizzle `migrate()` 직접 호출)

```
PASS D11-partial  문장 3개 중 2번째 실패(errno 4161) → 남은 테이블 [1번째 것], 이력 0건
PASS D11-rerun    수정 없이 재실행 → errno 1050 (1번째 테이블이 이미 있음)
PASS D11-multi    대기 2건 중 2번째 실패 → 1번째 테이블 남음, 이력 1건 [1000]
PASS D11-order    과거 시각(when=2000) 마이그레이션을 마지막 적용(3000) 뒤에 추가 → 오류 없이 조용히 건너뜀
```

- 코드 확인(`drizzle-orm/mysql-core/dialect.js`): 대기 중인 마이그레이션 **전부를 한 트랜잭션**에서 실행하고 각 마이그레이션 끝에 이력을 INSERT한다. MariaDB DDL은 암묵적 커밋이라 트랜잭션이 의미가 없고, 결과적으로
  - 한 마이그레이션 **안에서** 실패 → 앞 문장만 적용, 이력 없음 → 재실행도 실패. **수동으로 적용된 문장을 되돌리거나(문서의 역방향 SQL) 남은 문장만 실행 후 이력을 맞춰야 한다.**
  - 여러 마이그레이션 중 뒤의 것이 실패 → 앞 마이그레이션은 적용·기록됨(일관됨).
- 순서: 의견서 C4(항상 최신 main 위에서 생성)의 근거 재현.
- 운영 규칙 보강 제안: ① **마이그레이션 1개 = 실패해도 수습 가능한 작은 단위**(테이블 여러 개를 한 파일에 넣지 않는 것은 초기 스키마만 예외) ② 공유 환경 적용 전 덤프(기존 조건) ③ 적용 전 같은 SQL을 `academy_test`에 먼저 적용해 확인.

### 3.11 D12 — ESM 스키마 로드

- `drizzle-kit generate`가 `.js` 확장자 상대 import(`./_columns.js`)와 `@academy/shared`(dist) import가 있는 TS 스키마를 정상으로 읽었다. tsx로 실행한 PoC 스크립트(ESM)에서도 같은 스키마가 동작했다.
- 조건: drizzle-kit은 스키마를 **CJS로 변환해 require**한다(오류 스택에서 확인). ESM인 shared dist는 Node의 `require(esm)`으로 읽히며 이는 **Node 22.12 이상**에서 기본 동작이다(현재 22.16.0). 루트 `engines`는 `>=22`, `.nvmrc`는 `22` → `>=22.12` 명시를 권장(PM/backend 소유 파일).
- `generate` 전에 `@academy/shared` 빌드가 필요하다(dist가 없으면 실패).

---

## 4. ENUM ↔ `@academy/shared` 시도 결과

- `mysqlEnum('role', MemberRole)`처럼 **shared의 `as const` 객체를 그대로 넘기는 방식이 동작**한다. ENUM 정의 순서 = 객체 키 순서, TS 타입도 값 유니온으로 추론됐다.
- shared에 있는 것은 `MemberRole`, `SystemRole`(ENUM), `DEFAULT_ATTENDANCE_RULE`(lecture 판정 분 기본값으로 사용 → DDL `DEFAULT 10/10/30`)뿐이다. 나머지 13개 ENUM은 `schema/enums.ts`에 **PoC 임시**로 두었다.
- 권장 방식(backend에 요청): shared `domain/`에 같은 형식(`as const` 객체 + 같은 이름의 타입)으로 추가 → 스키마는 `enums.ts`에서 import만 바꾼다. **값·순서가 같으면 DDL이 바뀌지 않아 마이그레이션이 생기지 않는다**(Drizzle 스냅샷은 값 목록만 비교).
- 주의: shared 상수 변경 = 다음 `generate`에서 DDL 변경(ENUM `MODIFY`, DEFAULT 변경). shared의 ENUM·기본값 상수 파일은 DBA 검토 대상(C6, 의견서 §3.4).

---

## 5. 발견한 문제·주의 (정리)

| # | 내용 | 대응 |
|---|---|---|
| F1 | `datetime`에 `onUpdateNow()` 없음 → DDL `ON UPDATE` 불가 | `$onUpdate(sql CURRENT_TIMESTAMP)` 사용. raw SQL UPDATE는 `updated_at` 직접 설정 (backend 규칙) |
| F2 | 마이그레이션 안에서 실패 시 부분 적용 + 이력 없음 → 재실행 실패 | 운영 규칙 보강(§3.10), 제안서의 역방향 SQL로 수습 |
| F3 | JSON은 현재 조합에서 드라이버가 파싱 | customType 유지(방어용). `mysql2`는 3.23.0 이상 유지 |
| F4 | `sql<number>\`sum()\``의 타입과 실제 값 불일치 | `.mapWith(Number)` 필수 규칙 |
| F5 | `errno`는 `DrizzleQueryError.cause`에 있음 | 재시도 래퍼 구현 시 반영 (backend) |
| F6 | drizzle-kit `out` 절대 경로 버그(두 번째 generate에서 스냅샷 경로 오류) | `out`은 상대 경로만 사용 (현재 설정 OK) |
| F7 | CHECK 식이 테이블명 한정으로 생성 | MariaDB는 정상 처리. 테이블 이름 변경 시 생성 SQL 검토 |
| F8 | FK 자동 인덱스는 `fk_` 이름으로 생기고 스냅샷에 없음 | 허용. 조회용 인덱스는 `ix_` 명시 |
| F9 | 로컬 PC 3306 포트를 시스템 MySQL이 사용 중 | 로컬 `.env`에서 `MARIADB_PORT=3307`. 다른 개발 환경은 기본 3306 |
| F10 | `nest build`(`tsconfig.build.json`의 `include: ["src"]`)가 `src/db/poc/**`도 `dist`에 포함 | 동작에는 문제없음. PoC 정리 시 삭제하면 해소 (tsconfig는 backend 소유) |

---

## 6. ERD에 없거나 ERD가 정하지 않아 PoC에서 임시로 정한 것

초기 스키마 제안서(Phase 0)에서 확정할 대상. 코드에 `PoC 임시`/`PoC 추가`/`PoC:` 주석으로 표시함.

| 위치 | PoC 값 | 비고 |
|---|---|---|
| `academy.name/address/phone` | varchar(100) NN / varchar(255) NULL / varchar(20) NULL | ERD 타입 미기재 |
| `academy.status` DEFAULT | `PENDING` | ERD 흐름 기준 |
| `academy.academy_checkin_enabled` | NN DEFAULT false | |
| `user.status` / `academy.billing_mode` / `academy_member.status` | 기본값 없음 (앱이 지정) | |
| `academy_member.joined_at` | NN, 기본값 없음 | 강사 `PENDING` 상태의 joined_at 의미 확인 필요 |
| `device_token.platform` | ENUM(`IOS`,`ANDROID`) | ERD 타입 미기재 |
| `lecture.name/subject/grade` | varchar(100/50/20) 모두 NN | |
| `quiz.title` | varchar(200) | |
| `quiz_attempt.score/total` | int NULL (제출 전 NULL) | |
| `quiz_answer` PK | `id` + UNIQUE(`attempt_id`,`question_id`) | ERD 표에 id 없음·"PK 복합" 표기도 없음 → 원칙 5 적용 |
| `quiz_answer.selected_index` | NULL 허용(미응답) | |
| `notification.academy_id` | NN | 학원 무관 알림이 있는지 확인 필요 |
| `notification.type/title/body` | varchar(50/100/500) | type은 추후 ENUM 후보 |
| `notification.updated_at` | 없음 | read_at만 바뀜 |
| `quiz_answer`, `quiz_question_concept`의 `updated_at` | 없음 | |
| 인덱스 `ix_academy_member_family_id_role`, `ix_lecture_session_lecture_id_starts_at`, `ix_notification_user_id_created_at` | 추가 | ERD 미기재 |
| CHECK `ck_lecture_monthly_fee`, `ck_lecture_schedule_day_of_week`, `ck_lecture_schedule_time_range`, `ck_lecture_session_time_range`, `ck_quiz_question_answer_index` | 추가 | 의견서 §3.5 제안(미승인) |
| ON DELETE CASCADE: `device_token.user_id`, `quiz_question_concept` 2개 | 추가 | 의견서 §3.8 제안(미확정). 나머지 RESTRICT |
| 소프트 삭제 | 전 테이블 없음(하드 삭제 기준) | 미해결 질문 |
| `lecture.teacher_member_id` | `academy_member` FK만 (역할 제한 없음) | 2026-11-30 사용자 결정 "원장이 강사 기능 겸함"과 충돌 없음 — CHIEF 소속도 참조 가능 |

---

## 7. PoC 정리 방법 (채택 확정 후)

- `apps/api/drizzle/0000_poc_init.sql`과 `meta/`는 **공유 환경에 적용된 적이 없으므로** 삭제하고, Phase 0~1 초기 스키마 제안서 승인 후 해당 테이블만으로 다시 `generate`한다(적용된 마이그레이션 파일 수정 금지 규칙 C5의 예외가 아님 — 로컬 PoC DB에만 적용됨).
  - 로컬 `academy_dev`·`academy_test`에는 PoC 마이그레이션이 적용돼 있다. 재생성 전에 두 DB를 비워야 한다(**DROP DATABASE/볼륨 삭제는 PM 승인 필요** — 그때 다시 요청).
  - `academy_poc_scratch` DB도 함께 삭제 대상.
- `apps/api/src/db/poc/**` 삭제(또는 backend가 테스트로 옮길 부분만 남김).
- `schema/enums.ts`의 PoC 임시 상수 → shared로 이동.

---

## 8. backend 파트에 넘길 사항

연결 설정
- 접속: host `127.0.0.1`, 포트 = 루트 `.env`의 `MARIADB_PORT`(기본 3306, **이 PC는 3307**), user/password = `MARIADB_USER`/`MARIADB_PASSWORD`, DB `academy_dev`(개발)·`academy_test`(테스트). `apps/api/.env.example`에 `DATABASE_URL=mysql://academy:<pw>@127.0.0.1:3306/academy_dev` 같은 항목 추가 필요(backend 소유 파일). `drizzle.config.ts`는 `DATABASE_URL`이 있으면 그것을 우선 사용한다.
- 드라이버: `drizzle({ client: mysql2Pool, schema, mode: 'default' })`. `relations()`는 정의하지 않았다(`db.query` 금지).
- 세션 시간대: 서버 기본이 `+00:00`이라 지금은 따로 설정하지 않아도 UTC다. 운영 서버 설정에 의존하지 않도록 **연결 시 `SET time_zone = '+00:00'`을 명시하는 것을 권장**(풀의 connection 이벤트 등). mysql2 `timezone: 'Z'`는 Drizzle이 날짜를 문자열로 주고받으므로 영향이 거의 없지만 일관성을 위해 지정.
- 격리 수준: 서버 기본도 READ COMMITTED로 맞춰 두었지만, 앱에서도 `db.transaction(fn, { isolationLevel: 'read committed' })`로 명시(C2). D6에서 RR + "잠금 전 읽기"가 실제로 3번째 학부모를 넣는 것을 확인했다.
- 재시도: `e instanceof DrizzleQueryError` → `e.cause.errno`가 1213·1020이면 트랜잭션 전체 재시도(최대 3회), 1205는 재시도 안 함.

검증 시 주의
- `generate`·스키마 import 전에 `corepack pnpm --filter @academy/shared build`. turbo 의존 설정(예: `db:generate`가 `^build`에 의존)은 backend.
- 금액·점수 합계는 `.mapWith(Number)`. `count()`는 그대로 number.
- `updated_at`은 Drizzle `update()`에서만 자동 갱신. raw SQL로 UPDATE할 때는 `updated_at = CURRENT_TIMESTAMP`를 직접 넣는다.
- DATE는 `'YYYY-MM-DD'` 문자열, TIME은 `'HH:MM:SS'` 문자열, DATETIME은 `Date`(UTC). 날짜 경계(오늘, 매월 1일)는 KST로 계산.
- Vitest `globalSetup`의 `migrate()`: 대상은 `academy_test`. 이력 테이블 이름은 `__drizzle_migrations`(drizzle.config와 동일)로 맞출 것. 마이그레이션 폴더 경로는 `apps/api/drizzle`.
- 테스트 데이터 격리: PoC 스크립트는 실행마다 고유 접미사로 데이터를 만들어 초기화 없이 반복했다. e2e 격리 방식(직렬+TRUNCATE vs 워커별 DB)은 미해결 질문 — 워커별 DB를 쓰려면 앱 계정에 DB 생성 권한이 필요하므로 DBA와 협의.
- 재사용 가능한 코드: `src/db/poc/checks.poc.ts`의 D6(동시 가입), D7(교착·1020) 재현 방식은 backend 재시도 래퍼·가입 서비스 테스트에 참고 가능.
- `@nestjs/drizzle` 공식 패키지가 있다(`apps/api/AGENTS.md`). 연결 모듈 구현 시 확인 권장.

---

## 9. 사용자 승인이 필요한 항목

1. **`updated_at` 방식** — DDL `ON UPDATE` 대신 Drizzle `$onUpdate`(raw SQL UPDATE는 직접 설정). 또는 customType으로 DDL `ON UPDATE`를 시도하는 추가 PoC.
2. **JSON customType 유지** (드라이버가 파싱하지만 방어용으로 유지).
3. **마이그레이션 운영 규칙 보강** (§3.10: 작은 단위, test DB 선적용).
4. **FK 인덱스 이름 규칙**: 자동 생성(`fk_...`) 허용 + 조회용은 `ix_` 명시.
5. **PoC 정리 방식** (§7): PoC 마이그레이션은 폐기하고 Phase 0~1 초기 스키마 제안서 승인 후 다시 생성. 이때 로컬 DB 초기화(DROP) 승인 필요.

## 10. 질문 목록

- Q1. 이 PC의 3306을 쓰는 시스템 MySQL(`/usr/local/mysql`)을 계속 쓰는지? 쓰지 않으면 중지하고 기본 3306으로 돌릴 수 있다. 계속 쓰면 루트 `.env`의 `MARIADB_PORT=3307`을 유지(backend `.env`도 3307).
- Q2. `notification.academy_id` — 학원과 무관한 알림(예: 서비스 공지, 학원 승인 전 원장 알림)이 있는지? 있으면 NULL 허용.
- Q3. `quiz_answer` PK — `id` + UNIQUE(현 PoC) vs 복합 PK(`attempt_id`,`question_id`).
- Q4. 실행 중인 컨테이너를 그대로 둘지 (현재 실행 상태로 둠, `docker compose down`은 볼륨 유지).

---

## 11. 확정 후 정리 (2026-12-01)

> 사용자 승인 (2026-12-01): **Drizzle 0.45.x 채택 확정**, PR 방식 (b)안 — main에는 계속 쓸 코드만 넣고 PoC 스키마·마이그레이션·검증 스크립트는 `poc/drizzle-archive` 브랜치(커밋 `f8d2991`)에만 보관. §9의 1~5 모두 승인.

### 11.1 지운 것 (모두 `poc/drizzle-archive` `f8d2991`에 보관됨 — 확인함)

| 경로 | 내용 |
|---|---|
| `apps/api/src/db/poc/**` | PoC 검증 스크립트 (`_conn.ts`, `checks.poc.ts`, `migrator.poc.ts`, `d10/`) |
| `apps/api/drizzle/0000_poc_init.sql`, `apps/api/drizzle/meta/**` | PoC 마이그레이션·스냅샷·journal (`drizzle/` 폴더 자체가 지금은 없음) |
| `apps/api/src/db/schema/account.ts`·`lecture.ts`·`notification.ts`·`quiz.ts` | PoC 15개 테이블 |
| `apps/api/src/db/schema/enums.ts` | PoC 임시 ENUM 상수 (shared로 옮기지 않고 삭제. Phase 0~1 제안서에서 값을 확정하고 backend가 `@academy/shared`에 추가) |

### 11.2 남긴 것 (정식 코드)

- `apps/api/src/db/schema/index.ts` — **빈 진입점**(`export {}`). drizzle.config의 `schema`가 가리킨다. Phase별 테이블은 승인된 제안서에 따라 추가.
- `apps/api/src/db/schema/_columns.ts` — 공통 헬퍼: `idPk`, `bigintRef`, `utcDatetime`, `createdAt`, `updatedAt`(`$onUpdate`, §9-1), `binVarchar`(토큰류 `utf8mb4_bin`), `jsonColumn`(방어형 JSON customType, §9-2). PoC 임시값 없음. 주석만 실측 결과·승인 근거로 정리.
- `apps/api/drizzle.config.ts` — QA Q-8 해소: 접속 규칙을 `src/db/env.ts`(backend 소유)의 `loadLocalEnv()`·`resolveDatabaseUrl()`로 **단일화**. `apps/api/.env` → 루트 `.env` 순서, `DATABASE_URL` 우선, `MARIADB_HOST` 반영, 빈 문자열 = 미설정.
  - 접속 정보가 없으면 예외 대신 빈 URL(generate·check는 DB에 접속하지 않으므로). migrate 때는 drizzle-kit이 오류를 낸다.
  - 설정 파일에서 `import.meta.dirname`을 직접 쓰지 않는다(drizzle-kit 0.31의 tsx CJS 로더에서 undefined). `env.ts`는 `import.meta.url` 대체 경로로 동작.
  - 테스트 DB에 migrate할 때: `DB_NAME=academy_test` (DATABASE_URL 미설정 시) 또는 `DATABASE_URL` 지정.
- 검증 (2026-12-01)
  - `drizzle-kit check` → "Everything's fine", `drizzle-kit generate` → "0 tables / No schema changes, nothing to migrate".
  - 단, 빈 스키마에서도 generate·check는 `drizzle/meta/_journal.json`(entries 빈 배열)을 만든다 → 삭제하고 커밋하지 말 것. 마이그레이션은 Phase 0~1 제안서 승인 후에만 생성.
  - 설정이 실제로 해석한 URL(비밀번호 제외): 기본 `127.0.0.1:3307/academy_dev`, `DB_NAME=academy_test`면 `/academy_test`, 접속 정보가 없으면 빈 URL.

### 11.3 로컬 DB 비우기 (사용자 승인 §9-5)

- 컨테이너 `academy-diary-mariadb-1`(127.0.0.1:3307) 유지, 볼륨 유지. 컨테이너 안에서 `docker exec ... mariadb -uroot`로 실행(호스트 3306 시스템 MySQL은 건드리지 않음).
- 실행: `DROP DATABASE` `academy_dev`·`academy_test`·`academy_poc_scratch` → `REVOKE ALL ON academy\_poc\_scratch.*`(DB 수준 권한은 DROP 후에도 남으므로) → `CREATE DATABASE academy_dev`·`academy_test` (`utf8mb4` / `utf8mb4_uca1400_ai_ci`) → `GRANT ALL ON academy\_dev.*`·`academy\_test.*` TO 앱 계정.
- compose 초기화와 대조: 새로 띄우면 이미지가 `academy_dev` 생성 + 앱 계정 `academy\_dev` 권한, 초기화 SQL이 콜레이션 지정·`academy_test` 생성·`academy\_test` 권한 → **결과 동일** (DB 2개, 콜레이션 `utf8mb4_uca1400_ai_ci`, 앱 계정 권한은 USAGE + 두 DB ALL만, 테이블 0개).
- 이후 api `typecheck`·`lint`·`test`(42)·`test:e2e`(11)·`build` 통과. e2e globalSetup 출력: `[globalSetup] academy_test 적용할 마이그레이션 없음 → migrate 건너뜀 (이력 0건)`. e2e 후에도 두 DB에 테이블 없음.

### 11.4 승인된 운영 규칙 (§9 → 확정)

1. `updated_at`: Drizzle `$onUpdate(() => sql\`CURRENT_TIMESTAMP\`)`. Drizzle을 거치지 않는 raw SQL UPDATE는 `updated_at`을 직접 설정한다.
2. JSON: `jsonColumn` customType 유지 (드라이버 파싱 여부와 무관하게 같은 결과).
3. 마이그레이션은 **작은 단위**로 나누고(한 파일 = 한 주제), **`academy_test`에 먼저 적용**해 확인한 뒤 `academy_dev`에 적용한다. 적용 전 덤프. (파일 안 중간 실패 시 앞 문장이 남고 이력이 없어 재실행이 1050으로 실패하기 때문 — §3.10)
4. FK 인덱스: FK에 별도 인덱스가 없으면 MariaDB가 FK 이름(`fk_...`)으로 자동 생성하는 것을 허용한다. 조회용 인덱스는 `ix_`로 명시한다.
5. PoC 마이그레이션 폐기, Phase 0~1 초기 스키마 제안서 승인 후 해당 테이블만으로 `0000`부터 다시 generate (위 11.1·11.3으로 완료).

### 11.5 Phase 0~1 초기 스키마 제안서로 넘긴 항목

- **Q-9 (QA)** 연결 콜레이션: mysql2 핸드셰이크 결과 `@@collation_connection = utf8mb4_unicode_ci`. 영향 판단 후 필요하면 연결 시 `SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci` 반영(backend 구현).
- **Q-10 (QA)** `notification.academy_id` NULL 허용 — 운영자 알림 발송 기능 추가 결정(요구사항 1장, 2026-12-01). ERD `notification` 변경 포함.
- **D-2 (QA)** 학원 경계 교차 참조(`academy_member.family_id`, 강사·작성자·응시자 member 참조): 서비스 검증 vs 복합 FK(`(member_id, academy_id)` → `academy_member(id, academy_id)` + UNIQUE).
- **D-3 (QA)** `user.login_id` 대소문자·악센트 구분 정책(현재 기본 `_ai_ci`면 `Kim`=`kim`).
- §6의 ERD 미기재 타입·임시값, §10 Q3(`quiz_answer` PK) — Phase 2 이후 테이블이면 해당 Phase 제안서로.
- ENUM 상수(`UserStatus`, `AcademyStatus`, `MemberStatus`, `DevicePlatform` 등) 값 확정 → backend가 `@academy/shared`에 추가.
