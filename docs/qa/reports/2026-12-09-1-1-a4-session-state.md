# QA 코드 검사 — 1-1 PR A4 세션 상태 계산

> 날짜: 2026-12-09 · 담당: QA · 대상: worktree `feat-api-session-state`(브랜치 `feat/api-session-state`, HEAD `035306b`)의 미커밋 변경 — `apps/api/src/auth/session/*`(5파일), `apps/api/test/support/auth-fixtures.ts`, `apps/api/test/session-state.e2e-spec.ts`, `docs/backend/memory.md`
> 기준: `docs/backend/api/01-auth.md` 2.4·2.5·2.6·3.4·4.2·9장(승인 2026-12-03), `docs/backend/api/00-common.md` 5.3·7.5·7.6, `docs/backend/plans/1-1-auth.md` 0장 A4 행·3.5·8.1 Q3, `docs/dba/erd.md` v1.1, D1 스키마(`apps/api/src/db/schema/account.ts`), QA D2 보고서 Y-4(A4로 넘긴 항목)
> PM이 정한 것(지적 대상 아님): `findSessionUser` 유지(해시 안 읽음), 2.5 1단계는 `last_*` 학원이 정지·대기여도 고름, 리뷰 반영 후 1,000줄을 넘으면 A4a(계산·조회)·A4b(조립·e2e)로 나눔

## 판정

**수정 필요 (테스트·픽스처만, 재검사 1회 — 해당 부분만).** 🔴 0 · 🟠 1 · 🟡 4 · ⚪ 10, 설계 이슈 0.

제품 코드에서는 결함을 찾지 못했다.
- **판정 규칙**: 2.4 순서 9종(WEB이면 `CONSENT_PENDING` 건너뜀 포함), 2.5 기본 학원 4단계, 2.6 유지·목록·선택 가능, 3.4 `activeAcademy`의 원장 전용 필드가 명세와 한 줄씩 일치한다(아래 대조표).
- **학원 경계**: 학원 경계는 조회 단계에서 지켜진다. 조회는 항상 `user_id`로 거르고, 판정은 그 사용자의 행 안에서만 학원 id를 찾는다. 소속 행이 요청 학원과 다르면 판정에서도 한 번 더 막는다.
- **db.query·상태 필터**: `db.query`는 쓰지 않는다. 쿼리가 소속 상태를 거르지 **않는** 것은 의도이며 명세상 필요하다. 2.6 유지 규칙과 `activeAcademy`는 `LEFT`·`REJECTED` 행이 필요하고, 2.5 3단계는 `REJECTED` 행이 필요하다.
- **시드 대조**: D2 시드 15계정(18경우)을 이 함수에 넣어 보니 기대 state와 전부 일치했다.
- **TRUNCATE 안전장치**: TRUNCATE 직전에 **같은 연결**에서 `SELECT DATABASE()`로 `_test` 여부를 확인한다. 실제 실행 전후 `academy_test`는 6테이블 모두 0행, `academy_dev`는 변화가 없었다.

남은 문제는 "테스트가 회귀를 실제로 잡는가"다. 변이 탐침 결과는 다음과 같다.
- **판정 함수 단위 테스트**: 변이 37개 중 34개를 잡는다.
- **e2e**: 이 파일은 "다른 학원의 소속이 섞이지 않는지"를 보는 것이 목적이다. 그런데 **조인 키를 `academy.id = academy_member.id`로 잘못 쓰는 변이와, `memberId`에 학원 id를 넣는 변이를 둘 다 통과시킨다**(O-1).
- **원인**: TRUNCATE가 AUTO_INCREMENT를 1로 되돌리기 때문이다. 모든 테스트에서 학원 id와 소속 id가 1부터 같은 순서로 맞물린다.
- **확인**: 스크래치 사본에서 빈 학원 3개를 먼저 만들어 id를 어긋나게 하자, 두 변이 모두 실패로 잡혔다. 기존 5건은 그대로 통과했다.

## 실행 결과

| 명령 | 결과 |
|---|---|
| `pnpm typecheck --force` | 12/12 성공 |
| `pnpm lint --force` | 10/10 성공 (mobile-web 기존 경고 1 — 이 PR과 무관) |
| `pnpm test --force --concurrency=1` | 10/10 성공 — api 32 files / **605**, shared 256, app-core 284, ui 96, web 52, mobile-web 13 |
| `pnpm --filter @academy/api test:e2e` | 5 files / **73** 통과 (academy_test). 실행 전후 6테이블 모두 0행, `academy_dev.user` 16 → 16. 로그에 `password`·`secret` 0회 |
| `prettier --check` (변경 7파일) | 7개 모두 경고. 다만 api는 기존 파일 53개도 경고라서 Prettier를 적용하지 않는 패키지다 → 이 PR만의 문제가 아님(⚪ I-10) |
| EXPLAIN (academy_test, 읽기 전용) | `findMembershipsByUser` = `fk_academy_member_user_id`(ref) + `academy` PRIMARY(eq_ref). 학원 하나 조회 = 유일 키 const 조회 — 01-auth 9장 인덱스 표와 같음 |

### 탐침 (스크래치 — 제품 파일 무변경, 실행 뒤 사본과 원본이 같음을 `cmp`로 확인)

| # | 방법 | 결과 |
|---|---|---|
| P1 | `tsx`로 `SAMPLE_USERS`(D2 시드)를 `MembershipRecord`로 바꿔 `selectDefaultAcademyId` → `computeSessionState` 실행 | 15계정·18경우 **모두 `expected`와 일치** (D2 Y-4를 QA가 대신 확인함. 영구 테스트는 없음 → Y-3) |
| P2 | `session-state.ts` 사본에 변이 37종을 넣고 단위 spec 2개(37 tests) 실행 | **34 잡음 / 3 통과**: M8(MOBILE도 `last_web` 값 사용) → Y-2, M34(`memberships`에 반려 사유·신청 시각 추가)·M35(`activeAcademy`에 `joinedAt` 추가) → ⚪ I-1 |
| P3 | 정의되지 않은 ENUM 값·이상 데이터 | 학원 상태 `CLOSED` → **READY**, 소속 상태 `SUSPENDED` → **READY**(둘 다 `selectable`은 false) → Y-1. 사용자 `WITHDRAWN` → READY(⚪ I-3). 원장 `LEFT` + 승인 학원 미확인 → `approvalAckRequired = true`(⚪ I-4) |
| P4 | e2e 사본(`membership.repository.ts`만 복사, 나머지는 실제 파일 심볼릭 링크)에 조회 변이 7종 → academy_test에서 실행 | **5 잡음 / 2 통과**: R5 조인 키 `academy.id = academy_member.id`, R7 `memberId: academy.id` → O-1. spec 사본의 `beforeEach`에 빈 학원 3개를 추가하자 **7/7 잡음**, 원본 5건도 통과 |
| P5 | `StandardSchemaSerializerInterceptor`(Nest 12.6.3)와 `SessionMembershipSchema` | 인터셉터는 `~standard.validate()`의 `result.value`를 돌려준다. Zod 기본 객체는 여분 키를 지운다(`rejectReason`을 넣은 항목 → 응답에서 제거됨 실측) → I-1 |
| P6 | `docs/backend/memory.md`를 `git merge-file`로 origin/main(`92e36f3`)과 병합 시뮬레이션(스크래치) | **충돌 1곳**(작업 로그 첫머리) → ⚪ I-9 |

## 명세 대조

| 명세 | 코드 | 일치 |
|---|---|---|
| 2.4 1 `CONSENT_PENDING` ∧ MOBILE | `session-state.ts:110` | ✅ WEB은 건너뜀(B-4) |
| 2.4 2 `aid = null` → `NO_ACADEMY` | `:111` | ✅ |
| 2.4 3 소속 `LEFT`/없음/다른 제품 역할 → `MEMBERSHIP_INACTIVE` | `:112-119` (+ 행의 학원 id ≠ aid 방어) | ✅ 학원 상태보다 먼저 |
| 2.4 4~6 학원 `SUSPENDED`·`REJECTED`·`PENDING` | `:120-129` | ✅ (단일 값이라 셋 사이 순서는 의미 없음) |
| 2.4 7~8 소속 `REJECTED`·`PENDING` | `:130-131` | ✅ 학원 상태 뒤 |
| 2.4 9 `READY` = 그 밖 | `:132` | ✅ (정의되지 않은 값도 READY → Y-1) |
| 2.5 1 `last_*`(제품별) ∧ 제품 역할 ∧ `LEFT`·`REJECTED` 아님 | `:150-154` | ✅ (PM 결정: 정지·대기도 고름) |
| 2.5 2 학원 `APPROVED` ∧ 소속 `ACTIVE`, `joined_at` 오름차순·같으면 id 작은 것 | `:156-159` | ✅ |
| 2.5 3 `LEFT` 아님, `created_at` 내림차순·같으면 id 큰 것 | `:161-164` | ✅ `REJECTED` 포함(강사 반려 L-S6b). 00-common 7.5의 3단계와 같은 집합(2단계에서 이미 빠진 것을 빼면) |
| 2.5 4 null | `:164` | ✅ |
| 2.6 유지 / 목록 / 선택 가능 | `:69-93` | ✅ 원장 ∧ 학원 `PENDING`·`REJECTED`만 예외, 정지는 원장도 false |
| 3.4 `user` 5필드(해시·연락처 없음) | `session.service.ts:37`, `membership.repository.ts:64-79` | ✅ |
| 3.4 `activeAcademy` = aid에 이 제품 역할 행이 있으면(`LEFT`·`REJECTED` 포함) | `session-state.ts:171-183` | ✅ |
| 3.4 `rejectReason`(원장 ∧ 학원 `REJECTED`)·`appliedAt`·`reappliedAt`(원장만)·`approvalAckRequired`(승인 ∧ 원장 ∧ 미확인) | `:176-181` | ✅ 강사 + 반려 학원 → 모두 null(테스트 있음) |
| 3.4 `memberships` = 목록 표시 + `selectable`, 순서 보장 안 함 | `:186-193` | ✅ (e2e도 Map으로 비교) |
| 9장 인덱스 | EXPLAIN | ✅ |
| 계획 3.5 파일·커밋 구성 | 5파일 + 픽스처 + e2e | ✅ (모듈 등록은 A5 — memory 기록) |
| 계획 8.1 Q3 (파일마다 `beforeEach` TRUNCATE, 테스트 DB 이름 검사 후) | `auth-fixtures.ts:19-36`, e2e `:39-41` | ✅ |

## 이슈

### 🟠 O-1 e2e가 조인 키·`memberId` 열 오류를 잡지 못함 — 학원 id와 소속 id가 항상 같은 값
- 파일: `apps/api/test/support/auth-fixtures.ts:19-36`(TRUNCATE → AUTO_INCREMENT 1로 초기화), `apps/api/test/session-state.e2e-spec.ts:39-141`
- 문제: 모든 테스트가 TRUNCATE 직후 학원과 소속을 같은 순서로 만든다. 그래서 `academy.id`와 `academy_member.id`가 1, 2, …로 맞물린다(운영자 계정은 `user` 테이블이라 학원 id에 영향이 없다). P4 실측 결과는 다음과 같다.
  - **R5**: 두 쿼리의 조인을 `eq(academy.id, academyMember.id)`로 바꿔도 5/5 통과한다. 이 오류가 생기면 소속에 **다른 학원의 이름·상태**가 붙는다. 정지 학원이 READY가 되거나 남의 학원명이 보일 수 있다.
  - **R7**: `memberId: academy.id`로 바꿔도 통과한다. A5의 `@CurrentAuth().memberId`가 다른 사람 소속을 가리키게 되는 종류의 오류다.
  - 이 e2e 파일 머리 주석이 밝힌 목적("다른 사용자·다른 학원의 소속이 섞이지 않는지")을 이 두 경우에는 지키지 못한다. A5 학원 가드가 같은 쿼리(`findMembershipByAcademy`)를 쓰므로, 이후 쿼리를 고칠 때 회귀를 막을 장치가 여기뿐이다.
- 근거: 01-auth 5장 "권한·학원 경계 포함", 계획 6장(A5 "다른 학원 403/404 — CLAUDE.md 필수"), e2e 파일 1-4행 주석
- 확인: P4 — spec 사본의 `beforeEach`에 `createAcademy(db, { status: PENDING })` 3회를 추가하면 R5·R7이 모두 실패로 잡히고, 원래 5건은 통과한다.
- 권장(택1 또는 함께):
  - ① `truncateAccountTables` 뒤 테이블마다 AUTO_INCREMENT 시작값을 다르게 둔다. 예: `academy` 1001, `academy_member` 2001, `user` 3001, `family` 4001(테스트 DB 전용 DDL). 이때 `findSessionUser(db, id + 1000)` 같은 "없는 id" 계산을 다시 확인한다.
  - ② e2e에서 소속이 없는 학원을 먼저 만들어 id를 어긋나게 하고, `rows[0].memberId !== rows[0].academyId`를 단언한다.
  - ①을 고르면 A5~A7 e2e가 모두 자동으로 혜택을 받는다.
- 담당: backend

### 🟡 Y-1 `computeSessionState`가 정의되지 않은 학원·소속 상태를 `READY`로 통과시킴 (학원 가드와 공유)
- 파일: `apps/api/src/auth/session/session-state.ts:120-132`
- 문제: `switch (membership.academyStatus)`에 `default`가 없고, 소속 상태도 `REJECTED`·`PENDING`만 확인한 뒤 나머지는 모두 `READY`로 보낸다.
  - P3 실측: 학원 `CLOSED`, 소속 `SUSPENDED` 같은 값 → `READY`.
  - 지금 ENUM 값(학원 4개·소속 4개)에서는 결과가 명세와 같다. 하지만 ENUM은 "끝에 추가만"하는 규칙이라 값이 늘어날 것을 전제한다. 값을 추가하면 TS는 오류 없이 컴파일되고, 이 함수를 쓰는 A5 `AcademyGuard`가 새 상태의 학원·소속을 **통과(fail-open)** 시킨다.
  - 같은 파일의 `isSelectableMembership`은 `ACTIVE`·`APPROVED`를 명시로 요구하므로 반대로 닫혀 있다(fail-closed). 두 함수의 태도가 다르다.
  - 마이그레이션이 코드보다 먼저 적용되는 순간에도 DB에서 새 값을 읽을 수 있다(DBA가 ENUM 값을 추가한 경우).
- 근거: 01-auth 2.4("세션 계산과 학원 가드는 같은 함수"), CLAUDE.md "ENUM 값은 끝에 추가만"
- 권장: 아래 두 가지로 바꾼다.
  - 학원 상태 switch에 `default: { const _exhaustive: never = membership.academyStatus; return SessionState.MEMBERSHIP_INACTIVE; }`처럼 철저성 검사를 둔다(새 값이 생기면 컴파일 오류).
  - 소속 상태는 `ACTIVE`일 때만 `READY`로 두고, 그 밖의 알 수 없는 값은 닫힌 쪽 state로 보낸다.
  - 미지의 값에 어떤 state를 돌려줄지는 backend가 정하되, 단위 테스트 1건(`as never` 값)을 추가한다.
- 담당: backend

### 🟡 Y-2 MOBILE의 `last_mobile_academy_id`(2.5 1단계)를 검사하는 테스트가 없음
- 파일: `apps/api/src/auth/session/session-state.spec.ts:164-194`, `session.service.spec.ts:91-95`
- 문제: 1단계 테스트 4건이 모두 WEB이다. MOBILE은 `lastMobileAcademyId`를 쓰지 않는 경우만 있다. P2 변이 M8(`lastId = last.lastWebAcademyId` — 제품 무시)이 37개 테스트를 모두 통과한다. 이 회귀가 생기면 모바일 사용자의 "마지막 학원"이 기억되지 않는다(로그인할 때마다 2단계 학원으로 감).
- 근거: 01-auth 2.5 1단계("`product`에 맞는 `last_web`/`last_mobile`"), 3.3-3(전환이 제품별로 갱신)
- 권장: MOBILE + `lastMobileAcademyId`가 2단계 학원과 다른 경우 → 그 학원을 고르는 테스트, 그리고 MOBILE + `lastWebAcademyId`만 있는 경우 → 무시하는 테스트를 추가한다.
- 담당: backend

### 🟡 Y-3 D2에서 넘긴 "시드 기대 state ↔ 판정 함수" 대조 테스트가 없음 (QA 탐침으로는 전부 일치)
- 파일: (없음) — `apps/api/src/db/seed/sample-data.ts`의 `expected`와 `session-state.ts`
- 문제: QA D2 보고서 Y-4가 A4 PR에서 `SAMPLE_USERS`를 판정 함수에 넣어 비교하라고 권했지만 반영되지 않았다. backend memory·계획에도 기록이 없다. 지금은 P1에서 18경우가 모두 일치하는 것을 확인했다. 그러나 이후 판정 규칙이나 시드가 바뀌면 둘이 어긋나도 잡히지 않는다. frontend·tester·사용자가 시드 계정으로 상태 화면을 확인할 때 이 표를 기준으로 쓴다.
- 근거: `docs/qa/reports/2026-12-03-1-1-d2-seed.md` Y-4(담당 backend(A4)/tester)
- 확인: P1 스크립트와 같은 변환(`appliedDaysAgo` → `createdAt`, `joinedDaysAgo` → `joinedAt`, `last_*` null)으로 약 30줄이면 단위 테스트가 된다.
- 권장: `session-state.spec.ts`(또는 seed spec)에 추가한다. 줄 수가 1,000을 넘으면 A4a에 둔다. 넣지 않기로 하면 PM이 tester 시나리오로 넘긴다는 기록을 남긴다.
- 담당: backend (또는 PM 결정으로 tester)

### 🟡 Y-4 TRUNCATE 대상이 고정 목록이라 새 테이블이 생기면 조용히 오염됨
- 파일: `apps/api/test/support/auth-fixtures.ts:17, 27-32`
- 문제: `ACCOUNT_TABLES`는 지금 스키마의 6테이블과 정확히 같다(`schema/index.ts` = `account.ts` 4개 + `auth.ts` 2개).
  - Phase 0~1의 ② 마이그레이션(CLAUDE.md: `guardian_consent`, 인증 토큰, `device_token`, `notification`)에서 `user`·`academy`·`auth_session`을 참조하는 테이블이 생길 수 있다(FK 여부는 **확인 필요**).
  - 그 테이블을 목록에 넣지 않으면 `FOREIGN_KEY_CHECKS = 0` 상태로 부모만 비워지고 자식 행이 남는다. 이어서 AUTO_INCREMENT가 1부터 다시 쓰이므로, 남은 자식 행이 **다음 테스트에서 새로 만든 같은 id의 사용자·학원에 붙는다**. 테스트가 서로를 흔들게 된다(Q3 결정의 목적과 반대).
  - FK를 꺼 두었기 때문에 오류로 드러나지도 않는다.
- 근거: 계획 8.1 Q3("남은 행이 결과를 흔들지 않게"), CLAUDE.md Phase 0~1 테이블 목록
- 권장(택1):
  - ① `information_schema.tables`에서 `__drizzle_migrations`를 뺀 테스트 DB 전체 테이블을 비운다(이름은 식별자 검사 후 백틱).
  - ② `ACCOUNT_TABLES`가 `schema/index.ts`가 내보내는 테이블 이름 전체와 같은지 단위 테스트로 고정한다(`getTableName`).
- 담당: backend

### ⚪ 참고
- **I-1 원장 전용 필드·여분 키**: 단위 테스트는 키 집합을 검사하지 않는다. `memberships`는 `joinedAt`이 없는지만 보고, `activeAcademy`는 `toMatchObject`로 본다. 그래서 `memberships`에 `rejectReason`·`appliedAt`을 더하는 변이(M34)나 `activeAcademy`에 `joinedAt`을 더하는 변이(M35)가 통과한다. 스키마 `safeParse`도 여분 키를 지워 통과시킨다. HTTP 응답에서는 `StandardSchemaSerializerInterceptor`가 Zod 변환값을 돌려주므로 여분 키가 **지워진다**(P5 실측). 따라서 지금 누출 경로는 없다. **A6에서 확인**: `GET /auth/session`·login·switch 핸들러에 `@SerializeOptions({ schema })`가 붙는지, e2e에서 응답 키 집합을 정확히 비교하는지. A4 단위 테스트를 `toStrictEqual`·`Object.keys` 정확 비교로 바꾸면 더 좋다(선택).
- **I-2 로그인 흐름에서 소속을 두 번 조회**: A6 로그인(3.1 ⑨)이 `selectDefaultAcademyId`와 `buildSession`을 차례로 부르면, 같은 소속+학원 쿼리를 2회 실행한다. 정확성 문제는 아니다(둘 사이의 변경은 그 시점 DB를 반영할 뿐). 계획의 "1쿼리"에 맞추려면 A6에서 한 번 읽은 목록으로 둘 다 계산하는 형태(예: `buildSession`에 목록을 넘기거나 기본 학원 선택을 포함)를 검토한다.
- **I-3 `WITHDRAWN`**: `computeSessionState`는 사용자 `WITHDRAWN`을 보지 않는다(P3: READY). AuthGuard(4.1)가 먼저 401로 거르고, 로그인(3.1 ⑤)도 401이라는 전제다. **A5에서 확인**: 탈퇴 사용자가 학원 가드까지 가지 않는지 테스트.
- **I-4 `approvalAckRequired`**: 원장 소속이 `LEFT`여도 승인 학원 + 미확인이면 true다. 명세 조건(학원 `APPROVED` ∧ 원장 ∧ 미확인)을 그대로 따른 결과다. state가 `MEMBERSHIP_INACTIVE`라 화면은 L-S6d이고 L-S5d는 READY에서만 보므로 영향은 없다.
- **I-5 픽스처 안전장치**: `SELECT DATABASE()`를 TRUNCATE와 같은 연결에서 확인하고 `_test` 정확 일치를 거부하는 것은 좋다. 호스트는 보지 않지만, `DATABASE_URL`은 globalSetup이 이름·로컬 호스트를 검사한 URL이다(`db-env.ts`) → 이중 방어. `SET FOREIGN_KEY_CHECKS = 1`이 실패하면 FK가 꺼진 연결이 풀로 돌아간다. 실패 시 `connection.destroy()`를 쓰도록 권장한다(가능성 낮음).
- **I-6 이름 겹침**: `SessionService.selectDefaultAcademyId` 메서드가 같은 이름의 import 함수를 부른다(`session.service.ts:51`). 메서드는 스코프에 없으므로 동작은 맞지만 읽을 때 헷갈린다.
- **I-7 이 PR에서 아직 안 쓰는 export**: `findMembershipByAcademy`(A5 가드·A7 전환), `canKeepOnRefresh`(A7 재발급). 계획 순서상 의도한 것이다. A5·A7 검사 때 실제로 쓰는지 확인한다.
- **I-8 줄 수**: 코드+테스트 994줄(모두 추가: src 717 + test 277) + `docs/backend/memory.md` 12 = 1,006. 이 보고서의 수정(O-1·Y-1~Y-4)을 반영하면 코드+테스트만으로 1,000을 넘을 가능성이 높다 → PM 결정대로 A4a/A4b로 나눈다.
- **I-9 브랜치 기준·문서 충돌**: HEAD `035306b`, origin/main `92e36f3`(그 사이 docs 커밋 3개 — A3 기록·QA 보고서, 코드 차이 없음). `docs/backend/memory.md`는 origin/main과 **충돌 1곳**(작업 로그 첫머리 — P6). 이 검사에서 갱신한 `docs/qa/memory.md`는 origin/main 내용에 10줄만 더한 상태로 맞춰 두었다(origin/main 위 병합 시뮬레이션 충돌 0). 커밋 전 origin/main 위로 rebase하고 backend memory 충돌 1곳을 해결할 것.
- **I-10 Prettier**: 변경 7파일이 모두 `prettier --check` 경고(printWidth 100 초과 줄)다. api는 기존 파일 53개도 경고라서 Prettier를 강제하지 않는 패키지다. lint(oxlint)는 통과했다.

## 확인한 것 (문제 없음)
- **학원 경계(제품 코드)**:
  - `findMembershipsByUser`는 `academy_member.user_id = ?`만으로 거른다. `findMembershipByAcademy`는 `academy_id ∧ user_id`로 거른다.
  - `buildSession`은 그 사용자 행 안에서만 aid를 찾는다(`findMembership`). 남의 학원 id를 aid로 주면 `MEMBERSHIP_INACTIVE` + `activeAcademy: null` + 빈 목록이 된다(e2e `:130-141`).
  - 판정 함수는 행의 학원 id가 aid와 다르면 `MEMBERSHIP_INACTIVE`로 처리한다(변이 M1이 잡힘).
- **원장 전용 필드**: 원장이 아니면 `rejectReason`·`appliedAt`·`reappliedAt`은 null이고, `rejectReason`은 학원 `REJECTED`일 때만 들어간다(M24~M29 모두 잡힘). `memberships` 항목에는 공통 6필드 + `selectable`만 있다.
- **비밀번호 해시**: `findSessionUser`는 해시를 읽지 않는다. e2e가 `toEqual`로 정확히 비교하며, R4 변이를 잡는다.
- **db.query**: 쓰지 않는다. Drizzle select 빌더만 사용하고, 원시 SQL은 테스트 픽스처의 mysql2 연결(`SELECT DATABASE()`·`SET`·`TRUNCATE`)뿐이다. 스키마·마이그레이션 변경은 없다.
- **시간대**: DATETIME을 Date로 읽어 `toISOString()`(UTC)으로 내보낸다. e2e가 초 단위로 자른 Date의 왕복 값을 정확히 비교한다(`:60-75`).
- **트랜잭션**: 조회 함수와 서비스가 `DbOrTx`를 받는다(A6 로그인 트랜잭션에서 사용 가능). spec이 tx 전달을 검증한다.
- **규칙**: ESM `.js` 상대 import, shared 상수·타입(`MemberRole`·`SessionState`·`ActiveAcademy` 등)을 쓰고 역할 문자열 리터럴은 없다. TS 6.
- **테스트 이름과 내용**: 이름과 내용이 맞는다. "겹치는 조건" 테스트는 단일 값끼리의 순서(소속 반려 > 소속 대기)를 실제로는 검증할 수 없다. 이름에는 들어 있지만 의미상 문제는 없다.

## 설계 이슈 (PM → 사용자 확인)
- 없음. (Y-1에서 미지의 ENUM 값에 어떤 state를 줄지는 구현 판단이다. ENUM 값을 실제로 추가하는 단계에서 2.4 표에 그 값의 자리를 넣으면 된다.)

## 검사 범위 밖
- A5 `AcademyGuard`·`AuthModule` 등록, A6·A7 엔드포인트(응답 직렬화 `@SerializeOptions` — I-1, 탈퇴 401 — I-3, 재발급 유지 — I-7)는 해당 PR에서 확인한다.
- 실제 `academy_dev` 시드 계정 로그인(D2 S-1·Y-3 관련)은 tester 또는 사용자 실행 대상이다.
