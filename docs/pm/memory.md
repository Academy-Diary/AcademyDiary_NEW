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
- 2026-11-30: README main 커밋(415ee51). 디자인 결정 5~17 추천안 채택 → designer 수정 중. 누락 4건 결정: 웹 헤더 알림, 승인 결과 재접속 확인, 원장 전체 조회만, 원장 ⊃ 강사
- 2026-12-01: P1 개발 DB 3307 / P2 운영자 알림 발송 기능 추가(notification.academy_id NULL) / P3 컨테이너 유지 / D1 학생 화면도 '수업' / D2 원장이 강의실 담당 강사 지정 가능 / D3 '학원 승인됨' 화면 확인 여부를 DB에 저장(원장·학원 매핑) / D4 원장 메뉴 구성 승인. PoC는 poc/drizzle 커밋 → QA·agy 리뷰 → PR (main 직접 병합 금지). Drizzle 확정 1~6은 PR 리뷰 후 결정 대기
- 2026-12-01: 디자인 D5~D10 결정(원장 기본정보만 수정, 담당 변경 가능·퇴사 시 원장 재지정, 전체화면 상태 서비스알림 미표시 허용, 알림 목록은 활성 학원+서비스, 담당 지정 알림 발송, L-S5d 기록 시점 승인) → designer 반영 중
- 2026-12-01: PoC 정리 후 PR #1 생성 (poc/drizzle → main, 미병합). 보관 브랜치 poc/drizzle-archive(로컬). B1·B2 사용자 확인 대기. 디자인 시스템 ① 승인·D11 대기
- 2026-12-01: D11(이전 담당에게도 알림) 반영. 디자인 프로토타입 claude.ai 아티팩트 공유: https://claude.ai/artifact/8XMQiitLe9DUFsjMhXcm2r (소스: scratchpad design-share/index.html + docs/designer/prototypes/00-foundation/*.html). ① 설계 승인 대기
- 2026-12-01: PR #1 Copilot 리뷰 7건 — 3건 사용자 직접 수정(621c8bd·31d8a95·b31ea19), 4건 반영(30899d2, QA 재검사 2회차 🔴0 🟠0), 미해결 스레드 4건 답글. QA M1(drizzle.config catch가 DB_NAME 오류 삼킴)은 정식 구현 첫 PR로 이월(방안: env.ts MissingDatabaseConfigError만 catch)
- 2026-12-01: 사용자 결정 — B1 허용(e2e가 테스트 DB에 임시·probe 테이블 생성, 시작 시 잔여 probe 정리), B2 허용(DB 접속 정보 없으면 기동 시 오류). 둘 다 현재 코드 동작 그대로라 코드 변경 없음. M1은 정식 구현 첫 PR에서 처리 확정
- 2026-12-01: 디자인 시스템(Phase 0-4) ① 설계 승인 — design-system.md·screens/00-layout.md 승인됨. 원장 남의 강의실 문구 '기본 정보와 담당 강사만 바꿀 수 있어요', D-Q17(L-S5c) Phase 1 이월. 로컬 poc/drizzle 삭제(원격은 사용자 삭제), poc/drizzle-archive 보관 여부 대기
- 2026-12-01: 사용자 결정 — 라우터 TanStack Router, Node 24 LTS 상향(브랜치 chore/node-24: .nvmrc 24, engines >=24.11, README). Expo 58·RN 0.88·Nest 모두 Node 24 지원 확인(Expo는 ^22.13 요구라 기존 22.12는 미달이었음). 로컬 Node 24 설치는 sudo 필요 → 사용자 실행 대기
- 2026-12-01: 사용자 결정(0-1) — fetch 래퍼(axios 미사용), Vitest 4.1.x 유지, packages/ui 신설(토큰 CSS·글꼴부터), Zustand, Zod 스키마 shared 공유 방향(backend 0-3 검토 후 확정), 나머지 조합(TanStack Query·RHF+Zod·Vitest+RTL+MSW+Playwright) 채택. UI 방식(shadcn vs React Aria)은 비교 PoC 후 결정
- 2026-12-01: Q7 UI = React Aria + CSS 변수·CSS Modules(shadcn 관례만, 혼합안 B). frontend-stack.md 승인됨, CLAUDE.md에 프론트 기술·Node 24 반영. 미결: packages/tokens 분리(0-5), Q6 Zod 공유(backend 0-3), jsdom 31 engines ^24.15 vs 루트 >=24.11(0-5)
- 2026-12-01: 0-3 공통 API 규칙 승인(Q1~Q12 모두 추천안). 후속: designer 7.15 요청 ID·6.4 isOverdue, frontend-stack Q6 확정 표기 → 0-5 때. DBA Phase 0~1 스키마 제안서 진행 중
- 2026-12-02: PR #5 병합(603db87). Phase 0~1 스키마 제안 U1~U13 추천안 승인. 요구사항에 이메일 6자리 코드·초기화 후 변경 강제·휴대폰 중복 허용·약관/개인정보 동의 버전 기록(U12) 추가, CLAUDE.md에 seed 경로·ERD v1.1. 다음: 0-5 앱 골격 계획
- 2026-12-02: 0-5 계획 승인(②), B1 shared 구현·QA 통과(재검사 1회), D-1 십진수만 허용. 디자인 0-5 확인 6건 반영. 이월: R1-1 '0' 오류 코드 통일은 B3, shared lint는 B5, Android 뒤로가기 설계는 C 전, MEMBERSHIP_INACTIVE state는 1-1
- 2026-12-02: DB 풀 수치 사용자 확정 — connectionLimit 10, queueLimit 100, connectTimeout 10s, maxIdle 2, idleTimeout 60s, keepAlive 10s, multipleStatements false. 쿼리 시간 제한은 B3에서 결정
- 2026-12-02: PR #8(B2) 병합 5d5210a. 쿼리 시간 제한 10초 결정(적용 범위 backend 확인 중). frontend A QA 통과(재검사 1회), 글꼴 가변 dynamic subset·woff2·비차단 로드, CLAUDE.md에 packages/ui·.tsx 예외
- 2026-12-02: PR #9(frontend A) 병합 cf4f6bd(사용자 직접). B3 사용자 결정: 1969·1205→503, 임시 문구 3개(1-1 확정), field '' 정의, z.locales.ko 적용. B3 QA 재검사 2회차 통과
- 2026-12-02: PR #10(B3) 병합 203f8d6. B4 구현(backend). 사용자 승인: 수치 없는 이름 default throttler 등록(@Throttle 없이 가드만 붙이면 500, 경로별 수치는 1-1) → 00-common 14장·계획 4.4에 기록 예정. 나머지 편차(LOG_FORMAT 기동 실패·스킴 http/https·AppConfig DI 미등록)는 추천대로 유지. 앞으로 위임·긴 명령은 herdr 탭에서
- 2026-12-03: B4 QA 통과(🔴0 🟠0 🟡4 ⚪7) + agy 4건 → backend 수정 중(production CORS 빈 값 기동 실패, 출처 검사 보강, PORT·번호 문구). B5로: 로거 중첩 Error 재귀 정리, @Throttle 메타데이터 검사. 1-1로: 개발 IP 버킷(S-1), 실패만 세기·키 2종(W7), CORP(W2). 프론트 PR B 시작(herdr 워크트리 fe-b, feat/0-5-b-web)
- 2026-12-03: 1-1 설계 사용자 결정 — 소속 해제는 L-S6d 화면, 원장 본인 대기·반려 학원 전환 가능(selectable), 웹은 CONSENT_PENDING 건너뜀, backend Q4~Q12·designer AU-Q3~Q7 추천안. Q1(비밀번호 변경 1-1 vs 1-6) 미결정. PR #11(B4) 병합 대기. 프론트 PR B 구현 완료 → QA·agy 진행
- 2026-12-03: 1-1 Q1 결정 — 비밀번호 변경(본인·초기화 후 강제)은 승인된 로드맵대로 1-6. 1-1은 메뉴만 L-D1
- 2026-12-03: PR #11(B4) 사용자 병합, PR #12(프론트 B) 병합 c10e929. 1-1: 소속 목록은 세션 memberships 유지(상세 필요 시 GET /me/memberships 추가), 비밀번호 한글 별도 안내 삭제(형식 오류 한 문구). PR 1,000줄 넘으면 브랜치 분리·커밋 나누기(사용자 지시)
- 2026-12-03: 1-1 ① 설계 승인 → 설계 PR #13(화면)·#14(프로토타입)·#15(API·00-common). ② 구현 계획 승인(테스트 포함 1,000줄 기준, 나머지 추천안): backend A1~A7·B5·dba D1·D2, frontend C1~C3(0-5 모바일 골격 먼저)·F1·F2·U1·W1~W3·M1~M4. 첫 병행: A1·B5·D1·C1
- 2026-12-03 C1(모바일 골격) 1,889줄 → **4개 PR로 나눔** 결정(C1-1 app-core → C1-2 기반·시작 흐름 → C1-3 탭 경로·권한 → C1-4 /status·Playwright). 전체 원본은 로컬 브랜치 backup/c1-full(9477295)
- 2026-12-03 로그인 길이 초과(아이디 30자·비밀번호 128자) → **입력 칸 maxLength + 문구 지정**("아이디는 30자 이하로 입력해 주세요" / "비밀번호는 128자 이하로 입력해 주세요"). A1 스키마·01-auth 명세에 반영, 프론트 W/M 단계에서 maxLength
- 2026-12-03 공백뿐인 입력 = 빈 값(필수 칸 REQUIRED) — 00-common 5.4에 한 줄 추가(A1 PR). 켈빈 기호(A1-Q2)는 그대로
- 2026-12-03 D1 academy_dev 적용은 **PR 병합 직후**(덤프 먼저). DB 제약 22건 e2e 이전은 **tester**(1-1 실행 테스트 때, 변경 기록 4.4)
- 2026-12-03 PR 올림: #17 D1(마이그레이션), #18 A1(shared 인증 스키마), #19 C1-1(app-core 모바일), #20 B5(테스트·규칙, conventions.md 초안 승인 대기). 모두 QA 통과·재검사 통과
- 할 일: S-1 길이 초과 문구·maxLength를 designer 01-auth 화면 문서와 frontend 1-1 계획(로그인 폼 W·M)에 반영 (QA A1 R1-b). #17 병합 직후 academy_dev 덤프→적용
- 2026-12-03 docs/backend/conventions.md 승인 (PR #20에 포함)
- 2026-12-03 B5 완료 기준 'Docker 끈 상태 pnpm test'는 단위 테스트 DB 차단 테스트로 갈음 (사용자 승인)
- 2026-12-03 #17~#20 병합(main 99f704b). 다음: F1(wG, app-core 계약 교체) ∥ A2(wH, 설정·해시) ∥ D1 academy_dev 적용. C1-2는 F1 병합 후 시작(계약 충돌 방지)
- 2026-12-03 TRUST_PROXY: IPv4 /8·IPv6 /16보다 넓은 대역 거부(01-auth 6.3에 반영). jose는 계획대로 A3에서 설치
- 2026-12-03 PR 올림: #21 A2a(설정·DI·trust proxy), #22 A2b(argon2id 해시), #23? F1(계약 교체). F1 커밋은 빌드 단위상 계약 교체+보강 한 커밋. 미결: Z-2(재발급이 다른 학원 돌려줄 때 원요청 재전송 여부, 추천 a=실패로 끝냄), A2a 병합 후 로컬 .env에 JWT_ACCESS_SECRET 필요
- 2026-12-03 Z-2: 재발급이 다른 학원을 돌려주면 원래 요청은 다시 보내지 않고 실패로 끝냄(F2에서 구현). 로컬 .env JWT_ACCESS_SECRET 등은 #21 병합 후 PM이 추가
- 2026-12-03 #21~#23 병합(main 4b607ad). 진행: A3(wH a3) ∥ D2(wE d2, D1 dev 적용 문서 포함) ∥ F2(wG f2) ∥ C1-2(wF c12). .env 인증 값은 사용자가 직접 넣기로(PM이 6시에 안내함)
- 2026-12-03 C1-2 나눔 G(오류 화면·오프라인 배너·refresh-recovery → C1-3, C1-2 동안 기본 영문 오류 화면 허용). F2는 3개(F2a 통신 / F2b 판정·목록·조사 / F2c MSW), F2a∥F2b. D2 시드 계정·실행 방식(A 빌드 후 node, 원격 거부 유지) 승인. A3 J-1(호출 시 정리) 유지
- 2026-12-03 A3 S-1 실패 카운터 '미리 기록'(acquire·성공 시 reset/release), S-2 차단 중 키는 나중에 버림 — 01-auth 6.2 개정. D2 S-1 샘플 멱등 편차 승인, S-2(동의 대기 학생 소속) 1-4 설계 때. F2b Q1~Q4 방어 처리는 현재 구현 유지, W3 때 designer 확인
- 2026-12-03 F2a S-2 셸 로그아웃 저장소 삭제 실패 → 표시 남기고 다음 시작 때 그 토큰 버림. S-1(ActiveAcademyChangedError 표시)은 W3 designer. D2 ~1,100 → 코드 PR(~945) + 문서 PR(D1 적용 기록 + D2 문서) 분리. C1-2 /status 임시 문구 허용(C1-4에서 교체)
