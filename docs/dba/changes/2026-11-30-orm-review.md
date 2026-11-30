# ORM 추천안 DBA 검토 의견서

> 문서 상태: 초안 · 담당: dba

> 검토 대상: `docs/backend/decisions/orm.md` (초안, 1순위 Drizzle ORM 0.45.x · 2순위 TypeORM 1.1.x · Prisma 7 비추천)
> 기준 문서: `docs/dba/erd.md` v1.0(승인됨), `docs/pm/requirements.md`(승인됨)
> 검토일: 2026-11-30. 표기: **[확인]** = 웹 근거로 확인 · **[코드 확인]** = 배포된 패키지 파일(jsDelivr CDN)을 직접 열어 확인 · **[미확인]** = 확인하지 못함(추론 또는 PoC 필요)
> 이 문서는 의견서다. ERD·스키마는 수정하지 않았다. 5장·6장의 ERD 변경은 **제안**이며 사용자 승인 후 `erd.md`에 반영한다.

---

## 0. 결론 요약

**DBA 의견: Drizzle ORM(0.45.x) 1순위에 조건부 동의.**

backend가 붙인 조건(① `db.query` 금지 ② `generate`→검토→`migrate`만 사용 ③ JSON `customType` ④ PoC 후 확정)에 동의하며, DBA 관점에서 아래 조건을 **추가**한다.

| # | 추가 조건 | 이유 (요약) |
|---|---|---|
| C1 | **모든 FK·UNIQUE·CHECK·INDEX에 이름을 명시** (`fk_`/`uq_`/`ck_`/`ix_` 규칙). `.references()` 인라인 대신 `foreignKey({ name, ... })` 사용 | 자동 이름이 최대 59자까지 나옴(64자 한도에 근접). 이름이 바뀌면 불필요한 DROP/ADD가 생성됨 (§3.8) |
| C2 | **트랜잭션 격리 수준은 앱에서 `READ COMMITTED`로 명시**, 오류 1213·1020은 트랜잭션 전체 재시도 | MariaDB 11.8+ 기본값에서 REPEATABLE READ 쓰기 충돌(1020) + RR 스냅샷 때문에 "잠금 후 COUNT"가 낡은 값을 읽는 문제 (§3.9) |
| C3 | **DATETIME은 UTC, DATE·TIME은 KST 달력/벽시계 값**. 연결 `time_zone='+00:00'` 고정. `date`/`time` 컬럼은 `mode: 'string'` | Drizzle `datetime`(Date 모드)이 UTC를 전제로 읽고 씀 [코드 확인] (§3.3) |
| C4 | **마이그레이션 파일은 DBA만 생성하며 항상 최신 main 위에서 생성** | Drizzle 마이그레이터는 "마지막 적용 시각보다 나중 것"만 적용 → 늦게 병합된 과거 시각 마이그레이션은 **조용히 건너뜀** [코드 확인] (§3.2) |
| C5 | **적용된 마이그레이션 파일은 절대 수정하지 않는다** | 해시를 계산만 하고 비교하지 않아 수정해도 감지되지 않음 [코드 확인] (§3.2) |
| C6 | ENUM 값은 **끝에 추가만** 허용, 삭제·순서 변경은 단계적 마이그레이션 | ENUM 정의 변경은 `ALTER TABLE ... MODIFY`로 테이블 재작성·데이터 오류 위험 (§3.4) |
| C7 | 대소문자를 구분해야 하는 코드·토큰 컬럼은 `utf8mb4_bin` 콜레이션 (Drizzle 0.45 컬럼에 콜레이션 옵션이 없어 `customType`으로 정의) | 기본 콜레이션 `utf8mb4_uca1400_ai_ci`는 대소문자·악센트 무시 → 토큰 UNIQUE가 오탐 (§3.10) |

- backend 문서의 DB 관련 주장은 대부분 확인됐다. **정정·보완이 필요한 것 3가지**: ① JSON 반환값 — `mysql2` **3.23.0 이상은 MariaDB JSON을 확장 메타데이터로 자동 파싱**한다 [코드 확인] → `customType`은 "필수"가 아니라 "방어용 권장"으로 낮춤 ② 이슈 #6533(CHECK 걸린 컬럼 이름 변경)은 **MySQL 8에서만 실패하고 MariaDB는 같은 SQL을 받아들인다** [확인] ③ `innodb_snapshot_isolation` 기본값 ON은 11.6.2(비LTS)부터이며, **LTS 기준으로는 11.8부터 ON, 11.4는 OFF** [확인]. 상세는 2장.
- ERD v1.0의 까다로운 요소(복합 PK, self FK, CHECK, ENUM, JSON, UNIQUE)는 모두 Drizzle 0.45로 표현 가능하다(4장). ORM 때문에 ERD를 바꿀 필요는 없다.
- ORM과 무관한 ERD 결함 1건(`bill_item` 중복 차감 UNIQUE)과 요구사항 변경에 따른 인증 토큰 테이블을 **변경 제안**으로 정리했다(5장·6장).
- Q2(버전 노선): **0.45.x 안정판** 동의. Q3(롤백): **전진 전용 수용** 동의, 단 "제안서마다 역방향 SQL 문서화 + 적용 전 덤프"를 규칙으로 (8장).

---

## 1. 검토 범위·방법

- 대상 범위: DB 관리·마이그레이션·스키마 관점만. NestJS 연동·테스트 모킹·TS 6 호환성 판단은 backend 영역이므로 의견을 내지 않았다.
- 확인 방법
  - 웹: GitHub 이슈 원문, MariaDB 공식 문서·릴리스 노트, endoflife.date, Docker Hub 태그
  - 코드: `drizzle-orm@0.45.4`의 `mysql-core/{foreign-keys,primary-keys,unique-constraint,checks}.js`, `mysql-core/columns/{json,datetime,date,bigint,enum,varchar,common}.js`, `mysql-core/dialect.js`(마이그레이터), `mysql-core/session.{js,d.ts}`(트랜잭션 설정), `mysql2/session.js`(typeCast), `migrator.js` / `mysql2@3.22.3·3.23.0·3.26.0`의 `lib/parsers/text_parser.js`, `lib/packets/column_definition.js`
- 패키지 설치·DB 실행은 하지 않았다(지시에 따라). 실제 동작은 PoC에서 확인해야 한다(7장).

---

## 2. backend 근거 교차 확인 (DB 관련 주장)

| # | backend 주장 | 결과 | 비고 |
|---|---|---|---|
| 1 | Drizzle `db.query`가 MariaDB에서 `LEFT JOIN LATERAL` 때문에 실패, `mode: mariadb` 요청 오픈 (#2007, #1100) | **[확인]** 둘 다 오픈 | #2007: 2026-10 댓글에서 "v1 RC5에도 MariaDB 언급 없음, v1에서 지원 안 될 수도". #1100: MariaDB 10.4·11.2·11.4.2에서 재현 보고. **→ `db.query` 금지 조건은 1.0으로 가도 유지해야 할 가능성이 높다** |
| 2 | `drizzle-kit push`가 CHECK 있는 MariaDB에서 실패, `generate`는 정상 (#5550) | **[확인]** 오픈 | 재현 버전 MariaDB 10.4.32, 1.0.0-rc.4에서도 재현 보고. 실패 지점은 스키마 읽기(pull) 단계 → `pull`·`push` 모두 금지가 맞다 |
| 3 | `serial()` 사용 시 MariaDB 문법 오류, `bigint().autoincrement()`로 회피 (#3333) | **[확인]** 오픈 | 생성 SQL이 `serial AUTO_INCREMENT`로 중복 지정. 이슈의 회피책은 `int().autoincrement()`이며 `bigint`도 같은 원리로 회피됨(`MySqlColumnBuilderWithAutoIncrement` 공통) [코드 확인] |
| 4 | MySQL generate가 CHECK 걸린 컬럼 이름 변경 시 CHECK를 먼저 지우지 않음 (#6533) → DBA 검토 필요 | **[확인] 단, 정정** | 실패하는 것은 **MySQL 8.0/8.4**이고 이슈 본문에 "**MariaDB accepts the same SQL**"이라고 명시. 또 원인 코드 경로(`drizzle-kit/src/dialects/mysql/diff.ts`)는 1.0 계열 구조로 보이며 0.31.x 해당 여부는 [미확인]. 그래도 "이름 변경은 생성 SQL을 반드시 검토"라는 결론은 유지(이름 변경 자체를 운영 데이터에 쓰지 않는 규칙, §3.2) |
| 5 | Drizzle 롤백 없음, 논의 오픈 (discussion #1339) | **[확인]** | 공식 메인테이너 답변 없음. 커뮤니티 포크(`drizzle-migrations` 등)·Atlas 연동이 우회책으로 언급됨. 우리는 채택하지 않는다(8장 Q3) |
| 6 | MariaDB `JSON` = `LONGTEXT` + `json_valid` CHECK | **[확인]** | 정확히는 `LONGTEXT COLLATE utf8mb4_bin` 별칭이며 `JSON`으로 선언하면 CHECK가 **자동** 추가됨. `DESC`에는 `longtext`로 보임 |
| 7 | Drizzle `json()`은 읽을 때 파싱하지 않고 드라이버에 맡김 → MariaDB에서 문자열 반환 가능성 높음 | **[코드 확인] 단, 보완** | Drizzle 쪽은 맞다(`mapToDriverValue`만 있고 `mapFromDriverValue` 없음). 그러나 **`mysql2` 3.23.0(2026-07-14)부터 MariaDB 확장 메타데이터(`MARIADB_CLIENT_EXTENDED_METADATA`)의 `json` 형식을 보고 자동 파싱**한다(3.22.3에는 없음, 3.23.0·3.26.0에 있음). 즉 최신 `mysql2` + `JSON`으로 선언한 컬럼이면 객체로 올 가능성이 높다. 실제 서버가 해당 메타데이터를 보내는지는 [미확인] → PoC. `customType`은 "문자열이면 파싱" 방어형으로 권장(§3.6) |
| 8 | Drizzle `datetime({ mode: 'date' })`은 쓸 때 `toISOString()`(UTC), 읽을 때 `Z` 붙여 UTC 해석 | **[코드 확인]** | 추가 확인: Drizzle의 mysql2 세션은 `DATETIME`·`TIMESTAMP`·`DATE`를 **문자열로 받도록 typeCast를 강제**한다 → `mysql2`의 `timezone`/`dateStrings` 옵션과 무관하게 Drizzle이 변환. `date` 컬럼 Date 모드는 `new Date('YYYY-MM-DD')`(UTC 자정)로 해석 |
| 9 | MariaDB 11.6.2+ REPEATABLE READ 잠금 시 오류 1020 (`innodb_snapshot_isolation`) | **[확인] 단, 보완** | 기본값 ON 변경은 11.6.2 릴리스(MDEV-35124)가 맞다. MariaDB 공식 오류 문서는 "**11.8부터 ON, 10.6·10.11·11.4는 OFF**"로 LTS 기준으로 설명. 감지는 REPEATABLE READ·SERIALIZABLE에서만 일어나고, 공식 권장 대응은 ① 트랜잭션 전체 재시도 ② 나중에 바꿀 행은 `SELECT ... FOR UPDATE`로 읽기 ③ READ COMMITTED ④ 세션에서 OFF. NestJS outbox 문서도 같은 내용 + 지원 버전 "MariaDB 11.4.7+ 또는 11.8.2+" |
| 10 | `bigint({ mode: 'number' })` 선택 가능 | **[코드 확인]** | `Number(value)`로 변환. 2^53 초과 시 정밀도 손실(우리 규모에선 무관) |
| 11 | Drizzle 마이그레이션 산출물 `drizzle/<시각>_<이름>/migration.sql` + `snapshot.json` | **정정** | 이것은 1.0 계열 구조로 보인다. **0.45.4 마이그레이터는 `drizzle/meta/_journal.json`을 읽고 `drizzle/<tag>.sql`을 적용**한다(`--> statement-breakpoint`로 문장 분할) [코드 확인]. 스냅샷은 `drizzle/meta/<번호>_snapshot.json` [미확인: drizzle-kit 0.31 파일명] |
| 12 | Drizzle 이력 테이블명 [미확인] | **[코드 확인]** | `__drizzle_migrations`(id, hash, created_at). `migrationsTable` 옵션으로 변경 가능 |
| 13 | Prisma `migrate deploy`가 MariaDB 11.4/11.8에서 빈 오류 (#29838) | **[확인]** 오픈 | 재현 11.4.2·11.8.6, Prisma 6.19.0에서는 정상. 비추천 판단을 뒷받침 |
| 14 | Prisma #29728·#31216·#30818, TypeORM `@Check` MariaDB SQL, TypeORM JSON이 LONGTEXT로 보여 매번 변경 감지 | **[미확인]** | 1순위가 아니므로 이번 검토에서 확인하지 않음. TypeORM으로 전환할 경우 재확인 필요 |

---

## 3. backend §6 "DBA 검토 포인트" 의견

### 3.1 스키마·마이그레이션 위치 — `apps/api` 안 (권장) vs `packages/db`

**의견: `apps/api` 안에 둔다.** backend 제안 경로에 동의.

| 항목 | 경로 (제안) | 소유 |
|---|---|---|
| 스키마 | `apps/api/src/db/schema/*.ts` (도메인별 파일: `account.ts`, `lecture.ts`, `billing.ts`, `quiz.ts`, `communication.ts`) + `index.ts` | DBA |
| 공용 컬럼 타입 | `apps/api/src/db/schema/_types.ts` (JSON·바이너리 콜레이션 `customType`, 공통 `createdAt`/`updatedAt`) | DBA |
| 마이그레이션 | `apps/api/drizzle/` (`*.sql`, `meta/`) | DBA (생성·검토), backend는 수정 금지 |
| 설정 | `apps/api/drizzle.config.ts` | DBA |
| 시드 | `apps/api/src/db/seed/` | DBA (개발용 데이터), 테스트 픽스처는 tester |
| 로컬 DB | 루트 `docker-compose.yml` + `docker/mariadb/` (설정·초기화 SQL) | DBA |
| DB 연결 모듈·리포지토리 | `apps/api/src/db/*.module.ts`, 각 기능 모듈 | backend |

이유
- DB에 접속하는 것은 `apps/api` 하나뿐이다. `packages/*`는 `dist` 빌드 결과를 web·mobile-web도 소비하는 구조라, DB 스키마(테이블 정의·드라이버 의존)가 실수로 프런트 번들에 섞일 통로를 만들 이유가 없다.
- `packages/db`로 빼면 빌드 단계가 하나 늘고(`^build` 의존), `drizzle-kit`이 스키마 TS를 직접 읽는 구조와도 맞지 않는다.
- 나중에 배치 워커 등 두 번째 DB 소비자가 생기면 그때 분리한다(파일 이동만으로 가능).

주의: `CLAUDE.md`의 에이전트 수정 범위 표에 DBA 소유 경로(`apps/api/src/db/schema/**`, `apps/api/drizzle/**`, `apps/api/drizzle.config.ts`, 루트 compose)를 명시해야 backend와 충돌하지 않는다 → **PM 갱신 필요**.

### 3.2 마이그레이션 운영 규칙

Drizzle 0.45.4 마이그레이터 코드에서 확인한 동작 [코드 확인] 때문에 규칙이 필요하다.
- (a) 적용 여부를 **"DB에 마지막으로 적용된 마이그레이션의 시각보다 `when`이 큰 것"**으로만 판단한다. 파일별 적용 여부를 보지 않는다 → 브랜치 A에서 먼저 만든 마이그레이션이 브랜치 B보다 늦게 병합되면 **건너뛰어지고 오류도 없다.**
- (b) `hash`를 저장만 하고 비교하지 않는다 → 이미 적용된 파일을 고쳐도 감지되지 않아 환경마다 스키마가 달라진다.
- (c) 여러 마이그레이션을 하나의 트랜잭션으로 감싸지만, **MariaDB DDL은 암묵적 커밋**이라 실제로는 원자적이지 않다 → 중간 실패 시 앞 문장만 적용되고 이력은 안 남는 "반쯤 적용" 상태가 된다.

규칙 (제안)
1. 사용 명령: `drizzle-kit generate`(필요 시 `--custom`으로 빈 파일 생성 후 수동 SQL), 코드의 `migrate()` 또는 `drizzle-kit migrate`. **`push`·`pull`·`introspect` 금지.** `drop`(마이그레이션 파일 삭제)은 미적용 파일에 한해 DBA만.
2. **생성은 DBA만, 항상 최신 main을 받은 상태에서.** 병합 시 `meta/_journal.json`이 충돌하면 브랜치 쪽 마이그레이션을 지우고 다시 생성한다(규칙 (a) 대응).
3. **적용된 마이그레이션 파일은 수정 금지.** 고칠 것이 있으면 새 마이그레이션(규칙 (b) 대응).
4. 마이그레이션 하나 = 변경 제안서 하나(`docs/dba/changes/<날짜>-<주제>.md`). `--name`으로 주제명을 붙인다.
5. **작게 나눈다**: 스키마 변경(DDL)과 데이터 이전(DML)은 별도 파일. 실패 시 복구 범위를 줄이기 위함(규칙 (c) 대응). 실패하면 DB 상태를 확인해 남은 문장만 수동 적용하거나 백업에서 복원.
6. **생성 SQL 검토 체크리스트**: 의도하지 않은 DROP/RENAME, 제약·인덱스 이름이 규칙대로인지(§3.8), ENUM 값 순서(§3.4), CHECK가 모두 생성됐는지, `NOT NULL` 컬럼 추가 시 기존 행 기본값, 테이블 재작성이 일어나는 ALTER인지.
7. **운영 데이터가 생긴 뒤**: 컬럼 삭제·이름 변경·타입 축소 금지. 확장→이전→전환→(한참 뒤) 정리의 단계적 마이그레이션으로만.
8. **앱 기동 시 자동 마이그레이션 하지 않는다.** 명시적 명령(예: `pnpm --filter @academy/api db:migrate`)으로만. 테스트는 Vitest `globalSetup`에서 테스트 DB에 `migrate()`(backend 제안 동의).
9. **백업**: 로컬 단계에선 큰 변경 전 `mariadb-dump --single-transaction --routines --triggers` 권장. 실서버 이전 후에는 매 적용 전 필수.
10. 롤백: 8장 Q3 참고.

### 3.3 시각·타임존 — UTC vs KST

**의견: 시점(instant)은 UTC, 업무 날짜·시간표는 KST 그대로.** (memory 미해결 질문의 결론 제안)

| 데이터 | 컬럼 타입 | 저장 기준 | Drizzle 모드 | 예 |
|---|---|---|---|---|
| 시점 | `DATETIME` | **UTC** | `datetime({ mode: 'date' })` | `created_at`, `starts_at`, `checkin_opens_at`, `present_deadline`, `late_deadline`, `checked_at`, `paid_at`, `approved_at`, `expires_at` |
| 업무 날짜 | `DATE` | **KST 달력 날짜** | `date({ mode: 'string' })` (`'YYYY-MM-DD'`) | `birth_date`, `started_on`, `ended_on`, `period_start`, `period_end`, `due_date`, `exam_date` |
| 벽시계 시간 | `TIME` | **KST 현지 시각** | `time()` (문자열) | `lecture_schedule.start_time`, `end_time` |

이유
- Drizzle `datetime`(Date 모드)은 UTC를 전제로 쓰고 읽는다 [코드 확인]. KST로 저장하면 9시간 어긋난다.
- `DATE`를 Date 모드로 읽으면 `new Date('2026-12-01')` = UTC 자정 = KST 09:00이 되어, 날짜 비교·표시에서 하루 어긋나는 실수가 생기기 쉽다 → 문자열 모드.
- 시간표(`TIME`)는 "매주 화 19:00"이라는 현지 약속이므로 UTC로 바꾸면 안 된다. 회차 생성 시 `Asia/Seoul`로 해석해 `starts_at`(UTC)을 계산한다.
- 청구 기간 경계(`MONTH_FIRST` 매월 1일), 만 14세 판정, 결석 자동 처리 배치의 "오늘"은 **KST 기준으로 계산**한다(서비스 레이어 규칙). 학원별 시간대 컬럼은 국내 서비스라 두지 않는다(필요 시 `academy.timezone` 추가 제안).
- `TIMESTAMP` 대신 `DATETIME`: 2038년 한계와 세션 시간대에 따른 암묵적 변환이 없다.

함께 정할 설정
- 서버 `--default-time-zone=+00:00`, 앱 연결도 세션 `time_zone='+00:00'` 고정 → `DEFAULT CURRENT_TIMESTAMP`·`NOW()`도 UTC가 된다(Drizzle이 쓰는 값과 DB 기본값의 기준 일치).
- 소수 초: 기본 `DATETIME`(초 단위). 같은 초 안의 정렬이 필요한 곳(채팅)은 시각이 아니라 `id`로 정렬한다.
- → ERD "설계 원칙"에 시각 규칙 1줄 추가가 필요(ERD 변경 제안, 9장).

### 3.4 ENUM 값과 `@academy/shared` 상수의 단일 기준

**의견: `@academy/shared`를 단일 기준으로 하고, 스키마가 가져다 쓴다.** (반대 방향 의존 금지 — backend 의견 동의)
- Drizzle 0.45.4 `mysqlEnum`은 **객체도 받는다**(`Object.values(obj)` 사용) [코드 확인] → 현재 shared의 `MemberRole`(`as const` 객체) 그대로 `mysqlEnum('role', MemberRole)`로 쓸 수 있다. ENUM 정의 순서 = 객체 키 순서.
- API 응답·DTO에 나오는 ENUM(대부분)은 shared `domain/`에 두고, DB 내부에서만 쓰는 값(예: `quiz_question_concept.source`)도 일관성을 위해 shared에 둔다.
- 위험과 규칙
  - shared 상수를 바꾸면 다음 `generate`에서 `ALTER TABLE ... MODIFY COLUMN ... ENUM(...)`이 생긴다. **값 추가는 끝에만**(중간 삽입·순서 변경은 ENUM 내부 인덱스·`ORDER BY` 결과를 바꾸고 테이블 재작성 가능).
  - **값 삭제·이름 변경 금지**(기존 행이 있으면 strict 모드에서 오류). 필요 시: 새 값 추가 → 데이터 이전 → (나중에) 옛 값 제거.
  - shared의 ENUM 상수 파일 변경은 DBA 검토 대상으로 표시(파일 상단 주석 + 변경 시 PM이 DBA에 전달).
- `drizzle-kit generate`가 스키마를 읽을 때 `@academy/shared`의 `dist`가 필요하다 → `db:generate` 전에 shared 빌드(turbo 의존 설정은 backend).

### 3.5 CHECK 제약 표현

**의견: 문제없음. `check()`로 스키마에 기록하고 이름을 붙인다.**
- MariaDB는 10.2.1부터 CHECK를 실제로 검사한다. Drizzle 0.45.4 `check(name, sql)` 존재 [코드 확인].
- 이름 규칙 `ck_<테이블>_<의미>`. 주의: `JSON` 컬럼의 자동 CHECK는 **컬럼 이름과 같은 이름**으로 생기므로 테이블 CHECK 이름이 컬럼명과 겹치지 않게 접두사 필수.
- ERD에 명시된 것: `ck_quiz_max_attempts` (`max_attempts >= 1`).
- **스키마 작성 시 추가 제안**(ERD에 비고로 기록, 9장)

  | 테이블 | CHECK | 이유 |
  |---|---|---|
  | `lecture_schedule` | `day_of_week BETWEEN 0 AND 6`, `end_time > start_time` | 잘못된 시간표 방지 |
  | `lecture` | 판정 분 값 3개 `>= 0` | 음수 설정 방지 |
  | `lecture_session` | `ends_at > starts_at`, `checkin_opens_at <= starts_at`, `present_deadline <= late_deadline` | 스냅샷 값 일관성 |
  | `bill_item` | `kind`별 필수 FK (`LECTURE`→`lecture_id NOT NULL`, `PACKAGE`→`package_id NOT NULL`, `MAKEUP_DEDUCTION`→`session_id NOT NULL AND amount <= 0`) | 항목 종류와 참조 일치 |
  | `quiz_question` | `answer_index >= 0` | |
  | `payment` | `amount > 0` | |
  | `tuition_package`, `lecture` | `monthly_price >= 0`, `monthly_fee >= 0` | |

- `quiz_question.answer_index < JSON_LENGTH(choices)`처럼 JSON을 보는 CHECK도 MariaDB에서 가능하지만 [미확인: Drizzle 생성 SQL], 서비스 검증으로 충분하므로 넣지 않는다.
- 다른 테이블을 보는 검증(예: `exam_score.score <= exam.max_score`)은 CHECK로 불가 → 서비스 검증.

### 3.6 JSON 컬럼 (MariaDB `JSON` = `LONGTEXT`)

**의견: DDL은 `JSON`으로 선언하고, Drizzle에서는 방어형 `customType` 하나를 공통으로 쓴다.**
- DDL을 `LONGTEXT`가 아니라 `JSON`으로 두는 이유: `json_valid` CHECK가 자동으로 붙어 잘못된 JSON이 저장되지 않고, `utf8mb4_bin`이 적용되며, 클라이언트에 `json` 확장 메타데이터가 전달된다(`mysql2` 3.23+ 자동 파싱의 전제).
- `customType` 동작(제안): `dataType() → 'json'`, `toDriver = JSON.stringify`, `fromDriver = (v) => typeof v === 'string' ? JSON.parse(v) : v`. 드라이버가 파싱하든 안 하든 같은 결과가 나온다. 타입은 `$type<T>()` 대신 제네릭으로 컬럼별 지정.
- `mysql2` 최소 버전을 **3.23.0 이상**으로 고정 권장(드라이버 파싱이 되는 쪽으로 통일). 
- JSON 대상 컬럼(ERD): `payment.raw_response`, `quiz_generation.guide_answers`·`raw_output`, `quiz_question.choices`, `notification.data`. 모두 조회 조건에 쓰지 않는 "저장용"이다. 검색이 필요해지면 JSON 안을 인덱싱하지 말고 컬럼으로 승격한다.
- MariaDB JSON 중첩 한도 32단계(NestJS outbox 문서) — AI 원본 응답 저장 시 참고, 우리 스키마에선 문제없음.

### 3.7 PK 타입 — `BIGINT` ↔ `number`

**의견: `bigint('id', { mode: 'number' }).autoincrement().primaryKey()`, 부호 있는 `BIGINT`(ERD 그대로).**
- JS 안전 정수(2^53) 범위로 충분하고, API·DTO에서 `number`로 다루는 편이 단순하다. `bigint`(JS)는 JSON 직렬화가 안 되고, 문자열은 비교·정렬 실수가 잦다.
- FK 컬럼도 같은 타입·부호여야 한다(InnoDB 요구). `UNSIGNED`를 섞지 않는다.
- `serial()` 금지(#3333). 단, Drizzle 이력 테이블 `__drizzle_migrations`는 내부적으로 `id serial primary key`를 쓰는데, 단독 `SERIAL`은 MariaDB에서 유효(`BIGINT UNSIGNED NOT NULL AUTO_INCREMENT UNIQUE`)하므로 문제없음 [코드 확인 + MariaDB 문법 상식, 실제 생성은 PoC].
- **금액 집계 주의**: MariaDB `SUM()`은 `DECIMAL`을 반환하고 `mysql2`는 기본으로 DECIMAL을 **문자열**로 준다 → `sql<number>\`sum(...)\``의 타입과 실제 값이 어긋난다. 금액 합계는 `.mapWith(Number)`를 붙이는 규칙 필요 [미확인: PoC에서 확인]. 금액 컬럼은 `INT`(원, 부호 있음 — 할인·차감 음수).
- 1.0으로 올릴 때: rc.6에서 `bigint` 기본 반환이 문자열로 바뀌었다(backend 문서) → `mode`를 **항상 명시**하면 영향 없음.

### 3.8 FK·제약 이름 규칙 (64자 제한)

ERD v1.0의 FK 65개를 Drizzle 0.45.4 기본 규칙(`<테이블>_<컬럼>_<참조테이블>_<참조컬럼>_fk`) [코드 확인]으로 계산하면 **최장 59자**(`package_subscription_student_member_id_academy_member_id_fk`, `lecture_session_makeup_for_session_id_lecture_session_id_fk`). 지금은 64자 이내지만 여유가 5자뿐이고, 테이블이 늘면 넘는다. 기본 UNIQUE 이름(`<테이블>_<컬럼들>_unique`)도 최장 56자.

**규칙 (제안)**

| 대상 | 형식 | 예 |
|---|---|---|
| FK | `fk_<테이블>_<컬럼>` | `fk_lecture_session_makeup_for_session_id` |
| UNIQUE | `uq_<테이블>_<컬럼들>` | `uq_academy_member_academy_id_user_id` |
| INDEX | `ix_<테이블>_<컬럼들>` | `ix_attendance_student_member_id` |
| CHECK | `ck_<테이블>_<의미>` | `ck_quiz_max_attempts` |
| PK | (MariaDB는 PK 이름을 항상 `PRIMARY`로 둠 — 지정 불필요) | |

- 64자를 넘으면 컬럼명을 약어로 줄인다(테이블명은 줄이지 않음). 스키마 작성 시 DBA가 전수 확인.
- Drizzle 0.45의 컬럼 인라인 `.references()`는 이름을 받지 않으므로 **테이블 설정 콜백의 `foreignKey({ name, columns, foreignColumns })`만 사용**.
- InnoDB FK 이름은 데이터베이스 전체에서 유일해야 하므로 테이블명 포함 규칙이 필요하다.

**ON DELETE 정책 (제안)**: 기본 **`RESTRICT`**(명시하지 않으면 MariaDB 기본도 RESTRICT와 동일). 업무 데이터는 상태값으로 비활성화하고 행을 지우지 않는다. `CASCADE`는 부모와 생명주기가 완전히 같은 연결·부속 테이블만: `tuition_package_lecture`, `quiz_question_concept`, `notice_attachment`, `chat_room_member`, `device_token`(사용자 탈퇴 시). `SET NULL`은 쓰지 않는다(이력 유실). → 테이블별 삭제 방식(소프트/하드)과 함께 스키마 작성 제안서에서 확정(memory 미해결 질문).

### 3.9 격리 수준과 잠금

**의견: 앱 트랜잭션 기본 격리 수준을 `READ COMMITTED`로 명시하고, 재시도 정책을 둔다.**

근거
1. MariaDB 11.8 이상(권장 버전, §3.10)은 `innodb_snapshot_isolation=ON`이 기본 → REPEATABLE READ에서 "내 스냅샷 이후 다른 트랜잭션이 바꾼 행"을 잠그면 1020 오류로 **트랜잭션 전체가 롤백**된다 [확인]. READ COMMITTED에서는 감지하지 않는다 [확인].
2. 더 중요한 이유 — **REPEATABLE READ에서는 "잠금 후 COUNT"가 낡은 값을 읽을 수 있다.** 가족 코드 가입 트랜잭션에서 `family`를 `FOR UPDATE`로 잠그기 **전에** 일반 SELECT(예: 학원 상태 확인)를 한 번이라도 하면 스냅샷이 그 시점에 고정된다. 이후 잠금을 기다렸다 얻은 뒤 `SELECT COUNT(*) ... role='PARENT'`(일반 읽기)를 하면 앞 트랜잭션이 추가한 학부모가 보이지 않아 **3번째 학부모가 들어간다.** READ COMMITTED는 문장마다 최신 커밋을 읽으므로 이 실수가 안전해진다. (InnoDB 일관성 읽기 동작에 근거한 추론 → PoC 4번에서 재현 확인)
3. Drizzle 0.45.4는 트랜잭션별 `isolationLevel: 'read committed'`를 지원한다(`SET TRANSACTION ISOLATION LEVEL ...` 실행) [코드 확인]. 연결 풀 단위로 세션 기본값을 주는 방식도 가능(backend 구현 선택).

규칙 (제안)
- 기본: `READ COMMITTED`. 서버 설정도 compose에서 `--transaction-isolation=READ-COMMITTED`로 맞춰 수동 쿼리·테스트와 동작을 일치시킨다. `innodb_snapshot_isolation`은 기본값(ON) 유지(운영과 같은 조건에서 개발).
- 동시성 제약(학부모 2명, 응시 횟수, 결제 승인, 청구서 생성)은 **"부모 행 `FOR UPDATE` 먼저 → 그 다음 읽기·쓰기"** 순서로 작성.
- 여러 문장에 걸쳐 일관된 스냅샷이 필요한 **읽기 전용** 집계(예: 리포트)만 `repeatable read` + `accessMode: 'read only'`로 예외 지정(쓰기가 없으면 1020 없음).
- 재시도: 오류 **1213(교착)·1020(스냅샷 충돌)** → 트랜잭션 전체를 최대 3회, 짧은 무작위 지연 후 재시도. **1205(잠금 대기 시간 초과)** 는 재시도하지 않고 오류 응답. (구현은 backend)
- 참고: READ COMMITTED + 바이너리 로그 `STATEMENT` 형식은 InnoDB에서 거부된다. MariaDB 기본은 `MIXED`이고 로컬 Docker는 binlog를 켜지 않으므로 지금은 무관. 실서버 이전 시 `binlog_format=ROW` 확인.

### 3.10 로컬·테스트 DB (docker-compose) — 버전·문자셋

**버전: `mariadb:11.8.10`(LTS, 패치 버전까지 고정) 권장.** (compose 파일은 ORM 확정 후 작성)

| 후보 | GA | 커뮤니티 지원 종료 | 최신 패치(조사일) | `innodb_snapshot_isolation` 기본 | 평가 |
|---|---|---|---|---|---|
| 11.4 LTS | 2024-05 | 2029-05 | 11.4.14 | OFF | 안정적이나 운영 기본값과 다른 동작에 익숙해질 위험 |
| **11.8 LTS** | 2025-06 | 2028-06 | **11.8.10** | ON | **권장**. 패치 10회로 성숙, NestJS outbox 지원 범위(11.8.2+) |
| 12.3 LTS | 2026-05 | 2029-06 | 12.3.4 | ON | 최신 LTS. 12.x 스냅샷 격리 관련 버그 보고(MDEV-40182 등)·`utf8mb4` 콜레이션 매핑 회귀 보고(MDEV-40343, 12.3.2) 있음 → 실서버 이전 시점에 재검토 |

- 출처: endoflife.date, mariadb.org 공지, Docker Hub 태그(`11.8.10`, `12.3.4` 존재 확인) [확인]. 11.8의 지원 종료가 11.4보다 빠르다는 점(LTS 지원 기간이 5년→3년으로 단축)은 실서버 이전 때 12.3 이상으로 올리는 계획으로 대응.
- Drizzle의 MariaDB 이슈 재현 보고는 10.4~11.4가 대부분이라, 11.8에서의 동작은 PoC로만 확인 가능 [미확인].

**문자셋·콜레이션**: 서버·DB 기본 `utf8mb4` / `utf8mb4_uca1400_ai_ci`.
- 11.6부터 서버 기본값과 같다 [확인]. 그래도 compose에서 `--character-set-server=utf8mb4 --collation-server=utf8mb4_uca1400_ai_ci`를 **명시**한다(배포판·이미지 차이 방지).
- Drizzle은 `CREATE TABLE`에 문자셋을 쓰지 않으므로 테이블은 DB 기본값을 따른다. 따라서 DB 생성 시 문자셋을 반드시 지정.
- `_ai_ci`는 대소문자·악센트를 무시한다 → `login_id`·`email` UNIQUE에는 바람직(대소문자 다른 중복 가입 방지, 이메일은 소문자로 정규화 저장).
- **대소문자를 구분해야 하는 컬럼은 `utf8mb4_bin`**: `payment.payment_key`, `payment.order_id`, `device_token.token`, `lecture_session.qr_token`, 그리고 앞으로 생길 토큰 해시. `family.code`·`academy.teacher_join_key`·`checkin_code`는 **대문자+숫자로만 생성하고 입력도 대문자로 정규화**하면 `_ai_ci` 그대로 둬도 된다(사용자 입력 편의) — 생성 규칙은 backend와 합의 필요.
- Drizzle 0.45.4 `varchar` 등에는 **콜레이션 옵션이 없다** [코드 확인: `columns/varchar.js`·`common.js`에 collate/charset 없음] → `customType`의 `dataType()`이 `varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`을 반환하도록 정의(생성 SQL에 그대로 들어가는지 PoC 확인).

**계정·DB 분리 (제안)**
- 개발 DB `academy_dev`, 테스트 DB `academy_test`(초기화 SQL로 생성), 앱 계정 `academy`(두 DB에만 권한). root 비밀번호는 `.env`(커밋 금지), 예시는 `.env.example`.
- 서버 옵션(compose `command`): 문자셋·콜레이션, `--default-time-zone=+00:00`, `--transaction-isolation=READ-COMMITTED`, `--sql-mode`는 기본값(STRICT_TRANS_TABLES 포함) 유지.
- 볼륨: 개발 DB는 이름 있는 볼륨, 테스트 DB는 매 실행 시 `migrate()` 후 TRUNCATE(또는 DROP·CREATE). 볼륨 삭제는 PM 승인 사항.
- e2e 병렬 실행 시 파일 간 데이터 충돌 → `fileParallelism: false` 또는 워커별 DB(`academy_test_<n>`) 중 택1 (backend·tester와 결정).

### 3.11 (backend §6-11) `bill_item` 중복 차감 방지

→ 5장 변경 제안 A.

---

## 4. ERD v1.0 구현 가능성 점검 (Drizzle 0.45.4 기준)

| ERD 요소 | 예시 테이블 | Drizzle 표현 | 판정 | 비고 |
|---|---|---|---|---|
| 복합 PK | `tuition_package_lecture(package_id, lecture_id)`, `quiz_question_concept(question_id, concept_id)`, `quiz_result(quiz_id, student_member_id)` | `primaryKey({ columns: [...] })` [코드 확인] | 문제없음 | `quiz_result`의 `best_attempt_id`·`latest_attempt_id` FK는 별도 `foreignKey()`. 복합 PK 첫 컬럼이 아닌 쪽(`lecture_id`, `concept_id`)에는 FK용 인덱스가 InnoDB에 의해 자동 생성됨 |
| self FK | `lecture_session.makeup_for_session_id` → `lecture_session.id` | 테이블 콜백의 `foreignKey({ name, columns: [t.makeupForSessionId], foreignColumns: [t.id] })` [코드 확인: 같은 테이블 컬럼 허용 구조] | 문제없음 (PoC에서 생성 SQL 확인) | `db.query`를 안 쓰므로 Drizzle `relations()` 정의도 불필요. 자기참조 조회는 `alias()` + 조인 |
| CHECK | `quiz.max_attempts >= 1` | `check('ck_quiz_max_attempts', sql\`${t.maxAttempts} >= 1\`)` | 문제없음 | `push` 금지로 #5550 회피. 3.5의 추가 CHECK도 같은 방식 |
| ENUM | `academy_member.role`, `lecture_session.makeup_status`(NULL 허용) 등 다수 | `mysqlEnum('role', MemberRole)` (객체 허용) [코드 확인] | 문제없음 | NULL 허용 ENUM은 `.notNull()` 생략. 값 변경 규칙 3.4 |
| JSON | `quiz_question.choices`, `payment.raw_response` | 공통 `customType`(3.6) | 문제없음 (조건부) | 드라이버 파싱 여부 PoC |
| UNIQUE (복합) | `academy_member(academy_id, user_id)`, `quiz_attempt(quiz_id, student_member_id, attempt_no)` | `unique('uq_...').on(...)` [코드 확인] | 문제없음 | |
| UNIQUE (NULL 허용) | `user.phone`, `user.email`, `payment.payment_key` | 컬럼 `.unique('uq_...')` | 문제없음 | MariaDB UNIQUE는 NULL 여러 개 허용 → "선택 입력 + 입력 시 중복 불가" 의도와 일치 |
| UNIQUE (조건부) | `bill_item` "UNIQUE(`session_id`, 청구 학생)" | — | **ERD 문제** | ORM 무관. MariaDB에 부분 인덱스가 없음 → 5장 |
| 자기 순환이 아닌 상호 참조 | `quiz_result.best_attempt_id` → `quiz_attempt` (같은 학생·퀴즈) | `foreignKey()` | 문제없음 | "같은 학생의 응시인지"는 복합 FK로 강제 가능하나(`quiz_attempt`에 UNIQUE(id, quiz_id, student_member_id) 필요) 과함 → 서비스 검증 |
| 학원 경계 | `lecture.teacher_member_id`의 학원 = `lecture.academy_id` | — | 현 ERD는 서비스 검증 | ORM 무관. 복합 FK로 DB 보장이 가능하지만 테이블 전반에 UNIQUE(id, academy_id)가 필요해 과함 → 서비스 레이어 + 테스트로 보장 (설계 원칙 1의 범위는 "학원 범위 데이터가 `academy_member.id`를 참조"까지로 해석) |
| `created_at`/`updated_at` | 전 테이블 | `datetime().notNull().defaultNow()`, `.onUpdateNow()` | 문제없음 (PoC) | 세션 `time_zone='+00:00'` 전제(3.3) |
| `DATE`/`TIME` | `bill.due_date`, `lecture_schedule.start_time` | `date({ mode: 'string' })`, `time()` | 문제없음 | 3.3 |

결론: **backend가 제시한 Drizzle 제약(`db.query` 미사용, `push`/`pull` 금지, JSON `customType`)은 ERD v1.0 구현에 걸림돌이 되지 않는다.** `db.query`가 없어도 모든 관계는 명시적 조인으로 조회할 수 있고, ERD의 제약은 모두 `generate`가 만드는 DDL로 표현된다. 남는 위험은 "Drizzle이 MariaDB를 공식 지원하지 않는다"는 점 하나이며 PoC로 확인한다.

---

## 5. 변경 제안 A — `bill_item` 중복 차감 방지 (ERD 변경, 승인 필요)

### 문제
ERD `bill_item.session_id` 비고: "같은 회차가 두 번 차감되지 않도록 UNIQUE(`session_id`, 청구 학생) 검증". 학생은 `bill.student_member_id`에 있어 `bill_item`에 DB UNIQUE를 걸 수 없다. 또 **취소된 청구서(`CANCELED`)의 차감 항목은 중복 판정에서 빠져야** 하는데(취소 후 다시 발행하는 청구서에 같은 차감이 들어가야 함), MariaDB에는 부분(조건부) 인덱스가 없다.

### 선택지

| 안 | 내용 | 장점 | 단점 |
|---|---|---|---|
| A1. 서비스 검증만 | 청구서 생성 트랜잭션에서 학생의 `academy_member` 행(또는 `bill`)을 `FOR UPDATE`로 잠그고, 취소되지 않은 청구서에 같은 `session_id` 차감이 있는지 조회 후 삽입 | ERD 변경 없음 | DB가 보장하지 않음. 잠금 순서·격리 수준 실수 시 중복 가능. 원장의 수동 항목 추가 경로마다 같은 검증 필요 |
| **A2. 비정규화 + 생성 컬럼 UNIQUE (권장)** | `bill_item`에 ① `student_member_id` ② `voided_at` ③ 생성 컬럼 `dedup_session_id` 추가 → UNIQUE(`dedup_session_id`, `student_member_id`) | DB가 중복을 막음. 취소 청구서는 자동 제외 | 컬럼 3개 추가, 청구서 취소 시 항목 `voided_at` 갱신 필요 |
| A3. 차감 원장 테이블 | `makeup_deduction(session_id, student_member_id, amount, bill_item_id NULL)` UNIQUE(`session_id`,`student_member_id`) — 미실시 표시 시 대상 학생별로 생성, 청구 시 연결 | "이월 대기 차감" 조회·관리가 명확 | 테이블 추가, 흐름 변경 폭이 큼. 취소 시 연결 해제 규칙은 여전히 필요 |

### 권장안 A2 상세

| 컬럼 (추가) | 타입 | 비고 |
|---|---|---|
| `student_member_id` | BIGINT NOT NULL | `bill.student_member_id`와 같은 값(비정규화). **복합 FK** `(bill_id, student_member_id)` → `bill(id, student_member_id)`로 일치를 DB가 보장. 이를 위해 `bill`에 UNIQUE(`id`, `student_member_id`) 추가 |
| `voided_at` | DATETIME NULL | 청구서가 `CANCELED`가 되는 트랜잭션에서 그 청구서의 모든 항목에 설정 |
| `dedup_session_id` | BIGINT, 생성 컬럼 `AS (IF(voided_at IS NULL, session_id, NULL)) PERSISTENT` | 유효한 차감 항목에서만 값이 있음 |
| 제약 | UNIQUE `uq_bill_item_dedup_session_id_student_member_id` (`dedup_session_id`, `student_member_id`) | NULL은 중복 허용 → 차감이 아닌 항목·취소된 항목은 제외 |

- 영향 범위: ERD 3장 `bill`·`bill_item`, 청구서 생성·취소 API(backend), 원장의 수동 항목 추가(같은 회차 차감을 수동으로 넣으면 UNIQUE 위반 → 409 응답).
- 마이그레이션: 최초 스키마 작성 전이므로 초기 마이그레이션에 포함(데이터 이전 없음).
- 롤백: 초기 스키마 단계라 해당 없음. 운영 후라면 UNIQUE 제거 → 생성 컬럼 제거 순(컬럼 삭제는 운영 데이터 규칙상 보류).
- 확인 필요: Drizzle 0.45 MySQL 컬럼의 `generatedAlwaysAs(sql, { mode: 'stored' })`가 MariaDB가 받는 SQL(`STORED`는 `PERSISTENT`의 별칭)로 생성되는지 [미확인] → PoC 항목 추가. 생성 컬럼이 안 되면 `dedup_session_id`를 일반 컬럼으로 두고 앱이 값을 관리 + CHECK(`dedup_session_id IS NULL OR dedup_session_id = session_id`)로 대체.
- **사용자 결정 필요**: "청구서를 취소하면 그 청구서의 보강 미실시 차감은 다음 청구서로 다시 넘어간다"가 맞는지(정책). 맞다면 A2, 차감을 "한 번 발행되면 끝"으로 본다면 `voided_at` 없이 UNIQUE(`session_id`, `student_member_id`)만으로 충분.
- 함께 확인: 자동 생성된 `DRAFT` 청구서를 재생성할 때 기존 `DRAFT`를 **물리 삭제**할지(→ 소프트 삭제 정책), `CANCELED`로 둘지.

---

## 6. 변경 제안 B (선택) — 이메일 인증·비밀번호 재설정 (ERD 변경, 승인 필요)

요구사항 변경(2026-11-30): 원장·강사·학부모 이메일 필수, 계정 찾기 = ① 이메일 인증 ② 원장 초기화 ③ 학생은 학부모가 재설정. 현재 ERD에 토큰 저장소가 없다. Phase 1 설계 시 확정하되 초안을 남긴다.

### `user` 변경

| 컬럼 | 변경 | 비고 |
|---|---|---|
| `email` | 비고만 변경 (`NULL` 허용 유지) | "원장·강사·학부모 필수(서비스 검증), 학생은 받지 않음". 역할이 학원별이라 DB `NOT NULL`로 강제 불가. 소문자 정규화 저장 |
| `email_verified_at` | 추가, DATETIME NULL | 가입 시 이메일 인증을 요구할지에 따라 (질문 B-1) |
| `password_must_change` | 추가, BOOLEAN NOT NULL DEFAULT FALSE | 원장이 초기화하면 TRUE → 다음 로그인 시 변경 강제 (memory 미해결 질문, 질문 B-2) |
| `password_changed_at` | 추가, DATETIME NULL | 비밀번호 변경 시 이전 refresh 토큰 무효화 판단에 사용 가능 (backend 인증 설계와 연계) |

### `auth_token` (신규) — 이메일 인증·재설정 토큰

| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| user_id | FK(user) | `fk_auth_token_user_id`, ON DELETE CASCADE |
| purpose | ENUM(`EMAIL_VERIFY`,`PASSWORD_RESET`,`FIND_LOGIN_ID`) | 값은 `@academy/shared` |
| email | VARCHAR(255) | 발송 대상 주소 스냅샷 (이메일 변경 인증 대비) |
| token_hash | CHAR(64) `utf8mb4_bin` | 원문 토큰(링크) 또는 6자리 코드의 SHA-256. **원문은 저장하지 않음**. UNIQUE `uq_auth_token_token_hash` |
| attempt_count | TINYINT NOT NULL DEFAULT 0 | 코드 방식일 때 입력 실패 횟수(무차별 대입 방지, 예: 5회 초과 시 무효) |
| expires_at | DATETIME | UTC. 예: 재설정 30분 |
| used_at | DATETIME NULL | 1회 사용 |
| created_at | DATETIME | |
| 인덱스 | `ix_auth_token_user_id_purpose_created_at` | 새 토큰 발급 시 이전 미사용 토큰 무효화, 발송 횟수 제한 조회 |

- 삭제 정책: 하드 삭제. 만료 후 일정 기간(예: 7일) 지난 행은 배치로 삭제(소프트 삭제 없음).
- 원장의 구성원 비밀번호 초기화 이력: 보안상 "누가 언제 누구를 초기화했는지" 기록이 필요하면 별도 감사 테이블을 제안 예정(질문 B-3). 학부모의 자녀 비밀번호 재설정도 같은 테이블에 기록 가능.
- 학생 계정 찾기(학부모가 재설정)는 토큰이 필요 없다(`family`로 권한 확인).

---

## 7. PoC에 DBA가 추가로 검증하고 싶은 항목

backend §5의 1~6에 아래를 추가한다. 결과는 backend 문서 부록에 기록하고, DBA가 스키마 관점 결과를 확인한다.

| # | 항목 | 확인 방법 | 실패 시 |
|---|---|---|---|
| D1 | 서버 버전·설정 | `mariadb:11.8.10` + 3.10 설정으로 기동, `SELECT @@version, @@innodb_snapshot_isolation, @@transaction_isolation, @@time_zone, @@character_set_server, @@collation_server` | 설정 수정 |
| D2 | 생성 DDL 전수 확인 | `generate` 결과 SQL과 `SHOW CREATE TABLE`을 대조: FK·UNIQUE·CHECK 이름이 명시한 대로인지, `bigint ... AUTO_INCREMENT`(serial 아님), ENUM 순서, `ON DELETE` | 문제 문장은 수동 SQL로 보정 가능한지 판단 |
| D3 | 두 번째 `generate`가 빈 결과인지 | 스키마 변경 없이 `generate`를 다시 실행 → 새 마이그레이션이 생기지 않아야 함(스냅샷 안정성, 특히 `customType`·CHECK·생성 컬럼) | 매번 변경이 잡히면 해당 표현 방식 교체 |
| D4 | JSON 왕복 | `customType` 없이 `json()`으로 읽었을 때 객체인지 문자열인지(`mysql2` 3.23+). `customType` 적용 후 둘 다 객체인지. 잘못된 JSON 저장 시 `json_valid` CHECK 위반 | `customType` 필수로 격상 |
| D5 | 시각 왕복 | `datetime` 저장값이 DB에 UTC로 들어가는지(`SELECT`로 직접 확인), `DEFAULT CURRENT_TIMESTAMP`와 앱이 쓴 값의 기준 일치, `date({ mode: 'string' })` 왕복 | 세션 `time_zone` 설정 방식 수정 |
| D6 | 격리 수준별 학부모 동시 가입 | backend 4번을 **RR(스냅샷 격리 ON)·RC 각각**, 그리고 "잠금 전에 일반 SELECT를 하는 코드"로도 실행 → RR에서 3번째 가입 또는 1020이 나는지, RC에서 막히는지 | 격리 수준 규칙(3.9) 재검토 |
| D7 | 1020·1213 재시도 | 의도적으로 충돌을 만들어 오류 코드가 Drizzle 예외에서 꺼내지는지(`errno`) 확인 | 재시도 래퍼 설계 수정 |
| D8 | 금액 합계 타입 | `sum(bill_item.amount)`가 문자열로 오는지, `.mapWith(Number)` 적용 후 number인지 | 규칙 문서화 |
| D9 | 콜레이션 `customType` | `varchar ... COLLATE utf8mb4_bin` customType이 DDL에 그대로 들어가고 D3에서 재생성되지 않는지, 대소문자만 다른 토큰 2개가 UNIQUE를 통과하는지 | 토큰 생성 규칙(대문자 고정 등)으로 대체 |
| D10 | 생성 컬럼 | 5장 A2의 `generatedAlwaysAs`가 MariaDB에서 적용되고 UNIQUE가 동작하는지 | 일반 컬럼 + CHECK 대체안 |
| D11 | 마이그레이션 실패·순서 | ① 문장 3개 중 2번째가 실패하는 마이그레이션 → DB에 남는 상태 확인 ② 과거 시각 마이그레이션을 나중에 추가 → 건너뛰는지 확인(규칙 3.2-2의 근거 재현) | 운영 규칙 보강 |
| D12 | ESM 스키마 로드 | `drizzle-kit generate`가 `.js` 확장자 상대 import와 `@academy/shared`(dist) import가 있는 스키마를 읽는지 [미확인] | 스키마 파일 import 방식 조정 |

---

## 8. backend 질문 Q2·Q3에 대한 DBA 의견

### Q2. Drizzle 0.45.x 안정판 vs 1.0 RC → **0.45.x 안정판 동의**
- DBA 입장에서 가장 큰 차이는 **마이그레이션 산출물 구조**다. 0.45(drizzle-kit 0.31)는 `meta/_journal.json` 방식, 1.0은 폴더 단위 구조로 바뀐 것으로 보인다(#6533의 코드 경로, backend 문서 3.5) → 1.0 정식 전환 시 **마이그레이션 이력 변환 절차**가 필요할 수 있다 [미확인]. 따라서 "1.0 RC로 시작해서 업그레이드를 피한다"는 이점도 RC 사이의 변경 가능성 때문에 보장되지 않는다.
- 1.0도 MariaDB 공식 지원·`db.query`의 LATERAL 문제 해결이 불확실하다(#2007의 2026-10 댓글). 1.0으로 가도 DB 관점의 이점이 확인되지 않는다.
- 조건: 1.0 정식 후 업그레이드는 **별도 변경 제안서**로 다루고, 업그레이드 PoC에서 "기존 마이그레이션 이력이 그대로 인식되는지"를 먼저 확인한다. 그 전까지 `drizzle-orm`·`drizzle-kit`·`mysql2` 버전을 정확히 고정(`~` 또는 정확한 버전)한다.

### Q3. 롤백 없는 전진 전용 마이그레이션 → **동의 (조건부)**
- 전진 전용을 받아들인다. MariaDB DDL은 어차피 트랜잭션으로 되돌릴 수 없어서, up/down이 있는 TypeORM도 "down이 실제로 안전하게 돌아간다"는 보장은 약하다(특히 데이터가 사라지는 DROP의 down은 데이터를 복구하지 못함). 롤백의 실질은 **백업 복원 + 역방향 변경**이다.
- 조건
  1. 변경 제안서(`docs/dba/changes/`)마다 **역방향 SQL을 문서로 작성**(실행 파일로 두지 않음). 문제가 생기면 그 SQL을 새 전진 마이그레이션으로 만든다.
  2. 공유 환경(실서버·스테이징)에 적용하기 전 **반드시 덤프**. 로컬은 권장.
  3. 운영 데이터가 생긴 뒤에는 파괴적 변경을 하지 않는 규칙(3.2-7)으로 "되돌려야 하는 상황" 자체를 줄인다.
- 실서버 이전 시점에 이 정책을 다시 검토한다(backend 의견과 같음).

---

## 9. 사용자 승인이 필요한 항목

| # | 항목 | DBA 권장 |
|---|---|---|
| U1 | ORM: Drizzle 0.45.x 조건부 채택 (PoC 후 확정) | 동의 + 추가 조건 C1~C7 |
| U2 | 시각 규칙: DATETIME=UTC, DATE·TIME=KST (ERD 설계 원칙에 추가) | 3.3 |
| U3 | 격리 수준 READ COMMITTED 기본 + 재시도 정책 | 3.9 |
| U4 | 로컬 DB `mariadb:11.8.10`, `utf8mb4_uca1400_ai_ci`, 토큰류 `utf8mb4_bin` | 3.10 |
| U5 | 스키마·마이그레이션 위치(`apps/api` 안)와 DBA 소유 경로 → CLAUDE.md 수정 범위 표 갱신 | 3.1 |
| U6 | 변경 제안 A: `bill_item` A2안 + "청구서 취소 시 차감 재이월" 정책 확인 | 5장 |
| U7 | 변경 제안 B: `auth_token` 테이블·`user` 컬럼 추가 (Phase 1 설계 때 확정해도 됨) | 6장 |
| U8 | ERD에 CHECK 추가(3.5 표)·이름 규칙(3.8)·ON DELETE 기본 RESTRICT 기록 | 스키마 작성 제안서에서 함께 |

## 10. 질문 목록 (PM → 사용자 또는 관련 에이전트)

1. (사용자) 청구서를 취소하면 그 청구서에 들어 있던 보강 미실시 차감은 다음 청구서로 다시 넘어가야 하나요? (5장)
2. (사용자/backend) 자동 생성된 `DRAFT` 청구서를 다시 생성할 때 기존 `DRAFT`는 삭제하나요, `CANCELED`로 남기나요?
3. (사용자/designer) 이메일 인증 방식은 **링크**인가요, **6자리 코드 입력**인가요? (모바일 앱에서는 코드 입력이 딥링크보다 단순) — B-1과 함께: 가입 시 이메일 인증도 받나요, 계정 찾기 때만 쓰나요?
4. (사용자) 원장이 비밀번호를 초기화한 구성원은 다음 로그인 때 비밀번호 변경을 강제하나요? (B-2)
5. (사용자) 원장의 비밀번호 초기화·학부모의 자녀 비밀번호 재설정 이력을 남겨야 하나요? (B-3, 감사 테이블 여부)
6. (backend) `family.code`·`teacher_join_key`·`checkin_code`를 대문자+숫자로만 생성하고 입력을 대문자로 정규화하는 데 동의하나요? (동의 시 해당 컬럼은 기본 콜레이션 유지)
7. (backend/tester) e2e 테스트 DB 격리: 파일 직렬 실행 vs 워커별 DB 중 어느 쪽인가요?

## 11. 다음 단계 제안

1. 사용자 결정: U1(PoC 진행 여부 포함, backend Q1) → PoC 진행 시 DBA가 PoC용 compose·대표 테이블 스키마를 **PoC 브랜치에서만** 작성(7장 D1~D12 확인).
2. PoC 통과 후: DBA가 `docs/dba/changes/<날짜>-initial-schema.md`(초기 스키마 제안서: 테이블별 소프트 삭제 여부, CHECK·인덱스·ON DELETE 전체 목록, 변경 제안 A·B 반영 여부) 작성 → 승인 → `erd.md` v1.1 갱신 → 스키마·초기 마이그레이션·compose 작성.

---

## 근거 링크

- Drizzle 이슈: [#2007](https://github.com/drizzle-team/drizzle-orm/issues/2007) · [#1100](https://github.com/drizzle-team/drizzle-orm/issues/1100) · [#5550](https://github.com/drizzle-team/drizzle-orm/issues/5550) · [#3333](https://github.com/drizzle-team/drizzle-orm/issues/3333) · [#6533](https://github.com/drizzle-team/drizzle-orm/issues/6533) · [롤백 논의 #1339](https://github.com/drizzle-team/drizzle-orm/discussions/1339)
- Prisma 이슈: [#29838](https://github.com/prisma/prisma/issues/29838)
- MariaDB: [JSON 데이터 타입](https://mariadb.com/docs/server/reference/data-types/string-data-types/json) · [오류 1020](https://mariadb.com/docs/server/reference/error-codes/mariadb-error-codes-1000-to-1099/e1020) · [11.6.2 릴리스 노트](https://mariadb.com/docs/release-notes/community-server/old-releases/11.6/11.6.2) · [MDEV-35124](https://jira.mariadb.org/browse/MDEV-35124) · [MDEV-35488](https://jira.mariadb.org/browse/MDEV-35488) · [문자셋·콜레이션 설정](https://mariadb.com/docs/server/reference/data-types/string-data-types/character-sets/setting-character-sets-and-collations) · [MDEV-40343](https://jira.mariadb.org/browse/MDEV-40343) · [MDEV-40182](https://jira.mariadb.org/browse/MDEV-40182) · [12.3 LTS 출시](https://mariadb.org/mariadb-server-12-3-lts-released/) · [11.8 LTS](https://mariadb.org/11-8-is-lts/)
- 버전 수명: [endoflife.date/mariadb](https://endoflife.date/mariadb) · Docker Hub `library/mariadb` 태그 API
- 스냅샷 격리 영향 사례: [Percona 블로그](https://www.percona.com/blog/mariadbs-snapshot-isolation-a-fix-that-breaks-more-than-it-fixes/) · [Arch Linux 인프라 MR](https://gitlab.archlinux.org/archlinux/infrastructure/-/merge_requests/896)
- NestJS: [outbox 문서(MariaDB 주의사항)](https://docs.nestjs.com/reliability/outbox.md)
- 직접 확인한 패키지 파일(jsDelivr): `drizzle-orm@0.45.4` — `mysql-core/foreign-keys.js`, `primary-keys.js`, `unique-constraint.js`, `checks.js`, `dialect.js`, `session.js`·`session.d.ts`, `columns/{json,datetime,date,bigint,enum,varchar,common}.js`, `columns/custom.d.ts`, `mysql2/session.js`, `migrator.js` / `mysql2@3.22.3·3.23.0·3.26.0` — `lib/parsers/text_parser.js`, `lib/packets/column_definition.js`
