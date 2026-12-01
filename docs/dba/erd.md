# 데이터 모델 (ERD) — v1.1

> 문서 상태: **승인됨 (2026-12-02)** · 담당: DBA · 버전: **v1.1** (v1.0 승인 2026-11-30)

> 기준: `docs/pm/requirements.md`. DB는 MariaDB. 상태 표기: ✅ 확정 · 🟡 제안 · ❓ 결정 필요
> 결정이 바뀌면 변경 제안서(`docs/dba/changes/`) → 승인 → 이 문서 갱신 순서로 고친다. 변경 이력은 맨 아래.
> Phase 0~1 테이블(1장·5장 일부)의 컬럼 타입·NULL·기본값·제약 이름 전체 정의는 `docs/dba/changes/2026-12-01-phase1-initial-schema.md` 3장이 기준이다(이 문서는 요약).

## 설계 원칙

1. **사람과 소속을 분리** — `user`는 로그인 신원(사람 1명 = 1행), `academy_member`는 학원별 소속·역할. 학원 범위의 데이터(출석, 성적, 청구서, 채팅 등)는 `user_id`가 아니라 **`academy_member.id`** 를 참조한다.
   - ✅ (v1.1) **학원 경계 보장 방식**: 자식 테이블에 `academy_id`가 원래 있으면 **복합 FK** `(…, academy_id)` → 부모 `(id, academy_id)` UNIQUE로 DB가 보장한다(예: `academy_member.family_id`). 없으면 서비스 검증 + "다른 학원 ID → 404" 테스트로 보장한다. 이를 위해 `academy_id` 컬럼을 일부러 추가하지는 않는다.
2. **판정 기준은 회차에 스냅샷** — 출석 기준 변경이 과거 회차에 소급되지 않도록 `lecture_session`에 적용 기준 시각을 저장한다.
3. **청구서는 항목 단위** — 자동 생성된 항목을 원장이 수정·추가(할인 등)할 수 있게 `bill_item`으로 분리.
4. **AI 결과는 원본을 남긴다** — 생성 요청·응답을 `quiz_generation`에 기록해 재현·디버깅 가능하게 한다.
5. 공통 컬럼: 모든 테이블에 `created_at`, 수정 가능한 테이블에 `updated_at`. PK는 `BIGINT AUTO_INCREMENT`(부호 있음).
6. ✅ (v1.1) **스키마 공통 규칙**
   - 제약 이름 명시: FK `fk_<테이블>_<컬럼>`, UNIQUE `uq_<테이블>_<컬럼들>`, INDEX `ix_<테이블>_<컬럼들>`, CHECK `ck_<테이블>_<의미>` (64자 이내). FK에 별도 인덱스가 없으면 MariaDB가 FK 이름으로 자동 생성(허용).
   - 시각: `DATETIME`은 **UTC**, `DATE`·`TIME`은 **한국 시간(KST)**.
   - 문자셋: `utf8mb4` / 기본 `utf8mb4_uca1400_ai_ci`. 토큰·코드·정규화 식별자는 `utf8mb4_bin`. **대소문자를 무시해야 하는 식별자는 서버가 정규화해 저장**하고 bin + CHECK로 강제한다(`login_id`·`email` = 소문자, 가족 코드·학원 키 = 대문자). DB 비교 = 앱 문자열 비교.
   - ON DELETE: 기본 `RESTRICT`. `CASCADE`는 부모와 생명주기가 같은 부속 테이블만(Phase 1: `auth_session`, `refresh_token`, `email_token`, `device_token`. 이후 `tuition_package_lecture`, `quiz_question_concept`, `notice_attachment`, `chat_room_member` 후보). `SET NULL`은 쓰지 않는다.
   - 삭제: **소프트 삭제 컬럼(`deleted_at`) 없음.** 업무 데이터는 상태값으로 비활성화하고 행을 지우지 않는다. 인증류·만료 데이터와 보관 기간이 지난 알림만 배치로 하드 삭제한다.
   - ENUM: 값의 단일 기준은 `@academy/shared` `domain/`. **끝에만 추가**(삭제·순서 변경 금지), 쓰지 않을 값은 미리 넣지 않는다.
   - 스키마는 **Phase별로 필요한 테이블·컬럼만** 마이그레이션으로 추가한다(기능 설계 승인 후 generate).

## 전체 관계도

```mermaid
erDiagram
    user ||--o{ academy_member : "소속"
    academy ||--o{ academy_member : "구성원"
    academy ||--o{ family : ""
    family ||--o{ academy_member : "학부모·학생 (복합 FK)"
    academy ||--o{ academy_review_history : "신청·심사 이력"
    user ||--o{ guardian_consent : "학생/보호자"
    family ||--o{ guardian_consent : "요청 경로"
    user ||--o{ auth_session : "로그인 세션"
    auth_session ||--o{ refresh_token : "회전"
    auth_session ||--o{ device_token : "푸시 토큰"
    user ||--o{ email_token : "재설정·아이디 찾기"

    academy ||--o{ lecture : ""
    academy_member ||--o{ lecture : "담당 강사"
    lecture ||--o{ lecture_schedule : "주간 시간표"
    lecture ||--o{ lecture_session : "수업 회차"
    lecture ||--o{ enrollment : ""
    academy_member ||--o{ enrollment : "수강생"
    lecture_session ||--o{ attendance : ""
    academy_member ||--o{ attendance : ""
    academy_member ||--o{ academy_checkin : "등원"

    lecture_session |o--o| lecture_session : "보강 원회차"
    academy ||--o{ tuition_package : ""
    tuition_package ||--o{ tuition_package_lecture : ""
    lecture ||--o{ tuition_package_lecture : ""
    tuition_package ||--o{ package_subscription : ""
    academy_member ||--o{ package_subscription : "학생"

    academy_member ||--o{ bill : "청구 대상 학생"
    bill ||--o{ bill_item : ""
    lecture |o--o{ bill_item : ""
    tuition_package |o--o{ bill_item : ""
    bill ||--o{ payment : ""

    lecture ||--o{ concept : "개념 목록"
    lecture ||--o{ quiz : ""
    quiz ||--o{ quiz_generation : "AI 생성 이력"
    quiz ||--o{ quiz_question : ""
    quiz_question ||--o{ quiz_question_concept : ""
    concept ||--o{ quiz_question_concept : ""
    quiz ||--o{ quiz_attempt : ""
    academy_member ||--o{ quiz_attempt : ""
    quiz_attempt ||--o{ quiz_answer : ""
    quiz ||--o{ quiz_result : "학생별 요약"
    academy_member ||--o{ quiz_result : ""

    lecture ||--o{ exam : "오프라인 시험"
    exam ||--o{ exam_score : ""

    academy ||--o{ notice : ""
    lecture |o--o{ notice : "강의 공지"
    notice ||--o{ notice_attachment : ""

    academy ||--o{ chat_room : ""
    chat_room ||--o{ chat_room_member : ""
    chat_room ||--o{ chat_message : ""

    user ||--o{ notification : ""
    academy |o--o{ notification : "NULL = 서비스 알림"
```

- `user` ↔ `academy`에는 FK가 양방향으로 있다(`academy.reviewed_by_user_id`, `user.last_web_academy_id`·`last_mobile_academy_id`) — 관계도에서는 생략.

## 1. 계정 · 소속

> Phase 1 마이그레이션 분할: ① `account_core`(user, academy, family, academy_member, auth_session, refresh_token — 1-1 승인 후) ② `notification`(device_token, notification — 1-2) ③ `academy_review_history`(1-3) ④ `guardian_consent`(1-4) ⑤ `email_token`(1-6). 상세·되돌리는 SQL은 제안서 4·6장.

### `user` — 로그인 신원
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| login_id | VARCHAR(30) `utf8mb4_bin` UNIQUE | **소문자 정규화 저장**(입력은 대소문자 무시). `ck_user_login_id_lower`. 로그인 실패 제한 키도 정규화 값 |
| password_hash | VARCHAR(255) | |
| name | VARCHAR(50) | |
| birth_date | DATE NULL | 만 14세 판정. 학생 필수(서비스 검증), 학부모·원장·강사는 받지 않음 |
| phone | VARCHAR(20) NULL | **숫자만** 저장(`ck_user_phone_digits`). 학부모·강사·원장 필수, 학생 선택. **UNIQUE 아님** (본인 확인·찾기에 쓰지 않음, 학생이 학부모 번호를 입력할 수 있음) |
| email | VARCHAR(255) `utf8mb4_bin` UNIQUE NULL | 원장·강사·학부모 필수(서비스 검증), 학생은 받지 않음. 소문자 정규화(`ck_user_email_lower`). 가입 시 인증하지 않음 |
| profile_image_url | VARCHAR(500) NULL | 저장소 상대 키 |
| status | ENUM(`PENDING_CONSENT`,`ACTIVE`,`WITHDRAWN`) | 만 14세 미만 학생은 보호자 동의 전 `PENDING_CONSENT`. 탈퇴는 행 삭제 없이 `WITHDRAWN` |
| system_role | ENUM(`USER`,`ADMIN`) DEFAULT `USER` | 서비스 운영자. 학원 소속(`academy_member`)과 무관한 전역 권한 |
| password_must_change | BOOLEAN DEFAULT FALSE | 원장·학부모가 비밀번호를 초기화하면 TRUE → 다음 로그인 때 변경 강제 |
| last_web_academy_id | FK(academy) NULL | 웹에서 마지막으로 **전환**한 학원 (기본 학원 선택) |
| last_mobile_academy_id | FK(academy) NULL | 모바일에서 마지막으로 전환한 학원 |

- 비밀번호 변경·재설정·초기화·탈퇴 시 그 사용자의 `auth_session` 전체 폐기(`password_changed_at` 두지 않음).

### `academy`
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| name | VARCHAR(100) | |
| address | VARCHAR(255) NULL | |
| phone | VARCHAR(20) NULL | 숫자만 |
| teacher_join_key | VARCHAR(20) `utf8mb4_bin` UNIQUE NULL | 강사 가입용 학원 키. **승인 후 원장이 발급**(그전 NULL), 재발급 가능. 대문자 정규화 |
| teacher_join_key_issued_at | DATETIME NULL | |
| billing_mode | ENUM(`ENROLLMENT_DATE`,`MONTH_FIRST`) | 청구서 자동 생성 기준 (원장 선택). **Phase 5에서 추가** |
| academy_checkin_enabled | BOOLEAN | 학원 등원 출석 사용 여부. **Phase 3에서 추가** |
| status | ENUM(`PENDING`,`APPROVED`,`REJECTED`,`SUSPENDED`) DEFAULT `PENDING` | 원장 가입 시 `PENDING` → ADMIN 승인 시 `APPROVED`. 승인 전에는 가족 코드·학원 키 사용 불가 |
| reviewed_by_user_id | FK(user) NULL | **현재 신청**에 대한 마지막 처리 ADMIN |
| reviewed_at | DATETIME NULL | |
| reject_reason | VARCHAR(255) NULL | 현재 반려 사유 |
| reapplied_at | DATETIME NULL | 마지막 재신청 시각. 최초 신청 시각 = `created_at` |

- CHECK: `PENDING`이면 `reviewed_*` 없음·그 밖이면 있음(`ck_academy_review_state`), `REJECTED`일 때만 `reject_reason`(`ck_academy_reject_reason`), 학원 키 대문자.
- 원장 가입 트랜잭션: `user` + `academy(PENDING)` + `academy_member(CHIEF, ACTIVE)` + `academy_review_history(SUBMITTED)`. 학원이 `APPROVED`가 되기 전까지 원장은 승인 대기 화면만 본다.
- 재신청: `REJECTED` → `PENDING`, `reapplied_at = now`, `reviewed_*`·`reject_reason` = NULL. 이전 반려 사유는 `academy_review_history`에 남는다.

### `academy_review_history` — 학원 신청·심사 이력 (v1.1 신규)
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| academy_id | FK | |
| action | ENUM(`SUBMITTED`,`RESUBMITTED`,`APPROVED`,`REJECTED`) | 정지·해제는 정지 기능 결정 시 끝에 추가 |
| actor_user_id | FK(user) | 신청·재신청 = 원장, 승인·반려 = 운영자 |
| reason | VARCHAR(255) NULL | 반려 사유(`REJECTED`만) |

- 추가 전용(수정·삭제 없음). `academy` 상태 변경과 같은 트랜잭션.

### `academy_member` — 학원별 소속·역할
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | 학원 범위 데이터가 참조하는 키 |
| academy_id | FK | |
| user_id | FK | |
| role | ENUM(`CHIEF`,`TEACHER`,`PARENT`,`STUDENT`) | |
| status | ENUM(`PENDING`,`ACTIVE`,`REJECTED`,`LEFT`) | 강사는 `PENDING`→원장 승인, 가족 코드 가입은 바로 `ACTIVE` |
| family_id | FK NULL | 학부모·학생만(필수), 원장·강사는 NULL. **복합 FK `(family_id, academy_id)` → `family(id, academy_id)`** — 다른 학원의 가족을 가리킬 수 없음 |
| joined_at | DATETIME NULL | **처음 `ACTIVE`가 된 시각**(강사 = 승인 시각). 재합류 시 갱신 |
| left_at | DATETIME NULL | 퇴원·퇴사 시각 |
| academy_approval_acked_at | DATETIME NULL | 원장이 학원 승인 안내(L-S5d)를 확인한 시각. 원장만 사용 |
| | | UNIQUE(`academy_id`, `user_id`) — ✅ 같은 학원 내 복수 역할 미지원 |

- 소속은 학원당 1행: 강사 재신청 `REJECTED → PENDING`, 재합류 `LEFT → ACTIVE`는 같은 행을 갱신한다(이전 기간 이력은 남지 않음).
- CHECK: 역할-가족 일치, `ACTIVE`·`LEFT` ⇔ `joined_at` 있음, `LEFT` ⇔ `left_at` 있음, 확인 시각은 `CHIEF`만.

### `family` — 가족 코드 단위
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | UNIQUE(`id`, `academy_id`) — 복합 FK 대상 |
| academy_id | FK | |
| code | VARCHAR(12) `utf8mb4_bin` UNIQUE | 현재 유효 코드(전역 유일, 대문자 정규화). 재발급 시 값 교체 → 이전 코드 자동 무효. 원장이 다시 볼 수 있어야 하므로 평문 |
| label | VARCHAR(50) NULL | 원장 관리용 이름 (예: "김OO 가족") |
| code_issued_at | DATETIME | |

- 학부모 최대 2명 제약은 **서비스 레이어**에서 검증 (가입 트랜잭션에서 `family` 행을 `SELECT ... FOR UPDATE`로 잠근 뒤 집계).

### `guardian_consent` — 만 14세 미만 보호자 동의
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| student_user_id | FK(user) | |
| family_id | FK(family) | 요청 경로(학생이 가입한 가족). 이 가족의 `ACTIVE` 학부모만 동의 가능·푸시 대상 |
| guardian_user_id | FK(user) NULL | 동의 전 NULL |
| status | ENUM(`REQUESTED`,`APPROVED`,`REJECTED`) DEFAULT `REQUESTED` | |
| decided_at | DATETIME NULL | |

- 학생당 진행 중(`REQUESTED`) 요청 1건: 생성 컬럼 `open_student_user_id` + UNIQUE. 반려 후 재요청은 새 행. 동의 기록은 삭제하지 않는다(증빙).

### `auth_session` — 로그인 세션 (v1.1 신규)
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | access 토큰의 `sid` |
| user_id | FK(user) CASCADE | |
| product | ENUM(`WEB`,`MOBILE`) | |
| refresh_transport | ENUM(`COOKIE`,`BODY`) | |
| last_used_at | DATETIME | |
| expires_at | DATETIME | 슬라이딩(재발급마다 연장: 웹 7일·앱 60일) |
| revoked_at | DATETIME NULL | |
| revoke_reason | ENUM(`LOGOUT`,`PASSWORD_CHANGED`,`PASSWORD_RESET`,`PASSWORD_RESET_BY_CHIEF`,`PASSWORD_RESET_BY_PARENT`,`REFRESH_REUSED`,`WITHDRAWN`) NULL | |

### `refresh_token` — 회전되는 refresh 토큰 (v1.1 신규)
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| session_id | FK(auth_session) CASCADE | |
| token_hash | VARCHAR(64) `utf8mb4_bin` UNIQUE | SHA-256 hex, 원문 저장 금지 |
| expires_at | DATETIME | |
| used_at | DATETIME NULL | 회전 시각(재사용 탐지·10초 유예). 사용한 토큰은 세션 정리 때까지 유지 |

### `email_token` — 비밀번호 재설정·아이디 찾기 코드 (v1.1 신규)
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| user_id | FK(user) CASCADE | |
| purpose | ENUM(`PASSWORD_RESET`,`FIND_LOGIN_ID`) | |
| email | VARCHAR(255) `utf8mb4_bin` | 발송 주소 스냅샷 |
| token_hash | VARCHAR(64) `utf8mb4_bin` | **6자리 코드의 HMAC-SHA256**. UNIQUE 아님(코드가 사용자 간에 겹칠 수 있음) |
| attempt_count | TINYINT DEFAULT 0 | 5회 실패 시 무효 |
| expires_at | DATETIME | |
| used_at | DATETIME NULL | |

- 원장의 구성원 비밀번호 초기화·학부모의 자녀 재설정은 토큰 없이 권한으로 처리. 그 감사 이력 테이블은 **1-6 설계 때 추가**(아래 미결).

### 정리 배치 (Phase 1)
| 대상 | 조건 |
|---|---|
| `auth_session`(→ `refresh_token`·`device_token` CASCADE) | 만료 또는 폐기 후 30일 |
| `email_token` | 만료 후 7일 |
| `notification` | 생성 후 1년 |

## 2. 강의실 · 출석

### `lecture` — 강의실
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| academy_id | FK | |
| teacher_member_id | FK(academy_member) | |
| name, subject, grade | | 과목·학년은 AI 프롬프트 가이드에 자동 사용 |
| monthly_fee | INT | 강의실별 월 수강료 (패키지에 포함되지 않은 수강의 청구 근거) |
| checkin_open_before_min | INT DEFAULT 10 | 인증 시작: 시작 N분 전 |
| present_until_after_start_min | INT DEFAULT 10 | 출석 마감: 시작 후 N분 |
| late_until_after_end_min | INT DEFAULT 30 | 지각 마감: 종료 후 N분 |
| status | ENUM(`ACTIVE`,`ARCHIVED`) | |

### `lecture_schedule` — 주간 반복 시간표
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id, lecture_id | | |
| day_of_week | TINYINT (0=일) | |
| start_time, end_time | TIME | |

### `lecture_session` — 수업 회차
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| lecture_id | FK | |
| schedule_id | FK NULL | 정규 회차는 시간표에서 생성, 보강은 NULL |
| kind | ENUM(`REGULAR`,`MAKEUP`) | |
| makeup_for_session_id | FK(self) NULL | 보강이 대체하는 휴강 회차 (선택) |
| starts_at, ends_at | DATETIME | |
| checkin_opens_at | DATETIME | **스냅샷**: 회차 생성 시점의 강의실 설정으로 계산 |
| present_deadline | DATETIME | 스냅샷 |
| late_deadline | DATETIME | 스냅샷 (이후 미인증 → 결석 배치 처리) |
| checkin_code | VARCHAR(6) NULL | 인증번호 방식 |
| qr_token | VARCHAR(64) NULL | QR 방식 (짧은 주기로 갱신 가능) |
| status | ENUM(`SCHEDULED`,`CANCELED`) | `CANCELED` = 휴강 (출석 판정·결석 자동 처리 대상에서 제외) |
| cancel_reason | VARCHAR(255) NULL | |
| makeup_status | ENUM(`PENDING`,`SCHEDULED`,`NOT_PROVIDED`) NULL | 휴강 회차만 사용. 휴강 시 `PENDING` → 보강 등록 시 `SCHEDULED` → 강사가 보강 불가 표시 시 `NOT_PROVIDED` |
| makeup_decided_at | DATETIME NULL | 보강 미실시 표시 시각 (청구 반영 시점 판단) |

- 휴강·보강 등록 시 수강생과 학부모에게 푸시 알림.
- 휴강 자체로는 학원비를 차감하지 않는다 (보강으로 대체). **`NOT_PROVIDED`로 표시된 회차만** 청구서 생성 시 차감 항목으로 반영된다 (3장 참고).
- 회차는 시간표 기준으로 일정 기간(예: 2주) 앞까지 미리 생성. 설정 변경 시 **아직 시작 전인 회차만** 스냅샷 재계산 → "앞으로 열릴 수업에만 적용".

### `enrollment` — 수강
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| lecture_id | FK | |
| student_member_id | FK(academy_member) | |
| status | ENUM(`ACTIVE`,`ENDED`) | 강사가 초대하면 수락 없이 바로 `ACTIVE` (학생·학부모에게 푸시 알림) |
| started_on | DATE NULL | 청구 기준일 (`ENROLLMENT_DATE` 모드) |
| ended_on | DATE NULL | |
| | | UNIQUE(`lecture_id`, `student_member_id`) |

### `attendance` — 회차별 출석
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| session_id | FK | |
| student_member_id | FK | |
| status | ENUM(`PRESENT`,`LATE`,`ABSENT`) | |
| method | ENUM(`CODE`,`QR`,`LOCATION`,`MANUAL`,`AUTO`) | `AUTO`=마감 후 결석 자동 처리, `MANUAL`=강사 수정 |
| checked_at | DATETIME NULL | |
| modified_by_member_id | FK NULL | 강사 수정 이력 |
| | | UNIQUE(`session_id`, `student_member_id`) |

### `academy_checkin` — 학원 등원 (시각만 기록)
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id, academy_id, student_member_id | | |
| checked_at | DATETIME | |
| method | ENUM(`CODE`,`QR`,`LOCATION`) | |

## 3. 학원비

### `tuition_package` / `tuition_package_lecture` — 패키지 가격
| 테이블 | 주요 컬럼 | 비고 |
|---|---|---|
| `tuition_package` | id, academy_id, name, monthly_price, status ENUM(`ACTIVE`,`ARCHIVED`) | 원장이 생성 |
| `tuition_package_lecture` | package_id, lecture_id (PK 복합) | 패키지에 묶인 강의 |

### `package_subscription` — 학생별 패키지 적용 (원장이 직접 지정)
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| package_id | FK | |
| student_member_id | FK | |
| started_on | DATE | `ENROLLMENT_DATE` 모드의 청구 기준일 |
| ended_on | DATE NULL | |

- 패키지는 **원장이 학생에게 직접 지정**한다 (수강 조합으로 자동 적용하지 않음).
- 청구서 자동 생성 규칙:
  1. 학생에게 지정된 패키지가 있으면 **패키지 1항목(패키지 가격)**
  2. 패키지에 포함되지 않은 나머지 수강 강의는 **강의별 수강료** 항목
  3. 청구 기간에 해당하는 **보강 미실시 회차**가 있으면 회차별 **차감 항목**(음수)
  4. 이미 발송·결제된 청구서의 기간에 뒤늦게 미실시가 표시되면 **다음 청구서에 차감 항목으로 이월** (부분 환불 없음)
- **보강 미실시 차감액** — 학생이 **실제로 낸 금액 기준**으로 계산 (패키지 할인분은 차감액에도 반영)
  - 강의별 수강 : `회차 단가 = lecture.monthly_fee ÷ 청구 기간 해당 강의의 정규 회차 수`
  - 패키지 수강 : `강의 몫 = package.monthly_price × (lecture.monthly_fee ÷ 패키지 내 강의 monthly_fee 합)` → `회차 단가 = 강의 몫 ÷ 청구 기간 해당 강의의 정규 회차 수`
  - `차감액 = 회차 단가 × 미실시 회차 수`, **10원 미만 절사**
  - 정규 회차 수는 휴강 회차를 포함한 시간표상 회차 수 (휴강으로 분모가 줄지 않음)

### `bill` — 청구서 (자녀 1명 단위, 결제도 자녀별)
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| academy_id | FK | |
| student_member_id | FK | 학부모는 `family_id`로 자녀 청구서 조회 |
| period_start, period_end | DATE | 청구 기간 |
| due_date | DATE | 미납 독촉 기준 |
| total_amount | INT | `bill_item` 합계 (저장 시 재계산) |
| status | ENUM(`DRAFT`,`SENT`,`PAID`,`CANCELED`) | 자동 생성=`DRAFT` → 원장 수정 → 발송 시 `SENT` |
| sent_at, paid_at | DATETIME NULL | |

### `bill_item` — 청구 항목
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id, bill_id | | |
| kind | ENUM(`LECTURE`,`PACKAGE`,`MAKEUP_DEDUCTION`,`CUSTOM`) | `CUSTOM` = 원장이 직접 추가(교재비·할인 등) |
| lecture_id | FK NULL | `LECTURE`, `MAKEUP_DEDUCTION` |
| package_id | FK NULL | `PACKAGE` |
| session_id | FK(lecture_session) NULL | `MAKEUP_DEDUCTION`의 근거 회차. 같은 회차가 두 번 차감되지 않도록 UNIQUE(`session_id`, 청구 학생) 검증 |
| description | VARCHAR(100) | |
| amount | INT | 할인은 음수 |

### `payment` — 토스페이먼츠 결제
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id, bill_id | | |
| order_id | VARCHAR(64) UNIQUE | 우리가 생성해 토스에 전달 |
| payment_key | VARCHAR(200) UNIQUE NULL | 승인 후 토스가 발급 |
| amount | INT | 승인 요청 전 `bill.total_amount`와 대조 (금액 위변조 방지) |
| status | ENUM(`READY`,`DONE`,`CANCELED`,`FAILED`) | |
| method | VARCHAR(20) NULL | |
| payer_user_id | FK(user) | 결제한 학부모 |
| approved_at | DATETIME NULL | |
| raw_response | JSON | |

## 4. 퀴즈 · 성적

### `concept` — 강의실별 개념 목록
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id, lecture_id | | |
| name | VARCHAR(100) | UNIQUE(`lecture_id`, `name`) |
| status | ENUM(`SUGGESTED`,`APPROVED`) | AI 제안 → 강사 승인 |

### `quiz`
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id, lecture_id | | |
| author_member_id | FK | |
| title | | |
| status | ENUM(`DRAFT`,`PUBLISHED`,`CLOSED`) | AI 생성 결과는 `DRAFT` → 강사 검토·수정 → 배포 |
| published_at, due_at | DATETIME NULL | |
| max_attempts | INT NOT NULL DEFAULT 1 | 강사 설정. 1 = 재응시 불가, 2 이상 = 재응시 허용. **무제한 없음** (CHECK ≥ 1) |

- 정답·해설 공개: 학생이 **마지막 응시를 마친 후** (응시 횟수 소진). 그 전에는 점수만 보여준다.

### `quiz_generation` — AI 생성 이력
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id, quiz_id | | |
| mode | ENUM(`GUIDED`,`FREE_PROMPT`) | 프롬프트 가이드 / 직접 작성 |
| guide_answers | JSON NULL | 가이드 질문 응답 |
| prompt | TEXT | 실제 전송 프롬프트 |
| model | VARCHAR(50) | |
| raw_output | JSON | |

### `quiz_question`
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id, quiz_id | | |
| seq | INT | |
| question | TEXT | |
| choices | JSON | 문자열 배열 (4~5개) |
| answer_index | TINYINT | |
| explanation | TEXT NULL | |
| difficulty | ENUM(`EASY`,`MEDIUM`,`HARD`) | |

### `quiz_question_concept`
| 컬럼 | 타입 | 비고 |
|---|---|---|
| question_id, concept_id | PK 복합 | |
| source | ENUM(`AI`,`TEACHER`) | 강사 수정 여부 추적 |

### `quiz_attempt` / `quiz_answer` / `quiz_result`
| 테이블 | 주요 컬럼 |
|---|---|
| `quiz_attempt` | id, quiz_id, student_member_id, attempt_no, submitted_at, score, total — UNIQUE(`quiz_id`, `student_member_id`, `attempt_no`) |
| `quiz_answer` | attempt_id, question_id, selected_index, is_correct |
| `quiz_result` | quiz_id, student_member_id (PK 복합), attempt_count, best_score, best_attempt_id, latest_score, latest_attempt_id |

- `quiz_result`는 학생별 **최고 점수·최근 점수** 요약. 응시 제출 트랜잭션에서 함께 갱신한다 (성적 목록 조회 시 매번 집계하지 않기 위함).
- **취약 분석**은 별도 테이블 없이 `quiz_answer` × `quiz_question_concept`를 개념별로 집계(정답률)해 계산. 규모(100명 이하)상 실시간 집계로 충분. 재응시가 있는 퀴즈도 **모든 응시**를 집계한다.

### `exam` / `exam_score` — 오프라인 시험 (취약 분석 제외)
| 테이블 | 주요 컬럼 |
|---|---|
| `exam` | id, lecture_id, title, exam_date, max_score |
| `exam_score` | exam_id, student_member_id, score — UNIQUE(`exam_id`, `student_member_id`) |

## 5. 공지 · 상담 · 알림

| 테이블 | 주요 컬럼 | 비고 |
|---|---|---|
| `notice` | id, academy_id, lecture_id NULL, author_member_id, title, content | `lecture_id` NULL = 전체 공지(원장) |
| `notice_attachment` | id, notice_id, file_url, file_name, size | 파일 저장소: 개발 중 로컬 디스크 |
| `chat_room` | id, academy_id, status ENUM(`REQUESTED`,`OPEN`,`CLOSED`), requested_by_member_id | 학생의 상담 요청은 `REQUESTED`로 시작 |
| `chat_room_member` | room_id, member_id, last_read_message_id | 안 읽은 수 계산 |
| `chat_message` | id, room_id, sender_member_id, content, created_at | |

### `device_token` — Expo 푸시 토큰 (v1.1 변경)
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| session_id | FK(auth_session) CASCADE | **v1.0의 `user_id` 대신** — 기기를 같이 쓸 때 로그아웃한 사람에게 푸시가 가지 않게. 푸시 대상 = 살아 있는 세션의 토큰 |
| token | VARCHAR(255) `utf8mb4_bin` UNIQUE | 같은 기기에서 다른 사람이 로그인하면 행을 새 세션으로 옮김 |
| platform | ENUM(`IOS`,`ANDROID`) | |
| updated_at | DATETIME | 마지막 등록 |

### `notification` — 알림함 + 푸시 발송 기록 (v1.1 변경)
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | 커서 정렬 키 |
| user_id | FK(user) | 수신자 |
| academy_id | FK(academy) **NULL** | **NULL = 서비스 알림**(운영자 발송, 요구사항 1장) |
| type | VARCHAR(50) | 알림 종류 코드. **DB ENUM 아님** — 값 목록은 shared `NotificationType` |
| title | VARCHAR(100) | |
| body | VARCHAR(500) | |
| data | JSON NULL | 딥링크 파라미터 등 |
| read_at | DATETIME NULL | |

- 목록·안 읽은 수: 활성 학원 알림 + 서비스 알림(`academy_id = ? OR academy_id IS NULL`), 인덱스 `ix_notification_user_id_academy_id_id`. `updated_at` 없음.
- 푸시 발송 상태·운영자 발송자 기록·발송 대상 범위는 1-2 설계에서 확정해 마이그레이션 ② 전에 컬럼 추가.
- 보관 1년 후 배치 삭제.

## ❓ 결정이 필요한 것 (미결)
- **(1-4) 약관·개인정보 수집 동의, 법정대리인 동의 문구 버전 기록** — 요구사항에 추가됨(2026-12-02). 동의 기록 테이블(예: 사용자·동의 종류·문구 버전·동의 시각) 또는 `guardian_consent`의 문구 버전 컬럼을 **1-4 설계 때 변경 제안서로 추가**한다.
- **(1-6) 비밀번호 초기화·재설정 감사 이력** — 누가·언제·누구의 비밀번호를 초기화했는지. 1-6 설계 때 추가(추가 전용 테이블).
- (1-2) `notification` 푸시 발송 상태·운영자 발송 기록 컬럼.
- (Phase 2 이후) 각 Phase 제안서에서 컬럼 타입·제약·인덱스 전체를 확정한다(2~4장은 v1.0 요약 그대로).

## 변경 이력
| 버전 | 날짜 | 내용 | 근거 |
|---|---|---|---|
| v1.0 | 2026-11-30 | 최초 확정 | `docs/pm/requirements.md` |
| v1.1 | 2026-12-02 | Phase 0~1 초기 스키마 반영: 공통 규칙(제약 이름·시각·콜레이션 정규화·ON DELETE·소프트 삭제 없음·ENUM)·학원 경계 원칙 추가, `user`(login_id·email 정규화 bin, birth_date NULL, phone UNIQUE 제거, password_must_change, 마지막 활성 학원 2컬럼), `academy`(학원 키 NULL·발급 시각, reapplied_at, CHECK, billing_mode·등원 설정 추가 시점 Phase 5·3), `academy_member`(복합 FK, joined_at NULL·left_at, 승인 확인 시각), `family`(code bin·대문자, 복합 FK 대상 UNIQUE), `guardian_consent`(family_id, 진행 중 요청 1건), 신규 `academy_review_history`·`auth_session`·`refresh_token`·`email_token`, `device_token` → 세션 기준, `notification.academy_id` NULL·type VARCHAR, 정리 배치 (C-1~C-25) | `docs/dba/changes/2026-12-01-phase1-initial-schema.md` (승인 2026-12-02, U1~U13) |
