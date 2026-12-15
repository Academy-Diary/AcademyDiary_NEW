# 1-1 인증 — frontend 구현 계획

> 문서 상태: 승인됨 (2026-12-03) · 담당: frontend · 작성: 2026-12-03
> 기준(모두 승인됨 2026-12-03): `docs/designer/screens/01-auth.md`, `docs/designer/prototypes/01-auth/{web-auth,mobile-auth}.html`, `docs/backend/api/01-auth.md`(특히 10.1·11.3), 개정된 `docs/designer/screens/00-layout.md`·`docs/designer/design-system.md`·`docs/backend/api/00-common.md`, `docs/frontend/plans/0-5-app-skeleton.md`(승인 2026-12-02), `docs/frontend/decisions/frontend-stack.md`
> 범위: 계획 문서다. 코드·`package.json`·설치는 ② 계획 승인과 PM 구현 지시 뒤에 바꾼다.
> 표기: ✅ 계획 확정안 · ❓ 사용자 결정(9장, 추천 포함) · 🔎 구현 때 실측 · 📌 다른 역할에 필요한 것(8장) · 💡 제안(설계 밖, 승인 시에만)

---

## 0. 요약

| # | 내용 |
|---|---|
| 1 | 1-1 frontend 작업: 웹(로그인·앱 시작·학원 전환 실행·로그아웃·상태 화면 보완·CSRF 거부 배너)과 모바일(로그인·셸 BODY 재발급·`secureStore`·학원 전환 실행·내 정보·로그아웃 확인), 공용 app-core(임시 계약 → shared 스키마 교체, 인증 API 함수, 진입 판정·목록 정렬 함수). 비밀번호 변경은 1-6(메뉴만 L-D1) |
| 2 | **0-5 PR C(모바일 골격)는 1-1과 합치지 않고 먼저 한다**(❓Q1 추천). 다만 PR당 1,000줄 규칙 때문에 C를 **3개(C1~C3)로 나눈다**(❓Q2 — 승인된 0-5 계획 6장 "PR 3개"를 바꿈). C는 웹 1-1 작업과 **병렬**로 진행하고, 모바일 1-1 PR(M1~)은 C 병합 뒤 시작 |
| 3 | 1-1 frontend PR은 **9개**: 공용 F1·F2·U1 → 웹 W1·W2·W3 → 모바일 M1·M2·M3·M4. 각 PR 500~950줄(생성물 제외, 테스트 포함 — ❓Q3) |
| 4 | backend 의존: **shared 스키마 PR = backend A1(`feat/1-1-a1-shared-auth`)만 F1의 선행 조건**이다. 나머지 frontend PR은 모두 MSW로 진행하고 backend 엔드포인트를 기다리지 않는다. 실제 API 연결 확인은 backend A6(로그인·세션·로그아웃)·A7(재발급·전환) + DBA D1(① 마이그레이션)·D2(시드) 병합 뒤 **통합 확인 단계(6.3)** 에서 |
| 5 | 모든 PR: 기능 브랜치 → 구현(커밋 단위 나눔) → `pnpm typecheck && pnpm lint && pnpm test` → agy 리뷰 → qa → (셸·실기기 관련이면) tester → PR. 커밋은 PM |

---

## 1. 범위

### 1.1 만드는 것 ✅

| 영역 | 1-1에서 만드는 것 | 설계 근거 |
|---|---|---|
| **app-core** | 임시 `auth/contracts.ts` 삭제 → shared `SessionResponseSchema`·`RefreshResponseSchema`(판별 유니온·`activeAcademyId`)·`LoginResponseSchema`·`SwitchAcademyResponseSchema` 사용, `SessionState.MEMBERSHIP_INACTIVE`, `memberships[].selectable` | API 3.1~3.4, 10장 |
| | 인증 API 함수: `login(loginId, password)`(앱이 `product`·`refreshTransport` 고정 주입), `switchAcademy(academyId)`, `logout()` — 응답 access 저장, BODY면 refresh를 `secureStore`에 저장 | API 3.1·3.3·3.5, 11.3-1 |
| | 재발급 보강: ① 응답 `activeAcademyId` ≠ 보낸 `academyId` → 세션 재조회 콜백 ② BODY 409 재시도 전 `secureStore` **다시 읽기** ③ 사용 중 재발급 403 → 앱에 "재발급 거부" 알림(배너용) + 만료된 access 정리(QA R1-2 — 403 뒤 옛 토큰으로 같은 실패를 반복하지 않게) ④ 429 `Retry-After` 읽기(`ApiError.retryAfterSeconds`) | API 3.2·11.3-2·11.3-4, 화면 2.3·2.8 |
| | 순수 함수: **진입 판정**(화면 3장 표 1~12, `product` 인자 — 웹·모바일 공통), **학원 목록 정렬·배지·선택 불가 이유**(4.3·8.4 D-1), **[다른 학원 선택] 표시 조건**(8.4 D-2), **429 안내 문장**(7.2 — 첫 문장 종류 + 둘째 문장 계산), **조사 함수**(F-5 — web `states/josa.ts`를 app-core로 옮김) | 화면 3·4.3·7.2·8.4 |
| | MSW: `login`·`switch-academy`·`logout` 핸들러와 시나리오(401·429(`Retry-After` 900/30/없음)·400 `fieldErrors`/`field ''`·403 CSRF·5xx·시간 초과·네트워크, 전환 404/409/5xx, 로그아웃 실패), 픽스처에 `selectable`·`MEMBERSHIP_INACTIVE`(학원명 있음/`activeAcademy = null`)·`refreshTransport`·`activeAcademyId` | 0-5 Q7 |
| **packages/ui** | `TextField`(라벨·도움말·에러·`aria-invalid`/`aria-describedby`·read-only), `PasswordField`(보기/숨기기 글자 버튼 `aria-pressed`·`aria-controls`, Caps Lock 안내 옵션), `Dialog`(웹 모달 sm 400 / 모바일 가운데 대화상자 폭 화면−40, 버튼 가로 2개) — RAC 기반 | design-system 7.2·7.10, 화면 11장 |
| **apps/web** | AU-W1 로그인(빈 칸 검사만, 결과별 배너 표 4.1, 포커스 규칙, Caps Lock, `document.title`), 이미 로그인한 사람의 `/login` → 진입 판정, AU-C1 시작 로딩(300ms), 2.5 요청 제한 화면, L-S8 뒤 **같은 사용자·같은 학원이면 복귀**(F-1 sessionStorage) | 화면 2.1·2.2·2.4·2.5·4.1·4.2 |
| | 학원 전환 **실행**(L-W2 드롭다운: 열 때 뒤에서 세션 재조회, 정렬·배지·툴팁, 전환 중·성공 토스트·실패 3종, 작성 중 폼 확인은 0-5 골격 그대로), AU-W4 학원 선택 모달 | 화면 4.3·4.4 |
| | 로그아웃(내 계정 메뉴 맨 위 이름·아이디 줄, 확인 없음, 진행 막 300ms, 실패 배너·로그인 유지, 401 = 성공 취급), 비밀번호 변경 메뉴 = L-D1 유지 | 화면 4.5·6장 |
| | 상태 화면 보완: L-S6d 신설, D-2 [다른 학원 선택] 조건, D-3 [새로고침] 실패 안내·"마지막 확인 {시각}", 8.1 "{loginId}(으)로 로그인했어요", D-4 비운영자 `/admin` → (READY면) 학원 레이아웃 안 L-S3b, D-5 아이콘 확정본, 사용 중 재발급 CSRF 거부 배너(2.8), 사용 중 재발급 429 문구 | 화면 2.3·2.8·8장 |
| | Vite 프록시 `xfwd: true` | API 6.3·11.3-5 |
| **apps/mobile-web** (C 병합 뒤) | `RefreshTokenStorage` 어댑터(`callShell` secureStore, 키 `auth.refreshToken`), 셸 안 BODY / 밖 COOKIE 선택, 시작 흐름(셸: 저장된 값 없으면 재발급 건너뛰고 로그인 화면), AU-M1 로그인, AU-C1, 로그인 성공 시 `secureStore` 저장 실패 → 사용자 문구 없이 1회 재시도·로그(F-3), Vite 프록시 `xfwd` | 화면 2.1·5.1·5.2 |
| | 학원 전환 실행(L-M3 바텀시트: 항목 60·이유 글자·스피너 24·토스트·실패 3종), 전체 화면 상태의 [다른 학원 선택] = 같은 시트, L-S6d·D-2·D-3·8.1(모바일), 앱 복귀(`app.resumed`) 시 전체 화면 상태면 세션 재조회 | 화면 5.3·8장 |
| | AU-M4 내 정보(1-1 최소 구성: 카드·L-D1 항목·로그아웃·앱 버전), AU-M5 로그아웃 확인, 셸 로그아웃(실패해도 `secureStore` 삭제·탭 기억 초기화), 로그인·상태·로딩 화면 탭 바 숨김(F-2) | 화면 5.4·5.5·6장·10.3 F-2 |
| **bridge·셸** (C 병합 뒤) | 앱 버전 요청(❓Q6), 셸 스플래시를 웹 첫 로드까지 유지(❓Q5), `secureStore` 키 허용 목록(💡 9장 P-1) | 화면 5.2·5.4 F-4 |

### 1.2 안 만드는 것
| 항목 | 단계 |
|---|---|
| 비밀번호 변경(본인·강제), `passwordMustChange` | 1-6 (메뉴는 L-D1) |
| 가입·학원 신청·학원 키·가족 코드·계정 찾기 | 1-3~1-6 (링크·버튼은 L-D1) |
| L-S5d 확인 기록 API | 1-3 (화면 8.3 — 기록 없이 이동) |
| 로그아웃 시 푸시 토큰 삭제, 푸시 탭 딥링크 | 1-2 |
| Android `intent://` | 5-3 |

---

## 2. 0-5 PR C와의 관계 (❓Q1·Q2)

### 2.1 추천: C를 1-1보다 먼저, 따로, 3개로 ✅(승인 시)
| 이유 | 내용 |
|---|---|
| 보안 선행 | 0-5 계획 5.4: 셸 `onMessage`가 메시지 출처를 검사하지 않는다. 1-1부터 `secureStore`에 refresh(앱 60일)를 넣으므로 **출처 검사가 반드시 먼저** 병합돼야 한다(C3) |
| 의존 | 모바일 1-1 화면(로그인·바텀시트 전환·내 정보·탭 바 숨김)은 C의 라우터·상단 바·`AcademySheet`·`tabBar.set`을 그대로 쓴다. 합치면 골격과 기능이 한 리뷰에 섞인다 |
| 크기 | C 하나만 약 2,500줄(PR B 웹 골격 = 소스 3,794 + 테스트 614 + e2e 120 참고). 1-1과 합치면 1,000줄 규칙을 지킬 수 없다 |
| 병렬 | C는 `apps/mobile-web`·`apps/mobile`·`packages/bridge`, 웹 1-1은 `apps/web` — 파일이 겹치지 않아 **동시에 진행 가능**. 겹치는 곳은 app-core `mocks`(모바일 픽스처)뿐 → F1을 먼저 병합하고 C1이 그 위로 다시 맞춘다(rebase) |

### 2.2 C 나누기 (0-5 계획 6장 5~7단계를 3개 PR로)
| PR | 내용 (0-5 계획 범위 그대로, 기능 추가 없음) | 예상 줄 수 |
|---|---|---|
| **C1** mobile-web 라우터·시작·상태 | TanStack Router(파일 경로), 앱 시작 흐름(COOKIE — BODY는 1-1 M1), `/status` 전체 화면 상태(모바일 L-S5c·L-S6c·L-S9 등), L-S3a/L-S7/L-S1, L-D1 자리, MSW mock 모드, Vitest·Playwright 390 스모크 | 소스 ~600 + 테스트 ~300 = **~900** (+ `routeTree.gen.ts` 생성물 ~300, lockfile) |
| **C2** mobile-web 레이아웃 | L-M1 상단 바·L-M2 하위 화면 상단 바, 셸 밖 대체 탭 바(학부모·학생 5개, `tabs-config.ts`), L-M3 학원 전환 바텀시트 **표시**, 안전 영역 CSS, 토스트 위치, 탭 복귀 동작(00-layout 3.5) | 소스 ~550 + 테스트 ~300 = **~850** |
| **C3** 브리지·셸 | `tabBar.set`·`tab.pressed`·`app.resumed` 발송, 네이티브 탭 바(`lucide-react-native`·`react-native-svg` — `expo install`), 웹 로드 실패 화면, **출처 검사**, `callShell` 시간 초과, 탭 동기화 테스트(가짜 `ReactNativeWebView`), README 실기기 절차 | 소스 ~500 + 테스트 ~200 = **~700** |

- 0-5 계획 6장의 "C 검증" 항목(tester 실기기: 탭 전환·하위 화면 탭 숨김·전체 상태 탭 숨김·오류 화면·RAC Sheet 스와이프·Web Locks)은 C3 뒤에 한 번에 한다.
- 승인되면 0-5 계획 6장에 "구현 기록: C를 C1~C3으로 나눔(1,000줄 규칙)"을 적는다(승인 문서 내용 변경 아님 — 진행 방식 기록).

---

## 3. 핵심 동작 설계

### 3.1 앱별 고정값 (API 11.3-1)
| 앱 | `product` | `refreshTransport` | refresh 보관 |
|---|---|---|---|
| web | `WEB` | `COOKIE` | httpOnly 쿠키(JS 접근 없음) |
| mobile-web 셸 안(`isInShell()`) | `MOBILE` | `BODY` | 셸 `secureStore` `auth.refreshToken` |
| mobile-web 셸 밖 | `MOBILE` | `COOKIE` | 쿠키 |

- app-core는 브리지를 모른다(0-5 결정). mobile-web이 `bodyTransport(storage)`로 어댑터를 주입한다.

### 3.2 로그인·전환·로그아웃 후 처리 (app-core + 앱)
| 동작 | 성공 후 | 실패 |
|---|---|---|
| 로그인 | BODY면 `secureStore.set` 먼저(실패 시 1회 재시도, 그래도 실패면 로그만·계속 — F-3, 재발급 회전과 같은 순서 — 구현 기록 F2a) → access 메모리 저장 → 응답 `session`을 세션 쿼리 캐시에 넣음(다시 받지 않음) → 진입 판정 | 4.1 표 (401이어도 재발급하지 않음 — `/auth/login` 제외 경로, 0-5 구현 그대로) |
| 전환 | access 교체 → **`queryClient.clear()`** 후 응답 `session` 캐시 → 진입 판정 → 토스트(전체 화면 상태로 가면 없음) | 404·409 → 문구 + 세션 재조회(목록 갱신) / 그 밖 → 일반 문구(5xx 요청 ID) |
| 로그아웃 | 웹: 메모리 토큰·캐시 삭제 → `/login`(배너 없음). 셸: + `secureStore.delete`, 탭 기억 초기화 | 웹: 로그인 유지 + 배너(6장). 셸: 실패해도 로그아웃 처리. 401 → 성공과 같게 |

- 학원 경계: 전환·로그아웃 때 쿼리 캐시 전체 삭제(0-5 4장 "학원 경계", frontend-stack 3.3). 전환은 같은 `sid`라 refresh는 그대로.

### 3.3 진입 판정 함수 (app-core `resolveEntry(session, product)`)
- 화면 3장 표 1~12를 그대로 옮긴 순수 함수. 결과: `{ kind: 'admin' } | { kind: 'status', screen: 'L-S5a' | … | 'L-S6d' | 'L-S9' } | { kind: 'ack' } | { kind: 'first', role }`.
- 웹 PR B의 `canEnterWebAcademy`·`/status`·`/admin` 분기는 이 함수를 쓰도록 바꾼다(판정 기준을 한 곳으로 — 모바일과 같은 표).
- 웹에서 `CONSENT_PENDING`(방어)은 L-S9 웹, READY인데 웹 역할이 아니면 L-S9(0-5 B-4 그대로).

### 3.4 사용 중 재발급 실패 표시 (화면 2.3)
| 결과 | 처리 |
|---|---|
| 401 | 0-5 그대로: 토큰·(BODY) 저장소 삭제 → 캐시 비움 → `/login?reason=expired`. 웹은 F-1 복귀 정보(user.id·academyId·경로) sessionStorage 저장 |
| 409 두 번 | 원요청 실패 표시(로그아웃 안 함) — 0-5 그대로 |
| 403 | app-core `onRefreshRejected` → 앱 UI 상태 `refreshRejected = true`(Zustand — UI 상태만) → 웹: 콘텐츠 영역 맨 위 danger 배너(닫기 없음, "새로고침" = `location.reload()`), 페이지 로드였으면 콘텐츠 비움 / 동작이었으면 그 폼 안 배너(같은 문구, 콘텐츠 맨 위에는 안 둠). 다음 재발급 성공 때 해제(토큰 저장소 감싸기 — 0-5 B-6 방식). 만료 access는 지운다(R1-2) |
| 429 | 원요청 실패 자리에 "요청이 많아 잠시 막혔어요. {둘째 문장}" |
| `activeAcademyId` 다름 | 세션 재조회 → 진입 판정(토스트·배너 없음) |

### 3.5 L-S8 뒤 복귀 (웹, F-1)
- 만료 시점(401 처리)에 `{ userId, academyId, path(+search) }`를 `sessionStorage`(`academy-web.return`)에 저장. 로그인 성공 → 읽고 **바로 삭제** → 같은 사용자·같은 활성 학원이고 진입 판정이 `first`일 때만 그 경로, 아니면 역할 첫 화면. `/admin…` 경로는 운영자일 때만(D-4). 폼 내용은 복구하지 않는다.
- 저장 값은 Zod로 검사(깨진 값·다른 탭에서 넣은 값 → 무시).

### 3.6 셸 BODY 보강 (M1)
- 시작: `secureStore.get` 결과 없음 → 재발급 요청 없이 `signed-out`(배너 없음) — 0-5 app-core에 이미 있음, 실제 어댑터 연결만.
- 409 재시도 전 다시 읽기(다른 요청이 그사이 회전했을 수 있음), 회전 응답 저장 실패 처리 = ❓Q4.
- `callShell` 실패(셸 응답 없음·시간 초과)로 `get`이 실패하면 → 시작은 L-S3a([다시 시도]), 로그인 화면으로 보내지 않는다(저장된 로그인을 잃은 것이 아님). 🔎 C3의 시간 초과 값과 맞춤.

---

## 4. PR 나누기 · 순서

### 4.1 PR 목록 (예상 줄 수 = 추가+삭제, 테스트 포함, 생성물 제외)

| PR | 브랜치(안) | 내용 | 선행 | 예상 줄 수 | 생성물(별도) |
|---|---|---|---|---|---|
| **F1** app-core 계약 교체 | `feat/1-1-f1-contracts` | 임시 contracts 삭제 → shared 스키마, `MEMBERSHIP_INACTIVE`·`selectable`·판별 유니온, 재발급 보강 ①~③(3.4 — ④ `Retry-After`는 F2로 옮김, PM 결정 2026-12-03), MSW 픽스처 갱신, web이 쓰던 타입 import 경로 교체, web Vite `xfwd` | **backend A1** | 소스 ~300 + 테스트 ~350 = **~650** | — |
| **F2a** app-core 인증 통신 | `feat/1-1-f2-app-core-auth` | `login`·`switchAcademy`·`logout` 함수(로그인 BODY 저장 1회 재시도, 로그아웃 재발급 경쟁 방지·셸 삭제 실패 표시 S-2), 재발급 보강 ④ `Retry-After`(`ApiError.retryAfterSeconds` — F1에서 옮겨 옴), Z-2(학원이 바뀌면 원요청 실패 — 재발급·전환·로그인), 429 문장 | F1 | 실측 ~1,000 안(구현 기록) | — |
| **F2b** app-core 판정·목록·조사 | (별도 worktree) | `resolveEntry`, 목록 정렬·배지·D-2 조건, 조사 함수 **app-core 추가**(web `states/josa.ts` 교체는 **W3로 이월** — 화면 파일) | F1 (F2a와 병렬) | ~350 | — |
| **F2c** app-core MSW | ① `feat/app-core-auth-mocks` · ② `feat/app-core-auth-mocks-switch-bad-data` | MSW 핸들러·시나리오(1.1 표 — `login`·`switch-academy`·`logout`), 사용 중 만료 흉내, 재발급 403 CSRF·409·429(`Retry-After`) 시나리오, 잘못된 데이터(6.1) | F2a | ~520 | — |
| **U1** ui 폼·대화상자 | `feat/1-1-u1-ui-form` | `TextField`·`PasswordField`·`Dialog` + CSS Modules + 테스트(라벨 연결·에러 읽힘·보기 토글 포커스 유지·Caps Lock·Esc·포커스 가두기) | 없음(F1과 병렬) | 소스 ~380 + 테스트 ~300 = **~680** | — |
| **W1** 웹 로그인·시작 | `feat/1-1-w1-login` | AU-W1(아이디·비밀번호 칸 `maxLength` 30/128, 길이 초과 문구는 shared 상수 — 사용자 결정 2026-12-03), `/login` 판정 이동, AU-C1, 2.5 요청 제한 화면, F-1 복귀, `react-hook-form`·`@hookform/resolvers` 설치(catalog), 통합 테스트·Playwright(로그인 성공·실패·429) | F2, U1 | 소스 ~420 + 테스트 ~420 = **~840** | lockfile, routeTree.gen(소폭) |
| **W2** 웹 학원 전환 | `feat/1-1-w2-switch` | L-W2 실행(4.3), AU-W4 모달(4.4), 전환 뒤 캐시 비움·토스트·h1 포커스 | W1 | 소스 ~380 + 테스트 ~380 = **~760** | — |
| **W3** 웹 로그아웃·상태 보완 | `feat/1-1-w3-logout-status` | 로그아웃(6장), 내 계정 메뉴 머리 줄, L-S6d, D-2·D-3·D-4·D-5, 8.1 계정 표시, CSRF 거부 배너(2.8), 사용 중 429 | W2 | 소스 ~430 + 테스트 ~420 = **~850** | routeTree.gen(소폭) |
| **M1** 셸 BODY·저장소·시작 | `feat/1-1-m1-shell-auth` | bridge 앱 버전 요청(Q6)·secureStore 키 허용 목록(P-1), 셸 handlers·스플래시 유지(Q5), mobile-web 저장소 어댑터·로그아웃 삭제 실패 표시 어댑터(`SignOutMarker` — 웹뷰 localStorage, S-2)·전송 방식 선택·시작 흐름·`xfwd`, 셸 탭 바 숨김(F-2) 연결 | C3, F2 | 소스 ~350 + 테스트 ~300 = **~650** | lockfile(셸 `expo install` 시) |
| **M2** 모바일 로그인 | `feat/1-1-m2-login` | AU-M1(칸 `maxLength` 30/128·길이 초과 문구 shared 상수 — W1과 같음, 사용자 결정 2026-12-03), AU-C1(스플래시와 같은 모양), 로그인 뒤 저장 실패 처리(F-3), 키보드 스크롤 | M1, U1 | 소스 ~380 + 테스트 ~380 = **~760** | lockfile(RHF — W1과 같은 catalog) |
| **M3** 모바일 전환·상태 보완 | `feat/1-1-m3-switch-status` | L-M3 실행(5.3), 상태 화면의 [다른 학원 선택] = 시트, ~~L-S6d~~(화면·D-2 버튼은 **0-5 C1-4로 옮김** — 10장 2026-12-14), D-3·8.1(모바일 — 계정 표시·마지막 확인·h1 포커스·문서 제목), `app.resumed` 재조회(8.1) | M2, C2 | 소스 ~400 + 테스트 ~400 = **~800** | — |
| **M4** 내 정보·로그아웃 | `feat/1-1-m4-me-logout` | AU-M4, AU-M5(U1 `Dialog`), 셸·셸 밖 로그아웃(6장), 탭 기억 초기화, 앱 버전 줄 | M3 | 소스 ~300 + 테스트 ~300 = **~600** | — |

- 줄 수는 PR B 실측(화면 1개당 소스 300~400·테스트 비슷)으로 잡은 추정이다. 🔎 구현 중 900줄을 넘을 것 같으면 PM에게 먼저 알리고 다시 나눈다(예: W3 → 로그아웃 / 상태 보완).
- 생성물: `pnpm-lock.yaml`, `routeTree.gen.ts`, `mockServiceWorker.js`(바뀌면). PR 설명에 "생성물 N줄"로 따로 적는다.

### 4.2 순서 · 병렬
```
backend A1 ─────▶ F1 ─▶ F2a·F2b ─▶ F2c ─┬─▶ W1 ─▶ W2 ─▶ W3
                 U1 ───────────┤
C1 ─▶ C2 ─▶ C3 ────────────────┴─▶ M1 ─▶ M2 ─▶ M3 ─▶ M4
(C1은 지금 시작 가능, F1 병합 뒤 rebase)
                                         └─ 모든 PR 병합 뒤 ─▶ 6.3 실제 API 통합 확인
```
- 웹 줄(W)과 모바일 줄(C→M)은 동시에 진행할 수 있다(파일 겹침: app-core는 F1·F2가 먼저 끝나므로 이후 W·M은 앱 폴더만).
- 한 번에 열린 frontend PR은 **웹 1 + 모바일 1**까지를 제안(리뷰 부담·rebase 충돌 제한).

### 4.3 PR 안 커밋 나누기 (예: 각 PR 공통 틀)
| 순서 | 커밋 단위 |
|---|---|
| 1 | 설치·설정(catalog·`package.json`·lockfile — 생성물만 있는 커밋으로 분리) |
| 2 | 순수 함수·타입 + 단위 테스트 (리뷰가 가장 쉬운 것부터) |
| 3 | 공용 컴포넌트 / 어댑터 + 테스트 |
| 4 | 화면(경로·컴포넌트·CSS) + 통합 테스트 |
| 5 | Playwright·MSW 시나리오 |
| 6 | 문서(계획 구현 기록·memory) |
- 예 F1: ① shared 스키마로 import 교체(동작 변화 없음) ② `MEMBERSHIP_INACTIVE`·`selectable` 반영 + 픽스처 ③ 재발급 `activeAcademyId` ④ BODY 409 다시 읽기 ⑤ 403 알림·토큰 정리(R1-2) ⑥ `Retry-After` ⑦ web `xfwd`.
- 예 W1: ① RHF 설치(lockfile) ② 복귀 정보 저장·비교 함수 + 테스트 ③ 로그인 폼 컴포넌트 + 테스트 ④ `/login` 경로·판정 이동·AU-C1·요청 제한 화면 ⑤ Playwright.

---

## 5. backend 의존 (backend 01-auth 10.1 순서 기준)

| backend 단계 | frontend에 주는 것 | 기다리는 frontend PR |
|---|---|---|
| **A1** shared 인증 스키마 (`api/common/session.ts`·`api/auth/*`·`ErrorCode.ACADEMY_NOT_SELECTABLE`·`validation/`) | 타입·Zod 스키마·에러 코드 | **F1만** (F2 이후는 F1을 거쳐 간접) |
| B5·A2~A5 (테스트 규칙·설정·해시·토큰·카운터·세션 계산·가드) | — | 없음 |
| **A6** 로그인·세션·로그아웃 | 실제 로그인 연결 | 없음(MSW). 6.3 |
| **A7** 재발급·전환 | 실제 재발급·전환 | 없음(MSW). 6.3 |
| DBA **D1** ① `0000_account_core` / **D2** 시드(`db:seed`·`db:seed:sample`) | 실제 DB·시드 계정 | 6.3 |

- shared 스키마 PR의 **응답 스키마가 판별 유니온(`refreshTransport`)** 이라 frontend 파싱도 같은 스키마로 한다 — COOKIE 응답에 토큰이 오면 파싱 실패(→ L-S3a)로 드러난다.
- 📌 shared가 늦어지면: F1 전까지 U1·C1~C3은 진행 가능, W·M 화면은 F2가 필요하다.

---

## 6. 테스트 · 검증

### 6.1 자동 테스트 (PR별 완료 기준에 포함)
| 범위 | 반드시 포함 |
|---|---|
| app-core | 판별 유니온 파싱(COOKIE에 토큰 → 실패), `MEMBERSHIP_INACTIVE` + `activeAcademy null`, `activeAcademyId` 다름 → 콜백 1회, BODY 409 → 재시도 전 `get` 2회, 403 → 알림 + 토큰 정리 + 다음 요청이 무한 반복 안 함, `Retry-After` 없음/30/61/900/형식 오류, 로그인 BODY 저장 실패 → 1회 재시도·계속, 로그아웃 401 = 성공, `resolveEntry` 표 12줄 × 웹/모바일(+ADMIN·잘못된 역할 방어), 정렬(현재 → 선택 가능 가나다 → 불가 가나다, 현재가 목록 밖), 배지 5줄, 조사(받침·영문·숫자 끝) |
| ui | 1.1 ui 행 |
| web | 로그인 결과별 표 8줄(문구·입력값 유지/비움·포커스), 빈 칸 제출 포커스, 배너 하나만·다음 제출 때 지움, 429 아이디 바꿔도 유지, 이미 로그인 → 판정 이동, 복귀 같은/다른 사용자·학원·깨진 값·`/admin`, 전환 성공·404·409·5xx(요청 ID)·전환 중 다른 항목 비활성, 모달 [다른 학원 선택] 조건, 로그아웃 성공·실패(네트워크·5xx·403)·401, CSRF 배너(페이지 로드·폼 안·재발급 성공 뒤 사라짐·중복 안 쌓임), D-3 실패 6종, L-S6d 두 문구 |
| mobile-web | 셸/밖 전송 방식, 저장 값 없음 → 재발급 안 함, `callShell` 시간 초과 → L-S3a, 로그인 표(웹과 같은 문구), 시트 전환, 앱 복귀 재조회(전체 화면 상태에서만), AU-M5 취소/확인, 셸 로그아웃 실패 → 그래도 로그인 화면 + `secureStore.delete`, `tabBar.set visible:false`(로그인·상태·로딩) |
| Playwright (MSW) | 웹: 로그인 → 첫 화면, 실패 배너, 전환, 로그아웃(1280·360). 모바일: 390 chromium·webkit 로그인·시트 전환 |
| 잘못된 데이터 (tester용 MSW 시나리오) | 세션 `memberships` 빈 배열·학원명 빈 문자열·매우 긴 이름, `selectable` 누락(→ L-S3a), 알 수 없는 `state`, `Retry-After: abc`, 로그인 200인데 본문 없음, 전환 200인데 `session` 깨짐 |

### 6.2 tester 실기기 시나리오 (사용자가 직접 — M4 뒤, 0-5 C 실기기와 같이 할 수 있음)
| # | 시나리오 | 확인 |
|---|---|---|
| T1 | 셸 첫 실행(저장 값 없음) | 스플래시 → 배너 없는 로그인 화면, 탭 바 없음 |
| T2 | 학부모 로그인 → 앱 완전 종료 → 다시 실행 | 로그인 화면 없이 첫 탭(자동 로그인), 스플래시와 로딩이 끊기지 않음(5.2) |
| T3 | 로그인 후 서버에서 세션 폐기(운영 도구·DB) → 앱 사용 | 로그인 화면 + L-S8 배너 |
| T4 | 기기 비행기 모드에서 로그아웃 | 그래도 로그인 화면, 다시 실행해도 로그인 화면(저장 값 삭제됨) |
| T5 | 로그인 칸 포커스 → 키보드 | 칸과 [로그인]이 가리지 않음, "이동"으로 제출(F-6) |
| T6 | iOS 키체인·Android 자동 완성 | 아이디·비밀번호 자동 채우기 제안이 뜸(F-6) |
| T7 | 승인 대기 상태 화면에서 앱을 백그라운드 → 승인 처리 → 복귀 | 세션 재조회로 첫 화면 이동 |
| T8 | 학원 2개 학부모: 바텀시트 전환, 선택 불가 항목 누르기 | 토스트·탭 구성 갱신, 이유 글자 |
| T9 | 내 정보 앱 버전 | `app.json` 버전과 같음(Q6 채택 시) |
| T10 | VoiceOver·TalkBack | 로그인 실패 배너·L-S8 배너가 읽힘(0-5 B-14 이월 포함) |
| T11 | 셸 밖 휴대폰 브라우저(LAN IP)로 mobile-web 로그인 | COOKIE 방식 로그인·새로고침 유지 (📌 개발 `AUTH_COOKIE_SECURE=false` 필요 — 8장) |
| T12 | 두 요청이 동시에 만료된 상황(앱 장시간 백그라운드 후 복귀 직후 여러 화면 요청) | 로그아웃되지 않음(409 재시도·다시 읽기) |
| T13 | (C 이월) Web Locks 존재·대기(N-2) | iOS·Android 웹뷰에서 `navigator.locks` 유무 기록 |

- 웹은 PC 브라우저(Chrome·Safari·Firefox)로 사용자 확인: 로그인·전환·로그아웃·두 탭(한 탭 로그아웃 → 다른 탭 다음 요청 L-S8)·공용 PC 시나리오(로그아웃 실패 배너).

### 6.3 실제 API 통합 확인 (backend 엔드포인트 + DBA ① + 시드 병합 뒤)
- `pnpm dev`(api + web + mobile-web) + 로컬 MariaDB + 시드 계정으로 tester가 6.1 웹 주요 흐름을 실제 API로 반복(MSW 꺼짐). 차이가 나면 MSW 픽스처를 실제 응답에 맞추는 **작은 수정 PR(F-fix)**.
- 확인 항목: 쿠키 `Path=/api/v1/auth`·`SameSite=Strict`가 Vite 프록시 뒤에서 저장·전송되는지, `xfwd`로 실패 카운터가 기기별로 갈리는지(PC·휴대폰 각각 5회 실패), 로그인 화면 다른 출처 요청 403(backend e2e가 주로 맡음).

---

## 7. 범위 밖 파일 (승인 필요)
| 파일 | 변경 | PR |
|---|---|---|
| `pnpm-workspace.yaml` catalog | `react-hook-form`·`@hookform/resolvers` 항목 추가 | W1 |
| `apps/mobile/package.json` | (Q5 채택 시) `expo-splash-screen` — `expo install`, 🔎 이미 Expo 기본 의존성인지 설치 때 확인 | M1 |
| `docs/frontend/plans/0-5-app-skeleton.md` | C1~C3 나눔 구현 기록 | C1 |
| `apps/api/.env.example` | **수정 안 함** — 8장 backend 요청 | — |

---

## 8. 다른 역할에 필요한 것 📌
| 역할 | 요청 |
|---|---|
| backend | ① A1을 1-1 첫 PR로(F1 선행 — backend 계획 1장과 일치). ② 개발 `.env.example`에 `AUTH_COOKIE_SECURE=false` 안내 — 셸 밖 휴대폰 브라우저(LAN IP http)와 Safari(http://localhost)는 `Secure` 쿠키를 저장하지 않을 수 있음 🔎. ③ `TRUST_PROXY=loopback` 예시(6.3과 같이). ④ 시드에 상태별 계정(원장 승인 대기·반려, 강사 대기, 학부모 2학원, 동의 대기 학생, `LEFT` 소속) — 6.3 통합 확인용(DBA와) |
| dba | ④ 시드 계정 목록을 6.3 시나리오에 맞춰 주기 |
| designer | 로고 "자리 표시용 심볼"을 웹 40·모바일 56 정사각형(프로토타입 모양)으로 구현 — 실제 로고 나오면 교체(질문 아님, 확인만) |
| tester | 6.2 시나리오 작성·실행 안내, MSW 잘못된 데이터 시나리오 |
| qa | 학원 전환·로그아웃 때 캐시 전체 삭제, refresh 토큰이 로그·`localStorage`·URL에 남지 않는지, 셸 출처 검사·키 허용 목록, `sessionStorage` 복귀 정보에 토큰·개인정보 없음 |

---

## 9. 사용자 결정 질문 ❓

| # | 질문 | 선택지 | 추천 |
|---|---|---|---|
| **Q1** | 0-5 PR C를 1-1과 어떻게 진행할지 | A. C를 따로, 먼저(웹 1-1과 병렬, 모바일 1-1 전에 병합) / B. C를 1-1 모바일 PR에 합침 | **A** — 셸 출처 검사가 `secureStore` refresh 저장보다 먼저 병합돼야 하고(보안), 합치면 1,000줄 규칙을 지킬 수 없다. 웹 1-1과 파일이 겹치지 않아 기다리는 시간도 없다 |
| **Q2** | 승인된 0-5 계획의 PR C를 3개(C1 라우터·시작·상태 / C2 레이아웃 / C3 브리지·셸)로 나누기 | A. 나눔 / B. C 하나 유지(1,000줄 초과 예외) | **A** — 예상 ~2,500줄. 범위는 그대로, PR만 나눔 |
| **Q3** | PR 1,000줄 기준에 **테스트 코드를 포함**하는지 | A. 포함(생성물만 제외) / B. 테스트 제외(소스만) | **A** — 리뷰어가 테스트도 읽으므로. 이 계획의 줄 수는 A 기준(B면 PR 수를 약 절반으로 줄일 수 있음: F1+F2, W1+W2 …) |
| **Q4** | 셸에서 **재발급 회전** 응답의 새 refresh를 `secureStore`에 저장하다 실패할 때 (설계는 로그인 때만 정함 — 5.1 F-3) | A. 로그인과 같게: 1회 재시도, 그래도 실패면 로그만 남기고 계속 사용(다음 실행 때 옛 토큰 재사용 → 서버가 세션 폐기 → 로그인 화면 + L-S8 배너) / B. 그 자리에서 L-S3a | **A** — 사용자를 지금 막지 않고, 다음 실행 결과도 "로그인 만료"로 자연스럽다. 지금 app-core는 저장 실패 시 예외(→ L-S3a)라 바꿔야 함 |
| **Q5** | 셸 네이티브 스플래시를 **웹 첫 로드가 끝날 때까지** 유지(화면 5.2 "끊김 없이") | A. `expo-splash-screen`으로 웹뷰 `onLoadEnd`까지 유지(브리지 메시지 추가 없음) / B. Expo 기본 동작(JS 로드 뒤 사라짐 → 웹뷰 로드 동안 흰 화면이 잠깐 보일 수 있음) | **A** — 설계 의도대로 끊김을 없애는 최소 방법. 패키지 1개(`expo install`, 🔎 이미 포함일 수 있음) |
| **Q6** | 내 정보 "앱 버전 {버전}"(F-4) | A. 브리지에 앱 정보 요청 추가(셸 `expo-constants` 버전 — 이미 설치됨) / B. 줄 생략(설계 허용) | **A** — 작은 추가(타입 1 + 핸들러 1). 실기기 문의 때 버전 확인에 필요 |
| **Q7** | 로그인 폼(2칸)에 `react-hook-form` 도입 | A. 확정 스택대로 지금 설치·사용(1-3 가입부터 같은 패턴) / B. 1-1은 상태 2개로 직접, RHF는 1-3에서 | **A** — frontend-stack Q1 결정이고, 1-1에서 패턴(서버 `fieldErrors` → 칸 에러 연결 등)을 먼저 잡으면 1-3~1-6이 짧아진다. 번들 증가 약 10 kB gzip 🔎 |

### 9.2 결정 기록 ☑️ (2026-12-03, 사용자 — ② 계획 승인)
| # | 결정 | 비고 |
|---|---|---|
| Q1 | A. 0-5 PR C는 1-1보다 **먼저·따로**(웹 1-1과 병렬, 모바일 1-1 전에 병합) | 추천안 |
| Q2 | A. C를 **C1~C3** 3개로 나눔 | 추천안. 0-5 계획에 구현 기록(C1 때) |
| Q3 | A. 1,000줄 기준에 **테스트 포함**, 생성물(lockfile·`routeTree.gen.ts`·`mockServiceWorker.js` 등)만 제외 | 추천안 |
| Q4 | A. 셸 재발급 회전 응답의 refresh `secureStore` 저장 실패 → **1회 재시도 후 계속**(로그만) | 추천안. app-core 저장 실패 예외 처리 변경(F1 또는 M1) |
| Q5 | A. `expo-splash-screen`(`expo install`)으로 웹뷰 첫 로드까지 스플래시 유지 | 추천안(M1) |
| Q6 | A. 브리지에 **앱 버전 요청** 추가 | 추천안(M1) |
| Q7 | A. `react-hook-form`·`@hookform/resolvers` 1-1에서 도입(catalog) | 추천안(W1) |
| P-1·P-2 | 포함 — secureStore 키 허용 목록(M1), 로그인 뒤 비밀번호 값 즉시 폐기(W1·M2) | |
| F2 나누기 | 안 B: F2a 통신 / F2b 판정·목록·조사(병렬) / F2c MSW (2026-12-03) | 1,000줄 규칙 |
| Z-2 | 재발급으로 활성 학원이 바뀌면 원요청을 다시 보내지 않고 실패(`ActiveAcademyChangedError`), 캐시 비움·세션 재조회는 유지 (2026-12-03) | 화면 표시는 W3 designer(S-1) |
| F2 Q4 → S-2 | 셸 로그아웃 저장소 삭제 2회 실패 → 삭제 실패 표시(`SignOutMarker`, M1에서 웹뷰 localStorage로 구현 예정)를 남기고 다음 시작 때 그 refresh를 쓰지 않고 지운 뒤 로그인 화면 (2026-12-03) | 표시 저장도 실패하면 막을 수 없음(한계) |
| ❓ L2-2 (미해결, 2026-12-04) | 셸 재발급의 `storage.get()`(브리지) 예외 정책 미정 — 지금은 오류가 그대로 요청으로 가서(만료 처리·표시 없음) 만료 access로 "로그인 상태" 유지, 시작 때는 L-S3a. "재발급 불가 → 만료 처리" vs "일시 오류 → 다시 시도" 구분 필요 | agy 재리뷰 L2-2. M1(브리지 오류 형태 확정) 때 사용자 결정 |
| 함께 결정(backend 계획) | shared 인증 스키마 **A1이 1-1 첫 PR**, 화면은 MSW로 병행, B5는 1-1과 병행·A5 전에 병합, `jose` 6.2.19 정확 고정, argon2는 Node 내장, 쿠키 자체 파서, 인증 e2e 파일마다 계정 테이블 TRUNCATE | frontend 영향: F1은 A1 병합 뒤. 나머지는 backend 내부 |

- 상대 계획 대조(`docs/backend/plans/1-1-auth.md`, 2026-12-03): PR 이름(A1·B5·A2~A7·D1·D2)과 의존(A1 → F1, A6·A7·D1·D2 → 6.3 통합 확인)이 맞는다. backend 7장 "A6 병합 → 실제 로그인 연결 가능(재발급은 A7)"과도 같다. 남은 차이: 이 문서 8장의 backend 요청 ②(개발 `AUTH_COOKIE_SECURE=false` 안내)·④(상태별 시드 계정 — D2 샘플 범위)는 backend 계획에 아직 없다 → PM 전달 필요.

### 9.1 제안 💡 (설계 밖 — 승인 시에만)
| # | 제안 | 이유 |
|---|---|---|
| P-1 | 셸 `secureStore` 브리지를 **키 허용 목록**(`auth.refreshToken`만)으로 제한 | 출처 검사가 뚫리거나 우리 웹에 XSS가 생겨도 다른 키를 읽고 쓰지 못하게(심층 방어). 코드 10줄 안팎(M1) |
| P-2 | 웹 로그인 성공 뒤 비밀번호 칸 값을 즉시 비우고 폼 상태를 버림 | 메모리 잔존 최소화(화면 변화 없음) |

---

## 10. 변경 이력
| 날짜 | 내용 |
|---|---|
| 2026-12-03 | 초안 |
| 2026-12-03 | ② 승인 결정 기록(9.2), backend 계획 PR 이름(A1·A6·A7·D1·D2)으로 0·4·5·8장 의존 표기 맞춤 |
| 2026-12-03 | 구현 기록(F1 fix2): 1,000줄 규칙으로 재발급 보강 ④ `Retry-After`를 F2로 옮김(PM 결정 A) |
| 2026-12-03 | 구현 기록(F2): 1,000줄 규칙으로 F2를 **F2a 통신**(Retry-After·Z-2·login/switchAcademy/logout·429 문장) / **F2b 판정·목록·조사**(병렬) / **F2c MSW**(1.1 MSW 행·사용 중 만료 흉내·재발급 403·409·429 시나리오)로 나눔(사용자 결정 안 B). Z-2: 재발급으로 활성 학원이 바뀌면 원요청을 다시 보내지 않고 `ActiveAcademyChangedError`(화면 표시는 W3 designer 확인). 셸 로그아웃 저장소 삭제 실패 = 1회 재시도 → `onRefreshTokenDeleteError` → 로그아웃 계속(F2 Q4). → QA F2a 뒤 사용자 결정 **S-2**로 보강: 2회 실패면 삭제 실패 표시를 남기고 다음 시작 때 그 refresh를 쓰지 않고 지움(9.2). QA F2a Y-1(로그아웃 중 재발급 결과 버림)·Y-2(전환·로그인도 Z-2 순번) 반영. web `josa.ts` 교체는 W3, web 테스트 MSW `reset()`은 W1 |
| 2026-12-03 | 구현 기록(F1): Q4 저장 실패 처리를 F1에서 함(app-core `onRefreshTokenSaveError` — 앱이 로그). 웹 `MEMBERSHIP_INACTIVE` 화면(L-S6d)은 W3 범위라 F1은 픽스처·시나리오만. W1·M2 행에 로그인 칸 `maxLength` 결정 기록 |
| 2026-12-04 | 구현 기록(F2a agy 리뷰·재리뷰): 재발급·로그인·전환·로그아웃 경합 정리 — 로그인·로그아웃을 `begin…`~`end…`로 감싸 진행 중 재발급을 기다리고 새 재발급(로그아웃 중엔 새 요청도)을 막음, 401 처리 전 경로에서 세션·학원 변경을 먼저 확인(만료로 보내지 않음), 전환은 응답 뒤 세션 변경 확인, 저장 실패도 삭제 실패 표시(L2-3), 표시를 먼저 세우고 로그 콜백 예외 무시(L2-1), 전환한 학원 id를 재발급 본문 우선값(L2-5). L2-2는 9.2 미해결 |
| 2026-12-09 | 이월 기록(0-5 C1-3 리뷰, PM 결정): **W1** — 웹도 C1-3에서 모바일에 고친 것 반영(오프라인 배너 재연결 타이머, `refresh-recovery` 재발급 403 뒤 요청 순서 검사, `/login` `errorComponent: FullPageRouteError`). **W3·M3** — [다시 시도] 뒤 스켈레톤·오류 화면 재마운트·포커스 유실(QA C1-3 Y-1·agy Gemini M2)을 상태 화면 h1 포커스와 함께, 웹·모바일 사본(OfflineBanner·RetryButton·useRetry·ForbiddenRouteError, QA Y-5)을 app-core·ui로 옮기며 한 번에. **M3** — 재발급이 역할이 다른 학원을 돌려줄 때 첫 탭 이동 여부(QA C1-3 I-8) |
| 2026-12-10 | 구현 기록(F2c): 가짜 서버가 로그인 상태를 기억(`createMockAuthState()`·`reset()` — 로그인 → 세션·재발급 유지, 로그아웃·재발급 401 → 이후 401, 전환은 서버처럼 판정), `signed-out` 시나리오 `data` = 기본 세션(로그인 성공용), 새로고침하면 가짜 서버 상태 초기화(제한 수용), 로그인 활성 학원은 시나리오 `data` 그대로(실서버 `last_*` 학원 — 단순화, QA I-3). 웹·모바일 웹 테스트 `test/msw.ts`의 `reset()` 연결을 W1·M1에서 **F2c로 당김**(QA I-1). QA 반영 뒤 1,000줄 초과 → **PR 2개로 나눔**(PM 승인 2026-12-10): ① 가짜 서버 기본 흐름(상태·재발급·세션·로그인·로그아웃·사용 중 만료·앱 테스트 연결, 브랜치 `feat/app-core-auth-mocks`) / ② 전환(전환 결과 `CONSENT_PENDING` 우선·같은 학원 멱등·원장 대기·반려 학원)·시작 재발급 오류·잘못된 데이터(6.1)(브랜치 `feat/app-core-auth-mocks-switch-bad-data`, ① 위) |
| 2026-12-10 | 구현 기록(U1): `Dialog`는 7.10 확인 대화상자 범위(닫기 X 없음·버튼 필수·`alertdialog`) — AU-W4(7.9 일반 모달)는 W2에서 `modal-*`로 따로. 문서에 없던 값은 designer 결정안(`docs/designer/changes/2026-12-10-u1-field-dialog-values.md`, 사용자 승인 2026-12-10)대로: 간격 8·8·4, 토큰 `input-padding-x`·`field-message-*`·`dialog-*`(모바일 440)·`color-field-error`, 보기 버튼 `aria-pressed` 없이 이름 변경 + polite 알림. AU-M5 닫기 막기는 M4. 리뷰 수정 뒤 1,000줄을 넘어 PR을 U1a(TextField·PasswordField·입력 토큰)·U1b(Dialog·대화상자 토큰)로 나눔(계획 ~680). QA 설계 이슈 결정안(`changes/2026-12-10-u1-qa-design-issues.md`) 반영: 제출·뒤로가기 복원 때 비밀번호 숨김, 읽기 전용 포커스 2px(U1a), Dialog 숨은 버튼 없음·Drawer "메뉴 닫기"·딤 직접 처리(U1b — 기존 Drawer 수정 포함) |
| 2026-12-14 | 이동 기록(0-5 C1-4, PM 결정): **M3**의 모바일 L-S6d 화면(문구·D-2 버튼)을 0-5 C1-4에서 구현(다른 학원 선택·가족 코드로 학원 추가·로그아웃은 L-D1). M3에는 [다른 학원 선택] 시트 연결, 8.1 계정 표시·마지막 확인·접근성(h1 포커스·문서 제목), D-3, `app.resumed`가 남음. 상태·오류 화면 버튼 모양(design-system 7.1, 사용자 결정 2026-12-14)은 웹은 **W3**에서 같은 규칙으로 맞춤 |
| 2026-12-15 | 이월 기록(0-5 C1-4 리뷰): **W3** — 웹도 학원명 앞뒤 공백 제거·빈 값이면 "이 학원" 문장(L-S6c 원장 "운영자에게"·역할 모름 "원장님에게" — 01-auth 4.3·8.2·8.3, designer S-1), [새로고침] 로딩 문구 "확인 중"(QA I-7). **M3** — h1 포커스에 [새로고침]으로 다른 상태 화면이 되는 경우 포함(QA I-4) |
