# 프론트엔드 기술 선정 (Phase 0-1)

> 문서 상태: 승인됨 (2026-12-01) · 담당: frontend
> 범위: `apps/web`(원장·강사·운영자), `apps/mobile-web`(학부모·학생, 셸 웹뷰), 필요 시 `packages/*` 신설 제안
> 기준: `docs/pm/requirements.md`(승인됨), `docs/pm/roadmap.md`(승인됨), `docs/designer/design-system.md`(승인됨), `docs/designer/screens/00-layout.md`(승인됨)
> 2026-12-01 사용자 결정으로 확정했다(10장 결정 기록). 미결 항목은 11장. 실제 설치·코드 작성은 0-5 앱 골격 구현 계획(②) 승인 후에 한다.

---

## 0. 요약

| # | 항목 | **채택** (2026-12-01) | 검토한 대안 |
|---|---|---|---|
| 1 | 라우팅 | **TanStack Router 1.x** (파일 기반 + Vite 플러그인, 타입 안전 경로·검색 파라미터) | React Router 8 (데이터 모드) |
| 2 | 서버 데이터 패칭·캐시 | **TanStack Query 5** + **자체 `fetch` 래퍼**(토큰 재발급 단일화) | SWR 2 / HTTP는 ky 2 |
| 3 | 클라이언트 상태 | **서버 상태는 Query, URL 상태는 라우터, 남는 UI 상태만 Zustand 5** | React Context만 사용 |
| 4 | UI 구현 | **CSS 변수(토큰) + CSS Modules** + **React Aria Components**(웹 중심, shadcn 관례만 차용 — 5.5 혼합안 B) + 아이콘 **Lucide** + 토스트 직접 구현 + `@react-aria/optimize-locales-plugin`(ko-KR) + `packages/ui` 신설(처음엔 토큰 CSS·글꼴) | shadcn/ui + Tailwind v4 / Base UI |
| 5 | 폼·검증 | **React Hook Form 7 + Zod 4**(`@hookform/resolvers`), 검증 스키마는 `packages/shared` 공유 방향 동의 — **backend 0-3 검토 후 확정(미결)** | TanStack Form / Valibot |
| 6 | 테스트 | **Vitest 4.1.x(api와 동일) + Testing Library + MSW 3**(컴포넌트·훅), **Playwright**(E2E) | Vitest Browser Mode |

Node: **모노레포 전체 Node 24 LTS로 상향 완료**(main `268dd9a`, `.nvmrc` 24, 루트 `engines` `>=24.11`). 이 문서의 PoC는 Node 22.16에서 돌렸으므로 **0-5에서 Node 24로 재확인**한다. 8장 참고.

---

## 1. 확인 방법

- 설치된 버전(저장소 `node_modules`, 2026-12-01): react 19.3.0, vite 8.4.0, typescript 6.0.3, @vitejs/plugin-react 6.3.0, vitest 4.1.12(api), oxlint 1.96.0, expo 58.1.0.
- 최신 버전·peerDependencies·engines: `npm view`로 레지스트리 조회(2026-12-01).
- **스크래치 PoC**(프로젝트 밖 임시 폴더, 프로젝트 `package.json` 수정 없음): 저장소와 같은 조건(TS 6.0.3 `strict` + 저장소 `tsconfig.app.json` 옵션 — `verbatimModuleSyntax`·`erasableSyntaxOnly`·`moduleResolution: bundler`, Vite 8.4.0, React 19.3.1, ESM)에서 아래를 확인했다.

| 확인 | 결과 |
|---|---|
| `tsc` (TS 6.0.3 strict) — TanStack Router(파일 기반·`createRootRouteWithContext`·`beforeLoad` 리다이렉트·`validateSearch`(zod)·`loader`+`ensureQueryData`), React Router 8(`createBrowserRouter`·loader), TanStack Query 5, Zustand 5, Zod 4, RHF 7 + zodResolver, React Aria Components, Radix, Lucide, ky 2 | **통과** (오류 0) |
| TanStack Router 타입 안전성 — 없는 경로 `/memberz`, 잘못된 검색 파라미터 | `tsc`가 **컴파일 오류로 잡음** |
| `vite build` (Vite 8 + `@tanstack/router-plugin` 자동 코드 분할) | **통과**, 경로별 청크 분리 확인 |
| Vitest 4.1.12 + jsdom 31 + Testing Library 16 + user-event 14 — RHF `mode: 'onTouched'`로 blur 시 에러 표시 | **통과** |
| Vitest + MSW 3 — 동시 요청 3개가 401 → 재발급 **1회**만 호출 후 재시도(단일화 패턴) + TanStack Query | **통과** |
| 최소 사용 시 번들 크기(gzip, React+ReactDOM만 65.8KB 기준 증가분) | RAC Dialog **+25KB**, Radix Dialog **+9KB**, TanStack Router+Query **+32KB**, React Router 8 **+30KB** |

- PoC는 "설치·컴파일·기본 동작" 확인이다. 실제 화면 수준(학원 전환·셸 브리지 연동)은 0-5 골격에서 다시 확인한다.

---

## 2. 라우팅 (web · mobile-web)

### 2.1 요구 조건 (승인된 설계에서)
- 역할별 메뉴·진입(원장 ⊃ 강사, 운영자 `/admin/*` 별도 영역 — 00-layout 2.2·2.5), 권한 가드(L-S4 권한 없음은 **콘텐츠 영역 안**에 표시).
- 학원 단위로 막힌 상태(L-S5 승인 대기·L-S6 반려/정지·L-S9 소속 없음)는 **내비 없이 전체 화면** — 레이아웃 바깥에서 분기해야 한다.
- 탭·페이지 번호·필터를 **URL에 반영**(design-system 7.8, 7.16) → 검색 파라미터를 많이 쓴다.
- 로딩 스켈레톤은 **300ms 안에 끝나면 표시 안 함**(7.14).
- 모바일: 웹뷰 1개 + 셸 탭 선택 시 **브리지로 경로 이동**, 하위 화면 진입 시 탭 바 숨김 알림, 탭별 스크롤 위치(00-layout 3.5).

### 2.2 후보 비교

| | **A. TanStack Router 1.170** | B. React Router 8.5 (데이터 모드) | C. React Router 7.18 |
|---|---|---|---|
| 경로·링크 타입 안전 | **기본 제공**(없는 경로·잘못된 파라미터 = 컴파일 오류, PoC 확인) | 데이터 모드에서는 제한적(경로 문자열 타입 생성은 프레임워크 모드 중심) | B와 같음 |
| 검색 파라미터(URL 상태) | **스키마 검증 내장**(`validateSearch` + Zod, 기본값·잘못된 값 보정 `.catch`) | `useSearchParams` 문자열 직접 파싱 | 같음 |
| 권한 가드·전체 화면 상태 | `beforeLoad`에서 컨텍스트(인증·활성 학원) 검사 → `redirect`/에러 경계, 레이아웃 없는 경로 그룹(`_` 접두) | loader·middleware에서 처리 가능 | 같음 |
| 데이터 패칭 연동 | `loader`에서 `queryClient.ensureQueryData` — Query와 공식 연동 | loader 가능, Query와는 직접 연결 | 같음 |
| 300ms 규칙 | `defaultPendingMs`·`pendingMinMs` 설정으로 바로 대응 | 직접 구현(`useNavigation` + 타이머) | 같음 |
| 스크롤 복원 | 내장(`scrollRestoration`) | `<ScrollRestoration>` | 같음 |
| 코드 분할 | Vite 플러그인 자동 분할(PoC 확인) | 수동 `lazy` | 같음 |
| Node 요구 | `>=20.19` / 플러그인 `>=22.12` — Node 24 OK | **`>=22.22.0`** — (조사 당시 `.nvmrc` 22.12에서 경고, Node 24 상향 후 해소) | OK |
| TS 6 | 공식 문구 없음("최근 TS 5개 마이너 지원" 정책), **PoC 통과** | PoC 통과 | 확인 안 함 |
| 지원 수명 | 1.x 유지, 마이너 매우 잦음 | 최신 메이저(연 1회 메이저 계획) | 보안 수정만(v8 출시 후) |
| 번들 증가 | +32KB(Query 포함) | +30KB | 비슷 |

### 2.3 추천: **A. TanStack Router** (web·mobile-web 동일)
- 근거: 이 프로젝트는 URL에 상태를 많이 싣고(탭·페이지·필터, 자녀 선택 등), 역할·학원 상태에 따른 분기가 많다. 경로와 검색 파라미터가 컴파일 시점에 검사되면 tester의 "잘못된 주소·파라미터" 케이스를 구조적으로 줄일 수 있다. Query와의 공식 연동, 300ms 규칙, 자동 코드 분할이 설정만으로 된다. **사용자가 React Router와 비교 후 채택(Q1).**
- 구조(0-5에서 확정): 루트 컨텍스트 = `{ queryClient, session }` → 경로 그룹 `/_auth`(로그인 등, 내비 없음) · `/_blocked`(L-S5·L-S6·L-S9 전체 화면) · `/_app`(사이드 내비 레이아웃, `beforeLoad`에서 소속 상태 검사) · `/admin`(운영자 레이아웃). 권한 없음(L-S4)은 리다이렉트하지 않고 콘텐츠 영역에 상태 화면을 그린다.
- 모바일: 셸 탭 선택 이벤트 → `router.navigate`, 경로 변경 구독 → 셸에 "탭 화면/하위 화면" 알림. 브리지 메시지 설계는 0-5 계획에서 별도 제안.
- 리스크
  - 마이너 버전이 매우 자주 올라간다 → **정확한 버전 고정**(`^` 대신 고정 또는 `~`) + 의도적으로 올리기.
  - 생성 파일 `routeTree.gen.ts`를 lint·format에서 제외해야 한다.
  - TS 6 공식 지원 문구가 없다(PoC는 통과). TS를 올릴 때마다 확인.
  - 팀(에이전트) 학습 비용 — React Router보다 자료가 적다.
  - 탭별 스크롤 위치: 웹뷰 1개 구조에서는 경로별 스크롤 복원으로 대응. "탭 A의 하위 화면을 연 채 탭 B로 갔다가 돌아오면 그 하위 화면 유지" 같은 탭별 스택은 웹뷰 1개로는 어렵다 → 필요 여부는 0-5에서 designer 확인(00-layout 3.5가 요청한 제약 보고).

---

## 3. 서버 데이터 패칭·캐시

### 3.1 요구 조건
- JWT access 1h / refresh 7d, 토큰에 활성 `academy_id`. 학원 전환 = 토큰 재발급(00-layout 2.3).
- 재발급 실패 = L-S8(로그인 화면 + 배너). 동시 요청이 여러 개 401을 받아도 **재발급은 1번만**.
- 학원 전환 시 이전 학원 데이터가 화면에 남으면 안 된다(학원 경계).
- 섹션 단위 로딩·에러·다시 시도(7.14·7.15), 무한 스크롤(모바일 7.16), 네트워크 끊김 후 자동 재조회(L-S7), 셸 `app.resumed` 이벤트 시 재조회.

### 3.2 후보 비교 (캐시 계층)

| | **A. TanStack Query 5.108** | B. SWR 2.5 | C. 라우터 loader만 |
|---|---|---|---|
| 캐시 무효화 | 키 접두사 단위 `invalidateQueries`/`removeQueries`, `clear()` | 키 단위 `mutate`, 필터 함수 | 없음(경로 이동마다 재요청) |
| 변경(저장·발송) | `useMutation`(pending·error·성공 후 무효화) | 직접 구현 | action/직접 구현 |
| 무한 스크롤 | `useInfiniteQuery` | `useSWRInfinite` | 직접 |
| 온라인 복귀·포커스 재조회 | `onlineManager`·`focusManager` — 셸 `app.resumed`를 연결 가능 | 내장 | 없음 |
| 라우터 연동 | TanStack Router 공식 패턴(PoC 확인) | 가능 | — |
| React 19·TS 6 | peer `react ^18 \|\| ^19`, PoC 통과 | peer 확인 안 함 | — |

### 3.3 추천: **A. TanStack Query 5**
- 학원 경계: 모든 학원 데이터의 쿼리 키 첫 부분을 `['academy', academyId, ...]`로 고정(키 팩토리 한 곳). 전환 성공 시 `queryClient.clear()` → 라우터 무효화 → 새 역할의 첫 화면으로 이동. 학원과 무관한 데이터(`['me']`, 서비스 알림 등)도 전환 시 새로 받는다(단순성 우선).
- 리스크: 캐시 시간·재시도 기본값(실패 시 3회 재시도)이 에러 화면 표시를 늦춘다 → 4xx는 재시도 안 함, 5xx만 1회로 기본값을 정한다. Query 6 메이저가 나오면 이전 비용.

### 3.4 HTTP 클라이언트

| | **A. 자체 `fetch` 래퍼** | B. ky 2.2 | C. axios 1.21 (레거시) |
|---|---|---|---|
| 의존성 | 0 | 1개(작음) | 1개 |
| 재발급 단일화 | 직접 작성(~수십 줄, PoC로 패턴 확인) | `afterResponse` 훅에서 직접 작성 | 인터셉터에서 직접 작성 |
| 타임아웃·재시도 | `AbortSignal.timeout` **(2026-12-15 변경: WebKit B-3 → AbortController + 타이머, `request-signal.ts`)** | 내장 | 내장 |
| 비고 | 백엔드 0-3 에러 형식에 맞춘 오류 객체를 한 곳에서 만든다 | v2에서 옵션 이름이 바뀜(`prefixUrl`→`prefix`, 훅 인자 형태 변경 — PoC에서 확인) | 2026-03 npm 계정 탈취로 악성 버전(1.14.1·0.30.4) 배포 이력 |

- 추천: **A. 자체 `fetch` 래퍼** — 어차피 재발급 단일화·에러 형식 변환·활성 학원 처리는 직접 짜야 하고, 남는 기능(타임아웃)은 표준 API로 충분하다. 의존성을 하나 줄인다.
- 레거시에서 고칠 점(`legacy/AcademyDiary_WEB/src/api/axios.js`): access 토큰을 `localStorage`에 저장, 만료를 **403**으로 판단(새 설계에서 403은 "권한 없음" L-S4), 재발급 단일화·무한 재시도 방지 없음.
- **backend 확인 필요 (0-3)**: 토큰 저장 위치(웹: access는 메모리 + refresh는 httpOnly 쿠키 권장 / 모바일 웹: refresh를 브리지 `secureStore`에 저장 권장), 만료 응답 코드(401 + 오류 코드), 재발급·학원 전환 엔드포인트, 에러 응답 형식(요청 ID 포함 여부 — 7.15 🔧), 페이지네이션 형식(7.16).

---

## 4. 클라이언트 상태 관리

### 4.1 무엇을 어디에 두나 (추천 규칙)
| 상태 | 위치 |
|---|---|
| 서버 데이터(구성원·강의실·알림·내 정보·소속 학원 목록) | TanStack Query |
| 탭·페이지·필터·정렬·검색어 | URL(라우터 검색 파라미터) |
| access 토큰 | 메모리(HTTP 래퍼 모듈 안) — 화면 렌더링에 쓰지 않음 |
| 활성 학원·역할 | 토큰/서버 응답(`me`·소속 목록 쿼리)에서 **파생** — 따로 저장하지 않음(이중 진실 방지) |
| 사이드 내비 접힘(1024~1279, "선택 기억" — 00-layout 2.4), 학부모 선택 자녀(탭 이동 시 유지 — 3.1), 토스트 큐, 네트워크 상태 | 전역 UI 상태 (아래 도구) |
| 폼 입력 | 폼 라이브러리(5장) |

### 4.2 후보 비교 (전역 UI 상태 도구)

| | **A. Zustand 5.1** | B. Jotai 3.0 | C. React Context만 |
|---|---|---|---|
| 크기·의존성 | 매우 작음 | 작음 | 0 |
| 구독 단위 | 선택자 단위(불필요한 리렌더 없음) | 원자 단위 | Provider 아래 전체 리렌더 |
| 영속화(내비 접힘 기억) | `persist` 미들웨어 | `atomWithStorage` | 직접 |
| React 밖 접근(HTTP 래퍼·브리지 이벤트에서) | **가능**(`getState`) | store 객체로 가능 | 불가 |
| 비고 | — | Node `>=22.12` 명시 | 상태 몇 개뿐이면 충분 |

### 4.3 추천: **A. Zustand 5**
- 근거: 전역 UI 상태가 몇 개 안 되지만 브리지 이벤트(셸 → 웹)·HTTP 래퍼처럼 React 밖에서 읽고 쓰는 곳이 있다. 사용 범위를 위 표의 "전역 UI 상태"로 **제한**하는 규칙을 함께 둔다.
- 리스크: 서버 데이터를 store에 복사하는 습관이 생기면 캐시와 어긋난다 → qa 검사 항목에 추가 제안.
- 대안 C(React Context만)도 검토했으나 **Zustand로 결정**(Q5).

---

## 5. UI 구현 방식

### 5.1 토큰을 코드로

| | **A. CSS 변수 + CSS Modules** | B. Tailwind CSS 4.3 | C. vanilla-extract 1.21 |
|---|---|---|---|
| 설계 문서와 일치 | 토큰 이름이 이미 CSS 변수 전제(`--color-text-primary` 등, design-system 10장) → **그대로** | `@theme`에 CSS 변수로 매핑 가능, 클래스 이름 체계가 따로 생김 | TS 객체 → CSS 변수 생성 |
| 의존성·빌드 | **Vite 내장**, 추가 0 | `@tailwindcss/vite`(peer `vite ^8` 지원) | Vite 플러그인(peer `vite ^8` 지원) |
| 웹/모바일 크기 차이 | 공통 토큰 + 제품별 덮어쓰기 파일 | 제품별 테마 | 제품별 테마 |
| 상태 스타일(hover·focus-visible·disabled, `prefers-reduced-motion`) | 일반 CSS | 변형 접두사 | 일반 CSS |
| 학습·리뷰 | 쉬움 | 클래스가 길어짐, qa가 토큰 외 값 사용을 잡기 어려움 | TS 타입으로 토큰 오타 방지 |
| 리스크 | 토큰 이름 오타를 컴파일러가 못 잡음 → stylelint 규칙 또는 토큰 목록 검사 스크립트 | 임의값(`p-[13px]`)으로 토큰 우회 가능 | 빌드 플러그인 의존, 패키지 공유 시 설정 복잡 |

- 추천: **A** — 설계가 CSS 변수를 전제로 하고, 추가 도구 없이 시작할 수 있다. 다크 모드(1차 제외)도 의미 토큰 값만 바꾸면 된다.
- 글꼴: Pretendard woff2 자체 호스팅(설계 4.1). npm `pretendard` 1.3.9(2023-11)를 쓰거나 공식 배포 파일을 저장소에 넣는 방식 — 0-5에서 결정(라이선스 OFL 전문 포함).

### 5.2 접근성 있는 headless 컴포넌트

설계가 요구하는 것: 모달 포커스 가두기·복귀·Esc(7.9), 바텀시트 아래로 끌어 닫기(7.9), 웹 날짜 입력 "직접 타이핑 + 달력 팝오버"(7.4, `2026. 12. 3.` 형식), 표 정렬 `aria-sort`·전체 선택 indeterminate(7.5), 드롭다운 검색(7.3), 토스트 `role="status"`(7.12), 툴팁, 메뉴.

| | **A. React Aria Components 1.22** | B. Base UI 1.9 | C. Radix(`radix-ui` 1.8) | D. 직접 구현 |
|---|---|---|---|---|
| 범위 | 넓음: Dialog/Modal, **Sheet(스와이프 방향 지정)**, DateField·DatePicker·Calendar, Table(정렬·선택), ComboBox, Menu, Tooltip, Toast | 넓음(35개 안팎), 날짜 관련은 `date-fns` peer | 기본 프리미티브, **날짜 선택기 없음** | 전부 직접 |
| 한국어 로캘 | `I18nProvider locale="ko-KR"` — 날짜 표시·스크린리더 안내 지역화 내장 | 확인 안 함 | 해당 없음 | 직접 |
| 접근성 품질 | 가장 깊음(Adobe 제품군 사용) | 좋음(1.0 안정판, 2026) | 좋음 | qa·tester 부담 큼 |
| 유지 상태 | 활발 | 활발(shadcn/ui 기본값으로 채택 보도) | 유지되나 **개발 속도 둔화** 보도 | — |
| 번들(최소 Dialog) | +25KB gzip | 측정 안 함 | +9KB gzip | 0 |
| 주의 | Toast는 아직 **`UNSTABLE_`** 이름(1.22.1 타입 정의 확인), Sheet는 신규 — 성숙도 확인 필요 | | | |

- 추천: **A. React Aria Components** — 특히 웹의 날짜 직접 입력·달력, 표 정렬·선택, 모달·메뉴 접근성을 설계 규칙대로 맞추기 가장 쉽다. 스타일은 전부 우리 CSS(토큰)로 입힌다(RAC는 스타일 없음, `data-*` 상태 속성 제공).
- 모바일 웹은 설계상 **기기 기본 선택기**(`select`·`input type="date"`)를 우선하므로 RAC 사용을 최소화한다(바텀시트·확인 대화상자 정도). 첫 로딩 크기에 민감하므로 경로별 코드 분할에 맡긴다.
- 토스트: RAC Toast가 `UNSTABLE_`이므로 **토스트는 직접 구현**(동시 1개·4/6초·hover 정지 규칙이 단순)하고 안정화되면 교체 검토.
- 리스크: 번들 크기(위 측정), API가 장황함(래핑 컴포넌트 계층 필요), Sheet 성숙도 미확인 → 0-5에서 바텀시트 시제품으로 확인.

### 5.3 아이콘 (design-system 7.18 🔧)
- 추천: **Lucide**(`lucide-react` 1.85, ISC, 아이콘별 import로 트리 셰이킹, stroke 2 기본·조절 가능). Tabler(`@tabler/icons-react` 3.54, MIT)는 아이콘 수가 더 많지만 필요한 범위는 Lucide로 충분.
- 셸 네이티브 탭 바에도 같은 아이콘이 필요하다(00-layout 3.5) → `lucide-react-native` 사용 여부는 셸 탭 바 구현 때 확인(**확인 필요**, `react-native-svg` 의존 가능성).

### 5.4 web ↔ mobile-web 공유 — `packages/ui` 신설 (Q4 결정: 신설, `tsc` + CSS 복사)
- 공유할 것: ① 토큰 CSS(원시·의미 토큰 + 제품별 크기 덮어쓰기), ② 글꼴 파일, ③ 상태 라벨·색 매핑(design-system 6.1 🔧 — 다만 상태 **값** 자체는 `@academy/shared` 소유이므로 위치는 backend 협의), ④ 공통 컴포넌트(Button·Badge·Spinner·Skeleton·EmptyState·ErrorState·Banner 등 크기만 토큰으로 다른 것).
- 단계 제안
  1. 0-5: `packages/ui`에 **토큰 CSS·글꼴만**(빌드 불필요, `exports`로 CSS 파일 노출).
  2. 공통 컴포넌트가 두 앱에서 실제로 겹칠 때 컴포넌트 추가.
- 걸리는 점: 현재 규칙은 "`packages/*`는 `tsc`로 `dist`를 만들어 소비"다. TSX + CSS Modules 컴포넌트는 `tsc`가 CSS를 복사하지 않으므로 (a) tsc + CSS 복사 단계 추가, (b) Vite 라이브러리 모드 빌드, (c) 이 패키지만 소스(`src`)를 직접 소비(빌드 없음) 중 하나가 필요 → **(a) `tsc` + CSS 복사로 결정**(Q4).
- 대안: 신설하지 않고 각 앱에 토큰 파일을 복사(중복·불일치 위험).

### 5.5 (요약표 4번) UI 구현 비교 PoC — shadcn/ui(+Tailwind) vs React Aria Components(+CSS 변수·CSS Modules)

> 2026-12-01 추가. 결론: 추천 유지 → **사용자가 혼합안 B로 결정(Q7)**: React Aria Components + CSS 변수 + CSS Modules, shadcn 관례만 차용. PoC 실행 환경은 Node 22.16(0-5에서 Node 24 재확인).

#### 5.5.1 확인 방법
- 스크래치 폴더(프로젝트 밖)에 pnpm 워크스페이스(`node-linker=hoisted`)를 만들어 저장소와 같은 조건으로 비교했다: TS 6.0.3 + 저장소 `tsconfig.app.json` 옵션(`strict`·`verbatimModuleSyntax`·`erasableSyntaxOnly`·`noUnusedLocals`·`moduleResolution: bundler`), Vite 8.4.0, React 19.3.1, Vitest 4.1.12 + jsdom 29.1.1 + Testing Library 16.3.3 + user-event 14.6.13, **Node 22.16.0**.
  - 구성: `packages/tokens`(design-system 3~5장 토큰을 plain CSS 변수로 + 모바일 덮어쓰기 파일) · `packages/ui-rac` · `packages/ui-shad` · `apps/web-rac`·`apps/mweb-rac`·`apps/web-shad`·`apps/mweb-shad`(모의 web·mobile-web).
  - 두 방식 모두 같은 조각을 만들었다: 버튼 5변형·3크기·disabled·loading / 모달 + 확인 대화상자 / 날짜(달력 팝오버 + 직접 입력) + 생년월일 8자리 칸 / 표(정렬·행 선택·일괄 동작 바) / 모바일 학원 선택 바텀시트.
- shadcn CLI 4.23.1(`npx shadcn@4.23.1`)은 비대화형으로 실행했다: `init -t vite --monorepo -b radix -p nova -y`(프리셋 질문은 `-p`로 넘김), `add button dialog alert-dialog calendar popover table checkbox drawer input label field -y`. CLI는 `https://ui.shadcn.com/r/styles/<style>/<item>.json`에서 코드를 받는다. **받은 12개 파일을 열어 확인**: 네트워크 호출·`eval`·`dangerouslySetInnerHTML`·전역 DOM 조작 없음. 다만 아래 5.5.3의 문제(영어 문구, 토큰과 다른 기본값)가 있다.
- 버튼 모양은 **Playwright로 계산된 스타일을 비교**했다: 카탈로그(`docs/designer/prototypes/00-foundation/design-system.html`)의 버튼 8종(Primary 기본·hover·disabled, Secondary, Danger, Danger-outline, sm, lg) × 8속성(높이·좌우 여백·반경·배경색·글자색·테두리색·글자 크기·굵기).

#### 5.5.2 결과 요약표

| 항목 | **React Aria Components 1.22.1 + CSS Modules** | shadcn/ui 4.23.1 (radix-nova) + Tailwind 4.3.5 |
|---|---|---|
| 호환성 (tsc·vite build·vitest) | **통과** (컴포넌트 테스트 8/8) | **통과** (컴포넌트 테스트 8/8 + cn 설정 테스트 1) — 단 생성 코드를 고친 뒤. 손대지 않은 `--base aria` 생성 코드는 `noUnusedLocals`에서 TS6133 오류 |
| 버튼 모양 일치 (카탈로그 대비 64개 값) | **64/64 일치** | **64/64 일치** — 단 `cn` 설정 전에는 sm 버튼 글자색이 틀림(아래 함정 ①) |
| 접근성 (Testing Library로 확인) | 모달: `role=dialog`·`aria-labelledby`·초기 포커스·Tab 가두기·Esc·**연 버튼으로 포커스 복귀** 모두 기본 동작. 확인 대화상자 `role=alertdialog`. 표: `aria-sort`, 전체 선택 indeterminate, 행 선택, **화살표 키 격자 이동** 기본. 시트: `dialog`+제목, `listbox`/`option aria-selected` | 모달: 대부분 기본(Radix). **단 Trigger 없이 제어형으로 열면 닫힐 때 포커스가 돌아가지 않음**(테스트로 재현) → 직접 보완 코드 필요. 표: shadcn Table은 스타일된 `<table>`뿐 → 정렬·`aria-sort`·선택·indeterminate 직접 구현. 달력은 `autoFocus`를 줘야 열릴 때 선택일로 포커스 |
| 날짜 직접 입력 (7.4) | **DateField 내장** — 숫자 `20120315`를 연속 입력하면 연·월·일이 채워짐(테스트 확인). `shouldForceLeadingZeros`로 `03` 표시 가능 | **없음** — 날짜 입력 칸·파싱·검증을 직접 작성(react-day-picker는 달력만) |
| 생년월일 8자리 칸 | 두 방식 공통 로직(`2012. 03. 15` 자동 서식, blur 검증, 없는 날짜 검사). RAC는 TextField가 `aria-invalid`·`aria-describedby`를 연결 | 같은 로직. `aria-*` 연결을 직접 작성 |
| 한국어 로캘 | `I18nProvider locale="ko-KR"` 하나로 세그먼트 이름(년·월·일), 머리글 "2026년 12월", 칸 이름 "2026년 12월 3일 목요일 …", 빈 칸 "연도.월.일." | react-day-picker `ko` 로캘로 달력은 같은 수준. **생성 코드에 영어 문구**("Close" 2곳)가 들어 있어 수정 필요 |
| 일요일 빨강 | 셀 render에서 `getDayOfWeek(date,'ko-KR')===0` → 클래스 | `modifiers={{ sunday: { dayOfWeek:[0] } }}` + 버튼 글자색 덮어쓰기(`[&_button]:…`)까지 해야 적용 |
| 번들 증가 (gzip, React+ReactDOM 66.1KB 대비) | 버튼 +12.1 / 모달 +24.6 / 날짜 +61.8 / 표 +50.3 / 시트 +45.7 / **전부 +101.3KB**, CSS 1.5~3.0KB (ko-KR만 남기는 `@react-aria/optimize-locales-plugin` 2.1.0 사용 시. 미사용 시 날짜 +77.2, 전부 +126.8) | 버튼 +12.9 / 모달 +27.0 / 날짜 +58.3 / 표 +19.4 / 시트 +33.1 / **전부 +72.7KB**, CSS **10.2~10.5KB**(앱 전체 스캔 결과라 화면 수와 무관하게 비슷) |
| 모의 앱 전체 (JS+CSS gzip) | web 165.4+2.9 / mobile-web 119.4+2.5 | web 134.7+10.3 / mobile-web 104.9+10.3 |
| 토큰 적용 난이도 | **토큰 CSS 변수를 그대로** `var(--color-action-primary)` 등으로 사용. 모바일은 덮어쓰기 파일만 import | 매핑 층(`@theme inline`) 필요 + 함정 4개(5.5.3). 생성 코드의 기본 크기(h-8 등)·색(bg-black/10)·변형 이름이 디자인과 달라 **거의 모든 생성 파일을 고쳐야** 함 |
| 코드량 | 우리 코드 약 490줄(CSS 97줄 포함) | 생성 코드 1,309줄(12파일, 이제 우리 소유) + 우리 코드 약 325줄. 생성 파일 중 버튼은 전면 재작성, 3개 파일 수정, 12개 파일 import 수정 |
| 유지보수 | 의존성 갱신 1곳(`react-aria-components`·`@internationalized/date`). API 변경은 릴리스 노트로 추적 | 복사 코드는 자동 갱신 없음(`shadcn add --diff`로 비교 후 손으로 병합 — 이미 많이 고쳐서 사실상 병합 불가). 그 아래 의존성(radix-ui·vaul·react-day-picker·date-fns·cva·cn·tw-animate-css·`shadcn` 패키지)은 따로 갱신 |
| 모노레포 공유 (5.5.4) | 쉬움 — 소스 직접 소비, 또는 `tsc` 빌드 + CSS 복사(검증함) 둘 다 동작 | 가능 — shadcn 공식 모노레포 템플릿이 **소스 직접 소비**(`exports`가 `.tsx`를 가리킴). 각 앱에 Tailwind 플러그인·`@source` 경로·`components.json`·TS `paths` 필요 |
| 학습·생태계 | 자료 적음, API 장황(렌더 함수·slot). Adobe 유지 | 자료·예제 가장 많고 AI 도구가 잘 앎. 단 그 자료는 "기본 모양" 기준이라 우리 토큰과는 거리 있음 |

#### 5.5.3 shadcn + 우리 토큰에서 만난 함정 (실측)
1. **클래스 병합 오작동**: shadcn 4.x는 `cn` 패키지(0.5.2, tailwind-merge 호환)를 쓴다. 기본 설정에서는 우리 토큰 이름 유틸리티를 모른다 → `cn('text-primary-foreground','text-label')` 결과가 `text-label`(글자 크기를 색으로 오인해 흰 글자 색을 지움). `p-4 p-s4`는 둘 다 남는다. `cn/config`의 `createCn({ extend })`로 토큰 이름을 등록해 해결(테스트로 확인). 그런데 **생성 코드가 `from "cn"`을 직접 import**하므로 12개 파일의 import를 바꿔야 했다. 새 토큰을 추가할 때마다 이 설정도 같이 고쳐야 한다.
2. **간격 숫자 충돌**: 디자인 `space-4`=12px, Tailwind `p-4`=16px. 같은 숫자가 다른 값을 뜻한다 → 별도 이름(`p-s4`)으로 매핑했다. 리뷰 때 `p-4`(Tailwind)와 `p-s4`(토큰)를 구분해야 한다.
3. **같은 이름 자기 참조**: `--radius-md` 같은 이름이 Tailwind 테마와 토큰에서 겹친다. `@theme inline { --radius-md: var(--radius-md) }`는 `@layer theme` 안에 자기 참조를 만들고, 토큰 파일이 레이어 밖에 있어서 값이 이긴다(빌드 결과로 확인). 토큰 파일을 레이어 안으로 옮기면 깨진다.
4. **기본 팔레트**: 토큰 밖 색 사용을 막으려 `--color-*: initial`로 기본 팔레트를 지우면, 생성 코드의 `bg-black/10`(딤) 같은 클래스가 조용히 사라진다(투명 딤). 하나씩 찾아 고쳐야 한다.
- 기타: `shadcn/tailwind.css`(애니메이션·변형 정의)를 쓰려면 CLI 패키지 `shadcn`(의존성 32개)을 런타임 의존성으로 둔다 → `shadcn eject`로 인라인 가능. 바텀시트용 `vaul` 1.1.2는 마지막 배포가 2024-12-14(npm). 저장소에 "유지 중단" 안내가 있다는 2차 자료가 있으나 **확인 필요**.

#### 5.5.4 웹·모바일 웹 공유 (packages/ui 형태)
- **RAC**: `packages/ui`(TSX + CSS Modules) + `packages/tokens`(plain CSS). 앱은 `import '@academy/tokens/tokens.css'`(모바일은 `mobile.css` 추가)만 하면 된다. 빌드 방식 두 가지 모두 확인:
  - (a) 소스 직접 소비: `exports: { ".": "./src/index.ts" }` — 설정 0, 저장소의 "`dist` 소비" 규칙의 예외.
  - (b) `tsc` 빌드: `rewriteRelativeImportExtensions` + `declaration`으로 `dist` 생성 후 CSS 파일 복사(약 0.9초). 앱이 `dist`를 소비해 빌드·타입 검사 통과 → **현재 규칙 그대로** 쓸 수 있다.
- **shadcn**: 공식 `--monorepo` 템플릿이 `packages/ui`의 `exports`를 `./src/components/*.tsx`로 두고 **소스 직접 소비**한다. 각 앱에 `@tailwindcss/vite`, 공용 `globals.css`의 `@source "../../../apps/**"`(두 앱 클래스가 한 CSS에 합쳐짐 — 앱별로 나누려면 앱마다 CSS 진입점 필요), 앱·패키지 양쪽 `components.json`, TS `paths`가 필요하다. 모바일 크기 덮어쓰기는 유틸리티가 `var(--button-h-md)`를 참조하도록 매핑하면 동작한다(빌드 CSS에서 40px→48px 확인).
- 참고: shadcn 템플릿은 `--monorepo`에서 `typescript ~6.0.2`를 넣는다(TS 6 전제는 문제없음).

#### 5.5.5 혼합안
- **A. shadcn `--base aria`** (공식, 스타일 `aria-nova`): shadcn 형식(Tailwind + 복사 코드)인데 프리미티브가 React Aria. 스크래치에서 확인한 결과 dialog·alert-dialog·calendar·popover·table·checkbox·sheet는 RAC 기반으로 생성됐으나, **drawer는 Base UI**(`@base-ui/react/drawer`)로 생성되고, **date-picker·date-field는 레지스트리에 없음**(404), alert-dialog가 `noUnusedLocals`에서 TS6133 오류, "Close" 영어 문구. Tailwind 함정(5.5.3)은 그대로 남는다. 참고로 CLI 기본값(`-d`)은 이제 Base UI(`base-nova`)다.
- **B. "shadcn 패턴 + React Aria" (추천)**: Tailwind는 쓰지 않고, shadcn의 좋은 관례만 빌린다 — 컴포넌트 코드를 `packages/ui`에 **우리가 소유**, 변형을 `variant`/`size` prop으로 통일, `data-slot`·`data-variant` 속성, 한 파일 = 한 컴포넌트. 프리미티브는 RAC, 스타일은 토큰 CSS 변수 + CSS Modules. 이번 PoC의 `ui-rac`가 이 형태다.

#### 5.5.6 결론 — 추천 유지 (혼합안 B 채택)
- **React Aria Components + CSS 변수 + CSS Modules**(혼합안 B 관례 적용)를 그대로 추천한다.
- 근거
  1. 우리 디자인은 shadcn 기본 모양과 거리가 멀어 shadcn의 장점(바로 쓰는 예쁜 기본값)이 거의 남지 않는다. 생성 코드 1,309줄을 받아 대부분 고쳐야 했고, 매핑·병합 설정이라는 층이 하나 더 생긴다(함정 4개).
  2. 이 프로젝트에서 어려운 부분(날짜 직접 입력, 표 정렬·선택 접근성, 포커스 복귀)을 RAC는 기본으로 해결하고 shadcn은 직접 짜야 한다 — qa·tester 부담이 shadcn 쪽이 크다.
  3. 토큰이 CSS 변수 전제로 설계돼 있어(design-system 10장) RAC 쪽은 그대로 쓰고, 공유 패키지도 현재 `tsc → dist` 규칙으로 만들 수 있다.
- shadcn이 나은 점(인정): **JS 번들이 작다**(전체 조각 기준 약 29KB gz 적음, CSS는 약 7KB 많음 → 합계 약 21KB 차이. 모바일 웹 모의 앱 기준 약 7KB 차이), 자료·예제가 많고 프로토타이핑이 빠르다. 모바일 웹은 RAC 사용을 바텀시트·확인 대화상자 정도로 제한하고 경로별 코드 분할 + `optimize-locales-plugin`(ko-KR만)을 쓰면 차이가 작다.
- RAC 리스크(이번에 확인): 번들이 큼(로캘 플러그인 필수), `DatePicker`/`DateField`는 `createCalendar` 옵션이 없어 다른 달력 구현까지 포함됨, `Sheet`는 이번 버전에서 `UNSTABLE_` 없이 정식 export(1.22.1 타입 정의 확인)이나 jsdom 테스트에 `IntersectionObserver` 스텁이 필요, 실기기 스와이프 닫기는 아직 미확인(0-5 시제품에서 사용자 실기기 확인).

---

## 6. 폼·검증

### 6.1 요구 조건 (design-system 7.2)
입력 중 에러 없음 → blur 시 형식 검증 → 제출 시 전체 검증 + 첫 에러 칸 포커스 → 에러가 난 칸은 이후 입력마다 재검증 → 서버 검증 에러(중복 아이디 등)도 같은 위치에 표시. `aria-invalid`·`aria-describedby` 연결.

### 6.2 후보 비교

| | **A. React Hook Form 7.92 + Zod 4.6** | B. TanStack Form 1.33 + Zod 4 | C. RHF + Valibot 1.5 |
|---|---|---|---|
| 설계 검증 시점 | `mode: 'onTouched'`(첫 blur 후 검증, 이후 입력마다 재검증)가 규칙 2·4와 **그대로 일치**(PoC 확인), `shouldFocusError` 기본값으로 규칙 3 | 필드별 `onBlur`/`onChange` 검증기 설정으로 가능 | A와 같음 |
| 서버 에러 표시 | `setError` | `setFieldMeta`/폼 에러 | A와 같음 |
| 성숙도 | 가장 널리 쓰임 | 1.x, 빠르게 변화 | Valibot 생태계 작음 |
| 스키마 공유(백엔드) | Zod는 NestJS에서 파이프로 사용 가능 | 같음 | Valibot은 백엔드 사례 적음 |
| 번들 | Zod 4는 `zod/mini` 선택지로 모바일 크기 축소 가능 | | Valibot이 가장 작음 |

### 6.3 추천: **A. React Hook Form + Zod 4**
- 검증 스키마(이메일·휴대폰·생년월일 8자리·아이디·비밀번호 규칙 등)를 **`packages/shared`에 두고** web·mobile-web·api가 같이 쓰는 것을 제안(요구사항 0장 "`packages/shared`(API 타입·DTO·검증 스키마)"와 일치). 라우터 검색 파라미터 검증에도 같은 Zod를 쓴다.
- **backend 확인 필요**: ① 백엔드 요청 검증을 Zod로 할지(현재 api에 class-validator 등 검증 도구 없음), ② `packages/shared`에 런타임 의존성(zod)이 생기는 것, ③ 에러 메시지 문구(해요체, design-system 9.3)를 스키마에 넣을지 화면에서 매핑할지, ④ 서버 검증 에러 응답에 필드 이름을 담는 형식(0-3).
- 리스크: Zod 4 문법이 3과 다르다(예: `z.email()`). 공유 스키마를 바꾸면 api·web·mobile-web이 함께 영향을 받는다 → 변경 시 세 앱 테스트 필수.

---

## 7. 테스트

### 7.1 후보 비교

| 층 | **추천** | 대안 | 비고 |
|---|---|---|---|
| 단위·컴포넌트 | **Vitest + Testing Library(react 16.3, user-event 14.6) + jsdom** | Vitest Browser Mode(+Playwright) — 실제 브라우저, 느림·설정 많음 / happy-dom — 빠르지만 호환성 낮음 | api가 이미 Vitest 4.1 사용 → 도구 통일 |
| API 모킹 | **MSW 3** | 수동 `fetch` 모킹 | 재발급·학원 경계·**잘못된 응답 데이터**(tester 방침) 재현. MSW 3은 2.x와 API 일부가 다름(PoC에서 `listen` 옵션 타입 차이 확인) |
| E2E | **Playwright 1.65** | Cypress | 웹(1280·768·360 폭)과 모바일 웹(390 폭, 셸 밖 대체 탭 바) 시나리오. 셸·실기기(푸시·QR·위치)는 tester 시나리오 + 사용자 실기기 테스트(CLAUDE.md) |

### 7.2 버전 주의
- Vitest: **4.1.x로 api와 통일**(Q3 결정). 최신 5.1.2(2026-11-30)로의 상향은 나중에 모노레포 일괄.
- jsdom: Node 24 상향(Q2)으로 **31.x 사용 가능**(engines `^22.22.2 || ^24.15.0 || >=26`). 루트 `engines` 하한 24.11과는 어긋남 → 11.3.
- `apps/web`·`apps/mobile-web`에 `test` 스크립트가 아직 없다 → 0-5에서 추가(turbo `test` 대상에 포함).
- 접근성 자동 검사(axe 계열)는 0-5 이후 qa와 협의해 추가 여부 제안.

---

## 8. Node 버전 (Q2 결정: Node 24 LTS)

| 패키지 | engines |
|---|---|
| 저장소 루트 `engines` / `.nvmrc` | `>=24.11` / `24` (main `268dd9a`, 로컬 24.23.0) |
| react-router 8.5.3 | `>=22.22.0` |
| jsdom 31.0.1 | `^22.22.2 \|\| ^24.15.0 \|\| >=26` |
| vitest 4.1.12 (채택) / 5.1.2 | `^20 \|\| ^22 \|\| >=24` / `^22.12 \|\| ^24 \|\| >=26` |
| TanStack Router 플러그인 / MSW 3 / Jotai 3 | `>=22.12` 계열 |

- Node 24(`>=24.11`)에서 채택 패키지의 engines는 모두 충족한다. 예외: jsdom 31은 `^24.15.0` → 11.3. (react-router 8은 채택하지 않음.)
- PoC는 Node 22.16에서 실행 → 0-5에서 Node 24로 재확인.

---

## 9. 디자이너 🔧 항목 중 이번 선정과 연결된 것

| 항목 | 이 문서의 답 | 남은 결정 시점 |
|---|---|---|
| 아이콘 세트 (7.18) | **Lucide 채택**(Q7) | 확정 |
| 상태 라벨·색 매핑 위치 (6.1) | 상태 값은 `@academy/shared`, 화면 라벨·색은 `packages/ui` 또는 앱별 상수 | backend 협의(11.2) |
| 날짜 입력 (7.4·10장) | 웹 = RAC DateField/DatePicker(ko-KR), 모바일 = 기기 기본 입력 | 0-5 |
| 모달 접근성 (10장) | **RAC 사용 채택**(Q7) | 확정 |
| 당겨서 새로고침 위치 (7.16), 안전 영역 처리 주체 (00-layout 3.4), 웹뷰 글자 크기 (8장), 셸 탭 바 브리지 메시지 (3.5) | 이번 범위 밖 — 0-5 앱 골격 구현 계획에서 제안 | 0-5 |

---

## 10. 결정 기록 (2026-12-01, 사용자 결정)

| # | 질문 | 결정 | 비고 |
|---|---|---|---|
| Q1 | 추천 조합 채택 | **채택**: TanStack Router(React Router와 비교 후 선택) / TanStack Query 5 / 자체 `fetch` 래퍼(axios 미사용) / Zustand 5(UI 상태만) / RHF 7 + Zod 4 / Vitest + Testing Library + MSW 3 / Playwright | 스타일·UI는 Q7 |
| Q2 | Node 최소 버전 | **모노레포 전체 Node 24 LTS 상향 완료** (PR #3, main `268dd9a`: `.nvmrc` 24, `engines` `>=24.11`, web·mobile-web `@types/node ^24`) | jsdom 29 고정 불필요 → 31.x 사용 가능(8장 주의 참고). PoC는 22.16 기준 → 0-5에서 Node 24 재확인 |
| Q3 | Vitest 버전 | **api와 같은 4.1.x 유지**. 5.x 상향은 나중에 모노레포 일괄 | |
| Q4 | `packages/ui` 신설 | **신설**, 처음엔 토큰 CSS·글꼴부터. 컴포넌트 빌드는 현재 규칙대로 **`tsc` + CSS 복사(`dist` 소비)** (5.5.4에서 동작 확인) | `packages/tokens` 분리 여부는 미결(11장) |
| Q5 | 전역 UI 상태 | **Zustand 5** | 사용 범위는 4.1 표의 "전역 UI 상태"로 제한 |
| Q6 | Zod 스키마 `packages/shared` 공유 | **방향 동의** | backend 0-3 검토 후 확정 — 미결(11장) |
| Q7 | UI 구현 방식 | **혼합안 B**: React Aria Components + CSS 변수·CSS Modules, shadcn 관례(코드 소유, `variant`/`size` prop, `data-slot`)만 차용. Lucide 아이콘, 토스트 직접 구현, `@react-aria/optimize-locales-plugin`(ko-KR) | 5.5 |

## 11. 미결 항목

### 11.1 0-5 계획에서 사용자에게 물을 것
- **`packages/tokens` 분리 여부** (Q4 후속) — 토큰 CSS를 `packages/ui` 안에 둘지, 별도 `packages/tokens`(plain CSS, 빌드 없음)로 나눌지. PoC(5.5)는 분리 구조로 확인했다.

### 11.2 backend 확인 필요 (PM 전달용)
1. **Q6 확정 조건**: Zod를 api 요청 검증에 쓸지, `packages/shared`에 zod 런타임 의존성 추가 가능 여부 (6.3)
2. 0-3 공통 API 규칙: 토큰 저장 위치(웹 refresh httpOnly 쿠키 / 모바일 secureStore), 만료 응답(401 + 코드), 재발급·학원 전환 API, 에러 형식(필드 에러·요청 ID), 페이지네이션 (3.4)
3. 상태 라벨·색 매핑 상수 위치 (9장)
- (해결) Vitest는 4.1.x 유지(Q3), Node는 24 상향 완료(Q2).

### 11.3 0-5에서 정리할 것 (기록)
- **Node 24 재확인**: 이 문서의 PoC(1장·5.5)는 Node 22.16에서 실행했다. 0-5 골격에서 Node 24로 tsc·build·test를 다시 확인한다.
- **jsdom 버전**: 31.x 사용 예정. 단 jsdom 31.0.1의 engines는 `^24.15.0`이고 루트 `engines`는 `>=24.11` → 24.11~24.14에서는 engines 경고. 루트 하한을 24.15로 올릴지 0-5 계획에서 제안(로컬 24.23.0은 충족).
- **react-dom unmet peer 경고**: `apps/mobile`(Expo) 트리에서 `expo`/`@expo/router-server`의 선택 peer `react-dom`이 19.3.1로 자동 설치돼 생긴다(Expo는 react 19.3.0 고정).
- **실기기 실행 절차 README**: 모바일 웹 개발 서버를 먼저 띄우고, `apps/mobile/.env`의 `EXPO_PUBLIC_WEB_URL`에 개발 PC LAN IP를 넣는 순서를 정리.
- RAC Sheet 실기기 스와이프 닫기 확인(사용자 실기기 테스트), 토큰 이름 오타 검사(stylelint 또는 스크립트) qa 협의, `apps/web`·`apps/mobile-web` `test` 스크립트 추가.

---

## 출처 (2026-12-01 확인)
- 확정본 정리 시 재조회(2026-12-01): jsdom 31.0.1 engines `^22.22.2 || ^24.15.0 || >=26.0.0`, vitest 4.1.12 engines `^20.0.0 || ^22.0.0 || >=24.0.0`, msw 3 engines `>=22.12.0`. 저장소 루트 `package.json` engines `>=24.11`, `.nvmrc` 24
- npm 레지스트리 조회(`npm view <패키지> version peerDependencies engines`): @tanstack/react-router 1.170.46, @tanstack/router-plugin 1.170.0, react-router 8.5.3 / 7.18.7, @tanstack/react-query 5.108.4, swr 2.5.1, zustand 5.1.0, jotai 3.0.2, zod 4.6.7, valibot 1.5.0, react-hook-form 7.92.0, @hookform/resolvers 7.0.10, @tanstack/react-form 1.33.6, react-aria-components 1.22.1, radix-ui 1.8.1, @base-ui/react 1.9.0, tailwindcss·@tailwindcss/vite 4.3.5, @vanilla-extract/css 1.21.3, lucide-react 1.85.0, @tabler/icons-react 3.54.0, vitest 5.1.2, @testing-library/react 16.3.3, jsdom 31.0.1, happy-dom 21.0.4, msw 3.0.8, @playwright/test 1.65.1, ky 2.2.0, axios 1.21.1
- 스크래치 PoC(프로젝트 밖 임시 폴더): 1장 표의 컴파일·빌드·테스트 결과, RAC 1.22.1 타입 정의(`UNSTABLE_Toast`, `Sheet` 스와이프 옵션), ky 2 타입 정의
- React Router v8: [Remix 블로그 — React Router v8](https://remix.run/blog/react-router-v8), [v7에서 업그레이드 가이드](https://reactrouter.com/upgrading/v7), [8.0.0 changelog](https://reactrouter.com/8.0.0/changelog), [InfoQ](https://infoq.com/news/2026/08/react-route-v8)
- TanStack Router: [Quick Start(TS 지원 정책)](https://tanstack.com/router/v1/docs/framework/react/quick-start), [Type Safety](https://tanstack.com/router/latest/docs/framework/react/guide/type-safety)
- headless 라이브러리 동향(블로그·벤더 자료 포함, 참고 수준): [InfoQ — Base UI v1](https://www.infoq.com/news/2026/02/baseui-v1-accessible), [Untitled UI — Base UI vs React Aria](https://www.untitledui.com/blog/base-ui-vs-react-aria), [pkgpulse — shadcn vs Base UI vs Radix 2026](https://www.pkgpulse.com/guides/shadcn-ui-vs-base-ui-vs-radix-components-2026), [DEV — Radix의 향후](https://dev.to/mashuktamim/is-your-shadcn-ui-project-at-risk-a-deep-dive-into-radixs-future-45ei)
- axios 공급망 사고: [Talos](https://blog.talosintelligence.com/axois-npm-supply-chain-incident/), [Sophos](https://sophos.com/en-us/blog/axios-npm-package-compromised-to-deploy-malware), [싱가포르 CSA 권고](https://www.csa.gov.sg/alerts-and-advisories/advisories/ad-2026-002/)
- 5.5 UI 비교 PoC(2026-12-01): npm 레지스트리 — shadcn 4.23.1(engines node `>=20.18.1`), tailwindcss·@tailwindcss/vite 4.3.5(peer vite `^5.2 || ^6 || ^7 || ^8`), cn 0.5.2, class-variance-authority 0.7.1, tw-animate-css 1.4.0, radix-ui 1.8.1(peer react `^19.0` 포함), vaul 1.1.2(peer react `^19.0.0` 포함, 마지막 배포 2024-12-14), react-day-picker 10.0.2(peer react `>=16.8`, node `>=18`), date-fns 4.4.0, @base-ui/react 1.9.0, react-aria-components 1.22.1(peer react `^19.0.0-rc.1` 포함), @internationalized/date 3.12.4, @react-aria/optimize-locales-plugin 2.1.0. 설치 결과·생성 코드·빌드 산출물은 스크래치 PoC에서 직접 확인. shadcn CLI 도움말(`init --help`: `-b base|radix|aria`, `-d` = base-nova). vaul 유지 상태: [GitHub 저장소](https://github.com/emilkowalski/vaul), [npm](https://npmjs.com/package/vaul) — 유지 중단 안내는 2차 자료([openapps.pro](https://openapps.pro/packages/vaul))만 있어 **확인 필요**
- 확인 필요로 남긴 것: TanStack Router의 TS 6 공식 지원 문구, RAC Sheet 실기기 스와이프 동작, vaul 유지 상태, `lucide-react-native` 셸 사용, Base UI 한국어 로캘, SWR React 19 peer
