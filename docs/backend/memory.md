# Backend 메모리

## 현재 상태
- `apps/api`: NestJS 12 (ESM) 뼈대. `GET /health`, CORS(`CORS_ORIGINS`), 단위·e2e 테스트 1개씩.
- `packages/shared`: `MemberRole`, `SystemRole`, `WEB_ROLES`, `MOBILE_ROLES`, `DEFAULT_ATTENDANCE_RULE`, `AttendanceStatus`
- ORM 미선정(추천 문서 초안 작성됨), DB 연결 없음, 인증 없음
- `docs/backend/decisions/orm.md` — 초안. 1순위 Drizzle(0.45.x, `db.query` 미사용 조건, PoC 후 확정), 2순위 TypeORM 1.1.x, Prisma 7은 비추천(8 전환기)

## 결정 사항 (승인됨)
- API 명세는 백엔드가 `docs/backend/api/<기능>.md`로 설계 → 승인 후 구현

## 조사에서 알게 된 사실 (2026-11-30 기준, ORM 확정 시 재확인)
- `prisma` CLI npm `latest` 태그 = 8.0.0-rc (설치 시 `prisma@7` 고정 필요). `@prisma/client` latest = 7.10.1
- `drizzle-orm` latest 0.45.4, 1.0은 `rc` 태그(rc.6). `@nestjs/drizzle` 0.0.2
- Drizzle `db.query`(관계형 쿼리)는 MariaDB에서 LATERAL 미지원으로 실패(이슈 #2007), `drizzle-kit push`는 MariaDB CHECK 버그(#5550)
- Drizzle MySQL `json()`은 읽을 때 파싱 안 함 → MariaDB(JSON=LONGTEXT)에서 문자열 반환 가능성 → `customType` 필요(PoC 확인)
- Drizzle `datetime` Date 모드는 UTC로 쓰고 읽음
- MariaDB 11.6.2+ REPEATABLE READ 잠금 시 오류 1020 가능 (Nest outbox 문서)

## 미해결 / 할 일
- [x] ORM 후보 조사·추천 → `docs/backend/decisions/orm.md` (초안 완료, DBA 검토 대기)
- [ ] 사용자 결정 대기: PoC 진행 여부, Drizzle 버전 노선(0.45 vs 1.0 RC), 롤백 정책, 우선순위 재확인
- [ ] ERD 지적: `bill_item` UNIQUE(`session_id`, 청구 학생) — 학생 컬럼이 `bill`에 있어 DB UNIQUE로 직접 표현 불가 → DBA 판단 필요

## 작업 로그
- 2026-11-30: (PM) 뼈대 구성. 템플릿이 넣은 @nestjs/observe·@nestjs/mau 제거함
- 2026-11-30: ORM 조사·추천 초안 작성 (`docs/backend/decisions/orm.md`). Prisma/Drizzle/TypeORM + MikroORM(추가) 비교. 1순위 Drizzle(PoC 조건부), 2순위 TypeORM. 코드·설정 변경 없음
