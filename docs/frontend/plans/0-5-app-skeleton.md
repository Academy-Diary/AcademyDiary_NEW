# 0-5 앱 골격 구현 계획

> 문서 상태: 승인됨 (2026-12-02) · 담당: frontend · 작성: 2026-12-02 (② 계획 승인 2026-12-02 — 결정은 9.1)
> 기준(모두 승인됨): `docs/frontend/decisions/frontend-stack.md`(11장 미결·0-5 할 일), `docs/backend/api/00-common.md`(17.1), `docs/dba/changes/2026-12-01-phase1-initial-schema.md`(12.2), `docs/designer/design-system.md`, `docs/designer/screens/00-layout.md`, `docs/designer/prototypes/00-foundation/*`, `docs/pm/roadmap.md`(0-5 행), `CLAUDE.md`
> 범위: 계획 문서. 코드·`package.json`·설치는 PM의 구현 지시 후에 바꾼다.
> 구현 시작: backend B1(shared 공통 타입·catalog) 이후 PM 지시로 PR A부터.
> 표기: ✅ 계획 확정안 · ❓ 사용자 결정 항목(9장 — 모두 결정됨, 9.1) · 🔎 구현 중 실측 · 📌 다른 역할에 필요한 것(10장)

---

## 0. 요약

| # | 내용 |
|---|---|
| 1 | 0-5는 **기능 화면 없이** "앱이 뜨고, 세션 상태에 따라 올바른 틀·상태 화면이 나오고, API 호출 규칙(재발급 단일화·에러 분기)이 테스트로 보장되는" 골격까지 만든다. 실제 기능 화면(로그인·가입·구성원 등)은 Phase 1 |
| 2 | 실제 API가 아직 없으므로(인증은 1-1) **MSW로 00-common 계약(7.3·7.6·5장)을 흉내 내** 개발·테스트한다. 실제 API 연결 확인은 1-1 |
| 3 | 패키지: `packages/ui`(토큰·글꼴·기초 컴포넌트) + `packages/app-core`(Q5 결정)(web·mobile-web 공용 HTTP·세션·쿼리 설정) |
| 4 | 작업은 **PR 3개**: A 기반(워크스페이스·ui·테스트 설정) → B 웹 골격(+app-core) → C 모바일 골격(+브리지·셸) |
| 5 | 선행 조건: backend가 `packages/shared`에 공통 타입(에러 코드·세션 상태 등)을 먼저 넣어야 B가 시작 가능(10.1) |
| 6 | 발견한 위험: **hoisted 설치에서 React 사본이 여러 개**(Expo 고정 19.3.0 vs 웹 19.3.1) → 라이브러리를 추가하면 훅 오류 위험. → **Q4 결정: web·mobile-web도 react·react-dom 19.3.0 정확 고정(catalog)**(8.3) |

---

## 1. 범위 — 만드는 것 / 안 만드는 것

### 1.1 만드는 것 ✅

| 영역 | 0-5에서 만드는 것 | 근거 |
|---|---|---|
| **packages/ui** | 토큰 CSS(원시·의미 색, 간격, 반경, 그림자, z-index, 모션) + 제품별 덮어쓰기(웹/모바일 타이포·컴포넌트 크기), 기본 CSS(글꼴·`keep-all`·`tabular-nums`·focus-visible·`prefers-reduced-motion`), Pretendard 400·600·700(자체 호스팅, OFL 전문 포함) | design-system 3~5장, 4.1, 8장 |
| | 기초 컴포넌트(골격에 실제로 쓰는 것만): `Button`(5변형·3크기·loading·disabled), `IconButton`(aria-label 필수 + 툴팁), `Spinner`, `Skeleton` + 300ms 지연 훅, `StateScreen`(L-S* 공통 모양), `Banner`, `Toast`(직접 구현, 동시 1개·4/6초·hover 정지·`role="status"`), `Badge`/`Tag`(역할·상태 태그), `Avatar`, RAC 래퍼 `Menu`·`Popover`·`Tooltip`·`Sheet`(모바일 학원 전환) | design-system 7.1·7.7·7.11~7.14·7.17, frontend-stack Q7 |
| **app-core** (Q5) | HTTP 래퍼, `ApiError`/`NetworkError`, access 토큰 메모리 보관, **401 재발급 단일화 + Web Locks**, 409 `AUTH_REFRESH_CONCURRENT` 1회 재시도, 403 학원 상태 코드 → 세션 재조회, 세션 쿼리, QueryClient 기본값, 쿼리 키 팩토리(`['academy', academyId, …]`), 온라인 상태(L-S7), KST 날짜 포맷 함수, MSW 핸들러·픽스처 | 00-common 4~7장·9·10장·17.1 |
| **apps/web** | TanStack Router(파일 기반) + 루트 컨텍스트 `{ queryClient, auth }`, 앱 시작 흐름(재발급 → 세션), `session.state` 분기(L-S5·L-S6·L-S9 전체 화면, L-S5d), L-W1 골격(사이드 내비 240 + 헤더 64 + 콘텐츠), **역할별 메뉴**(원장·강사, 2.2 표 그대로) + 권한 없는 메뉴 숨김 + URL 직접 진입 시 L-S4, L-W3 운영자 골격(`/admin`, "운영자 모드" 띠), 반응형 2.4(레일 72·서랍·1024~1279 접기 기억), 학원 전환 버튼·드롭다운 **표시**(L-W2), 내 계정 메뉴 **표시**, L-S1·L-S3a·L-S3b·L-S4·L-S7·L-S8 | 00-layout 2장·4장 |
| **apps/mobile-web** | 같은 라우터·시작 흐름·상태 분기, L-M1 상단 바(학원 전환 버튼·알림·내 정보 아이콘), L-M2 하위 화면 상단 바(뒤로가기·제목, 탭 바 숨김 알림), L-M3 학원 전환 바텀시트 **표시**, 셸 밖 **대체 탭 바**(학부모·학생 각 5개), 안전 영역 CSS, 토스트 위치 규칙 | 00-layout 3장·4장 |
| **packages/bridge + apps/mobile** (Q6) | 탭 바 상태 메시지·탭 선택 이벤트(5장), 셸 **네이티브 탭 바**, 웹을 못 불러올 때 셸 네이티브 오류 화면(L-S7 문구), `app.resumed` 이벤트 실제 발송, 브리지 **출처 검사**(보안, 5.4) | 00-layout 3.5·4장 마지막 항목 |
| **테스트** | Vitest 4.1 + jsdom + Testing Library + MSW(web·mobile-web·ui·app-core), Playwright 앱별 스모크 1개 | frontend-stack 7장 |
| **문서·정리** | README 실기기 실행 절차, frontend-stack 11.2 Q6 확정 표기, 8장 정리 항목 | frontend-stack 11.3 |

### 1.2 안 만드는 것 (해당 Phase에서)

| 항목 | 언제 | 0-5에서의 처리 |
|---|---|---|
| 로그인 화면·로그아웃·학원 전환 **실행**(switch-academy 호출)·비밀번호 변경 | 1-1 | 로그인 경로는 자리만, 전환·로그아웃 버튼은 Q3 방식으로 |
| 웹 헤더 알림 목록·모바일 알림함 내용, 안 읽은 점 | 1-2 | 아이콘 버튼 자리 Q3 |
| L-S5d [시작하기] 확인 기록, L-S6a [정보 수정해 재신청] 폼 | 1-3 | 화면·문구는 0-5, 버튼 동작은 1-3 |
| [가족 코드로 학원 추가](L-S9 모바일·L-M3), 학부모 자녀 선택 칩 | 1-4 | 버튼 자리 Q3, 칩은 자녀 데이터가 생기는 1-4 이후 |
| [학원 키로 합류 신청](L-S9 웹·L-W2) | 1-5 | Q3 |
| 내 정보 화면 내용(3.6) | 1-6 | 하위 화면 틀(L-M2)만 |
| 폼 라이브러리(React Hook Form·`@hookform/resolvers`), 날짜 입력(`@internationalized/date`) | 1-1·1-4 | 설치하지 않음 |
| 당겨서 새로고침(7.16 🔧), 웹뷰 OS 글자 크기 반영(8장 🔧) | 첫 모바일 목록(1-2) 때 | 제안만(11장) |
| Android `intent://` 결제 앱 호출 | 5-3 | 기존 TODO 유지 |

---

## 2. 설치할 패키지

### 2.1 확인 방법
- `npm view <패키지> version engines peerDependencies`(2026-12-02 조회), 로컬 Node **24.23.0**, pnpm 10.34.9.
- 저장소 설치본: react 19.3.0(루트, Expo 고정)·19.3.1(apps/web·mobile-web 안), react-dom 19.3.1, vite 8.4.0, @vitejs/plugin-react 6.3.0, oxlint 1.96.0, vitest 4.1.12(api), expo 58.1.0. Expo `bundledNativeModules.json`: react·react-dom **19.3.0**, react-native-svg **15.16.0**.

### 2.2 목록

| 패키지 | 버전(지정) | 설치 위치 | engines / peer 확인 | 0-5 용도 |
|---|---|---|---|---|
| `@tanstack/react-router` | **1.170.46 (정확히 고정)** | web, mobile-web | node `>=20.19`, peer react `>=18` | 라우팅 |
| `@tanstack/router-plugin` | **1.170.0 (고정)** | web, mobile-web (dev) | node `^20.19 \|\| >=22.12`, peer vite `>=6`, react-router `^1.170.46`. 둘 다 `router-core 1.171.39` 사용(일치) | 파일 기반 경로·코드 분할 |
| `@tanstack/react-query` | ^5.108.4 | web, mobile-web, app-core | peer react `^18 \|\| ^19` | 서버 데이터 |
| `zustand` | ^5.1.0 | web, mobile-web | node `>=12.20` | 내비 접힘 기억·토스트 큐·탭별 마지막 경로 |
| `zod` | **4.6.7** (catalog — 00-common Q7) | web, mobile-web (+ shared는 backend가) | — | 세션 응답 방어 파싱, 검색 파라미터 검증 |
| `react-aria-components` | ^1.22.1 | ui | peer react·react-dom `^19.0.0-rc.1` 포함 | Menu·Popover·Tooltip·Sheet·Button |
| `@react-aria/optimize-locales-plugin` | ^2.1.0 | web, mobile-web (dev) | — | ko-KR 외 로캘 문자열 제거 |
| `lucide-react` | ^1.85.0 | ui, web, mobile-web | peer react `^19` 포함 | 아이콘 |
| `pretendard` | 1.3.9 | ui | OFL-1.1, 압축 해제 약 98MB(설치 공간만, 번들은 사용 굵기·글자 조각만) | 글꼴(`Pretendard-{Regular,SemiBold,Bold}.css` = 굵기별 dynamic subset 92조각, `font-display: swap`) |
| `vitest` | **~4.1.12** (api와 같음, Q3) | web, mobile-web, ui, app-core (dev) | node `^20 \|\| ^22 \|\| >=24`, peer vite `^8` 포함, jsdom `*` | 단위·컴포넌트 테스트 |
| `jsdom` | **29.1.1** (catalog) | 위와 같음 (dev) | node `^20.19 \|\| ^22.13 \|\| >=24.0.0` — 루트 `>=24.11` 충족(Q2 결정. 31.x는 `^24.15.0`이라 쓰지 않음, PoC 5.5와 같은 버전) | 테스트 DOM |
| `@testing-library/react` | ^16.3.3 | (dev) | peer react 19, `@testing-library/dom ^10` | |
| `@testing-library/dom` | ^10.4.2 | (dev) | — | RTL peer |
| `@testing-library/user-event` | ^14.6.13 | (dev) | — | |
| `@testing-library/jest-dom` | **^7.0.1** | (dev) | **8.0.0은 peer `vitest >=5 <6`이라 사용 불가**. 7.0.1은 peer `vitest >=0.32` | `toBeInTheDocument` 등 |
| `msw` | ^3.0.8 | web, mobile-web, app-core (dev) | node `>=22.12`, peer typescript `>=5.9` | API 모킹(테스트 + 개발 서버 Q7) |
| `@playwright/test` | ^1.65.2 | web, mobile-web (dev) | node `>=20` | E2E 스모크. 브라우저는 `playwright install chromium webkit`(사용자 PC에 약 수백 MB) |
| (셸) `lucide-react-native` | `expo install` 결과 따름 (현재 1.85.0) | mobile | peer `react-native-svg ^12~^15` | 네이티브 탭 바 아이콘(웹과 같은 Lucide) |
| (셸) `react-native-svg` | `expo install` 결과 따름 (SDK 58 = 15.16.0) | mobile | Expo Go 포함 모듈 | lucide-react-native 의존 |

- **설치하지 않는 것**: React Hook Form·`@hookform/resolvers`(첫 폼인 1-1), `@internationalized/date`(1-4 생년월일), 라우터·쿼리 devtools(필요해지면 제안), stylelint(토큰 검사는 의존성 없는 스크립트로 — 11장 제안), axios·ky(결정대로 자체 fetch).
- **TypeScript는 6 유지**: npm `latest`가 7.0.2로 바뀌었다(2026-12-01). catalog·각 `package.json`은 `~6.0.3` 그대로 두고, 설치 명령에 버전을 명시해 7이 끼어들지 않게 한다.
- packages/ui 빌드의 CSS 복사는 의존성 없이 Node `fs.cp` 스크립트로 한다(Q4 결정 "tsc + CSS 복사").

### 2.3 pnpm catalog ✅ (Q7에서 zod는 이미 결정)
- 규칙 제안: **두 개 이상의 워크스페이스가 같이 쓰는 외부 패키지는 `pnpm-workspace.yaml`의 `catalog:`에 버전을 한 번만 적는다.** 앱 `package.json`에는 `"catalog:"`.
  - 대상: `zod`, **`react`·`react-dom` = `19.3.0` 정확 고정**(Q4 — Expo SDK를 올릴 때 함께 올림)·`@types/react`·`@types/react-dom`, `typescript`, `vite`, `@vitejs/plugin-react`, `vitest`, `jsdom`, Testing Library 4종, `msw`, `@playwright/test`, `@tanstack/*`, `zustand`, `lucide-react`, `oxlint`, `@types/node`.
  - **제외**: `apps/mobile`(Expo). `expo install`·`expo-doctor`가 `package.json`의 버전 문자열을 직접 읽으므로 셸은 지금처럼 Expo가 정한 버전을 쓴다.
  - `apps/api`가 vitest 등을 catalog로 옮길지는 backend 판단(이번 계획에서 api 파일은 건드리지 않음).
- `pnpm-workspace.yaml`의 `catalog:`는 **backend가 B1에서 먼저 만든다**(zod). frontend는 A 단계에서 **항목만 추가**한다. 루트 파일이라 PM 승인 범위(7장 표).

---

## 3. 파일·폴더 구조

```
pnpm-workspace.yaml          # catalog 추가 (루트 — 승인 필요)
package.json                 # 변경 없음 (Q2: engines >=24.11 유지)
turbo.json                   # test:e2e 작업 추가 (캐시 없음, ^build 의존) — 구현 기록(2026-12-03): PR B에서는 추가하지 않음, backend B5 소관(PM 결정). web은 패키지 스크립트 `test:e2e`만 있음
.prettierignore              # routeTree.gen.ts, mockServiceWorker.js 추가

packages/ui/                 # @academy/ui (frontend 소유, Q4)
  package.json               # exports: ".", "./tokens.css", "./tokens-web.css", "./tokens-mobile.css", "./base.css", "./fonts.css"
  scripts/build.mjs          # tsc -p 후 src/**/*.css → dist 복사 (--watch 지원)
  src/
    styles/tokens.css        # 원시·의미 색, space, radius, shadow, z, duration·ease (design-system 3·5장)
    styles/tokens-web.css    # 웹 타이포(4.2)·컴포넌트 크기(7.1 등)
    styles/tokens-mobile.css # 모바일 타이포·컴포넌트 크기
    styles/base.css          # 글꼴 스택, keep-all, tabular-nums 유틸, focus-visible, reduced-motion, rem 기준
    styles/fonts.css         # Pretendard 400·600·700 (npm pretendard의 굵기별 CSS import)
    breakpoints.ts           # bp 값 상수 (CSS 변수는 미디어쿼리에 못 씀 → TS 상수 + CSS 주석)
    components/Button/{Button.tsx, Button.module.css, Button.test.tsx}
    components/{IconButton,Spinner,Skeleton,StateScreen,Banner,Toast,Badge,Tag,Avatar,Menu,Popover,Tooltip,Sheet}/...
    hooks/useDelayedPending.ts   # 300ms 규칙 (7.14)
    index.ts
  LICENSE-Pretendard.txt     # OFL 1.1 전문 (dist에도 복사)

packages/app-core/           # Q5 — @academy/app-core (frontend 소유)
  src/
    http/{client.ts, errors.ts, refresh.ts, web-locks.ts}
    auth/{token-store.ts, session.ts, transport.ts}   # transport: COOKIE(웹·셸 밖) / BODY(셸 — secureStore 어댑터 주입)
    query/{query-client.ts, keys.ts, online.ts}
    format/datetime.ts       # Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul' }) — `2026. 12. 3.`, `오후 3:05`, 상대 시각
    mocks/{handlers.ts, fixtures/session.ts, scenarios.ts}   # 하위 경로 export "./mocks" (개발·테스트 전용)

apps/web/src/
  main.tsx  router.tsx  routeTree.gen.ts(생성, lint·format 제외)
  routes/
    __root.tsx                      # Provider(Query·I18n), 오프라인 배너, 토스트 호스트, 에러·404 경계
    login.tsx                       # 자리(1-1) + L-S8 배너(?reason=expired)
    status.tsx                      # 전체 화면 상태 L-S5a/b·L-S6a/b/c·L-S9·L-S5d (session.state로 선택)
    _app.tsx                        # beforeLoad: 세션 확인 → READY 아니면 /status, 사이드 내비 레이아웃
    _app/index.tsx                  # 역할별 첫 화면으로 redirect (원장=구성원, 강사=출석)
    _app/{members, all-classrooms, checkins, attendance, classrooms, quizzes, grades, bills, payments, fees, notices, consultations, settings, account/...}.tsx   # Q3 자리
    admin.tsx                       # 운영자 레이아웃("운영자 모드" 띠), beforeLoad: systemRole=ADMIN 아니면 L-S4
    admin/{index, academies, notifications}.tsx
  layout/{SideNav, Header, AcademySwitcher, AccountMenu, NavRail, NavDrawer}.tsx + .module.css
  nav/menu-config.ts                # 2.2 표 → { role, group, label, to, icon } (권한 없는 메뉴 숨김의 단일 기준)
  states/{StatusScreens.tsx, ForbiddenState.tsx, NotFoundState.tsx, ErrorState.tsx}
  stores/ui-store.ts                # Zustand: 내비 접힘(persist), 서랍 열림
  test/{setup.ts, render.tsx}       # jest-dom, MSW server, IntersectionObserver·matchMedia 스텁
  e2e/smoke.spec.ts   playwright.config.ts   vitest.config.ts

apps/mobile-web/src/
  (web과 같은 라우터 구조, 경로는 3.2 탭 기준)
  routes/_app/{attendance, grades, bills, quizzes, notices, consultations}.tsx, notifications.tsx, me.tsx
  layout/{TopBar, SubTopBar, FallbackTabBar, AcademySheet}.tsx
  nav/tabs-config.ts                # 3.2 표 (학부모·학생 각 5개) — 셸 탭 바와 대체 탭 바의 단일 기준
  bridge/{client.ts(기존 + 시간 초과), tab-sync.ts}

packages/bridge/src/index.ts        # 5장 메시지 추가
apps/mobile/
  App.tsx                           # 탭 바·오류 화면·AppState 연결
  src/components/{NativeTabBar.tsx, WebLoadError.tsx}
  src/bridge/handlers.ts            # tabBar.set 처리, 출처 검사
```

- 경로 이름(`/members`, `/all-classrooms` …)은 frontend가 정한 임시 이름이다. 기능 설계에서 바꿀 수 있다. 원장 "내 수업" 그룹과 강사 메뉴는 **같은 경로·같은 화면**(00-layout 2.2 규칙 2).
- `status`를 URL 하나로 둔 이유: 학원 단위로 막힌 상태에서 하위 경로의 loader(학원 데이터 요청)가 돌지 않게 하려고 `_app`의 `beforeLoad`에서 먼저 돌려보낸다. `/status`에 READY 세션으로 들어오면 첫 화면으로 돌려보낸다.

---

## 4. 핵심 동작 설계 (00-common 17.1 대응)

| 17.1 항목 | 구현 |
|---|---|
| 1 HTTP 래퍼 | `request(method, path, { body, query, signal })`. 기본 경로 `/api/v1`(Q1 프록시 → 상대 경로). `Authorization: Bearer`(메모리 토큰). `/auth/*`만 `credentials: 'include'`. 시간 초과 `AbortSignal.any([signal, AbortSignal.timeout(15s)])` **(2026-12-15 변경: WebKit B-3 → AbortController + 타이머, `request-signal.ts`)**. 성공 본문이 JSON이 아니거나 비어 있으면 `ApiError(INTERNAL_ERROR)`로 바꿔 화면이 깨지지 않게 한다 |
| 에러 객체 | `ApiError { status, code, message, requestId, fieldErrors }` — 본문이 5.1 형식이 아니면(HTML·빈 본문·필드 누락) 상태 코드로 기본 code를 채운다(5xx→`INTERNAL_ERROR`, 404→`NOT_FOUND` …). `NetworkError`(L-S7), `TimeoutError`(L-S3a). 모르는 `code`는 서버 `message` 표시 |
| 2 401 처리 | `/auth/login·refresh·logout` 제외. 재발급 Promise 하나를 공유(동시 401 여러 개 → 재발급 1번) → 원요청 **1회만** 재시도 → 재발급 401이면 토큰 삭제 + `queryClient.clear()` + `/login?reason=expired`(L-S8). 재발급 본문에 **현재 `activeAcademy.academyId`**. 409 `AUTH_REFRESH_CONCURRENT`면 300ms 뒤 1회 재시도 |
| Web Locks | 재발급을 `navigator.locks.request('auth-refresh', …)` 안에서 실행(탭 간 직렬화). `navigator.locks`가 없으면 탭 안 단일화만. 🔎 iOS WKWebView(Safari 15.4+)·Android WebView에서 존재 여부 실측 — 셸은 웹뷰 1개라 없어도 문제 없음 |
| 3 앱 시작 | 메모리 토큰 없음 → `POST /auth/refresh`(웹 = 쿠키, 셸 = `secureStore.get('auth.refreshToken')` 값) → 성공 시 `GET /auth/session` → 라우터 시작. 실패 시 `/login` (L-S8 배너 여부는 📌 10.2-①) **구현 기록(2026-12-03, PR B 리뷰 1회차)**: 시작 재발급 403(CSRF 거부 등, design-system 7.15.2)도 `/login`(배너 없음). 사용 중 배경 재발급 403은 `RefreshRejectedError`로 L-S4에 보내지 않고 L-S3a로 둔다 — "콘텐츠 영역 맨 위 배너"는 **1-1로 넘김(PM 결정)** |
| 4 셸 refresh | 셸 안이면 `refreshTransport: 'BODY'`, 응답의 `refreshToken`을 **즉시** `secureStore.set`. 로그아웃 시 `secureStore.delete`(1-1) |
| 5 세션 상태 | 전체 화면은 `session.state`만 본다. 토큰 decode 금지. 403 `ACADEMY_*`·`MEMBERSHIP_*`·`CONSENT_PENDING` → `['session']` 무효화 → 라우터 무효화 → `/status`. 세션 응답은 shared Zod 스키마로 `safeParse`, 실패 시 L-S3a |
| 6 시간대 | 표시 포맷은 전부 `timeZone: 'Asia/Seoul'` 명시 함수만 사용(app-core `format`). 요청 시점은 `toISOString()` |
| 7 페이지네이션 | 오프셋·커서 응답 타입은 shared. 0-5에는 실제 목록이 없으므로 `useInfiniteQuery` 헬퍼 시그니처만 두고 1-2(알림)에서 사용 |
| 8 프록시 | Q1 결정: Vite 프록시 사용(`/api` → `localhost:3000`, `changeOrigin: false`) |
| Query 기본값 | `retry`: 5xx·시간 초과인 **GET만 1회**, 4xx 없음. `refetchOnWindowFocus` 켬, 셸 `app.resumed` → `focusManager`. `onlineManager`를 L-S7 배너와 연결(복귀 시 "다시 연결됐어요" 2초) |
| 학원 경계 | 학원 데이터 키는 반드시 `keys.academy(academyId)…`로 시작. 학원 전환·로그아웃 시 `queryClient.clear()`(frontend-stack 3.3) |
| 300ms 규칙 | 라우터 `defaultPendingMs: 300` + `defaultPendingMinMs`, 섹션 스켈레톤은 `useDelayedPending` |
| L-S4 | 메뉴 설정(`menu-config.ts`)의 역할 목록으로 경로 `beforeLoad`에서 검사 → 리다이렉트하지 않고 콘텐츠 영역에 L-S4. 서버 403 `FORBIDDEN`도 같은 컴포넌트 |
| 운영자 | `session.user.systemRole === 'ADMIN'`이고 `state = NO_ACADEMY`면 `/admin`으로. 학원 소속도 있는 운영자는 내 계정 메뉴의 "운영자 영역"/"학원 화면으로" 이동(2.5) |

---

## 5. 브리지 메시지 설계 (Q6 결정 — PR C에서 구현)

frontend-stack 2.3 "브리지 메시지 설계는 0-5 계획에서 별도 제안"에 대한 제안이다. 사용자에게 보이는 동작은 00-layout 3.2·3.3·3.5·L-M2를 따른다.

### 5.1 웹 → 셸
| type | 내용 | 언제 |
|---|---|---|
| `tabBar.set` | `{ state: { visible: boolean, tabs: { key: TabKey, label: string, icon: TabIcon }[], selectedKey: TabKey \| null, badges: Partial<Record<TabKey, number \| 'dot'>> } }` — **전체 상태를 매번 통째로** 보냄(멱등) | 로그인·학원 전환(역할 변경)·경로 변경(탭 화면 ↔ 하위 화면)·배지 변경·전체 화면 상태 진입(`visible: false`) |

- 전체 상태를 통째로 보내는 이유: 메시지 순서가 꼬이거나 웹이 새로고침돼도 마지막 메시지 하나로 셸 탭 바가 맞춰진다(부분 메시지 여러 개보다 단순·안전).
- `TabKey`/`TabIcon`은 bridge 패키지의 문자열 유니언(`'attendance' | 'grades' | 'bills' | 'quizzes' | 'notices' | 'consultations'`). 아이콘 그림은 셸이 키로 매핑(📌 designer 아이콘 지정 10.2-③).

### 5.2 셸 → 웹 (이벤트)
| event | 내용 | 웹 동작 |
|---|---|---|
| `tab.pressed` | `{ key, reselected: boolean }` | 다른 탭: 그 탭의 마지막 화면으로 이동(📌 10.2-②) / 같은 탭 다시 누름: 탭 첫 화면·맨 위(3.2) |
| `app.resumed` (기존 타입, 발송은 신규) | — | 쿼리 재조회(`focusManager`) |
| `push.opened` (기존) | — | 1-2에서 경로 이동 연결 |

### 5.3 셸 변경
- 네이티브 탭 바: RN `View`·`Pressable` + `lucide-react-native`로 직접 그린다(높이 56 + 하단 안전 영역, 선택 brand-600·비선택 neutral-600, 배지). Expo Router의 탭은 쓰지 않는다(웹뷰 1개 구조와 맞지 않음).
- 안전 영역: **셸이 처리**(00-layout 3.4 🔧 "한쪽만"). 상단은 기존 `SafeAreaView`(흰 배경), 하단은 탭 바가 보이면 탭 바가, 숨기면 셸이 inset만큼 흰 여백. 웹은 항상 `env(safe-area-inset-*)`를 쓰되 셸 안에서는 값이 0이 되고, 셸 밖 브라우저에서만 실제 값이 적용된다 → 웹 코드 분기 불필요.
- 웹 로드 실패: `WebView`의 `onError`/`onHttpError`(5xx) → 네이티브 오류 화면(L-S7 전체 화면 문구 "인터넷에 연결되어 있지 않아요" / "Wi-Fi나 모바일 데이터를 확인한 뒤 다시 시도해 주세요." + [다시 시도]). 탭 바는 남긴다(3.5).
- 탭 바 색은 토큰 값을 셸 상수로 복사(5개 안팎, design-system 3장 주석 링크). RN은 CSS 변수를 못 읽는다.

### 5.4 보안 보강 (설계 변경 아님 — 1-1 전에 필요) ✅
- 현재 셸은 `originWhitelist={['*']}`이고 `onMessage`가 **어느 페이지에서 온 메시지인지 확인하지 않는다.** 1-1부터 `secureStore`에 refresh 토큰을 넣으므로, 웹뷰 안에서 열리는 외부 페이지(5-3 토스 결제창 등)가 `secureStore.get`을 호출할 수 있게 된다.
- 조치: `e.nativeEvent.url`의 출처가 `EXPO_PUBLIC_WEB_URL`의 출처와 같을 때만 처리하고, 셸 → 웹 주입도 현재 페이지가 우리 출처일 때만 한다.
- 웹 `callShell`에 시간 초과(예: QR·위치 제외 10초)를 넣어 셸이 응답하지 않을 때 Promise가 영원히 남지 않게 한다.

---

## 6. 작업 순서·PR 나누기

✅ **PR 3개**(각각 기능 브랜치 → qa → tester → ③). 한 PR이 너무 크면 리뷰·재검사 3회 한도를 넘기기 쉬워서 나눈다.

| 단계 | PR | 작업 | 검증 |
|---|---|---|---|
| 0 | (backend) | 📌 shared 공통 타입(10.1) — B 3단계 전까지 | backend 테스트 |
| 1 | A | 워크스페이스: catalog 항목 추가(B1이 만든 catalog에), React 19.3.0 정확 고정(Q4), `.prettierignore`, turbo `test:e2e`, web·mobile-web `test` 스크립트 | `pnpm install` 경고 목록 비교(전/후), `pnpm why react react-dom zod`로 사본 수 확인, `pnpm typecheck && pnpm lint && pnpm test` |
| 2 | A | packages/ui: 토큰·글꼴·base CSS, 기초 컴포넌트, 빌드 스크립트, 테스트 | ui 테스트(버튼 변형·loading `aria-busy`·Toast `role=status`·Sheet 포커스), 빌드 후 web에서 토큰 CSS import 확인, 카탈로그(`design-system.html`) 버튼 계산 스타일 비교(PoC 5.5와 같은 64값 — Playwright) |
| 3 | B | app-core: HTTP·에러·재발급 단일화·세션·쿼리 기본값·날짜 포맷·MSW 픽스처 | 단위 테스트(8.1 목록) |
| 4 | B | apps/web: 라우터·시작 흐름·`/status`·레이아웃·역할 메뉴·반응형·상태 화면·Vite 프록시·MSW 개발 모드 | 컴포넌트 테스트, Playwright 스모크(1280·768·360 폭), `pnpm --filter @academy/web dev` → 시나리오별 화면 확인, `vite build` 크기 기록 |
| 5 | C | apps/mobile-web: 라우터·L-M1/L-M2/L-M3·대체 탭 바·안전 영역·토스트 위치 | 컴포넌트 테스트, Playwright 스모크(390 폭, chromium·webkit), 첫 로딩 JS gzip 크기 기록 |
| 6 | C | bridge·셸: 5장 메시지, 네이티브 탭 바, 오류 화면, `app.resumed`, 출처 검사, `callShell` 시간 초과 | bridge·셸 typecheck, mobile-web 탭 동기화 테스트(가짜 `ReactNativeWebView`), `npx expo-doctor`, **사용자 실기기**: tester 시나리오(탭 전환·하위 화면 탭 숨김·전체 상태 탭 숨김·오류 화면·RAC Sheet 스와이프 닫기·Web Locks 존재) |
| 7 | C | 문서: README 실기기 절차, frontend-stack 11.2 Q6 확정 표기, memory | — |

- **구현 기록(2026-12-03) — PR C 나누기**: 범위(5~7단계)는 그대로이고 PR만 나눈다.
  - 1-1 계획 9.2 Q2(사용자 승인): 1,000줄 규칙으로 C를 C1(mobile-web 라우터·시작·상태)·C2(레이아웃·대체 탭 바)·C3(브리지·셸) 3개로 나눔.
  - C1을 다시 4개로 나눔(사용자 결정, 2026-12-03 — C1 전체 실측이 생성물 제외 1,889줄로 1,000줄을 넘음): **C1-1** app-core 모바일 판정·MSW 픽스처 → **C1-2** mobile-web 기반·시작 흐름·공통 오류 화면 → **C1-3** 탭 경로·탭 권한(L-S4) → **C1-4** 전체 화면 상태(`/status`)·Playwright. 각 단계가 단독으로 typecheck·lint·test를 통과해야 하며, 중간 단계의 임시 처리는 각 PR 보고서에 적는다.
  - C1-2 경계 조정(사용자 결정 안 G, 2026-12-03 — C1-2 실측 1,326줄): **공통 오류 화면**(L-S3a·L-S3b·L-S4 화면·L-S7 전체 화면·오프라인 배너)과 그 테스트, 재발급 보강 콜백 회귀 테스트를 **C1-3으로** 옮긴다(C1-3 = 공통 오류 화면 + 탭 경로·L-S4). C1-2 임시 처리: 경로 오류는 TanStack Router 기본 오류 화면, 첫 탭(출석) 경로 1개만, `/status`는 L-D1 자리 화면 한 개(C1-4에서 교체).
  - C1-3 구현(2026-12-04): 공통 오류 화면(L-S3a·L-S3b·L-S4·L-S7 전체 화면·오프라인 배너)을 루트·`_app`·`/status`(전체 화면)와 탭 경로(콘텐츠 영역, 라우터 기본값)에 연결 — C1-2의 TanStack 기본 오류 화면 임시 처리 해소. 나머지 탭 경로 5개 + 탭 권한 검사(`tabGuard`, L-S4 — 리다이렉트하지 않음), 재발급 보강 콜백 회귀 테스트. 남은 임시 처리: `/status` L-D1 자리(C1-4), 사용 중 재발급 403 거부는 배너 대신 L-S3a(1-1 M3 — 웹과 같음).
  - C1-3 리뷰 반영(2026-12-09, QA `2026-12-09-0-5-c1-3-mobile-errors.md` + agy 2모델, mobile-web만): 오프라인 배너 재연결 타이머(끊기면 복귀 배너 상태를 끄고 다음 연결 때 2초를 새로 셈), `/login` 전체 화면 오류 컴포넌트, 테스트 보강(앱에 붙은 오프라인 배너·403 학원 상태 뒤 세션 재조회 실패 → 전체 화면 L-S3a·재발급 403 뒤 요청 순서·경로 오류 종류·L-S3b [처음 화면으로]). **안 함(PM 결정)**: QA Y-1·Y-5 → 1-1 W3·M3(공용 코드로 옮기며), Y-2·Z-2([다시 시도] 변형) → 사용자 확인 대기(지금 Primary 유지), Y-3·Z-1(배너 위치·덮기) → C2 designer 확인, I-8 → M3, I-3(없는 주소 전체 화면) → C2·C3, 사용 중 네트워크 오류의 콘텐츠 L-S7 → 기존 미해결 질문. 웹의 같은 문제(타이머·테스트 약점·`/login`)는 1-1 W1(1-1 계획 10장)
  - C1-4 구현(2026-12-14): `/status` 전체 화면 상태 4종(L-S5c·L-S6c·L-S6d·L-S9 — 화면은 app-core `resolveEntry`, [다른 학원 선택] 조건은 `canChooseOtherAcademy`(01-auth 8.4 D-2))으로 C1-2의 L-D1 자리를 교체. **L-S6d는 1-1 M3 계획이었으나 C1-4에 포함(PM 결정)**. 버튼 모양은 2026-12-14 사용자 결정(design-system 7.1 — [로그아웃]·[다시 시도] 모두 Secondary)대로이며, 모바일 [다시 시도]도 Primary → Secondary(C1-3 QA Y-2·Z-2의 변형 부분 해소). [새로고침] = 세션 재조회 → 풀렸으면 첫 탭(누르는 동안 "확인 중"), [다른 학원 선택]·[로그아웃]·[가족 코드로 학원 추가] = `/status?screen=` 전체 화면 L-D1([뒤로]). Playwright 스모크(390 폭, chromium·webkit) 추가. 1-1 M3로 남김: "{아이디}(으)로 로그인했어요"·"마지막 확인" 줄(8.1), [새로고침] 실패 안내(D-3), `app.resumed` 재조회, 상태 화면 h1 포커스·`document.title`(8.1 접근성). 리뷰 반영(2026-12-15): 학원명 앞뒤 공백 제거·빈 값은 "이 학원" 문장(01-auth 4.3·8.2·8.3, designer S-1), 전체 화면 여백은 지금 값이 기준(좌우 40·위아래 60 — 00-layout 4장 머리, S-3), L-D1 [뒤로]는 기록을 바꿔 끼움.
  - 병합 순서(PM 결정): C1-1을 1-1 F1보다 먼저 병합하고, F1이 그 위로 rebase한다(1-1 계획 2.1의 "F1 먼저"와 반대). L-S6d(`MEMBERSHIP_INACTIVE`) 모바일 픽스처와 `memberships[].selectable`은 F1 쪽에서 맞춘다.
- B는 A가 main에 병합된 뒤, C는 B 병합 뒤 시작(app-core·라우터 패턴 재사용). B·C의 화면 작업은 MSW만으로 진행 가능 → **backend 1-1 구현을 기다리지 않는다.**
- 각 단계 완료 기준: `pnpm typecheck && pnpm lint && pnpm test` 통과 + 개발 서버에서 화면 표시.

---

## 7. 범위 밖 파일 변경 (승인 필요 목록)

| 파일 | 변경 | 이유 |
|---|---|---|
| 루트 `package.json` | **변경 없음** — engines `>=24.11` 유지(Q2) | jsdom 29.1.1 사용 |
| `pnpm-workspace.yaml` | backend B1이 만든 `catalog:`에 항목 추가 | 2.3 |
| `turbo.json` | `test:e2e` 작업(캐시 없음) | Playwright를 `pnpm test`와 분리(브라우저 설치·서버 필요). **구현 기록(2026-12-03)**: PR B에서는 추가하지 않음 — backend B5 소관(PM 결정). web 패키지 스크립트 `test:e2e`(`playwright test`)만 둠 |
| `.prettierignore` | `routeTree.gen.ts`, `mockServiceWorker.js` | 생성 파일 |
| `README.md` | 실기기 실행 절차, Playwright 브라우저 설치, 개발 모드 MSW 안내 | 11.3 |
| `packages/ui`, `packages/app-core` 신설 | — | 0-1 Q4 결정(ui) / 0-5 Q5 결정(app-core) |
| `apps/api/.env.example` | **수정하지 않음** — Q1(프록시 사용)을 backend에 전달 | backend 소유 |

---

## 8. 정리 항목 (frontend-stack 11.3)

### 8.1 Node 24에서 PoC 재확인
- 별도 재실행 대신 **A·B 단계의 실제 골격**으로 확인한다: Node 24.23.0에서 `tsc -b`(TS 6.0.3 strict), `vite build`(Vite 8.4 + router-plugin 코드 분할), Vitest(jsdom 31) + MSW 3의 **동시 401 3개 → 재발급 1회** 테스트, RAC Sheet(IntersectionObserver 스텁). 결과는 frontend-stack 8장에 "Node 24 확인(날짜)"으로 기록.
- app-core 단위 테스트 목록: 동시 401 → 재발급 1회·원요청 각 1회 재시도 / 재발급 401 → L-S8 이동·캐시 비움 / 재발급 409 → 300ms 뒤 1회 / 재시도한 요청이 또 401 → 무한 반복 없이 L-S8 / 403 학원 상태 → 세션 재조회 / 에러 본문이 HTML·빈 값·필드 누락 / 성공 본문이 JSON 아님 / 네트워크 오류 / 시간 초과 / 모르는 code / 세션 응답 스키마 불일치 → L-S3a / 셸 BODY 전송 시 secureStore 저장 순서.

### 8.2 jsdom 31 engines vs 루트 engines
- jsdom 31.0.1·30.x 모두 `^24.15.0`, 29.x는 `>=24.0.0`(PoC 5.5는 29.1.1 사용). → **Q2 결정: jsdom 29.1.1, 루트 engines `>=24.11` 유지.** jsdom 30 이상으로 올리려면 engines 하한 24.15 상향을 함께 다시 결정한다.

### 8.3 apps/mobile react-dom unmet peer 경고 + React 사본 문제
- 원인: Expo SDK 58은 react **19.3.0**으로 고정(RN 렌더러가 정확한 버전 요구). web·mobile-web은 `^19.3.1`. hoisted 설치 결과 루트 `node_modules/react` = 19.3.0, `react-dom` = 19.3.1(안에 자기 react 19.3.1 사본), 앱 폴더 안에 react 19.3.1 사본 → **react가 3곳**에 있다. Expo의 선택 peer `react-dom`이 19.3.1(peer `react ^19.3.1`)로 깔려 19.3.0과 맞지 않아 경고가 난다.
- 위험(이번 조사에서 확인): 앞으로 루트에 깔리는 라이브러리(RAC·TanStack·Testing Library 등)는 `react`를 루트(19.3.0)에서, 앱 코드는 앱 폴더(19.3.1)에서 찾는다 → 서로 다른 React 인스턴스 → **"Invalid hook call"** 위험. 현재 web 빌드 결과에는 React 본체가 1개만 들어가 있어(외부 라이브러리가 아직 없음) 드러나지 않았을 뿐이다.
- **Q4 결정: web·mobile-web의 react·react-dom을 19.3.0으로 정확 고정(catalog)** → 사본 1개, react-dom 19.3.0 peer `^19.3.0` 충족으로 경고도 해소. 근거와 운영 규칙은 9.1. A 단계에서 `pnpm why react`와 "RAC 컴포넌트 + 훅" 테스트·빌드로 사본 1개를 확인한다.

### 8.4 README 실기기 실행 절차 (C 7단계)
1. `pnpm --filter @academy/mobile-web dev`를 **먼저** 실행(5174, `host: true`).
2. 개발 PC LAN IP 확인(macOS `ipconfig getifaddr en0`) → `apps/mobile/.env`의 `EXPO_PUBLIC_WEB_URL=http://<LAN IP>:5174`(`.env.example` 복사).
3. 휴대폰과 PC가 같은 Wi-Fi. `pnpm --filter @academy/mobile dev` → Expo Go 또는 개발 빌드로 QR 열기.
4. (Q1 프록시 사용) API는 PC의 `localhost:3000`이면 되고 `CORS_ORIGINS`에 LAN IP를 넣을 필요 없음.
5. 문제 해결: 방화벽 5174 허용, `.env` 변경 후 Expo 재시작(`-c`), IP가 바뀌면 `.env` 갱신.

### 8.5 frontend-stack 11.2 Q6 확정 표기
- 00-common Q7(2026-12-01)로 "Zod 4 스키마 shared 공유 + shared에 zod 런타임 의존성 + catalog"가 확정됨 → frontend-stack 0장 표 5행·10장 Q6·11.2-1을 "확정(00-common Q7)"으로 고치고, 11.2-2(0-3 공통 규칙)·11.2-3(상태 라벨 위치 = `packages/ui`, 00-common 12장)도 해결로 표기. 문서 상태 표기는 PM이 한다.

---

## 9. 사용자 결정 질문

| # | 질문 | 선택지 | 추천 |
|---|---|---|---|
| **Q1** | (c) 개발 시 **Vite 프록시** 사용 | A. 사용 — web·mobile-web 개발 서버가 `/api` → `http://localhost:3000` 전달(`changeOrigin: false`), 프론트는 상대 경로 `/api/v1` / B. 미사용 — `http://localhost:3000/api/v1` 직접 호출, `CORS_ORIGINS`·CSRF 신뢰 목록에 출처 등록 | **A** — ① 같은 출처가 되어 CORS·CSRF 신뢰 목록 설정이 필요 없음 ② 실기기 LAN IP가 바뀔 때마다 api `.env`를 고칠 필요 없음 ③ 실서버도 같은 사이트 배치가 필요(00-common 7.2)해 구조가 비슷. 단점: 개발에서 교차 출처 경로(CORS·CSRF 거부)를 안 거침 → backend e2e가 그 경로를 맡는다. 셸 밖 브라우저를 LAN IP(http)로 열면 Secure 쿠키가 저장되지 않음(셸은 BODY 방식이라 무관, 필요 시 `AUTH_COOKIE_SECURE=false`) |
| **Q2** | (b) 루트 `engines` 하한 24.15 상향 | A. `>=24.15`로 올리고 jsdom 31 / B. `>=24.11` 유지하고 jsdom 29.1.x | **A** — Node 24 안의 마이너 업데이트라 비용이 작고(로컬 24.23.0 충족, `.nvmrc` 24는 최신 24.x), 최신 jsdom을 쓴다. B는 jsdom을 2메이저 낮게 묶어 두게 된다 |
| **Q3** | 아직 없는 기능으로 가는 **메뉴·버튼의 처리** (예: 구성원 메뉴, [로그아웃], [학원 키로 합류 신청], 알림 아이콘) | A. 경로는 만들고 개발용 **자리 화면**("{화면} 자리 · Phase 1-4", 프로토타입의 빗금 자리 표시와 같은 방식)을 보여줌. 기능 구현 때 교체 / B. 해당 기능이 생길 때까지 메뉴·버튼을 숨김 | **A** — 메뉴·버튼이 다 있어야 레이아웃(메뉴 길이·레일·서랍·헤더 폭)을 실제로 검증할 수 있다. 0-5 결과물은 MSW로만 동작하는 개발용이라 사용자에게 배포되지 않는다. 자리 화면은 설계에 없는 화면이므로 **명시 승인**을 받는다 |
| **Q4** | React 버전 정리 (8.3) | A. web·mobile-web도 **Expo와 같은 react·react-dom 19.3.0**으로 맞춤(catalog). Expo SDK를 올릴 때 함께 올림 / B. 웹은 19.3.1 유지 + Vite·Vitest `resolve.dedupe` + `peerDependencyRules`로 경고만 숨김 | **A** — 사본이 1개가 되어 훅 오류 위험과 경고가 함께 사라진다(react-dom 19.3.0 peer `^19.3.0` 충족, Expo 권장 react-dom도 19.3.0). 19.3.1은 2026-12-01 배포된 패치로 변경 내역을 공식 자료에서 확인하지 못했다 → A 적용 전 React CHANGELOG에서 보안 수정 여부 확인 🔎. B는 설정이 3곳(vite·vitest·pnpm)에 흩어지고 숨긴 경고가 다른 문제를 가릴 수 있다 |
| **Q5** | web·mobile-web **공용 클라이언트 코드**(HTTP 래퍼·재발급·세션·쿼리 설정·날짜 포맷·MSW 픽스처) 위치 | A. 새 패키지 `packages/app-core`(frontend 소유) / B. 각 앱에 복사 / C. `packages/ui` 안 하위 경로에 함께 | **A** — 재발급 단일화·학원 경계는 보안·버그 위험이 큰 코드라 한 곳에서 고치고 한 번 테스트해야 한다(두 앱 차이는 product·refresh 전송 방식뿐 → 설정으로 주입). C는 UI 패키지에 비UI 코드가 섞인다. `packages/*` 신설이라 PM 승인 사항(design-system 10장) |
| **Q6** | 셸(네이티브 탭 바·브리지 메시지·오류 화면)을 0-5에 포함 | A. 포함(PR C) / B. 0-5는 mobile-web(대체 탭 바)까지, 셸은 1-1과 함께 | **A** — L-M1 골격(탭 바 = 셸, 승인된 설계)이 셸 없이는 완성되지 않고, 5.4 보안 보강은 1-1(셸에 refresh 저장) **전에** 있어야 한다. 실기기 확인(RAC Sheet 스와이프·Web Locks)도 골격 단계에서 끝내는 편이 기능 개발 중 재작업이 적다 |
| **Q7** | 개발 서버에서 **MSW로 가짜 API** 사용 | A. `VITE_API_MOCK=true`일 때만 브라우저 MSW 켬, 시나리오(원장·강사·운영자·학부모·학생, 각 세션 상태)는 주소의 `?mock=chief-ready` 등으로 선택, 운영 빌드에는 포함 안 됨 / B. 테스트에서만 MSW, 개발 서버는 실제 API만 | **A** — 1-1 이전에도 골격을 화면으로 확인할 수 있고, tester가 "잘못된 응답 데이터" 시나리오를 같은 픽스처로 재현할 수 있다. 실제 API가 생긴 뒤에도 기본값은 실제 API(`VITE_API_MOCK` 미설정) |
| **Q8** | (a) **`packages/tokens` 분리** | A. 분리하지 않음 — `packages/ui` 안 `@academy/ui/tokens.css` 등 / B. `packages/tokens`(plain CSS, 빌드 없음) + `packages/ui`(컴포넌트) | **A** — 지금 토큰을 쓰는 곳은 web·mobile-web 두 곳이고 둘 다 ui 컴포넌트도 쓴다. 패키지가 하나 적고, 나중에 분리해도 import 경로만 바뀐다. PoC의 분리 구조는 두 UI 방식을 같은 토큰으로 비교하기 위한 것이었다. 셸은 RN이라 CSS를 못 읽으므로 분리해도 이득이 없다(탭 바 색 몇 개는 셸 상수) |
| **Q9** | mobile-web `index.html`의 `user-scalable=no` | A. 제거(확대 허용) / B. 유지 | **A** — design-system 8장 "OS·브라우저 확대 200%까지 레이아웃 유지"와 맞지 않는다(WCAG 1.4.4). 입력 칸 16px 이상 규칙(4.2)으로 iOS 자동 확대는 이미 막는다 |

### 9.1 결정 기록 (2026-12-02, 사용자 결정 — ② 계획 승인)

| # | 결정 | 비고 |
|---|---|---|
| Q1 | Vite 프록시 **사용** (`/api` → `http://localhost:3000`, `changeOrigin: false`) | 추천안 |
| Q2 | **jsdom 29.1.1 사용, 루트 engines `>=24.11` 유지** | 추천안(A)과 다름 — 사용자 결정. 2.2·7·8.2 반영 |
| Q3 | 미구현 기능 메뉴·버튼은 개발용 **"준비 중" 자리 화면**으로 연결(A) | 추천안 |
| Q4 | web·mobile-web **react·react-dom 19.3.0 정확 고정(catalog)** | 아래 근거 |
| Q5 | `packages/app-core` 신설 | 추천안 |
| Q6 | 셸(네이티브 탭 바·브리지 메시지·오류 화면)을 0-5에 포함 — **출처 검사·`callShell` 시간 초과 포함** | 추천안 |
| Q7 | 개발 서버 MSW(`VITE_API_MOCK=true`, `?mock=` 시나리오) | 추천안. **구현 기록(2026-12-03, PR B)**: 켜는 조건은 `VITE_API_MOCK` 대신 Vite 모드 `vite --mode mock`(스크립트 `dev:mock`, `import.meta.env.MODE === 'mock'`) — 루트 `.gitignore`가 `.env.*`를 무시해 `.env.mock`을 커밋할 수 없음. 동작(`?mock=` 시나리오, 운영 빌드 제외)은 같음 |
| Q8 | `packages/tokens` 분리 안 함 (`@academy/ui/tokens.css` 등) | 추천안 |
| Q9 | mobile-web `user-scalable=no` 제거 | 추천안 |
| catalog | backend가 B1에서 `pnpm-workspace.yaml` `catalog:`(zod)를 먼저 만들고, frontend는 A에서 항목만 추가 | |

**Q4 근거·운영 규칙**
- GitHub 보안 권고 DB 확인(PM, 2026-12-02): react·react-dom **19.3.0 취약점 0건**. 19.3.1은 `react-server-dom-*`의 원격 코드 실행 취약점(GHSA-xqc2-xf4c-x3h3) 패치 — 서버 컴포넌트를 쓰지 않는 우리 SPA(web·mobile-web)와 무관. (12장의 "19.3.1 내역 확인 못 함 🔎"은 이것으로 해소)
- Dependabot 등이 19.3.1 업데이트를 알리면 위 근거를 무시 사유로 남긴다.
- 앞으로 **react-dom 보안 패치가 Expo의 react 버전보다 먼저** 나오면, 웹만 분리(최신 react + Vite·Vitest `resolve.dedupe` 등)하는 안을 다시 검토해 PM에 보고한다.
- Expo SDK를 올릴 때 catalog의 react·react-dom도 Expo 권장 버전(`bundledNativeModules.json`)으로 함께 올린다.

---

## 10. 다른 역할에 필요한 것

### 10.1 backend (📌 B 3단계 전에 필요 — MSW만으로 진행하므로 API 구현은 기다리지 않음)
1. `packages/shared`에 00-common 12장 구조로 **공통 타입·스키마** 추가: `ErrorCode`(5.3 전체)·`FieldErrorCode`(5.4), `ApiErrorBody`(+Zod), `Page<T>`·`CursorPage<T>`·쿼리 스키마, 날짜 스키마(10장), `SessionState`·`SessionResponse`(7.6, +Zod 응답 스키마), `AuthProduct`·`RefreshTransport`, 로그인·재발급·전환 요청/응답 타입(7.3 — 1-1에서 필드가 늘어도 됨). 도메인 ENUM `UserStatus`·`AcademyStatus`·`MemberStatus`(DBA 8장, zod import 금지).
2. `zod` 4.6.7을 shared `dependencies`에 추가하고 **B1에서 `pnpm-workspace.yaml`의 `catalog:`를 먼저 만든다**(결정). frontend는 A에서 항목만 추가. shared `package.json`에 `"sideEffects": false`.
3. Q1(프록시 사용) 결정에 맞춰 `apps/api/.env.example` 주석 갱신("개발 중 LAN IP 추가 불필요").
4. 1-1 명세에서 세션·재발급 응답 필드가 바뀌면 frontend가 MSW 픽스처를 맞춘다 — 변경 시 PM이 frontend에 알려 줄 것.
5. (참고) 00-common 18.1 🔎 "웹뷰 Web Locks 지원"은 C 단계 실기기 테스트로 확인해 회신한다.

### 10.2 designer
1. **L-S8 배너를 언제 보일지**: 앱 시작 때 재발급이 실패한 경우(웹: 쿠키 만료·처음 방문을 구분할 수 없음)에도 "로그인이 만료됐어요" 배너를 보일지. frontend 추천: 웹은 **사용 중 재발급 실패에만** 배너, 시작 시 실패는 배너 없이 로그인 화면. 셸은 저장된 refresh 토큰이 있었는데 실패하면 배너.
2. **탭을 옮겼다 돌아올 때**: 웹뷰 1개 구조에서도 "탭마다 마지막으로 보던 화면·스크롤 위치 유지"를 구현할 수 있다(탭별 마지막 경로 기억 + 경로 기준 스크롤 복원). 이 동작으로 확정할지, 항상 탭 첫 화면으로 갈지 확인 요청(00-layout 3.5가 요청한 제약 보고).
3. **아이콘 지정**: 웹 사이드 내비 메뉴(원장·강사·운영자)와 모바일 탭 5개의 Lucide 아이콘 이름 — 프로토타입은 자리 표시용 SVG라 실제 아이콘이 정해져 있지 않다. frontend가 후보를 제안하고 designer가 확정하는 방식도 가능.
4. (기존 이월) 00-common 17.3: design-system 7.15 요청 ID 표시, 6.4 `isOverdue` 반영 — 0-5의 L-S3a 화면에 요청 ID(앞 8자리 + 복사)를 넣으므로 7.15 갱신이 필요.
5. Q3-A 채택에 따라 자리 화면 모양은 프로토타입의 빗금 자리 표시를 그대로 따른다(별도 디자인 불필요).

### 10.3 tester·qa
- tester: C 단계 실기기 시나리오(탭 바·하위 화면·전체 상태·오류 화면·Sheet 스와이프·Web Locks), MSW 시나리오로 잘못된 응답 데이터 검증.
- qa 검사 항목 제안: 학원 데이터 쿼리 키가 `keys.academy(…)`로 시작하는지, Zustand에 서버 데이터를 복사하지 않는지, 토큰 외 CSS 값(하드코딩 색·간격) 사용 여부.

---

## 11. 제안 (이번 범위 밖 — 승인 시 별도 진행)
- **토큰 이름 검사 스크립트**: CSS의 `var(--…)`가 `tokens*.css`에 정의된 이름인지 검사하는 의존성 없는 Node 스크립트를 `lint`에 포함(오타를 컴파일러가 못 잡는 위험 — frontend-stack 5.1). 비용이 작아 A 단계에 넣는 것을 제안.
- **Android 하드웨어 뒤로가기**: 셸에서 웹뷰 `goBack()`으로 연결(하위 화면 → 탭 화면). 00-layout에 정의가 없어 designer 확인 후 C 단계 또는 1-1에서.
- **웹뷰 OS 글자 크기 반영**(design-system 8장 🔧): Android `textZoom`·iOS 글자 크기 연동 — 첫 모바일 기능 화면(1-2) 전에 검토.
- **당겨서 새로고침**(7.16 🔧): 웹 처리 / 셸 웹뷰 옵션(`pullToRefreshEnabled`, 플랫폼 지원 범위 🔎) 비교 — 1-2 알림함 때 결정.

---

## 12. 출처 (2026-12-02 확인)
- npm 레지스트리(`npm view`): @tanstack/react-router 1.170.46(deps router-core 1.171.39), @tanstack/router-plugin 1.170.0(deps router-core 1.171.39, zod ^4.5.4), @tanstack/react-query 5.108.4, zustand 5.1.0, zod 4.6.7, react-aria-components 1.22.1, @react-aria/optimize-locales-plugin 2.1.0, lucide-react·lucide-react-native 1.85.0, react-native-svg 15.16.2, pretendard 1.3.9(OFL-1.1, unpacked 97.6MB), vitest 4.1.12(최신 5.1.2), jsdom 31.0.1·30.1.3(`^24.15.0`)·29(`>=24.0.0`), @testing-library/react 16.3.3, dom 10.4.2, user-event 14.6.13, jest-dom 8.0.0(peer vitest `>=5 <6`)·7.0.1(peer vitest `>=0.32`), msw 3.0.8, @playwright/test 1.65.2, react·react-dom 19.3.1(2026-12-01), react-dom 19.3.0 peer `react ^19.3.0`, typescript latest 7.0.2, expo 58.1.0 peer(react·react-dom 선택)
- 저장소: `pnpm-lock.yaml`(expo가 `react-dom@19.3.1(react@19.3.0)`로 해석), `node_modules/expo/bundledNativeModules.json`(react·react-dom 19.3.0, react-native-svg 15.16.0), `node_modules/react-dom/node_modules/react` 19.3.1, `apps/web/node_modules/react` 19.3.1, 루트 `node_modules/react` 19.3.0. 스크래치 폴더에 `apps/web` `vite build` → React 본체 1개 확인(외부 라이브러리 없음)
- Pretendard 배포 구조: [unpkg pretendard@1.3.9 dist/web/static](https://app.unpkg.com/pretendard@1.3.9/files/dist/web/static) — 굵기별 CSS(`Pretendard-Regular.css` 등)가 dynamic subset 92조각 + `font-display: swap`
- React 19.3.1 변경 내역: [React 19.3 블로그](https://react.dev/blog/2026/09/09/react-19-3)는 19.3.0만 다룸. 19.3.1은 PM이 GitHub 보안 권고 DB로 확인(GHSA-xqc2-xf4c-x3h3, react-server-dom-* 대상) — 9.1
