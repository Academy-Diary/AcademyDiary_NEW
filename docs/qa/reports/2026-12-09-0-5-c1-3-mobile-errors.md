# QA 보고서 — 0-5 PR C1-3 모바일 웹 공통 오류 화면·오프라인 배너·탭 경로·탭 권한

- 검사일: 2026-12-09 · 검사자: qa
- 대상: worktree `feat-mobile-web-error-screens-tabs`, 브랜치 `feat/mobile-web-error-screens-tabs`(HEAD `035306b`) 위 **커밋 안 된 변경 전체**
  - 수정 14: `apps/mobile-web/{package.json, src/app/guards.ts, src/app/startup.test.tsx, src/app/tab-page.tsx, src/nav/tabs-config.ts, src/router.tsx, src/routes/__root.tsx, src/routes/_app.tsx, src/routes/_app/attendance.tsx, src/routes/status.tsx}`, 생성물 `src/routeTree.gen.ts`·`pnpm-lock.yaml`, `docs/frontend/{memory.md, plans/0-5-app-skeleton.md}`
  - 새 파일 14: `src/states/{CommonStates.tsx, RouteErrorState.tsx, RouteErrorState.test.tsx, errors.ts}`, `src/layout/{OfflineBanner.tsx, OfflineBanner.module.css, OfflineBanner.test.tsx}`, `src/routes/_app/{bills, consultations, grades, notices, quizzes}.tsx`, `src/app/refresh-recovery.test.tsx`, `src/test/user.ts`
  - 기준 origin/main은 `92e36f3`(이 브랜치보다 PR #31 하나 앞섬 — `docs/backend/memory.md`·`docs/qa/memory.md`·`docs/qa/reports/2026-12-03-1-1-a3-tokens.md`만 바꿈). 이 PR의 변경 파일과 겹치는 것은 없다. 아래 대조는 HEAD 기준 diff로 했다.
- 기준 문서
  - `docs/frontend/plans/0-5-app-skeleton.md` 6장(C1 나누기·안 G 경계·C1-3 구현 기록)
  - `docs/designer/screens/00-layout.md` 3.2(탭 구성)·4장(공통 상태 화면 L-S3a·L-S3b·L-S4·L-S7, L-S8 표시 시점), 프로토타입 `docs/designer/prototypes/00-foundation/mobile-layout.html`
  - `docs/designer/screens/01-auth.md` 2.1·2.3·2.8·8.1·8.4 D-5·11장(접근성)
  - `docs/designer/design-system.md` 7.11·7.14·7.15·7.15.1·7.15.2·8장
  - 이전 보고서 `docs/qa/reports/2026-12-03-0-5-c1-2-mobile-base.md` I-1·I-4·Y-1
  - 비교 대상: `apps/web/src/states/{CommonStates,RouteErrorState,errors}`·`layout/OfflineBanner`
- PM이 이미 정한 것(지적 대상 아님): C1-2 Y-2(역할 라벨·판정 app-core 이동)는 1-1 F2·M3, 사용 중 재발급 403 배너는 M3(지금은 L-S3a), `/status` 임시 문구는 C1-4에서 교체.

## 판정

**통과, 코드 재검사 불필요(🟡를 고치면 그 부분만 확인).** 🔴 0 · 🟠 0 · 🟡 5 · ⚪ 11, 설계 확인 2.

C1-2의 임시 처리(TanStack 기본 오류 화면)가 해소됐다. 시작 단계 오류는 `_app`·`/status`의 `errorComponent`가 **전체 화면**(main 1개·h1 1개, 한국어, [다시 시도])으로 그리고, 탭 경로 안 오류는 라우터 기본값이 **콘텐츠 영역**에 그린다. 문구·아이콘·의미색은 00-layout 4장(모바일 "원장님")·01-auth 8.4 D-5와 글자 단위로 맞다. 오류 화면은 서버 `message`·`code`를 화면에 내지 않고, 요청 ID는 5xx일 때만 앞 8자리로 보인다. 탭 권한(L-S4)은 6개 탭 경로 모두에 걸려 있고 실패하면 막는 방식(fail-closed)이다. URL 변형 9가지로도 우회되지 않았고, 세션 역할이 바뀌면 다시 검사한다. 변이 13종 가운데 테스트가 제품 동작 회귀를 놓친 것은 루트에서 오프라인 배너를 빼는 경우 하나뿐이다(🟡 Y-4). 나머지 미검출 3종은 쓰이지 않는 방어 코드다(⚪ I-1·I-2). 재발급 회귀 테스트는 app-core O-1 회귀(재발급 거부 때 access 삭제)도 잡는다.

남은 것 중 가장 중요한 것은 **[다시 시도]를 누른 직후 오류 화면이 탭 모양 스켈레톤으로 약 0.5초 바뀌고, 다시 실패하면 오류 화면이 새로 마운트되어 포커스가 body로 사라지는 문제**(🟡 Y-1)다. 웹도 같은 구조라 실측해 보니 똑같았다. 나머지는 콘텐츠 영역 [다시 시도]의 버튼 변형이 프로토타입과 다른 점(Y-2), 오프라인 배너가 콘텐츠 위를 덮는 점(Y-3, C2 상단 바와 함께 정리), 통합 테스트 하나 누락(Y-4), 웹과의 사본 중복(Y-5)이다. PR 크기는 715줄(docs 14 포함, 생성물 제외)로 1,000줄 안이다.

## 실행 결과

| 명령 | 결과 |
|---|---|
| `corepack pnpm install --frozen-lockfile` | 통과 |
| `pnpm build --force` | 7/7 통과. mobile-web `dist`: `mockServiceWorker.js` 없음, JS 15개 중 `setupWorker`·`mockServiceWorker` 0건. 첫 로딩 `index-*.js` 489,709 B / gzip 152,715 B(C1-2 대비 +17.6 KB / gzip +6.0 KB — 루트·`_app` 오류 컴포넌트가 첫 묶음에 들어감) |
| `pnpm typecheck --force` | 12/12 통과 |
| `pnpm lint --force` | 10/10 통과. mobile-web 경고 1 = `src/test/render.tsx:7` only-export-components(이번 변경 전부터 있던 것), 토큰 검사 통과(CSS 4개) |
| `pnpm test --force --concurrency=1` | 10/10 통과 — mobile-web **40**(파일 5), web 52, app-core 284, ui 96, shared 256, api 568 |
| `pnpm test --force`(병렬) 5회 | **5회 모두 통과** |
| `prettier --check apps/mobile-web` | `tsconfig.json` 1개 경고(이번 변경 밖, C1-2 I-7과 같음) |
| 생성물 일치 | 빌드·개발 서버 실행 뒤 `routeTree.gen.ts` diff 그대로(+121/−3) — 커밋할 생성물이 플러그인 결과와 같음 |

- 테스트 출력의 `TypeError: fetch failed`는 `offline` 시나리오의 의도된 네트워크 오류 로그다(웹도 같음).
- DB 명령은 실행하지 않았다(이번 범위에 api 변경 없음).

### PR 크기 (1,000줄 규칙 — 테스트 포함, 생성물 제외)
| 구분 | 줄 |
|---|---|
| 수정(추적 파일, 생성물 제외) | +206 / −14 = 220 (docs 14 포함) |
| 새 파일 | 495 (테스트·테스트 도우미 210 포함) |
| **합계** | **715** (docs 제외 **701** — frontend 메모리 기록과 일치) |
| 생성물(별도) | `routeTree.gen.ts` +121 / −3, `pnpm-lock.yaml` +3 (`@testing-library/user-event` 14.6.13, catalog) |

## 이전 보고서 확인 항목 (C1-2)

| 항목 | 결과 |
|---|---|
| **I-1** TanStack 기본 오류 화면(영문·[다시 시도] 없음·main/h1 없음) | ✅ **해소**. `_app.tsx:15`·`status.tsx:20`·`__root.tsx:12` `errorComponent: FullPageRouteError`, `router.tsx` `defaultErrorComponent: RouteErrorState`, 루트 `notFoundComponent`. 브라우저(390×844)로 `refresh-error`·`offline`·`session-invalid` 시작 → main 1·h1 1·한국어·[다시 시도], "Something went wrong" 없음. 오류 상세(메시지·스택)를 화면에 내지 않으므로 운영 빌드에서 접힐지는 더 이상 쟁점이 아님 |
| **I-4** `onActiveAcademyChanged` 회귀 테스트 | ✅ **해소**. `refresh-recovery.test.tsx` 2건. 변이 M8(`queryClient.clear()` 삭제) → 실패, app-core dist 사본에서 O-1 회귀(재발급 403 때 `accessStale = true` → `tokens.clear()`) → 1번째 테스트 실패. 두 회귀를 모두 잡음 |
| **Y-1** 미리 들어온 도우미 | ✅ **대부분 해소**. `TAB_ORDER`→`rolesForTab`→`tabGuard`, `ROLE_LABEL`→`ForbiddenState`, `auth.reset()`→`useRetry`에서 사용. `FullPageLayout onBack`·`PreparingState size`는 아직 미사용(C1-4·C2용 — frontend 메모리에 기록됨, ⚪ I-9) |

## QA 탐침

### 변이 테스트 (스크래치에 mobile-web 사본 + 변이 1개씩 → `vitest run`, 제품 폴더 무변경)
| # | 변이 | 결과 |
|---|---|---|
| M1 | `_app` `errorComponent` 삭제 | ❌ 실패 1(재발급 5xx 전체 화면 — `main` 검사) → **잡음** |
| M2 | `/status` `errorComponent` 삭제 | 실패 1 → **잡음** |
| M3 | 루트 `errorComponent` 삭제 | 40/40 통과 → 미검출(시작 오류는 루트가 아니라 `_app`·`/status`가 그림 — ⚪ I-1) |
| M4 | 루트 `notFoundComponent` 삭제 | 실패 1 → **잡음** |
| M5 | `defaultErrorComponent` 삭제 | 실패 1(L-S4가 `#main-content` 밖 `_app` 전체 화면으로 올라감) → **잡음** |
| M6 | `tabGuard`를 아무것도 안 하게 | 실패 3 → **잡음** |
| M7 | 학생 탭에 `bills` 추가 | 실패 2 → **잡음** |
| M8 | 학원 바뀜 때 `queryClient.clear()` 삭제 | 실패 1 → **잡음** |
| M9 | 오프라인 배너 라이브 영역을 조건부 마운트 | 실패 1 → **잡음** |
| M10 | 루트 레이아웃에서 `<OfflineBanner />` 제거 | 40/40 통과 → **미검출**(🟡 Y-4) |
| M11 | `useRetry`의 `auth.reset()` 삭제 | 통과 → 미검출(지금 경로에서는 효과 없는 방어 코드 — ⚪ I-2) |
| M12 | `useRetry`의 경계 `reset()` 삭제 | 통과 → 미검출(`router.invalidate()`가 오류 상태를 풂 — ⚪ I-2) |
| M13 | `useRetry`의 `router.invalidate()` 삭제 | 실패 2 → **잡음** |
| (app-core) | dist 사본 `accessStale = true` → `tokens.clear()` | `refresh-recovery` 1번째 실패 → **잡음** |

### 동작 탐침 (스크래치 vitest — 사본의 `test/setup.ts`·`renderApp` 그대로)
| # | 확인 | 결과 |
|---|---|---|
| P1 | `session-error` 유지 상태에서 [다시 시도] → 또 실패 | 오류 화면이 **새로 마운트**(이전 버튼과 다른 요소), 포커스 **BODY**(🟡 Y-1) |
| P2 | 로그인된 학부모가 `/no-such-page` | 전체 화면 L-S3b(main 1·h1 1, `#main-content` 없음), **API 요청 0건**. [처음 화면으로] → `/attendance` (⚪ I-3) |
| P3 | 학부모가 `/bills`를 보는 중 세션 역할이 학생으로 바뀜(세션 재조회 + `router.invalidate`) | L-S4 "학부모만 …"으로 다시 검사됨 ✅ |
| P4 | 탭 화면에서 `onlineManager` 오프라인 | 배너 표시, 배너는 `main` 밖. `role=status` 영역 2개 = 오프라인 배너 상시 영역 + 토스트 영역(ui) ✅ |
| P5 | 시작 네트워크 오류 + 브라우저 오프라인 | 전체 화면 L-S7과 배너가 함께 보임(01-auth 8.4 D-3 "(+ 화면 맨 위 L-S7 배너)"와 같은 방식, 웹과 같음) |
| P6 | 학생 `/bills` | h1 1개(콘텐츠 영역 L-S4), `document.title` 빈 값·포커스 BODY(문서 제목·h1 포커스는 01-auth 8.1·11장 — 1-1 M3 배정, ⚪ I-10) |
| P7 | 학생이 URL 변형으로 학원비 탭 진입: `/BILLS`, `/bills/`, `/Bills?x=1`, `/bills#top`, `//bills`, `/%62ills` | 모두 L-S4, 학원비 L-D1 안 보임 ✅ |
| P7′ | `/bills/123`, `/./bills`, `/_app/bills` | 전체 화면 L-S3b, 학원비 L-D1 안 보임 ✅ |

### 브라우저 확인 (`vite --mode mock --port 5192`, chromium 390×844, 끝난 뒤 PID로 종료)
| 시나리오 | 경로 | 화면 |
|---|---|---|
| `refresh-error` | `/` | 전체 화면 L-S3a: `circle-exclamation-point` danger, 제목·설명(원장님), [다시 시도] 310×48 Primary(brand), `요청 ID fce54495 [복사]`(복사 버튼 보이는 크기 58×28, `::before`로 터치 44), 가로 넘침 없음 |
| `offline` | `/` | 전체 화면 L-S7: `wifi-off` warning, [다시 시도] Primary, 요청 ID 없음 |
| `session-invalid` | `/` | 전체 화면 L-S3a, 요청 ID 없음 |
| `student-ready` | `/bills` | 콘텐츠 영역(`#main-content`) L-S4: `lock` warning, "학부모만 이용할 수 있는 메뉴예요. 권한이 필요하면 원장님에게 문의해 주세요.", [처음 화면으로] Secondary, 경로 `/bills` 유지 |
| `parent-ready` | `/quizzes` | L-S4 "학생만 …" |
| `parent-ready` | `/grades` | L-D1 "성적 화면은 Phase 4-6 …" |
| `parent-ready` | `/attendance` + 오프라인 | 배너가 화면 0~68px을 **덮음**(콘텐츠를 밀지 않음 — 상태 화면 아이콘 원 윗부분이 가려짐, 🟡 Y-3). 다시 연결 → "다시 연결됐어요" |
| `offline`·`refresh-error` | [다시 시도] 타임라인(rAF 기록) | 누른 뒤 약 25ms에 오류 화면 사라짐 → 약 40ms에 **카드 스켈레톤** → 약 540ms에 오류 화면 다시 표시, 포커스 BODY(🟡 Y-1). **웹(`--port 5191`, 1280×800)도 같은 타임라인** |

## 설계 대조

### 공통 상태 화면 (00-layout 4장 · 01-auth 8.4 D-5 · design-system 7.15.1)
| 화면 | 문구(모바일) | 아이콘·의미색 | 버튼 | 결과 |
|---|---|---|---|---|
| L-S3a | "일시적인 문제로 화면을 불러오지 못했어요" / "잠시 후 다시 시도해 주세요. 문제가 계속되면 원장님에게 알려 주세요." | `circle-exclamation-point` danger | [다시 시도] | ✅ 문구·아이콘. 버튼 변형은 🟡 Y-2 |
| L-S3a 요청 ID | `요청 ID {앞 8자리}` + [복사], 5xx만 | — | — | ✅ 5xx 표시, 시간 초과·형식 오류·4xx 없음(테스트 + 브라우저) |
| L-S3b | "찾을 수 없는 화면이에요" / "주소가 바뀌었거나 삭제된 항목일 수 있어요." | `search` neutral | [처음 화면으로] | ✅ |
| L-S4 | "이 화면을 볼 수 있는 권한이 없어요" / "{역할}만 이용할 수 있는 메뉴예요. 권한이 필요하면 원장님에게 문의해 주세요." | `lock` warning | [처음 화면으로] | ✅ 학생→학원비 "학부모만", 학부모→퀴즈 "학생만", 서버 403 `FORBIDDEN`은 두 번째 문장만(모바일에는 원장이 들어오지 않아 viewerRole 불필요 — `_app`에서 `/status`로 보냄) |
| L-S7 전체 화면 | "인터넷에 연결되어 있지 않아요" / "Wi-Fi나 모바일 데이터를 확인한 뒤 다시 시도해 주세요." | `wifi-off` warning | [다시 시도] | ✅ |
| L-S7 배너 | "인터넷 연결이 끊겼어요. 연결되면 자동으로 다시 불러올게요." warning, 복귀 시 success "다시 연결됐어요" 2초 | `wifi-off` warning | — | ✅ 문구·시간(`RECONNECTED_BANNER_MS`). 위치는 🟡 Y-3·설계 확인 Z-1 |
| 모바일 버튼 폭 100% | — | — | — | ✅ 310px(콘텐츠 폭) |

### 어디에 그리나 (00-layout 4장, 01-auth 2.1·2.3)
| 상황 | 기대 | 구현 | 확인 |
|---|---|---|---|
| 시작 재발급 5xx·시간 초과·세션 형식 오류 | L-S3a **전체 페이지**(5xx면 요청 ID) | `_app`·`/status` → `FullPageRouteError` | 테스트 + 브라우저 |
| 시작 재발급 네트워크 오류 | L-S7 전체 화면 | 같음 | 테스트(`/`·`/status` 둘 다) |
| 시작 재발급 401 / 403(CSRF) | 로그인 화면, 배너 없음, L-S4 아님 | app-core `start()` → `/login` | 테스트(L-S4 문구 없음까지 확인) |
| 시작 재발급 429 | 2.5 요청 제한 화면 | L-S3a(분기 없음) | 1-1 F2·M2 범위 — 지적 아님(⚪ I-10) |
| 탭 경로 안 오류(서버 403 `FORBIDDEN`·404·5xx·시간 초과·네트워크) | 상단 바와 탭 바 사이(콘텐츠 영역) | 라우터 기본값 `RouteErrorState`(틀 없이 `_app` `main` 안) | `RouteErrorState.test`(작은 라우터) |
| 탭 권한 없음 | 콘텐츠 영역 L-S4, 리다이렉트 안 함 | `tabGuard` → `ForbiddenRouteError` | 테스트(`#main-content` 안, 경로 유지) |
| 사용 중 재발급 403 | 2.8 배너 | L-S3a | PM 결정(M3) — 지적 아님 |
| 사용 중 재발급이 다른 활성 학원 | 캐시 비움·세션 재조회·3장 판정, 토스트·배너 없음 | `onActiveAcademyChanged` | `refresh-recovery` 테스트 |

### 서버 문구·요청 ID 처리 (PM 요청 항목)
| 항목 | 결과 |
|---|---|
| 서버 `message` | 오류 화면 어디에도 렌더하지 않는다(`ErrorBody`·`CommonStates`는 고정 문구만). 모르는 오류(`TypeError` 등)도 고정 문구의 L-S3a ✅ |
| 오류 `code` | 화면에 표시하지 않음(design-system 7.15 "기술 용어 금지") ✅ |
| 요청 ID 조건 | app-core `displayRequestId`: `ApiError` ∧ 5xx ∧ `invalidResponse` 아님일 때만 → 4xx·시간 초과·네트워크·200 형식 오류는 표시 없음 ✅(7.15.1) |
| 요청 ID 출력 | React 글자 노드(이스케이프)로만, 화면엔 `slice(0, 8)`, 복사는 전체 ✅. 형식·길이 검사는 없음(app-core 기존 — 본문 `requestId`가 비지 않은 문자열이면 그대로). 복사 실패 때만 전체 값을 글자로 보인다 → 비정상 서버가 아주 긴 값을 보내면 그 줄이 길어지는 정도(보안 문제 아님, ⚪ I-11) |
| `ForbiddenRouteError` 메시지 | `'forbidden'` 고정, 화면에 안 나옴 ✅ |

### 탭 권한 (L-S4) 우회 검토
| 관점 | 결과 |
|---|---|
| 모든 탭 경로에 검사가 있는가 | `_app/` 아래 6개(attendance·grades·bills·quizzes·notices·consultations) 모두 `beforeLoad: tabGuard(key)`. `_app/index`는 첫 탭 리다이렉트만 ✅ |
| 실패 시 막는가(fail-closed) | 역할이 없거나 목록에 없으면 던짐 ✅ |
| 판정 기준 | `session.activeAcademy.role`(세션 상태만 — 토큰 decode 없음) ✅. 표는 `tabs-config.ts` 하나(00-layout 3.2와 대조: 학부모 출석·성적·학원비·공지·상담 / 학생 출석·퀴즈·성적·공지·상담) ✅ |
| 순서 | 부모 `_app`(로그인 → 학원 상태) 다음 → 로그인 안 됐으면 로그인 화면이 먼저 ✅(테스트) |
| 테스트 범위 | 금지 조합 2개(학생→학원비, 학부모→퀴즈)가 **전부**이고 둘 다 테스트. 허용 조합 10개도 전부(출석 2 + 8) ✅ |
| URL 변형 | 9가지 모두 우회 안 됨(P7·P7′) ✅ |
| 역할 변경 | `router.invalidate()` 때 다시 검사(P3) ✅. 탭 컴포넌트(`TabPage`)는 권한을 다시 보지 않으므로 역할이 바뀌는 경로는 invalidate 또는 첫 탭 이동이 필요(⚪ I-8) |
| 서버 쪽 | 화면 검사일 뿐이다. 실제 데이터 API(Phase 3~6)가 역할을 다시 검사해야 함 — backend 설계 기본 원칙과 같아서 이번 지적 대상은 아님 |

### 접근성 (라이브 영역·포커스)
| 항목 | 결과 |
|---|---|
| 오프라인 배너 라이브 영역 | `role="status"` 상시 + 안의 `Banner live="off"`만 바뀜(QA B-14 방식) ✅. 테스트가 "처음부터 빈 영역"을 확인하고 M9 변이도 잡음 |
| 상태 화면 제목 | 전체 화면·콘텐츠 영역 모두 h1 1개(콘텐츠 영역에 다른 h1 없음) ✅ |
| [다시 시도] 진행 표시·포커스 | ❌ 진행 표시가 보이지 않고, 다시 실패하면 포커스가 사라짐 → 🟡 Y-1 |
| 상태 화면 전환 뒤 h1 포커스·`document.title` | 없음 — 01-auth 8.1·11장이며 1-1 계획상 W3·M3 배정(⚪ I-10) |
| 터치 영역 | 버튼 높이 48, 요청 ID 복사 44(가상 요소) ✅ |

## 이슈

### 🟡 Y-1 [다시 시도]를 누르면 오류 화면이 즉시 스켈레톤으로 바뀌고, 다시 실패하면 포커스가 사라짐 (웹도 같음)
- 파일: `apps/mobile-web/src/states/RouteErrorState.tsx:32-40`(`useRetry`: `reset()` + `router.invalidate()`), `src/states/CommonStates.tsx:57-76`(`RetryButton`의 `isLoading`), `src/routes/_app.tsx:16`(`pendingComponent` = 탭 모양 카드 스켈레톤), `src/router.tsx:16-17`
- 문제: 브라우저(390×844) rAF 기록으로 확인했다. `offline`·`refresh-error`처럼 바로 다시 실패하는 경우, 누른 뒤 약 25ms에 오류 화면이 사라지고 약 40ms부터 약 540ms까지 **카드 스켈레톤**이 보인 다음 오류 화면이 다시 나온다.
  - ① 300ms 안에 끝나는 일인데도 로딩이 바로 보이고, `defaultPendingMinMs 500`만큼 남는다. 전체 화면 오류 → 탭 카드 모양 → 전체 화면 오류로 모양도 바뀐다.
  - ② `RetryButton`은 "다시 시도 중" 스피너를 보이도록 만들었지만, 버튼이 바로 언마운트되어 실제로는 보이지 않는다.
  - ③ 다시 실패하면 오류 화면이 **새로 마운트**된다(탐침 P1: 이전 버튼과 다른 요소). 그래서 키보드·스크린리더 사용자의 포커스가 `BODY`로 떨어지고, 같은 오류가 다시 났다는 안내도 없다.
  - 웹 mock 서버(1280×800)로 같은 순서를 재 보니 **타임라인이 같았다**. 두 앱이 같은 구조(`useErrorState`·`_app` pendingComponent)를 쓰기 때문이다.
- 근거: design-system 7.14 "300ms 안에 끝나면 표시하지 않는다(깜빡임 방지)", "버튼 동작 → 버튼 안 스피너 + 진행 문구, 버튼 크기 유지". 01-auth 11장 포커스 "화면 전환(… 상태 화면) 후 → 새 화면 h1". design-system 7.15.1 "다시 시도해서 또 실패하면 새 요청 ID로 바꿔 표시"(같은 화면에서 갱신하는 모양을 전제함).
- 확인: `?mock=offline`으로 열고 [다시 시도]에 포커스한 뒤 Enter를 누른다. 0.5초 동안 카드 스켈레톤이 보이고, 끝나면 `document.activeElement`가 BODY다. 스크래치 `retry.mjs`·`retry-web.mjs`로 재현했다.
- 수정 담당: frontend(web·mobile-web 함께). 방향은 확인 필요다. 다음 중 하나를 권장한다.
  - (가) 다시 시도하는 동안 오류 화면을 유지한다. 예: 시작 단계는 오류 경계를 풀기 전에 `auth.ensureStarted()`·세션 조회를 먼저 기다리고, 결과가 나온 뒤에 `reset()`·`invalidate()`한다.
  - (나) 최소한 오류 화면이 마운트될 때 h1(`tabIndex=-1`)로 포커스를 옮긴다.
  - 웹 코드도 바뀌므로, 이 PR에서 고칠지 1-1 W3·M3(상태 화면 h1 포커스 배정 PR)에서 함께 고칠지는 PM이 판단한다.

### 🟡 Y-2 콘텐츠 영역 L-S3a·L-S7의 [다시 시도]가 Primary — 프로토타입은 Secondary
- 파일: `apps/mobile-web/src/states/CommonStates.tsx:56-61`(`RetryButton` `variant="primary"` 고정, 주석 "모바일은 Primary(이 화면의 유일한 할 일)")
- 문제: `RetryButton`이 하나뿐이라 콘텐츠 영역(`RouteErrorState`)과 전체 화면(`FullPageRouteError`) 모두 Primary가 된다. 승인 프로토타입은 둘을 나눈다.
  - 탭 콘텐츠 L-S3a(`mobile-layout.html:376`)는 `btn-secondary`다.
  - 전체 화면 L-S7(`:411`)과 전체 화면 상태의 첫 버튼(`:403`·`:407`)은 `btn-primary`다. L-S4 [처음 화면으로](`:379`)는 secondary이고 구현과 맞다.
  - 웹은 모든 곳이 secondary다. 그래서 같은 L-S3a가 앱마다 다르고, 모바일 안에서도 프로토타입과 다르다.
- 근거: 00-layout 머리말(프로토타입 = 승인 설계의 목업), 4장 "버튼(주 1개 + 보조 1개까지)". 4장 본문에는 변형 규칙이 글로 적혀 있지 않다 → 설계 확인 Z-2.
- 수정 담당: frontend. 배치에 따라 변형을 받게 하기를 권장한다(콘텐츠 영역 Secondary, 전체 화면 Primary). Z-2가 다르게 정해지면 그 규칙을 따른다.

### 🟡 Y-3 오프라인 배너가 콘텐츠 위를 덮음 — C2 상단 바가 생기면 학원 전환·알림·내 정보 버튼을 가림
- 파일: `apps/mobile-web/src/layout/OfflineBanner.module.css:2-8`(`position: fixed; top: env(safe-area-inset-top, 0)`, 자리 비움 없음)
- 문제: 390 폭에서 배너가 2줄이라 0~68px을 차지한다. 콘텐츠를 밀지 않고 덮어서, 지금은 탭 화면 상태 화면의 아이콘 원 윗부분이 가려진다(스크린샷 `offline-banner-tab.png`). C2에서 상단 바(56, 학원 전환 버튼·알림·내 정보 44×44)가 생기면, 오프라인인 동안 그 버튼들이 배너 밑에 깔린다. 셸 밖 iOS에서는 배너 위 안전 영역(상태 표시줄)으로 스크롤된 콘텐츠가 비친다.
- 근거: 00-layout 4장 L-S7 "화면 최상단 고정". 프로토타입 `mobile-layout.html:221`은 배너를 상단 바·자녀 칩 **다음, 콘텐츠 앞에 흐름 안으로** 두고, `:363` 메모도 "상단 바 아래 고정 warning"이다. 두 표현이 달라서 설계 확인 Z-1로 올린다. 웹(`top: 0` 덮기)은 PR B에서 통과했지만, 모바일은 상단 바 버튼이 터치 대상이라 영향이 더 크다.
- 수정 담당: frontend. 상단 바가 생기는 C2에서 Z-1 결과에 맞춰 정리해도 된다(PM 판단). 지금 범위에서는 차단 요소가 아니다.

### 🟡 Y-4 오프라인 배너가 앱에 붙어 있는지 확인하는 테스트 없음
- 파일: `apps/mobile-web/src/routes/__root.tsx:23`, `src/layout/OfflineBanner.test.tsx`
- 문제: `OfflineBanner.test`는 컴포넌트를 따로 렌더한다. 그래서 루트 레이아웃에서 `<OfflineBanner />`를 빼도 40개 테스트가 모두 통과한다(변이 M10). L-S7 배너는 00-layout 4장의 필수 상태인데, 회귀를 잡는 장치가 없다.
- 근거: 0-5 계획 4장 "`onlineManager`를 L-S7 배너와 연결", CLAUDE.md "테스트 누락" 검사 항목.
- 확인: 스크래치 사본에서 `__root.tsx`의 `<OfflineBanner />` 한 줄을 지우고 `vitest run`을 돌리면 40/40 통과한다.
- 수정 담당: frontend. `startup.test`에 "`renderApp('/attendance')` → `onlineManager.setOnline(false)` → 배너 문구가 `main` 밖에 보임" 1건 추가를 권장한다(탐침 P4가 그대로 쓸 수 있는 형태).

### 🟡 Y-5 웹과 거의 같은 사본 4벌 — 같은 수정(Y-1 등)을 두 번 해야 함
- 파일: `apps/mobile-web/src/layout/OfflineBanner.tsx`(웹과 주석 한 줄만 다름)·`OfflineBanner.module.css`(`top`만 다름), `src/states/CommonStates.tsx`(문구 "원장님"/"운영자", viewerRole, 버튼 변형만 다름), `src/states/RouteErrorState.tsx`(`useRetry` 같음), `src/states/errors.ts`
- 문제: 약 230줄이 `apps/web`의 같은 파일과 구조가 같다. Y-1(다시 시도 포커스)·Y-2(버튼 변형)처럼 오류 화면 동작을 고치면 두 곳을 함께 바꿔야 하고, 한쪽이 빠지기 쉽다. 이번 검사에서도 Y-1이 웹에 그대로 있었다.
- 근거: CLAUDE.md 검사 항목 "코드 품질: 중복", 0-5 계획 Q5(app-core = 두 앱 공용 코드를 한 곳에서 고치고 한 번 테스트).
- 수정 담당: frontend. `OfflineBanner`·`RetryButton`·`useRetry`·`ForbiddenRouteError`를 app-core(비UI)·ui(모양)로 옮기고 문구만 앱에서 넘기는 방식을 권장한다. 웹 코드도 건드리므로 C1-2 Y-2와 같은 시점(1-1 F2·M3)에 묶어도 된다(PM 판단).

### ⚪ 참고
- **I-1 루트 `errorComponent`는 시작 오류를 그리지 않음** — `__root.tsx:11-12` 주석은 "레이아웃 밖(시작 단계)에서 난 오류"라고 하지만, 시작 오류는 `_app`·`/status` 자기 `errorComponent`가 그린다. 루트를 지워도 테스트가 모두 통과한다(변이 M3). 루트 것은 루트 컴포넌트 자체 오류용 방어로만 남는다. `/login`에는 `errorComponent`가 없어서, 1-1 M2에서 `beforeLoad`(이미 로그인 → 판정 이동, `ensureStarted`)를 넣으면 시작 오류가 기본값(콘텐츠 영역형, 전체 화면 틀·main 없음)으로 그려진다. 웹 `/login`도 같다. **M2·W1 때 `/login`에 `FullPageRouteError`가 들어가는지 확인.**
- **I-2 `useRetry`의 `auth.reset()`·경계 `reset()`은 지금 경로에서 효과가 없음**(변이 M11·M12 미검출) — 시작 오류는 `ensureStarted`의 catch가 이미 기억을 지우고, 토큰이 있으면 `start()`가 재발급 없이 돌아오며, `invalidate()`가 오류 상태를 푼다. 방어 코드로 남겨도 되지만 테스트가 이것을 보장하지는 않는다.
- **I-3 없는 주소(L-S3b)는 로그인 여부와 상관없이 전체 화면이고 API를 부르지 않음**(P2) — 웹과 같다. 00-layout 4장은 모바일 상태 화면을 "상단 바와 탭 바 사이"에 두고 전체 화면은 "학원 단위로 막힌 상태"만이라고 하지만, 없는 주소는 레이아웃이 정해지지 않은 경로라 지금 방식도 말이 된다. C2(상단 바)·C3(`tabBar.set visible`) 때 이 화면의 셸 탭 바 표시 여부를 함께 정할 것.
- **I-4 [다시 시도] 성공 테스트의 시간 여유** — `startup.test.tsx:116-121` L-S3a 테스트가 쿼리 자동 재시도(약 1초) 때문에 1.5초 걸린다. `findByRole` 4초 + 기본 `testTimeout` 5초라 여유가 작다. 병렬 5회는 모두 통과했다. C1-2 I-5처럼 turbo 병렬 부하가 커지면 먼저 흔들릴 후보다.
- **I-5 PR 크기** — 715줄(docs 14 포함)·docs 제외 701줄로 frontend 기록과 같다. 생성물은 따로 계산.
- **I-6 기준 브랜치** — HEAD `035306b`, origin/main `92e36f3`(PR #31, docs만). 이 PR 파일과 겹치지 않는다. 이 보고서와 QA 메모리 갱신은 이 작업 폴더에 썼고, `docs/qa/memory.md`는 PR #31이 바꾼 줄과 떨어진 위치에만 더했다. `git merge-file`로 main 쪽과 3방향 병합을 모의해 보니 충돌 0이었다.
- **I-7 기존 경고** — mobile-web lint 경고 1(`src/test/render.tsx:7`), prettier `tsconfig.json` 1(둘 다 이번 변경 밖).
- **I-8 탭 컴포넌트는 권한을 다시 보지 않음** — `tab-page.tsx`는 `_app`·탭 검사를 통과했다고 가정한다. 세션 캐시만 바꾸고 `router.invalidate()`를 빠뜨리는 경로가 생기면, 옛 탭 화면이 그대로 남는다(예: M3 학원 전환은 첫 탭 이동이 설계 3.3에 있음). M3 검사 때 확인.
- **I-9 남은 미사용 도우미** — `FullPageLayout onBack`·`PreparingState size='compact'`(C1-4·C2용, frontend 메모리에 기록).
- **I-10 이번 범위 밖으로 확인된 것** — 시작 재발급 429 → L-S3a(2.5 요청 제한 화면은 1-1 F2·M2), 사용 중 재발급 403 → L-S3a(PM 결정 M3), 상태 화면 전환 뒤 h1 포커스·`document.title`(01-auth 8.1·11장, 1-1 W3·M3), 복귀 배너 아이콘 `circle-check`(D-5 표에 없음, 웹과 같음).
- **I-11 요청 ID 형식 검사 없음(app-core, 기존)** — 비지 않은 문자열이면 그대로 받는다. 화면에는 8자리만 보이고 이스케이프되므로 보안 문제는 아니다. 복사 실패 때만 전체 값을 보이는데, 비정상적으로 길면 그 줄이 길어진다. 필요하면 길이 상한(예: 64자)을 둘 수 있다.

## 설계 확인 (PM → 사용자·designer)
- **Z-1 모바일 오프라인 배너 위치** — 00-layout 4장 L-S7 표는 "화면 최상단 고정"이다. 모바일 프로토타입(`mobile-layout.html:221`·`:363`)은 "상단 바 아래 고정"이고, DOM에서 상단 바·자녀 칩 다음, 콘텐츠 앞에 흐름 안으로 놓여 콘텐츠를 민다. 구현은 표를 따라 화면 맨 위를 덮는다(Y-3). C2에서 상단 바를 만들기 전에 다음 두 가지를 designer가 정해 주면 된다. ① 상단 바 위인가 아래인가 ② 콘텐츠를 미는가 덮는가.
- **Z-2 상태 화면 [다시 시도] 버튼 변형·아이콘** — 00-layout 4장 본문에는 변형 규칙이 없다. 프로토타입은 콘텐츠 영역 L-S3a를 Secondary, 전체 화면 L-S7을 Primary로 그리고, 둘 다 `refresh` 아이콘을 붙인다. 구현은 웹 = 모두 Secondary·아이콘 없음, 모바일 = 모두 Primary·아이콘 없음이다. design-system 7.18 아이콘 표에는 `refresh` 계열이 없다. "콘텐츠 영역 Secondary / 전체 화면 Primary"와 아이콘 사용 여부를 문서에 한 줄로 정해 주면, 두 앱이 같은 규칙을 따를 수 있다(Y-2).

## 재검사
- **불필요.** 🟡 5건은 수정 여부와 시점을 PM이 정한다. Y-1·Y-2·Y-5는 웹 코드도 함께 바뀌는 문제다. 이 PR에서 고치면 그 부분만 확인한다(Y-1은 브라우저 타임라인 재측정, Y-4는 변이 M10 재실행).
- 다음 검사 때 확인할 것
  - C1-4: `/status` 자리 문구 교체, 모바일 원장·강사 전용 상태 → L-S9 방어
  - C2: Y-3·Z-1 배너 위치, I-3 없는 주소 화면의 상단 바·탭 바
  - M2·W1: I-1 `/login` errorComponent, 429 요청 제한 화면
  - M3: I-8 전환 뒤 권한 재검사, 상태 화면 h1 포커스·`document.title`(Y-1과 함께)
