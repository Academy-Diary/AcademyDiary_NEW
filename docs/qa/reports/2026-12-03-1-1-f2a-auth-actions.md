# QA 코드 검사 — 1-1 PR F2a app-core 인증 통신

- 날짜: 2026-12-03 · 검사: qa
- 대상: worktree `feat-1-1-f1-contracts`(브랜치 `feat/1-1-f2-app-core-auth`)의 미커밋 변경 (HEAD `4b607ad` 기준)
  - 수정: `packages/app-core/src/http/{client.ts,errors.ts,client.test.ts}`, `packages/app-core/src/index.ts`, `apps/web/src/app/refresh-recovery.test.tsx`, `docs/frontend/{memory.md,plans/1-1-auth.md}`
  - 새 파일(미추적): `packages/app-core/src/auth/{actions.ts,actions.test.ts,rate-limit.ts,rate-limit.test.ts}`
- 기준: `docs/frontend/plans/1-1-auth.md` 3.2·3.4·4.1 F2 행·10장, `docs/backend/api/01-auth.md` 3.1~3.5·4.1·6.1, `docs/designer/screens/01-auth.md` 2.3·2.5·4.1·6장·7.2, QA F1 보고서 Z-2, PM 전달 사용자 결정(Z-2 = 원요청 실패 `ActiveAcademyChangedError`, 로그인 BODY 저장 1회 재시도, 셸 로그아웃 저장소 삭제 실패 1회 재시도 → 콜백, 429 문장)

## 판정

**통과 (🔴 0 · 🟠 0 · 🟡 3 · ⚪ 4, 설계 이슈 2).** 로그인·전환·로그아웃 액션, `Retry-After` 읽기, 429 문장, Z-2(재발급으로 학원이 바뀌면 원요청을 다시 보내지 않음), 저장소 1회 재시도가 승인 설계와 사용자 결정대로 구현됐다. 토큰은 오류 객체·콜백·로그 어디에도 실리지 않는다(탐침 P4: `util.inspect`·`JSON.stringify`·`cause` 모두 0회, app-core 소스에 `console` 없음). 웹 로그아웃 실패 시 로그인 상태를 유지하고, 셸은 실패해도 지운다(화면 6장). typecheck·lint·test·web Playwright가 모두 통과했고, PR은 docs를 빼고 **794줄**이라 1,000줄 안이다. 다만 동시 요청을 실측해 보니 두 가지 경쟁 상태가 있었다. ① 재발급이 진행 중일 때 로그아웃하면, 로그아웃 뒤에 재발급 결과가 도착해 access와(셸이면) `secureStore` refresh를 **다시 써 넣는다**(Y-1). ② 사용자가 **직접 학원을 전환**한 경우에는 Z-2 순번이 오르지 않는다. 그래서 전환 전에 보낸 요청이 401을 받으면 새 학원 토큰으로 다시 전송된다(Y-2). 두 경우 모두 서버가 세션 폐기와 학원 권한을 확인하므로 데이터가 유출되지는 않는다. 다만 일어나는 시간대가 좁고, Y-2는 Z-2 결정이 막으려던 바로 그 결과다. 고치기 쉬우니 이 PR에서 고치기를 권장한다. 고치면 해당 부분만 짧게 확인하면 되고, 고치지 않아도 차단 사유는 아니어서 **재검사는 필요 없다**.

## 실행 결과

| 명령 | 결과 |
|---|---|
| `pnpm build` | 통과 |
| `pnpm typecheck --force` | 12/12 |
| `pnpm lint --force` | 10/10 (mobile-web 기존 경고 1) |
| `pnpm test --force --concurrency=1` | 10/10 — app-core **206**, web 52, shared 256, ui 96, api 419, mobile-web 2 |
| web Playwright (`apps/web` `pnpm test:e2e`) | 7/7 |
| prettier `--check` (변경 파일) | 통과 |

- DB 명령은 실행하지 않았다(PM 지시). 작업 폴더 `git status`는 검사 전과 같다.
- 줄 수: 추적 파일 +280 −18(docs 제외) + 새 파일 496 = **794**(소스 282·테스트 512). frontend 보고와 같다.

## 설계 대조

| 항목 | 설계 | 구현 | 결과 |
|---|---|---|---|
| 로그인 요청 | 3.1: loginId·password·product·refreshTransport, 아이디 앞뒤 공백 제거(화면 4.1) | `actions.ts:46-55` trim, 비밀번호는 trim 안 함, `refreshTransport = api.transport.kind` | 일치 |
| 로그인 401 재발급 제외 | 00-common 6장 | `NO_REFRESH_PATHS` 그대로, 테스트로 재발급 0회 확인 | 일치 |
| 로그인 응답 전송 방식 | 3.1 ☑️Q4 판별 유니온 | 스키마 검사 + 앱 방식과 다르면 `invalidResponse`(L-S3a), 토큰 미저장 | 일치 |
| BODY 저장 실패 | F-3: 문구 없이 1회 재시도·로그 | `withOneRetry` → `onRefreshTokenSaveError`, 로그인은 계속 | 일치 (⚪ I-2 순서 표기) |
| 학원 전환 | 3.3: access 교체, refresh 회전 없음, 404·409는 앱이 문구 | 성공 시 access 교체·session 반환, 실패 시 그대로 던지고 토큰 유지 | 일치 |
| 로그아웃 COOKIE | 화면 6장: 네트워크·시간 초과·5xx·403이면 로그인 유지, 401이면 성공 처리 | 2xx(본문 이상 포함)·401만 성공, 그 밖에는 던지고 access 유지 | 일치 |
| 로그아웃 BODY | 3.5: 본문 refreshToken / 화면 6장: 실패해도 secureStore 삭제 | 저장소 값을 본문으로 보냄(읽기 실패면 `{}` → 서버가 Bearer `sid`로 찾음), 결과와 상관없이 clear + 삭제(1회 재시도 → `onRefreshTokenDeleteError`) | 일치 (설계 이슈 S-2) |
| Retry-After | 6.1: 정수 초(올림) | `parseRetryAfter`는 0 이상 정수만 받는다. 날짜·소수·음수·`900, 900`(헤더 중복)·2^64는 null(탐침 P5) | 일치 |
| 429 문장 | 화면 7.2 표·2.5 설명 규칙 | 60초 이하·없음·NaN이면 "잠시 후", 61초 이상이면 `ceil/60`분. 로그인·기본 첫 문장, 셋째 줄 문구가 글자까지 같다 | 일치 |
| 사용 중 재발급 429 | 화면 2.3: 로그아웃시키지 않음 | 재발급 오류를 그대로 던지고 토큰 유지(테스트 있음) | 일치 |
| Z-2 | 사용자 결정: 원요청 실패 | `academyChangeSeq`. 콜백 전에 순번을 올려 세션 재조회는 막히지 않음. 401 재시도·동시 요청·거부 뒤 먼저 재발급하는 경로 모두 막음(테스트 4개) | 일치 (Y-2 빈틈) |

## 이슈

### 🟡 Y-1 재발급이 진행 중일 때 로그아웃하면 토큰이 되살아난다 (셸은 `secureStore`에 refresh가 남음)
- 위치: `packages/app-core/src/auth/actions.ts:87-111`, `packages/app-core/src/http/client.ts:374-375`(재발급 성공 시 저장·`setAccessToken`), `:489-491`(재발급 뒤 원요청 재전송)
- 문제: `logout`은 진행 중인 재발급(`refreshInFlight`)을 기다리거나 무효로 만들지 않는다. 다음 순서에서 탐침 P1·P2로 재현했다. 사용 중 요청이 401을 받아 재발급 시작 → 로그아웃 → 로그아웃 204 → access·저장소 삭제 → **그 뒤 재발급 응답이 도착**.
  - BODY: 로그아웃 직후 `{ access: null, stored: null }`였다가 끝나면 `{ access: 'NEW', stored: 'Y…' }`가 된다. 회전된 refresh가 `secureStore`에 다시 저장된다.
  - COOKIE: 로그아웃 직후 access는 null이었다가 끝나면 `'NEW'`가 된다. 원요청도 로그아웃 **뒤에** 다시 보내진다(요청 순서 `/probe → /auth/refresh → /auth/logout → /probe`).
- 영향: 서버는 어느 순서로 받든 세션을 폐기하고(3.5: 사용한 refresh여도 인정. 재발급이 먼저면 회전된 세션을 로그아웃이 폐기), AuthGuard가 요청마다 세션 폐기 여부를 보므로(4.1) **데이터 접근은 불가하다**. 화면에서는 이렇게 보인다.
  - 웹: 메모리 access가 다시 생겨 `isSignedIn()`이 true가 된다(`apps/web/src/app/auth.ts:26`). 재전송된 원요청이 401 → 재시도 401 → `expire()` → **사용자가 직접 로그아웃했는데 L-S8 "로그인이 만료됐어요" 배너**가 뜬다(화면 6장 "로그인 화면(배너 없음)"과 다름).
  - 셸: `expire()`는 메모리만 지우므로 폐기된 refresh가 `secureStore`에 남는다 → **다음 앱 실행 때 L-S8 배너**(`start()`의 `hadStoredToken`). 화면 6장의 "+ `secureStore` 삭제"가 지켜지지 않는다.
- 근거: 화면 6장 성공 행, 2.6 "로그인 화면(배너 없음)", PM 중점 "동시 요청·로그아웃 상태"
- 확인 방법: 스크래치 `probe2.mjs`(app-core dist, 가짜 fetch에서 재발급 100ms 지연·로그아웃 10ms)
- 수정 제안(frontend): 로그아웃 세대(generation) 값을 둔다. `logout` 시작 때 값을 올리고, 재발급이 끝날 때 시작 시점 세대와 다르면 저장·`setAccessToken`·원요청 재전송을 버린다. 또는 `logout`이 `refreshInFlight`를 먼저 기다리게 한다(BODY면 `REFRESH_LOCK_NAME` 잠금 안에서 저장소를 읽고 지우면 다른 탭·웹뷰와도 직렬화된다). 회귀 테스트도 추가한다.
- 수정 담당: frontend

### 🟡 Y-2 사용자가 직접 학원을 전환한 경우 Z-2 순번이 오르지 않는다 → 전환 전에 보낸 요청이 401 뒤 새 학원 토큰으로 다시 나간다
- 위치: `packages/app-core/src/auth/actions.ts:66-74`(`switchAcademy` → `tokens.setAccessToken`만), `packages/app-core/src/http/client.ts:488-489`(`current !== tokenUsed`면 재발급 없이 다시 보냄)
- 문제: Z-2 순번은 **재발급** 응답의 학원이 바뀔 때만 오른다. 사용자가 직접 전환한 경우에도 메모리 access의 `aid`가 바뀌는데 순번은 그대로다. 그래서 전환 전에 학원 3 토큰으로 보낸 POST가 전환을 마친 뒤 401을 받으면, "다른 요청이 이미 재발급함" 분기로 들어가 **학원 7 토큰으로 다시 전송된다**. 탐침 P3에서 `Authorization`이 `['Bearer T3', 'Bearer T7']`, 결과는 `{ ok: true }`였다.
- 일어나는 조건: 학원 3 access가 만료된 상태에서 POST가 401을 받기 전에 전환(전환 401 → 재발급 → 전환 재전송 → 성공)이 끝나야 한다. 응답 지연이 왕복 세 번보다 길어야 하므로 드물다. 하지만 결과는 Z-2 결정이 막으려던 것(보던 학원이 아닌 학원에 변경 요청이 반영됨)과 같다. 전환은 재발급 학원 변경(방어 경우)보다 훨씬 자주 일어나는 동작이다.
- 근거: QA F1 Z-2, 사용자 결정(원요청 실패), `client.ts:12` 주석 "다른 학원에 반영 방지"
- 수정 제안(frontend): 학원이 바뀌는 모든 경로(재발급·`switchAcademy`)에서 순번을 올린다. 예: 클라이언트 내부에 `markAcademyChanged(academyId)`를 두고 `switchAcademy`가 access를 넣은 직후 호출한다. 로그인·로그아웃(사용자가 바뀜)도 같은 순번을 올리면 로그아웃→재로그인 사이에 걸친 요청이 다른 사용자 토큰으로 다시 나가는 경우까지 함께 막힌다. 회귀 테스트도 추가한다.
- 수정 담당: frontend

### 🟡 Y-3 테스트 누락
- `actions.test.ts`: 다음 테스트가 없다. Y-1·Y-2 회귀 테스트. COOKIE 로그아웃 응답이 `200` + 깨진 본문(`invalidResponse`, status 200)일 때 성공으로 처리하는 분기(`actions.ts:78`의 `status < 300`). 로그인 BODY에서 **refresh 저장이 access 설정보다 먼저**라는 순서 검증(저장 중 access가 null인지).
- 수정 담당: frontend

### ⚪ 참고
- **I-1 (M1 확인)** `onRefreshTokenSaveError`·`onRefreshTokenDeleteError`는 저장소 어댑터가 던진 오류 객체를 그대로 넘긴다. app-core는 토큰을 넘기지 않지만, mobile-web 어댑터(M1)가 `callShell` 오류에 요청 payload(`set(token)`의 토큰)를 담으면 앱 로그로 샌다. M1 검사 때 어댑터 오류 메시지·속성에 토큰이 없는지 확인한다.
- **I-2 (문서)** 계획 3.2 로그인 행은 "access 메모리 저장 → BODY면 `secureStore.set`" 순서인데, 구현은 refresh 저장 → access 순서다(재발급 경로와 같고 더 안전함). 계획 4.1 PR 표의 F2 행(브랜치 `feat/1-1-f2-auth-core`, ~850줄)은 F2a·F2b·F2c 분할이 반영되지 않았다(10장 변경 이력에만 있음). 셸 로그아웃 삭제 실패 결정 "F2 Q4"는 계획 9.2 결정 표에 없고 변경 이력에만 있다.
- **I-3** `ApiClient`가 `transport`(저장소 어댑터 포함)와 `saveRefreshToken`을 공개한다. 앱 코드 어디서나 refresh를 쓸 수 있게 된다. 어댑터는 원래 앱이 주입한 것이라 새로 생기는 권한은 없다. 기록만 남긴다.
- **I-4 (W2·M3)** 사용자가 전환을 누른 그 순간에 전환 요청이 401 → 재발급이 다른 학원을 돌려주면, 전환 요청 자체가 `ActiveAcademyChangedError`로 끝난다. 화면은 4.3 "일반 실패" 문구 대신 세션 재조회 결과를 따라야 하므로 W2·M3에서 이 오류를 일반 실패로 표시하지 않는지 확인한다.

## 설계 이슈 (PM → 사용자·designer)

- **S-1 `ActiveAcademyChangedError` 화면 표시**: frontend가 W3 designer 확인으로 넘겨 두었다(계획 10장). 페이지 로드였으면 L-S3a를 보여야 하는지, 표시 없이 세션 재조회 결과(3장 판정)만 보여야 하는지가 정해지지 않았다. 동작이었으면 폼 배너 문구가 정해지지 않았다. W3 전에 designer 답이 필요하다(추적 확인).
- **S-2 셸 로그아웃에서 서버 요청 실패와 저장소 삭제 2회 실패가 겹칠 때**: 사용자 결정(1회 재시도 → 콜백 → 계속)대로면, 로그아웃 POST가 실패(네트워크 등)하고 삭제도 2번 실패했을 때 **살아 있는 refresh가 `secureStore`에 남는다** → 다음 앱 실행 때 로그인 화면 없이 그대로 로그인된다. 화면 6장은 "기기의 로그인 정보를 지우고 로그인 화면으로"를 전제한다. 로그아웃 POST는 성공하고 삭제만 실패한 경우에는 다음 실행 때 L-S8 배너가 뜬다(세션은 폐기됨). 키체인 삭제가 두 번 연속 실패하는 일은 드물지만, 결과가 "로그아웃했는데 로그인됨"이다. 이 결과를 받아들일지 사용자 확인이 필요하다. 대안: 삭제 실패를 기억해 다음 시작 때 저장소 값을 쓰지 않고 지우기(셸 키 하나 추가), 또는 로그아웃 POST를 1번 더 시도하기.

## 탐침 (스크래치 `/private/tmp/claude-501/s/520349474388/scratchpad/f2a/`, app-core dist + 가짜 fetch)

| # | 내용 | 결과 |
|---|---|---|
| P1·P2 | 재발급 진행 중 로그아웃 (BODY·COOKIE) | 로그아웃 뒤 access `'NEW'`가 되살아나고 BODY는 저장소에 회전 refresh가 남음, 원요청도 로그아웃 뒤 재전송 → Y-1 |
| P3 | 401을 늦게 받는 POST + 그사이 `switchAcademy(7)` | POST가 `Bearer T7`로 다시 전송돼 성공 → Y-2 |
| P4 | 로그인 응답 4종(COOKIE에 토큰 실림·BODY session 깨짐·COOKIE 앱에 BODY 응답·만료 시각 깨짐) | 모두 `invalidResponse`. inspect·JSON·cause에 refresh·access·비밀번호 0회 |
| P5 | `parseRetryAfter` 9종 | `' 900 '`→900, `'0'`→0, `'09'`→9, 그 밖(`900, 900`·`1e3`·`-1`·날짜·2^64 초과) null |

---

## 재검사 1 (2026-12-04)

- 대상: 같은 worktree의 미커밋 변경(HEAD `4b607ad` 기준). 1회차 대비 바뀐 파일: `packages/app-core/src/http/client.ts`(`beginSignOut`·`signOutEpoch`·`markAcademyChanged`·삭제 실패 표시), `auth/transport.ts`(`SignOutMarker`, `bodyTransport(storage, marker?)`), `auth/actions.ts`(로그인·전환 뒤 `markAcademyChanged`, 로그아웃 첫 줄 `beginSignOut`), `auth/actions.test.ts`(+236줄), `index.ts`(`SignOutMarker` 타입), `docs/frontend/plans/1-1-auth.md`(3.2 순서·4.1 F2a/F2b/F2c·4.2·9.2 결정 3줄·M1 행·10장)
- 기준: 1회차 이슈, 사용자 결정 S-2(셸 로그아웃 삭제 실패 → 표시를 남기고 다음 시작 때 그 refresh를 버림)

### 판정

**통과 (🔴 0 · 🟠 0, 새 🟡 1 · ⚪ 4). 단, PR 줄 수가 1,152줄(docs 제외)이라 1,000줄 규칙을 넘는다 → 나누기는 PM 결정이 필요하다.** Y-1·Y-2·Y-3·I-2와 S-2가 모두 반영됐다. 1회차 탐침을 다시 돌려 확인했다. P1·P2(재발급 중 로그아웃)에서는 로그아웃 뒤 access·저장소가 끝까지 비어 있고 원요청도 다시 나가지 않는다. P3(전환 경쟁)에서는 `ActiveAcademyChangedError`가 나고 요청이 한 번만 전송된다. S-2는 탐침 P8로 실측했다. 삭제 2회 실패 → 표시 남김 → 다음 `start()`가 저장 값을 쓰지 않고 지운 뒤 `signed-out`(배너 없음)이 되고 표시도 풀린다. 남은 것은 새 🟡 R1-1 하나다. **로그아웃이 진행되는 동안에 새로 시작한 요청**의 재발급은 여전히 로그아웃 뒤 토큰을 되살린다(P6). 1회차 Y-1보다 시간대가 좁고(로그아웃 POST 왕복 동안), 서버가 세션을 폐기하므로 데이터 접근은 없다. 그래서 차단 사유가 아니고, 고치더라도 **재검사는 필요 없다**.

### 실행 결과

| 명령 | 결과 |
|---|---|
| `pnpm build` | 통과 |
| `pnpm typecheck --force` | 12/12 |
| `pnpm lint --force` | 10/10 (mobile-web 기존 경고 1) |
| `pnpm test --force --concurrency=1` | 10/10 — app-core **216**(+10), web 52, shared 256, ui 96, api 419, mobile-web 2 |
| web Playwright | 7/7 |
| prettier `--check` (변경 파일) | 통과 |

- 줄 수: 추적 파일 +390 −24 + 새 파일 738 = **1,152**(docs 제외). frontend 보고(1,152, 분할안 F2a-1 ~477 / F2a-2 ~675)와 같다. 계획 4.1 F2a 행의 "실측 ~1,000 안"은 실제와 다르다 → 나누기가 결정되면 표를 고쳐야 한다(⚪ R1-5).

### 1회차 이슈 확인

| # | 결과 | 확인 |
|---|---|---|
| Y-1 로그아웃 중 재발급이 토큰을 되살림 | **해소** | `beginSignOut`이 세대를 올리고 진행 중 재발급을 기다린다. 재발급은 저장 **전**과 access 설정 **전** 두 번 세대를 비교해 결과를 버린다. 저장 중에 로그아웃하면 저장은 끝나고, 로그아웃이 그 값을 읽어 보내고 지운다. 로그아웃 전에 시작한 요청은 다시 보내지 않고 401로 끝나며 `expire()`(L-S8)를 부르지 않는다. 탐침 P1·P2 재실행: 끝 상태 `{ access: null, stored: null }`, 요청 순서 `/probe → /auth/refresh → /auth/logout`(재전송 없음) |
| Y-2 전환 뒤 401 재전송 | **해소** | `switchAcademy`·`login`이 `setAccessToken` 직후 `markAcademyChanged`를 부른다(동기 연속이라 사이에 끼는 요청 없음). P3 재실행: `ActiveAcademyChangedError`, `Authorization`은 `['Bearer T3']` 한 번 |
| Y-3 테스트 누락 | **해소** | BODY·COOKIE 경쟁, 전환 경쟁, 로그아웃 200 + 깨진 본문, 로그인 저장 순서(저장 중 access null), S-2 4종(삭제 2회 실패 → 다음 시작, 다음 시작 삭제도 실패, 표시 저장 실패, 저장 성공 시 표시 해제). frontend 기록에 따르면 수정 전 코드에서 3개가 실패한다 |
| I-2 계획 문서 | **해소** | 3.2 로그인 순서, 4.1 F2a·F2b·F2c 행, 4.2 순서도, 9.2 결정(F2 나누기·Z-2·S-2), M1 행 `SignOutMarker` 어댑터 |
| I-1·I-3·I-4 | 이월 | M1(어댑터 오류에 토큰 없음)·W2/M3(전환 중 `ActiveAcademyChangedError` 표시) 때 확인. I-3은 기록만 |
| S-1 | 이월 | W3 designer 답 대기(계획 9.2에 기록됨) |
| S-2 | **반영** | P8 실측. 표시 저장소가 secureStore와 따로 실패하는 곳(M1: 웹뷰 localStorage)이라는 전제와 "표시 저장도 실패하면 막을 수 없음" 한계가 계획 9.2에 기록돼 있다 |

### 새 이슈

#### 🟡 R1-1 로그아웃이 진행되는 동안 새로 시작한 요청의 재발급은 결과를 버리지 않는다
- 위치: `packages/app-core/src/http/client.ts`의 `beginSignOut`(세대를 **시작할 때만** 올림)·`refreshRequest`의 `epochAtStart` 비교, `auth/actions.ts:92-117`
- 문제: 세대는 로그아웃을 시작할 때 한 번만 오른다. 그래서 로그아웃 POST가 오가는 동안 새로 시작한 요청은 새 세대를 기억한다. 그 요청이 401 → 재발급을 하고 결과가 로그아웃의 clear·삭제 **뒤에** 도착하면 결과를 버리지 않는다. 탐침 P6(로그아웃 POST 30ms 지연, 5ms 뒤 GET 401, 재발급 100ms)에서 BODY·COOKIE 모두 로그아웃 직후 `{ access: null, stored: null }`였다가 끝나면 access `'NEW'`, BODY 저장소 `'Y…'`로 되살아났다. 원요청도 다시 나갔다(`/auth/logout → /probe → /auth/refresh → /probe`).
- 영향: 1회차 Y-1과 같다(서버는 세션을 폐기하므로 데이터 접근은 없음. 웹은 다음 요청에서 L-S8 배너, 셸은 폐기된 refresh가 남아 다음 실행 때 L-S8 배너). 시간대가 로그아웃 POST 왕복 동안으로 좁고, 웹은 진행 중 막(클릭 차단 — 화면 6장)이 있어 사용자 동작으로는 생기지 않는다. 남는 것은 배경 재조회(창 포커스 등)뿐이다.
- 수정 제안(frontend): 로그아웃이 끝날 때(clear·삭제 직후) 세대를 한 번 더 올린다. 또는 로그아웃 진행 중 표시를 두고, 그동안 시작한 요청은 보내지 않고 바로 401로 끝낸다. 회귀 테스트도 추가한다.
- 수정 담당: frontend

#### ⚪ 참고
- **R1-2** 웹(COOKIE) 로그아웃이 **실패**해도 세대는 이미 올라가 있다. 그래서 로그아웃 전에 시작돼 진행 중이던 요청은 401(`AUTH_TOKEN_EXPIRED` 원래 오류)로 끝나고, 재발급 결과(새 access)도 버려진다(P7: 로그아웃 500, 진행 중 요청 `ApiError 401`, access는 만료된 `OLD` 유지, `expire` 0회). 다음 요청은 401 → 재발급으로 정상 회복된다(쿠키는 브라우저가 이미 회전함). 로그아웃 실패 배너와 함께 그 요청 하나의 실패 표시가 더 보일 수 있다. W3에서 401 `ApiError`가 L-S4·L-S3a 중 무엇으로 보이는지 확인한다.
- **R1-3** `signOutMarker`가 `bodyTransport`의 **선택** 인자다. M1이 표시 어댑터를 넘기지 않으면 S-2가 조용히 빠진다(타입 오류 없음). M1 검사 때 mobile-web의 `bodyTransport(storage, marker)` 호출을 확인한다. 필수 인자로 바꾸는 것도 고려할 만하다.
- **R1-4** 표시 확인은 앱 시작 때만이 아니라 **모든 재발급**에서 한다. 표시가 남은 채로 다시 로그인했는데 로그인 응답의 refresh 저장까지 2번 실패하면(키체인이 계속 고장난 경우), 사용 중 첫 재발급에서 저장소를 지우고 로그인 만료(L-S8)가 된다. 키체인이 고장난 경우뿐이고, 어차피 다음 실행 때 로그인이 풀리는 상황이라 받아들일 만하다. 기록만 남긴다.
- **R1-5** 같은 학원으로 전환해도(01-auth 3.3 멱등 200) `markAcademyChanged`가 순번을 올린다. 그래서 그 순간 진행 중이던 요청이 401을 받으면 `ActiveAcademyChangedError`가 된다. 화면에서 현재 학원 항목은 ✓라 누를 일이 드물다. 그리고 계획 4.1 F2a 행 "실측 ~1,000 안"은 1,152와 다르다(나누기 결정 후 갱신).

### 탐침 (재검사 1, 스크래치 `/private/tmp/claude-501/s/520349474388/scratchpad/f2a/probe3.mjs` 추가)

| # | 내용 | 결과 |
|---|---|---|
| P1·P2 재실행 | 재발급 중 로그아웃 | 해소 — 끝 상태 비어 있음, 재전송 없음 |
| P3 재실행 | 401이 늦은 POST + 전환 | 해소 — `ActiveAcademyChangedError`, 1회 전송 |
| P6 | 로그아웃 POST 진행 중 새 요청 → 재발급 | access·저장소 되살아남 → R1-1 |
| P7 | 웹 로그아웃 500 + 진행 중 재발급 | 진행 중 요청 401, 재발급 결과 버림, 다음 요청 정상 → ⚪ R1-2 |
| P8 | S-2: 삭제 2회 실패 → 새 클라이언트 `start()` | 표시 true·저장 값 남음 → `signed-out`(배너 false), 저장소 null·표시 해제 |

---

## 재검사 2 (2026-12-04)

- 대상: 같은 worktree의 미커밋 변경(HEAD `4b607ad` 기준). frontend가 agy 리뷰 두 세션의 지적을 반영했다. 재시도 요청이 401일 때 세션·학원 변경 확인, COOKIE 로그인 전에 재발급 대기·차단, 로그아웃 중 새 재발급·요청 차단, 전환 응답 뒤 epoch 확인, Low 4건이다. API는 `beginNewSession()`·`endNewSession(id?)`, `beginSignOut()`·`endSignOut()`, `authEpoch()`가 바뀌거나 추가됐다.
- 바뀐 곳: `http/client.ts`(`sessionSeq`·`signingOut`·`newSessionsPending`·`academyOverride`, `refresh()` 차단, `stopIfChanged`, 재발급 실패도 `DISCARDED`, 저장·삭제 공통 `storageOp`, `start()` discarded 처리), `auth/actions.ts`(login·logout try/finally, `switchAcademy` epoch 확인), 테스트, 계획 9.2(L2-2 미해결)·10장

### 판정

**통과 (🔴 0 · 🟠 0, 새 🟡 0 · ⚪ 3, 설계 확인 1). 단, PR이 1,621줄(docs 제외)로 1,000줄 규칙을 넘는다 → frontend 분할안(F2a-1 ≈632 / F2a-2 ≈991) 채택 여부는 PM 결정이다.** 1회차·재검사 1의 경쟁 탐침을 모두 새 빌드로 다시 돌렸다. P1·P2(재발급 중 로그아웃), P3(전환 경쟁), P4(토큰 유출 0), P6(재검사 1 R1-1 — 로그아웃 중 새 요청), P8(S-2) 모두 의도대로다. R1-1은 **해소**됐다: 로그아웃 중 새 요청은 보내지 않고 401 `AUTH_REQUIRED`로 끝나며, 요청 순서는 `/auth/logout` 하나뿐이다. 이번 변경을 겨냥한 새 탐침 P9~P12도 의도대로였다. 로그인 전에 옛 세션 재발급을 기다리고 결과를 버린다(200·401 × BODY·COOKIE 4종 모두 로그인 토큰이 남음). 전환 응답 전에 로그아웃이 시작되면 토큰을 넣지 않는다. 재발급 중 전환하면 옛 학원 access가 전환 토큰을 덮지 않는다. 로그인 중 새 요청은 재발급도 만료(L-S8)도 없이 끝난다. 남은 것은 설계 확인 하나(S-3)다. 저장 실패에도 삭제 실패 표시를 세우는 L2-3 때문에, 승인된 Q4 A의 결과(다음 실행 때 L-S8 배너, 서버의 재사용 감지로 세션 폐기)가 "배너 없음, 서버 세션은 만료까지 남음"으로 바뀌었다. 차단 사유가 아니므로 **재검사는 필요 없다**.

### 실행 결과

| 명령 | 결과 |
|---|---|
| `pnpm build` | 통과 |
| `pnpm typecheck --force` | 12/12 |
| `pnpm lint --force` | 10/10 (mobile-web 기존 경고 1) |
| `pnpm test --force --concurrency=1` | 10/10 — app-core **230**(+14), web 52, shared 256, ui 96, api 419, mobile-web 2 |
| web Playwright | 7/7 |
| prettier `--check` (변경 파일) | 통과 |

- 줄 수: 추적 파일 +542 −27 + 새 파일 1,054 = **1,621**(docs 제외). frontend 기록(1,621)과 같다. 분할안의 F2a-2 ≈991은 한도에 가깝다. 나눈 뒤 각 PR의 줄 수를 다시 재야 한다(F2a-1 단독 검증은 frontend가 typecheck·lint·build·test 185로 보고했고, QA는 확인하지 않음 — **확인 필요**).

### 이전 이슈 확인

| # | 결과 | 확인 |
|---|---|---|
| R1-1 로그아웃 중 새 요청의 재발급 | **해소** | `signingOut > 0`이면 로그아웃 요청 말고는 바로 401(`expire` 없음), `refresh()`도 새로 시작하지 않음(`DISCARDED`). P6 재실행: BODY·COOKIE 모두 끝 상태 `{ access: null, stored: null }`, 요청 `/auth/logout` 하나, expire 0 |
| R1-2 웹 로그아웃 실패 시 진행 중 요청 401 | 그대로(⚪) | P7 같은 결과. W3에서 그 401의 화면 확인 |
| R1-3 marker 선택 인자 | 그대로(⚪) | M1 확인 |
| R1-4 모든 재발급에서 표시 확인 | 범위 커짐 → S-3 | 저장 실패도 표시를 세워(L2-3) 키체인 고장이 아니어도 회전 저장 2회 실패면 적용 |
| R1-5 같은 학원 전환도 순번 | 그대로(⚪) | — |
| Y-1·Y-2·S-2 | 유지 | P1·P2·P3·P8 재실행 동일 |

### 새 탐침 (스크래치 `/private/tmp/claude-501/s/520349474388/scratchpad/f2a/probe4.mjs`·`probe5.mjs`)

| # | 내용 | 결과 |
|---|---|---|
| P9 | 옛 세션 재발급 진행 중 로그인 (BODY·COOKIE × 재발급 200·401) | 4종 모두 로그인 POST가 재발급이 끝난 **뒤**에 나감(`/probe /auth/refresh /auth/login`). 끝 상태 access `LOGIN`, BODY 저장소 `L…`(로그인 refresh). 옛 요청은 401로 끝나고 expire 0 |
| P10 | 전환 응답(50ms) 전에 로그아웃 시작 | 전환 `ApiError AUTH_REQUIRED`, access null(전환 토큰이 로그아웃 뒤 되살아나지 않음) |
| P11 | 재발급(옛 학원 3) 진행 중 전환(7) | 전환 성공, 기다린 요청 `ActiveAcademyChangedError`, access `T7`(재발급 `T3b`가 덮지 않음) |
| P12 | 로그인 중 새 요청이 401 | 재발급 요청 없음, expire 0, 그 요청만 401로 끝남, access `LOGIN` |
| P13 | BODY 회전 저장 2회 실패 → 다음 재발급 | 첫 요청 성공(표시 true, 저장소 옛 `X` 그대로) → 다음 401 때 재발급 **요청 없이** 저장소를 지우고 L-S8(`showExpiredBanner: true`) → S-3 |

### ⚪ 참고 (새)
- **R2-1 탭 간 로그인 경합**: `beginNewSession`은 **이 탭**의 진행 중 재발급만 기다리고 Web Locks(`REFRESH_LOCK_NAME`)는 잡지 않는다. 같은 브라우저 다른 탭이 옛 쿠키로 재발급하는 중에 이 탭에서 로그인하면 문제가 생길 수 있다. 3.1 처리 7단계(로그인이 옛 쿠키 세션 폐기) 뒤에 다른 탭의 재발급 401 응답이 쿠키를 지우면, 새 로그인 쿠키가 지워질 수 있다(3.2 "쿠키는 서버가 삭제"). 한 탭은 로그인된 채로 다른 탭에서 `/login`을 직접 여는 드문 경우이고 실측하지 않았다(**확인 필요** — 서버의 401 쿠키 삭제 동작은 A7 구현 뒤 6.3 통합 확인 때). 필요하면 `beginNewSession`~`endNewSession` 동안 같은 잠금을 잡는 방법이 있다.
- **R2-2 주석**: `refreshRequest`의 표시 처리 주석이 "로그아웃 때 지우지 못한 refresh … 사용자가 로그아웃했으므로"다. 이제 저장 실패(로그인·회전)로도 표시가 서므로 주석이 실제보다 좁다.
- **R2-3** `authEpoch()`는 `signOutEpoch + sessionSeq` 합이다. 두 값이 늘기만 해서 같은지 비교하는 데는 문제가 없다. 다만 공개 API라 "증가만 하는 값, 같은지만 비교"라는 뜻을 주석에 적어 두면 좋다.

### 설계 확인 (PM → 사용자)
- **S-3 셸 refresh 저장 실패(로그인 F-3·회전 Q4)에도 삭제 실패 표시를 세운다(agy L2-3, 구현 기록만 있고 사용자 결정 없음)**: 승인된 Q4 A의 결과는 "1회 재시도 후 계속 사용 → 다음 실행 때 옛 토큰 재사용 → 서버가 세션 폐기 → 로그인 화면 + L-S8 배너"였다. 지금 구현의 결과는 다음과 같다(P13).
  - 같은 실행 안: 다음 재발급 때 저장소를 지우고 L-S8로 간다(전과 같음).
  - 다음 실행: 재발급 없이 로그인 화면으로 가고 **배너가 없다**(Q4 A 문장과 다름).
  - 서버: 옛 토큰을 보내지 않으므로 재사용 감지 폐기가 없다. **서버 세션이 만료(셸 60일)까지 살아 있다.** 그 세션에 묶인 `device_token`으로 푸시가 계속 갈 수 있다(같은 기기에서 다시 로그인하면 upsert로 옮겨짐 — 01-auth 3.5 B-11과 같은 성격).
  - 장점: 옛(다른 사용자일 수도 있는) refresh를 다시 쓰지 않는다. 1회차에서 우려한 경우를 막는다.
  - 선택지: (a) 지금대로 두고 Q4 결과 문장을 고친다 / (b) 표시가 있을 때 저장된 refresh로 `/auth/logout`을 먼저 보내(서버 세션 폐기) 지운다 / (c) 저장 실패에는 표시를 세우지 않는다(Q4 A 원래대로). QA 의견: (b)가 두 장점을 다 가진다. 다만 (a)도 데이터 위험은 없다.
