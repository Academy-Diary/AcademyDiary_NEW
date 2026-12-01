# Phase 0~1 초기 스키마 변경 제안서

> 문서 상태: **승인됨 (2026-12-02)** · 담당: DBA · 작성: 2026-12-02 (사용자 작성 승인 2026-12-01, U1~U13 결정 2026-12-02 — 11.1)
> 기준: `CLAUDE.md`(Drizzle 규칙), `docs/pm/requirements.md`(승인됨), `docs/dba/erd.md`(v1.0 승인됨), `docs/dba/changes/2026-11-30-orm-review.md`(조건 C1~C7, 변경 제안 B), `docs/dba/changes/2026-11-30-poc-drizzle.md`(§6 임시값, §11.4 운영 규칙, §11.5 이관 항목), `docs/backend/api/00-common.md`(승인됨 2026-12-01, PR #5 `docs/api-common` 브랜치 — 특히 7장·17.2), `docs/designer/screens/00-layout.md`(4장 L-S*, D-Q3·D-Q4), `docs/qa/reports/2026-12-01-poc-drizzle.md`(Q-9, Q-10, D-2, D-3, M1)
> 범위: **문서만.** 이 제안서가 승인되기 전에는 스키마 TS·마이그레이션을 만들지 않고 DB를 바꾸지 않는다. ERD는 직접 고치지 않고 9장 "v1.1 변경안"으로 정리한다(승인 후 반영).
> 표기: ✅ 제안 확정안 · ❓ 사용자 결정 필요(11장, 추천 포함) · 🔎 generate·적용 때 확인

---

## 0. 요약

| # | 내용 |
|---|---|
| 1 | Phase 0~1 테이블 **11개**: `user`, `academy`, `academy_member`, `family`, `academy_review_history`(신규), `guardian_consent`, `auth_session`(신규), `refresh_token`(신규), `email_token`(신규, 변경 제안 B의 `auth_token`), `device_token`, `notification` |
| 2 | 마이그레이션은 **기능 단위로 5개**로 나눠, 해당 기능 설계가 승인될 때마다 최신 main 위에서 generate (4장). 첫 번째(`account_core`)는 1-1 인증 설계 승인 후 |
| 3 | 소프트 삭제 **없음**(Phase 1 전 테이블). 업무 데이터는 상태값으로 비활성화, 인증류·만료 데이터만 배치로 하드 삭제 (7장) |
| 4 | 대소문자 정책(D-3): `login_id`·`email`은 **소문자로 정규화해 저장 + `utf8mb4_bin` + 소문자 CHECK**. 가족 코드·학원 키는 **대문자 정규화 + `utf8mb4_bin`**. → DB 비교 = JS 문자열 비교 = 레이트 리밋 키 |
| 5 | 연결 콜레이션(Q-9): `utf8mb4_uca1400_ai_ci`는 ID 2304라 mysql2 핸드셰이크(1바이트)로 지정 불가 → 연결 훅에서 `SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci, time_zone = '+00:00'` (실측 2026-12-02) |
| 6 | 학원 경계(D-2): Phase 1의 교차 참조는 `academy_member.family_id` 하나 → **복합 FK `(family_id, academy_id)` → `family(id, academy_id)`**로 DB가 보장. 이후 Phase 원칙은 11장 U3 |
| 7 | 00-common 17.2 반영: `auth_session`·`refresh_token`, 마지막 활성 학원 **product별 2컬럼**, `password_changed_at` 미도입, L-S5d 확인 = `academy_member.academy_approval_acked_at`, 재신청 = `academy.reapplied_at` + `academy_review_history` |
| 8 | ERD v1.0 대비 변경 **25건**(9장). 그중 사용자 결정이 필요한 것은 11장 |

---

## 1. 공통 규칙 (이 제안서의 모든 테이블)

| 항목 | 규칙 | 근거 |
|---|---|---|
| PK | `id BIGINT AUTO_INCREMENT` (부호 있음, JS `number`) — `_columns.ts` `idPk()` | ERD 원칙 5, C1 |
| FK 컬럼 | `BIGINT` 같은 부호, `bigintRef()`. FK는 `foreignKey({ name })`로만 선언(인라인 `.references()` 금지) | orm-review 3.8 |
| 제약 이름 | `fk_<테이블>_<컬럼>` / `uq_<테이블>_<컬럼들>` / `ix_<테이블>_<컬럼들>` / `ck_<테이블>_<의미>`. 64자 초과 시 컬럼명만 줄임(이 제안서 최장: `fk_academy_member_family_id_academy_id` 38자) | C1 |
| 문자셋 | 테이블은 DB 기본 `utf8mb4` / `utf8mb4_uca1400_ai_ci` 상속(DDL에 미기재). 토큰·코드·정규화 식별자는 `binVarchar(n)` = `utf8mb4_bin` | CLAUDE.md |
| 시각 | `DATETIME`(정밀도 0) = **UTC**, `DATE`·`TIME` = **KST** | CLAUDE.md, 00-common 10장 |
| `created_at` | 모든 테이블 `NOT NULL DEFAULT CURRENT_TIMESTAMP` | ERD 원칙 5 |
| `updated_at` | 행을 수정하는 테이블만. Drizzle `$onUpdate`(raw UPDATE는 직접 설정) | PoC §11.4-1 |
| ENUM | 값의 단일 기준은 `@academy/shared` `domain/`(backend가 추가). **끝에만 추가**, 값 삭제·순서 변경 금지. 지금 쓰지 않을 값은 미리 넣지 않는다 | C6 |
| ON DELETE | 기본 `RESTRICT`. `CASCADE`는 부모와 생명주기가 같은 인증 부속 테이블만(`auth_session`, `refresh_token`, `email_token`, `device_token`). `SET NULL` 금지 | orm-review 3.8 (이번에 확정 제안) |
| 삭제 | 소프트 삭제 컬럼(`deleted_at`) 없음. 테이블별 방식은 7.1 | memory 미해결 질문 해소 |
| 금액 | (Phase 1 해당 없음) 정수 원 | |
| 격리 수준 | READ COMMITTED + 1213·1020 재시도 (기존 합의) | C2 |

---

## 2. 관계도 (Phase 0~1)

```mermaid
erDiagram
    user ||--o{ academy_member : "소속"
    academy ||--o{ academy_member : "구성원"
    academy ||--o{ family : ""
    family ||--o{ academy_member : "학부모·학생 (복합 FK)"
    academy ||--o{ academy_review_history : "신청·심사 이력"
    user |o--o{ academy : "reviewed_by"
    academy |o--o{ user : "last_web / last_mobile"
    user ||--o{ guardian_consent : "학생 / 보호자"
    family ||--o{ guardian_consent : "요청 경로"
    user ||--o{ auth_session : "로그인 세션"
    auth_session ||--o{ refresh_token : "회전"
    auth_session ||--o{ device_token : "푸시 토큰"
    user ||--o{ email_token : "재설정·아이디 찾기"
    user ||--o{ notification : ""
    academy |o--o{ notification : "NULL = 서비스 알림"
```

- `user` ↔ `academy` 사이에 FK가 양방향으로 있다(`academy.reviewed_by_user_id`, `user.last_*_academy_id`). 같은 마이그레이션 안에서 Drizzle은 테이블을 모두 만든 뒤 FK를 `ALTER TABLE ... ADD CONSTRAINT`로 붙이므로 생성 순서 문제는 없다 🔎(generate SQL에서 확인). 되돌릴 때는 FK부터 지운다(6장).

---

## 3. 테이블 정의

> 표의 "NULL" 열: `NN` = NOT NULL, `NULL` = 허용. "기본값" 비어 있음 = DB 기본값 없음(앱이 반드시 지정).

### 3.1 `user` — 로그인 신원 (사람 1명 = 1행)

| 컬럼 | 타입 | NULL | 기본값 | 비고 |
|---|---|---|---|---|
| id | BIGINT AI | NN | | PK |
| login_id | VARCHAR(30) `utf8mb4_bin` | NN | | **소문자 정규화 저장**(D-3, 3.1.1). 허용 문자·최소 길이는 backend 1-1 명세(shared 검증 스키마) |
| password_hash | VARCHAR(255) | NN | | 알고리즘은 1-1(Q12)에서 결정. 형식 문자열(예: `scrypt$...`) 통째 저장 |
| name | VARCHAR(50) | NN | | |
| birth_date | DATE (KST) | **NULL** | | 학생 필수(서비스 검증). 학부모·원장·강사는 가입 항목에 없음 → NULL 허용(ERD 변경 C-3) |
| phone | VARCHAR(20) | NULL | | **숫자만 정규화**(`01012345678`). 학부모·원장·강사 필수, 학생 선택(서비스 검증). UNIQUE 없음(U4 결정) |
| email | VARCHAR(255) `utf8mb4_bin` | NULL | | **소문자·trim 정규화 저장**. 원장·강사·학부모 필수, 학생은 받지 않음(서비스 검증, 역할이 학원별이라 DB NOT NULL 불가) |
| profile_image_url | VARCHAR(500) | NULL | | 값은 저장소 상대 키(예: `profile/12/ab12.jpg`). 실서버 저장소 이전 시 URL 조립은 서버가 한다 |
| status | ENUM(`PENDING_CONSENT`,`ACTIVE`,`WITHDRAWN`) | NN | | 만 14세 미만 학생은 보호자 동의 전 `PENDING_CONSENT` |
| system_role | ENUM(`USER`,`ADMIN`) | NN | `USER` | 운영자. shared `SystemRole` |
| password_must_change | BOOLEAN | NN | `FALSE` | 원장·학부모가 비밀번호를 초기화하면 TRUE → 다음 로그인 때 변경 강제. ❓U6 (추천: 포함) |
| last_web_academy_id | BIGINT | NULL | | FK → `academy`. 웹(`product=WEB`)에서 마지막으로 **전환**한 학원 (00-common 7.5-1) |
| last_mobile_academy_id | BIGINT | NULL | | FK → `academy`. 모바일에서 마지막으로 전환한 학원 |
| created_at | DATETIME | NN | CURRENT_TIMESTAMP | |
| updated_at | DATETIME | NN | CURRENT_TIMESTAMP | `$onUpdate` |

| 제약·인덱스 | 정의 | 용도 |
|---|---|---|
| `uq_user_login_id` | UNIQUE(`login_id`) | 로그인·중복 검사 |
| `uq_user_email` | UNIQUE(`email`) (NULL 여러 개 허용) | 아이디 찾기·재설정 메일 대상 1명 특정 |
| ~~`uq_user_phone`~~ | **만들지 않음** (U4 결정) | ERD v1.0에서 제거 |
| `fk_user_last_web_academy_id` | → `academy(id)` RESTRICT | FK 자동 인덱스 허용 |
| `fk_user_last_mobile_academy_id` | → `academy(id)` RESTRICT | 〃 |
| `ck_user_login_id_lower` | `login_id = LOWER(login_id)` | 정규화 누락 방지 (bin 콜레이션이라 대소문자 차이를 실제로 잡음 — 3.1.1 실측) |
| `ck_user_email_lower` | `email IS NULL OR email = LOWER(email)` | 〃 |
| `ck_user_phone_digits` | `phone IS NULL OR phone REGEXP '^[0-9]{9,11}$'` | 하이픈 섞인 값 저장 방지 (형식 세부는 shared 검증 스키마가 기준, DB는 최소 방어) |

- 삭제: 하드 삭제 없음. 탈퇴는 `status = WITHDRAWN`. 탈퇴 후 `login_id`·`email`이 UNIQUE를 계속 점유하는 문제와 개인정보 파기(익명화)는 **탈퇴 기능 설계 때**(로드맵 B-5, Phase 1 범위 밖) 단계적 마이그레이션 없이 UPDATE로 처리 가능(예: `login_id = 'withdrawn_<id>'`, `email/phone = NULL`) — 스키마 변경 불필요.
- `password_changed_at`은 넣지 않는다(00-common 17.2-3: 비밀번호 변경 시 세션 전체 폐기로 대체. 감사 목적은 ❓U7의 초기화 이력으로 따로 판단).
- `email_verified_at`은 넣지 않는다(❓U5: 가입 시 이메일 인증 안 함 추천). 나중에 필요하면 NULL 컬럼 추가(비파괴).
- **마지막 활성 학원을 product별 2컬럼으로 둔 이유**(00-common 17.2-2 의견): 학원 A 강사 + 학원 B 학부모인 사람이 웹에서 A로 전환하면 단일 컬럼은 B를 덮어써, 모바일 로그인 때 7.5-1이 실패하고 "가장 먼저 합류한 학원"으로 떨어진다(사용자가 고른 학원이 아닐 수 있음). `auth_session`에 두면 새 로그인(= 새 세션) 때 정보가 없어 목적에 맞지 않는다. product가 2개로 고정이라 별도 테이블 대신 컬럼 2개. 전환 API(`switch-academy`)만 갱신하고 재발급은 갱신하지 않는다(00-common 7.4-3).

#### 3.1.1 D-3 대소문자·악센트 정책 (00-common 17.2-7: 로그인 제한 키·중복 검사와 같은 규칙)

| 안 | 저장 | 콜레이션 | `Kim` vs `kim` | 레이트 리밋 키(JS) |
|---|---|---|---|---|
| **A (추천)** | 서버가 `trim().toLowerCase()` 후 저장·조회 | `utf8mb4_bin` + 소문자 CHECK | 같은 아이디(입력은 대소문자 무시) | 정규화 값 그대로 = DB 비교와 **바이트 단위로 일치** |
| B | 입력 그대로 | 기본 `_uca1400_ai_ci` | 같은 아이디(DB가 무시) | JS에서 DB 콜레이션(악센트·전각 등)을 흉내 내야 함 → 불일치 위험 |
| C | 입력 그대로 | `utf8mb4_bin` | **다른 아이디** | 일치하지만 사용자가 대소문자를 틀리면 로그인 실패 |

- 실측(2026-12-02, MariaDB 11.8.10, SELECT만): `'Kim' COLLATE utf8mb4_bin = LOWER(...)` → 0(CHECK가 대문자를 거부), `'kim'` → 1. `_ai_ci`에서는 `'Kim' = LOWER('Kim')` → 1(CHECK가 무의미), `'kím' = 'kim'` → 1(악센트 무시).
- A의 조건: 허용 문자를 **ASCII 영문·숫자·일부 기호**로 제한(1-1 명세). 그러면 `toLowerCase()`의 로캘 차이(터키어 i 등)도 생기지 않는다.
- 이메일도 같은 방식(소문자 정규화 + bin). 가족 코드·학원 키는 대문자 정규화(3.3, 3.4).

### 3.2 `academy` — 학원

| 컬럼 | 타입 | NULL | 기본값 | 비고 |
|---|---|---|---|---|
| id | BIGINT AI | NN | | PK |
| name | VARCHAR(100) | NN | | |
| address | VARCHAR(255) | NULL | | 신청 필수 여부는 1-3 명세(서비스 검증) |
| phone | VARCHAR(20) | NULL | | 숫자만 정규화 |
| teacher_join_key | VARCHAR(20) `utf8mb4_bin` | **NULL** | | 강사 가입용 학원 키. **승인 후 원장이 발급**(L-S5d "먼저 가족 코드와 학원 키를 발급") → 그전엔 NULL (ERD 변경 C-6). 대문자 정규화 |
| teacher_join_key_issued_at | DATETIME | NULL | | 발급·재발급 시각 (원장 화면 표시용, `family.code_issued_at`과 대칭) |
| status | ENUM(`PENDING`,`APPROVED`,`REJECTED`,`SUSPENDED`) | NN | `PENDING` | |
| reviewed_by_user_id | BIGINT | NULL | | FK → `user`. **현재 신청에 대한** 마지막 운영자 처리자 |
| reviewed_at | DATETIME | NULL | | |
| reject_reason | VARCHAR(255) | NULL | | 현재 반려 사유(L-S6a). 비어 있으면 화면이 "운영자가 사유를 남기지 않았어요" |
| reapplied_at | DATETIME | NULL | | **마지막 재신청 시각**(L-S5a "재신청일", 세션 `reappliedAt`). 최초 신청 시각 = `created_at`(세션 `appliedAt`) |
| created_at | DATETIME | NN | CURRENT_TIMESTAMP | 최초 신청 시각 |
| updated_at | DATETIME | NN | CURRENT_TIMESTAMP | |

| 제약·인덱스 | 정의 | 용도 |
|---|---|---|
| `uq_academy_teacher_join_key` | UNIQUE(`teacher_join_key`) | 학원 키 입력 → 학원 특정(전역 유일) |
| `fk_academy_reviewed_by_user_id` | → `user(id)` RESTRICT | |
| `ix_academy_status_created_at` | (`status`, `created_at`) | 운영자 승인 대기 목록(오래된 순) |
| `ck_academy_teacher_join_key_upper` | `teacher_join_key IS NULL OR teacher_join_key = UPPER(teacher_join_key)` | 정규화 누락 방지 |
| `ck_academy_review_state` | `(status = 'PENDING') = (reviewed_at IS NULL)` 그리고 `(reviewed_at IS NULL) = (reviewed_by_user_id IS NULL)` | 대기 중이면 처리 정보 없음, 처리됐으면 처리자·시각 필수 |
| `ck_academy_reject_reason` | `status = 'REJECTED' OR reject_reason IS NULL` | 반려가 아닌데 사유가 남는 것 방지 |

- **재신청(D-Q4) 흐름**: 반려(`REJECTED`) → 원장이 정보 수정·재신청 → `status = PENDING`, `reapplied_at = now`, `reviewed_by_user_id`·`reviewed_at`·`reject_reason` = NULL(현재 신청에 대한 처리 없음). 이전 반려 사유는 `academy_review_history`에 남는다(운영자가 재심사 때 참고).
- **ERD의 `billing_mode`·`academy_checkin_enabled`는 이번에 만들지 않는다**(❓U8 추천): 둘 다 Phase 5(청구)·3(등원) 기능의 설정이고, 그때 `NOT NULL DEFAULT`로 추가해도 MariaDB에서 비파괴(즉시 ADD COLUMN)다. 지금 넣으면 기본값을 미리 정해야 하고, 1-3 학원 설정 화면 범위와도 어긋난다. ERD 컬럼 자체는 유지(추가 시점만 변경).
- 원장 가입 트랜잭션(ERD 유지): `user` + `academy(PENDING)` + `academy_member(CHIEF, ACTIVE)` + `academy_review_history(SUBMITTED)`.
- 삭제: 하드 삭제 없음(RESTRICT). 정지는 `SUSPENDED`(정지 기능 자체는 운영자 기능 범위 결정 후, 로드맵 B-6).

### 3.3 `family` — 가족 코드 단위

| 컬럼 | 타입 | NULL | 기본값 | 비고 |
|---|---|---|---|---|
| id | BIGINT AI | NN | | PK |
| academy_id | BIGINT | NN | | FK → `academy` |
| code | VARCHAR(12) `utf8mb4_bin` | NN | | 현재 유효 코드. 재발급 = 값 교체. **대문자 정규화**(생성 문자 집합은 backend: 혼동 문자 0·O·1·I 제외 대문자+숫자 추천) |
| label | VARCHAR(50) | NULL | | 원장 관리용 이름 |
| code_issued_at | DATETIME | NN | | 발급·재발급 시각 |
| created_at | DATETIME | NN | CURRENT_TIMESTAMP | |
| updated_at | DATETIME | NN | CURRENT_TIMESTAMP | |

| 제약·인덱스 | 정의 | 용도 |
|---|---|---|
| `uq_family_code` | UNIQUE(`code`) | 코드 입력 → 가족 특정(전역 유일, 학원을 묻지 않음) |
| `uq_family_id_academy_id` | UNIQUE(`id`, `academy_id`) | **복합 FK 대상**(D-2, 3.4) |
| `fk_family_academy_id` | → `academy(id)` RESTRICT | |
| `ck_family_code_upper` | `code = UPPER(code)` | 정규화 누락 방지 (실측: `'Ab12'` → 0, `'AB12'` → 1) |

- PoC는 `_ai_ci`로 "대소문자만 다른 코드 = 같은 코드"를 DB가 처리했다. 이번 안은 같은 결과를 **서버 정규화 + bin**으로 얻는다(D-3과 같은 원칙, 악센트·전각 문자가 같은 코드로 취급되는 부작용 제거).
- 코드는 원장이 다시 볼 수 있어야 하므로 **평문 저장**(해시 불가). 추측 방지는 길이(8자 이상 추천)·레이트 리밋(00-common 14장)으로.
- 학부모 최대 2명(서비스 검증, ERD 유지): 가입 트랜잭션에서 **`SELECT id FROM family WHERE id = ? FOR UPDATE`로 가족 행을 먼저 잠근 뒤** 학부모 수를 센다(RC에서 안전 — PoC D6).
- 삭제: 하드 삭제 없음.

### 3.4 `academy_member` — 학원별 소속·역할

| 컬럼 | 타입 | NULL | 기본값 | 비고 |
|---|---|---|---|---|
| id | BIGINT AI | NN | | PK. 학원 범위 데이터가 참조하는 키 |
| academy_id | BIGINT | NN | | FK → `academy` |
| user_id | BIGINT | NN | | FK → `user` |
| role | ENUM(`CHIEF`,`TEACHER`,`PARENT`,`STUDENT`) | NN | | shared `MemberRole` |
| status | ENUM(`PENDING`,`ACTIVE`,`REJECTED`,`LEFT`) | NN | | 강사 `PENDING` → 원장 승인, 가족 코드 가입·원장은 바로 `ACTIVE` |
| family_id | BIGINT | NULL | | 학부모·학생만. **복합 FK** `(family_id, academy_id)` |
| joined_at | DATETIME | **NULL** | | **처음 `ACTIVE`가 된 시각**(강사 = 원장 승인 시각). 7.5-2 "가장 먼저 합류한 것" 기준 (ERD 변경 C-11) |
| left_at | DATETIME | NULL | | 퇴원·퇴사(`LEFT`) 시각 (1-6) |
| academy_approval_acked_at | DATETIME | NULL | | **D-Q3**: 원장이 L-S5d(승인 안내)를 확인한 시각. `approvalAckRequired` = 학원 `APPROVED` ∧ `role = CHIEF` ∧ 이 값 NULL |
| created_at | DATETIME | NN | CURRENT_TIMESTAMP | 신청·생성 시각. 7.5-3 "가장 최근 것" 기준 |
| updated_at | DATETIME | NN | CURRENT_TIMESTAMP | |

| 제약·인덱스 | 정의 | 용도 |
|---|---|---|
| `uq_academy_member_academy_id_user_id` | UNIQUE(`academy_id`, `user_id`) | 같은 학원 역할 하나 (ERD) |
| `fk_academy_member_academy_id` | → `academy(id)` RESTRICT | uq의 앞 컬럼이 인덱스 역할 |
| `fk_academy_member_user_id` | → `user(id)` RESTRICT | 자동 인덱스 = "내 소속 목록" 조회 |
| `fk_academy_member_family_id_academy_id` | (`family_id`, `academy_id`) → `family(id, academy_id)` RESTRICT | **D-2: 다른 학원의 가족을 가리킬 수 없음**. `family_id`가 NULL이면 검사 안 함(MATCH SIMPLE) |
| `ix_academy_member_family_id_academy_id_role` | (`family_id`, `academy_id`, `role`) | 위 복합 FK 인덱스 겸 "가족의 학부모 수·자녀 목록" 조회 |
| `ck_academy_member_family_role` | `(role IN ('PARENT','STUDENT') AND family_id IS NOT NULL) OR (role IN ('CHIEF','TEACHER') AND family_id IS NULL)` | 학부모·학생은 반드시 가족 소속, 원장·강사는 가족 없음 |
| `ck_academy_member_status_dates` | `(status IN ('ACTIVE','LEFT')) = (joined_at IS NOT NULL)` 그리고 `(status = 'LEFT') = (left_at IS NOT NULL)` | 상태와 시각 일관성 |
| `ck_academy_member_approval_ack` | `role = 'CHIEF' OR academy_approval_acked_at IS NULL` | 원장만 사용 |

- **상태 전이와 같은 행 재사용**: UNIQUE(`academy_id`, `user_id`) 때문에 소속은 학원당 1행이다. 반려된 강사의 재신청 = `REJECTED → PENDING`(같은 행), 퇴원 후 재합류 = `LEFT → ACTIVE`(`left_at` NULL, `joined_at`은 새 합류 시각으로 갱신). 이전 소속 기간 이력은 Phase 1에서 남기지 않는다(필요해지면 이력 테이블 추가 — 비파괴). ※ `ck_academy_member_status_dates` 때문에 `REJECTED → PENDING` 전이는 `joined_at`이 NULL이어야 한다(한 번도 ACTIVE가 아니었으므로 자연히 NULL). 퇴사한 강사가 학원 키로 다시 신청하는 `LEFT → PENDING`은 `joined_at`·`left_at`을 NULL로 비운다(이전 재직 기간 기록은 남지 않음 — 위와 같은 한계).
- 원장(`CHIEF`)도 담당 강사가 될 수 있음(D-Q5, Phase 2 `lecture.teacher_member_id`) — 역할 제한 없는 FK라 충돌 없음.
- 삭제: 하드 삭제 없음. 퇴원·퇴사 = `LEFT`.

### 3.5 `academy_review_history` — 학원 신청·심사 이력 (신규, D-Q4)

| 컬럼 | 타입 | NULL | 기본값 | 비고 |
|---|---|---|---|---|
| id | BIGINT AI | NN | | PK |
| academy_id | BIGINT | NN | | FK → `academy` |
| action | ENUM(`SUBMITTED`,`RESUBMITTED`,`APPROVED`,`REJECTED`) | NN | | 정지·해제(`SUSPENDED`·`UNSUSPENDED`)는 정지 기능이 정해지면 끝에 추가 |
| actor_user_id | BIGINT | NN | | FK → `user`. 신청·재신청 = 원장, 승인·반려 = 운영자 |
| reason | VARCHAR(255) | NULL | | 반려 사유 |
| created_at | DATETIME | NN | CURRENT_TIMESTAMP | |

| 제약·인덱스 | 정의 | 용도 |
|---|---|---|
| `fk_academy_review_history_academy_id` | → `academy(id)` RESTRICT | |
| `fk_academy_review_history_actor_user_id` | → `user(id)` RESTRICT | |
| `ix_academy_review_history_academy_id_created_at` | (`academy_id`, `created_at`) | 운영자 상세의 이력(시간순). FK 인덱스 겸용 |
| `ck_academy_review_history_reason` | `action = 'REJECTED' OR reason IS NULL` | |

- 추가 전용(UPDATE·DELETE 없음, `updated_at` 없음). `academy`의 상태 변경과 **같은 트랜잭션**에서 INSERT.
- 신청 내용(학원명·주소 등) 스냅샷은 두지 않는다(운영자는 현재 값만 본다). 필요하면 `detail JSON NULL`을 나중에 추가.
- 대안(❓U9): 이력 테이블 없이 `academy.reapplied_at`만 두고 이전 반려 사유는 버리기. 추천은 이력 테이블 — 운영자가 재심사할 때 "이전에 왜 반려했는지"를 볼 수 있어야 하고, 비용이 작다.

### 3.6 `guardian_consent` — 만 14세 미만 보호자 동의

| 컬럼 | 타입 | NULL | 기본값 | 비고 |
|---|---|---|---|---|
| id | BIGINT AI | NN | | PK |
| student_user_id | BIGINT | NN | | FK → `user` |
| family_id | BIGINT | NN | | FK → `family`. **요청 경로**: 학생이 가입한 가족. 이 가족의 `ACTIVE` 학부모만 동의 가능(서비스 검증), 푸시 대상도 이 가족 학부모 (ERD 변경 C-15) |
| guardian_user_id | BIGINT | NULL | | FK → `user`. 결정한 학부모(결정 전 NULL) |
| status | ENUM(`REQUESTED`,`APPROVED`,`REJECTED`) | NN | `REQUESTED` | |
| decided_at | DATETIME | NULL | | |
| open_student_user_id | BIGINT **GENERATED ALWAYS AS** (`IF(status = 'REQUESTED', student_user_id, NULL)`) STORED | NULL | | 진행 중 요청 1건 제한용 생성 컬럼(PoC D10에서 같은 방식 검증) |
| created_at | DATETIME | NN | CURRENT_TIMESTAMP | 요청 시각 |
| updated_at | DATETIME | NN | CURRENT_TIMESTAMP | |

| 제약·인덱스 | 정의 | 용도 |
|---|---|---|
| `fk_guardian_consent_student_user_id` | → `user(id)` RESTRICT | |
| `fk_guardian_consent_family_id` | → `family(id)` RESTRICT | 자동 인덱스 대신 아래 ix |
| `fk_guardian_consent_guardian_user_id` | → `user(id)` RESTRICT | |
| `uq_guardian_consent_open_student_user_id` | UNIQUE(`open_student_user_id`) | 학생당 `REQUESTED` 1건(중복 푸시·중복 요청 방지). 결정된 행은 NULL이라 여러 개 허용 |
| `ix_guardian_consent_family_id_status` | (`family_id`, `status`) | 학부모 앱의 "동의 요청" 목록 |
| `ck_guardian_consent_decision` | `(status = 'REQUESTED') = (decided_at IS NULL)` 그리고 `(status = 'REQUESTED') = (guardian_user_id IS NULL)` | |
| `ck_guardian_consent_not_self` | `guardian_user_id IS NULL OR guardian_user_id <> student_user_id` | |

- 동의는 **사용자 단위**(학생 계정 활성화)다. 다른 학원에 추가 합류할 때 다시 받지 않는다.
- 반려 후 재요청 = 새 행(이력 보존). 동의 기록은 법정대리인 동의 증빙이므로 **삭제하지 않는다**.
- 동의 문구 버전·약관 동의 기록은 11장 U12(요구사항에 없음 — PM 확인 필요).

### 3.7 `auth_session` — 로그인 세션 = refresh family (신규, 00-common 7장)

| 컬럼 | 타입 | NULL | 기본값 | 비고 |
|---|---|---|---|---|
| id | BIGINT AI | NN | | PK. access 토큰 `sid` |
| user_id | BIGINT | NN | | FK → `user` CASCADE |
| product | ENUM(`WEB`,`MOBILE`) | NN | | 로그인 때 고정 |
| refresh_transport | ENUM(`COOKIE`,`BODY`) | NN | | 다른 방식으로 온 refresh 거부 |
| last_used_at | DATETIME | NN | | 마지막 재발급(또는 로그인) 시각 |
| expires_at | DATETIME | NN | | 슬라이딩: 재발급마다 `now + TTL`(웹 7일·앱 60일) |
| revoked_at | DATETIME | NULL | | 폐기 시각 |
| revoke_reason | ENUM(`LOGOUT`,`PASSWORD_CHANGED`,`PASSWORD_RESET`,`PASSWORD_RESET_BY_CHIEF`,`PASSWORD_RESET_BY_PARENT`,`REFRESH_REUSED`,`WITHDRAWN`) | NULL | | 로그·지원 문의용 |
| created_at | DATETIME | NN | CURRENT_TIMESTAMP | 로그인 시각 |

| 제약·인덱스 | 정의 | 용도 |
|---|---|---|
| `fk_auth_session_user_id` | → `user(id)` **CASCADE** | 사용자 하드 삭제는 없지만 테스트 정리·부속 데이터 원칙 |
| `ix_auth_session_user_id_revoked_at` | (`user_id`, `revoked_at`) | "사용자의 살아 있는 세션 전체 폐기"(비밀번호 변경 등), 푸시 대상 기기 조회 |
| `ix_auth_session_expires_at` | (`expires_at`) | 정리 배치 |
| `ix_auth_session_revoked_at` | (`revoked_at`) | 정리 배치 |
| `ck_auth_session_revoke` | `(revoked_at IS NULL) = (revoke_reason IS NULL)` | |
| `ck_auth_session_expiry` | `expires_at > created_at` | |

- 매 요청 확인: `SELECT ... WHERE id = :sid` (PK) → `revoked_at IS NULL AND expires_at > now`.
- `updated_at` 없음: 바뀌는 값(`last_used_at`, `expires_at`, `revoked_at`)이 각각 시각이다.
- 다른 기기 로그아웃(세션 목록) 기능은 이후 검토(00-common Q2 메모). 그때 기기 표시용 컬럼(예: `client_label`)을 NULL로 추가하면 된다(비파괴).
- 절대 만료(로그인 후 최대 N일)는 두지 않는다(00-common 결정: 슬라이딩). 필요해지면 컬럼 추가.

### 3.8 `refresh_token` — 회전되는 refresh 토큰 (신규)

| 컬럼 | 타입 | NULL | 기본값 | 비고 |
|---|---|---|---|---|
| id | BIGINT AI | NN | | PK |
| session_id | BIGINT | NN | | FK → `auth_session` CASCADE |
| token_hash | VARCHAR(64) `utf8mb4_bin` | NN | | 원문(256비트 base64url)의 SHA-256 hex. **원문 저장 금지** |
| expires_at | DATETIME | NN | | 발급 시점의 세션 만료값 |
| used_at | DATETIME | NULL | | 회전 시각. 재사용 탐지·10초 유예 판단 |
| created_at | DATETIME | NN | CURRENT_TIMESTAMP | |

| 제약·인덱스 | 정의 | 용도 |
|---|---|---|
| `uq_refresh_token_token_hash` | UNIQUE(`token_hash`) | 재발급 요청 → 토큰 특정 |
| `fk_refresh_token_session_id` | → `auth_session(id)` **CASCADE** | 자동 인덱스 = 세션별 토큰 |
| `ck_refresh_token_hash_len` | `CHAR_LENGTH(token_hash) = 64` | |

- 타입: 00-common 예시는 `CHAR(64)`였으나 기존 `binVarchar` customType을 재사용해 `VARCHAR(64)` + 길이 CHECK로 같은 효과를 낸다(새 customType 불필요). 저장 크기 차이는 무시 가능.
- **사용한 토큰은 세션이 정리될 때까지 지우지 않는다**: 먼저 지우면 탈취된 옛 토큰이 "모르는 토큰"(`AUTH_REFRESH_INVALID`)으로만 처리돼 세션 전체 폐기(`AUTH_REFRESH_REUSED`)가 일어나지 않는다. 규모: 앱 60일 세션에서 15분마다 재발급해도 세션당 수천 행 이하, 100명 규모에서 문제없음.
- 재발급은 트랜잭션 + `SELECT ... FROM refresh_token WHERE token_hash = ? FOR UPDATE`로 같은 토큰 동시 회전을 직렬화한다(뒤에 온 요청은 `used_at`을 보고 10초 유예 판단).

### 3.9 `email_token` — 비밀번호 재설정·아이디 찾기 메일 인증 (신규, 변경 제안 B `auth_token` 개정)

| 컬럼 | 타입 | NULL | 기본값 | 비고 |
|---|---|---|---|---|
| id | BIGINT AI | NN | | PK |
| user_id | BIGINT | NN | | FK → `user` CASCADE |
| purpose | ENUM(`PASSWORD_RESET`,`FIND_LOGIN_ID`) | NN | | 가입 이메일 인증(`EMAIL_VERIFY`)은 U5 결정에 따라 끝에 추가 |
| email | VARCHAR(255) `utf8mb4_bin` | NN | | 발송 주소 스냅샷(소문자) |
| token_hash | VARCHAR(64) `utf8mb4_bin` | NN | | **6자리 코드의 HMAC-SHA256**(서버 비밀키) hex. 원문 저장 금지 |
| attempt_count | TINYINT | NN | 0 | 코드 입력 실패 횟수. 5회면 무효(backend) |
| expires_at | DATETIME | NN | | 예: 10분 |
| used_at | DATETIME | NULL | | 1회 사용 |
| created_at | DATETIME | NN | CURRENT_TIMESTAMP | |

| 제약·인덱스 | 정의 | 용도 |
|---|---|---|
| `fk_email_token_user_id` | → `user(id)` **CASCADE** | |
| `ix_email_token_user_id_purpose_created_at` | (`user_id`, `purpose`, `created_at`) | 최신 토큰 조회·이전 미사용 토큰 무효화·발송 횟수 확인. FK 인덱스 겸용 |
| `ix_email_token_expires_at` | (`expires_at`) | 정리 배치 |
| `ck_email_token_attempt_count` | `attempt_count BETWEEN 0 AND 100` | |
| `ck_email_token_hash_len` | `CHAR_LENGTH(token_hash) = 64` | |

- 변경 제안 B와 다른 점: ① 이름 `auth_token` → `email_token`(`auth_session`과 구분) ② **`token_hash` UNIQUE 제거**: 6자리 코드는 사용자 간에 값이 겹칠 수 있어 전역 UNIQUE가 불가능. 조회는 "이메일 → 사용자 → 최신 토큰" 순 ③ SHA-256 대신 HMAC(6자리는 경우의 수가 100만이라 DB 유출 시 단순 해시는 즉시 역산됨).
- 방식 결정(❓U5와 함께): **6자리 코드 추천** — 모바일 웹뷰에서 메일 앱 링크를 누르면 앱이 아닌 외부 브라우저로 열려 흐름이 끊긴다. 코드는 앱 안에서 입력. 링크 방식으로 정하면 `token_hash`를 UNIQUE로 바꾸고 SHA-256(원문 256비트)로 둔다 — 마이그레이션 ⑤를 1-6 승인 후 generate하므로 그 전에 이 표만 고치면 된다.
- 원장의 구성원 비밀번호 초기화, 학부모의 자녀 재설정은 토큰이 필요 없다(권한으로 확인). 이 기록(감사 이력)은 ❓U7.

### 3.10 `device_token` — Expo 푸시 토큰

| 컬럼 | 타입 | NULL | 기본값 | 비고 |
|---|---|---|---|---|
| id | BIGINT AI | NN | | PK |
| session_id | BIGINT | NN | | FK → `auth_session` CASCADE. **ERD의 `user_id` 대신**(ERD 변경 C-20) |
| token | VARCHAR(255) `utf8mb4_bin` | NN | | `ExponentPushToken[...]` |
| platform | ENUM(`IOS`,`ANDROID`) | NN | | |
| created_at | DATETIME | NN | CURRENT_TIMESTAMP | |
| updated_at | DATETIME | NN | CURRENT_TIMESTAMP | 마지막 등록(앱 실행 시 재등록) |

| 제약·인덱스 | 정의 | 용도 |
|---|---|---|
| `uq_device_token_token` | UNIQUE(`token`) | 같은 기기에서 다른 사람이 로그인하면 **행을 새 세션으로 옮김**(upsert) |
| `fk_device_token_session_id` | → `auth_session(id)` **CASCADE** | 자동 인덱스 |

- **세션에 묶는 이유**: 가족이 기기 하나를 같이 쓰는 경우(학부모 로그아웃 → 학생 로그인), `user_id`에 묶으면 로그아웃한 학부모에게 갈 푸시가 그 기기로 계속 간다. 세션에 묶으면 ① 로그아웃 시 그 세션의 토큰 행 삭제 ② 푸시 대상 = `device_token JOIN auth_session WHERE user_id IN (...) AND revoked_at IS NULL AND expires_at > now` — 만료·폐기 세션의 기기로는 보내지 않는다.
- Expo가 `DeviceNotRegistered`를 돌려주면 행 삭제(backend 1-2).
- 삭제: 하드 삭제.

### 3.11 `notification` — 알림함 + 푸시 발송 기록

| 컬럼 | 타입 | NULL | 기본값 | 비고 |
|---|---|---|---|---|
| id | BIGINT AI | NN | | PK. 커서 정렬 키 |
| user_id | BIGINT | NN | | FK → `user` (수신자) |
| academy_id | BIGINT | **NULL** | | FK → `academy`. **NULL = 서비스 알림**(운영자 발송, Q-10) |
| type | VARCHAR(50) | NN | | 알림 종류 코드. **DB ENUM 아님**(❓U10) — 값 목록은 shared `NotificationType` |
| title | VARCHAR(100) | NN | | |
| body | VARCHAR(500) | NN | | |
| data | JSON | NULL | | 딥링크 파라미터 등 (`jsonColumn<T>()`) |
| read_at | DATETIME | NULL | | |
| created_at | DATETIME | NN | CURRENT_TIMESTAMP | |

| 제약·인덱스 | 정의 | 용도 |
|---|---|---|
| `fk_notification_user_id` | → `user(id)` RESTRICT | |
| `fk_notification_academy_id` | → `academy(id)` RESTRICT | 자동 인덱스 |
| `ix_notification_user_id_academy_id_id` | (`user_id`, `academy_id`, `id`) | D-Q10 목록 `WHERE user_id = ? AND (academy_id = ? OR academy_id IS NULL) ORDER BY id DESC` (ref_or_null), 안 읽은 수. FK 인덱스 겸용 |
| `ix_notification_created_at` | (`created_at`) | 보관 기간 정리 배치 |

- `updated_at` 없음(`read_at`만 바뀜). 알림은 사용자에게 1행씩(운영자 전체 발송도 수신자별 행 — 100명 × 학원 수 규모에서 문제없음).
- 푸시 발송 상태(Expo 티켓·영수증), 운영자 발송자 기록(`sender_user_id`), 발송 대상 범위는 **1-2 설계에서 확정**한다. 마이그레이션 ③을 1-2 승인 후 generate하므로 그때 컬럼을 이 표에 추가하는 작은 개정으로 처리.
- `type`을 VARCHAR로 두는 이유: 알림 종류는 Phase마다 늘어난다(출석·청구·퀴즈…). ENUM이면 Phase마다 `MODIFY` 마이그레이션이 필요하고 값 삭제도 불가. 저장용·표시 분기용이라 DB가 값을 강제할 이득이 작다. 검증은 shared 상수 + Zod.

---

## 4. 생성 순서 — 마이그레이션 분할안

규칙(승인됨): 최신 main 위에서 `generate` → DBA가 SQL 검토(orm-review 2.6 체크리스트) → **`academy_test` 먼저** 적용·확인 → 덤프(5장) → `academy_dev` 적용. 적용된 파일 수정 금지.

| 순서 | 파일(예상 이름) | 테이블 | generate 시점 | 비고 |
|---|---|---|---|---|
| ① | `0000_account_core` | `user`, `academy`, `family`, `academy_member`, `auth_session`, `refresh_token` | **1-1 인증 설계 승인 후** | 테이블 여러 개 = 초기 스키마 예외(PoC §3.10 규칙). 1-1 세션 응답이 소속·학원 상태를 읽으므로 함께 필요 |
| ② | `0001_notification` | `device_token`, `notification` | 1-2 알림 기반 설계 승인 후 | 3.11의 1-2 보완 컬럼 반영 |
| ③ | `0002_academy_review_history` | `academy_review_history` | 1-3 원장·학원 설계 승인 후 | |
| ④ | `0003_guardian_consent` | `guardian_consent` | 1-4 가족 설계 승인 후 | |
| ⑤ | `0004_email_token` | `email_token` | 1-6 계정 찾기 설계 승인 후 | U5 결과로 3.9 조정 |

- 번호는 generate 순서로 붙으므로 기능 순서가 바뀌면 번호도 바뀐다(문제없음). **두 기능 브랜치가 동시에 마이그레이션을 가지면 안 된다** — 먼저 병합된 쪽 위에서 다음 것을 다시 generate(C4).
- 대안(❓U2): 이 제안서 승인 직후 11개 테이블을 한 번에 `0000`으로 생성. 장점은 한 번에 끝남, 단점은 1-2~1-6 설계에서 컬럼이 바뀌면 바로 ALTER 마이그레이션이 생기고 "Phase별 필요한 것만" 원칙과 어긋남. **추천: 기능 단위 분할.**
- ① 안의 FK 순환(`user` ↔ `academy`): Drizzle이 CREATE TABLE 후 ALTER로 FK를 붙이는지 🔎 generate SQL에서 확인. 아니면 해당 FK만 수동 SQL 마이그레이션으로 분리하지 않고 생성 SQL 순서를 검토해 보고한다(파일 수정은 적용 전에만).
- ① generate 전 준비: backend가 shared `domain/`에 8장 ENUM 상수 추가 → `pnpm --filter @academy/shared build` → generate.
- 확인 항목(🔎 각 generate 후): 제약 이름 전수, ENUM 순서, CHECK 생성 여부(특히 `=` 비교로 쓴 불리언 식·`REGEXP`), 복합 FK가 `uq_family_id_academy_id`를 참조하는지, 생성 컬럼 `STORED`, `binVarchar` 콜레이션, 재 generate 빈 결과(D3).

---

## 5. 적용 전 덤프 절차

로컬 DB는 지금 비어 있어 ①은 사실상 덤프할 데이터가 없지만, 절차를 첫 마이그레이션부터 똑같이 지킨다.

```bash
# 루트에서. 접속 정보는 루트 .env (값을 명령행에 직접 쓰지 않는다)
set -a; . ./.env; set +a
TS=$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p ~/academy-diary-backups            # 저장소 밖 (덤프에 개인정보가 들어갈 수 있으므로 커밋 대상이 아님)
docker exec academy-diary-mariadb-1 sh -c \
  'exec mariadb-dump -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" --single-transaction --routines --triggers --databases academy_dev' \
  > ~/academy-diary-backups/academy_dev-$TS.sql
# 확인: 파일 크기 > 0, 마지막 줄 "-- Dump completed"
tail -n 1 ~/academy-diary-backups/academy_dev-$TS.sql
```

- `__drizzle_migrations` 이력 테이블도 덤프에 포함된다(같은 DB).
- 복원(수습 시): `docker exec -i academy-diary-mariadb-1 sh -c 'exec mariadb -u"$MARIADB_USER" -p"$MARIADB_PASSWORD"' < 덤프파일` — **DB를 덮어쓰는 동작이므로 PM 승인 후에만.**
- `academy_test`는 덤프하지 않는다(테스트가 매번 데이터를 만든다).

---

## 6. 되돌리는 SQL (전진 전용 원칙 — 적용 직후 문제 발견 시 수습용)

- 운영 데이터가 생긴 뒤에는 쓰지 않는다(파괴적). 이력 행은 Drizzle 저널의 `when` 값(`created_at` 컬럼)으로 지운다. 실행 전 덤프(5장), PM 승인.
- 파일 **안에서** 중간 실패한 경우(PoC D11): 아래 중 이미 만들어진 것만 골라 실행하고, 이력 행은 없으므로 DELETE는 생략.

```sql
-- ⑤ 0004_email_token
DROP TABLE IF EXISTS `email_token`;
DELETE FROM `__drizzle_migrations` WHERE `created_at` = <0004의 when>;

-- ④ 0003_guardian_consent
DROP TABLE IF EXISTS `guardian_consent`;
DELETE FROM `__drizzle_migrations` WHERE `created_at` = <0003의 when>;

-- ③ 0002_academy_review_history
DROP TABLE IF EXISTS `academy_review_history`;
DELETE FROM `__drizzle_migrations` WHERE `created_at` = <0002의 when>;

-- ② 0001_notification
DROP TABLE IF EXISTS `notification`;
DROP TABLE IF EXISTS `device_token`;
DELETE FROM `__drizzle_migrations` WHERE `created_at` = <0001의 when>;

-- ① 0000_account_core (②~⑤를 먼저 되돌린 뒤. user ↔ academy 순환 FK를 먼저 끊는다)
ALTER TABLE `user` DROP FOREIGN KEY `fk_user_last_web_academy_id`;
ALTER TABLE `user` DROP FOREIGN KEY `fk_user_last_mobile_academy_id`;
DROP TABLE IF EXISTS `refresh_token`;
DROP TABLE IF EXISTS `auth_session`;
DROP TABLE IF EXISTS `academy_member`;
DROP TABLE IF EXISTS `family`;
DROP TABLE IF EXISTS `academy`;
DROP TABLE IF EXISTS `user`;
DELETE FROM `__drizzle_migrations` WHERE `created_at` = <0000의 when>;
```

- 되돌린 뒤 `drizzle/` 폴더의 해당 SQL·스냅샷·저널 항목은 **적용 전 상태로 브랜치에서 제거**(main에 병합되지 않은 경우에만). main에 이미 있으면 되돌리지 말고 다음 전진 마이그레이션으로 고친다.

---

## 7. 삭제 정책 · 만료 데이터 정리

### 7.1 테이블별 삭제 방식

| 테이블 | 방식 | 비활성화 수단 |
|---|---|---|
| `user` | 삭제 안 함 | `status = WITHDRAWN` (익명화는 탈퇴 설계 때) |
| `academy` | 삭제 안 함 | `status` |
| `academy_member` | 삭제 안 함 | `status = LEFT`·`REJECTED` |
| `family` | 삭제 안 함 | (코드 재발급) |
| `academy_review_history`, `guardian_consent` | 삭제 안 함(증빙) | 추가 전용 / 새 행 |
| `auth_session`, `refresh_token`, `email_token` | **배치 하드 삭제** | 7.2 |
| `device_token` | 하드 삭제 | 로그아웃·`DeviceNotRegistered`·세션 정리(CASCADE) |
| `notification` | **보관 기간 후 배치 하드 삭제** | ❓U11 (추천 1년) |

### 7.2 정리 배치 (backend 구현, DBA 기준 제안)

| 대상 | 조건 | 비고 |
|---|---|---|
| `auth_session` (→ `refresh_token`·`device_token` CASCADE) | `expires_at < now - 30일` **또는** `revoked_at < now - 30일` | 30일 유예 = 지원 문의 때 "언제 왜 폐기됐는지" 확인 |
| `email_token` | `expires_at < now - 7일` | 발송 횟수 제한 확인(1시간)보다 충분히 김 |
| `notification` | `created_at < now - 1년` (U11) | |

- 실행: 하루 1회(예: 04:00 KST = 19:00 UTC). Phase 2-2에서 스케줄러가 들어오기 전에는 앱 기동 시 1회 + `setInterval` 24시간도 가능 — 방식은 backend 판단.
- **잘게 지운다**: `DELETE FROM auth_session WHERE expires_at < ? ORDER BY id LIMIT 1000`을 영향 행이 0이 될 때까지 반복(각각 자동 커밋). 한 번에 큰 DELETE는 잠금이 길어지고 CASCADE 행까지 한 트랜잭션에 묶인다.
- 정리 대상이 아닌 것: 사용한 `refresh_token`(3.8 — 세션과 함께 삭제).
- 이벤트 스케줄러(MariaDB `EVENT`)는 쓰지 않는다: 마이그레이션 밖 객체가 되고 테스트·로그가 앱과 분리된다.

---

## 8. ENUM 목록 (shared `domain/`에 추가 요청 — backend)

> 값·순서가 DDL이 된다. 순서는 아래 그대로. 이름은 backend 판단(예시).

| 상수(예시) | 값 (순서대로) | 컬럼 |
|---|---|---|
| `UserStatus` | `PENDING_CONSENT`, `ACTIVE`, `WITHDRAWN` | `user.status` |
| `SystemRole` (기존) | `USER`, `ADMIN` | `user.system_role` |
| `AcademyStatus` | `PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED` | `academy.status` |
| `MemberRole` (기존) | `CHIEF`, `TEACHER`, `PARENT`, `STUDENT` | `academy_member.role` |
| `MemberStatus` | `PENDING`, `ACTIVE`, `REJECTED`, `LEFT` | `academy_member.status` |
| `AcademyReviewAction` | `SUBMITTED`, `RESUBMITTED`, `APPROVED`, `REJECTED` | `academy_review_history.action` |
| `GuardianConsentStatus` | `REQUESTED`, `APPROVED`, `REJECTED` | `guardian_consent.status` |
| `AuthProduct` | `WEB`, `MOBILE` | `auth_session.product` (00-common `product`) |
| `RefreshTransport` | `COOKIE`, `BODY` | `auth_session.refresh_transport` |
| `SessionRevokeReason` | `LOGOUT`, `PASSWORD_CHANGED`, `PASSWORD_RESET`, `PASSWORD_RESET_BY_CHIEF`, `PASSWORD_RESET_BY_PARENT`, `REFRESH_REUSED`, `WITHDRAWN` | `auth_session.revoke_reason` |
| `EmailTokenPurpose` | `PASSWORD_RESET`, `FIND_LOGIN_ID` | `email_token.purpose` |
| `DevicePlatform` | `IOS`, `ANDROID` | `device_token.platform` |
| `NotificationType` | (1-2에서 정의, **DB ENUM 아님**) | `notification.type` |

- ①에 필요한 것: `UserStatus`, `AcademyStatus`, `MemberStatus`, `AuthProduct`, `RefreshTransport`, `SessionRevokeReason`. 나머지는 해당 마이그레이션 전에.
- 이 파일들은 zod를 import하지 않는다(drizzle-kit이 CJS로 require — 00-common 11.2).

---

## 9. ERD v1.1 변경안 (승인 후 `erd.md`에 반영)

| # | 대상 | v1.0 | v1.1 변경안 | 근거 |
|---|---|---|---|---|
| C-1 | 공통 | 제약 이름·ON DELETE·콜레이션 규칙 미기재 | 1장 공통 규칙을 "설계 원칙"에 추가(이름 규칙, RESTRICT 기본·CASCADE 대상, 시각 UTC/KST, 정규화+bin 콜레이션, 소프트 삭제 없음) | C1, U-8(orm-review) |
| C-2 | `user.login_id` | VARCHAR(30) UNIQUE | + `utf8mb4_bin`, 소문자 정규화, `ck_user_login_id_lower` | D-3 |
| C-3 | `user.birth_date` | DATE (NULL 미기재) | **NULL 허용**(학생 필수는 서비스 검증) | 요구사항 2장(학부모·원장·강사 가입 항목에 없음) |
| C-4 | `user.phone` | UNIQUE NULL | 숫자 정규화 + `ck_user_phone_digits`, **UNIQUE 제거**(U4) | 학생이 학부모 번호를 입력하면 가입 실패. 전화번호는 본인 확인·찾기에 쓰지 않음 |
| C-5 | `user.email` | UNIQUE NULL, "선택" | 비고 "원장·강사·학부모 필수(서비스), 학생 없음", `utf8mb4_bin` + 소문자 CHECK | 요구사항 2장, 변경 제안 B |
| C-6 | `user` | — | + `password_must_change`(U6), `last_web_academy_id`, `last_mobile_academy_id` | 변경 제안 B, 00-common 7.5·17.2 |
| C-7 | `user` | (변경 제안 B) `email_verified_at`, `password_changed_at` | **넣지 않음** | U5, 00-common 17.2-3 |
| C-8 | `academy.teacher_join_key` | VARCHAR(20) UNIQUE | **NULL 허용**(승인 후 발급), bin + 대문자 CHECK, + `teacher_join_key_issued_at` | L-S5d 흐름 |
| C-9 | `academy` | — | + `reapplied_at`, 재신청 시 `reviewed_*`·`reject_reason` 초기화 규칙, CHECK 3개, `status` DEFAULT `PENDING` | D-Q4 |
| C-10 | `academy.billing_mode`, `academy_checkin_enabled` | Phase 구분 없음 | 컬럼 유지, **추가 시점을 Phase 5·3으로** 명시(U8) | Phase별 테이블 원칙 |
| C-11 | `academy_member.joined_at` | DATETIME | **NULL 허용** = 처음 ACTIVE 된 시각, + `left_at` | PoC §6 질문 해소 |
| C-12 | `academy_member` | — | + `academy_approval_acked_at` | D-Q3 |
| C-13 | `academy_member.family_id` | FK NULL | **복합 FK `(family_id, academy_id)` → `family(id, academy_id)`**, `family`에 `uq_family_id_academy_id`, 역할-가족 CHECK | D-2 |
| C-14 | `family.code` | VARCHAR(12) UNIQUE | + bin, 대문자 정규화 CHECK | D-3과 같은 원칙 |
| C-15 | `guardian_consent` | 4컬럼 | + `family_id`(요청 경로), 생성 컬럼 `open_student_user_id` + UNIQUE, CHECK 2개, `status` DEFAULT `REQUESTED` | 동의 권한·푸시 대상 특정, 중복 요청 방지 |
| C-16 | `academy_review_history` | — | **신규** | D-Q4 |
| C-17 | `auth_session` | — | **신규** | 00-common 7장·17.2-1 |
| C-18 | `refresh_token` | — | **신규** (VARCHAR(64) bin + 길이 CHECK) | 〃 |
| C-19 | `email_token` | (변경 제안 B `auth_token`) | **신규**, 이름 변경, token_hash UNIQUE 제거, HMAC | 3.9 |
| C-20 | `device_token` | user_id, token UNIQUE, platform, updated_at | **`user_id` → `session_id`**(CASCADE), platform ENUM(`IOS`,`ANDROID`), token VARCHAR(255) bin | 기기 공유 시 로그아웃한 사람에게 푸시가 가는 문제 |
| C-21 | `notification.academy_id` | NOT NULL(암묵) | **NULL 허용 = 서비스 알림** | Q-10, 요구사항 1장(2026-12-01) |
| C-22 | `notification.type` | type | **VARCHAR(50), DB ENUM 아님**(U10), 길이 title 100·body 500, `data` JSON NULL, `updated_at` 없음 | PoC §6 |
| C-23 | 관계도 | `user ||--o{ device_token` | `auth_session ||--o{ device_token`, `user ||--o{ auth_session`, `auth_session ||--o{ refresh_token`, `user ||--o{ email_token`, `academy ||--o{ academy_review_history`, `academy |o--o{ notification` 추가 | |
| C-24 | 인덱스 | 미기재 | 3장 표의 `ix_` 전부 기록 | C1 |
| C-25 | 결정 필요 섹션 | 없음 | Phase 2 이후 테이블의 학원 경계 원칙(U3) 기록 | D-2 |

- 버전: **v1.1**, 변경 이력 표를 `erd.md` 하단에 새로 둔다(v1.0 2026-11-30 확정 / v1.1 이 제안서).
- 실제 반영은 U1~U12 결정 후 결정값으로 정리해 반영한다.

---

## 10. 기타 결정 반영 사항

### 10.1 Q-9 연결 콜레이션 (판단 결과 → backend 반영)

- 실측(2026-12-02, SELECT만): `utf8mb4_uca1400_ai_ci`의 ID = **2304**(`information_schema.COLLATION_CHARACTER_SET_APPLICABILITY`), `utf8mb4_unicode_ci` = 224, `utf8mb4_bin` = 46. MySQL 프로토콜 핸드셰이크의 콜레이션 칸은 1바이트라 **2304는 mysql2 `charset` 옵션으로 지정할 수 없다** → mysql2가 보내는 224(`unicode_ci`)가 연결 콜레이션이 된다(QA 실측과 일치).
- 영향: 컬럼과 파라미터 비교는 컬럼 콜레이션이 우선이라 지금 설계(정규화 + bin)에는 영향이 없다. 영향이 있는 곳은 리터럴끼리 비교, `CONCAT`·`CAST` 결과, 표현식 정렬 — 드물지만 규칙상 DB 기준과 다르다.
- 결론: **맞춘다.** 연결 훅의 SET을 한 문장으로 바꾼다(실측: `SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci, time_zone = '+00:00'` 실행 후 `@@collation_connection = utf8mb4_uca1400_ai_ci`, `@@time_zone = +00:00`).
  - 구현(backend, `apps/api/src/db/database.ts`): `applySessionTimeZone` → 세션 설정 함수로 확장, `connection.query("SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci, time_zone = ?", [timeZone], …)`. 실패 시 연결 폐기 동작 유지. 테스트: 연결 후 `SELECT @@collation_connection` 확인 1건.
  - 참고: 서버의 `character_set_collations`(11.8 기본 `utf8mb4=utf8mb4_uca1400_ai_ci`)는 `SET NAMES utf8mb4`(COLLATE 없음)에만 적용되고, mysql2가 ID 224를 명시하므로 적용되지 않는다.

### 10.2 M1 `drizzle.config.ts`가 env 오류를 모두 삼키는 문제 — 수정 계획 (코드는 정식 구현 때)

| 단계 | 파일(소유) | 내용 |
|---|---|---|
| 1 | `apps/api/src/db/env.ts` (backend) | `export class MissingDatabaseConfigError extends Error` 추가(`name = 'MissingDatabaseConfigError'`, `code = 'DB_CONFIG_MISSING'`). `resolveDatabaseUrl()`은 `MARIADB_USER`·`DATABASE_URL`이 모두 없을 때만 이 오류를 던지고, `DB_NAME` 형식 오류는 일반 `Error` 그대로 |
| 2 | `apps/api/drizzle.config.ts` (DBA) | `catch (e) { if (isMissingDatabaseConfig(e)) return ''; throw e; }` — `instanceof` 대신 `code`(또는 `name`) 비교도 함께 허용(drizzle-kit의 tsx CJS 로더로 모듈이 두 번 로드돼도 동작) |
| 3 | `apps/api/src/db/env.spec.ts` (backend) | 접속 정보 없음 → `MissingDatabaseConfigError`, 잘못된 `DB_NAME` → 다른 오류 |
| 4 | 확인 (DBA) | `DB_NAME=academy-dev`로 `drizzle-kit check`·`migrate` 실행 시 "DB_NAME은 영문자·숫자·밑줄…" 문구 노출, 접속 정보 없이 `generate`·`check`는 계속 동작 |

- 시점: 정식 구현 첫 PR(① 마이그레이션과 같은 PR 추천). env.ts 함수 이름·경로 계약은 그대로.

### 10.3 시드 (로컬 개발용)

| 항목 | 제안 |
|---|---|
| 위치 | `apps/api/src/db/seed/` (DBA 소유로 **CLAUDE.md 수정 범위에 추가 요청** — 현재 DBA 범위 목록에 시드 경로가 없음) |
| 실행 | `pnpm --filter @academy/api db:seed` (스크립트 추가는 backend 소유 `package.json` — 구현 계획 때 합의) |
| 내용 ① 필수 | **ADMIN 1명**: `login_id = admin`(값은 env `SEED_ADMIN_LOGIN_ID`, 기본 `admin`), 비밀번호는 env `SEED_ADMIN_PASSWORD` **필수**(코드·저장소에 비밀번호를 두지 않음, 없으면 실패), `system_role = ADMIN`, `status = ACTIVE`, 이메일 `admin@example.com`(예시 도메인) |
| 내용 ② 선택 | `db:seed:sample` — 승인된 학원 1개 + 원장 + 강사 1명(ACTIVE) + 강사 1명(PENDING) + 가족 1개(학부모 1, 학생 2 중 1명은 만 14세 미만 + 동의 완료) + 승인 대기 학원 1개(L-S5a 확인용). 비밀번호는 `SEED_SAMPLE_PASSWORD` 하나 |
| 비밀번호 해시 | backend의 해시 함수(1-1에서 정함)를 import — 시드가 별도 알고리즘을 쓰지 않는다 |
| 안전장치 | `NODE_ENV=production`이면 거부, 대상 DB 이름이 `academy_dev`가 아니면 거부(`academy_test`에는 시드하지 않음 — 테스트는 자체 픽스처), 멱등(`login_id`로 있으면 건너뜀) |
| 시점 | ① 마이그레이션 적용 + 1-1 구현(해시 함수) 후. 실서버 ADMIN 생성은 배포 결정 때 별도 CLI로 |

### 10.4 Phase 2 이후로 넘기는 것 (참고)
- D-Q12(담당 강사 퇴사 시 `lecture.teacher_member_id`), D-Q13·D-Q14 — Phase 2-1 제안서.
- 변경 제안 A(`bill_item` 중복 차감) — Phase 5 제안서.

---

## 11. 사용자 결정 질문

| # | 질문 | 선택지 | 추천 |
|---|---|---|---|
| U1 | 이 제안서의 테이블 구성(11개)·컬럼·제약 | 승인 / 수정 | 승인 |
| U2 | 마이그레이션 생성 시점 | A. 기능 단위 5개, 각 기능 설계 승인 후 generate / B. 지금 11개를 한 번에 `0000` | **A** — 1-2~1-6 설계 결과를 ALTER 없이 반영, Phase별 필요한 것만 원칙과 일치 |
| U3 | 학원 경계(D-2) 원칙 | A. 자식 테이블에 `academy_id`가 원래 있으면 복합 FK, 없으면 서비스 검증 + "다른 학원 ID → 404" 테스트 / B. 모든 member 참조에 `academy_id`를 추가해 복합 FK / C. 전부 서비스 검증 | **A** — Phase 1은 `academy_member.family_id` 하나라 복합 FK 적용. B는 출석·응시 등 대부분 테이블에 중복 컬럼이 생김 |
| U4 | `user.phone` UNIQUE | A. 제거(형식 CHECK만) / B. 유지(ERD v1.0) | **A** — 학생이 학부모 번호를 넣거나 번호를 바꾼 뒤 다른 사람이 쓰면 가입이 막힌다. 전화번호를 본인 확인·찾기에 쓰지 않음 |
| U5 | 이메일 인증 방식·범위 | 가입 시 인증: 안 함 / 함 · 재설정 방식: 6자리 코드 / 링크 | **가입 시 인증 안 함 + 6자리 코드** — 메일은 계정 찾기 용도로만(요구사항 0장). 오타 이메일은 원장 초기화로 복구. 코드는 웹뷰 안에서 흐름이 끊기지 않음 |
| U6 | 원장·학부모가 비밀번호를 초기화한 뒤 다음 로그인에서 변경 강제 | 강제(`password_must_change`) / 안 함 | **강제** — 초기화 비밀번호를 원장이 알고 있으므로 |
| U7 | 비밀번호 초기화·재설정 감사 이력(누가·언제·누구를) | 1-6에서 작은 이력 테이블 추가 / 안 함 | **1-6에서 추가** — 원장이 다른 사람 계정을 바꾸는 동작이라 분쟁 시 확인 수단 필요. 이번 제안서 범위에는 넣지 않고 1-6 설계 때 표 추가 |
| U8 | `academy.billing_mode`·`academy_checkin_enabled` 추가 시점 | Phase 5·3에서 추가 / 지금 ①에 포함 | **해당 Phase에서** — 비파괴 추가 가능, 1-3 학원 설정 화면 범위가 단순해짐 |
| U9 | 재신청 이력 | A. `academy_review_history` 이력 테이블 + `academy.reapplied_at` / B. `reapplied_at`만(이전 반려 사유 버림) | **A** |
| U10 | `notification.type`을 DB ENUM으로 강제할지 | VARCHAR + shared 상수 / ENUM | **VARCHAR** — Phase마다 종류가 늘어 ENUM이면 매번 마이그레이션 |
| U11 | 알림 보관 기간 | 6개월 / 1년 / 무기한 | **1년** 후 배치 삭제 |
| U12 | (요구사항 누락 점검) 회원가입 약관·개인정보 수집 동의, 법정대리인 동의 문구 버전 기록 | 1-1/1-4 설계 때 PM이 요구사항에 추가 여부 결정 / 지금은 다루지 않음 | **PM이 1-4 전에 확인** — 개인정보보호법상 수집 동의 기록이 일반적으로 필요. 필요하면 동의 기록 테이블을 해당 마이그레이션에 추가(비파괴) |
| U13 | 시드 위치를 DBA 범위에 추가 (`apps/api/src/db/seed/**`) | 추가 / backend 소유 | **DBA 범위에 추가**(CLAUDE.md 수정 — PM) |

### 11.1 결정 기록 (2026-12-02, 사용자 결정 — 모두 추천안 채택)

| # | 결정 | 날짜 |
|---|---|---|
| U1 | 테이블 구성(11개)·컬럼·제약 승인 | 2026-12-02 |
| U2 | 기능 단위 5개 마이그레이션, 각 기능 설계 승인 후 최신 main 위에서 generate (4장) | 2026-12-02 |
| U3 | 학원 경계: 자식 테이블에 `academy_id`가 원래 있으면 복합 FK, 없으면 서비스 검증 + "다른 학원 ID → 404" 테스트 | 2026-12-02 |
| U4 | `user.phone` UNIQUE 제거, 숫자 형식 CHECK만 | 2026-12-02 |
| U5 | 가입 시 이메일 인증 안 함, 재설정·아이디 찾기는 6자리 코드(HMAC) | 2026-12-02 |
| U6 | 원장·학부모 초기화 후 다음 로그인에서 비밀번호 변경 강제(`password_must_change`) | 2026-12-02 |
| U7 | 비밀번호 초기화·재설정 감사 이력 테이블은 1-6 설계 때 추가 | 2026-12-02 |
| U8 | `academy.billing_mode`는 Phase 5, `academy_checkin_enabled`는 Phase 3에서 추가 | 2026-12-02 |
| U9 | `academy_review_history` 이력 테이블 + `academy.reapplied_at` | 2026-12-02 |
| U10 | `notification.type` = VARCHAR(50) + shared 상수(DB ENUM 아님) | 2026-12-02 |
| U11 | 알림 보관 1년 후 배치 삭제 | 2026-12-02 |
| U12 | 약관·개인정보 수집 동의, 법정대리인 동의 문구 버전 기록 — PM이 요구사항에 추가. 스키마는 1-4 설계 때 추가(erd.md 미결 절) | 2026-12-02 |
| U13 | 시드 경로 `apps/api/src/db/seed/**`를 DBA 범위에 추가 — PM이 CLAUDE.md 반영 | 2026-12-02 |

- 반영: `docs/dba/erd.md` v1.1 (2026-12-02).

---

## 12. 다른 역할에 전달할 사항

### 12.1 backend
1. shared `domain/`에 8장 ENUM 상수 추가(① 전에 6개). 값·순서 그대로, zod import 금지. 추가 후 DBA 검토.
2. **정규화 규칙**(shared 검증 스키마): `loginId` = trim + 소문자(ASCII 영문·숫자·일부 기호만 허용), `email` = trim + 소문자, `phone` = 숫자만, 가족 코드·학원 키 = trim + 대문자(생성 문자 집합은 혼동 문자 제외 추천). **로그인 실패 제한 키 = 정규화된 `loginId`**(D-3, 00-common 14장).
3. Q-9: `database.ts` 연결 훅을 `SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci, time_zone = ?`로 확장(10.1).
4. M1: `env.ts`에 `MissingDatabaseConfigError` export(10.2) — DBA의 `drizzle.config.ts` 수정과 같은 PR.
5. 인증: `auth_session.id` = `sid`. 재발급은 `refresh_token` 행 `FOR UPDATE` 후 `used_at` 판단. 사용한 토큰을 지우지 말 것(3.8). 비밀번호 변경·재설정·초기화·탈퇴 시 `UPDATE auth_session SET revoked_at = ?, revoke_reason = ? WHERE user_id = ? AND revoked_at IS NULL`.
6. 기본 학원(7.5-1): `product`에 맞는 `user.last_web_academy_id` / `last_mobile_academy_id`. 전환 API만 갱신.
7. 세션 응답: `appliedAt = academy.created_at`, `reappliedAt = academy.reapplied_at`, `rejectReason = academy.reject_reason`, `approvalAckRequired = academy.status = APPROVED ∧ role = CHIEF ∧ academy_member.academy_approval_acked_at IS NULL`.
8. 학원 상태 변경(신청·재신청·승인·반려)은 `academy_review_history` INSERT와 같은 트랜잭션. 재신청 때 `reviewed_*`·`reject_reason`을 NULL로(CHECK가 강제).
9. 소속 상태 전이: `ACTIVE`로 바꿀 때 `joined_at` 설정, `LEFT`는 `left_at` 설정, 재합류 시 `left_at = NULL`(CHECK가 강제).
10. 학부모 2명 제한: `family` 행 `FOR UPDATE` 후 집계.
11. 푸시 대상: `device_token JOIN auth_session` 살아 있는 세션만. 로그아웃 시 그 세션의 `device_token` 삭제, `DeviceNotRegistered` 시 삭제. 같은 토큰 재등록은 upsert로 `session_id` 교체.
12. `email_token`: 6자리 코드 HMAC-SHA256(서버 비밀키 env), 5회 실패 무효, 새 발급 시 이전 미사용 토큰 `used_at` 처리(U5 결정 후).
13. 정리 배치(7.2): 하루 1회, `LIMIT 1000` 반복 삭제.
14. 시드 스크립트(10.3)의 `package.json` 스크립트·해시 함수 export 협의.
15. CHECK 위반 errno 4025 → 서비스 검증이 먼저 막아야 하므로 4025는 500(버그)으로 처리, 로그는 errno만(00-common 15.3).

### 12.2 frontend
1. 아이디·이메일 입력은 대소문자를 구분하지 않는다(서버가 소문자로 저장) — 입력 칸에서 강제로 바꿀 필요는 없지만, 표시할 때는 서버가 준 값(소문자)을 쓴다.
2. 가족 코드·학원 키 입력은 대소문자 무관(서버가 대문자로 정규화). 표시·복사 값은 대문자.
3. 전화번호는 숫자만 보내면 된다(하이픈 표시는 화면 포맷).
4. 셸 안: 로그아웃 시 서버가 그 세션의 푸시 토큰을 지운다. 로그인 직후 `push.getToken` → 등록 API(1-2)를 다시 호출해야 새 세션에 연결된다.

---

## 13. 실측 기록 (2026-12-02, 로컬 MariaDB 11.8.10, 앱 계정, `academy_test`, SELECT·SET 세션 변수만 — 테이블 생성 없음)

| 확인 | 결과 |
|---|---|
| `utf8mb4_uca1400_ai_ci` ID | 2304 (`unicode_ci` 224, `bin` 46) |
| `SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci, time_zone = '+00:00'` | 성공, `@@collation_connection = utf8mb4_uca1400_ai_ci`, `@@time_zone = +00:00` |
| `@@character_set_collations` | `utf8mb4=utf8mb4_uca1400_ai_ci` 포함 |
| bin에서 `'Kim' = LOWER('Kim')` / `'kim' = LOWER('kim')` | 0 / 1 → 소문자 CHECK 유효 |
| `_ai_ci`에서 `'Kim' = LOWER('Kim')` / `'kím' = 'kim'` | 1 / 1 → ci에서는 CHECK 무의미, 악센트 무시 |
| bin에서 `'AB12' = UPPER(..)` / `'Ab12' = UPPER(..)` | 1 / 0 |
| `'01012345678' REGEXP '^[0-9]{9,11}$'` / `'010-1234'` | 1 / 0 |
| 불리언 동치식 `(a = b) = (x IS NULL)` | 1 (CHECK 식으로 사용 가능, 생성 SQL은 🔎) |
| `academy_dev`·`academy_test` 테이블 수 | 0 (변경 없음) |
- Docker 데몬이 꺼져 있어 확인을 위해 Docker Desktop을 기동했다(컨테이너는 `restart: unless-stopped`로 자동 기동, 볼륨·데이터 변경 없음).
