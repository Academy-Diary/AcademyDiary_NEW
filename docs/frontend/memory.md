# Frontend 메모리

## 현재 상태
- 뼈대만 있음
  - `apps/web` (:5173), `apps/mobile-web` (:5174): Vite 템플릿 정리, 역할 상수 표시하는 임시 App. **`test` 스크립트 없음**(0-5에서 추가)
  - `apps/mobile`: Expo 셸 — WebView(EXPO_PUBLIC_WEB_URL), 브리지 핸들러(push/qr/location/secureStore/external), QR 스캔 모달, 푸시 탭 이벤트 전달
  - `apps/mobile-web/src/bridge/client.ts`: `callShell`, `isInShell`
- 0-1 기술 선정 문서: `docs/frontend/decisions/frontend-stack.md` (문서 상태: **승인됨 (2026-12-01)**)
  - 5.5 UI 비교 PoC(shadcn/ui+Tailwind vs RAC+CSS Modules) 포함. 채택 내용은 아래 결정 사항
- 0-5 앱 골격 구현 계획 초안: `docs/frontend/plans/0-5-app-skeleton.md` (문서 상태: **승인됨 (2026-12-02)**, 결정 9.1) → backend B1(shared 공통 타입·catalog) 후 PM 지시로 PR A부터 구현
  - PR 3개: A 기반(catalog·engines·React 정리·packages/ui·테스트 설정) → B 웹 골격(+app-core) → C 모바일 골격(+브리지·셸)
  - 선행: backend가 shared 공통 타입(ErrorCode·ApiErrorBody·Session·Page·도메인 ENUM) + zod catalog

## 결정 사항 (승인됨)
- 2026-12-02 0-5 계획 ② 승인 (plans/0-5 9.1): Q1 Vite 프록시 / **Q2 jsdom 29.1.1 + 루트 engines >=24.11 유지(사용자 결정, 추천과 다름)** / Q3 "준비 중" 자리 화면 / **Q4 web·mobile-web react·react-dom 19.3.0 정확 고정(catalog)** — 19.3.0 취약점 0건, 19.3.1은 react-server-dom RCE(GHSA-xqc2-xf4c-x3h3) 패치라 SPA 무관, Dependabot 19.3.1 알림은 이 근거로 무시, react-dom 보안 패치가 Expo보다 먼저 나오면 웹 분리 재검토·PM 보고 / Q5 packages/app-core / Q6 셸 포함(출처 검사·callShell 타임아웃) / Q7 개발 MSW / Q8 tokens 분리 안 함 / Q9 user-scalable=no 제거 / catalog는 backend B1이 먼저 만들고 frontend는 항목만 추가
- 2026-12-01 사용자 결정 → `docs/frontend/decisions/frontend-stack.md` **승인됨 (2026-12-01)**, 10장 결정 기록
  - Q1 TanStack Router / TanStack Query 5 / 자체 fetch 래퍼(axios 없음) / Zustand 5(UI 상태만) / RHF 7 + Zod 4 / Vitest + Testing Library + MSW 3 / Playwright
  - Q2 모노레포 Node 24 LTS 상향 완료(main 268dd9a, `.nvmrc` 24, engines `>=24.11`). 로컬 node 24.23.0은 사용자 설치(정상)
  - Q3 Vitest 4.1.x(api와 동일), 5는 나중에 일괄
  - Q4 `packages/ui` 신설, 처음엔 토큰 CSS·글꼴, 빌드는 tsc + CSS 복사(dist 소비)
  - Q5 Zustand / Q6 Zod 스키마 shared 공유 방향 동의(backend 0-3 후 확정)
  - Q7 혼합안 B: RAC + CSS 변수·CSS Modules, shadcn 관례(코드 소유·variant/size·data-slot)만 차용, Lucide, 토스트 직접 구현, optimize-locales-plugin(ko-KR)

## 미해결 질문
- 결제 앱 호출 시 Android `intent://` 처리 (결제 기능 때)
- designer 확인 요청(plans 10.2): L-S8 배너 표시 시점, 탭 이동 후 마지막 화면 유지 여부, 메뉴·탭 Lucide 아이콘 지정, 7.15 요청 ID 갱신
- backend Q6(zod 공유)는 00-common Q7로 확정됨 → frontend-stack 11.2 확정 표기는 0-5 C 단계에서
- 확인 필요: TanStack Router TS6 공식 지원 문구, RAC Sheet 실기기 스와이프, lucide-react-native 셸 사용, vaul 유지 상태(참고용)

## 알게 된 사실 (2026-12-01)
- (조사 당시) 로컬 Node 22.16.0, `.nvmrc` 22.12 → 이후 Node 24 상향 완료. jsdom 31은 `^24.15.0` 요구
- Vitest 최신 5.1.2, api는 4.1.12
- ky 2: `prefixUrl`→`prefix`, 훅 인자가 `{ request, options }` 객체. MSW 3은 `listen` 옵션 타입이 2.x와 다름
- 레거시 axios: access 토큰 localStorage, 만료를 403으로 판단(새 설계 403=권한 없음), 재발급 단일화 없음
- 스크래치 PoC(TS 6.0.3 strict + Vite 8.4 + React 19.3.1): 추천 후보 전부 tsc·vite build·vitest 통과
- UI PoC(2026-12-01): RAC 날짜는 `@react-aria/optimize-locales-plugin`(ko-KR만)로 약 25KB gz 절감, DatePicker/DateField는 `createCalendar` 옵션 없음. RAC Table·Calendar 머리글 thead는 aria-hidden(셀 이름에 요일 포함). jsdom 스텁: RAC Sheet→IntersectionObserver, Radix/vaul→ResizeObserver·matchMedia·pointer capture·scrollIntoView
- shadcn 4.x: `cn` 패키지 직접 import(토큰 이름은 `cn/config` createCn으로 등록해야 병합 오류 없음), 기본 base는 Base UI, `--base aria` 존재(drawer는 Base UI, date-picker/date-field 없음)
- 패키지 `tsc` 빌드는 `rewriteRelativeImportExtensions` + CSS 복사로 동작(CSS Modules 포함)

- (2026-12-02) hoisted 설치: 루트 react 19.3.0(Expo 고정), react-dom 19.3.1(내부에 react 19.3.1 사본), apps/web·mobile-web 안 react 19.3.1 → React 3곳. 라이브러리 추가 시 훅 오류 위험. Expo bundledNativeModules: react·react-dom 19.3.0, react-native-svg 15.16.0
- (2026-12-02) @testing-library/jest-dom 8.0.0은 peer vitest >=5 <6 → vitest 4.1이면 7.0.1 사용. typescript npm latest가 7.0.2 → 설치 시 ~6.0.3 명시
- (2026-12-02) 셸 onMessage가 메시지 출처를 검사하지 않음(originWhitelist '*') → 1-1(secureStore에 refresh) 전에 출처 검사 필요. callShell은 시간 초과 없음
- (2026-12-02) pretendard npm은 굵기별 dynamic subset CSS 제공(`dist/web/static/Pretendard-Regular.css`, 92조각, swap)

## 작업 로그
- 2026-11-30: (PM) 뼈대 구성
- 2026-12-01: 0-1 프론트 기술 선정 추천 문서 작성(제안). 스크래치 PoC로 TS6·Vite8·React19 호환 확인, 설치·코드 변경 없음
- 2026-12-01: UI 구현 비교 PoC(shadcn/ui vs RAC, 스크래치 `poc-ui/ws`) → frontend-stack.md 5.5 추가, 추천 유지. 프로젝트 설치·코드 변경 없음
- 2026-12-01: PM 지시로 frontend-stack.md 확정본 정리(승인됨, 결정 기록 표·미결 절·Node 24 반영). 코드 변경 없음
- 2026-12-02: 0-5 앱 골격 구현 계획 초안 작성(`docs/frontend/plans/0-5-app-skeleton.md`, 제안). npm view로 버전·peer 확인, React 사본 문제·jest-dom 8 비호환·셸 브리지 출처 미검사 발견. 코드·설치 변경 없음
- 2026-12-02: PM 지시로 0-5 계획에 사용자 결정 반영(9.1 결정 기록, Q2 jsdom 29.1.1·Q4 React 19.3.0), 문서 상태 승인됨. 코드 변경 없음
