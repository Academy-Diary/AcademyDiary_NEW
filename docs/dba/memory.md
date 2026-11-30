# DBA 메모리

## 현재 상태
- ERD v1.0 승인됨 (`docs/dba/erd.md`)
- 스키마 파일·마이그레이션·로컬 DB(docker-compose) 아직 없음 (ORM 선정 후 진행)
- ORM 검토 의견서 초안 작성: `docs/dba/changes/2026-11-30-orm-review.md` — Drizzle 0.45.x **조건부 동의**(추가 조건 C1~C7), 사용자 결정 대기

## 결정 사항 (승인됨)
- MariaDB 단일. 학원 범위 데이터는 `academy_member.id` 참조.
- 로컬/테스트 DB는 Docker MariaDB.

## DBA 제안 (미승인 — 의견서에 기록, 사용자 승인 필요)
- 시각: DATETIME=UTC(세션 `time_zone='+00:00'`), DATE·TIME=KST 달력/벽시계 값, Drizzle `date`는 `mode: 'string'`
- 격리 수준: 앱 기본 READ COMMITTED, 1213·1020 트랜잭션 재시도(최대 3회), 1205는 재시도 안 함. "부모 행 FOR UPDATE 먼저" 규칙
- 로컬 DB: `mariadb:11.8.10`(LTS), `utf8mb4`/`utf8mb4_uca1400_ai_ci`, 토큰류 컬럼 `utf8mb4_bin`(Drizzle 0.45 콜레이션 옵션 없음 → customType)
- 이름 규칙 `fk_/uq_/ix_/ck_<테이블>_...` 명시 필수(기본 FK 이름 최장 59자), ON DELETE 기본 RESTRICT
- 위치: 스키마 `apps/api/src/db/schema/`, 마이그레이션 `apps/api/drizzle/`, 설정 `apps/api/drizzle.config.ts`, compose 루트 → CLAUDE.md 소유 범위 갱신 필요(PM)
- 마이그레이션 규칙: push/pull 금지, DBA만 최신 main 위에서 generate, 적용된 파일 수정 금지, DDL/DML 분리, 앱 기동 시 자동 적용 안 함, 전진 전용 + 제안서에 역방향 SQL 문서화
- 변경 제안 A(`bill_item` 중복 차감): `student_member_id`(복합 FK로 bill과 일치) + `voided_at` + 생성 컬럼 `dedup_session_id` UNIQUE
- 변경 제안 B(인증): `auth_token` 테이블(token_hash, purpose, attempt_count, expires_at, used_at) + `user.email_verified_at`·`password_must_change`·`password_changed_at`

## 확인된 사실 (2026-11-30, 코드·웹 확인)
- Drizzle 0.45.4 마이그레이터: `meta/_journal.json` 기반, 마지막 적용 시각보다 나중 것만 적용(늦게 병합된 과거 시각 파일은 조용히 건너뜀), hash 비교 안 함, 이력 테이블 `__drizzle_migrations`
- `mysql2` 3.23.0+는 MariaDB 확장 메타데이터로 JSON 자동 파싱 (3.22.3엔 없음) → JSON customType은 방어용
- `innodb_snapshot_isolation` 기본 ON: 11.6.2부터(LTS 기준 11.8+), 11.4는 OFF
- Drizzle #6533은 MySQL 8에서만 실패, MariaDB는 같은 SQL 허용
- MariaDB LTS: 11.4(~2029-05), 11.8(~2028-06, 11.8.10), 12.3(~2029-06, 12.3.4)

## 미해결 질문
- 청구서 취소 시 보강 미실시 차감을 다음 청구서로 재이월하는지 (변경 제안 A 형태 결정)
- `DRAFT` 청구서 재생성 시 기존 DRAFT 삭제 vs CANCELED
- 이메일 인증 방식(링크 vs 6자리 코드), 가입 시 이메일 인증 여부
- 원장 초기화 후 첫 로그인 시 비밀번호 변경 강제 여부, 초기화·재설정 감사 이력 필요 여부
- 가족 코드·학원 키·인증번호를 대문자+숫자로 생성·정규화할지 (backend 합의)
- e2e 테스트 DB 격리 방식 (직렬 vs 워커별 DB)
- 소프트 삭제 대상 테이블 — 초기 스키마 제안서에서 확정

## 작업 로그
- 2026-11-30: (PM) ERD v1.0 확정본 이관
- 2026-11-30: backend ORM 추천(`docs/backend/decisions/orm.md`) DBA 검토 의견서 작성. Drizzle 0.45 조건부 동의, 근거 교차 확인(정정 3건), PoC 추가 항목 D1~D12, 변경 제안 A(bill_item)·B(auth_token) 초안. ERD·스키마 미수정
