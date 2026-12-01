# 아카데미 다이어리 (Academy Diary)

구성원 **100명 이하 소규모 학원**을 위한 학원 관리 서비스입니다.
원장·강사는 **웹**에서, 학부모·학생은 **모바일 앱**에서 사용합니다.

| 역할 | 사용 앱 | 주요 기능 |
|---|---|---|
| 원장 | 웹 | 구성원(강사·학부모·학생) 관리, 수강료·청구서, 납부 내역, 전체 공지 |
| 강사 | 웹 | 강의실·시간표, 출석 관리, AI 퀴즈 생성·검토, 성적 입력, 상담 |
| 학부모 | 모바일 | 자녀 출석·성적 조회, 학원비 조회·결제, 공지, 상담 |
| 학생 | 모바일 | 출석 체크(인증번호·QR·위치), 퀴즈 풀이, 성적·취약 개념 조회 |

서비스 운영자는 웹의 관리자 영역에서 학원 등록을 승인합니다.

> 현재 **재구축 진행 중**입니다. 기능 요구사항과 개발 순서는 [`docs/pm/requirements.md`](docs/pm/requirements.md), [`docs/pm/roadmap.md`](docs/pm/roadmap.md)를 참고하세요.

## 저장소 구조

pnpm workspace + Turborepo 모노레포입니다.

| 경로 | 패키지 | 설명 |
|---|---|---|
| `apps/api` | `@academy/api` | API 서버 — NestJS 12 (ESM) |
| `apps/web` | `@academy/web` | 원장·강사·운영자 웹 — React 19 + Vite |
| `apps/mobile-web` | `@academy/mobile-web` | 학부모·학생 화면 — React 19 + Vite, 앱의 웹뷰에 표시 |
| `apps/mobile` | `@academy/mobile` | 모바일 앱 셸 — Expo, 웹뷰 + 네이티브 기능(푸시·QR·위치·보안 저장) |
| `packages/shared` | `@academy/shared` | API 타입·도메인 상수 (api·web·mobile-web 공용) |
| `packages/bridge` | `@academy/bridge` | 모바일 웹 ↔ 앱 셸 메시지 타입 |
| `docs/` | — | 요구사항·로드맵·ERD 등 설계 문서 (역할별 폴더) |

- DB: MariaDB · 결제: 토스페이먼츠(테스트 모드) · 알림: 앱 푸시
- 언어: TypeScript ~6.0 (전 워크스페이스 고정)

## 시작하기

### 필요한 것

- Node.js 24 LTS 이상 (`.nvmrc`)
- pnpm — Node에 포함된 corepack으로 활성화
  ```bash
  sudo corepack enable pnpm   # 권한 문제로 실패하면 명령 앞에 corepack을 붙여 사용: corepack pnpm install
  ```
- 모바일 앱 실행 시: Expo 개발 환경(iOS 시뮬레이터 / Android 에뮬레이터 / 실기기)

### 설치와 실행

```bash
pnpm install
pnpm dev          # 전체 개발 서버
```

앱별로 실행하려면:

```bash
pnpm --filter @academy/api dev          # http://localhost:3000  (헬스 체크: GET /health)
pnpm --filter @academy/web dev          # http://localhost:5173
pnpm --filter @academy/mobile-web dev   # http://localhost:5174
pnpm --filter @academy/mobile dev       # Expo — mobile-web 개발 서버가 먼저 떠 있어야 합니다
```

### 환경 변수

각 앱의 `.env.example`을 복사해 `.env`를 만듭니다 (`.env`는 커밋하지 않습니다).

| 파일 | 내용 |
|---|---|
| `apps/api/.env.example` | `PORT`, `CORS_ORIGINS` |
| `apps/mobile/.env.example` | `EXPO_PUBLIC_WEB_URL` — 웹뷰로 띄울 mobile-web 주소. 실기기에서는 개발 PC의 LAN IP를 사용 |

## 개발 명령

```bash
pnpm build        # 전체 빌드 (공용 패키지 먼저)
pnpm typecheck    # 타입 검사
pnpm lint         # 린트
pnpm test         # 테스트
pnpm format       # Prettier 포맷
```

공용 패키지(`packages/*`)를 수정한 뒤 앱에 반영되지 않으면 `pnpm --filter @academy/shared build`로 다시 빌드합니다.

## 문서

| 문서 | 내용 |
|---|---|
| [`docs/pm/requirements.md`](docs/pm/requirements.md) | 기능 요구사항 (확정된 결정 사항) |
| [`docs/pm/roadmap.md`](docs/pm/roadmap.md) | 개발 단계(Phase 0~6)와 순서 |
| [`docs/dba/erd.md`](docs/dba/erd.md) | 데이터 모델(ERD) |
| `docs/<역할>/` | 역할별 설계 문서·조사 결과·작업 기록 (backend, dba, designer, frontend, qa, tester, research) |
| [`CLAUDE.md`](CLAUDE.md) | 개발 규칙·기술 주의사항·진행 방식 |

## 진행 방식

이 프로젝트는 PM과 역할별 AI 에이전트(디자이너·DBA·백엔드·프론트엔드·QA·테스터·리서처) 팀으로 진행합니다.
기능마다 **① 설계 승인 → ② 구현 계획 승인 → ③ 결과 승인**을 거치며, 승인된 설계에 있는 것만 구현합니다.
자세한 규칙은 [`CLAUDE.md`](CLAUDE.md)를 참고하세요.

## 레거시

이전 버전(Express·MongoDB 백엔드, React(JS) 웹, Flutter 앱)은 로컬의 `legacy/` 폴더에 참고용으로 보관하며 이 저장소에는 포함하지 않습니다.
