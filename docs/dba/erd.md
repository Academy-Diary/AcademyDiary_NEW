# 데이터 모델 (ERD) — v1.0 (확정)

> 문서 상태: **승인됨 (2026-11-30)** · 담당: DBA

> 기준: `docs/pm/requirements.md`. DB는 MariaDB. 상태 표기: ✅ 확정 · 🟡 제안 · ❓ 결정 필요
> 이 문서는 초안이며, 결정이 바뀌면 함께 갱신한다.

## 설계 원칙

1. **사람과 소속을 분리** — `user`는 로그인 신원(사람 1명 = 1행), `academy_member`는 학원별 소속·역할. 학원 범위의 데이터(출석, 성적, 청구서, 채팅 등)는 `user_id`가 아니라 **`academy_member.id`** 를 참조해 학원 경계를 DB 수준에서 보장한다.
2. **판정 기준은 회차에 스냅샷** — 출석 기준 변경이 과거 회차에 소급되지 않도록 `lecture_session`에 적용 기준 시각을 저장한다.
3. **청구서는 항목 단위** — 자동 생성된 항목을 원장이 수정·추가(할인 등)할 수 있게 `bill_item`으로 분리.
4. **AI 결과는 원본을 남긴다** — 생성 요청·응답을 `quiz_generation`에 기록해 재현·디버깅 가능하게 한다.
5. 공통 컬럼: 모든 테이블에 `created_at`, 수정 가능한 테이블에 `updated_at`. PK는 `BIGINT AUTO_INCREMENT`.

## 전체 관계도

```mermaid
erDiagram
    user ||--o{ academy_member : "소속"
    academy ||--o{ academy_member : "구성원"
    academy ||--o{ family : ""
    family ||--o{ academy_member : "학부모·학생"
    user ||--o{ guardian_consent : "학생/보호자"
    user ||--o{ device_token : ""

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
```

## 1. 계정 · 소속

### `user` — 로그인 신원
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| login_id | VARCHAR(30) UNIQUE | |
| password_hash | VARCHAR(255) | |
| name | VARCHAR(50) | |
| birth_date | DATE | 만 14세 판정 |
| phone | VARCHAR(20) UNIQUE NULL | 학부모·강사·원장 필수, 학생 선택 |
| email | VARCHAR(255) UNIQUE NULL | 선택 |
| profile_image_url | VARCHAR(500) NULL | |
| status | ENUM(`PENDING_CONSENT`,`ACTIVE`,`WITHDRAWN`) | 만 14세 미만 학생은 보호자 동의 전 `PENDING_CONSENT` |
| system_role | ENUM(`USER`,`ADMIN`) DEFAULT `USER` | 서비스 운영자. 학원 소속(`academy_member`)과 무관한 전역 권한 |

### `academy`
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| name, address, phone | | |
| teacher_join_key | VARCHAR(20) UNIQUE | 강사 가입용 학원 키 (재발급 가능) |
| billing_mode | ENUM(`ENROLLMENT_DATE`,`MONTH_FIRST`) | 청구서 자동 생성 기준 (원장 선택) |
| academy_checkin_enabled | BOOLEAN | 학원 등원 출석 사용 여부 |
| status | ENUM(`PENDING`,`APPROVED`,`REJECTED`,`SUSPENDED`) | 원장 가입 시 `PENDING` → ADMIN 승인 시 `APPROVED`. 승인 전에는 가족 코드·학원 키 사용 불가 |
| reviewed_by_user_id | FK(user) NULL | 승인/반려한 ADMIN |
| reviewed_at | DATETIME NULL | |
| reject_reason | VARCHAR(255) NULL | |

- 원장 가입 트랜잭션: `user` + `academy(PENDING)` + `academy_member(CHIEF, ACTIVE)` 생성. 학원이 `APPROVED`가 되기 전까지 원장은 승인 대기 화면만 본다.

### `academy_member` — 학원별 소속·역할
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | 학원 범위 데이터가 참조하는 키 |
| academy_id | FK | |
| user_id | FK | |
| role | ENUM(`CHIEF`,`TEACHER`,`PARENT`,`STUDENT`) | |
| status | ENUM(`PENDING`,`ACTIVE`,`REJECTED`,`LEFT`) | 강사는 `PENDING`→원장 승인, 가족 코드 가입은 바로 `ACTIVE` |
| family_id | FK NULL | 학부모·학생만 |
| joined_at | DATETIME | |
| | | UNIQUE(`academy_id`, `user_id`) — ✅ 같은 학원 내 복수 역할 미지원 |

### `family` — 가족 코드 단위
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| academy_id | FK | |
| code | VARCHAR(12) UNIQUE | 현재 유효 코드. 재발급 시 값 교체 → 이전 코드 자동 무효 |
| label | VARCHAR(50) NULL | 원장 관리용 이름 (예: "김OO 가족") |
| code_issued_at | DATETIME | |

- 학부모 최대 2명 제약은 **서비스 레이어**에서 검증 (가입 트랜잭션에서 `SELECT ... FOR UPDATE`로 동시 가입 방지).

### `guardian_consent` — 만 14세 미만 보호자 동의
| 컬럼 | 타입 | 비고 |
|---|---|---|
| id | BIGINT PK | |
| student_user_id | FK(user) | |
| guardian_user_id | FK(user) NULL | 동의 전 NULL |
| status | ENUM(`REQUESTED`,`APPROVED`,`REJECTED`) | |
| decided_at | DATETIME NULL | |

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
| `notice_attachment` | id, notice_id, file_url, file_name, size | 파일 저장소 ❓ (S3 등) |
| `chat_room` | id, academy_id, status ENUM(`REQUESTED`,`OPEN`,`CLOSED`), requested_by_member_id | 학생의 상담 요청은 `REQUESTED`로 시작 |
| `chat_room_member` | room_id, member_id, last_read_message_id | 안 읽은 수 계산 |
| `chat_message` | id, room_id, sender_member_id, content, created_at | |
| `device_token` | id, user_id, token UNIQUE, platform, updated_at | Expo 푸시 토큰 |
| `notification` | id, user_id, academy_id, type, title, body, data JSON, read_at | 앱 내 알림함 + 푸시 발송 기록 |

## ❓ 결정이 필요한 것
- 없음 (v1.0 확정). 구현 중 변경이 생기면 이 문서를 먼저 갱신한다.
