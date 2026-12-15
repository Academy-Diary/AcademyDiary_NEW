# 01. 인증 API 명세 (Phase 1-1)

> 문서 상태: 승인됨 (2026-12-03, 개정 승인 2026-12-10 — 4.2 `@AllowAcademyStates`, 개정 2026-12-14 — 4.1·4.2 내부 필드 이름·3.1 ☑️Q4 오류 응답 쿠키·throttler 표기·3.5 쿠키 삭제 범위·에러 줄(PM 결정, 15장 — API 계약 영향 없음)) · 담당: backend · 작성: 2026-12-03 (designer 화면 명세와 맞추기 1·2회차 반영, 사용자 결정 2026-12-03 반영 — 13.1·15장)
> 기준: `CLAUDE.md`, `docs/pm/requirements.md`(승인됨), `docs/pm/roadmap.md`(1-1 행), `docs/dba/erd.md`(v1.1), `docs/dba/changes/2026-12-01-phase1-initial-schema.md`(승인됨 — 3.1·3.4·3.7·3.8·10.3·12.1), `docs/backend/api/00-common.md`(승인됨 — 5장·7장·8장·14장·16장·18.1), `docs/designer/design-system.md`(승인됨), `docs/designer/screens/00-layout.md`(승인됨 — 2.3·2.5·3.3·4장)
> 함께 보는 문서: `docs/designer/screens/01-auth.md`(초안 — 화면, 같은 단계에서 작성), `docs/backend/decisions/auth.md`(초안 — 라이브러리 비교, 추천: `jose` 직접 구현 + Node 내장 argon2id)
> 표기: ✅ 이 문서의 규칙(승인 대상) · ☑️ 사용자 결정됨(13.1) · ❓ 사용자 결정 필요(13장 Q번호, 추천 포함) · 🔁 00-common 변경 제안(12장) · 🤝 상대 역할 확인 필요(11장)
> 이 문서는 00-common 7장의 계약을 **구체화**한다. 00-common과 다르게 정한 곳은 모두 12장 "00-common 변경 제안"에 모았다(00-common 자체는 고치지 않음).

---

## 0. 요약

| # | 항목 | 내용 |
|---|---|---|
| 1 | 범위 | 엔드포인트 5개(로그인·재발급·전환·세션 조회·로그아웃) + 공통 가드 + 요청 제한 + 아이디·비밀번호 형식 규칙(shared). 비밀번호 변경(본인·초기화 후 강제)은 ☑️Q1에 따라 1-6(16장 이월). 가입·계정 찾기·이메일 코드·원장 초기화·자녀 재설정은 1-3~1-6 |
| 2 | 소속 학원 목록 | ☑️ 별도 API 없이 **세션 응답의 `memberships`** (제품별로 걸러서, 항목마다 서버가 계산한 `selectable`). 정렬은 화면이 한다. 이유: state·활성 학원·목록을 한 번에 판정해야 서로 어긋나지 않고, 다시 받는 시점이 세션과 같으며, 소속 수가 적다. 목록 화면에 상세 정보가 필요해지면 그 기능(1-4·1-6 예상) 설계 때 `GET /me/memberships`를 **추가**하고 세션의 `memberships`는 유지한다 (13.1) |
| 3 | 역할별 진입 | 앱이 `product`(`WEB`/`MOBILE`)를 고정해 보낸다. 서버는 그 제품의 역할 소속만 고른다. 다른 제품 역할뿐이면 `state = NO_ACADEMY` → L-S9 |
| 4 | 전환 허용 | `selectable = true`: 학원 `APPROVED` ∧ 소속 `ACTIVE`, 그리고 **원장 본인의 승인 대기·반려 학원**(배지 표시, 전환 API도 허용 → 그 학원 상태 화면 L-S5a·L-S6a). `selectable = false`: 정지 학원(원장 포함)·강사 승인 대기 소속 등 → 서버도 409 `ACADEMY_NOT_SELECTABLE`. 목록 밖(`LEFT`·`REJECTED`·소속 없음)은 404 (☑️Q2) |
| 5 | `MEMBERSHIP_INACTIVE` | 세션 `state`에 같은 이름 값을 추가하고 **상태 화면 L-S6d**("이 학원을 더 이상 이용할 수 없어요")로 보낸다. `activeAcademy`에 학원명·`memberStatus: LEFT`를 담는다. 자동 학원 이동·안내 배너(AU-B1)는 쓰지 않는다 (☑️Q3) |
| 6 | 비밀번호 변경 | ☑️Q1: **1-6에서** 한다. API·`passwordMustChange`·`PASSWORD_CHANGE_REQUIRED`·변경 후 세션 처리 초안은 16장에 보존. 1-1 화면은 메뉴만 L-D1(준비 중) |
| 7 | refresh 필드 | COOKIE일 때 `refreshToken`·`refreshTokenExpiresAt`을 **`null`로** 준다(생략 안 함) (☑️Q4) |
| 8 | 재발급 응답 | `activeAcademyId` 추가 — 서버가 요청한 학원 대신 기본 학원으로 발급했는지 프론트가 알 수 있게 (🔁) |
| 9 | 요청 제한 | 로그인 **실패**는 직접 만든 카운터로, 모든 요청 수 제한은 throttler로 (☑️Q5·Q6) |
| 10 | 개발 프록시 IP | Vite 프록시 `xfwd: true` + api `TRUST_PROXY=loopback`(개발만) (☑️Q7). 실서버는 `TRUST_PROXY`에 홉 수·주소 명시 (☑️Q8) |
| 11 | 설정 | AppConfig에 `JWT_ACCESS_SECRET`·토큰 수명 3개·`AUTH_COOKIE_SECURE`·`TRUST_PROXY` 추가, AppConfig 전역 DI 등록 (8장) |
| 12 | DB | **스키마 변경 없음** — 승인된 ① `account_core` 그대로(`user.password_must_change` 포함). 🤝 dba: 승인 후 ① generate (9장) |

---

## 1. 범위

### 1.1 이번에 하는 것 ✅
| 구분 | 내용 |
|---|---|
| 엔드포인트 | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/switch-academy`, `GET /auth/session`, `POST /auth/logout` (모두 `/api/v1` 아래) |
| 공통 가드 | 전역 `AuthGuard`(+ `@Public()`), `AcademyGuard`(`@AcademyRoles`, `@AllowAcademyStates`), `AdminGuard`(`@AdminOnly()`), `@CurrentAuth()` — 00-common 8장. 1-1에는 학원 가드를 쓰는 엔드포인트가 없으므로 **테스트 전용 컨트롤러로 검증**하고, 1-3부터 실제 사용 |
| 요청 제한 | 6장 수치, 실패 카운터 |
| shared | 요청·응답 Zod 스키마(`api/auth/*`, `api/common/session.ts`), 아이디·비밀번호 형식 규칙(`validation/` — 1-3~1-6이 씀), 에러 코드 1개 추가 |
| 설정 | AppConfig 항목 추가(8장), `.env.example` |
| 운영자 시드 | DBA 시드(10.3)가 쓸 **비밀번호 해시 함수 export**와 `db:seed` 스크립트 연결(구현 계획에서 DBA와 합의) |

- ☑️Q1(2026-12-03): 비밀번호 변경(본인 변경·초기화 후 강제 변경)은 승인된 로드맵대로 **1-6**. 1-1 화면은 웹 내 계정 메뉴·모바일 내 정보의 "비밀번호 변경"을 **L-D1(준비 중)** 로만 둔다(designer). 이 명세에 썼던 API·필드·코드·가드 규칙은 16장 "1-6 이월"에 보존.

### 1.2 이번에 하지 않는 것
| 기능 | 단계 |
|---|---|
| 원장 가입·학원 신청 | 1-3 |
| 가족 코드 가입(학부모·학생), 보호자 동의, 약관 동의 기록 | 1-4 |
| 강사 가입(학원 키) | 1-5 |
| 계정 찾기·재설정(이메일 6자리 코드), 원장의 구성원 비밀번호 초기화, 학부모의 자녀 재설정(= `password_must_change`를 TRUE로 만드는 기능) | 1-6 |
| 세션 목록·다른 기기 로그아웃 | 이후 검토(00-common Q2) |
| 비밀번호 변경(본인·초기화 후 강제), 세션 `user.passwordMustChange`, 403 `PASSWORD_CHANGE_REQUIRED`, 현재 비밀번호 실패 제한 | 1-6 (☑️Q1, 16장) |
| 만료 세션 정리 배치 | ☑️Q11 — 2-2 |
| 로그아웃 시 그 세션의 푸시 토큰 삭제 | 1-2 (`device_token`이 ② 마이그레이션에서 생김) |

---

## 2. 공통 규칙

### 2.1 제품(`product`)과 역할 — 역할별 진입 ✅
| `product` | 보내는 앱 | 이 제품의 역할 (shared) |
|---|---|---|
| `WEB` | `apps/web` (원장·강사·운영자) | `WEB_ROLES` = `CHIEF`, `TEACHER` |
| `MOBILE` | `apps/mobile-web` (셸 안·밖 모두) | `MOBILE_ROLES` = `PARENT`, `STUDENT` |

- `product`는 **앱이 고정값으로** 보낸다. 로그인 때 세션에 저장되고, 재발급·전환·세션 조회는 세션의 값을 쓴다.
- 다른 제품의 역할만 가진 사람도 **로그인은 성공**한다 → `aid = null`, `state = NO_ACADEMY` → L-S9. (비밀번호가 맞았는데 "맞지 않아요"를 보이면 틀린 안내)
- **운영자**(`user.system_role = ADMIN`): 소속이 없으면 `NO_ACADEMY`. 첫 화면 규칙은 화면 명세 3장(designer AU-Q5). 운영자 API(`/admin/*`)는 `aid`와 무관.
- `refreshTransport`: 웹·셸 밖 모바일 웹 = `COOKIE`, 셸 안 = `BODY` (00-common 7.2).

### 2.2 토큰 ✅ (00-common 7.1 그대로, 세부 추가)
| 항목 | 값 |
|---|---|
| access | JWT HS256, `JWT_ACCESS_SECRET`(32바이트 이상), 수명 `ACCESS_TOKEN_TTL_SECONDS`(기본 900) |
| access payload | `sub`(user.id 문자열), `sid`(auth_session.id 문자열), `aid`(academy_id 또는 `null`), `typ: "access"`, `iss: "academy-diary"`, `aud: "academy-diary-api"`, `iat`, `exp` |
| access 검증 | 알고리즘 `HS256`만, `iss`·`aud`·`exp`, `typ === "access"`, `sub`·`sid`는 양의 정수 문자열, `aid`는 양의 정수 또는 `null`. 시계 허용 오차 0초 |
| refresh | `crypto.randomBytes(32)`의 base64url(**43자**). DB에는 SHA-256 hex만 |
| refresh 수명 | `WEB` → `REFRESH_TOKEN_TTL_WEB_SECONDS`(기본 7일), `MOBILE` → `REFRESH_TOKEN_TTL_APP_SECONDS`(기본 60일). 발급·회전마다 `auth_session.expires_at = now + TTL`(슬라이딩) |
| 동시 재발급 유예 | 10초(코드 상수). `used_at`이 초 단위라 실제 10~11초 |
| 비밀번호 해시 | `decisions/auth.md` 결정(추천: argon2id, PHC 형식으로 `user.password_hash`). 없는 아이디도 **더미 해시로 같은 시간 검증** |

### 2.3 refresh 쿠키 ✅ (00-common 7.2 그대로)
| 속성 | 값 |
|---|---|
| 이름·속성 | `ad_rt`, `HttpOnly`, `Secure`(`AUTH_COOKIE_SECURE=false`면 끔 — 개발 전용), `SameSite=Strict`, `Path=/api/v1/auth`, `Max-Age` = refresh 수명(초) |
| 설정 | 로그인(COOKIE)·재발급(COOKIE) 성공 |
| 삭제 | 로그아웃, 재발급 401(`AUTH_REFRESH_INVALID`·`AUTH_REFRESH_REUSED`·`AUTH_SESSION_REVOKED`) — `Max-Age=0` |

### 2.4 세션 `state` — 학원 상태 판정 ✅ (00-common 7.6 + ☑️Q3)
`aid`와 DB 값으로 위에서부터 처음 맞는 것:

| 순서 | `state` | 조건 | 화면 | 학원 가드 403 |
|---|---|---|---|---|
| 1 | `CONSENT_PENDING` | `user.status = PENDING_CONSENT` **∧ `product = MOBILE`** | L-S5c | `CONSENT_PENDING` |
| 2 | `NO_ACADEMY` | `aid = null` | L-S9 | `ACADEMY_NOT_SELECTED` |
| 3 | **`MEMBERSHIP_INACTIVE`** (신규) | `aid`의 소속이 `LEFT` / 없음 / 이 제품의 역할이 아님 | **L-S6d** (designer 원안) | `MEMBERSHIP_INACTIVE` |
| 4 | `ACADEMY_SUSPENDED` | 학원 `SUSPENDED` | L-S6c | `ACADEMY_SUSPENDED` |
| 5 | `ACADEMY_REJECTED` | 학원 `REJECTED` | L-S6a | `ACADEMY_REJECTED` |
| 6 | `ACADEMY_PENDING` | 학원 `PENDING` | L-S5a | `ACADEMY_PENDING` |
| 7 | `MEMBERSHIP_REJECTED` | 소속 `REJECTED` | L-S6b | `MEMBERSHIP_REJECTED` |
| 8 | `MEMBERSHIP_PENDING` | 소속 `PENDING` | L-S5b | `MEMBERSHIP_PENDING` |
| 9 | `READY` | 그 밖 | 역할별 첫 화면(`approvalAckRequired`면 먼저 L-S5d) | — |

- ☑️ **`product = WEB`이면 1(`CONSENT_PENDING`)을 건너뛴다**(designer B-4, 사용자 결정): 보호자 동의 대기 학생은 웹 소속이 없으므로 웹에서는 `NO_ACADEMY`(L-S9 "학부모·학생은 모바일 앱에서")가 나온다. 학원 가드도 WEB에서는 `CONSENT_PENDING`을 돌려주지 않는다.
- 이 순서는 00-common 5.3 403 우선순위와 같은 자리(`ACADEMY_NOT_SELECTED` ↔ `NO_ACADEMY`, `MEMBERSHIP_INACTIVE` ↔ 신규 state). 세션 계산과 학원 가드는 **같은 함수**를 쓴다.
- `MEMBERSHIP_INACTIVE`는 사용 중 퇴원·퇴사(1-6) 처리된 사람에게 생긴다. 재발급은 요청한 `academyId`가 `LEFT`여도 그대로 유지하므로(2.6) 사용자가 L-S6d에서 다른 학원을 고르거나 로그아웃할 때까지 화면이 유지된다. **서버·화면 모두 다른 학원으로 자동 이동하지 않고, 학원 이동 안내 배너(AU-B1)도 쓰지 않는다**(☑️Q3). 앱을 새로 시작하면(`academyId` 없음) 기본 학원 규칙이 `LEFT`를 고르지 않는다.
- 비밀번호 변경 강제(`user.password_must_change`)는 1-1 세션·가드가 보지 않는다. 1-6에서 `user` 필드 + `AuthGuard` 403으로 추가한다(16.2 — `state` 값은 두지 않음).

### 2.5 기본 활성 학원 선택 ✅ (00-common 7.5 구체화)
로그인, 그리고 재발급에서 `academyId`가 없거나 유지할 수 없을 때(3.2):
1. `product`에 맞는 `user.last_web_academy_id` / `last_mobile_academy_id`의 소속이 이 제품 역할이고 `LEFT`·`REJECTED`가 아니면 그 학원.
2. 아니면 이 제품 역할의 소속 중 학원 `APPROVED` ∧ 소속 `ACTIVE`인 것 가운데 `joined_at`이 가장 이른 것(같으면 `id` 작은 것).
3. 아니면 이 제품 역할이고 `LEFT`가 아닌 소속 중 `academy_member.created_at`이 가장 늦은 것(같으면 `id` 큰 것) — 원장 승인 대기(L-S5a)·강사 반려(L-S6b) 화면을 보여주기 위해.
4. 없으면 `aid = null`.

### 2.6 유지 · 목록 표시 · 선택 가능 ✅ (☑️Q2)
| 구분 | 조건 | 쓰는 곳 |
|---|---|---|
| **재발급 때 유지** | 요청 `academyId`에 이 제품 역할의 소속 행이 있음(상태 무관 — `LEFT`·`REJECTED` 포함) | 재발급이 지금 보던 학원(상태 화면 L-S5b → L-S6b, L-S6d 포함)을 그대로 이어가게 |
| **목록 표시**(`memberships`) | 이 제품 역할 ∧ 소속 `LEFT`·`REJECTED` 아님 | 세션 응답 `memberships` (00-layout 2.3) |
| **선택 가능**(`selectable`) | 목록 표시 ∧ 소속 `ACTIVE` ∧ ( 학원 `APPROVED` ∨ (**역할 `CHIEF` ∧ 학원 `PENDING`·`REJECTED`**) ) | `true`면 전환 API 허용, `false`면 목록에서 회색·전환 API 409. 원장 본인의 대기·반려 학원은 `true` — 배지를 달고 누를 수 있으며 그 학원 상태 화면(L-S5a·L-S6a)으로 진입 |

- 회색 처리·배지 문구는 화면이 `academyStatus`·`memberStatus`로, **누를 수 있는지는 `selectable`만** 본다.
- ☑️ 선택 불가(서버도 409): 학원 `SUSPENDED`(원장 포함), 소속 `PENDING`(강사 승인 대기), 원장이 아닌 역할의 학원 `PENDING`·`REJECTED`.
- 화면 회색은 `selectable = false`만(designer 4.3). 00-layout 2.3 "승인 대기 = 회색" 보완은 designer가 PM에 요청한 것과 같다.

---

## 3. 엔드포인트

> 모든 경로는 `/api/v1` 아래. 응답·에러 형식은 00-common 4·5장. 요청 본문은 `application/json`.
> "인증": 공개 = `@Public()`, access = Bearer 필수.

| 메서드·경로 | 인증 | 요청 제한 | 성공 |
|---|---|---|---|
| `POST /auth/login` | 공개 | IP 1분 60회 + 실패 카운터(아이디·IP) | 200 |
| `POST /auth/refresh` | 공개(refresh) | IP 1분 120회 | 200 |
| `POST /auth/switch-academy` | access | — | 200 |
| `GET /auth/session` | access | — | 200 |
| `POST /auth/logout` | 공개(access 또는 refresh) | — | 204 |

### 3.1 `POST /api/v1/auth/login`

**요청**
```jsonc
{
  "loginId": "Daon_Chief",        // trim + 소문자 정규화 → "daon_chief"
  "password": "secret1234",
  "product": "WEB",               // "WEB" | "MOBILE"
  "refreshTransport": "COOKIE"    // "COOKIE" | "BODY"
}
```
| 필드 | 검증 (shared `LoginRequestSchema`) | 실패 |
|---|---|---|
| `loginId` | 문자열, trim 후 1~30자, 소문자로 변환. **형식(허용 문자)은 검사하지 않는다**(designer B-6과 같음 — 형식에 안 맞는 아이디는 없는 아이디로 401) | 400 `VALIDATION_FAILED`(`REQUIRED`/`TOO_LONG`). 초과 문구 "아이디는 30자 이하로 입력해 주세요" |
| `password` | 문자열, 1~128자, trim 안 함 | 400(`REQUIRED`/`TOO_LONG`). 초과 문구 "비밀번호는 128자 이하로 입력해 주세요" |
| `product` | `AuthProduct` 값 | 400(`INVALID_FORMAT`) |
| `refreshTransport` | `RefreshTransport` 값 | 400 |

- 필수 칸 문구: "아이디를 입력해 주세요" / "비밀번호를 입력해 주세요"(designer 4.1과 같은 문장 — shared 스키마 `error`).
- 길이 초과 문구(사용자 결정 S-1, 2026-12-03 — shared 스키마 `error`): "아이디는 30자 이하로 입력해 주세요" / "비밀번호는 128자 이하로 입력해 주세요".
- 프론트는 입력 칸 `maxLength` 30(아이디)·128(비밀번호)로 막는다(shared `LOGIN_ID_INPUT_MAX_LENGTH`·`PASSWORD_INPUT_MAX_LENGTH`).

**처리 순서**
1. throttler(`default` + 경로별 `@Throttle` — IP 1분 60회, 모든 요청) — 넘으면 429.
2. 검증 파이프.
3. 실패 카운터 `acquire`(6.2): 아이디 키 또는 IP 키가 차단 중이면 **비밀번호를 확인하지 않고** 429 `RATE_LIMITED` + `Retry-After`(남은 초, 올림). 차단이 아니면 두 키에 실패 1회를 **미리 기록(예약)** 하고 통과 — 동시 요청도 한도를 넘는 것은 429(☑️S-1).
4. `user` 조회. 없으면 더미 해시로 검증 → 실패.
5. 비밀번호 틀림 또는 `user.status = WITHDRAWN` → 401 `AUTH_INVALID_CREDENTIALS`(③에서 예약한 1회가 그대로 실패로 남는다).
6. 성공: 아이디 키 실패 기록 삭제(`reset`), IP 키는 ③의 예약 1회만 되돌림(`release` — 이전 실패 기록은 유지). 해시 파라미터가 약하면 재해시.
7. 요청에 `ad_rt` 쿠키가 있으면 그 세션을 폐기(`LOGOUT`) — 한 브라우저에 버려진 세션이 남지 않게. 실패해도 계속.
8. 트랜잭션: `auth_session` INSERT → `refresh_token` INSERT.
9. 기본 활성 학원(2.5) → access 발급 → 세션 계산(3.4).
10. 응답. `COOKIE`면 `Set-Cookie`.

- `PENDING_CONSENT` 학생도 로그인은 성공한다(MOBILE이면 화면이 L-S5c로). `password_must_change`는 1-1에서 보지 않는다(1-6, 16장).
- `last_*_academy_id`는 로그인에서 바꾸지 않는다(전환 API만).

**응답 200** (shared `LoginResponseSchema`)
```jsonc
{
  "accessToken": "eyJhbGciOiJIUzI1NiJ9…",
  "accessTokenExpiresAt": "2026-12-03T09:45:00.000Z",
  "refreshTransport": "COOKIE",
  "refreshToken": null,              // BODY면 43자 문자열
  "refreshTokenExpiresAt": null,     // BODY면 ISO UTC
  "session": { /* 3.4 */ }
}
```
- ☑️Q4: COOKIE일 때 두 필드는 **`null`**. 응답 스키마를 `refreshTransport` 판별 유니온(`COOKIE` → `z.null()`, `BODY` → 문자열)으로 정의해, 실수로 COOKIE 응답에 토큰을 넣으면 **직렬화 단계에서 500** — 본문에 실리지 않는다.
  - 응답 스키마 검증에 실패한 500에는 `Set-Cookie`도 없다(쿠키는 검증을 통과한 뒤에만 붙인다).

**에러**
| 상태 | code | 언제 |
|---|---|---|
| 400 | `VALIDATION_FAILED` | 위 검증 |
| 401 | `AUTH_INVALID_CREDENTIALS` | 아이디 없음·비밀번호 틀림·탈퇴(구분 안 함) |
| 403 | `CSRF_REJECTED` | 다른 출처 페이지에서 보낸 로그인 |
| 429 | `RATE_LIMITED` | 실패 차단 중 / IP 요청 수 초과. 두 경우 모두 `Retry-After`(초) (designer B-12) |

### 3.2 `POST /api/v1/auth/refresh`

**요청**
```jsonc
{
  "refreshToken": "q3Zr…",   // BODY 세션만. COOKIE 세션은 보내지 않음
  "academyId": 3             // 선택. 지금 쓰는 활성 학원. 모르면 생략 또는 null
}
```
| 필드 | 검증 | 실패 |
|---|---|---|
| `refreshToken` | 선택, 문자열 | 400(문자열 아님) |
| `academyId` | 선택, 양의 정수 또는 `null` | 400 |

**처리 순서** (00-common 7.4)
1. throttler(`default` + 경로별 `@Throttle` — IP 1분 120회).
2. 토큰 출처: 본문 `refreshToken`이 있으면 BODY, 없으면 쿠키 `ad_rt`(COOKIE). 둘 다 없으면 401 `AUTH_REFRESH_INVALID`.
3. base64url 43자가 아니면 401 `AUTH_REFRESH_INVALID`(DB 조회 안 함).
4. 트랜잭션: 해시로 `refresh_token` + `auth_session` + `user` 조회, `refresh_token` 행 `FOR UPDATE`.
5. 판정(위에서부터):
   | 조건 | 결과 |
   |---|---|
   | 토큰 없음 | 401 `AUTH_REFRESH_INVALID` |
   | 세션 `revoked_at` 있음 | 401 `AUTH_SESSION_REVOKED` |
   | 세션 `refresh_transport` ≠ 이번 출처 | 401 `AUTH_REFRESH_INVALID`(토큰을 쓰지 않음) |
   | `used_at` 있음, `now - used_at ≤ 10초`, 세션 만료 전 | 409 `AUTH_REFRESH_CONCURRENT`(폐기 안 함) |
   | `used_at` 있음(그 밖) | 세션 폐기(`REFRESH_REUSED`) **커밋 후** 401 `AUTH_REFRESH_REUSED` |
   | 토큰 또는 세션 만료 | 401 `AUTH_REFRESH_INVALID` |
   | `user.status = WITHDRAWN` | 세션 폐기(`WITHDRAWN`) 후 401 `AUTH_SESSION_REVOKED` |
   | 그 밖 | 회전 |
6. 회전: 옛 토큰 `used_at = now`, 새 토큰 INSERT, 세션 `last_used_at`·`expires_at` 갱신.
7. 활성 학원: 요청 `academyId`가 **재발급 때 유지**(2.6) 조건이면 그 학원, 아니면 기본 학원(2.5). `last_*`는 바꾸지 않는다.
8. access 발급. COOKIE면 `Set-Cookie`.

**응답 200** (shared `RefreshResponseSchema`)
```jsonc
{
  "accessToken": "eyJ…",
  "accessTokenExpiresAt": "2026-12-03T10:00:00.000Z",
  "refreshTransport": "BODY",
  "refreshToken": "Yt8w…",                              // COOKIE면 null
  "refreshTokenExpiresAt": "2027-02-01T09:45:00.000Z",  // COOKIE면 null
  "activeAcademyId": 3                                   // 🔁 신규. 새 access의 aid (null 가능)
}
```
- `session`은 넣지 않는다(00-common 7.3). 앱 시작 때는 재발급 → `GET /auth/session`.
- 🔁 `activeAcademyId`가 요청한 `academyId`와 다르면(요청한 학원의 소속 행이 없거나 다른 제품 역할 — 2.6 유지 조건상 정상 흐름에서는 거의 없음) 프론트는 세션을 다시 받아 화면 판정을 한다. 안내 토스트 없음(🤝 D10).

**에러**
| 상태 | code | 프론트 |
|---|---|---|
| 401 | `AUTH_REFRESH_INVALID`, `AUTH_REFRESH_REUSED`, `AUTH_SESSION_REVOKED` | 메모리 토큰·`secureStore` 삭제 → 로그인 화면(L-S8 규칙). 쿠키는 서버가 삭제 |
| 409 | `AUTH_REFRESH_CONCURRENT` | 300ms 뒤 1회 재시도. **셸(BODY)은 재시도 전에 `secureStore`에서 토큰을 다시 읽는다**. 재시도도 409면 로그아웃시키지 않고 원요청 실패 표시(designer 2.3) |
| 403 | `CSRF_REJECTED` | 로그아웃시키지 않는다. 앱 시작이면 로그인 화면, 사용 중이면 CSRF 거부 배너(designer 2.8). Nest CSRF 보호(00-common 7.7)는 전송 방식과 무관하게 모든 변경 요청에 적용된다 — 셸(`BODY`)도 같은 출처라 정상 설정에서는 생기지 않을 뿐이다 |
| 429 | `RATE_LIMITED` | 로그인 만료 아님(designer 2.3·2.5) |

### 3.3 `POST /api/v1/auth/switch-academy`

**요청** `{ "academyId": 5 }` — 필수, 양의 정수(number). 실패 400.

**처리**
1. `AuthGuard`. 학원 가드 없음(상태 화면 L-S5·L-S6·L-S9에서도 전환해야 하므로).
2. 대상 소속 조회.
   | 조건 | 결과 |
   |---|---|
   | 소속 없음 / 이 제품 역할 아님 / `LEFT`·`REJECTED`(목록 밖) | 404 `NOT_FOUND` |
   | 목록에 있지만 `selectable = false`(2.6 — 학원 `SUSPENDED`, 소속 `PENDING`, 원장 아닌 역할의 학원 `PENDING`·`REJECTED`) | 409 `ACADEMY_NOT_SELECTABLE` (신규) |
   | 원장 본인의 학원 `PENDING`·`REJECTED` | 전환(응답 `session.state` = `ACADEMY_PENDING`·`ACADEMY_REJECTED` → 상태 화면) |
   | 선택 가능 | 전환 |
3. 전환: `last_web_academy_id`(WEB) 또는 `last_mobile_academy_id`(MOBILE) = 대상, 같은 `sid`로 새 access(`aid` = 대상). refresh는 회전하지 않는다.
4. 이미 활성인 학원이어도 200(멱등).

**응답 200** (shared `SwitchAcademyResponseSchema`)
```jsonc
{ "accessToken": "eyJ…", "accessTokenExpiresAt": "2026-12-03T10:00:00.000Z", "session": { /* 3.4 */ } }
```
- 이전 학원의 access(다른 탭)는 만료까지 그 학원으로 쓸 수 있다 — 매 요청 DB 확인(00-common 2.4).
- 화면(designer 4.3): 404 → "{학원명}은(는) 더 이상 이용할 수 없어요.", 409 → "지금은 이 학원으로 전환할 수 없어요." 둘 다 목록 다시 불러오기(목록이 낡은 경우). 일반 실패 문구와 구분된다.

**에러**: 400, 401 `AUTH_*`, 404 `NOT_FOUND`, 409 `ACADEMY_NOT_SELECTABLE`.

### 3.4 `GET /api/v1/auth/session` — 세션 응답

- `AuthGuard`만. **학원 상태 403을 돌려주지 않는다**(00-common 7.6).
- 토큰의 `aid` 기준(`last_*` 아님).

**응답 200** (shared `SessionResponseSchema`. 로그인·전환 응답의 `session`도 같은 스키마)
```jsonc
{
  "user": {
    "id": 12,
    "loginId": "daon_chief",
    "name": "김다온",
    "status": "ACTIVE",            // UserStatus
    "systemRole": "USER"           // SystemRole (passwordMustChange는 1-6에서 추가 — 16.2)
  },
  "product": "WEB",
  "state": "ACADEMY_PENDING",      // SessionState (2.4)
  "activeAcademy": {
    "academyId": 3,
    "academyName": "다온수학학원",
    "academyStatus": "PENDING",
    "memberId": 45,
    "role": "CHIEF",
    "memberStatus": "ACTIVE",      // MEMBERSHIP_INACTIVE면 "LEFT"
    "rejectReason": null,          // 원장 + 학원 REJECTED일 때만 값. 그 밖 null
    "appliedAt": "2026-12-01T09:30:00.000Z",   // 원장만(academy.created_at). 그 밖 null
    "reappliedAt": null,                       // 원장만(academy.reapplied_at). 그 밖 null
    "approvalAckRequired": false               // 학원 APPROVED ∧ 원장 ∧ academy_approval_acked_at IS NULL
  },
  "memberships": [
    { "academyId": 3, "academyName": "다온수학학원", "academyStatus": "PENDING",
      "memberId": 45, "role": "CHIEF", "memberStatus": "ACTIVE", "selectable": true },   // 원장 본인의 승인 대기 학원 → true(☑️Q2)
    { "academyId": 7, "academyName": "한빛영어학원", "academyStatus": "APPROVED",
      "memberId": 61, "role": "TEACHER", "memberStatus": "PENDING", "selectable": false }  // 강사 승인 대기 → false, 전환 시 409
  ]
}
```
| 필드 | 규칙 |
|---|---|
| `user` | 화면 머리·내 계정 메뉴·"{아이디}(으)로 로그인했어요"(designer AU-Q4)·운영자 분기용. 프로필 사진·연락처는 넣지 않는다(1-6에서 필요하면 추가) |
| `activeAcademy` | `aid`에 이 제품 역할의 소속 행이 있으면 그 값(`LEFT`·`REJECTED` 포함 — L-S6d·L-S6b가 학원명을 씀). `aid = null`이거나 행이 없거나 다른 제품 역할이면 `null`(이때 `state`는 `CONSENT_PENDING`·`NO_ACADEMY`·`MEMBERSHIP_INACTIVE` 중 하나 — `MEMBERSHIP_INACTIVE` + `null`은 방어 경우뿐이며 L-S6d는 학원명 없는 문장 "이 학원의 소속이 해제됐어요. 궁금한 점은 학원에 문의해 주세요."를 쓴다(학원명 있을 때 "{학원명}의 소속이 해제됐어요. …" — designer 8.2 확정 문구, D4) |
| `rejectReason`·`appliedAt`·`reappliedAt` | **원장에게만** 값. 그 밖은 항상 `null` |
| `memberships` | 2.6 목록 표시 소속 전체(페이지 없음). **정렬은 화면이 한다**(designer 4.3 — 현재 학원 → 선택 가능 이름순 → 선택 불가 이름순). 서버 순서는 보장하지 않는다 |
| 현재 학원 표시 | `memberships[].academyId === activeAcademy.academyId` |

**에러**: 401 `AUTH_*`.

### 3.5 `POST /api/v1/auth/logout`

**요청** `{ "refreshToken": "Yt8w…" }` — 선택, 셸(BODY)만. 웹은 빈 본문.

**처리** (`@Public()` — access가 만료돼도 로그아웃할 수 있게)
1. 대상 세션: ① 본문 `refreshToken` → ② 쿠키 `ad_rt` → ③ Bearer의 `sid`(서명·`iss`·`aud`·`typ` 확인, **만료 허용**) 순서로 처음 찾은 것. 사용한 refresh여도 인정.
2. `revoked_at = now`, `revoke_reason = LOGOUT`(이미 폐기면 그대로).
3. 쿠키 삭제. 못 찾거나 형식이 틀려도 **204**(멱등).
   - 쿠키 삭제는 처리(핸들러)에 들어온 모든 경우(못 찾음·이미 폐기·5xx 포함)에 한다. 처리 전에 끝나는 400(검증 실패·JSON 아닌 본문)·403(`CSRF_REJECTED`)·413(본문 크기 초과)은 쿠키를 지우지 않는다.

**응답 204**. **에러**: 기능 오류는 403 `CSRF_REJECTED`, 400(`refreshToken`이 문자열 아님)뿐(그 밖은 00-common 공통 400·413·5xx).
- 화면 처리(designer 6장): 웹은 실패 시 로그인 상태 유지 + 배너, 셸은 실패해도 `secureStore` 삭제 후 로그인 화면. 서버 세션이 남는 셸 실패 경우의 푸시는 1-2에서 처리(같은 기기 토큰은 다음 로그인 때 `device_token` UNIQUE upsert로 새 세션에 옮겨짐 — DBA 3.10. 그 전까지는 남은 세션 기기로 갈 수 있음, 🤝 B-11 답).

---

## 4. 가드 (00-common 8장 구체화)

### 4.1 `AuthGuard` (전역, `@Public()`이면 건너뜀) ✅
| 단계 | 실패 |
|---|---|
| `Authorization` 없음 / `Bearer ` 아님 | 401 `AUTH_REQUIRED` |
| JWT 만료(`ERR_JWT_EXPIRED`) | 401 `AUTH_TOKEN_EXPIRED` |
| 서명·형식·`alg`·`iss`·`aud`·`typ`·클레임 오류 | 401 `AUTH_TOKEN_INVALID` |
| `auth_session`(PK = `sid`) + `user` 조회: 없음, `user_id ≠ sub`, 폐기됨, 만료, `WITHDRAWN` | 401 `AUTH_SESSION_REVOKED` |
| 통과 | 컨텍스트 `{ userId, sessionId, tokenAcademyId(aid — 소속 확인 전 값), product, userStatus, systemRole }` |

- 비밀번호 변경 강제 단계는 1-6에서 이 표에 추가한다(16.2).

### 4.2 `AcademyGuard` (`@AcademyRoles(...)`) ✅
- `aid`로 소속 + 학원 1쿼리 → 2.4 순서대로 403 코드 → `READY`면 역할 확인(`CHIEF ⊃ TEACHER`) → 아니면 403 `FORBIDDEN`.
- ☑️ `@AllowAcademyStates(...)` (사용자 결정 2026-12-10): 지정한 `state`의 **조건만 면제하고 다시 판정**한다 — 그보다 뒤 순서의 막힘과 역할 확인은 그대로(예: 학원 `PENDING`을 허용해도 소속 `PENDING`이면 403 `MEMBERSHIP_PENDING`). 지정할 수 있는 `state`는 소속 행이 있어야 생기는 6종(`CONSENT_PENDING`·`ACADEMY_SUSPENDED`·`ACADEMY_REJECTED`·`ACADEMY_PENDING`·`MEMBERSHIP_REJECTED`·`MEMBERSHIP_PENDING`)뿐이고, `@AcademyRoles`와 함께만 쓴다(없으면 설정 오류 500). 쓰는 곳은 00-common 8장.
- `@CurrentAuth()`에 소속을 확인한 `academyId`·`memberId`·`role` 추가.

### 4.3 `AdminGuard` (`@AdminOnly()`) ✅
- DB의 `user.system_role = ADMIN`. 아니면 403 `FORBIDDEN`.
- 화면은 운영자 API를 부르기 전에 세션 `user.systemRole`로 먼저 막고(L-S3b), 사용 중 403 `FORBIDDEN`을 받으면 세션을 다시 불러온다(designer 8.4 D-4). 서버는 매 요청 DB 값으로 판정하므로 권한 회수가 바로 반영된다.

### 4.4 가드 테스트 (테스트 전용 컨트롤러)
| 가드 | 테스트 |
|---|---|
| Auth | 헤더 없음·`Basic`·만료·다른 비밀키·`alg: none`·`typ` 불일치·`iss`/`aud` 불일치·폐기·만료 세션·탈퇴·`sub` 불일치 → 각 401 |
| Academy | 2.4 상태 9종 → 각 403(WEB의 1·2 순서 바뀜 포함), 겹침 우선순위, `CHIEF`가 `@AcademyRoles(TEACHER)` 통과, `TEACHER` → `@AcademyRoles(CHIEF)` `FORBIDDEN`, 다른 제품 역할 소속 → `MEMBERSHIP_INACTIVE`, `@AllowAcademyStates` |
| Admin | `USER` → 403, `ADMIN` 통과 |

---

## 5. 엔드포인트 테스트 (구현 시 필수 — 권한·학원 경계 포함)

| 엔드포인트 | 반드시 포함 |
|---|---|
| login | WEB·MOBILE × COOKIE·BODY 응답 모양, 아이디 대소문자·공백 무시, 없는 아이디·틀린 비밀번호·탈퇴 → 같은 401(본문 동일), 없는 아이디도 해시 검증 실행, 5회 실패 후 맞는 비밀번호도 429 + `Retry-After`, 성공 시 아이디 실패 기록 초기화, 다른 제품 역할만 → `NO_ACADEMY`, 동의 대기 학생 MOBILE → `CONSENT_PENDING`·WEB → `NO_ACADEMY`(웹 역할이 있어도 `CONSENT_PENDING` 안 나옴), 기본 학원 4단계, COOKIE 응답에 토큰을 넣으면 500, 기존 `ad_rt` 세션 폐기 |
| refresh | 회전, 10초 안 재사용 409·폐기 안 됨, 10초 밖 재사용 401 + 폐기, 폐기·만료 401, transport 불일치 401(토큰 미사용), 형식 오류 DB 미조회, `academyId` 유지(`LEFT` 포함)/**소속 없는 다른 학원 id → 기본 학원(남의 학원을 활성으로 얻을 수 없음)**, `activeAcademyId`, 401 쿠키 삭제 |
| switch-academy | 선택 가능 → 전환·`last_*` 제품별 갱신, **소속 없는 다른 학원 → 404**, 다른 제품 역할 → 404, `LEFT`·`REJECTED` → 404, 원장 본인 대기·반려 학원 → 200 + 상태 `ACADEMY_PENDING`·`ACADEMY_REJECTED`, 학원 정지(원장 포함)·강사 소속 대기 → 409, 토큰 없음 → 401 |
| session | 상태 9종, `MEMBERSHIP_INACTIVE`의 `activeAcademy`(`LEFT`), 원장 외 신청 정보 null, `memberships` 필터·`selectable`, 학원 상태와 무관 200 |
| logout | 본문·쿠키·Bearer(만료 포함) 각각, 이미 폐기·모르는 토큰·빈 요청 204, 쿠키 삭제, 폐기 후 그 access → 401 `AUTH_SESSION_REVOKED` |
| 구현 순서 | 10.1 |
| 공통 | 다른 출처 `Origin` → 403 `CSRF_REJECTED`(login·refresh·logout), 로그·응답에 토큰·비밀번호 없음(로그 전체 검사) |

---

## 6. 요청 제한 (00-common 14장 구체화, ☑️Q5·Q6)

### 6.1 수치 (☑️Q5)
| 대상 | 키 | 세는 것 | 수치 | 구현 | 00-common 14장과 차이 |
|---|---|---|---|---|---|
| 로그인 실패 | 정규화 `loginId` | 실패만 | 15분에 5회 → 15분 차단 | 실패 카운터 | 같음 |
| 로그인 실패 | IP | 실패만 | 15분에 30회 → 15분 차단 | 실패 카운터 | 🔁 "시도 30회" → "**실패** 30회" |
| 로그인 요청 | IP | 모든 요청 | 1분에 60회 | throttler(`default` + `@Throttle` 60/분) | 🔁 신규 |
| 재발급 | IP | 모든 요청 | 1분에 **120회** | throttler(`default` + `@Throttle` 120/분) | 🔁 30회 → 120회 |
| 전환·세션·로그아웃 | — | — | 없음 | — | 같음 |

- 학원 Wi-Fi(공유 IP)에서 수업 시작 때 학생 수십 명이 동시에 앱을 열어도 막히지 않게: 재발급은 폭주 방어용으로 넉넉하게(refresh는 256비트라 추측 대상 아님), 로그인 IP는 실패만 센다.
- 계정을 영구 잠그지 않는다. 응답: 429 `RATE_LIMITED` + `Retry-After`(정수 초, 올림) — 실패 카운터·throttler 모두.

### 6.2 구현 — 실패는 직접 카운터, 요청 수는 throttler (☑️Q6 B)
| 안 | 내용 | 판단 |
|---|---|---|
| A. throttler 이름 추가 | `login-id`(tracker = 본문 `loginId`) 등 | ✗ throttler 6.8.0은 **가드에서 요청마다 먼저 센다** → 실패만 셀 수 없음. 저장소(`ThrottlerStorage`)에 `increment()`뿐이라 확인·초기화 불가(tarball 실측). 가드가 검증 파이프보다 먼저라 정규화 전 값이 키가 됨 |
| **B. 직접 카운터 + throttler 병행** | `LoginFailureLimiter`: 키별 실패 시각(슬라이딩 15분)·차단 해제 시각을 메모리 `Map`에. `acquire(keys)` / `reset(key)` / `release(key, 예약)`(☑️S-1). throttler는 모든 요청 수(로그인 60/분, 재발급 120/분)만 | 실패만·성공 시 초기화·정규화 키 가능. 코드 100줄 안팎 |

- ☑️ (사용자 결정 S-1 = A, 2026-12-03 — QA A3) **확인 때 미리 기록**: 확인(③)과 기록(⑤)을 나누면 비밀번호 검증 중에 같은 순간 들어온 요청이 모두 확인을 통과해 한도를 넘는다. 그래서 `acquire(keys)`는 차단이 아니면 각 키에 실패 1회를 **예약 기록**하고 통과시킨다(한도에 닿으면 그 자리에서 차단). 실패면 예약이 그대로 실패 기록이 되고, 성공이면 아이디 키는 `reset`, IP 키는 `release`로 **그 요청의** 예약 1회만 되돌린다(`acquire`가 돌려준 예약을 넘김 — 동시에 들어온 다른 요청의 실패를 지우지 않게. 그 예약이 건 차단이면 함께 풀고, 다른 실패가 건 차단은 유지). 같은 순간 N개가 와도 아이디 키 한도(5)만큼만 비밀번호를 확인한다.
- 키: `login:id:<정규화 loginId>`, `login:ip:<IP>`(1-6에서 `pw:user:<userId>` 추가 예정, 16.3). IP는 throttler와 같은 정규화(IPv6 /64).
- 메모리 상한 키 1만 개, 1분마다 만료 정리. 넘으면 **차단 중이 아닌 키 중** 오래 쓰지 않은 것부터 버리고, 그런 키가 없을 때만 가장 오래된 차단 키를 버린다(☑️S-2 = A, 2026-12-03 — 다른 키를 대량으로 만들어 차단을 밀어내지 못하게). 단 **이번 요청이 기록한 키는 버리지 않는다**(PM 결정 2026-12-04, QA A3 R1-1 — 차단 키로 가득 찼을 때 새 키가 바로 버려져 카운터 전체가 꺼지지 않게). 예약은 진행 중인 성공 로그인도 잠깐 세므로 같은 IP에서 동시에 30개 넘게 검증 중이면 나머지는 429(의도된 대가). 시각은 단조 시계(벽시계 변경에 영향 없음). 인터페이스 뒤에 두어 실서버 다중 인스턴스 때 공유 저장소로 교체. 재시작하면 기록이 사라진다(허용).
- throttler: B4의 수치 없는 `default` throttler 하나(`ThrottlerModule.forRoot`, `setHeaders: false`) + 경로별 `@UseGuards(AppThrottlerGuard)` + `@Throttle({ default: { limit, ttl } })`(로그인 60/분, 재발급 120/분). 전역 가드 없음(00-common 14장).

### 6.3 IP 판별 — 개발 프록시·실서버 (☑️Q7·Q8)
**문제**: frontend 0-5 결정(Vite 프록시 `/api` → `localhost:3000`, `changeOrigin: false`)으로 개발 중 모든 요청의 접속 주소가 Vite 서버(127.0.0.1)가 된다 → 실기기·PC가 IP 키 하나를 공유해, 실패 30회 시험이 모두의 로그인을 15분 막는다.

| 안 | 내용 | 판단 |
|---|---|---|
| **A. `xfwd` + loopback 신뢰** | frontend: Vite 프록시 `xfwd: true`(Vite 8.4.1의 http-proxy-3가 `X-Forwarded-For`에 실제 주소를 **덧붙임** — tarball 확인). api: 개발 `TRUST_PROXY=loopback` → `req.ip` = 오른쪽 끝(실제 주소) | 실기기별 구분, IP 제한도 시험 가능. 위조한 앞쪽 값은 무시됨 |
| B. 개발에서 IP 제한 끔 | | IP 제한을 시험할 수 없음 |
| C. 그대로 | | 위 문제 |

**실서버 (☑️Q8)**: `TRUST_PROXY`에 홉 수(`1`) 또는 프록시 주소·CIDR. 기본 `false`, `true`는 AppConfig가 거부(누구나 `X-Forwarded-For`로 제한 회피). 값은 배포 결정 때.
- ☑️ (사용자 결정 S-1 = A, 2026-12-03) CIDR은 **IPv4 `/8`·IPv6 `/16`보다 넓으면 거부** — `/1` 두 개처럼 넓은 대역을 합쳐 `true`와 같아지는 설정 방지(`/0`도 같은 이유로 거부).
- 구현: `configureApp`에서 Express `set('trust proxy', config.trustProxy)`. throttler(`req.ip`)·실패 카운터가 같은 값.

---

## 7. 아이디 · 비밀번호 형식 (shared `validation/`, ☑️Q9)

값을 **정할 때**(가입 1-3~1-5, 비밀번호 변경·재설정 1-6) 쓰는 규칙. 로그인은 검사하지 않는다(3.1).

| 규칙 | 추천 | 근거 |
|---|---|---|
| `loginIdSchema` | trim → 소문자 → `^[a-z][a-z0-9_]{3,19}$` (영문 시작, 영문·숫자·밑줄, **4~20자**) | DBA 3.1.1 A안(ASCII만 → 대소문자 변환이 로캘 무관). 시드 `admin` 통과 |
| `passwordSchema` | **8~64자**, 영문 1자 이상 + 숫자 1자 이상, **ASCII 출력 문자만**(`!`~`~`, 공백·한글 제외) | 한글 자판 상태 입력 실수 방지, 학생도 쓸 수 있는 수준, 상한은 해시 비용 제한 |
| 서버 추가 검사 | 비밀번호 = 아이디 거부, (변경) 새 = 지금 거부 | 1-6 (16.1) |

**문구** (designer 7.3과 같은 문장 — shared 스키마 `error`, ☑️ 2026-12-03)
| 자리 | 문구 |
|---|---|
| 비밀번호 도움말(칸 아래 항상) | 영문과 숫자를 섞어 8~64자 |
| 비밀번호 형식 오류(스키마 `error`, 칸 아래) | 비밀번호는 영문과 숫자를 섞어 8~64자로 입력해 주세요. 띄어쓰기는 쓸 수 없어요. |
| 아이디 도움말 | 영문으로 시작해 영문·숫자·밑줄(_)로 4~20자 |
| 아이디 형식 오류 | 아이디는 영문으로 시작하는 4~20자의 영문·숫자·밑줄(_)로 입력해 주세요 (예: haneul_mom) |

- 한글 입력에 대한 별도 안내 문구는 두지 않는다. 비밀번호 형식 오류는 위 **한 문장**으로 끝낸다(길이·조합·ASCII 위반 모두 같은 문구). 규칙(ASCII 출력 문자만)은 그대로다.

---

## 8. 설정 (AppConfig, 00-common 16장 구체화)

B4의 `src/config/app-config.ts`(Zod로 env 1회 파싱, 실패 시 기동 중단)에 추가:

| 환경변수 | 형식 | 기본값 | 검증 |
|---|---|---|---|
| `JWT_ACCESS_SECRET` | 문자열 | **없음(필수)** | UTF-8 32바이트 이상. `.env.example`에는 생성 방법(`openssl rand -base64 48`)만 |
| `ACCESS_TOKEN_TTL_SECONDS` | 정수 초 | 900 | 60~3600 |
| `REFRESH_TOKEN_TTL_WEB_SECONDS` | 정수 초 | 604800 | 3600~7776000 |
| `REFRESH_TOKEN_TTL_APP_SECONDS` | 정수 초 | 5184000 | 3600~7776000 |
| `AUTH_COOKIE_SECURE` | `true`/`false` | `true` | `NODE_ENV=production`에서 `false`면 기동 실패 |
| `TRUST_PROXY` | `false` / `loopback` / 홉 수(1~5) / IP·CIDR 쉼표 목록 | `false` | `true` 거부. 개발 `.env.example`은 `loopback` |

- 🔁 00-common 16장 이름에 `_SECONDS` 접미사(단위를 이름으로, 문자열 기간 파싱 없음).
- **AppConfig DI 등록**: `AppConfig`(클래스 = 주입 토큰)를 `@Global()` `AppConfigModule.forRoot(config)`로. `main.ts`가 `loadAppConfig(process.env)`로 만든 객체를 `AppModule`과 `configureApp(app, config)`(CORS·CSRF·trust proxy)에 같이 넘긴다. e2e는 `createTestApp({ config })`로 테스트 비밀키·짧은 수명 주입. B4가 이미 DI 등록했으면 항목만 추가(🤝 구현 계획 때 확인).
- 비밀키 교체 시 access(15분)만 무효 → 재발급으로 복구. 이전 키 동시 허용은 두지 않는다.

---

## 9. DB (dba 확인 필요 🤝)

- **스키마 변경 요청 없음.** 제안서 3.1~3.4·3.7·3.8의 컬럼·인덱스로 모두 가능(`user.password_must_change` U6 포함, `academy_member.status = LEFT`로 `MEMBERSHIP_INACTIVE` 판정).
  | 쿼리 | 인덱스 |
  |---|---|
  | 로그인 | `uq_user_login_id` |
  | 매 요청 세션 | `auth_session` PK |
  | 재발급(`FOR UPDATE`) | `uq_refresh_token_token_hash` |
  | 소속 목록·기본 학원 | `fk_academy_member_user_id` + `academy` PK |
  | 학원 가드·전환 | `uq_academy_member_academy_id_user_id` + `academy` PK |
- 🤝 dba ①: 이 명세 승인 후 **`0000_account_core`** generate(제안서 4장). ENUM 6개는 shared `domain/`에 이미 있음(B1).
- 🤝 dba ②: `refresh_token.used_at` 초 단위라 10초 유예가 10~11초 — 정밀도를 올릴 필요 없다고 봄(동의 여부).
- (1-1 초안의 dba ③ "`password_must_change = TRUE` 시드 사용자"는 1-6 이월 — 16.5)

---

## 10. shared 추가 목록 (구현 때, 승인 후)

| 파일 | 내용 |
|---|---|
| `api/auth/login.ts` | `LoginRequestSchema`, `LoginResponseSchema`(판별 유니온) |
| `api/auth/refresh.ts` | `RefreshRequestSchema`, `RefreshResponseSchema` |
| `api/auth/switch-academy.ts` | `SwitchAcademyRequestSchema`, `SwitchAcademyResponseSchema` |
| `api/auth/logout.ts` | `LogoutRequestSchema` |
| `api/common/session.ts` | `SessionState`에 `MEMBERSHIP_INACTIVE` 추가, `SessionResponseSchema`·`SessionUserSchema`·`ActiveAcademySchema`·`SessionMembershipSchema` |
| `validation/login-id.ts`, `validation/password.ts` | 7장 |
| `api/common/error-codes.ts` | `ACADEMY_NOT_SELECTABLE`(409) |

- 기본 `message`: `ACADEMY_NOT_SELECTABLE` "지금은 이 학원으로 전환할 수 없어요."(화면도 같은 문장 — 3.3·11.1 B-3) (🤝 D6)
- 00-common 임시 문구 3개는 designer 7.1 확정안을 그대로 쓴다(designer B-13 답): `AUTH_REFRESH_CONCURRENT` "잠시 후 다시 시도해 주세요." / `IDEMPOTENCY_KEY_REUSED` "이미 처리된 요청이 있어요. 새로고침해서 결과를 확인한 뒤 다시 시도해 주세요." / `IDEMPOTENCY_IN_PROGRESS` "요청을 처리하고 있어요. 잠시 뒤 새로고침해서 결과를 확인해 주세요."(api `error-messages.ts`의 기본 문구 교체는 1-1 구현 때).

---

### 10.1 구현 순서 (② 구현 계획의 기준)
1. **shared 먼저**: `api/common/session.ts`(`SessionState` 추가 값, `SessionResponseSchema` 및 하위 스키마), `api/auth/refresh.ts`(`RefreshResponseSchema`), 나머지 `api/auth/*` 요청·응답 스키마, 에러 코드 1개, `validation/`(1-3부터 사용). → `pnpm --filter @academy/shared build`. frontend가 지금 `packages/app-core`에 둔 임시 세션·재발급 스키마는 이 단계 뒤 shared로 교체한다(frontend 요청).
2. AppConfig 항목·DI(8장), `configureApp`의 trust proxy.
3. 토큰·해시 부품(jose, argon2id), `LoginFailureLimiter`, throttler 경로별 수치(`default` + `@Throttle` — 로그인 60/분, 재발급 120/분).
4. 세션 state 계산 함수(2.4~2.6) + 가드 3종과 테스트 전용 컨트롤러 테스트(4장).
5. 엔드포인트: login → refresh → session → switch-academy → logout, 각각 5장 테스트와 함께.
6. 운영자 시드용 해시 export(DBA 합의), `.env.example`, 00-common 임시 문구 교체.

## 11. 상대 역할 확인 필요 🤝

### 11.1 designer 확인 요청 B-1~B-13에 대한 답
| # | designer 요청 | backend 답 | 반영 |
|---|---|---|---|
| B-1 | `MEMBERSHIP_INACTIVE` state, `activeAcademy`에 학원명·`LEFT` | ☑️ **사용자 결정(Q3)으로 designer 원안 L-S6d.** 재발급은 소속 행이 있으면 `LEFT`여도 유지, 자동 이동·AU-B1 배너 없음. 방어 경우(소속 행 없음)만 `activeAcademy: null` + 학원명 없는 문구(3.4) | 2.4·2.6·3.4 |
| B-2 | `memberships` 필드 + 서버 파생 값 | ☑️ 이름 **`selectable`**(사용자 결정). 규칙은 Q2 결정: (`APPROVED` ∧ `ACTIVE`) ∨ 원장 본인의 대기·반려 학원. 정렬은 화면(designer 4.3) | 2.6·3.4 |
| B-3 | 낡은 목록으로 전환 시 구분 가능한 code | 목록 밖(`LEFT`·`REJECTED`·소속 없음) 404 `NOT_FOUND` → "{학원명}은(는) 더 이상 이용할 수 없어요." / 선택 불가(정지 학원·강사 승인 대기 소속 등 `selectable = false`) 409 `ACADEMY_NOT_SELECTABLE` → "지금은 이 학원으로 전환할 수 없어요." 둘 다 목록 재조회. 원장 본인의 대기·반려 학원은 409가 아니라 200(전환) | 3.3 |
| B-4 | 웹에서 `CONSENT_PENDING`이 나오지 않게 | ☑️ **수용(사용자 결정).** `product = WEB`이면 `CONSENT_PENDING` 판정을 건너뛰고 `NO_ACADEMY`(L-S9) | 2.4 |
| B-5 | `user.passwordMustChange` | ☑️Q1로 **1-6 이월**. 1-6에서 `user` 필드로 추가(초안 답 16.2) | 16장 |
| B-6 | 로그인은 필수 + 최대 길이만, 형식 불일치도 401 | 초안과 같음 | 3.1 |
| B-7 | 비밀번호 규칙·도움말 한 줄 | 규칙(7장) + 도움말·에러 문구 제안. 문장 최종은 designer | 7장 |
| B-8 | 변경 후 지금 브라우저·기기는 로그인 유지 | ☑️Q1로 1-6 이월(초안 답 보존): **수용.** 다른 세션만 폐기. 00-common 7.4-4 변경 제안 C16 | 16장 |
| B-9 | 변경 강제 중 다른 API 차단 + 현재 비밀번호 없이 변경 | ☑️Q1로 1-6 이월(초안 답 보존): **수용.** 403 `PASSWORD_CHANGE_REQUIRED`(허용: 세션·변경·로그인·재발급·로그아웃). 현재 비밀번호 생략은 변경 강제 중에만(AU-Q8 A 기준, B 채택 시 항상 필수로) | 16장 |
| B-10 | 변경 오류 code | ☑️Q1로 1-6 이월(초안 답 보존): 현재 비밀번호 틀림 = 400 `fieldErrors[currentPassword]`(401 아님 — 재발급 흐름과 충돌), 새 = 지금 비밀번호 = 400 `fieldErrors[newPassword]`, 확인 실패 15분 5회 → 429 | 16장 |
| B-11 | 셸 로그아웃 실패 시 푸시 | 1-2에서 처리. 같은 기기는 다음 로그인 때 `device_token` upsert로 새 세션에 옮겨짐(DBA 3.10) | 3.5 |
| B-12 | 429 `Retry-After` 모두 | 그렇게 함(실패 카운터·throttler 모두) | 3.1·6.1 |
| B-13 | 임시 문구 3개 교체 | **수용** | 10장 |

### 11.2 designer 확인 항목 — 모두 해소 (designer 10.1 2회차 답)
| # | 확인할 것 | 결과 |
|---|---|---|
| D4 | `MEMBERSHIP_INACTIVE`인데 `activeAcademy = null`(방어 경우) | designer 8.2 확정: "이 학원의 소속이 해제됐어요. 궁금한 점은 학원에 문의해 주세요." (3.4) |
| D6 | 신규 코드 기본 문구 | `ACADEMY_NOT_SELECTABLE` "지금은 이 학원으로 전환할 수 없어요." 확정(designer 7.1). `PASSWORD_CHANGE_REQUIRED`는 1-6 |
| D10 | 재발급 결과 학원이 바뀐 경우(`activeAcademyId` ≠ 요청) | 동의 — 토스트·배너 없이 세션 재조회 → 3장 판정(designer 2.3) |
| D13 | 7장 문구 | designer 7.3 확정(☑️Q9 A) |
| — | 화면 문서 정리(`switchable`·AU-B1·"화면 없이 재발급") | designer 2·3회차에서 정리됨 |

(초안 D1·D2·D3·D5·D7·D8·D9·D11·D12·D14는 1회차에 해소)

### 11.3 frontend에게 (참고 — PM 전달)
1. 앱별 고정값: web → `WEB`/`COOKIE`, mobile-web → `MOBILE`/셸 안 `BODY`·밖 `COOKIE`.
2. 재발급 `activeAcademyId` ≠ 보낸 `academyId` → 세션 재조회.
3. 비밀번호 변경 메뉴는 L-D1(준비 중) — API·변경 강제 처리는 1-6(☑️Q1).
4. 셸 BODY의 409 재시도 전 `secureStore` 재읽기.
5. Vite 프록시 `xfwd: true`(☑️Q7).
6. 전환 가능 여부는 `selectable`만, 정렬은 화면(designer 4.3).
7. 소속 해제(`MEMBERSHIP_INACTIVE`)는 L-S6d로만 — 자동 재발급·학원 이동 배너 없음(☑️Q3).
8. shared `SessionResponseSchema`·`RefreshResponseSchema`는 1-1 구현 1단계에서 추가된다(10.1). 그 전까지 app-core의 임시 스키마를 쓰고, 추가되면 shared로 교체.

### 11.4 dba
- 9장 ①·②. (③은 1-6 이월, 16.5)

---

## 12. 00-common 변경 제안 🔁 — ✅ C1~C15 **반영 완료** (2026-12-03, `00-common.md` 20장 이력). C16·C17은 1-6

> C12의 throttler 부분은 0-5 B4가 확정한 방식(수치 없는 `default` throttler + 경로별 `@Throttle`)으로 반영했다. 본문(3.1①·3.2①·6.1·6.2·10.1)의 표기도 이 방식으로 맞췄다(2026-12-14, 15장 — 수치·대상은 같음).

| # | 00-common 위치 | 현재 | 제안 | 근거 |
|---|---|---|---|---|
| C1 | 4장 "필드 생략 안 함" 예외, 7.3, 18.1 | COOKIE면 refresh 필드 키 없음 | **`null`** + 응답에 `refreshTransport` + 판별 유니온. 4장 예외 문장 삭제 | ☑️Q4 |
| C2 | 7.3 재발급 응답 | `session` 제외 같은 형태 | + `activeAcademyId`, + `refreshTransport` | 3.2 |
| C3 | 7.5 마지막 줄, 18.1 | 잠정: 서버는 막지 않음 | 2.6 "재발급 때 유지 / 목록 표시 / 선택 가능" + 전환은 `selectable`만(원장 본인 대기·반려 학원 포함, 목록 밖 404, 선택 불가 409) | ☑️Q2 |
| C4 | 5.3 표 | — | `ACADEMY_NOT_SELECTABLE` 409 | 3.3 |
| C5 | 7.6 `state` 표, 18.1 | `MEMBERSHIP_INACTIVE` 대응 없음 | `MEMBERSHIP_INACTIVE`(화면 L-S6d) 추가, WEB에서는 `CONSENT_PENDING` 판정 건너뜀 | ☑️Q3, 2.4 |
| C6 | 7.6 응답 필드 | 예시 | `memberships` 두 제품 모두 `LEFT`·`REJECTED` 제외 + `selectable`, 정렬은 화면, 신청 정보는 원장만 | 3.4 |
| C7 | 6장 표 | — | `activeAcademyId` 비교, 셸 409 재시도 전 `secureStore` 재읽기 | 11.3 |
| C8 | 7.4-2·3 | | 폐기 세션 refresh → `AUTH_SESSION_REVOKED`, transport 불일치는 토큰 미사용, 401에서 쿠키 삭제, 재발급은 요청 학원의 소속 행이 있으면 상태 무관 유지 | 3.2·2.6 |
| C9 | 7.3 로그아웃 | | `@Public` + 찾는 순서(본문 → 쿠키 → 만료 허용 Bearer), 로그인 시 기존 `ad_rt` 세션 폐기 | 3.1·3.5 |
| C10 | 7.10·18장 Q12·18.1 | 잠정 jose | ☑️ `jose` 직접 + argon2id(`decisions/auth.md`) | Q10·Q12 |
| C11 | 8장 | | `AuthGuard`에 세션 만료·`sub` 일치, `AcademyGuard`에 다른 제품 역할 = `MEMBERSHIP_INACTIVE` | 4장 |
| C12 | 14장 | 로그인 시도 IP 30회, 재발급 30회/분 | 6.1 표 + 6.2 구현 + 6.3 개발 프록시·`TRUST_PROXY` | ☑️Q5~Q8 |
| C13 | 16장 | `ACCESS_TOKEN_TTL` 등 | `_SECONDS`, `TRUST_PROXY`, `AUTH_COOKIE_SECURE=false` production 금지 | 8장 |
| C14 | 5.3 임시 문구 3개 | 1-1에서 designer 확정 | designer 7.1 확정안 | 10장 |
| C15 | 18.1 | 1-1 이월 | 종결 표기 | |
| C16·C17 | 7.4-4, 2.2 | | 1-6 이월(16.6) — 비밀번호 변경 단계에서 제안 | ☑️Q1 |

---

## 13. 사용자 결정

> designer 화면 명세 9장(AU-Q)과 겹치는 주제는 **이 번호가 기준**이다: AU-Q1 → Q1, AU-Q2 → Q3. designer 고유 질문 AU-Q3~Q7은 결정됨(13.1), AU-Q8은 1-6 질문으로 넘어갔다(13.2, designer 12.4).

### 13.1 결정됨 ☑️ (2026-12-03, 사용자 — Q1은 같은 날 추가 결정)
| # | 질문 | 결정 | 이 문서 반영 |
|---|---|---|---|
| Q2 | 학원 전환 허용 대상 (선택지: A. 서버도 막음 / B. `LEFT`·`REJECTED`만 빼고 서버는 막지 않음) | **A + 원장 예외**: `selectable = true` = (학원 `APPROVED` ∧ 소속 `ACTIVE`) ∨ 원장 본인의 승인 대기·반려 학원(배지 + 전환 API 허용 → 그 학원 상태 화면). `false` = 정지 학원(원장 포함)·강사 승인 대기 소속·원장 아닌 역할의 대기·반려 학원 → 서버 409 `ACADEMY_NOT_SELECTABLE`(화면 "지금은 이 학원으로 전환할 수 없어요."). 목록 밖은 404("{학원명}은(는) 더 이상 이용할 수 없어요."). 필드 이름 `selectable` | 0장·2.6·3.3·3.4·11.1 |
| Q3 | 사용 중 소속 해제(`LEFT`) — designer AU-Q2 | state `MEMBERSHIP_INACTIVE` + 상태 화면 **L-S6d**(designer 원안). `activeAcademy`에 학원명·`memberStatus: LEFT`, 재발급은 소속 행이 있으면 `LEFT`여도 유지, 자동 이동·AU-B1 배너 없음, `activeAcademy = null` 방어 문구 둠 | 2.4·2.6·3.4 |
| Q1 | 비밀번호 변경(본인 변경·초기화 후 강제 변경) 단계 — designer AU-Q1 | **1-6**(승인된 로드맵대로). 1-1은 메뉴만 L-D1(준비 중). backend 초안은 16장에 보존 (backend 추천은 1-1이었음) | 0·1장·16장 |
| B-4 | 웹의 `CONSENT_PENDING` | `product = WEB`이면 건너뛰고 `NO_ACADEMY`(L-S9) | 2.4 |
| Q4 | COOKIE일 때 refresh 필드 | A. `null` + 판별 유니온 | 3.1·3.2 |
| Q5 | 요청 제한 수치 | A. 6.1 표 | 6.1 |
| Q6 | 실패만 세기 구현 | **추천안 B**(직접 카운터 + throttler는 요청 수만). 사용자 지시 "추천안 확정"을 따름 — Q6만 추천이 B였음 | 6.2 |
| Q7 | 개발 Vite 프록시 같은 IP 문제 | A. `xfwd` + `TRUST_PROXY=loopback` | 6.3 |
| Q8 | 실서버 trust proxy | A. `TRUST_PROXY` 환경변수(기본 `false`, `true` 금지), 값은 배포 때 | 6.3·8장 |
| Q9 | 아이디·비밀번호 형식 | A. 아이디 4~20자 영문 시작, 비밀번호 8~64자 영문+숫자·ASCII만 | 7장 |
| Q10 | 인증 라이브러리 | A. `jose` 직접 | `decisions/auth.md` |
| Q11 | 만료 세션 정리 배치 | A. 2-2 스케줄러 때 | 1.2 |
| Q12 | 비밀번호 해시 | A. argon2id(19 MiB, t=2, p=1) | 2.2, `decisions/auth.md` |
| 소속 목록 API | 소속 학원 목록을 별도 API로 둘지 | **세션 `memberships`로 유지**(state·활성 학원·목록 동시 판정, 갱신 시점이 세션과 같음, 소속 수 적음). 목록 화면에 상세 정보가 필요해지면 그 기능(1-4·1-6 예상) 설계 때 `GET /me/memberships`를 추가하고 세션 목록은 유지 | 0장·3.4 |
| 비밀번호 형식 문구 | 한글 별도 안내 여부 | 별도 안내 없이 "비밀번호는 영문과 숫자를 섞어 8~64자로 입력해 주세요. 띄어쓰기는 쓸 수 없어요." 하나(designer 7.3과 같음). 규칙(ASCII만)은 유지 | 7장 |
| (designer) AU-Q3~Q7 | 모바일 로그아웃 확인·아이디 표시·운영자 첫 화면·가입 진입·만료 후 복귀 | 모두 추천안 A | 화면 명세 |
| A5 Q1 (2026-12-10) | `@AllowAcademyStates`가 지정 state에서 무엇을 통과시키는가 (QA A5 S-1) | **지정한 state의 조건만 면제하고 다시 판정**(뒤 순서 막힘·역할 확인 유지). 지정 가능 6종(소속 행이 있어야 생기는 것), `@AcademyRoles`와 함께만(없으면 설정 오류). 상태 화면 API 목록은 00-common 8장(세션 조회 = AuthGuard만, L-S5d = `@AcademyRoles(CHIEF)`만, 재신청 = `ACADEMY_REJECTED` 허용 + 서비스 상태 확인) | 4.2, 00-common 8장 |

### 13.2 남은 질문
- 1-1 범위의 사용자 질문은 없다. AU-Q8(강제 변경 화면의 현재 비밀번호 생략)은 1-6에서 묻는다(16.1은 A 기준).

## 14. 확인한 사실 (2026-12-03)

| 항목 | 방법 | 결과 |
|---|---|---|
| `@nestjs/throttler` 6.8.0 | tarball `throttler-storage.interface.d.ts`, `throttler.guard.js` | `increment()`만, 가드가 요청마다 먼저 셈, tracker = `normalizeIp(req.ip)` |
| Vite 8.4.1 프록시 | tarball `index.d.ts`(`xfwd`), `chunks/node.js` `XHeaders` | `http-proxy-3`, `xfwd`면 `X-Forwarded-For`에 실제 주소를 뒤에 덧붙임 |
| `@nestjs/authentication` 0.1.8 | tarball | `decisions/auth.md` 3장 |
| jose 6.2.19 | 스크래치 실행(Node 24.23.0) | 사용자 클레임 유지, `ERR_JWT_EXPIRED`·`ERR_JWS_SIGNATURE_VERIFICATION_FAILED` |
| 저장소 | `apps/api/src/**`, `packages/shared/src/**`(main 203f8d6) | `SessionState` 8개, `ErrorCode` 29개, AppConfig·throttler 없음(B4 진행 중) |

## 15. 변경 이력
| 날짜 | 내용 |
|---|---|
| 2026-12-03 | 초안 |
| 2026-12-03 | 사용자 결정 반영: 소속 목록은 세션 `memberships` 유지(이유·`GET /me/memberships` 추가 조건, 0장 2행·13.1), 7장 문구를 designer 7.3과 같게 하고 한글 별도 안내 삭제(비밀번호 형식 오류 한 문장, ASCII 규칙 유지) |
| 2026-12-03 | 교차 확인 반영: 3.4 `activeAcademy = null` 문구를 designer 8.2 확정 문장으로, 11.2를 "모두 해소"로, 13장 머리말(AU-Q3~Q7 결정·AU-Q8 1-6), 3.2 재발급 403 `CSRF_REJECTED` 처리(designer 4회차 2.8), 4.3 운영자 영역 화면 처리 참조(designer D-4) |
| 2026-12-03 | 4회차 정리: Q2 결정과 맞춤 — 0장 4행, 2.6 `selectable` 행(true/false 의미 명시), 3.3 화면 문구 404/409 분리, 3.4 예시(원장 대기 학원 `selectable: true` + 강사 대기 `false` 항목 추가), 13.1 Q2 선택지·결정, 11.1 B-3 문구, 10장 409 기본 문구 = 화면 문구 |
| 2026-12-03 | 사용자 결정 Q1 = 1-6 반영: 비밀번호 변경 API(3.6)·`user.passwordMustChange`·`PASSWORD_CHANGE_REQUIRED`·`@AllowPasswordChangeRequired`·현재 비밀번호 실패 제한·me/password 테스트·C16·C17·dba ③을 16장 "1-6 이월"로 옮김(내용 보존), 엔드포인트 5개, "Q1 = 1-1일 때/1-6일 때" 문장 정리, 13.1에 Q1 기록 |
| 2026-12-03 | 맞추기 2회차(사용자 결정 반영): Q2 원장 본인 대기·반려 학원 선택 가능 복원, Q3 L-S6d 확정·자동 이동·배너 없음·null 방어 문구, B-4 WEB은 `CONSENT_PENDING` 건너뜀, Q4~Q12 확정(13.1), Q1 영향 표기를 designer와 같은 "Q1 = 1-1일 때 / Q1 = 1-6일 때"로 통일, 10.1 구현 순서(shared 세션·재발급 스키마 1단계) |
| 2026-12-03 | designer 화면 명세와 맞추기 1회차: 비밀번호 변경 API(3.6)·`passwordMustChange`·`PASSWORD_CHANGE_REQUIRED` 추가(Q1 추천을 1-1 포함으로 변경), `MEMBERSHIP_INACTIVE` → 상태 화면 L-S6d(Q3 추천 변경)·재발급의 `LEFT` 학원 유지, `selectable` 규칙을 `APPROVED ∧ ACTIVE`로 단순화(원장 대기 학원 예외 삭제)·정렬은 화면, WEB에서 `NO_ACADEMY`가 `CONSENT_PENDING`보다 먼저, 비밀번호 변경 후 지금 세션 유지(C16), 현재 비밀번호 실패 제한, 임시 문구 3개 designer 확정안 채택, 11장을 B-1~B-13 답으로 교체 |
| 2026-12-03 | 사용자 결정 S-1·S-2(A3 리뷰, QA A3): 3.1 ③·⑤·⑥과 6.2 — 실패 카운터 `acquire`(확인 때 예약 기록)·성공 시 아이디 `reset`·IP `release`, LRU는 차단 아닌 키부터 버림. 2026-12-04 PM 결정(QA R1-1): 이번 요청이 기록한 키는 버리지 않음 |
| 2026-12-03 | 사용자 결정 S-1(A2 리뷰, QA Y-1): 6.3 `TRUST_PROXY` CIDR 접두사 하한 IPv4 `/8`·IPv6 `/16` |
| 2026-12-10 | 사용자 결정(A5 리뷰, QA S-1): 4.2 `@AllowAcademyStates` — 지정한 state의 조건만 면제하고 다시 판정(뒤 순서 막힘·역할 확인 유지), 지정 가능 6종, `@AcademyRoles`와 함께만 |
| 2026-12-03 | 사용자 결정 S-1(A1 리뷰): 3.1 로그인 길이 초과 문구("아이디는 30자 이하로 입력해 주세요" / "비밀번호는 128자 이하로 입력해 주세요") 지정, 프론트 입력 칸 `maxLength` 30/128 |
| 2026-12-14 | 내부 컨텍스트 필드 이름 academyId → tokenAcademyId (QA A5 Y-4, API 계약 영향 없음) — 4.1·4.2 |
| 2026-12-14 | 3.1 ☑️Q4 응답 스키마 검증에 실패한 500에는 `Set-Cookie`도 없음 (QA A6a Y-2, 정상 흐름 계약 영향 없음) |
| 2026-12-14 | throttler 표기를 구현 방식(`default` throttler + 경로별 `@Throttle` — 로그인 60/분, 재발급 120/분)으로 맞춤: 3.1①·3.2①·6.1·6.2·10.1·12장 주석 (QA A6a D-1, PM Q2 — 수치·대상 같음, API 계약 영향 없음) |
| 2026-12-14 | 3.5 쿠키 삭제 범위 명시: 처리에 들어온 모든 경우(5xx 포함) 삭제, 처리 전에 끝나는 400·403(`CSRF_REJECTED`)·413은 지우지 않음. 에러 줄은 "기능 오류는 403·400뿐(그 밖은 00-common 공통 400·413·5xx)"로 명확히 (A6b 구현 확인·QA A6b D-2, API 계약 영향 없음) |

---

## 16. 1-6 이월 항목 (☑️Q1, 2026-12-03)

> 1-1 설계 중 만든 비밀번호 변경 초안이다. **1-1에서는 구현하지 않는다.** 1-6 명세(계정 찾기·재설정·원장 초기화·자녀 재설정과 함께)의 출발점으로 보존하며, 1-6 설계 때 다시 검토해 승인받는다. 1-1 구현은 이 장의 필드·코드를 넣지 않으며, 1-6에서 **추가**만 하면 되도록 1-1 계약을 잡았다(필드·코드·가드 단계 추가 = 하위 호환).

### 16.1 `POST /api/v1/me/password` — 비밀번호 변경 (본인 · 초기화 후 강제) — 1-1 초안 그대로 보존

> 1-6 명세 작성 때 다시 검토한다(본문의 절 번호 참조는 1-1 문서 기준).

**요청**
```jsonc
{
  "currentPassword": "secret1234",   // 변경 강제 중이 아니면 필수. 변경 강제 중이면 보내지 않음(보내도 무시 — designer AU-Q8 A)
  "newPassword": "newSecret5678"
}
```
| 필드 | 검증 | 실패 |
|---|---|---|
| `currentPassword` | 문자열 1~128자. `passwordMustChange = false`인데 없으면 `REQUIRED` | 400 `VALIDATION_FAILED` |
| `newPassword` | shared `passwordSchema`(7장) | 400(`fieldErrors[newPassword]`, 스키마 문구) |
- "새 비밀번호 확인" 칸은 화면에서만 비교한다(서버로 보내지 않음).

**처리**
1. `AuthGuard`(`@AllowPasswordChangeRequired()`).
2. 실패 카운터 키 `pw:user:<userId>`가 차단 중이면 429 `RATE_LIMITED` + `Retry-After`.
3. 변경 강제 중이 아니면 현재 비밀번호 검증 → 틀리면 실패 카운터 +1 → **400** `VALIDATION_FAILED` + `fieldErrors: [{ field: "currentPassword", code: "INVALID", message: "현재 비밀번호가 맞지 않아요. 다시 확인해 주세요." }]`. 401이 아닌 이유: 프론트는 401을 받으면 재발급을 시도한다(00-common 6장).
4. 새 비밀번호가 지금 비밀번호(변경 강제 중이면 초기화된 비밀번호)와 같으면 400 + `fieldErrors[newPassword]` `INVALID` "지금 쓰는 비밀번호와 다른 비밀번호를 입력해 주세요."(화면은 강제 화면에서 "초기화된 비밀번호와…"로 덮어씀 — designer 4.7). 아이디와 같아도 400 `INVALID` "아이디와 다른 비밀번호를 입력해 주세요."
5. 트랜잭션: `password_hash` 갱신, `password_must_change = FALSE`, **지금 세션(`sid`)을 뺀** 그 사용자의 살아 있는 세션 전부 폐기(`PASSWORD_CHANGED`). 실패 카운터 초기화.
6. 응답.

**응답 200** `{ "session": { /* 3.4 — passwordMustChange: false */ } }`
- **지금 세션은 유지**(designer B-8): 같은 access·refresh를 계속 쓴다. 화면 문구 "비밀번호를 바꾸면 다른 기기와 브라우저에서는 다시 로그인해야 해요."와 일치. 🔁 00-common 7.4-4("모든 세션 폐기")를 "본인 변경은 지금 세션 제외, 재설정·초기화·탈퇴는 전부"로 고친다(C16).
- 변경 강제 상태의 다른 API는 4.1이 403으로 막는다(designer B-9).

**에러**
| 상태 | code | 언제 |
|---|---|---|
| 400 | `VALIDATION_FAILED` | 형식, 현재 비밀번호 틀림(`currentPassword`), 새 비밀번호 = 지금·아이디(`newPassword`) |
| 401 | `AUTH_*` | 가드 |
| 429 | `RATE_LIMITED` | 현재 비밀번호 15분 5회 실패 → 15분(6.1). 화면 첫 문장 "비밀번호 확인 시도가 많아 잠시 막혔어요."(designer 7.2) |

### 16.2 세션 필드 · 가드 (요약)
- 세션 `user.passwordMustChange`(= `user.password_must_change`) 추가. `state` 값은 두지 않는다 — 학원과 무관한 계정 상태이고, 학원 가드가 없는 API도 막아야 하므로(designer 3장 판정 1이 이 필드를 맨 먼저 봄).
- `AuthGuard`에 단계 추가: 값이 참이고 핸들러에 `@AllowPasswordChangeRequired()`가 없으면 **403 `PASSWORD_CHANGE_REQUIRED`**(신규). 허용: `GET /auth/session`, `POST /me/password`(로그인·재발급·로그아웃은 `@Public`). 운영자 API도 막힘. 전환 API는 막힘.
- 프론트: 학원 상태 403과 같은 "세션 재조회" 묶음의 맨 앞 → 변경 강제 화면(AU-W2·AU-M2).
- 에러 코드 기본 문구 제안: "새 비밀번호를 정한 뒤 이용할 수 있어요."
- 가드 테스트: 변경 강제 중 일반 핸들러 → 403, 허용 핸들러 통과, 전환 403, 세션 조회 200.

### 16.3 요청 제한 (요약)
| 현재 비밀번호 확인 실패(제안) | userId | 실패만 | 15분에 5회 → 15분 차단 | 실패 카운터 | 🔁 신규(designer B-10) |
- 6.1 표와 같은 형식. 실패 카운터 키 `pw:user:<userId>`, 성공 시 초기화. 429 화면 문구 "비밀번호 확인 시도가 많아 잠시 막혔어요."(designer 7.2).

### 16.4 테스트 (요약)
| 엔드포인트 | 반드시 포함 |
|---|---|
| me/password | 성공 시 해시 변경·`password_must_change` FALSE·**다른 세션만 폐기(지금 세션으로 다음 요청 성공)**, 현재 비밀번호 틀림 400 `currentPassword`(401 아님), 5회 실패 후 429, 새 = 현재·아이디 400, 변경 강제 중 현재 비밀번호 없이 성공·강제 아님 + 현재 비밀번호 없음 400 `REQUIRED`, 토큰 없음 401 |

### 16.5 dba
- 시드 샘플에 `password_must_change = TRUE`인 사용자 1명(변경 강제 화면 확인용). 스키마 변경은 없음(`user.password_must_change` U6, `ix_auth_session_user_id_revoked_at`로 다른 세션 폐기).

### 16.6 00-common 변경 제안 (1-6에서 제출)
| # | 00-common 위치 | 현재 | 제안 | 근거 |
|---|---|---|---|---|
| C16 | 7.4-4 | 비밀번호 변경·재설정·초기화·탈퇴 시 모든 세션 폐기 | **본인 비밀번호 변경은 지금 세션 제외**, 재설정(1-6)·원장/학부모 초기화·탈퇴는 전부 | 16.1, designer B-8 |
| C17 | 2.2 `/me` 예 | `GET /me` | `POST /me/password` 추가 | 16.1 |
| C4·C5·C6·C7·C11 보강 | 5.3·7.6·6장·8장 | | `PASSWORD_CHANGE_REQUIRED` 403(세션 재조회 묶음 맨 앞), `user.passwordMustChange`, `AuthGuard` 단계 | 16.2 |

### 16.7 designer 요청에 대한 초안 답 (1-6에서 확인)
- B-5 `user.passwordMustChange` 수용(16.2). B-8 변경 후 지금 세션 유지 — 다른 세션만 폐기(C16). B-9 변경 강제 중 다른 API 403 + 강제 중에는 현재 비밀번호 생략(AU-Q8 A 기준). B-10 현재 비밀번호 틀림 = 400 `fieldErrors[currentPassword]`(401은 프론트 재발급 흐름과 충돌), 새 = 지금 비밀번호·아이디 = 400 `fieldErrors[newPassword]`, 15분 5회 → 429.
- frontend 참고: `POST /me/password`의 400 `currentPassword`는 칸 에러(401로 오지 않음).
