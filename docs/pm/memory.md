# PM 메모리

> 사용자와 대화하는 유일한 에이전트. 다음 세션 시작 시 이 파일부터 읽는다.

## 현재 상태
- 요구사항 승인됨 (`docs/pm/requirements.md`), ERD v1.0 승인됨 (`docs/dba/erd.md`)
- 모노레포 뼈대 구성 완료 (api / web / mobile-web / mobile / shared / bridge). 커밋 없음.
- 에이전트 팀 구성 완료 (2026-11-30)

## 결정 사항 (승인됨)
- 승인 3단계: ① 설계 → ② 구현 계획 → ③ 결과(QA·테스트 보고 포함). 기능 단위.
- 수정 반복 최대 3회, 초과 또는 설계 변경 필요 시 사용자 보고.
- 디자이너 산출물: 문서 + HTML 프로토타입(PM이 claude.ai 페이지로 공유).
- API 명세: 백엔드가 설계. `packages/shared`는 백엔드 소유, 프론트는 읽기만.
- ORM: 백엔드가 조사·추천 → DBA 검토 → 사용자 승인.
- 테스트 DB: Docker 로컬 MariaDB. 실기기 테스트는 tester 시나리오 기반으로 사용자가 직접 수행.
- git: 기능 브랜치, ③ 승인 후 PM이 커밋 (한국어 메시지).

- 이메일: 개발 중 Mailpit(로컬 Docker)로 확인. 인증/재설정 토큰 등 ERD 수정은 Phase 1 설계 때.
- 조사 분담: 외부 비교=research, 코드 구조 기술=backend·dba·frontend.
- 로드맵 승인됨 (`docs/pm/roadmap.md`). 계정 찾기=이메일 인증+원장 초기화, 파일=로컬 디스크, 배포=로컬.

## 미해결 / 다음 할 일
- [x] 로드맵 초안 작성 (`docs/pm/roadmap.md`) → 사용자 승인 대기. 누락 점검 A(계정 찾기 수단·AI 제공자·파일 저장소·배포 환경) 질문함
- [x] ORM: Drizzle 0.45.x 조건부 채택 + DBA 조건 C1~C7 승인 (2026-11-30) → [ ] PoC 진행·결과 보고 후 최종 확정
- [ ] Phase 1로 미룬 DBA 질문: 이메일 인증 방식(링크/코드, 가입 시 인증), 초기화 후 비번 변경 강제, 초기화 이력, auth_token(변경 제안 B)
- [ ] Phase 5로 미룬 DBA 질문: 청구서 취소 시 차감 재이월, DRAFT 재생성 처리, bill_item 중복 차감(변경 제안 A)
- [ ] AI 모델 조사 (research 진행 중)
- [ ] 0-4 디자인 시스템 (designer 진행 중 → ① 설계 승인)
- [ ] 사용자 측 할 일: `sudo corepack enable pnpm`

## 작업 로그
- 2026-11-30: 요구사항·ERD 확정, 모노레포 뼈대, 팀 구성
- 2026-11-30: 로드맵 초안 작성, backend에 ORM 조사 지시
- 2026-11-30: backend ORM 추천 수령, dba 검토 지시, designer 디자인 시스템 지시
- 2026-11-30: DBA 검토 수령, ORM 조건부 채택·운영 규칙·Phase별 스키마 승인. agy(herdr) 모델 조사 테스트 진행
