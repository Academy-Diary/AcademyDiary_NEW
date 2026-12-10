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

- **0-5 PR A 구현 완료 (2026-12-02, worktree `worktree-agent-a71f3bb0aae8a391c`, 미커밋 — qa·tester 대기)**
  - catalog 항목 추가(react·react-dom 19.3.0 정확 등), web·mobile-web·bridge catalog 사용, web·mobile-web `test`(Vitest+jsdom 29.1.1)·`lint`에 토큰 검사, `.prettierignore`, mobile-web `user-scalable=no` 제거
  - `packages/ui` 신설: 토큰 CSS(tokens / tokens-web / tokens-mobile), base.css, fonts.css(Pretendard 400·600·700 dynamic subset, OFL 동봉), 컴포넌트(Button·IconButton·Spinner·Skeleton/SkeletonGroup+useDelayedPending·StateScreen·Banner·Toast·Badge/Tag/CountBadge/NewDot·Avatar·Menu·Popover·Tooltip·Sheet), `scripts/build.mjs`(tsc+CSS 복사), `academy-check-tokens` bin, 테스트 69개
  - web·mobile-web main.tsx에서 ui CSS 불러옴(index.css 삭제)
  - React 사본 1개(19.3.0) 확인. react-dom unmet peer는 catalog만으로는 안 사라져 apps/mobile에 `react-dom 19.3.0`(expo install) 추가로 해소
  - turbo `test:e2e`는 backend B5 소관이라 하지 않음
- **PR A 리뷰 수정 완료 (2026-12-02, 같은 worktree, 미커밋 — qa 재검사 대기)**
  - 글꼴: Pretendard **Variable dynamic subset**(woff2만, @font-face 92개)로 교체. `fonts.css?url` + `loadFontStylesheet()`로 앱 CSS와 분리해 렌더 비차단 로드. 앱 dist에 `LICENSE-Pretendard.txt`(vite 플러그인 `fontLicense`)
  - `UiProvider product="web"|"mobile"`(앱 루트) → IconButton 툴팁 기본값(web true / mobile false), 비활성이면 툴팁도 비활성
  - Tooltip 500/0(RAC 기본 1500/500), Toast id 기준 닫기 + 닫고 나서 onAction, Spinner·SkeletonGroup status 영역 상시 유지(useLiveText), Button loading 두 층 겹침(폭 고정), Sheet 안전 영역 한 곳(data-has-footer), Banner·Toast 동작 버튼 히트 영역(`--inline-button-hit-size`), useDelayedPending 렌더 중 조정, Skeleton 원형 width=height
  - check-tokens 재작성: 원시 팔레트 참조·hex·rgb/hsl·px(1px·-1px·0px 허용) 금지, 문자열·주석 제외, 여러 줄 var(), web/mobile 토큰 이름 일치
  - build.mjs --watch: SIGINT/SIGTERM 정리, tsc 오류·종료 처리, 지운 CSS를 dist에서 제거
  - 측정: 글꼴 CSS 48.15 kB(gzip 14.59) 별도 파일 / 앱 CSS 7.4 kB(gzip 2.2) / JS ~220 kB(gzip ~69) / 앱 dist 3.3 MB(woff2 92, woff 0). 이전 정적 3굵기: 앱 CSS 180 kB(gzip 64)
  - ui 테스트 85개
  - QA 재검사 통과 후 R1-A(watch: 바뀐 CSS만 복사·삭제된 원본만 dist에서 제거)·R1-D(mobile-web 테스트 render 래퍼 `src/test/render.tsx` = UiProvider mobile) 반영

- **0-5 PR B 구현 완료 (2026-12-03, worktree `fe-b`, 브랜치 `feat/0-5-b-web`, 미커밋 — qa·tester 대기)**
  - `packages/app-core` 신설: HTTP 클라이언트(오류 정규화·401 단일 재발급·409 재시도·Web Locks `auth-refresh`·시간 초과 15초·응답 형식 검사), 쿠키/BODY 재발급 방식, 세션 조회·판정 도우미, 쿼리 기본값(5xx·시간 초과 1회 재시도), 온라인 상태, KST 날짜 형식, MSW 시나리오 23개(`./mocks`). 테스트 76
  - **세션·재발급 Zod 스키마는 app-core `auth/contracts.ts` 임시본** (shared에 없음 → backend가 추가하면 교체)
  - `packages/ui` 추가: Drawer, RequestId(7.15.1), Pressable(모양 없는 버튼 — 앱이 RAC 직접 의존 안 하게), Menu header/footer, UiProvider에 I18nProvider ko-KR. 테스트 95
  - `apps/web`: TanStack Router 파일 경로(`src/routes`, `routeTree.gen.ts` 커밋 대상), 시작 흐름(재발급→세션→/login·/status·첫 화면), /status 전체 화면 L-S5a~d·L-S6a~c·L-S9, 학원 골격(L-W1)·운영자 골격(L-W3), 역할 메뉴(`nav/menu-config.ts` 단일 기준), 반응형 240/72/서랍(접힘 기억 `academy-web.nav`), 경로 권한 L-S4, L-S3a/b·L-S7·오프라인 배너, L-D1 준비 중 자리, Vite 프록시, optimize-locales ko-KR
  - 개발 가짜 API: `pnpm --filter @academy/web dev:mock` (= `vite --mode mock`, 주소 `?mock=<시나리오>`). 운영 빌드는 MSW 코드·`mockServiceWorker.js` 제외 확인
  - 테스트: web 39(Vitest) + Playwright 스모크 5(`test:e2e`, 1280·768·360·토큰 계산 스타일). 빌드 index JS 501 kB(gzip 158) — 500 kB 경고

- **PR B 리뷰 1회차 반영 (2026-12-03, 같은 worktree, 미커밋 — qa 재검사 대기)** — 입력: QA `docs/qa/reports/2026-12-03-0-5-b-web.md`, agy 리뷰 4건
  - B-1 레이아웃 경로(`_app`·`/status`·`/admin`)·root 오류 = `FullPageRouteError`(전체 화면 틀 + h1). 메뉴 경로 안 오류는 콘텐츠 영역(`RouteErrorState`)
  - B-2 재발급 403 → `RefreshRejectedError`(ApiError 아님 → L-S4로 안 감). 시작 때는 `signed-out`(로그인, 배너 없음). **사용 중 배경 재발급 거부 배너는 1-1로 넘김(PM 결정)** — 지금은 L-S3a
  - B-4·agy#1 `canEnterWebAcademy`(웹 역할 검사)·`isWebRole` 추가, web은 전부 이것 사용 / B-5 본문 읽기 시간 초과 → TimeoutError / B-6·agy#2 토큰 저장소를 감싸 `setAccessToken` 때마다 만료 알림 표시 해제
  - agy#3 403 학원 상태 세션 재조회 단일화, 실패 시 세션 캐시 삭제 후 경로 재검사(옛 READY로 머물지 않음) / agy#4·N-3 `normalizePath`로 URL·`/auth/*`·재발급 제외 판정 통일
  - B-7 라우터 `scrollToTopSelectors`에 `.main`(`[data-scroll-container="main"]`) — 라우터가 레이아웃 요소 스크롤을 다음 경로로 복사하던 것이 원인. 헤더 그림자는 경로별 상태
  - B-9 `resolve(config.root, outDir)` / B-10 shared 상수 사용 / B-11 Prettier(+ `.prettierignore` test-results) / B-12 상태 화면 제목 h1, 서버 403은 세션 역할로 / B-13 `/admin` beforeLoad `assertAdmin` / B-14 라이브 영역 상시(OfflineBanner·Menu `footerLive`·RequestId 실패 영역) / B-15 web 통합·e2e 추가
  - N-1 `cursorListQueryOptions`(커서 무한 조회 시그니처) 추가. N-2(Web Locks 대기 시간 제한 없음)는 C 단계 실기기 확인 항목, N-4·N-5 수용
  - 계획 문서에 편차 기록: Q7 mock 모드(`--mode mock`), turbo `test:e2e` = backend B5, 재발급 거부 배너 1-1
  - 테스트: app-core 85, ui 96, web 50, Playwright 7

- **1-1 인증 구현 계획 초안 (2026-12-03)**: `docs/frontend/plans/1-1-auth.md` (② 사용자 승인 2026-12-03 — 9.2 결정 기록, 모두 추천안 A·P-1·P-2 포함. 문서 상태 줄은 PM이 바꿈)
  - 0-5 PR C는 1-1과 합치지 않고 먼저·따로, 1,000줄 규칙으로 C1(라우터·시작·상태)/C2(레이아웃)/C3(브리지·셸) 3개 — 웹 1-1과 병렬
  - 1-1 PR 9개: F1 app-core 계약 교체(shared 스키마 PR 선행) → F2 인증 동작·진입 판정·MSW / U1 ui TextField·PasswordField·Dialog → W1 로그인 → W2 전환 → W3 로그아웃·상태 보완·CSRF 배너 / (C3 뒤) M1 셸 BODY·저장소 → M2 로그인 → M3 전환·상태 → M4 내 정보·로그아웃. 각 600~850줄(테스트 포함 추정)
  - 사용자 질문 Q1~Q7(C 순서·C 나누기·줄 수에 테스트 포함·회전 저장 실패 처리·스플래시 유지·앱 버전 브리지·RHF 도입), 제안 P-1(secureStore 키 허용 목록)·P-2

- **0-5 PR C1을 4개로 나눔 (2026-12-03, 사용자 결정 A)**: C1-1 app-core 모바일 판정·픽스처 → C1-2 mobile-web 기반·시작 흐름·공통 오류 화면 → C1-3 탭 경로·L-S4 → C1-4 `/status`·Playwright. 전체 코드는 로컬 브랜치 `backup/c1-full`(9477295)에 있고, 단계마다 `git checkout backup/c1-full -- <파일>`로 가져와 조정
  - **C1-1 준비 완료 (미커밋)**: app-core `isMobileRole`·`canEnterMobileAcademy`·`mobileMemberships`, `mocks/fixtures/mobile-session.ts`, `mobileScenarios`(오류 시나리오는 웹과 공유 `errorScenarios`), 테스트 +5(97). 253줄
  - QA 반영(fix1, 2026-12-03, `docs/qa/reports/2026-12-03-0-5-c1-1-app-core.md`): Y-1 픽스처 주석 정정, Y-2 모바일 `admin` 픽스처·시나리오(운영자 소속 없음 → L-S9), Y-3 0-5 계획 6장에 C 나누기 구현 기록, I-3 REJECTED·TEACHER·undefined 테스트, I-4 import·내보내기 순서. **병합 순서: C1-1 먼저, F1이 rebase(PM 결정)** → L-S6d 픽스처·`selectable`은 F1 rebase 때
  - 결정: WebKit 설치 허용(사용자 캐시), 모바일 원장·강사 전용 상태 → L-S9 방어 유지, 모바일 [다시 시도] Primary 유지

- **1-1 F1 app-core 계약 교체 구현 (2026-12-03, worktree `feat-1-1-f1-contracts`, 미커밋 — qa 대기)**
  - `auth/contracts.ts` 삭제 → shared `SessionResponseSchema`·`RefreshResponseSchema`(판별 유니온) 사용. app-core는 세션 타입을 다시 내보내지 않음 → web은 `SessionResponse`·`SessionMembership`을 `@academy/shared`에서 import
  - client: 응답 `refreshTransport` ≠ 앱 전송 방식 → 응답 오류, `onActiveAcademyChanged`(보낸 academyId가 있고 다를 때만), BODY 409 재시도 전 저장소 다시 읽기(값 없으면 signed-out), 사용 중 403 → access 삭제 + `onRefreshRejected`(토큰 다시 받기 전까지 1번), 회전 refresh 저장 실패 → 1회 재시도 후 `onRefreshTokenSaveError`·계속(Q4 A)
  - errors: `ApiError.retryAfterSeconds`, `parseRetryAfter`(정수 초만, 그 밖 null)
  - 픽스처 `selectable`(2.6 규칙 검사 테스트), L-S6d 픽스처·시나리오 웹 `teacher-inactive`·`membership-inactive-null` / 모바일 `parent-inactive`·`membership-inactive-null`, MSW 재발급 응답 판별 유니온 + `activeAcademyId`(보낸 학원 유지)
  - web Vite 프록시 `xfwd: true`. 웹 L-S6d 화면은 W3(지금은 StatusScreens `default` → L-S9 표시)
  - app-core 테스트 164, web 50, Playwright 7. 약 780줄(삭제 72 포함, docs 제외)
  - PM 답(2026-12-03): Q1 웹 L-S6d는 계획대로 W3(그때까지 L-S9로 보이는 공백 허용, tester 전달은 PM) / Q2 403 뒤 재시도 동작은 W3 때 designer·qa 확인 / Q3 app-core `Session` 내보내기 제거 영향(C1-2~, `backup/c1-full` 코드 → shared `SessionResponse`)은 C1-2 지시 때 PM이 전달. 리뷰 대기 중 수정 금지(→ 아래 fix1에서 해제)
  - **리뷰 1회차 반영(fix1, 2026-12-03)** — 입력 QA `2026-12-03-1-1-f1-contracts.md`(O-1·O-2·Y-1~3·Z-1), agy High(=O-1)
    - O-1: 사용 중 재발급 403 때 access를 **지우지 않고** `accessStale` 표시 → 다음 요청은 만료 access를 보내지 않고 재발급부터(성공 → 계속·거부 풀림 / 403 → 그대로 실패·알림 1번 / 401 → L-S8). 로그인 상태(토큰 있음) 유지라 화면 이동이 /login으로 가지 않음. R1-2(옛 토큰으로 401→403 되풀이)도 만족. 재발급 제외 경로(로그아웃)는 그대로 보냄
    - O-2·Z-1: web `onActiveAcademyChanged` = `queryClient.clear()` + `refetchSessionOnce()`(PM 결정: 학원 전환처럼 캐시 비움)
    - Y-1 shared import 합침, Y-3 web `app/refresh-recovery.test.tsx`(예전 동작에서 실패 확인), Y-2 일부: MSW 재발급이 소속 행 있는 학원만 유지(2.6). 재발급 403·409·429·사용 중 만료 시나리오는 F2로
    - 테스트 app-core 168, web 52, e2e 7. **줄 수 1,033(docs 제외) — 1,000 초과, PM 보고**(Retry-After를 F2로 옮기면 약 957)
  - **fix2 (2026-12-03, PM 결정 A)**: 재발급 보강 ④ `Retry-After`(`retryAfterSeconds`·`parseRetryAfter`·`toError` 헤더 전달·테스트)를 F1에서 빼고 **F2로** 옮김(계획 F1·F2 행·10장 기록). 최종 968줄(소스 440·테스트 528), app-core 155, web 52, e2e 7. 빼 둔 코드 참고: 1-1 계획 3.4 ④·01-auth 6.1(정수 초만, 그 밖 null)

- **0-5 C1-2 구현 (2026-12-03, worktree `feat-0-5-c1-mobile-web`, 브랜치 `feat/0-5-c1-2-mobile-base`, 미커밋·미스테이징 — qa 대기)**
  - `backup/c1-full`에서 가져와 조정: TanStack Router(파일 경로)·시작 흐름(COOKIE)·`_app`(콘텐츠 영역만)·첫 탭 출석 1개·로그인 자리(L-D1 + `?reason=expired` L-S8)·`/status` 최소 자리(L-D1 "학원 상태 안내 … Phase 0-5")·L-S1 스켈레톤·MSW mock 모드(`dev:mock`)·Vite 프록시·optimize-locales
  - F1 반영: 세션 타입 = shared `SessionResponse`, context에 `onActiveAcademyChanged`(캐시 비움 + 세션 재조회, 웹과 같음). `onRefreshRejected` 배너는 1-1 M3, `onRefreshTokenSaveError`는 BODY(M1)
  - 처음 1,326줄 → **사용자 결정 안 G**(fix1): 공통 오류 화면(CommonStates·RouteErrorState·OfflineBanner)·오류 테스트·`refresh-recovery.test.tsx`·`test/user.ts`(+ user-event 의존성)를 **C1-3으로**. 옮긴 파일 사본: PM 스크래치 `c12-moved/`(refresh-recovery·startup 전체본은 backup에 없음). C1-2 동안 경로 오류는 TanStack 기본 오류 화면(영문 — 임시, 0-5 계획 6장 기록)
  - 최종 913줄(docs 9 포함, 생성물 제외). mobile-web 테스트 13, 전체 검증 통과
- **1-1 F2b 판정·목록·조사 구현 (2026-12-03, worktree `feat-1-1-f2b-entry`, 미커밋 — qa 대기)** — F2는 사용자 결정으로 F2a(통신, 병렬 다른 작업자)·F2b(이것)·F2c(MSW, 나중)
  - `auth/entry.ts` `resolveEntry(session, product)` → `admin | status(L-S5a~c·L-S6a~d·L-S9) | ack | first(role)`. 판정 2 "웹 소속 있음" = 활성 학원 또는 목록 중 웹 역할. 모바일 7~10(원장·강사 전용)·READY 역할 불일치·알 수 없는 state → L-S9
  - `auth/academy-options.ts` `academyOptions`(현재 → selectable 가나다(`Intl.Collator ko-KR`, 같으면 academyId) → 불가 가나다, 중복 academyId 1개, 제품 역할·REJECTED·LEFT 방어 제외), `academyBadge`(D-1 하나), `unselectableReason`, `canChooseOtherAcademy`(D-2)
  - `format/josa.ts` `withTopicParticle`·`withObjectParticle`·`withDirectionParticle`((으)로: 받침 없음·ㄹ → 로). 한글 아니면 두 형태. web `states/josa.ts` 교체는 W3
  - 테스트 도우미 `src/test/session-builder.ts`(tsconfig exclude `src/test` — dist 제외). app-core 테스트 206(+51). 684줄(소스 ~295·테스트 ~390)
  - 아직 web(`canEnterWebAcademy`·AcademySwitcher `blockedBadge`)은 새 함수로 안 바꿈 → W2·W3
  - **QA 반영(fix1, 2026-12-03, `docs/qa/reports/2026-12-03-1-1-f2b-entry.md` 통과)**: Y-1 `canChooseOtherAcademy` = `academyOptions` 기준(중복 제거 같게), Y-2 판정 2 목록 경로 테스트, I-2 `Intl.Collator numeric`. Y-3(계획 표)은 F2a 작업자. I-1(product 불일치 경고) 안 함, I-3·I-4·I-5 기록만
  - **S-1·S-2(미해결 질문 ①~③ + 조사 두 형태 Q4)는 현재 구현 유지, W3 때 designer 확인(PM 결정)**. W2·W3에서 web 옛 판정·배지·`josa.ts` 삭제 확인, web `assertAcademyReady`에 판정 2(웹 소속 있는 운영자) 반영
- **1-1 F2 착수 전 중단 (2026-12-03, 브랜치 `feat/1-1-f2-app-core-auth`, 코드 변경 없음)** — 예상 ~1,300~1,500줄(계획 ~850 + MSW 이월·Z-2, F1 실측 1.5배 경향)이라 나누는 안 보고(scratchpad `f2-report.md`)
  - 추천 안 A: **F2a 통신**(Retry-After·Z-2·login/switch/logout·429 문장, ~630) → **F2b 판정·가짜 API**(resolveEntry·목록 정렬/배지/D-2·조사·MSW, ~860). 안 B = F2b에서 MSW를 F2c로 뺌
  - 설계해 둔 안: Z-2 = 요청 시작 때 "학원 바뀜 순번"을 기억, 재발급 뒤 다시 보내기 직전 바뀌었으면 `ActiveAcademyChangedError`(ApiError 아님·재시도 안 함). 인증 함수 `auth/actions.ts`(ApiClient에 `transport` 공개). MSW는 핸들러 안 상태(로그인·전환·로그아웃) + 시나리오 바뀌면 초기화 + `reset()`, 새 필드는 선택 필드
  - 질문: Q2 Z-2 실패 화면 표시(W3 designer), Q3 web `josa.ts` 교체는 화면 파일이라 W3로, Q4 셸 로그아웃 저장소 삭제 실패 처리, Q5 web 테스트 `reset()` 호출은 W1

- **F2 분할 결정 (2026-12-03, 사용자 안 B)**: F2a 통신(이 worktree) / F2b 판정·목록·조사(다른 작업자 병렬 — `auth/entry`·`academy-options`·`format/josa`) / F2c MSW(다음). Q3 josa 교체 W3, Q5 MSW reset W1, Q4 추천안
- **F2a 구현 완료 (2026-12-03, 브랜치 `feat/1-1-f2-app-core-auth`, 미커밋 — qa 대기)** 794줄(소스 282·테스트 512, docs 제외)
  - errors: `ApiError.retryAfterSeconds`, `parseRetryAfter`(0 이상 정수만), `apiErrorFromResponse` 4번째 인자(헤더), `ActiveAcademyChangedError`(activeAcademyId)
  - client: `toError`가 `Retry-After` 전달. **Z-2** = `academyChangeSeq`(콜백 전에 올림) — 요청 시작 값과 보내기 직전 값이 다르면 throw(401 재시도·다른 요청 재발급·거부 뒤 먼저 재발급 모두). `ApiClient.transport`·`saveRefreshToken`·`deleteRefreshToken`(1회 재시도 `withOneRetry`), 새 콜백 `onRefreshTokenDeleteError`
  - `auth/actions.ts`: `login`(아이디 trim, refreshTransport = api.transport.kind, 전송 방식 다르면 응답 오류, BODY 저장 → access), `switchAcademy`, `logout`(COOKIE 실패 = 던지고 로그인 유지 / 401·2xx = 성공, BODY = 저장소 값 본문, 결과와 무관하게 access·저장소 삭제). 캐시 처리는 앱
  - `auth/rate-limit.ts`: `retryAfterSentence`·`rateLimitMessage('login'|'default')`·`rateLimitScreenDescription`·`LOGIN_RATE_LIMIT_HINT`
  - web `app/refresh-recovery.test.tsx` Z-1 테스트를 Z-2 동작(원요청 실패·1번만 보냄)으로 고침(테스트 파일만)
  - 테스트 app-core 206, web 52
- **F2a QA 반영 (2026-12-03, 입력 `docs/qa/reports/2026-12-03-1-1-f2a-auth-actions.md`, 미커밋)** — 결과 **1,152줄로 1,000 초과 → PR 2개로 나누는 안 보고**(F2a-1 ~477 / F2a-2 ~675)
  - Y-1: `beginSignOut()`(로그아웃 세대 올림 + 진행 중 재발급을 기다림). 재발급 결과는 세대가 바뀌면 저장·access 설정 전후로 버림(`{ ok:false, signedOut:true }`), 그 전에 시작한 요청은 다시 보내지 않고 401 `AUTH_REQUIRED`, `expire()`(L-S8) 안 부름
  - Y-2: `markAcademyChanged()` 공개 — `switchAcademy`·`login` 직후 호출(Z-2 순번 공용)
  - S-2(사용자 결정): `SignOutMarker`(`set/isSet/clear` 동기, `bodyTransport(storage, marker)`). 삭제 2회 실패 → 표시. 재발급 때 표시 있으면 저장 값 안 쓰고 지움(성공 시 표시 해제) → 배너 없이 로그인. refresh 저장 성공 시 표시 해제(실패면 유지). 표시 위치는 M1에서 웹뷰 localStorage(브리지·셸 변경 없음, secureStore와 따로 실패). 한계: 표시 저장 실패·웹 저장소 삭제·출처 변경
  - Y-3 테스트(BODY·COOKIE 경쟁, 전환 경쟁, 로그아웃 200 깨진 본문, 로그인 저장 순서, S-2 4종) — 수정 전 코드에서 3개 실패 확인
  - 계획 문서: 4.1 표 F2a·F2b·F2c, 3.2 로그인 순서(I-2), 9.2 결정 3줄, M1 행에 표시 어댑터, 10장 기록
  - 테스트 app-core 216, web 52
- **F2a agy 리뷰 2절 반영 (2026-12-04, 미커밋)** — 총 **1,313줄**(1,000 초과 그대로, 분할안 갱신 필요)
  - High: 재발급이 `sessionSeq`·`academyChangeSeq`를 시작 때 기억. 도중 새 로그인 → 결과 모두 버림(`{ ok:false, discarded:true }`, 이름 `signedOut`→`discarded`), 409 대기 뒤에도 다시 보내지 않음. 도중 전환 → 회전 refresh는 저장(같은 세션)·access/`onActiveAcademyChanged`는 버림, `{ ok:true }`(기다린 요청은 Z-2)
  - `ApiClient.beginNewSession(id)` 추가: 로그인이 토큰을 넣기 **전에** 호출(sessionSeq↑ + markAcademyChanged + 진행 중 재발급을 기다림) → 옛 세션 저장이 새 refresh를 덮지 못함
  - Medium: 재발급 401의 저장소 삭제를 `deleteRefresh`(1번 더 → `onRefreshTokenDeleteError` + 표시)로 → 만료 전이 유지
  - 경합 재현 테스트 6개(전환 BODY·COOKIE, 로그인 200·409, 401 삭제 실패 시작·사용 중) — 수정 전 코드에서 6개 모두 실패 확인. app-core 222
- **F2a agy 재리뷰(Gemini·Claude) 반영 (2026-12-04, 미커밋)** — 총 1,621줄, **F2a-1 ≈632 / F2a-2 ≈991**(경계: 클라이언트만 쓰는 agy Medium 테스트를 client.test로 옮김)
  - API 변경: `beginNewSession()`(인자 없음, 로그인 POST **전**) + `endNewSession(id?)`, `beginSignOut()` + `endSignOut()`, `authEpoch()`. login·logout은 try/finally로 감쌈
  - 진행 중 로그인·로그아웃이면 새 `refresh()`는 시작 안 함(DISCARDED). 로그아웃 중 새 요청(로그아웃 요청 제외)은 바로 401 AUTH_REQUIRED
  - request: `stopIfChanged` — 401 경로 모든 expire 전에 epoch·sessionSeq·discarded(→ 알림 없는 401)·academyChangeSeq(→ ActiveAcademyChangedError) 확인
  - refreshRequest: 실패 응답도 superseded면 DISCARDED(M2-2). 재발급 본문 학원 = `markAcademyChanged` 값 우선(앱 값이 같아지면 해제, L2-5)
  - switchAcademy: 응답 뒤 `authEpoch` 다르면 401 AUTH_REQUIRED, markAcademyChanged → setAccessToken 순
  - 저장소: 성공 → 표시 지움, 실패 → 표시 먼저 세우고 콜백(예외 무시) — 저장 실패도 표시(L2-3·L2-1)
  - start: discarded면 지금 토큰 기준(L2-4)
  - L2-2(storage.get 예외 정책) 계획 9.2 미해결 기록
  - 재현 테스트 + 수정 하나씩 되돌림 9종 모두 실패 확인. app-core 230. F2a-1 단독(index errors 2줄·actions 제외) typecheck·lint·build·test(185)·web 통과
- **1-1 F2c MSW 구현 (2026-12-04, 브랜치 `feat/app-core-auth-mocks`, 미커밋 — agy·qa 대기)** — 962줄(소스 613·테스트 349, 예상 ~520 초과지만 1,000 안)
  - `handlers.ts`: login·switch-academy·logout 핸들러 추가, 가짜 서버 상태 `MockAuthState`(`createMockAuthState()`·`reset()`, 시나리오 객체가 바뀌면 저절로 초기화) — 로그인 → 세션·재발급 유지, 로그아웃·재발급 401 → 이후 401, 전환 = 서버처럼 판정(목록 밖 404·`selectable:false` 409·원장 대기/반려 학원 → 상태). access 수명 `accessTtlMs`(만료 → 401 `AUTH_TOKEN_EXPIRED`)
  - `scenarios.ts`: 결과 유니온(`MockRefreshResult`·`MockLoginResult`·`MockSwitchResult`·`MockLogoutResult`, 공통 `MockFailure` = 500·네트워크·시간 초과(`delay('infinite')`)), `refreshInUse`(기본 ok)·`retryAfter`·`session: 'raw'`+`rawSession`. 웹·모바일 공통 시나리오 `commonScenarios(base, multi)`: 시작 재발급(csrf·concurrent·rate-limited·timeout), login-*(10), switch-*(5), logout-*(5), expire-*(6, 30초 뒤 만료), 잘못된 데이터 8종
  - **동작 변화**: `signed-out` 시나리오 `data`가 null → 기본 세션(로그인하면 성공하도록). 시작 화면은 그대로 로그인 화면
  - 제한: 브라우저 새로고침 = 가짜 서버 상태 초기화(로그인했어도 다시 로그인 화면)
  - **PM 결정 (2026-12-09)**: PR 하나(커밋 3개: 핸들러·시나리오 / 테스트 / docs), 새로고침 시 상태 초기화 제한 수용(sessionStorage 저장 안 함), `signed-out` data 변경 수용, 로그인 400 `field: ''` = `INVALID_TYPE`(00-common 5.1·5.4와 맞음) 유지, 시작 재발급 403·409·429·시간 초과·로그아웃 401 시나리오 유지. 코드 변경 없이 qa·agy 결과 대기
  - **리뷰 반영 (2026-12-10, QA `docs/qa/reports/2026-12-09-1-1-f2c-auth-mocks.md` + agy·PM, 미커밋)** — 코드 1,331줄(소스 677·테스트 654) + docs → 1,000 초과
    - **PR 2개로 나눔 (PM 승인 2026-12-10)**: ① 가짜 서버 기본 흐름(코드 928) = 브랜치 `feat/app-core-auth-mocks`에 PM 커밋(354fd25 소스·c9fe1e4 테스트·885cad9 docs). ② 전환·시작 재발급 오류·잘못된 데이터 = 브랜치 `feat/app-core-auth-mocks-switch-bad-data`(① 위)에서 scratch `f2c-final/` 보관본을 되돌림 — 추적 파일 5개는 재확인 받은 `tracked-full.diff`와 파일별 동일, 새 파일 3개는 보관 사본과 동일. ①에서는 409·403·429 에러 형식을 사용 중 재발급(`expire-*`)으로 검사(②에도 유지)
    - Gemini Low 반영: `switch-session-invalid` 테스트가 응답 토큰 리터럴을 단언(`issueAccess`로 되돌리면 실패 확인) — ②
    - Y-1: 재발급·전환·로그인은 본문을 먼저 읽고 판정·상태 변경은 기다림 없이(세션 `slow`도 지연 먼저). 경합 테스트는 `setupServer`로는 재현 안 됨(본문을 다 받은 뒤 핸들러 실행) → MSW 공개 `getResponse(handlers, request)` + 본문을 붙잡는 `gatedRequest`로 재현, 옛 순서로 되돌리면 실패 확인(재발급·전환)
    - Y-2: `AUTH_INVALID_CREDENTIALS`·`ACADEMY_NOT_SELECTABLE`·`AUTH_REFRESH_CONCURRENT` 5.3 문구를 handlers 상수로 직접(errors.ts 안 바꿈). Y-3: `switchedState`(MOBILE∧PENDING_CONSENT → CONSENT_PENDING 먼저), 같은 학원 = 필드 유지·state만, 원장 반려 = 예시 사유(픽스처 문장). invalid-session은 상태 안 바꾸고 리터럴 토큰
    - Y-4 + Gemini 테스트: 에러 응답 전부 `ApiErrorBodySchema`·헤더 ID·5.3 문구(`expectErrorBody`), 만료 전(TTL−1ms) 재발급 없음, 로그아웃 뒤 옛 access `AUTH_SESSION_REVOKED`, 원장 대기·반려 전환, 동의 대기 학생, 같은 학원 멱등, 전환 뒤 새 클라이언트, logout-unauthorized·offline·timeout 뒤 상태, BODY 사용 중 회전
    - I-1: web·mobile-web `test/msw.ts`에 `createMockAuthState()` 전달 + `setMockScenario`·`resetMockScenario`에서 `reset()`(W1·M1에서 당김)
    - 테스트 구조: 공통 준비 `src/test/mock-server.ts`(빌드 제외), ① `auth-scenarios.test.ts`(로그인·로그아웃·재발급·만료·에러 형식·상태) ② `switch-and-bad-data.test.ts`(전환·잘못된 데이터) — PR 분할 경계와 맞춤
    - 계획 문서 4.1 F2c 브랜치·10장 구현 기록(Y-5). 안 함: I-2(요청 본문 검증), I-5(F1 픽스처 `active()`가 강사 학원에도 `appliedAt` — 범위 밖, 기록만)

- **0-5 C1-3 구현 (2026-12-04, 브랜치 `feat/mobile-web-error-screens-tabs`, 미커밋 — qa 대기)** — 기준: 0-5 계획 6장(안 G 경계), C1-2 QA I-1·I-4·Y-1
  - 공통 오류 화면: `states/CommonStates.tsx`(L-S4·L-S3b·L-S3a(요청 ID)·L-S7, 모바일 문구 "원장님", [다시 시도] Primary), `states/RouteErrorState.tsx`(콘텐츠 영역 `RouteErrorState` = 라우터 `defaultErrorComponent` / 전체 화면 `FullPageRouteError` = 루트·`_app`·`/status` errorComponent), 루트 `notFoundComponent` 전체 화면 L-S3b, `layout/OfflineBanner`(안전 영역 top, 라이브 영역 상시)
  - 탭 경로 5개(grades·bills·quizzes·notices·consultations) + `tabGuard`(`ForbiddenRouteError(allowed)` → 콘텐츠 영역 L-S4, 리다이렉트 없음). 모바일 L-S4는 원장이 없어 viewerRole 없음
  - 테스트: startup(+시작 오류·[다시 시도]·L-S3b·탭 권한·탭 8종), `RouteErrorState.test`(작은 라우터로 서버 403·404·시간 초과·5xx), `OfflineBanner.test`, `refresh-recovery.test`(재발급 403 뒤 탭 이동·다음 재발급 성공 / 학원 바뀜 → 캐시 비움·세션 1번·/status — `queryClient.clear()` 빼면 실패 확인). mobile-web 40
  - `@testing-library/user-event` 추가(catalog). 701줄(소스 ~349·테스트 ~352, 생성물·docs 제외)
  - QA Y-1 도우미(`TAB_ORDER`·`ROLE_LABEL`·`rolesForTab`·`reset`)는 이제 사용됨. `onBack`·`size`는 C1-4·C2용으로 남음. Y-2(라벨·역할 판정 app-core 이동)는 안 함(1-1 F2·M3 — PM 판단)
  - PM 답(2026-12-09): ① QA Y-2는 1-1 F2·M3에서 처리 ② 사용 중 재발급 403 배너는 M3, 그때까지 L-S3a 유지 ③ `/status` 임시 문구는 C1-4에서 교체(그대로 둠)
  - **리뷰 반영(fix1, 2026-12-09, 미커밋 — 입력 QA `2026-12-09-0-5-c1-3-mobile-errors.md`(통과, 🟡5) + agy Gemini·Claude, mobile-web만)**
    - OfflineBanner: 끊길 때 `showReconnected`도 false → effect 정리로 이전 타이머 끝냄, 다음 연결 때 2초 새로 셈(수정 전 코드로 새 테스트 실패 확인)
    - `/login` `errorComponent: FullPageRouteError`(QA I-1), 루트 주석 정정(루트는 시작 오류를 그리지 않음)
    - 테스트: 배너 재연결 반복·오프라인 마운트, startup 앱 통합 배너(main 밖 — `<OfflineBanner />` 빼면 실패, QA M10), 403 학원 상태 → 세션 재조회 실패 → 전체 화면 L-S3a(`removeQueries` 빼면 실패), L-S3b [처음 화면으로] → 첫 탭, refresh-recovery 두 번째 호출 순서 `['refresh','probe']`(app-core dist에서 accessStale 무시 변이 → 실패, 옛 검사 `refreshCalls 2`는 통과했음 = agy M-1 확인), RouteErrorState NetworkError·RefreshRejectedError·ActiveAcademyChangedError. mobile-web 47
    - **안 함(PM 결정)**: QA Y-1·Gemini M2·Y-5 → 1-1 W3·M3(공용 코드로), Y-2·Z-2 → 사용자 확인 대기(Primary 유지), Y-3·Z-1 → C2 designer, I-8 → M3, I-3 → C2·C3, 사용 중 네트워크 오류 콘텐츠 L-S7(agy Claude L-2) → 미해결 유지
    - **W1에서 웹도 반영**: 오프라인 배너 타이머, `refresh-recovery` 요청 순서 검사, `/login` errorComponent (1-1 계획 10장 기록)

- **1-1 U1 ui 폼·대화상자 (2026-12-10, worktree `feat-ui-form-dialog`, 미커밋)** 1,000줄을 넘어 PR 둘로: U1a TextField·PasswordField(입력 토큰 포함) / U1b Dialog(대화상자 토큰 포함). ui 테스트 128(U1a만 118). designer 결정안 `docs/designer/changes/2026-12-10-u1-field-dialog-values.md` 사용자 승인(2026-12-10) 반영
  - `TextField`: RAC TextField + `Group`(테두리는 칸 틀 — 2px = 1px 테두리 + 안쪽 1px 그림자), `validationBehavior="aria"`, `errorMessage`가 도움말 자리를 대신, `ref`는 input. 간격 라벨→칸 8·칸→문구 8·문구끼리 4(`.messageSlot`), 토큰 `input-padding-x` 12/16·`field-message-size/line` 13·18/14·20
  - `PasswordField`: 일반 RAC Button(`aria-pressed` 없음), 이름 `${label} 보기/숨기기`, 칸 바로 뒤 숨은 polite 영역 "비밀번호가 보여요/숨겨졌어요"(처음 비어 있음), 대문자·자동 고침 끔, `capsLockHint`(웹만, `data-slot="caps-lock-hint"`)
  - `Dialog` = 7.10 확인 대화상자(X 없음, `actions` 필수, `alertdialog`), 토큰 `dialog-*`(모바일 폭 440), 본문이 넘칠 때만 `tabIndex=0`(ResizeObserver로 본문·내용 크기 감시). 닫기 막기 옵션은 M4
  - 리뷰(QA 🔴0 🟠1 🟡1, agy·PM 지적 없음) 반영: O-1 에러 칸 hover 때 바깥 1px가 neutral-700 → hover 규칙에서 `[data-invalid]` 제외. Y-1 `styles.test.ts`에 결정안 토큰 값·에러 2px·hover 제외·보기 버튼 터치 영역·대화상자 최대 높이 검사 + Caps Lock keydown만 오는 경우 테스트 → 변이 27개 모두 잡힘. S-4 주석 "바깥 inert(대체: aria-hidden)"
  - QA 설계 이슈 결정안(`docs/designer/changes/2026-12-10-u1-qa-design-issues.md`, 사용자 승인 2026-12-10) 반영: S-1 Dialog·Drawer `isDismissable` 끔 → 딤은 `utils/useDimDismiss.ts`(누른 곳·뗀 곳 모두 딤일 때만, 닫기는 click에서), Dialog 숨은 버튼 없음, Drawer는 숨은 버튼 "{이름} 닫기"(tabIndex −1) — RAC `DismissButton`은 `aria-label`을 받지만 RAC가 다시 내보내지 않아(`react-aria` 직접 의존성 필요) 같은 모양의 버튼을 직접 둠(U1b). S-2 PasswordField가 문서 캡처 단계 `submit`에서 제출된 폼이 칸의 `input.form`(ref로 읽음)일 때·`pageshow` persisted에서 `flushSync`로 숨김 + 알림 비움 — 화면의 React onSubmit(Capture 포함)보다 먼저(U1a, QA I-10 반영). S-3 읽기 전용은 배경만, 투명 테두리는 focus·error·disabled가 아닐 때만, disabled는 그림자도 지움(U1a). 변이 20개 모두 잡힘
  - 알게 된 것: 앱이 base.css를 컴포넌트 CSS보다 나중에 불러와 같은 우선순위 `outline: none`이 `:focus-visible`에 진다 → `.input:focus-visible`·`.dialog:focus-visible`로 해결. 기존 Drawer·Popover·Menu·Sheet 6곳도 같은 패턴(미수정, PM 보고). user-event는 CapsLock을 끈 상태를 다음 키부터 보고, 헤드리스 Chromium은 CapsLock을 못 켬(`modifierCapsLock` 합성 이벤트로 실측)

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
- (C1-2, 2026-12-03) `/status` 자리 문구("학원 상태 안내 … Phase 0-5") 임시 사용 — PM 답(2026-12-09): C1-4에서 교체하므로 그대로 둠. C1-3은 `c12-moved/`(작업 폴더 밖이라 읽지 않음) 대신 `backup/c1-full`·웹 코드 기준으로 다시 씀
- (C1-3, 2026-12-04) 탭 경로 안 오류의 L-S3a·L-S7은 콘텐츠 영역에 그림(00-layout 4장 "상단 바와 탭 바 사이"). 탭 경로에 아직 loader가 없어 앱 흐름으로는 서버 403·404를 만들 수 없음 → 작은 라우터 테스트로 확인
- (U1, 2026-12-10) QA 설계 이슈 S-1~S-3은 결정안 승인으로 해소·반영. 기록만: I-5 넘칠 때 포커스 받는 본문에 역할·이름 없음(tester 스크린리더 확인), I-6 보기 버튼 `2rem`·아이콘 `1rem` 리터럴(토큰 검사 허용, 7.2 문장 값), I-9 `label: string`이라 "(선택)" 표시 불가 → 1-3·1-4 가입 화면 때 API 결정
- (U1, 2026-12-10) designer 질문 ①~⑦은 결정안 승인으로 해소. 남은 것: AU-M5 진행 중 닫기 막기(designer 추천 = 막음) → M4에서 `Dialog` 옵션 추가, 기존 오버레이 4종 `outline` 우선순위 문제 처리 시점(PM)
- (F2b, 2026-12-03) ① 운영자인데 웹 소속이 하나도 없고 state가 NO_ACADEMY가 아닌 경우(MEMBERSHIP_INACTIVE + activeAcademy null 등) — 표 그대로 아래 판정(L-S6d). 운영자 영역으로 보낼지 designer 확인 ② APPROVED∧ACTIVE인데 selectable=false(방어) 이유 문구 — 일반 문구 "지금은 선택할 수 없는 학원이에요" ③ 웹 READY+approvalAckRequired인데 강사 역할(방어) → 지금 ack
- (F1, 2026-12-03) 사용 중 재발급 403 뒤 동작 — fix1에서 access 유지 + 다음 요청 먼저 재발급으로 바꿈. 배너 표시·해제는 W3 때 designer·qa 확인(PM)
- (1-1 계획, 2026-12-03) Q1~Q7 결정됨(9.2). 남은 backend 요청(backend 계획에 없음 → PM 전달): shared 스키마 PR 먼저, 개발 `AUTH_COOKIE_SECURE=false` 안내(셸 밖 LAN IP·Safari localhost), 상태별 시드 계정
- 결제 앱 호출 시 Android `intent://` 처리 (결제 기능 때)
- designer 확인 요청(plans 10.2): L-S8 배너 표시 시점, 탭 이동 후 마지막 화면 유지 여부, 메뉴·탭 Lucide 아이콘 지정, 7.15 요청 ID 갱신
- backend Q6(zod 공유)는 00-common Q7로 확정됨 → frontend-stack 11.2 확정 표기는 0-5 C 단계에서
- 확인 필요: TanStack Router TS6 공식 지원 문구, RAC Sheet 실기기 스와이프, lucide-react-native 셸 사용, vaul 유지 상태(참고용)

- **B 단계로 미룸 (PR A 리뷰)** → (2026-12-03 PR B에서 처리: Playwright 계산 스타일·I18nProvider·optimize-locales·요청 ID 복사 버튼. 남은 것: turbo `test:e2e`(backend B5), 폴백 탭바(PR C), check-tokens 한계): turbo `test:e2e`(backend B5), Playwright computed style 비교(토큰 실제 적용), I18nProvider ko-KR + optimize-locales-plugin, 요청 ID [복사] 인라인 텍스트 버튼(웹 높이 28·모바일 터치 44, `--inline-button-size`/`--inline-button-hit-size` 토큰 준비됨), 웹 폴백 탭바 라벨(`--tab-bar-label-size` 12px 토큰 준비됨), check-tokens 한계(선택자 스코프·TSX 인라인 style 미검사)
- **C 단계로 미룸 (QA R1)**: R1-B 글꼴 표시 시점·CLS 측정, R1-C 스크린리더 실기기 확인(status 영역 지연 채움 동작)
- (2026-12-02 designer 확인 반영) on-inverse-pressed 18%, `--color-toast-danger-action-fg`(흰색)+밑줄, base.css html에 `touch-action: manipulation`(두 번 탭 확대만 차단)
- designer 확인 요청: 새 토큰 `--color-on-inverse-hover/pressed`(토스트 동작 버튼), `--inline-button-hit-size`, `--spinner-stroke*`, `--duration-spinner*`, 최대 폭 토큰들. Variable 600 굵기 체감 차이 실화면 확인(자동 검증 불가)
- (PR A 보고) 확인 요청: apps/mobile에 react-dom 추가 승인, 컴포넌트 전용 의미 토큰 이름(tokens.css 후반부) designer 확인, 글꼴 CSS 64KB gzip 비용, CountBadge·NewDot 추가

- (PR B 질문, 2026-12-03) ① shared에 SessionResponse·RefreshResponse 스키마 추가 요청(backend) ② 상태 화면 아이콘 Lucide 매핑 designer 확인(alert→circle-exclamation-point 등) ③ 웹 학원 전환 목록의 학원 반려(REJECTED) 소속 표시(지금: 선택 불가 + "반려됨") ④ 등원 기록 메뉴 노출 기준(등원 출석 설정 값 API 없음 → 지금 숨김) ⑤ 운영자 아닌 사람의 /admin = 전체 화면 L-S4로 처리 ⑥ api `issue-to-field-error` 2초 성능 테스트가 turbo 병렬 실행에서 실패(단독·순차는 통과) — backend 확인

- (PR B 리뷰, 2026-12-03) **1-1에서 확정(designer)**: D-1 학원 반려 소속 표시(지금 선택 불가 + "반려됨"), D-2 L-S6b [다른 학원 선택] 조건(지금 항상 표시), D-3 [새로고침] 실패 안내(지금 없음), D-4 비운영자 `/admin`(지금 전체 화면 L-S4), D-5 상태 화면·접기 아이콘(지금 임시). D-6 사용 중 재발급 거부 배너도 1-1. B-3 api 성능 테스트는 backend 수정
- C 단계 실기기 확인 추가: Web Locks 잠금 대기 시간 제한 없음(N-2), 라이브 영역 읽힘(B-14 — VoiceOver·TalkBack)

## 알게 된 사실 (2026-12-01)
- (2026-12-03) TanStack Router 스크롤 복원은 window 외 요소도 스크롤 위치를 추적해 다음 경로로 **복사**한다 → 레이아웃 스크롤 영역은 `scrollToTopSelectors`에 넣어야 새 경로에서 맨 위
- (2026-12-03) MSW 3: `listen`/`start` 옵션은 `onUnhandledFrame`. `msw init`은 대화형 질문으로 멈춤(파일은 생성됨). 루트 .gitignore가 `.env.*`를 무시 → mock 모드는 `--mode mock` + `import.meta.env.MODE`로 판단
- (2026-12-03) TanStack Router 플러그인 `routeFileIgnorePattern`으로 `*.test.*`·`*.module.*` 제외. vitest는 커밋된 routeTree.gen.ts 사용. Playwright 1.65는 chromium-headless-shell-1255 필요(`playwright install chromium`)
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

- (2026-12-02) pnpm auto-install-peers가 expo의 선택 peer react-dom을 최고 버전(19.3.1)으로 해석 → 앱 catalog를 19.3.0으로 바꿔도 경고 남음. apps/mobile에 react-dom을 직접 선언해야 해소
- (2026-12-02) RAC Button은 `aria-busy`를 DOM에 넘기지 않음 → `render` prop으로 부착. Menu 이름은 트리거 버튼 aria-labelledby가 우선. RAC 기본 로캘은 브라우저(jsdom=en-US, 숨은 "Dismiss" 버튼) → 앱에서 I18nProvider ko-KR 필요(B)
- (2026-12-02) RAC Sheet는 스크롤 기반: jsdom에 `Element.scrollTo`가 scrollend를 보내는 스텁 + IntersectionObserver·ResizeObserver 스텁 필요(packages/ui/src/test/setup.ts)
- (2026-12-02) NodeNext에서 user-event는 `import { userEvent }`(named)로 써야 타입 통과
- (2026-12-02) Pretendard 3굵기 dynamic subset → 앱 CSS 180KB(gzip 64KB, @font-face 276개) + woff 폴백 파일까지 출력(브라우저는 woff2만 받음)

## 작업 로그
- 2026-12-10: 1-1 U1 구현 → designer 결정안 승인분 반영(간격·토큰·보기 버튼 알림·모바일 폭 440·넘침 스크롤, 포커스 외곽선 우선순위 버그 수정). 전체 검증·브라우저 실측 통과, 커밋 안 함
- 2026-12-10: U1 리뷰 수정(QA O-1·Y-1·S-4·I-2), PR을 U1a·U1b로 나눔 — U1a만 둔 임시 worktree에서 build·typecheck·lint·test 통과 확인
- 2026-12-10: U1 QA 설계 이슈 S-1~S-3 반영(딤 직접 처리·서랍 "메뉴 닫기"·제출 때 숨김·읽기 전용 포커스 2px). 브라우저 실측(CDP 접근성 트리) 확인, U1a 단독 검증
- 2026-12-10: QA 재검사 1 통과 뒤 Y-2 테스트 보강(focus 2px·hover/read-only `:not`·딤은 click에서·숨김 클래스)·I-10(ref로 폼, 리스너 정리 테스트)·I-12 주석. 변이 11개 모두 잡힘, I-13은 유지
- 2026-12-10: F2c ② 되돌림(브랜치 `feat/app-core-auth-mocks-switch-bad-data`) — 보관본과 동일 확인, docs 분할 기록 갱신. ② 상태 typecheck·lint·test(순차) 통과, 커밋 안 함
- 2026-12-10: F2c PR 분할 — Gemini Low 반영 뒤 ② 최종본 scratch 보관, 작업 폴더를 ①로 만듦. ① 단독 typecheck·lint·test(순차)·app-core build 통과, 커밋 안 함
- 2026-12-10: F2c 리뷰 반영(QA Y-1~Y-5·I-1·I-3·I-4 일부, agy·PM L-2). 전체 검증 통과, 코드 1,331줄 → PR 2개 분할안 보고, 커밋 안 함
- 2026-12-09: F2c PM 결정 5건 기록(코드 변경 없음). qa·agy 결과 대기
- 2026-12-04: 1-1 F2c(MSW login·switch·logout·사용 중 만료·재발급 403/409/429·잘못된 데이터) 구현. 전체 typecheck·lint·test(순차) 통과, 962줄(+memory), 커밋 안 함
- 2026-12-09: C1-3 리뷰 반영 fix1(배너 타이머, /login 오류 컴포넌트, 테스트 7종 보강 — 변이 4종으로 실패 확인). typecheck·lint·test(순차)·prettier 통과, mobile-web 47, 커밋 안 함
- 2026-12-09: C1-3 질문 3개에 대한 PM 답을 기록(Y-2는 F2·M3, 재발급 403은 L-S3a 유지, /status 문구 유지). 코드 변경 없음, QA·agy 리뷰 대기
- 2026-12-04: 0-5 C1-3 구현(공통 오류 화면·오프라인 배너·탭 경로 5개·탭 권한 L-S4·재발급 보강 회귀 테스트). typecheck·lint·test(순차·병렬) 통과, mock 개발 서버 390 폭 확인, 701줄, 커밋 안 함
- 2026-12-03: C1-2 fix1 — 안 G로 오류 화면·관련 테스트를 C1-3으로 옮김(사본 c12-moved), 913줄. 전체 검증 통과, 커밋 안 함
- 2026-12-03: C1-2 구현(백업에서 가져와 shared 세션 타입·F1 콜백 반영, 임시: 첫 탭 1개·/status 자리). 검증 통과, 1,326줄 초과 → 나누기 안 G 보고, 커밋 안 함
- 2026-12-03: F2b QA 반영(Y-1·Y-2·I-2). 전체 검증 통과, 커밋 안 함
- 2026-12-03: 1-1 F2b(진입 판정·학원 목록·조사 함수) app-core 구현. typecheck·lint·test(순차) 통과, 684줄, 커밋 안 함
- 2026-11-30: (PM) 뼈대 구성
- 2026-12-01: 0-1 프론트 기술 선정 추천 문서 작성(제안). 스크래치 PoC로 TS6·Vite8·React19 호환 확인, 설치·코드 변경 없음
- 2026-12-01: UI 구현 비교 PoC(shadcn/ui vs RAC, 스크래치 `poc-ui/ws`) → frontend-stack.md 5.5 추가, 추천 유지. 프로젝트 설치·코드 변경 없음
- 2026-12-01: PM 지시로 frontend-stack.md 확정본 정리(승인됨, 결정 기록 표·미결 절·Node 24 반영). 코드 변경 없음
- 2026-12-02: 0-5 앱 골격 구현 계획 초안 작성(`docs/frontend/plans/0-5-app-skeleton.md`, 제안). npm view로 버전·peer 확인, React 사본 문제·jest-dom 8 비호환·셸 브리지 출처 미검사 발견. 코드·설치 변경 없음
- 2026-12-02: PM 지시로 0-5 계획에 사용자 결정 반영(9.1 결정 기록, Q2 jsdom 29.1.1·Q4 React 19.3.0), 문서 상태 승인됨. 코드 변경 없음
- 2026-12-02: 0-5 PR A 구현(catalog·React 19.3.0 단일화·packages/ui·앱 테스트 설정). build·typecheck·lint·test 전체 통과, 커밋 안 함
- 2026-12-02: PR A 리뷰 수정 1~13 반영(Variable 글꼴 비차단 로드·라이선스 동봉, UiProvider, Toast 버그 재현 테스트 후 수정, check-tokens 강화 등). install·build·typecheck·lint·test 통과, 커밋 안 함
- 2026-12-02: QA R1-A·R1-D 반영(watch 증분 복사, mobile-web 테스트 래퍼). 커밋 안 함
- 2026-12-02: designer 확인 3건 반영(pressed 18%, danger 토스트 동작 버튼 흰색·밑줄, touch-action). ui 테스트 88개, 커밋 안 함
- 2026-12-03: 0-5 PR B 구현(app-core·web 골격·ui 추가). typecheck·lint·test 통과(test는 순차 실행 기준, 병렬 시 api 성능 테스트 1건 불안정), Playwright 5건 통과, 커밋 안 함
- 2026-12-03: PR B 리뷰 1회차 반영(QA B-1·2·4~7·9~15, agy 4건, N-1). typecheck·lint·test(순차) 통과, e2e 7, 빌드 통과, 커밋 안 함
- 2026-12-03: 1-1 frontend 구현 계획 초안(`plans/1-1-auth.md`) — PR C를 C1~C3으로 나눠 먼저, 1-1 PR 9개(F1·F2·U1·W1~W3·M1~M4), 질문 Q1~Q7. 코드·설치 변경 없음
- 2026-12-03: 1-1 ② 승인 결정 9.2 기록, backend 계획과 PR 이름·의존 대조(A1 → F1, A6·A7·D1·D2 → 통합 확인 일치)
- 2026-12-03: C1을 4개 PR로 나눔(사용자 결정). C1-1(app-core 모바일 판정·픽스처) 워크트리에 준비, typecheck·lint·test 통과, 커밋 안 함
- 2026-12-03: C1-1 QA 반영(Y-1~Y-3, I-3·I-4 일부). typecheck·lint·test 통과, 커밋 안 함
- 2026-12-04: F2a agy 재리뷰 반영(Gemini Medium·M2-1~4·L2-1·3·4·5, L2-2 기록). 전체 검증 통과, F2a-1 ≈632 / F2a-2 ≈991, 커밋 안 함
- 2026-12-04: F2a agy 리뷰 반영(High 재발급·전환/로그인 경합, Medium 401 삭제 실패). 전체 검증 통과, 1,313줄, 커밋 안 함
- 2026-12-03: F2a QA 반영(Y-1·Y-2·Y-3·S-2·계획 표). 전체 검증 통과, 1,152줄 초과 → PR 2개 분할안 보고, 커밋 안 함
- 2026-12-03: F2a 구현(Retry-After·Z-2·인증 동작·429 문장), 794줄. typecheck·lint·test(순차) 통과, 커밋 안 함
- 2026-12-03: F2 범위 설계·줄 수 추정 → 1,000줄 초과 예상으로 착수 전 중단, 분할안(F2a·F2b) 보고. 코드 변경 없음
- 2026-12-03: F1 fix2 — Retry-After를 F2로 옮김(PM 결정 A), 968줄. 전체 검증 통과, 커밋 안 함
- 2026-12-03: F1 리뷰 1회차 반영(O-1 access 유지·먼저 재발급, O-2·Z-1 캐시 비움 재조회, Y-1·Y-3, Y-2 일부). 전체 검증 통과, 1,033줄 초과 보고, 커밋 안 함
- 2026-12-03: 1-1 F1 구현(shared 스키마 교체·재발급 보강 ①~④·Q4·픽스처 selectable/L-S6d·xfwd, QA C1-1 I-1·I-2 반영). typecheck·lint·test·e2e 통과, 커밋 안 함
