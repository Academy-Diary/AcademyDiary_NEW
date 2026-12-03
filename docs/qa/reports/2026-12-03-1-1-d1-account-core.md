# QA 보고서 — 1-1 PR D1 `0000_account_core` 마이그레이션

> 검사일: 2026-12-03 · 담당: QA · 대상: worktree `feat-1-1-d1-account-core`(브랜치 `feat/1-1-d1-account-core`, HEAD `4783621`) **미커밋 변경**
> 기준: `docs/dba/changes/2026-12-01-phase1-initial-schema.md`(승인됨 2026-12-02) 3.1~3.4·3.7·3.8·4장·8장·12.1, `docs/dba/erd.md` v1.1(승인됨), `CLAUDE.md` DB 규칙, `docs/backend/api/01-auth.md`(승인됨 2026-12-03) 9장, `docs/backend/plans/1-1-auth.md` D1, 변경 기록 `docs/dba/changes/2026-12-03-0000-account-core.md`
> 제약: DB 명령(e2e·migrate) **실행 안 함**(PM 지시). DB에서만 확인 가능한 항목은 "확인 필요"로 표시.

## 판정

**통과 (🔴 0 · 🟠 0 · 🟡 3 · ⚪ 5)**, 설계 이슈 2건. 스키마·생성 SQL이 승인 제안서·ERD v1.1과 컬럼·타입·NULL·기본값·제약 이름·ENUM 순서까지 일치하고, 생성 SQL을 손으로 고친 흔적이 없다(빈 폴더에서 다시 generate해도 바이트 단위로 같음). 남은 것은 **실제 MariaDB에 적용해 봐야 확인되는 항목**이다(설계 이슈 S-1: 적용 시점).

## 1. 실행 결과

| 명령 | 결과 |
|---|---|
| `corepack pnpm typecheck --force` | ✅ 12/12 |
| `corepack pnpm lint --force` | ✅ 9/9 (api oxlint 오류 0) |
| `corepack pnpm test` | ✅ 10/10 — api 318(새 `schema.spec.ts` 9건 포함), shared 141, app-core 85, web 50, ui 96, mobile-web 2. web의 `fetch failed` 로그는 기존 테스트의 의도된 출력 |
| 스크래치 폴더 generate(기존 `drizzle/` 복사본 위) | ✅ "No schema changes", `drizzle-kit check` "Everything's fine", 복사본과 원본 `diff -r` 동일 |
| 스크래치 폴더 generate(빈 폴더, `--name account_core`) | ✅ SQL 동일, snapshot은 `id` 외 동일 → **생성 SQL 수동 수정 없음** |
| 작업 폴더 `git status` | 검사 전후 동일 (QA가 만든 파일은 이 보고서·메모리뿐) |
| e2e·migrate | ⛔ 미실행 (PM 지시) |

- 기준 브랜치: `origin/main`(`94f97c4`)은 HEAD의 자손이며 트리 차이 없음(병합 커밋 1개) → "최신 main 위에서 generate" 조건 충족. main에 기존 마이그레이션 없음.
- `when` = 1796259589973 = 2026-12-03T00:59:49Z.

## 2. PR 크기 (1,000줄 기준, 테스트 포함·생성물 제외)

| 파일 | 줄 |
|---|---|
| `schema/account.ts` (신규) | 204 |
| `schema/auth.ts` (신규) | 74 |
| `schema/schema.spec.ts` (신규, 테스트) | 79 |
| `schema/index.ts` | +5 −3 |
| `docs/dba/changes/2026-12-03-0000-account-core.md` (신규) | 123 |
| `docs/dba/memory.md` | +9 −1 |
| **합계** | **약 494줄 추가** ✅ (계획 ~450) |
| (제외: 생성물) `0000_account_core.sql` 118 · `0000_snapshot.json` 833 · `_journal.json` 13 | |

- 범위 밖 변경 혼입 없음(`docs/pm/`·`docs/designer/`·제품 코드 다른 경로 변경 없음).

## 3. 설계 일치 대조

| 항목 | 결과 |
|---|---|
| 테이블 6개(제안서 4장 ①) | ✅ `user` 15열, `academy` 13, `family` 7, `academy_member` 11, `auth_session` 9, `refresh_token` 6 — 제안서 3장 표와 컬럼명·타입·길이·NULL·기본값 전부 일치. ERD v1.1의 Phase 5·3 컬럼(`billing_mode`·`academy_checkin_enabled`)은 U8대로 미포함 |
| 제약 이름(C1) | ✅ fk 9 / uq 7 / ix 5 / ck 13, 제안서 이름 그대로, 최장 43자. PK는 Drizzle이 `<테이블>_id`로 붙이나 MariaDB가 `PRIMARY`로 무시(기록 2장 — 규칙 예외로 기록됨) |
| FK 선언 방식 | ✅ 전부 `foreignKey({ name })`, 인라인 `.references()` 없음 |
| ON DELETE | ✅ RESTRICT 7, CASCADE 2(`auth_session.user_id`, `refresh_token.session_id`)만, SET NULL 없음 (제안서 1장·ERD 원칙) |
| 순환 FK `user`↔`academy` | ✅ CREATE TABLE 6개 뒤 ALTER로 FK 9개 |
| 학원 경계(D-2/U3) | ✅ `fk_academy_member_family_id_academy_id` (`family_id`,`academy_id`) → `family`(`id`,`academy_id`), 대상 `uq_family_id_academy_id`가 CREATE TABLE 안에 있어 ALTER 시점에 존재 |
| ENUM(C6) | ✅ 8개 모두 shared `domain/` 상수 사용, 값·순서 = 제안서 8장 = 생성 SQL. spec이 shared와 대조 |
| 콜레이션 | ✅ 테이블·일반 열 DDL 미기재(DB 기본 uca1400 상속), `login_id`·`email`·`teacher_join_key`·`code`·`token_hash` 5열 `utf8mb4_bin` |
| 시각 | ✅ DATETIME(0)=UTC(`mode:'date'`), `birth_date` DATE(`mode:'string'`, KST), `created_at` DEFAULT CURRENT_TIMESTAMP, `updated_at`은 `$onUpdate`(auth 2테이블은 제안서대로 없음) |
| CHECK 13개 | ✅ 식이 제안서와 같음(불리언 동치·REGEXP·CHAR_LENGTH). NULL 결과로 우회되는 식 없음(비교 대상 열이 NOT NULL이거나 `IS NULL` 비교) |
| 01-auth 9장 인덱스 표 | ✅ `uq_user_login_id` / `auth_session` PK / `uq_refresh_token_token_hash` / `fk_academy_member_user_id`(자동 인덱스) / `uq_academy_member_academy_id_user_id` 모두 있음 |
| 계획 D1-1 파일 나누기 | ✅ 5파일 예시 대신 2파일 — 계획서가 "(DBA 판단)"으로 위임, 이유(순환 import) 기록됨 |
| ESM·TS | ✅ 상대 import `.js`, shared는 `@academy/shared/domain`(zod 미로드 진입점) |
| 보안 | ✅ refresh 토큰은 해시만(`token_hash`, 원문 열 없음), 비밀값·하드코딩 없음 |

## 4. 이슈

### 🟡 Y-1 DB 제약이 실제로 막는지 검증하는 테스트가 없다
- 위치: `apps/api/src/db/schema/schema.spec.ts:1-79`, 기록 `2026-12-03-0000-account-core.md` 4.3
- 문제: spec은 DB 없이 **선언**(이름·ENUM·콜레이션 문자열)만 본다. 4.3 확인 쿼리도 CHECK·FK **개수**만 센다. D-2의 핵심인 복합 FK(다른 학원 가족 참조 거부), 소문자/대문자 CHECK(bin 콜레이션에서만 유효 — 제안서 3.1.1), `ck_academy_review_state`·`ck_academy_member_status_dates` 동치식, CASCADE 동작이 실제 DB에서 거부·동작하는지 확인하는 장치가 없다. 특히 CHECK가 `` `테이블`.`컬럼` `` 한정 형태로 생성되는데, MariaDB 수용 여부는 PoC 실측을 근거로만 기록돼 있다.
- 근거: 제안서 1장(학원 경계를 DB가 보장), ERD v1.1 원칙 1(복합 FK), 제안서 4장 🔎 확인 항목
- 확인 방법: 적용 후 `academy_test`에서 트랜잭션 안 INSERT로 ① 다른 학원 `family_id` → 1452, ② `login_id='Kim'` → 4025, ③ `status='PENDING'`+`reviewed_at` 있음 → 4025, ④ `user` 삭제 시 `auth_session`·`refresh_token` 연쇄 삭제, 그 뒤 ROLLBACK
- 권장: e2e(`test/`)에 제약 회귀 테스트를 두거나(tester), 최소한 4.3에 위 거부 실측 쿼리를 추가(DBA). 적용 시점 결정(S-1)과 함께.
- 담당: dba(확인 쿼리) / tester(e2e)

### 🟡 Y-2 FK 자동 인덱스가 `ix_`와 중복으로 남을 수 있다 (확인 필요)
- 위치: `apps/api/drizzle/0000_account_core.sql:109`·`:113`(FK) → `:116`·`:117`(CREATE INDEX)
- 문제: 생성 SQL이 FK를 CREATE INDEX보다 먼저 붙여, `fk_academy_member_family_id_academy_id`·`fk_auth_session_user_id`에 MariaDB가 FK 이름 인덱스를 자동 생성한다. 이후 `ix_academy_member_family_id_academy_id_role`·`ix_auth_session_user_id_revoked_at`이 생길 때 자동 인덱스가 지워지는지는 **확인하지 못했다**(DB 미접속). 남으면 정합성 문제는 없고 쓰기마다 인덱스 1개씩 더 갱신, 그리고 `information_schema`에 제안서에 없는 인덱스 이름이 생긴다(이후 `ix_`를 지우는 마이그레이션 때 혼동 가능).
- 근거: 제안서 3.4 `ix_academy_member_family_id_academy_id_role` "복합 FK 인덱스 겸", 3.7 `ix_auth_session_user_id_revoked_at` "fk 인덱스 겸용"(auth.ts:37 주석)
- 확인 방법: 기록 4.3 마지막 쿼리(`information_schema.STATISTICS`)
- 권장: 적용 **전**에 확인 → 남으면 SQL 파일에서 두 `CREATE INDEX`를 해당 FK ALTER 앞으로 옮기는 것은 "적용 전 파일 수정"이라 허용 범위(스냅샷 영향 없음, 재 generate 무변경 유지). DBA가 이미 PM 질문으로 올림(기록 2.1-1).
- 담당: dba

### 🟡 Y-3 `ck_auth_session_expiry`(`expires_at > created_at`) — 만료 세션 픽스처가 CHECK에 걸린다
- 위치: `apps/api/src/db/schema/auth.ts:47`
- 문제: `created_at`은 DB 기본값(지금), `expires_at`은 앱이 넣는다. 테스트에서 "이미 만료된 세션"을 `expires_at = 과거`로만 INSERT하면 4025로 실패한다(`created_at`도 함께 과거로 넣어야 함). 앱 시계와 DB 시계가 다른 상황(가짜 타이머 `vi.setSystemTime`으로 과거 시각 사용 등)도 같다. 설계대로이며 결함은 아니지만 A4~A7 테스트 작성 때 함정.
- 근거: 제안서 3.7 `ck_auth_session_expiry`, 12.1-15(4025는 500 처리)
- 권장: backend·tester에 "만료 세션 픽스처는 `created_at`을 명시" 전달. 시드(D2)도 같음.
- 담당: backend·tester(참고 전달 — PM)

### ⚪ 참고
- ⚪ N-1 `schema.spec.ts:45` 접두어 검사가 `${prefix}${테이블}_`로 시작하는지만 봐서, `academy` 테이블에 `fk_academy_member_x` 같은 다른 테이블 이름 제약이 있어도 통과한다. 지금은 해당 없음.
- ⚪ N-2 `schema.spec.ts:23` `Object.values(schema) as MySqlTable[]` — 스키마 진입점에 테이블이 아닌 export(상수·타입 가드 등)가 생기면 `getTableConfig`가 깨진다. ON DELETE 정책(CASCADE는 인증 부속만, SET NULL 금지)·CHECK 개수는 spec이 고정하지 않는다(생성 SQL 리뷰에만 의존).
- ⚪ N-3 CHECK 식의 ENUM 리터럴(`'PENDING'`·`'PARENT'` 등, `account.ts:118,193,197,201`)은 shared 상수가 아니라 고정 문자열. 파일 머리 주석에 이유(값 이름을 바꾸지 않음)가 있고 ENUM 규칙(끝에 추가만)상 문제없음. 새 역할 추가 시 `ck_academy_member_family_role` 수정이 필요하다는 점만 기억.
- ⚪ N-4 01-auth 9장 "🤝 dba ②"(`used_at` 초 단위 → 10초 유예가 실제 10~11초, 정밀도 유지 동의 여부)에 대한 DBA 답이 변경 기록·메모리에 없다. 구현은 DATETIME(0)(제안서대로). MariaDB는 소수 초를 **절사**하므로 backend 설명(10~11초)과 맞다 — 기록만 남기면 됨(dba).
- ⚪ N-5 e2e `globalSetup`의 `migrate()` 경로(`inFolder > 0`, `db.e2e-spec.ts:66-80`)는 마이그레이션이 처음 생기는 이번 PR부터 실제로 실행된다. 지금까지는 항상 "건너뜀" 경로였으므로 첫 e2e 실행 결과를 확인할 것(확인 필요, DB 미실행).

## 5. 설계 이슈 (PM → 사용자 결정)

### S-1 ① 적용 시점: 병합 전 `academy_test` 실측 여부
- 계획서 D1-4는 "PR 병합 후 migrate", 기록 4장은 "PM이 시점 결정". 그런데 병합 뒤에는 SQL 파일을 고칠 수 없고(적용된 마이그레이션 수정 금지·다른 PC에 적용됨), Y-1(CHECK 수용·제약 동작)·Y-2(중복 인덱스)·N-5(globalSetup 경로)는 **실제 적용으로만** 확인된다.
- QA 권장: 다른 작업의 e2e가 끝난 뒤 **병합 전에** 이 워크트리에서 `academy_test`에 적용 → 4.3 확인(+ Y-1 거부 실측) → 문제 있으면 기록 5장 SQL로 되돌리고 재생성 → 그다음 병합. 이 경우 같은 `academy_test`를 쓰는 다른 브랜치 e2e에 ① 테이블이 생긴다(다른 브랜치 globalSetup은 폴더 0건이라 건너뜀 — 영향 없을 것으로 보이나 확인 필요).
- 결정할 것: 병합 전 적용 실측을 할지 / 계획대로 병합 후 적용할지.

### S-2 전화번호 형식 CHECK 범위
- `user.phone`은 `^[0-9]{9,11}$`(제안서 3.1, 최소 방어)인데, `academy.phone`은 "숫자만"이라고만 하고 CHECK가 없다(제안서 3.2 — 구현은 설계와 일치). 학원 대표번호 `1588-xxxx`(8자리)처럼 9자리 미만 번호를 학원 전화에 허용할지, 강사·원장 `user.phone`에도 그런 번호를 허용할지 1-3(원장·학원 신청) 설계 때 shared 검증 스키마와 함께 확정 필요. 지금 ①을 바꿀 필요는 없음(CHECK 추가·완화는 이후 전진 마이그레이션 가능).

## 6. 재검사

- **코드 재검사 불필요.** Y-1·Y-2는 적용 시점(S-1) 결정 후 DBA 확인 결과(4.3 출력)를 QA가 대조하면 된다. Y-3는 전달만.

---

## 재검사 1 (2026-12-03)

> 대상: 같은 worktree 미커밋 변경. DBA가 `academy_test`에 ① 적용·실측(변경 기록 2.1·4.3·4.4), `auth.ts` Y-3 주석, 되돌리기 SQL `DROP FOREIGN KEY IF EXISTS`.
> QA 실행: `academy_test` **읽기 전용** 조회(`information_schema`·`COUNT(*)`·이력 테이블 SELECT)만. 쓰기·migrate·e2e 안 함. 접속 정보는 컨테이너 환경변수로 사용(출력 안 함).

### 판정

**통과 (🔴 0 · 🟠 0, 남은 🟡 1 = Y-1 일부 · 새 ⚪ 2), 코드 재검사 불필요.** Y-2·Y-3·S-1 해소, Y-1은 DB 실측으로 제약 동작이 확인됐고 저장소 회귀 테스트만 tester로 넘김, N-5는 여전히 확인 필요(e2e 미실행).

### 실행 결과

| 확인 | 결과 |
|---|---|
| 생성 SQL·저널 | 첫 검사 때 스크래치 재생성본과 `diff` 동일(파일 변경 없음), `when` 1796259589973 그대로 |
| `@academy/api` typecheck·lint·test | ✅ 오류 0, 318/318 (auth.ts는 주석 2줄만 추가) |
| `academy_test` 테이블 | 6개 + `__drizzle_migrations`, 모두 `utf8mb4_uca1400_ai_ci`. 열 수 user 15·academy 13·family 7·academy_member 11·auth_session 9·refresh_token 6 = 설계 |
| 이력 | 1행, `created_at` = 1796259589973 = 저널 `when` |
| 업무 행 | 6테이블 `COUNT(*)` 모두 0 → 4.4 실측이 ROLLBACK됐음 확인 |
| CHECK | 13개, 이름 전부 설계와 같음 |
| FK | 9개, DELETE_RULE: CASCADE = `fk_auth_session_user_id`·`fk_refresh_token_session_id`만, 나머지 7개 RESTRICT, UPDATE_RULE 전부 NO ACTION |
| 인덱스 | PK 6 + uq 7 + ix 5 + FK 자동 인덱스 6(`fk_academy_reviewed_by_user_id`·`fk_academy_member_user_id`·`fk_family_academy_id`·`fk_refresh_token_session_id`·`fk_user_last_web/mobile_academy_id`). **`fk_academy_member_family_id_academy_id`·`fk_auth_session_user_id` 이름의 인덱스 없음** |
| bin 열 | 5개(`user.login_id`·`user.email`·`academy.teacher_join_key`·`family.code`·`refresh_token.token_hash`) |
| 시각·불리언 | DATETIME 정밀도 0, `created_at`·`updated_at` 기본 `current_timestamp()`, `birth_date` date NULL, `password_must_change` tinyint(1) 기본 0 |

### 이전 이슈 대조

| # | 상태 | 근거 |
|---|---|---|
| Y-1 DB 제약 거부 실측 | 🟡 **부분 해소** — DB 동작은 확인, 저장소 회귀 테스트는 없음 | 기록 4.4 R1~R19(복합 FK 1452, CHECK 13개 중 13개 위반 4025, RESTRICT 1451, CASCADE 2단)를 DBA가 트랜잭션+ROLLBACK으로 실측. QA가 행 0으로 롤백 확인. 실측 SQL·출력 원문은 저장소에 없어 QA가 재현하지 않았다(쓰기 금지). `apps/api/test/` e2e로 옮기는 일은 DBA 범위 밖 → **tester(또는 backend)에 이관**. 담당: tester |
| Y-2 FK 자동 인덱스 중복 | ✅ 해소 | 위 인덱스 표: 두 FK 이름 인덱스가 없고 `ix_`만 있다 → MariaDB가 뒤에 생긴 `ix_`로 자동 인덱스를 대체. SQL 순서 조정 불필요 |
| Y-3 만료 세션 픽스처 함정 | ✅ 해소(전달) | `auth.ts:47-48` 주석, 기록 4.4 Y3a(4025)·Y3b(성공) 실측과 `vi.setSystemTime` 함정 안내. backend·tester·D2 시드 전달은 PM |
| S-1 병합 전 적용 실측 | ✅ 해소 | 병합 전에 `academy_test` 적용·실측 완료, SQL 수정 없음. `academy_dev`는 PM 지시 대기(기록 4장) |
| N-5 globalSetup `migrate()` 경로 | ⚪ **확인 필요(유지)** | DBA는 `drizzle-kit migrate`로 적용 → globalSetup의 `inFolder > 0` 경로는 아직 한 번도 실행되지 않음. 이제 `academy_test`에 이력 1행이 있으므로 다음 e2e는 "적용할 것 없음" 상태로 `migrate()`를 부르고 `db.e2e-spec.ts:66-80`이 이력 불변을 확인한다. 다른 작업의 e2e가 끝난 뒤 이 브랜치에서 `test:e2e` 1회 실행 권장 |
| 되돌리기 SQL | ✅ | `ALTER TABLE ... DROP FOREIGN KEY IF EXISTS`는 MariaDB 문법. `user` 테이블이 없을 때 1146 예외도 기록에 명시 |

### 새 참고 ⚪

- ⚪ R1-1 MariaDB가 CHECK 식을 정규화하며 괄호를 뺐다: `ck_academy_review_state` = `` `status` = 'PENDING' = (`reviewed_at` is null) and … ``. `=`가 왼쪽 결합이라 `(status = 'PENDING') = (…)`와 같은 뜻이고 R7·R8 실측이 이를 뒷받침한다. 덤프·복원도 같은 파서를 거치므로 문제없음. 다음 마이그레이션에서 같은 패턴을 쓸 때 실측(R7·R8 같은)을 함께 하면 충분.
- ⚪ R1-2 4.4 실측 롤백 뒤 AUTO_INCREMENT가 올라가 있다(user·academy·family·auth_session·refresh_token 3, academy_member 4). InnoDB는 롤백해도 되돌리지 않는다 — 정상. e2e·시드가 `id = 1` 같은 고정 ID를 가정하지 않아야 한다(현재 `apps/api/test`에 해당 단언 없음).

### 다른 브랜치 영향

- 같은 `academy_test`를 쓰는 다른 브랜치(마이그레이션 폴더 0건)의 e2e: globalSetup이 migrate를 건너뛰고, `db.e2e-spec.ts`의 `migrationsApplied(1) >= inFolder(0)` 단언도 통과한다(코드 확인, 실행은 안 함). ① 테이블이 있어도 0-5 e2e는 이 테이블을 쓰지 않는다.
