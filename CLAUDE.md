# CLAUDE.md

**아카데미 다이어리(Academy Diary)** — 구성원 100명 이하 소규모 학원을 위한 관리 서비스.
원장·강사·운영자는 **WEB**, 학부모·학생은 **모바일 앱**을 사용한다.

## 현재 상황 (중요)

- 프로젝트를 **재구축**한다. `legacy/`의 기존 코드는 **참고용**이며, 구조·API·스키마를 그대로 따를 필요가 없다.
- WEB·모바일 UI/UX는 **완전히 새로 설계**한다. 기존 화면 구성이나 컴포넌트를 근거로 제안하지 말 것.
- 기능 요구사항의 기준은 아래 문서다. 기능을 설계·구현하기 전에 반드시 확인하고, 결정이 바뀌면 이 문서를 갱신한다.

@docs/pm/requirements.md

데이터 모델(ERD)은 `docs/dba/erd.md` (v1.1 승인됨). 스키마·API를 설계할 때 함께 확인한다.

## 팀 운영 (에이전트 팀 체제)

이 프로젝트는 PM과 7개 하위 에이전트로 진행한다. 정의: `.claude/agents/*.md`.

| 에이전트 | 역할 | 수정 범위 | 문서 폴더 |
|---|---|---|---|
| **PM** (메인 세션) | 사용자와 대화하는 **유일한** 창구. 설계 점검, 작업 분배, 승인 관리, 커밋 | `docs/pm/`, 문서 상태 표기, `CLAUDE.md` | `docs/pm/` |
| `designer` | UI/UX 설계, 디자인 토큰, HTML 프로토타입 | `docs/designer/` | `docs/designer/` |
| `dba` | ERD, 스키마·마이그레이션, 로컬 MariaDB | `docs/dba/`, `apps/api/src/db/schema/**`, `apps/api/src/db/seed/**`, `apps/api/drizzle/**`, `apps/api/drizzle.config.ts`, 루트 `docker-compose*.yml` | `docs/dba/` |
| `backend` | **API 명세 설계** + NestJS 구현, ORM 등 기술 조사·추천 | `apps/api`, `packages/shared` | `docs/backend/` (`api/`, `decisions/`) |
| `frontend` | 웹 + 모바일 웹 + Expo 셸 구현 | `apps/web`, `apps/mobile-web`, `apps/mobile`, `packages/bridge`, `packages/ui`, `packages/app-core` | `docs/frontend/` |
| `qa` | 코드 검사 (설계 일치·권한·보안·품질). **코드 수정 안 함** | `docs/qa/` | `docs/qa/` (`reports/`) |
| `tester` | 실행 테스트 (edge case·잘못된 데이터). 테스트 코드만 작성 | 테스트 코드, `docs/tester/` | `docs/tester/` (`scenarios/`, `reports/`) |
| `research` | 외부 정보(기술·서비스·모델·가격·법규 등) 조사·비교·추천. **결정하지 않음** | `docs/research/` | `docs/research/` |

### 원칙
- **PM은 사용자 지시를 그대로 따르지 않는다.** 지시가 타당한지, 설계에 빠진 것이 없는지 점검해 질문한다.
- **임의 진행 금지.** PM은 무엇을 어떻게 진행할지 보고하고 사용자 승인을 받은 뒤에만 진행한다. 에이전트도 판단이 필요한 지점에서는 멈추고 질문을 PM에게 반환한다 (PM이 사용자에게 묻는다).
- **설계 먼저.** 프론트·백엔드는 문서 상단이 `문서 상태: 승인됨`인 설계만 구현한다. 설계에 없는 것은 구현하지 않는다.
- **에이전트 메모리**: 각 에이전트는 시작 시 `docs/<역할>/memory.md`를 읽고, 끝날 때 갱신한다 (현재 상태·결정 사항·미해결 질문·작업 로그). 메모리는 작업 기록일 뿐, 기준 문서는 승인된 설계 문서다.
- 에이전트는 서로 직접 대화하지 않는다. PM이 산출물 경로와 결정 사항을 프롬프트로 전달한다.

### 기능 단위 진행 흐름 (승인 3단계)
1. **설계** — designer(화면) · backend(API 명세) · dba(ERD 변경 시) → PM 점검 → **① 사용자 설계 승인** → PM이 문서 상태를 `승인됨 (날짜)`로 변경
2. **구현 계획** — PM이 담당·파일·순서 정리 → **② 사용자 계획 승인**
3. **구현 → 검증** — backend·frontend 구현 → qa 코드 검사 → tester 실행 테스트 → 문제 시 해당 개발자 수정 → 재검사 (**최대 3회**, 초과하거나 설계 변경이 필요하면 즉시 사용자 보고)
4. **결과 보고** — 구현 요약 + QA·테스트 보고서 + 사용자가 직접 할 실기기 테스트 시나리오 → **③ 사용자 결과 승인** → PM이 기능 브랜치에 커밋

### 기타 합의
- 조사 역할 분담: 외부 서비스·모델·가격·법규 비교는 **research**, ORM처럼 코드 구조에 들어가는 기술은 **backend·dba**(프론트 기술은 frontend). 모두 추천까지만 하고 사용자가 결정.
- ORM: **Drizzle 0.45.x 채택 확정 (2026-12-01, PoC 통과)** — `@nestjs/drizzle` 사용, `drizzle()`에 schema·mode를 넘기지 않음(db.query 타입 차단). 근거 `docs/backend/decisions/orm.md`, `docs/dba/changes/2026-11-30-orm-review.md`
  - `db.query`(관계형 쿼리 API) 사용 금지(MariaDB LATERAL 미지원), `drizzle-kit push/pull` 금지 → `generate` → DBA 검토 → `migrate`만
  - **마이그레이션은 DBA만, 항상 최신 main 위에서 생성** (Drizzle은 마지막 적용 시각 이후 것만 적용 → 늦게 병합된 마이그레이션은 조용히 건너뜀). 적용된 마이그레이션 파일 수정 금지, 롤백 없이 전진 전용(되돌리는 SQL은 변경 제안서에 기록, 적용 전 덤프)
  - 제약 이름 명시(`fk_`/`uq_`/`ix_`/`ck_`), 트랜잭션 READ COMMITTED + 1213·1020 오류 시 재시도, ENUM 값은 끝에 추가만
  - 시각: `DATETIME`은 UTC, `DATE`·`TIME`은 한국 시간. 로컬 DB: MariaDB 11.8 LTS, utf8mb4(`utf8mb4_uca1400_ai_ci`), 토큰류 `utf8mb4_bin`
  - 스키마는 **Phase별로 필요한 테이블만** 마이그레이션으로 추가 (Phase 0~1: user, academy, academy_member, family, guardian_consent, 인증 토큰, device_token, notification)
- 프론트 기술: **확정 (2026-12-01)** — TanStack Router, TanStack Query 5 + 자체 fetch 래퍼(axios 미사용), Zustand(UI 상태만), React Aria Components + CSS 변수·CSS Modules(shadcn 관례만 차용, Tailwind 미사용), Lucide, React Hook Form + Zod, Vitest 4.1.x + Testing Library + MSW, Playwright. 공용 UI는 `packages/ui`(tsc + CSS 복사). 근거 `docs/frontend/decisions/frontend-stack.md`
- Node.js: **24 LTS** (`.nvmrc` 24, engines `>=24.11`)
- 테스트 DB: Docker 로컬 MariaDB. 실기기 기능(푸시·QR·위치·결제 앱)은 tester가 시나리오를 쓰고 사용자가 직접 테스트.
- git: 기능별 브랜치, ③ 승인 후 PM이 커밋. 하위 에이전트는 commit·push하지 않는다.

## 모노레포 구조 (pnpm workspace + Turborepo)

| 경로 | 패키지명 | 역할 | 스택 |
|---|---|---|---|
| `apps/api` | `@academy/api` | API 서버 (:3000) | NestJS 12 (ESM), Vitest, oxlint |
| `apps/web` | `@academy/web` | 원장·강사·운영자 웹 (:5173) | React 19 + Vite + TS |
| `apps/mobile-web` | `@academy/mobile-web` | 학부모·학생 화면 (:5174, 웹뷰로 표시) | React 19 + Vite + TS |
| `apps/mobile` | `@academy/mobile` | 웹뷰 셸 + 네이티브 기능 | Expo SDK 58, react-native-webview |
| `packages/shared` | `@academy/shared` | 도메인 상수·API 타입·DTO (api/web/mobile-web 공용) | TS, `tsc` ESM 빌드 |
| `packages/bridge` | `@academy/bridge` | mobile-web ↔ 셸 메시지 타입 | TS, `tsc` ESM 빌드 |
| `packages/ui` | `@academy/ui` | 공용 UI(토큰 CSS·Pretendard·React Aria 기반 컴포넌트) | TS, `tsc` + CSS 복사 |
| `docs/` | — | 에이전트별 문서·메모리 (`docs/<역할>/`) | — |
| `legacy/` | — | 기존 레포 3개 (각자 독립 git, 루트 git에서 무시) | Express/MongoDB, React(JS), Flutter |

- DB: MariaDB 단일 / 알림: 앱 푸시만(Expo Push) / 결제: 토스페이먼츠 테스트 모드
- 레거시 스택(Express, MongoDB, Flutter, MUI 등)은 새 코드에 쓰지 않는다.

## 명령

```bash
pnpm install
pnpm dev                 # 전체 개발 서버 (turbo)
pnpm build | typecheck | lint | test
pnpm --filter @academy/api dev          # 특정 앱만
pnpm --filter @academy/api test:e2e
pnpm --filter @academy/mobile dev       # Expo (mobile-web 개발 서버가 떠 있어야 함)
```

- pnpm이 PATH에 없으면 `corepack pnpm ...`으로 실행한다. turbo는 `pnpm` 바이너리가 PATH에 있어야 동작하므로 `sudo corepack enable pnpm`을 한 번 실행해 두는 것을 권장한다.
- 환경변수 예시: `apps/api/.env.example`, `apps/mobile/.env.example` (`EXPO_PUBLIC_WEB_URL` — 실기기는 개발 PC의 LAN IP).

## 기술적 주의사항

- **TypeScript는 전 워크스페이스 `~6.0.3`으로 고정.** TS 7은 컴파일러 API가 없어 타입 선언 생성 등 도구가 깨진다. 새 패키지 추가 시에도 6을 쓴다.
- **ESM 전용.** NestJS 12와 `packages/*`는 ESM이다. api와 `packages/*`의 상대 import는 `.js` 확장자를 붙인다 (`./domain/role.js`). 예외: React 컴포넌트 패키지(`packages/ui`)와 Vite 앱의 `.tsx`는 `frontend-stack.md` 5.5.4 방식(확장자 `.tsx` 그대로)을 따른다. `__dirname` 대신 `import.meta.dirname`.
- `packages/*`는 `dist`로 빌드된 결과를 소비한다. turbo의 `dev`/`build`/`typecheck`는 `^build`에 의존하므로 공용 패키지를 먼저 빌드한다. 공용 타입을 바꾼 뒤 앱에서 반영이 안 되면 `pnpm --filter @academy/shared build`.
- `.npmrc`의 `node-linker=hoisted`는 React Native 호환을 위한 것이므로 유지한다.
- **Expo**: 패키지 추가는 `pnpm exec expo install <pkg>`로 SDK 호환 버전을 확인한 뒤(`spawn pnpm ENOENT`가 나면 출력된 `pnpm add ...`를 `corepack pnpm add`로 실행). Expo API는 SDK마다 바뀌므로 설치된 `node_modules`의 타입 정의나 버전별 문서를 확인하고 작성한다. RN의 `SafeAreaView`는 deprecated → `react-native-safe-area-context` 사용.
- **브리지**: mobile-web은 `apps/mobile-web/src/bridge/client.ts`의 `callShell({ type })`로 셸 기능(푸시 토큰, QR, 위치, 보안 저장, 외부 앱 열기)을 호출한다. 새 기능은 `packages/bridge`에 타입 추가 → 셸 `apps/mobile/src/bridge/handlers.ts`에 처리 추가 순서로 만든다. 셸 밖(일반 브라우저)에서는 `isInShell()`이 false.
- 결제 시 카드사·은행 앱 호출은 셸의 `onShouldStartLoadWithRequest`에서 처리한다 (Android `intent://` 처리는 결제 연동 때 구현 예정 — TODO 표시).
- 앱별 세부 가이드: `apps/api/AGENTS.md`(NestJS 12), `apps/mobile/AGENTS.md`(Expo).

## 레거시에서 참고할 만한 것 (`legacy/`)

- `AcademyDiary_BE`: 인증 흐름(JWT access 1h / refresh 7d, payload `{ user_id, role, academy_id }`), AI 퀴즈 프롬프트(`quizController.js`, Gemini).
- `AcademyDiary_WEB`: axios 인터셉터의 토큰 재발급 흐름.
- 레거시 한계(재구축에서 해소): 단일 학원 소속, 출석 BE 미구현, PG 결제 없음, 퀴즈 개념 분류 없음.

## 작업 규칙

- 역할 값: `CHIEF`(원장), `TEACHER`(강사), `PARENT`(학부모), `STUDENT`(학생), 전역 `ADMIN`(운영자). 상수는 `@academy/shared`의 `MemberRole`/`SystemRole`을 쓴다. `director` 같은 별칭은 쓰지 않는다.
- 한 기능은 api ↔ web/mobile-web ↔ shared 타입을 함께 고려해 설계한다.
- 기능 변경을 마치기 전에 `pnpm typecheck && pnpm lint && pnpm test`를 통과시킨다.
- 주석·커밋 메시지·문서는 한국어로 작성한다.
