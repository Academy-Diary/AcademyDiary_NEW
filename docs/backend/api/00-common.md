# 00. 공통 API 규칙 (Phase 0-3)

> 문서 상태: 승인됨 (2026-12-01, 개정 승인 2026-12-03·2026-12-10 — 8장, 개정 2026-12-14 — 8장 내부 필드 이름(PM 결정, API 계약 영향 없음)) · 담당: backend · 작성: 2026-12-01
> 기준: `CLAUDE.md`, `docs/pm/requirements.md`(승인됨), `docs/pm/roadmap.md`(0-3 행), `docs/dba/erd.md`(v1.0), `docs/backend/decisions/orm.md`(Drizzle 확정), `docs/frontend/decisions/frontend-stack.md`(승인됨 — 3.4·6.3·11.2), `docs/designer/design-system.md`(승인됨 — 6.1·6.4·7.15·7.16·9.3), `docs/designer/screens/00-layout.md`(승인됨 — 2.3·3.3·4장)
> 이 문서는 **모든 기능 명세가 따르는 규칙**만 정한다. 인증 엔드포인트의 요청·응답 세부(필드 목록, 비밀번호 규칙 등)는 Phase 1-1 `docs/backend/api/01-auth.md`에서 확정한다. 여기서는 1-1이 지켜야 할 계약(토큰 형태·저장 위치·오류 코드·화면 분기 방식)을 정한다.
> 표기: ✅ 확정 규칙 · ☑️ 사용자 결정(2026-12-01, 18장 Q번호) · 🔎 확인 필요(정식 구현 첫 PR에서 실측)

---

## 0. 요약

| # | 항목 | 결정 |
|---|---|---|
| 1 | URL | `/api/v1/...`, 복수형 kebab-case 명사, JSON 필드·쿼리는 camelCase. `/health`만 접두사 밖 |
| 2 | 학원 범위 | 경로에 `academyId`를 넣지 않고 **access 토큰의 활성 `academy_id`(`aid`)** 를 쓴다(요구사항 1장). 매 요청 DB에서 소속·학원 상태를 다시 확인 ☑️Q1 |
| 3 | 성공 응답 | **envelope 없음**. 단건 = 객체, 목록 = `{ items, page }` 또는 `{ items, nextCursor }` ☑️Q4 |
| 4 | 에러 응답 | 평면 JSON `{ status, code, message, requestId, fieldErrors? }`. 화면 분기는 **`code`로만** ☑️Q5 |
| 5 | 401 vs 403 | 401 = 인증 문제(코드로 만료·무효·세션 폐기 구분, 프론트는 재발급 1회 → 실패 시 L-S8). 403 `FORBIDDEN` = L-S4. 403 학원 상태 코드(`ACADEMY_PENDING` 등) = 세션 상태 재조회 → 전체 화면(L-S5·L-S6·L-S9) |
| 6 | 세션 상태 | `GET /api/v1/auth/session`이 서버가 계산한 `state`(READY / ACADEMY_PENDING / … ) + 소속 목록을 준다. 프론트는 이 값만 보고 전체 화면 상태를 고른다 |
| 7 | 토큰 | access JWT 15분(Bearer, 메모리) / refresh 불투명 토큰(DB에 해시), 사용할 때마다 회전 + 재사용 탐지 ☑️Q2 |
| 8 | 토큰 저장 | 웹: refresh = httpOnly·Secure·SameSite=Strict 쿠키(`Path=/api/v1/auth`). 모바일 셸: refresh를 본문으로 받아 브리지 `secureStore`에 저장 ☑️Q3 |
| 9 | CSRF·CORS | Nest 12 내장 `app.enableCsrfProtection()`(Fetch Metadata) + SameSite=Strict + refresh 쿠키 경로 제한. CORS는 `CORS_ORIGINS` 명시 목록 + `credentials: true` |
| 10 | 권한 가드 | 전역 인증 가드 → 학원 가드(`@AcademyRoles`, 원장 ⊃ 강사) → 서비스의 리소스 정책(담당 강의실·가족). 운영자는 `/api/v1/admin/*` + `@AdminOnly()` |
| 11 | 페이지네이션 | 기본 **오프셋**(`page`·`size`, 기본 20, 최대 100, 응답에 전체 건수) — 웹 표. **시간순으로 계속 쌓이는 목록**(알림·채팅·출석 기록 등)은 **커서** — 모바일 무한 스크롤 ☑️Q9 |
| 12 | 시간 | DATETIME → ISO 8601 UTC `Z`(`2026-12-01T09:30:00.000Z`), DATE → `YYYY-MM-DD`(KST 달력), TIME → `HH:mm`(KST 벽시계). "오늘"·날짜 경계는 KST. 입력 DATETIME은 오프셋 필수 |
| 13 | 검증 | **Zod 4 스키마를 `packages/shared`에 두고** api(Nest 12 내장 `StandardSchemaValidationPipe`)·web·mobile-web이 공유. class-validator 쓰지 않음 ☑️Q7 |
| 14 | 공용 타입 | shared: ENUM 값·에러 코드·요청 스키마·응답 타입·세션 상태. **상태 라벨·색은 shared에 두지 않음**(→ `packages/ui`) |
| 15 | 멱등성 | 결제·일괄 발송 등 지정 엔드포인트만 `Idempotency-Key` 헤더(규칙만, 구현은 Phase 5) |
| 16 | 레이트 리밋 | `@nestjs/throttler`로 로그인·재발급·코드 입력(가족 코드·학원 키·출석 인증번호)·메일 발송 제한, 429 `RATE_LIMITED` + `Retry-After` ☑️Q11 |
| 17 | 로깅 | 요청 ID(`X-Request-Id`, 응답 헤더·에러 본문), 요청당 접근 로그 1줄, **본문·쿼리 값·토큰·DB 파라미터는 로그 금지**(QA Q-1), 개인정보는 ID로만 기록 |

---

## 1. 확인한 사실 (2026-12-01)

| 항목 | 확인 방법 | 결과 |
|---|---|---|
| NestJS 버전 | 저장소 `node_modules/@nestjs/*/package.json` | `@nestjs/common`·`core`·`platform-express` **12.6.3**, express 5.3.0 |
| Standard Schema 검증 | `node_modules/@nestjs/common/pipes/standard-schema-validation.pipe.d.ts`, `decorators/http/route-params.decorator.d.ts`, 공식 문서 validation | `StandardSchemaValidationPipe` 내장. `@Body({ schema })`, `@Query({ schema })`, `@Param('id', { schema })`. 전역 등록해도 **schema가 있는 파라미터만** 검증. 옵션 `transform`(기본 true), `exceptionFactory(issues)`, `errorHttpStatusCode` |
| 응답 직렬화 | `serializer/standard-schema-serializer.interceptor.d.ts` | `StandardSchemaSerializerInterceptor` + `@SerializeOptions({ schema })` — 응답을 스키마로 검증·변환, 실패 시 오류 |
| 쿠키 | `route-params.decorator.d.ts`(`Cookies`, `SignedCookies`), `core/adapters/http-adapter.d.ts`(`setCookie`, `clearCookie`), 공식 문서 cookies | Nest 12.1+ 내장. **`cookie-parser` 불필요**. 주의: Nest `setCookie`의 `maxAge`는 **초** 단위(Express `res.cookie`는 밀리초) |
| CSRF | `common/interfaces/http/csrf-protection-options.interface.d.ts`, `nest-application.interface.d.ts` | `app.enableCsrfProtection({ trustedOrigins, exclude })` — Fetch Metadata(`Sec-Fetch-Site`) + `Origin`/`Host` 비교(Go `CrossOriginProtection` 알고리즘). GET·HEAD·OPTIONS 허용, 교차 출처 변경 요청은 `ForbiddenException`. `Sec-Fetch-Site`·`Origin`이 둘 다 없는 요청(비브라우저)은 허용. **CORS 허용 출처를 자동으로 신뢰하지 않음 → `trustedOrigins`에 따로 나열** |
| 보안 헤더 | `nest-application.interface.d.ts` | `app.useSecurityHeaders()` 내장(helmet 8과 같은 헤더·기본값, `X-Powered-By` 제거) |
| 로거 | `common/services/console-logger.service.d.ts` | 내장 `ConsoleLogger`에 `json: true` 옵션. 요청 ID 기능은 없음 → `AsyncLocalStorage`(Node 내장)로 직접 |
| 레이트 리밋 | `npm view @nestjs/throttler` | 6.8.0, peer `@nestjs/common ^12` 포함, engines Node `>=24` 포함 |
| 인증 공식 패키지 | 공식 문서 security/authentication, `npm view @nestjs/authentication` | 0.1.8(최초 공개 2026-09-29). 웹은 **서버 세션 쿠키**(`__Host-sid`), 모바일은 JWT access + 본문 refresh(회전·재사용 시 family 폐기), scrypt, 로그인 실패 제한, 메일 인증·재설정 등. 저장소(Store) 인터페이스는 앱이 구현. 활성 학원 같은 **사용자 정의 클레임 지원 여부는 문서에서 확인 못 함** 🔎 |
| 멱등성 공식 패키지 | `npm view @nestjs/idempotency` | 0.0.4 (1.0 전) — Phase 5에서 검토 |
| Zod | `npm view zod` | latest 4.6.7. Zod 4는 한국어 로캘(`ko`) 제공(zod.dev error-customization). Nest 공식 validation 문서 예시가 Zod 4 문법(`z.email()`) |
| ID 타입 | `apps/api/src/db/schema/_columns.ts` | PK·FK BIGINT, JS에서 `number`(`mode: 'number'`) |
| 시각 저장 | DBA 의견서 C3, `_columns.ts` | DATETIME = UTC(`Date`), DATE·TIME = KST 문자열(`'YYYY-MM-DD'`, `'HH:MM:SS'`) |

---

## 2. URL · 리소스 규칙

### 2.1 접두사·버전 ✅
- 모든 API: **`/api/v1`** 접두사. 구현은 `app.setGlobalPrefix('api/v1', { exclude: ['health'] })`.
  - `GET /health`는 접두사 밖(로컬 확인·실서버 헬스 체크용, 공개).
- 버전은 **호환이 깨지는 변경**에서만 올린다. 화면이 웹(웹뷰 포함)이라 클라이언트가 서버와 함께 배포되므로, 셸 앱 자체가 API를 직접 부르지 않는 한 v2가 필요할 일은 드물다. 필드 **추가**는 호환 변경(클라이언트는 모르는 필드를 무시).

### 2.2 이름 규칙 ✅
| 대상 | 규칙 | 예 |
|---|---|---|
| 경로 | 복수형 명사, kebab-case | `/lectures`, `/lecture-sessions`, `/family-codes` |
| 하위 리소스 | 소유 관계가 분명할 때만, **2단계까지** | `/lectures/{lectureId}/sessions` |
| 상태 전이 동작 | 명사 + 동사 하위 경로, `POST` | `POST /bills/{billId}/send`, `POST /academy-members/{memberId}/approve` |
| 경로 변수 | camelCase + `Id` | `{lectureId}` |
| JSON 필드·쿼리 파라미터 | camelCase (DB snake_case는 서버가 변환) | `teacherMemberId`, `?status=ACTIVE&sort=-createdAt` |
| ENUM 값 | DB·shared 상수와 같은 대문자 문자열 | `"ACTIVE"`, `"CHIEF"` |
| 내 것 | `/me/...` (현재 사용자 기준, 학원 무관 또는 활성 학원 기준을 명세에 명시) | `GET /me`, `GET /me/notifications` |

### 2.3 메서드 ✅
| 메서드 | 용도 | 성공 코드 |
|---|---|---|
| GET | 조회 (부수효과 없음) | 200 |
| POST | 생성 / 상태 전이 동작 | 생성 201(본문 = 생성된 리소스), 동작 200(본문 = 바뀐 리소스) 또는 204 |
| PATCH | 부분 수정. **빠진 필드 = 그대로, `null` = 비움** | 200 (바뀐 리소스) |
| PUT | 전체 교체(설정 묶음, 목록 통째 교체 등 명세에 명시한 경우만) | 200 |
| DELETE | 삭제 | 204 |

### 2.4 학원 범위 경로 vs 토큰의 활성 academy_id ☑️Q1
| 구분 | 경로 | 학원 결정 |
|---|---|---|
| 학원 범위 데이터 (강의실·구성원·출석·청구서 …) | `/api/v1/lectures` 처럼 **경로에 academyId 없음** | access 토큰의 `aid` |
| 학원과 무관 (인증·내 계정·서비스 알림) | `/api/v1/auth/*`, `/api/v1/me` | 없음 |
| 운영자 | `/api/v1/admin/academies/{academyId}` 처럼 **경로에 명시** | 경로 (운영자는 학원에 소속되지 않음) |

- 근거: 요구사항 1장 "토큰에 활성 `academy_id`를 담는다"(✅ 확정), 00-layout 2.3 "전환 = 토큰 재발급", frontend-stack 3.1.
- 서버는 토큰의 `aid`를 **믿지 않고 매 요청 DB로 다시 확인**한다(소속 `ACTIVE`, 학원 `APPROVED`, 역할). 토큰 발급 후 퇴원·정지·역할 변경이 생겨도 다음 요청부터 막힌다.
- 여러 탭 문제와 대책: 탭마다 access 토큰(메모리)이 따로 있어 탭 A=학원1, 탭 B=학원2가 가능하다. 그런데 refresh 쿠키는 공유되므로 재발급 때 서버가 "마지막으로 전환한 학원"을 넣으면 탭 A가 **조용히 학원2로 바뀌는** 사고가 난다. → **재발급 요청에 클라이언트가 현재 쓰는 `academyId`를 함께 보내고**, 서버는 그 소속을 다시 검증해 같은 학원으로 발급한다(7.4). 새로고침 직후처럼 클라이언트가 모를 때만 서버 기본값.
- 검토 후 채택하지 않은 안(Q1 B안): 경로에 `/academies/{academyId}/...`를 넣고 토큰에는 사용자·세션만. 여러 탭·캐시 키가 자연스럽지만 승인된 요구사항·화면 설계(전환 = 토큰 재발급)를 바꿔야 한다. → **A(현행 유지 + 재발급에 academyId)로 결정**.

---

## 3. 요청 형식 ✅

- 본문은 `application/json`(UTF-8). 파일 업로드는 해당 기능 명세에서 `multipart/form-data`로 따로 정한다. JSON 본문 최대 크기는 Express 기본(100kb) 유지.
- 상태를 바꾸는 요청에 본문이 없어도 된다(빈 본문 허용).
- **ID**: 숫자(JSON number). BIGINT지만 2^53 미만이 보장되는 AUTO_INCREMENT라 안전(`_columns.ts` `mode: 'number'`). 경로 변수는 shared `IdParamSchema`(`positiveIntParam`)로 검증.
- **정수 쿼리·경로 변수**(ID, `page`, `size` 등, 사용자 결정 D-1 2026-12-02): 문자열은 **십진수 숫자열만** `^[1-9][0-9]*$`(0·선행 0·부호·공백·16진수·지수·소수점 거부), number 타입이면 양의 안전 정수만, boolean·배열·객체·null은 거부 → 400. 칸마다 `fieldErrors` 1개. 빈 문자열·null은 검증 파이프가 원본 값을 보고 `REQUIRED`로 판정(5.4). 공용 헬퍼 `positiveIntParam({ message, max? })`.
- **금액**: 원 단위 정수(JSON number). 소수 없음. 결제 금액은 **서버가 계산**하고 클라이언트 값은 대조에만 쓴다.
- **불리언**: JSON `true`/`false`. 쿼리에서는 `true`/`false` 문자열만 허용.
- **문자열**: 앞뒤 공백 제거(trim)는 스키마에서 필드별로 명시(아이디·이름·이메일은 trim, 비밀번호는 trim 안 함).
- 알 수 없는 본문 필드는 **버린다**(Zod 객체 기본 동작 strip). 오류로 만들지 않는다.

## 4. 응답 형식 — 성공 ☑️Q4

- **envelope 없음.** 단건은 리소스 객체 그대로, 목록은 아래 형태.
  ```jsonc
  // 단건
  { "id": 31, "name": "중2 수학 A반", "status": "ACTIVE", "teacherMemberId": 45, "createdAt": "2026-12-01T09:30:00.000Z" }

  // 오프셋 목록 (9장)
  { "items": [ ... ], "page": { "page": 1, "size": 20, "totalItems": 87, "totalPages": 5 } }

  // 커서 목록 (9장)
  { "items": [ ... ], "nextCursor": "eyJpZCI6MTIzfQ" }   // 끝이면 null

  // 페이지네이션 없는 작은 목록 (명세에 "전체 반환" 명시)
  { "items": [ ... ] }
  ```
- 목록을 배열로 바로 돌려주지 않는다(나중에 `page` 등을 붙일 수 있게 항상 객체).
- **필드는 생략하지 않는다**: 값이 없으면 `null`. (TS 타입이 `T | null`로 일관)
- **파생 값은 서버가 계산해 내려준다**: 예) 청구서 "미납"(design-system 6.4 — 0-3 확정 위임) → `bill.isOverdue: boolean` = `status === 'SENT'` 이고 `dueDate < 오늘(KST)`. 프론트는 다시 계산하지 않는다. 담당 강사 퇴사로 인한 "담당 없음"(00-layout 2.2 규칙 10)도 같은 방식(Phase 2-1 명세).
- 화면 문구(상태 라벨)는 내려주지 않는다. 값(ENUM)만 준다(12.3).
- 응답 헤더: `X-Request-Id`(15장), `/api` 전체에 `Cache-Control: no-store`(개인정보 응답이 브라우저·프록시 캐시에 남지 않게).

---

## 5. 응답 형식 — 에러 ☑️Q5·Q6

### 5.1 본문
```jsonc
{
  "status": 400,
  "code": "VALIDATION_FAILED",
  "message": "입력 내용을 확인해 주세요.",
  "requestId": "0193a6f2-8c1e-7b3a-9d41-5f2e8a7c1b20",
  "fieldErrors": [
    { "field": "birthDate", "code": "INVALID_FORMAT", "message": "생년월일을 8자리 숫자로 입력해 주세요 (예: 20120315)" },
    { "field": "children.1.name", "code": "REQUIRED", "message": "이름을 입력해 주세요" }
  ]
}
```
| 필드 | 규칙 |
|---|---|
| `status` | HTTP 상태 코드와 같은 값(로그·복사 편의) |
| `code` | **화면 분기·처리의 유일한 기준.** UPPER_SNAKE, `@academy/shared`의 `ErrorCode` 상수에 등록된 값만 |
| `message` | 한국어 해요체 **기본 문구**(design-system 9.3). 프론트는 `code`별 문구가 있으면 그것을, 없으면 이 값을 보여준다. 기술 용어·SQL·스택·입력값을 절대 넣지 않는다 |
| `requestId` | 15장. 모든 에러에 포함 |
| `fieldErrors` | 입력 칸에 붙일 에러가 있을 때만. `field`는 요청 본문 기준 **점 경로**(배열은 인덱스). `code`는 5.4 필드 코드. 경로 변수·단일 쿼리 키는 그 이름. **본문이 없거나 객체가 아닐 때, 객체 전체에 걸린 검사(refine)일 때는 `field: ''`** — 프론트는 특정 칸이 아니라 **폼 상단 배너**로 표시한다(사용자 승인 2026-12-02). 한 칸에 1개, 최대 50개 |
| (추가 정보) | 필요한 기능만 `details` 객체를 명세에 정의(예: 재시도 가능 시각). 기본은 없음 |

- 비교: RFC 9457 Problem Details(`type`·`title`·`detail`·`instance` + 확장 필드)도 검토했다. 표준이지만 `type` URI를 실제로 운용할 계획이 없고, 프론트가 쓰는 건 `code`·`fieldErrors`·`requestId`뿐이라 더 단순한 평면 형식으로 결정했다(Q5).

### 5.2 HTTP 상태 코드 매핑 ✅
| 상태 | 언제 | 대표 code | 프론트 처리 (00-layout 4장) |
|---|---|---|---|
| 400 | 형식·검증 실패, JSON 파싱 실패 | `VALIDATION_FAILED`, `BAD_REQUEST` | 칸 아래 인라인(7.2) / 폼 상단 배너 |
| 401 | 인증 없음·만료·무효·세션 폐기, 로그인 실패 | `AUTH_*` (5.3) | `/auth/*` 외 요청: 재발급 1회 → 원요청 1회 재시도 → 재발급도 401이면 **L-S8** |
| 403 | 역할상 접근 불가 | `FORBIDDEN` | **L-S4** |
| 403 | 학원·소속·계정 상태로 막힘 | `ACADEMY_*`, `MEMBERSHIP_*`, `CONSENT_PENDING` (5.3) | 세션 상태 재조회(7.6) → **전체 화면 L-S5·L-S6·L-S9** |
| 403 | 같은 학원 안의 리소스 권한(예: 담당이 아닌 강의실) | 기능별 code (예: `LECTURE_NOT_ASSIGNED`, 2-1에서 정의) | 기능 명세의 화면 |
| 404 | 없는 리소스, **다른 학원의 리소스**, 없는 경로 | `NOT_FOUND` | **L-S3b** (페이지 로드) / 토스트·배너 (동작) |
| 409 | 현재 상태와 충돌: 중복, 이미 처리됨, 허용되지 않는 상태 전이, 업무 규칙 위반(예: 학부모 2명 초과) | 기능별 code (`LOGIN_ID_TAKEN`, `STATE_CONFLICT` …) | 명세별. 필드 문제면 `fieldErrors` 포함 → 칸 아래 |
| 413 | 업로드·본문 크기 초과 | `PAYLOAD_TOO_LARGE` | 폼 에러 |
| 429 | 요청 제한 | `RATE_LIMITED` (+ `Retry-After` 헤더, 초) | 폼 에러 "잠시 후 다시 시도해 주세요" |
| 500 | 처리하지 못한 서버 오류 | `INTERNAL_ERROR` | **L-S3a** / 동작 실패 배너 |
| 502 | 외부 서비스 실패(AI·토스·Expo Push 응답 오류) | `UPSTREAM_ERROR` | L-S3a 문구 |
| 503 | DB 연결 불가·점검, **DB 쿼리 시간 초과(10초)**·잠금 대기 초과 (5.5) | `SERVICE_UNAVAILABLE` | L-S3a |

- **다른 학원 리소스는 403이 아니라 404**: 존재 여부를 알려주지 않는다(ID 추측 방지). 같은 학원 안에서 권한만 없는 경우에만 403.
- 422는 쓰지 않는다(400 = 형식, 409 = 상태·규칙으로 충분).
- Nest가 직접 던지는 예외(라우트 없음 404, CSRF 거부 403 등)도 전역 예외 필터가 이 형식으로 바꾼다. CSRF 거부는 `FORBIDDEN`과 구분해 `CSRF_REJECTED`로 바꾼다(2026-12-02 0-5 계획 Q4 결정). Nest 12.6.3은 전용 예외 클래스 없이 `ForbiddenException` + 고정 메시지 2종으로 거부하므로 메시지로 판별하고, 문구가 바뀌면 실패하는 테스트로 고정한다(0-5 B4).

### 5.3 공통 에러 코드 ✅
기능별 코드는 각 명세에서 추가하고 `ErrorCode`에 등록한다. 공통 코드는 아래로 고정한다.

| code | 상태 | 뜻 | 기본 message |
|---|---|---|---|
| `VALIDATION_FAILED` | 400 | 스키마 검증 실패 (`fieldErrors` 포함) | 입력 내용을 확인해 주세요. |
| `BAD_REQUEST` | 400 | JSON 파싱 실패 등 | 요청을 처리하지 못했어요. 다시 시도해 주세요. |
| `AUTH_REQUIRED` | 401 | access 토큰 없음 | 로그인이 필요해요. |
| `AUTH_TOKEN_EXPIRED` | 401 | access 토큰 만료 | 로그인이 만료됐어요. 다시 로그인해 주세요. |
| `AUTH_TOKEN_INVALID` | 401 | 서명·형식 오류 | 로그인이 만료됐어요. 다시 로그인해 주세요. |
| `AUTH_SESSION_REVOKED` | 401 | 로그아웃·비밀번호 변경·재사용 탐지 등으로 세션 폐기 | 로그인이 만료됐어요. 다시 로그인해 주세요. |
| `AUTH_INVALID_CREDENTIALS` | 401 | 로그인 실패 (아이디·비밀번호 중 무엇이 틀렸는지 구분하지 않음, 탈퇴 계정 포함) | 아이디 또는 비밀번호가 맞지 않아요. 다시 확인해 주세요. |
| `AUTH_REFRESH_INVALID` | 401 | refresh 없음·모름·만료 | 로그인이 만료됐어요. 다시 로그인해 주세요. |
| `AUTH_REFRESH_REUSED` | 401 | 이미 쓴 refresh 재사용(유예 시간 밖) → 세션 전체 폐기 | 로그인이 만료됐어요. 다시 로그인해 주세요. |
| `AUTH_REFRESH_CONCURRENT` | 409 | 유예 시간 안의 동시 재발급(7.4) — 프론트는 잠깐 뒤 재발급 1회 재시도 | 잠시 후 다시 시도해 주세요. (화면에 표시하지 않음 — designer 01-auth 7.1 확정) |
| `FORBIDDEN` | 403 | 역할상 권한 없음 → L-S4 | 이 화면을 볼 수 있는 권한이 없어요. |
| `CSRF_REJECTED` | 403 | 다른 출처의 상태 변경 요청 거부(7.7, Nest 내장 CSRF 보호) → 동작 실패 배너(전체 화면 아님). 2026-12-02 추가(0-5 계획 Q4) | 요청을 처리하지 못했어요. 페이지를 새로고침한 뒤 다시 시도해 주세요. |
| `ACADEMY_NOT_SELECTED` | 403 | 토큰에 활성 학원 없음 | 이용할 학원을 선택해 주세요. |
| `ACADEMY_PENDING` | 403 | 학원 승인 대기 → L-S5a | 학원 등록을 검토하고 있어요. |
| `ACADEMY_REJECTED` | 403 | 학원 반려 → L-S6a | 학원 등록이 반려됐어요. |
| `ACADEMY_SUSPENDED` | 403 | 학원 정지 → L-S6c | 이용이 정지된 학원이에요. |
| `MEMBERSHIP_PENDING` | 403 | 소속 승인 대기(강사) → L-S5b | 원장님의 승인을 기다리고 있어요. |
| `MEMBERSHIP_REJECTED` | 403 | 소속 반려 → L-S6b | 가입 신청이 반려됐어요. |
| `MEMBERSHIP_INACTIVE` | 403 | 소속이 없거나 `LEFT`, 또는 이 제품(7.3 `product`)의 역할이 아님 → L-S6d | 이 학원을 더 이상 이용할 수 없어요. |
| `CONSENT_PENDING` | 403 | `user.status = PENDING_CONSENT` → L-S5c | 보호자 동의를 기다리고 있어요. |
| `NOT_FOUND` | 404 | | 찾을 수 없는 항목이에요. |
| `ACADEMY_NOT_SELECTABLE` | 409 | 학원 전환 대상이 목록에 있지만 선택할 수 없음(`selectable = false` — 7.5). 2026-12-03 추가(01-auth 3.3) | 지금은 이 학원으로 전환할 수 없어요. |
| `STATE_CONFLICT` | 409 | 일반 상태 충돌(기능 코드가 따로 없을 때) | 이미 처리되었거나 상태가 바뀌었어요. 새로고침 후 다시 시도해 주세요. |
| `IDEMPOTENCY_KEY_REUSED` | 409 | 13장 | 이미 처리된 요청이 있어요. 새로고침해서 결과를 확인한 뒤 다시 시도해 주세요. |
| `IDEMPOTENCY_IN_PROGRESS` | 409 | 13장 | 요청을 처리하고 있어요. 잠시 뒤 새로고침해서 결과를 확인해 주세요. |
| `PAYLOAD_TOO_LARGE` | 413 | | 파일이 너무 커요. |
| `RATE_LIMITED` | 429 | | 요청이 많아 잠시 막혔어요. 잠시 후 다시 시도해 주세요. |
| `INTERNAL_ERROR` | 500 | | 일시적인 문제로 처리하지 못했어요. 잠시 후 다시 시도해 주세요. |
| `UPSTREAM_ERROR` | 502 | | 일시적인 문제로 처리하지 못했어요. 잠시 후 다시 시도해 주세요. |
| `SERVICE_UNAVAILABLE` | 503 | | 일시적인 문제로 처리하지 못했어요. 잠시 후 다시 시도해 주세요. |

- 401 코드를 나눈 이유: 프론트 동작은 같지만(재발급 시도), 로그·지원 문의·tester 시나리오에서 원인을 구분하기 위해서다. 레거시처럼 만료를 403으로 판단하지 않는다(frontend-stack 3.4).
- 학원 상태 403 코드가 여러 개 겹칠 때 우선순위: `CONSENT_PENDING` → `ACADEMY_NOT_SELECTED` → `MEMBERSHIP_INACTIVE` → `ACADEMY_SUSPENDED` → `ACADEMY_REJECTED` → `ACADEMY_PENDING` → `MEMBERSHIP_REJECTED` → `MEMBERSHIP_PENDING` → (역할) `FORBIDDEN`. 세션 상태(7.6)의 `state`도 같은 순서로 계산한다. 단 `product = WEB`이면 `CONSENT_PENDING` 판정을 건너뛴다(7.6).

### 5.4 필드 에러 코드 (`fieldErrors[].code`) ✅
| code | Zod 4 issue에서 변환 | 예 |
|---|---|---|
| `REQUIRED` | `invalid_type`이고 입력이 `undefined`/`null`/빈 문자열 | 필수 누락 |
| `INVALID_TYPE` | 그 밖의 `invalid_type` | 숫자 자리에 문자 |
| `INVALID_FORMAT` | `invalid_format`, `invalid_value`(enum), `custom`(형식 검사) | 이메일·휴대폰·날짜 |
| `TOO_SHORT` / `TOO_LONG` | `too_small` / `too_big` (문자열·배열) | |
| `OUT_OF_RANGE` | `too_small` / `too_big` (숫자·날짜) | |
| `DUPLICATE` | (서버 업무 검증) | 이미 사용 중인 아이디 |
| `INVALID` | 그 밖 | |

- **공백만 있는 문자열도 빈 문자열로 본다**: 필수 칸이면 `REQUIRED`, 선택 칸이면 `INVALID_FORMAT`(trim하는 칸은 trim 뒤 `too_small`이 나도 `TOO_SHORT`가 아님 — 사용자 결정 2026-12-03, 1-1 QA Y-1).
- 변환은 api의 `exceptionFactory`(11.3) 한 곳에서 한다. Zod issue 코드 이름은 🔎 구현 때 Zod 4.6 타입으로 다시 확인.
- 스키마가 문구를 지정하지 않은 issue는 Zod **한국어 기본 문구**(`z.config(z.locales.ko())`, api `configureApp`에서 호출 — shared는 호출하지 않음)로 나간다. 기본 문구에는 입력값이 들어가지 않는다(사용자 승인 2026-12-02).

### 5.5 DB 오류 → 응답 · 쿼리 시간 제한 (사용자 승인 2026-12-02, 0-5 B3)
| DB 상황 | 응답 |
|---|---|
| 연결 불가(접속 거부·시간 초과·끊김, 연결 수 초과 1040·1203, 서버 종료 1053·연결 끊김 1927, 풀 대기열 초과·풀 종료) | 503 `SERVICE_UNAVAILABLE` |
| **쿼리 시간 초과** errno 1969(`max_statement_time` 10초) · **잠금 대기 초과** errno 1205 | 503 `SERVICE_UNAVAILABLE` |
| 서비스가 처리하지 않은 그 밖 DB 오류(1062 중복 등) | 500 `INTERNAL_ERROR` |

- **쿼리 시간 제한**: 앱 연결마다 `SET … max_statement_time = 10`(초). MariaDB에서는 SELECT만이 아니라 **모든 문장**(INSERT·UPDATE·DELETE·DDL, 행·메타데이터 잠금 대기 포함)에 적용되고, **저장 프로시저 안의 문장만 제외**된다. 트랜잭션은 시간을 넘긴 그 문장만 실패한다(앱은 롤백). (MySQL의 `max_execution_time`이 SELECT 전용)
- **적용 범위는 앱 풀 연결만**: 세션 변수라 마이그레이션(drizzle-kit)·테스트 준비·DBA 수동 작업 연결에는 적용되지 않는다. 한 문장만 더 오래 걸려야 하면 `SET STATEMENT max_statement_time = N FOR <문장>`.
- 로그에는 errno·code·sqlState만 남긴다(15.3).

---

## 6. 프론트 화면 분기 요약 (frontend 전달용) ✅

| 응답 | 프론트 동작 |
|---|---|
| 401 (`/auth/login`·`/auth/refresh`·`/auth/logout` 제외) | 재발급 단일화(동시 401 여러 개여도 재발급 1번) → 성공하면 원요청 **1회만** 재시도 → 재발급 401이면 메모리 토큰 삭제 + 로그인 화면 + L-S8 배너 |
| 409 `AUTH_REFRESH_CONCURRENT` (재발급 응답) | 300ms 정도 뒤 재발급 1회 재시도(다른 탭이 이미 회전시킨 경우). 셸(`BODY`)은 재시도 전에 `secureStore`에서 토큰을 다시 읽는다. 재시도도 409면 로그아웃시키지 않고 원요청 실패 표시 |
| 재발급 200의 `activeAcademyId` ≠ 보낸 `academyId` | 세션 재조회 → `state`에 맞는 화면(토스트·배너 없음) |
| 403 `FORBIDDEN` | L-S4 |
| 403 `ACADEMY_*`·`MEMBERSHIP_*`·`CONSENT_PENDING` | 세션 쿼리 무효화 → `GET /auth/session` 재조회 → `state`에 맞는 전체 화면 |
| 409 `ACADEMY_NOT_SELECTABLE`·404 (학원 전환) | 전환 목록 안 에러 + 목록 다시 불러옴(01-auth 3.3) |
| 404 | 페이지 로드면 L-S3b |
| 5xx·시간 초과 | L-S3a (4xx는 자동 재시도 안 함, 5xx GET만 1회 — frontend-stack 3.3) |
| 네트워크 오류 | L-S7 |

---

## 7. 인증 · 세션

> 엔드포인트 이름과 계약은 여기서 정하고, 필드 세부는 `docs/backend/api/01-auth.md`(승인 2026-12-03)가 정한다. 비밀번호 변경·재설정·이메일 인증은 1-6.

### 7.1 토큰 종류 ☑️Q2
| | access 토큰 | refresh 토큰 |
|---|---|---|
| 형태 | JWT (HS256, 비밀키 환경변수) | **불투명 랜덤 문자열**(256비트, base64url). DB에는 **SHA-256 해시만** 저장 |
| 수명 | **15분** | 웹 **7일**, 앱 **60일** — 사용할 때마다 새로 발급되어 연장(슬라이딩) |
| 전달 | `Authorization: Bearer <token>` 헤더만. 쿠키로 보내지 않음 | 웹: httpOnly 쿠키 / 앱: 요청 본문 (7.2) |
| 클라이언트 보관 | 메모리(HTTP 래퍼 모듈 안) | 웹: 브라우저 쿠키 저장소(JS 접근 불가) / 앱: 셸 `secureStore` |
| 폐기 | 만료까지 유효하지만 **매 요청 서버가 세션 폐기 여부를 DB로 확인**(아래 `sid`)하므로 로그아웃·비밀번호 변경 즉시 무효 | 회전(1회용) + 재사용 탐지 |

- access 15분 근거: 레거시 1시간보다 짧게 해 탈취 시 피해 시간을 줄인다. 매 요청 DB 확인을 하므로 수명보다 "즉시 폐기"가 실제 방어선이고, 재발급 비용(쿼리 2~3개)은 100명 이하 학원 규모에서 무시할 수준.
- refresh 앱 60일 근거: 학부모는 월 1회(청구서) 정도만 앱을 열 수 있어 7일이면 매번 다시 로그인해야 한다.
  - 메모: 수명이 길어 기기 분실 시 위험이 커지므로 **다른 기기 로그아웃(내 로그인 세션 목록·개별 폐기) 기능은 이후 검토**한다(세션 테이블 `auth_session`이 있어 나중에 추가 가능). 지금은 비밀번호 변경·재설정 시 전체 세션 폐기로 대응.

**access 토큰 payload** ✅
```jsonc
{
  "sub": "12",          // user.id (JWT 규약상 문자열)
  "sid": "8410",        // 로그인 세션 id (refresh family) — 폐기 여부 확인용
  "aid": 3,             // 활성 academy_id, 없으면 null (운영자·소속 없음)
  "typ": "access",
  "iss": "academy-diary", "aud": "academy-diary-api",
  "iat": 1764581400, "exp": 1764582300
}
```
- **역할(`role`)·이름 등은 넣지 않는다.** 역할은 매 요청 `academy_member`에서 다시 읽는다(토큰 안 역할이 오래돼 틀리는 문제 방지). 
- 클라이언트는 토큰을 **해석(decode)하지 않는다.** 활성 학원·역할·상태는 `GET /auth/session` 응답에서 얻는다(frontend-stack 4.1 "토큰/서버 응답에서 파생"과 일치 — 서버 응답 쪽으로 한정).

### 7.2 토큰 저장 위치 ☑️Q3
| 실행 환경 | `refreshTransport` | refresh 전달 | access |
|---|---|---|---|
| 웹(`apps/web`) | `COOKIE` | 응답 `Set-Cookie`, 이후 브라우저가 자동 전송 | 응답 본문 → 메모리 |
| 모바일 웹 — 셸 안(`isInShell()` true) | `BODY` | 응답 본문 `refreshToken` → 즉시 브리지 `secureStore.set`(키 예: `auth.refreshToken`) → 재발급 때 본문으로 보냄 | 응답 본문 → 메모리 |
| 모바일 웹 — 셸 밖(개발용 브라우저) | `COOKIE` | 웹과 같음 | 메모리 |

**refresh 쿠키 속성** ✅
| 속성 | 값 | 이유 |
|---|---|---|
| 이름 | `ad_rt` | 실서버 이전 시 `__Host-`/`__Secure-` 접두사 적용 검토(`__Host-`는 `Path=/`가 필요해 아래 경로 제한과 충돌) |
| `HttpOnly` | 켬 | JS(XSS)에서 읽지 못하게 |
| `Secure` | 켬 (개발 예외: `AUTH_COOKIE_SECURE=false`) | Chrome·Firefox는 `http://localhost`를 보안 출처로 보아 Secure 쿠키를 받는다. Safari 동작 🔎 확인 필요 → 안 되면 개발에서만 끔 |
| `SameSite` | `Strict` | 다른 사이트에서 시작된 요청에는 쿠키가 아예 안 붙는다. 개발 `localhost:5173` → `localhost:3000`은 **같은 사이트**(포트 무관)라 전송됨 |
| `Path` | `/api/v1/auth` | 재발급·로그아웃 요청에만 붙음(다른 API 요청에 쿠키가 실리지 않음) |
| `Max-Age` | refresh 수명(초 — Nest `setCookie`는 초 단위) | |

- 웹과 API가 실서버에서 **서로 다른 사이트**(등록 도메인이 다름)가 되면 SameSite=Strict 쿠키가 안 붙는다 → 실서버 이전 시 같은 사이트(예: `app.` / `api.` 하위 도메인)나 같은 출처 프록시로 배치해야 한다(배포 결정 때 확인).
- 셸 `BODY` 방식의 위험: refresh가 응답을 받아 `secureStore`에 저장하기까지 잠깐 JS 메모리에 있다(XSS 시 노출 가능). 대안인 "웹뷰 쿠키"는 실기기 개발(`http://<LAN IP>`)에서 Secure 쿠키가 저장되지 않고, iOS WKWebView 쿠키 지속성이 불안정해 채택하지 않았다(frontend-stack 3.4 권장과 같음).
- 앱이 새 refresh를 받고 저장하기 전에 종료되면 다음 실행 때 옛 토큰 → 재사용 탐지 → 다시 로그인. 드물고 안전한 쪽으로 실패하므로 허용.

### 7.3 엔드포인트 개요 (세부는 1-1) ✅
| 메서드·경로 | 인증 | 요청 | 응답 |
|---|---|---|---|
| `POST /api/v1/auth/login` | 공개 | `{ loginId, password, product: 'WEB' \| 'MOBILE', refreshTransport: 'COOKIE' \| 'BODY' }` | 200 `{ accessToken, accessTokenExpiresAt, refreshTransport, refreshToken, refreshTokenExpiresAt, session }` (+ COOKIE면 `Set-Cookie`) |
| `POST /api/v1/auth/refresh` | refresh(공개 경로) | `{ refreshToken? (BODY), academyId? }` | 200 `{ accessToken, accessTokenExpiresAt, refreshTransport, refreshToken, refreshTokenExpiresAt, activeAcademyId }` (`session` 없음) + 새 refresh |
| `POST /api/v1/auth/switch-academy` | access | `{ academyId }` | 200 `{ accessToken, accessTokenExpiresAt, session }` |
| `GET /api/v1/auth/session` | access | — | 200 세션 상태(7.6) |
| `POST /api/v1/auth/logout` | 공개(`@Public`) — access **또는** refresh로 세션을 찾음 | `{ refreshToken? (BODY) }` | 204 (+ 쿠키 삭제). 이미 폐기·없음이어도 204(멱등) |

- `product`: 기본 학원 선택과 전환 가능 소속을 정한다. `WEB` = `CHIEF`·`TEACHER` 소속만(00-layout 2.3 Q-W4), `MOBILE` = `PARENT`·`STUDENT`만. 세션에 저장되어 재발급·전환에도 유지.
- `refreshTransport`: 위 7.2. 세션에 저장하고, 재발급 때 다른 방식으로 온 토큰은 거부(`AUTH_REFRESH_INVALID`).
- 로그인 응답에 `session`을 함께 넣어 첫 화면까지 왕복 1번을 줄인다.
- `refreshToken`·`refreshTokenExpiresAt`은 `BODY`일 때만 값이 있고 `COOKIE`일 때는 **`null`**(4장 "필드 생략 안 함" 그대로, 예외 없음). 응답 스키마는 `refreshTransport` 판별 유니온(`COOKIE` → `z.null()`)이라 실수로 COOKIE 응답에 토큰을 넣으면 직렬화 단계에서 500이 나고 본문에 실리지 않는다(01-auth 3.1, 2026-12-03).
- 재발급 응답 `activeAcademyId` = 새 access의 `aid`(null 가능). 보낸 `academyId`와 다르면 서버가 기본 학원으로 발급한 것이다(6장).
- 로그아웃은 access가 만료돼도 할 수 있게 `@Public`이다. 대상 세션은 ① 본문 `refreshToken` → ② 쿠키 `ad_rt` → ③ Bearer의 `sid`(서명·`iss`·`aud`·`typ` 확인, 만료 허용) 순서로 처음 찾은 것. 로그인할 때 요청에 `ad_rt` 쿠키가 있으면 그 세션을 먼저 폐기한다(한 브라우저에 버려진 세션이 남지 않게). 세부는 01-auth 3.1·3.5.

### 7.4 재발급 — 회전·재사용 탐지 ✅
1. refresh 토큰은 **1회용**. 재발급하면 옛 토큰에 `used_at`을 기록하고 같은 세션(family)에 새 토큰을 발급한다.
2. 이미 쓴 토큰이 다시 오면:
   - 사용 후 **10초 이내**이고 세션이 살아 있으면 → 409 `AUTH_REFRESH_CONCURRENT`(폐기하지 않음). 여러 탭·동시 요청이 같은 쿠키로 거의 동시에 재발급할 때 정상 사용자를 로그아웃시키지 않기 위한 유예. 브라우저 쿠키는 먼저 끝난 응답으로 이미 바뀌어 있으므로 재시도하면 성공한다.
   - 그 밖 → **세션 전체 폐기** + 401 `AUTH_REFRESH_REUSED`(탈취 의심).
   - 이미 폐기된 세션의 refresh → 401 `AUTH_SESSION_REVOKED`. 세션의 `refreshTransport`와 다른 방식으로 온 토큰 → 401 `AUTH_REFRESH_INVALID`(토큰을 사용 처리하지 않음). 재발급 401(`AUTH_REFRESH_INVALID`·`AUTH_REFRESH_REUSED`·`AUTH_SESSION_REVOKED`)이면 서버가 refresh 쿠키를 삭제한다(01-auth 3.2).
3. 재발급 요청의 `academyId`에 이 `product` 역할의 소속 행이 있으면 **상태와 무관하게**(`LEFT`·`REJECTED` 포함) 그 학원으로 발급한다 — 보던 상태 화면(L-S6b·L-S6d 등)이 15분마다 조용히 바뀌지 않게. 없거나 소속 행이 없으면 기본 학원 규칙(7.5)으로 발급한다. 이때 세션의 "마지막 활성 학원"은 바꾸지 않는다(전환 API만 바꿈).
4. 비밀번호 변경·재설정, 원장의 비밀번호 초기화, 탈퇴 시 그 사용자의 **모든 세션 폐기**.
5. 프론트 권장(frontend 전달): 탭 사이 재발급 직렬화에 Web Locks API(`navigator.locks.request('auth-refresh', …)`)를 쓰면 409가 거의 생기지 않는다. 🔎 웹뷰(WKWebView·Android WebView) 지원 여부는 frontend가 0-5에서 확인.

### 7.5 기본 활성 학원 선택 (로그인·재발급 시 `academyId`가 없을 때) ✅
1. 사용자의 "마지막 활성 학원"(전환할 때 기록, DBA 요청 17.2)이 이 `product`의 역할이고 `LEFT`·`REJECTED`가 아니면 그 학원.
2. 아니면 이 `product` 역할 소속 중 **바로 쓸 수 있는 것**(소속 `ACTIVE` + 학원 `APPROVED`) 가운데 가장 먼저 합류한 것.
3. 없으면 상태 화면을 보여줄 소속(학원 `PENDING`·`REJECTED`·`SUSPENDED` 또는 소속 `PENDING`·`REJECTED`) 중 가장 최근 것 — 원장 승인 대기(L-S5a)·강사 반려(L-S6b) 화면을 보여주기 위해.
4. 없으면 `aid = null` → 세션 `state = NO_ACADEMY`(L-S9). 운영자(`ADMIN`)는 프론트가 운영자 영역으로 보낸다.

- 소속 구분 (2026-12-03 확정, 01-auth 2.6):
  | 구분 | 조건 |
  |---|---|
  | 재발급 때 유지 | 요청 `academyId`에 이 `product` 역할의 소속 행이 있음(상태 무관) |
  | 목록 표시(세션 `memberships`) | 이 `product` 역할 ∧ 소속 `LEFT`·`REJECTED` 아님 (두 제품 모두) |
  | 선택 가능(`selectable`) | 목록 표시 ∧ 소속 `ACTIVE` ∧ (학원 `APPROVED` ∨ 역할 `CHIEF` ∧ 학원 `PENDING`·`REJECTED`) — 원장 본인의 대기·반려 학원은 배지를 달고 들어가 상태 화면을 본다 |
- 전환(`switch-academy`)은 **`selectable = true`만 허용**하고 서버도 막는다: 목록 밖(소속 없음·다른 제품 역할·`LEFT`·`REJECTED`) → 404 `NOT_FOUND`, 목록에 있지만 선택 불가(정지 학원, 강사 소속 승인 대기 등) → 409 `ACADEMY_NOT_SELECTABLE`. 화면은 `selectable`만 보고 누를 수 있는지 정한다.

### 7.6 세션 상태 — 전체 화면 분기의 단일 기준 ✅
`GET /api/v1/auth/session` (로그인·전환 응답의 `session`도 같은 형태)
```jsonc
{
  "user": { "id": 12, "loginId": "daon_chief", "name": "김다온", "status": "ACTIVE", "systemRole": "USER" },   // passwordMustChange는 1-6에서 추가
  "product": "WEB",
  "state": "ACADEMY_PENDING",
  "activeAcademy": {
    "academyId": 3, "academyName": "다온수학학원", "academyStatus": "PENDING",
    "memberId": 45, "role": "CHIEF", "memberStatus": "ACTIVE",
    "rejectReason": null,
    "appliedAt": "2026-12-01T09:30:00.000Z", "reappliedAt": null,
    "approvalAckRequired": false
  },
  "memberships": [
    { "academyId": 3, "academyName": "다온수학학원", "academyStatus": "PENDING", "memberId": 45, "role": "CHIEF", "memberStatus": "ACTIVE", "selectable": true }
  ]
}
```
| `state` | 조건 (5.3 우선순위 순) | 화면 |
|---|---|---|
| `CONSENT_PENDING` | `user.status = PENDING_CONSENT` — **`product = WEB`이면 건너뜀**(웹에는 학생 소속이 없으므로 `NO_ACADEMY`로) | L-S5c |
| `NO_ACADEMY` | `aid = null` | L-S9 (운영자는 운영자 영역) |
| `MEMBERSHIP_INACTIVE` | `aid`의 소속이 `LEFT` / 없음 / 이 제품의 역할이 아님 (2026-12-03 추가) | L-S6d. 다른 학원으로 자동 이동하지 않는다 |
| `ACADEMY_SUSPENDED` | 학원 `SUSPENDED` | L-S6c |
| `ACADEMY_REJECTED` | 학원 `REJECTED` | L-S6a |
| `ACADEMY_PENDING` | 학원 `PENDING` | L-S5a |
| `MEMBERSHIP_REJECTED` | 소속 `REJECTED` | L-S6b |
| `MEMBERSHIP_PENDING` | 소속 `PENDING` | L-S5b |
| `READY` | 그 밖 | 역할별 첫 화면. `approvalAckRequired = true`면 먼저 **L-S5d**(1회) |

- `memberships`는 이 `product`의 역할 소속만, 두 제품 모두 `LEFT`·`REJECTED` 제외, 항목마다 서버가 계산한 `selectable`(7.5). 페이지 없음. **정렬은 화면이 한다**(서버 순서 보장 안 함). 목록 화면에 상세 정보가 필요해지면 그 기능 설계 때 `GET /me/memberships`를 추가하고 세션 목록은 유지한다.
- `activeAcademy`는 `aid`에 이 제품 역할의 소속 행이 있으면 그 값(`LEFT`·`REJECTED` 포함 — 상태 화면이 학원명을 씀), 없으면 `null`. `rejectReason`·`appliedAt`·`reappliedAt`은 **원장에게만** 값, 그 밖은 `null`. 필드 정의는 01-auth 3.4.
- `approvalAckRequired`는 D-Q3(승인 화면 확인 여부 서버 저장 — dba 설계)에 따른다. 확인 기록 API는 1-3.
- `appliedAt`·`reappliedAt`·`rejectReason`의 출처(재신청 이력)는 D-Q4(dba·backend, 1-3)에 따라 바뀔 수 있다.
- **이 응답은 학원 상태 403을 받지 않는다**(상태 화면을 그리기 위한 API이므로 `PENDING` 등에서도 200).

### 7.7 CSRF ✅
- 위협: refresh 쿠키만 쿠키로 다니므로 CSRF 대상은 `/auth/refresh`·`/auth/logout`뿐이다(다른 API는 Bearer 헤더라 브라우저가 자동으로 붙이지 않음).
- 대책 3겹:
  1. 쿠키 `SameSite=Strict` + `Path=/api/v1/auth`.
  2. **`app.enableCsrfProtection({ trustedOrigins })`**(Nest 12 내장, 1장) — 다른 출처에서 온 변경 요청을 거부. 개발 구성(5173·5174 → 3000)은 **교차 출처(같은 사이트)** 라 `Sec-Fetch-Site: same-site`로 거부되므로 **웹·모바일 웹 출처를 `trustedOrigins`에 넣어야 한다**. 값은 CORS 허용 목록과 같은 환경변수를 쓴다.
  3. 상태를 바꾸는 요청은 `Content-Type: application/json`만 받는다(HTML 폼으로 위조 불가).
- 토스 결제 웹훅 등 외부 서버가 부르는 경로는 `exclude`로 뺀다(Phase 5).
- 별도 CSRF 토큰(이중 제출 쿠키)은 쓰지 않는다 — 위 3겹으로 충분하고 프론트 부담만 늘어난다.

### 7.8 CORS ✅
- `origin`: 환경변수 `CORS_ORIGINS`(쉼표 구분)의 **정확한 출처 목록**. 와일드카드·요청 출처 반사 금지. 기동 시 `AppConfig`(`src/config/app-config.ts`)가 검증·정규화(소문자·기본 포트 생략·중복 제거, http(s)만, 경로·쿼리·#·`@`·포트 0 거부)하고, `configureApp`이 받은 목록을 다시 검증·정규화해 CORS와 CSRF 신뢰 출처(7.7)에 같은 목록을 넘긴다. 비어 있으면 development·test는 `http://localhost:5173`·`http://localhost:5174`, **production은 기동 실패**(0-5 B4).
- `credentials: true`(웹 refresh 쿠키), 허용 헤더 `Authorization, Content-Type, Idempotency-Key`, 노출 헤더 `X-Request-Id, Retry-After`.
- 실기기 개발: 모바일 웹이 `http://<LAN IP>:5174`로 열리므로 그 출처를 `CORS_ORIGINS`에 추가해야 한다(`.env.example` 주석 갱신 — 구현 때).
- 대안(frontend 0-5 판단): Vite 개발 서버 프록시(`/api` → `localhost:3000`)를 쓰면 같은 출처가 되어 CORS·CSRF 신뢰 목록 설정이 필요 없다. 서버 규칙은 어느 쪽이든 동작하게 둔다.

### 7.9 보안 헤더 ✅
- `app.useSecurityHeaders()`(Nest 12 내장, helmet 8 기본값) 사용. API는 HTML을 내보내지 않으므로 기본 CSP 그대로.

### 7.10 구현 라이브러리 ☑️Q12 (2026-12-03 결정)
- **`jose` 6.x 직접 구현**(JWT HS256) + **Node 내장 `crypto.argon2` argon2id**(m=19 MiB, t=2, p=1, PHC 형식으로 `user.password_hash`). `@nestjs/authentication` 0.1.x는 쓰지 않는다 — 동시 재발급 유예 없음·수명 하나뿐·브라우저 서버 세션 쿠키 방식·폐기 확인 없음·로그인 제한 없음(tarball 실측). 근거 `docs/backend/decisions/auth.md`, 01-auth 13.1 Q10·Q12.

---

## 8. 권한 모델 · 가드 개요 ✅

```
요청 → [CSRF·보안 헤더] → [요청 ID] → AuthGuard(전역) → AcademyGuard / AdminGuard(데코레이터 있을 때) → 검증 파이프 → 핸들러 → 서비스(리소스 정책)
```

| 단계 | 하는 일 | 실패 |
|---|---|---|
| `AuthGuard` (전역, `@Public()`이면 건너뜀) | Bearer 검증(`HS256`만·서명·`exp`·`iss`·`aud`·`typ`·클레임 형식) → `sid` 세션 조회: 폐기·**만료**·`user_id ≠ sub`가 아님 → `user.status`가 `WITHDRAWN`이 아님 | 401 `AUTH_*`(만료 `AUTH_TOKEN_EXPIRED`, 그 밖 토큰 오류 `AUTH_TOKEN_INVALID`, 세션 문제 `AUTH_SESSION_REVOKED`) |
| `AcademyGuard` (`@AcademyRoles(...)`) | `aid`로 `academy_member`(user_id, academy_id) + `academy` 한 번에 조회 → 5.3 우선순위대로 상태 확인(다른 제품 역할의 소속 = `MEMBERSHIP_INACTIVE`, 세션 `state` 계산과 같은 함수) → 역할 확인 | 403 상태 코드 / `FORBIDDEN` |
| `AdminGuard` (`@AdminOnly()`) | DB의 `user.system_role = ADMIN` (토큰 값 아님) | 403 `FORBIDDEN` |
| 서비스 리소스 정책 | 리소스가 **같은 학원**인지(아니면 404), 담당 강의실·가족 관계 등 | 404 / 403 기능 코드 |

- 가드가 만든 결과는 요청 컨텍스트로 넘긴다: `@CurrentAuth()` → `{ userId, sessionId, tokenAcademyId, systemRole, … }`(`tokenAcademyId` = 토큰의 `aid`, 소속 확인 전 값), `@AcademyRoles` 경로는 여기에 소속을 확인한 `academyId`·`memberId`·`role`을 더한다. 서비스는 **이 값만** 쓰고 요청 본문·쿼리의 academyId·memberId를 믿지 않는다.
- **원장 ⊃ 강사**: `@AcademyRoles(TEACHER)`는 `CHIEF`도 통과시킨다(역할 포함 관계 표 한 곳에 정의: `CHIEF → {CHIEF, TEACHER}`). 단 이것은 "강사 기능 화면에 들어갈 수 있다"까지만이다. 강의실 단위 권한은 서비스 정책에서:
  - 쓰기(수강생·시간표·출석·퀴즈·성적·강의실 설정): `lecture.teacher_member_id = 내 memberId`만.
  - 읽기: 담당 강사 또는 `CHIEF`(요구사항 1장 "원장은 전체 강의실 조회만").
  - 원장의 다른 강사 강의실 기본 정보 수정·담당 변경: `CHIEF`만(요구사항 5장).
  - 이 정책의 실패 코드(예: `LECTURE_READ_ONLY`, `LECTURE_NOT_ASSIGNED`)는 Phase 2-1 명세에서 정의.
- `@AcademyRoles`의 기본은 "학원 `APPROVED` + 소속 `ACTIVE` + 사용자 `ACTIVE`"(탈퇴는 `AuthGuard` 401). 단 `product = WEB`이면 보호자 동의 대기(`PENDING_CONSENT`)를 보지 않는다(01-auth 2.4 — 웹에는 학생 소속이 없다).
- 상태 화면에서 부르는 API (사용자 결정 2026-12-10, `@AllowAcademyStates` 규칙은 01-auth 4.2):
  - 세션 조회(`GET /auth/session`): 학원 가드 없이 **`AuthGuard`만** — 학원 상태와 무관하게 200(7.6).
  - L-S5d 확인 기록(1-3): 그 학원은 `READY`라 **`@AcademyRoles(CHIEF)`만**.
  - 재신청(1-3): `@AcademyRoles(CHIEF)` + **`@AllowAcademyStates(ACADEMY_REJECTED)`**. `@AllowAcademyStates`는 추가 허용(`READY`도 통과)이므로 서비스가 학원이 반려 상태인지 직접 확인한다(QA A5 I-2).
- 학부모·학생 데이터: 학부모는 같은 `family_id`의 학생만, 학생은 본인만 — 서비스 정책(기능 명세에서 정의).
- 모든 학원 범위 쿼리는 `academy_id = 컨텍스트 academyId` 조건을 포함한다. 테스트 규칙: 엔드포인트마다 **권한 없는 역할 → 403**, **다른 학원 리소스 ID → 404** 단위 테스트 필수.

---

## 9. 페이지네이션 · 정렬 · 필터 ☑️Q9

### 9.1 방식 선택 기준
| 방식 | 쓰는 곳 | 이유 |
|---|---|---|
| **오프셋** (기본) | 웹 표(구성원·청구서·납부 내역 등), 데이터가 자주 끼어들지 않는 목록 | design-system 7.16 "전체 87건 + 페이지 번호 + URL에 페이지" — 전체 건수·임의 페이지 이동이 필요. 100명 이하 학원이라 `COUNT(*)`·OFFSET 비용 문제 없음 |
| **커서** | 시간순으로 계속 쌓이는 목록: 알림, 채팅 메시지, 출석·응시 기록 등 (명세에 명시) | 모바일 무한 스크롤 중 새 항목이 생겨도 중복·누락이 없음 |
| 전체 반환 | 원래 작은 목록(강의실의 시간표, 패키지 목록, 내 소속 학원 등) — 명세에 "최대 N건" 명시 | 단순 |

### 9.2 오프셋
- 쿼리: `page`(1부터, 기본 1), `size`(기본 **20**, 최대 **100**, 범위 밖이면 400). 숫자 형식은 3장 정수 규칙(십진수 숫자열만, D-1).
- 응답: `{ items, page: { page, size, totalItems, totalPages } }`. `page > totalPages`이면 빈 `items`(400 아님).

### 9.3 커서
- 쿼리: `cursor`(이전 응답의 `nextCursor`, 처음엔 없음), `size`(기본 20, 최대 100).
- 응답: `{ items, nextCursor }` — 더 없으면 `nextCursor: null`.
- 커서는 **불투명 문자열**(서버가 정렬 키 + id를 base64url로 인코딩). 클라이언트는 해석·조립하지 않는다. 잘못된 커서는 400 `VALIDATION_FAILED`.
- 커서 형식(shared `CursorQuerySchema`): base64url 문자 `[A-Za-z0-9_-]`만, 패딩(`=`) 없음, **1~500자**. 공백·제어문자·그 밖 문자는 400(2026-12-02 B1 구현 반영).
- 정렬은 고정(보통 최신순 `createdAt desc, id desc`). 커서 목록은 `sort`를 받지 않는다.

### 9.4 정렬
- `sort=필드` 오름차순, `sort=-필드` 내림차순, 여러 개는 쉼표: `?sort=-createdAt,name`.
- 정렬 가능한 필드는 **엔드포인트마다 허용 목록**을 명세에 적는다. 목록 밖 값은 400. 항상 마지막에 `id`를 붙여 순서를 안정화(서버 내부).

### 9.5 필터·검색
- 필드 이름 그대로: `?status=ACTIVE`. 여러 값은 쉼표: `?status=SENT,PAID` (OR).
- 검색어: `q` (대상 컬럼은 명세에 명시, 앞뒤 공백 제거, 최대 50자).
- 날짜 범위: `from`·`to` = `YYYY-MM-DD`(KST 달력, **양 끝 포함**). 서버는 `[from 00:00 KST, to+1일 00:00 KST)`의 UTC 구간으로 바꿔 조회.
- 명세에 없는 쿼리 파라미터는 무시한다(스키마 strip).

---

## 10. 시간대 · 날짜 직렬화 ✅
DB 규칙(CLAUDE.md, DBA C3): DATETIME = UTC, DATE·TIME = KST. API 규칙:

| DB 타입 | 의미 | API 형식 | 예 | Zod (shared) |
|---|---|---|---|---|
| `DATETIME` | 시점 | ISO 8601 **UTC, `Z`, 밀리초 3자리** (`Date.toISOString()`) | `2026-12-01T09:30:00.000Z` | 응답 `z.iso.datetime({ precision: 3 })` / 요청 `z.iso.datetime({ offset: true })`(초 필수, 초 이하 자릿수 제한 없음) |
| `DATE` | KST 달력 날짜 | `YYYY-MM-DD` | `2012-03-15` | `z.iso.date()` |
| `TIME` | KST 벽시계 시각 | `HH:mm` (24시간, 초 없음) | `19:00` | `z.iso.time({ precision: -1 })` (Zod 4.6.7에서 `HH:mm`만 허용 확인, 2026-12-02) |

- **응답의 시점은 항상 `Z`**(오프셋 `+09:00`으로 내려주지 않음): 한 가지 형식이면 비교·정렬·테스트가 단순하다. 화면 표시는 프론트가 **`timeZone: 'Asia/Seoul'`을 명시**해 포맷한다(기기 시간대 무시, design-system 7.4 "KST 고정").
- **요청의 시점은 오프셋 필수**(`Z` 또는 `+09:00`). 오프셋 없는 값(`2026-12-01T18:30:00`)은 400 — 어느 시간대인지 모호해서. 서버는 UTC로 바꿔 **초 단위로 버림**(DATETIME 정밀도 0).
- DATE·TIME은 시간대 변환을 하지 않는다(문자열 그대로). 생년월일 8자리 입력(`20120315`, design-system 7.4)은 프론트가 `2012-03-15`로 바꿔 보낸다.
- **"오늘"·날짜 경계는 KST**: 미납 판정(`dueDate < 오늘`), 만 14세 판정, 매월 1일 청구, 자동 결석 배치, 날짜 범위 필터. 한국은 일광절약시간이 없으므로 서버는 고정 `+09:00` 변환 헬퍼 하나(`apps/api` 공용 유틸)를 쓴다. 프론트도 같은 규칙이 필요하면 shared에 순수 함수로 둔다.
- 상대 시각("3분 전")은 프론트가 계산(서버 시각과 기기 시각 차이는 무시 — 1차 허용).

---

## 11. 검증 — Zod 4 공유 (frontend Q6 답변) ☑️Q7·Q8

### 11.1 비교
| | **A. Zod 4 (shared) + Nest `StandardSchemaValidationPipe`** | B. class-validator + class-transformer (`ValidationPipe`) | C. 백엔드 class-validator + 프론트 Zod 따로 |
|---|---|---|---|
| Nest 12 지원 | 내장 파이프, 클래스·데코레이터 메타데이터 불필요(1장) | 지원(기존 방식) | 같음 |
| 프론트와 공유 | **같은 스키마**를 RHF(`@hookform/resolvers`)·라우터 `validateSearch`·api가 사용 | 데코레이터 클래스를 프론트에 넣기 어려움(번들·reflect-metadata) | 규칙 두 벌 → 어긋남 |
| 타입 | `z.infer`로 요청 타입 자동 | 클래스가 곧 타입 | 두 벌 |
| ESM·TS 6 | 문제 없음(Nest 공식 예시가 Zod 4) | `emitDecoratorMetadata` 필요, 프로젝트 현재 설정 확인 필요 | |
| 의존성 | `zod` 1개 (shared에 런타임 의존성 추가) | 2개 + 메타데이터 | 3개 |

→ **A로 결정.** 요구사항 0장 "`packages/shared`(API 타입·DTO·검증 스키마)"와도 일치.

### 11.2 shared에 zod 런타임 의존성을 넣는 영향
- 지금 shared는 의존성 0. `zod`를 **`dependencies`**에 추가한다(스키마 객체가 런타임 값이므로 devDependency로 둘 수 없음).
- **버전은 워크스페이스 전체에서 하나로**: 서로 다른 zod 사본이 섞이면 `@hookform/resolvers`·타입 추론이 어긋난다. pnpm 10의 `catalog:`(`pnpm-workspace.yaml`에 `catalog: { zod: 4.6.7 }`)로 shared·web·mobile-web·api가 같은 버전을 쓰게 한다(Q7 결정. 실제 설정 변경은 구현 계획 승인 후). 🔎 `node-linker=hoisted`에서 사본이 하나인지 `pnpm why zod`로 확인.
- 번들: web·mobile-web은 RHF + Zod를 이미 채택했으므로 추가 비용은 없다. shared `package.json`에 `"sideEffects": false`를 넣어 안 쓰는 스키마가 번들에서 빠지게 한다. 모바일 크기 측정은 0-5에서 🔎.
- drizzle-kit이 스키마를 CJS로 require하며 shared(ESM)를 읽는 경로(DBA 메모: `require(esm)`, Node 24 OK)에 zod가 함께 로드된다 — ENUM 상수 파일은 zod를 import하지 않게 분리(12장 `domain/`은 zod 없음).
- `z.config()`(전역 로캘·오류 맵)는 **shared에서 호출하지 않는다**(import만으로 전역 상태가 바뀌는 부작용 방지). 필요한 앱이 자기 진입점에서 호출.

### 11.3 api 쪽 사용 규칙
- `main.ts`에서 전역 `new StandardSchemaValidationPipe({ exceptionFactory })` 등록. `exceptionFactory`가 Zod issue → 5.1 `VALIDATION_FAILED` + `fieldErrors`(5.4)로 변환. 입력값은 에러 본문·로그에 넣지 않는다.
- 컨트롤러: `@Body({ schema: LoginRequestSchema }) body: LoginRequest`, `@Query({ schema: ListQuerySchema })`, `@Param('lectureId', { schema: IdParamSchema })`.
- 전역 파이프는 schema가 **있는 파라미터만** 검증하므로, schema를 빼먹으면 검증 없이 통과한다 → 규칙: `@Body`·`@Query`·`@Param`에는 반드시 `schema`. QA가 검사 항목으로 확인하고, 가능하면 테스트(컨트롤러 메타데이터 검사)로 강제(구현 때 방법 결정).
- DB가 필요한 검증(아이디 중복 등)은 서비스에서 하고 409 + `fieldErrors[].code = DUPLICATE`.

### 11.4 에러 문구 위치 (frontend 6.3 ③)
- **필드 형식 규칙의 문구는 shared 스키마에 넣는다**(해요체, `error` 파라미터): 같은 규칙 = 같은 문구가 칸 아래(프론트 검증)와 서버 400(`fieldErrors[].message`)에서 똑같이 나온다.
- 화면마다 다른 문구가 필요하면(웹 "강의실"/모바일 "수업" 등) 프론트가 `code`로 덮어쓴다.
- 업무 에러(`code`별) 문구는 프론트가 소유하고, 서버 `message`는 기본값(5.3).

### 11.5 응답 스키마 ☑️Q8
- 결정: 응답도 shared에 Zod 스키마로 정의하고 api에서 `StandardSchemaSerializerInterceptor` + `@SerializeOptions({ schema })`로 통과시킨다. Zod 객체는 스키마에 없는 키를 버리므로 **DB 행을 실수로 그대로 반환해도 `password_hash` 같은 컬럼이 나가지 않는다**(학생·만 14세 미만 개인정보). 응답 타입은 `z.infer`/`z.output`으로 공유.
- 비용: 서버는 `Date`를 ISO 문자열로 바꾸는 매핑 함수(`toXxxResponse`)를 거쳐야 하고 응답마다 검증 비용이 든다(규모상 무시 가능). 응답 검증 실패는 500(버그를 조기에 발견).
- 채택하지 않은 안: 응답은 TS 타입만 두고 매핑 함수 + 테스트로 보장.

---

## 12. 공용 타입 위치 (`packages/shared`) ✅ — frontend 11.2·design-system 6.1 답변

```
packages/shared/src/
  domain/            # ENUM 값 상수 + 타입 (DB ENUM의 단일 기준, zod import 금지)
    role.ts            MemberRole, SystemRole, WEB_ROLES, MOBILE_ROLES (기존)
    attendance.ts      (기존)
    account.ts         UserStatus, AuthProduct, RefreshTransport, SessionRevokeReason (2026-12-02 추가)
    academy.ts         AcademyStatus, MemberStatus (2026-12-02 추가)
    index.ts           하위 진입점 `@academy/shared/domain` (zod 없음 — DB 스키마는 이것만 import)
  api/
    common/
      error-codes.ts   ErrorCode 상수, FieldErrorCode
      error.ts         ApiErrorBody 타입 (+ Zod 스키마)
      pagination.ts    PageQuery/CursorQuery 스키마, Page<T>, CursorPage<T>
      datetime.ts      IsoDateTime·IsoDate·IsoTime 스키마
      session.ts       SessionState, SessionResponse
    auth/              로그인·재발급·전환 요청 스키마·응답 타입 (1-1)
    <feature>/         기능별 (기능 명세 승인 후 추가)
  validation/          필드 규칙 스키마 + 한국어 문구: loginId, password, personName, phone, email, birthDate ...
  index.ts
```
- **상태 라벨·색 매핑은 shared에 두지 않는다** → `packages/ui`(또는 앱별 상수). 이유: ① 라벨은 화면 문구이고 제품·역할마다 다르다(`LEFT` = 학생·학부모 "퇴원" / 강사 "퇴사", 웹 "강의실" / 모바일 "수업"), ② api는 라벨을 쓰지 않는다. 대신 shared의 ENUM 타입으로 `Record<AcademyStatus, { label; tone }>`를 만들게 해 **값이 추가되면 컴파일 오류**로 라벨 누락을 잡는다.
- 에러 코드 `ErrorCode`는 shared(api가 던지고 프론트가 분기). 에러 코드별 화면 문구는 프론트.
- 파생 상태(`isOverdue` 등)는 응답 필드로 shared 타입에 포함.
- shared는 backend 소유, 프론트는 읽기만(PM 결정). 프론트가 필요한 타입·스키마는 backend에 요청.

---

## 13. 멱등성 (규칙만 — 구현은 Phase 5) ✅
- 대상: **명세에 "멱등 키 필요"라고 적은 엔드포인트만** — 결제 승인 요청, 청구서 일괄 발송, 운영자 알림 발송처럼 두 번 실행되면 돈·푸시가 두 번 나가는 동작.
- 클라이언트: `Idempotency-Key: <UUID v4>` 헤더. 같은 동작을 재시도할 때 같은 키.
- 서버: (사용자, 경로, 키) 단위로 요청 본문 해시 + 응답을 24시간 보관. 같은 키·같은 본문 → 저장된 응답 그대로 / 같은 키·다른 본문 → 409 `IDEMPOTENCY_KEY_REUSED` / 처리 중 → 409 `IDEMPOTENCY_IN_PROGRESS`.
- 저장소는 DB 테이블(Phase 5 DBA 설계) 또는 `@nestjs/idempotency`(0.0.4, 1.0 전) — Phase 5에서 비교.
- 결제는 멱등 키와 별개로 `payment.order_id` UNIQUE + **서버가 계산한 `bill.total_amount`와 토스 승인 금액 대조**(ERD 3장)가 1차 방어선.
- 일반 생성 API는 멱등 키를 요구하지 않는다. 프론트는 버튼 처리 중 비활성으로 중복 클릭을 막는다(design-system 7.1).

## 14. 레이트 리밋 ☑️Q11
- 도구: `@nestjs/throttler` 6.8.0(공식, Nest 12 호환 — 1장). 저장소는 메모리(로컬 단일 인스턴스). 실서버 다중 인스턴스가 되면 공유 저장소로 바꾼다.
- 전역 기본 제한은 두지 않고(학원 내부 사용자, 소규모) **아래 경로에만** 적용:
| 대상 | 기준 키 | 수치 |
|---|---|---|
| 로그인 실패 | 정규화 아이디 | 15분에 5회 **실패** → 15분 차단 |
| 로그인 실패 | IP | 15분에 30회 **실패** → 15분 차단 |
| 로그인 요청 | IP | 1분에 60회(모든 요청) |
| 재발급 | IP | 1분에 120회(모든 요청) |
| 가족 코드·학원 키 입력(1-4·1-5) | 사용자/IP | 15분에 10회 실패 |
| 출석 인증번호 입력(Phase 3) | 학생 × 회차 | 5회 실패 → 그 회차 잠금(기능 명세에서 확정) |
| 인증·재설정 메일 발송(1-6) | 이메일·IP | 1시간에 5회 |
- 응답: 429 `RATE_LIMITED` + `Retry-After`(초). 계정을 영구 잠그지 않는다(남이 일부러 실패시켜 계정을 막는 공격 방지).
- 로그인 IP를 실패만 세고 재발급을 넉넉히 둔 이유: 학원 Wi-Fi(공유 IP)에서 학생 수십 명이 동시에 앱을 열어도 막히지 않게(01-auth 6.1, 2026-12-03).
- IP 판별 ☑️(01-auth 6.3): Express `trust proxy` = 환경변수 `TRUST_PROXY`(기본 `false`, `true`는 AppConfig가 거부). 개발은 Vite 프록시 `xfwd: true` + `TRUST_PROXY=loopback`(프록시 때문에 모든 요청이 같은 IP가 되는 문제 해소), 실서버는 홉 수·프록시 주소를 배포 때 정한다. throttler와 실패 카운터가 같은 `req.ip`를 쓴다.
- 구현 방식(0-5 B4, 계획 편차 ① 사용자 승인 2026-12-03): `ThrottlerModule`에 **수치 없는 `default` throttler** 하나만 등록하고, 전역 가드 없이 제한할 경로에만 `AppThrottlerGuard`를 붙인다. 가드를 붙인 경로는 **`@Throttle({ default: { limit, ttl } })` 필수** — 빠뜨리거나 다른 이름 키만 주면 그 경로 요청이 500(조용히 "제한 없음"이 되지 않게). throttler 6.8.0은 모듈에 등록된 이름의 throttler에만 `@Throttle` 값을 적용하므로 `throttlers: []`로는 경로 제한이 동작하지 않는다. 기본 헤더(`X-RateLimit-*`·`Retry-After-<name>`)는 끄고 `Retry-After`(정수 초)를 직접 붙인다. 로그인 실패는 throttler로 셀 수 없어(가드가 요청마다 먼저 세고 저장소에 확인·초기화 API가 없음 — 6.8.0 실측) **직접 만든 실패 카운터**(메모리, 키 `login:id:<아이디>`·`login:ip:<IP>`, 성공 시 아이디 키 초기화, 키 1만 개 상한)로 하고, throttler는 모든 요청 수(로그인 IP 60회/분, 재발급 IP 120회/분 — 위 `default` 방식으로 경로별 `@Throttle`)만 맡는다(01-auth 6.2, ☑️2026-12-03). 실패 차단도 429 + `Retry-After`.

---

## 15. 로깅 · 요청 ID · 개인정보 ✅

### 15.1 요청 ID
- 요청마다 서버가 UUID를 만든다(클라이언트가 보낸 `X-Request-Id`는 **쓰지 않음** — 로그 오염 방지. 실서버에서 신뢰하는 프록시가 붙인 값만 이어받는 것은 그때 검토).
- 응답 헤더 `X-Request-Id`, 에러 본문 `requestId`. 서버 내부는 `AsyncLocalStorage`(Node 내장)로 전달해 모든 로그 줄에 자동 포함.
- 화면 표시(design-system 7.15 🔧) ☑️Q10: **5xx 에러 화면(L-S3a)과 동작 실패 배너에만** 작은 글씨로 `요청 ID 0193a6f2`(앞 8자리)와 복사 버튼. 4xx에는 표시하지 않음(사용자가 해결할 수 있는 오류).

### 15.2 무엇을 남기나
- 요청당 접근 로그 1줄: `requestId, method, route(패턴: /api/v1/lectures/:lectureId), status, durationMs, userId, academyId`. **쿼리 문자열·본문·헤더 값은 남기지 않는다**(검색어에 이름·전화번호가 들어갈 수 있음).
- 형식: Nest 내장 `ConsoleLogger` — 개발은 사람이 읽는 형식, `LOG_FORMAT=json`이면 `json: true`. 새 의존성(pino 등)은 지금 넣지 않는다.
- 4xx는 error 로그를 남기지 않는다(접근 로그로 충분). 5xx만 error 로그.

### 15.3 절대 남기지 않는 것 (QA Q-1 포함)
| 대상 | 규칙 |
|---|---|
| 토큰·비밀번호 | `Authorization`·`Cookie` 헤더, 요청 본문 전체, access/refresh 토큰, 비밀번호·해시, 가족 코드·학원 키·인증번호 |
| **`DrizzleQueryError`** | 메시지가 `Failed query: <SQL>\nparams: <값>`이므로 **`message`·`stack`(첫 줄이 메시지)·`params`·`cause.message`를 남기지 않는다.** `cause.errno`·`cause.code`·`cause.sqlState`만 (`getDbErrno()` 재사용) |
| mysql2 오류 원문 | `sqlMessage`·`message`에 값이 들어간다(예: 1062 `Duplicate entry '<이메일>' for key ...`) → 남기지 않음 |
| 개인정보 | 이름·휴대폰·이메일·생년월일·주소 → **ID만** 기록. 꼭 필요하면 마스킹 헬퍼(`010-****-5678`, `k***@example.com`)를 거친다 |
| 응답 본문 | 5xx 응답 `message`는 고정 문구. SQL·스택·입력값을 넣지 않는다 |

- 구현: 전역 예외 필터 1개가 ① 5.1 형식 변환 ② 위 규칙으로 로그 정리를 함께 한다. 회귀 테스트: 처리 안 된 1062 → 로그·응답에 값이 없음(orm.md C2-1).
- 우리 코드가 던지는 예외 메시지에도 입력값을 넣지 않는다(코딩 규칙).

---

## 16. 기타 ✅
- `/health`: 공개, 접두사 밖. DB 확인 포함 여부는 QA Q-7 처리 때(정식 구현 첫 PR).
- 환경변수(구현 때 `.env.example`에 추가, 값은 예시만): `JWT_ACCESS_SECRET`(32바이트 이상, 필수), `ACCESS_TOKEN_TTL_SECONDS`(기본 900), `REFRESH_TOKEN_TTL_WEB_SECONDS`(기본 604800), `REFRESH_TOKEN_TTL_APP_SECONDS`(기본 5184000), `AUTH_COOKIE_SECURE`(기본 `true`, **production에서 `false`면 기동 실패**), `TRUST_PROXY`(14장), `CORS_ORIGINS`(기존, CSRF 신뢰 목록 겸용), `LOG_FORMAT`. 단위는 이름의 `_SECONDS`로 나타내고 기간 문자열은 파싱하지 않는다. 모두 `AppConfig`(Zod 1회 파싱, 0-5 B4)에 두고 1-1에서 `@Global` DI 등록(01-auth 8장).
- 비밀값은 코드에 쓰지 않는다. 테스트는 테스트 전용 값을 테스트 설정에서 주입.

---

## 17. 다른 역할에 전달할 사항

### 17.1 frontend
1. HTTP 래퍼: access는 메모리, `Authorization: Bearer`. 웹은 `/auth/*` 호출에 `credentials: 'include'`(쿠키). 응답·에러는 4·5장 형식으로 오류 객체를 한 곳에서 만들 것(`code`로 분기).
2. 401 처리(6장): `/auth/*` 제외, 단일화된 재발급 1회 → 원요청 1회 재시도 → 실패 시 L-S8. 재발급 요청에 **현재 활성 `academyId`를 같이 보낼 것**(2.4). 409 `AUTH_REFRESH_CONCURRENT`는 잠깐 뒤 1회 재시도. 탭 간 직렬화는 Web Locks API 권장(웹뷰 지원 확인).
3. 앱 시작(새로고침): 메모리 토큰이 없으므로 `POST /auth/refresh`(웹 = 쿠키, 셸 = `secureStore`에서 꺼낸 값) → 성공 시 `GET /auth/session`.
4. 셸 안에서는 로그인·재발급 시 `refreshTransport: 'BODY'`, 받은 `refreshToken`을 **즉시** `secureStore.set`. 셸 밖 모바일 웹은 `COOKIE`. 로그아웃 시 `secureStore.delete`.
5. 전체 화면 상태는 `session.state`(7.6)로만 판단. 학원 상태 403을 받으면 세션 쿼리를 무효화해 다시 받는다. 토큰을 decode하지 않는다.
6. 날짜 표시는 `timeZone: 'Asia/Seoul'` 명시. 요청의 시점 값은 오프셋 포함(`toISOString()` 사용), DATE는 `YYYY-MM-DD`.
7. 페이지네이션: 웹 표 = `page`·`size`(20) + `page.totalItems`, 모바일 무한 스크롤 = `cursor`/`nextCursor`(`useInfiniteQuery`).
8. 개발 환경: Vite 프록시를 쓰지 않으면 웹·모바일 웹 출처(실기기 LAN IP 포함)를 api `CORS_ORIGINS`에 넣어야 한다(CSRF 신뢰 목록 겸용). 프록시 여부는 0-5에서 결정해 backend에 알려 주면 `.env.example`을 맞춘다.
9. 상태 라벨·색은 `packages/ui`에 두고 shared ENUM 타입으로 `Record<…>` 강제(12장).
10. 검증 스키마는 shared에서 import(`@academy/shared`), 문구는 스키마 기본 + 필요 시 `code`로 덮어쓰기.

### 17.2 dba (Phase 1 초기 스키마 제안서에 반영 요청)
1. **로그인 세션·refresh 토큰 테이블** (예시, 이름·구조는 DBA 판단)
   - `auth_session`: id, user_id, product(`WEB`/`MOBILE`), refresh_transport(`COOKIE`/`BODY`), created_at, last_used_at, expires_at(슬라이딩), revoked_at NULL, revoke_reason NULL — family 단위 폐기·`sid` 확인용(매 요청 조회 → PK 조회)
   - `refresh_token`: id, session_id, token_hash CHAR(64) `utf8mb4_bin` UNIQUE, expires_at, used_at NULL, created_at — 재사용 탐지·10초 유예 판단
   - 만료 행 정리 방법(배치 삭제) 의견
2. **마지막 활성 학원**: `user.last_academy_id` FK NULL(또는 product별로 필요하면 `auth_session` 쪽) — 기본 학원 선택(7.5)용. 웹·앱을 같이 쓰는 사람(학원 A 강사 + 학원 B 학부모)이 있으므로 **product별**로 둘지 의견 요청.
3. 변경 제안 B의 `user.password_changed_at`은 이 설계에서는 세션 폐기로 대신하므로 필수 아님(감사 목적으로 둘지는 DBA 판단).
4. D-Q3 승인 화면 확인 여부(`approvalAckRequired`), D-Q4 재신청 이력(`appliedAt`·`reappliedAt`) — 세션 응답에 쓰므로 Phase 1 스키마에 포함.
5. 멱등 키 테이블은 Phase 5(지금 불필요). 레이트 리밋은 메모리라 테이블 불필요.
6. ENUM 값(`AcademyStatus` 등)은 shared `domain/`이 단일 기준 — 제안서 확정 후 backend가 추가(기존 합의).
7. D-3 `user.login_id` 대소문자 구분 정책은 로그인 실패 제한 키(14장)·중복 검사와 같은 규칙이어야 한다.

### 17.3 designer
- 요청 ID 표시 위치 결정(Q10: 5xx 화면·동작 실패 배너에만 앞 8자리 + 복사) → design-system 7.15 🔧 갱신 필요.
- 미납은 서버 `isOverdue`로 확정 → design-system 6.4 ⏳ 해소 반영 필요.
- 로그인 실패 제한(429) 문구, 동시 재발급 등은 사용자에게 별도 화면 없음.

---

## 18. 결정 기록 (2026-12-01, 사용자 결정 — 모두 추천안 채택)

| # | 항목 | 결정 | 날짜 |
|---|---|---|---|
| Q1 | 학원 범위 API의 학원 결정 | 토큰의 활성 학원(요구사항대로) + 재발급 요청에 현재 academyId 포함 (2.4) | 2026-12-01 |
| Q2 | 토큰 수명 | access 15분, refresh 웹 7일·앱 60일(사용 시 연장). 다른 기기 로그아웃(세션 목록)은 이후 검토 (7.1) | 2026-12-01 |
| Q3 | 앱의 refresh 보관 | 셸 `secureStore` + 본문 전달(`refreshTransport: 'BODY'`) (7.2) | 2026-12-01 |
| Q4 | 성공 응답 envelope | 없음 — 객체 그대로, 목록만 `{ items, page }`/`{ items, nextCursor }` (4장) | 2026-12-01 |
| Q5 | 에러 형식 | 평면 `{ status, code, message, requestId, fieldErrors? }` (5장) | 2026-12-01 |
| Q6 | 에러 문구 소유 | 서버 `message` = 기본값, 프론트가 `code`별 문구로 덮어씀, 필드 형식 문구는 shared 스키마 (5.1·11.4) | 2026-12-01 |
| Q7 | 검증 방식 (frontend Q6 확정) | Zod 4 스키마 shared 공유, shared에 `zod` 런타임 의존성, pnpm catalog로 버전 하나 (11장) | 2026-12-01 |
| Q8 | 응답 스키마 | 응답도 shared Zod 스키마 + `StandardSchemaSerializerInterceptor` (11.5) | 2026-12-01 |
| Q9 | 페이지네이션 | 오프셋 기본(20건, 최대 100) + 시간순 누적 목록은 커서 (9장) | 2026-12-01 |
| Q10 | 에러 화면 요청 ID 표시 | 5xx 화면·동작 실패 배너에만 앞 8자리 + 복사 (15.1) | 2026-12-01 |
| Q11 | 요청 제한 | `@nestjs/throttler` 도입 + 14장 수치 | 2026-12-01 |
| Q12 | 인증 구현 라이브러리 | 1-1 설계 때 비교 문서(`decisions/auth.md`)로 결정, 잠정 jose 직접 구현 (7.10) → **2026-12-03 확정: jose 직접 + argon2id** | 2026-12-01 |

### 18.1 미결 (이월)
- ~~Q12 인증 구현 라이브러리 → Phase 1-1 설계로 이월.~~ **종결(2026-12-03)**: `jose` 직접 + argon2id(7.10).
- ~~1-1 명세에서 확정: 7.3 응답의 refresh 필드 생략 vs `null`, 7.5 전환 허용 대상, 세션 응답 필드 세부.~~ **종결(2026-12-03, 01-auth 승인)**: `null`(7.3), `selectable`만 전환 허용·서버도 404/409(7.5), 세션 필드(7.6·01-auth 3.4).
- **🔎 확인 필요 6건 → 정식 구현 첫 PR에서 실측**: Safari의 `http://localhost` Secure 쿠키 수용, 웹뷰의 Web Locks API 지원(frontend), Zod 4.6 issue 코드 이름·`z.iso.time({ precision: -1 })`, ~~`@nestjs/authentication` 사용자 정의 클레임~~(1-1에서 확인 — 지원하지만 채택 안 함, 종결), hoisted 설치에서 zod 사본 1개 여부.
- 다른 기기 로그아웃(세션 목록·개별 폐기) 기능 — 이후 검토(Q2 메모).
- (2026-12-02, QA B1 D-3) 5.3의 `MEMBERSHIP_INACTIVE`(소속 없음·`LEFT`)에 대응하는 7.6 `state` 값이 없다. 프론트가 이 403을 받고 세션을 다시 조회했을 때 어떤 `state`(예: 기본 학원 규칙 7.5로 재선택 또는 `NO_ACADEMY`)가 나오는지 **1-1 명세에서 확정**. → **종결(2026-12-03)**: `state = MEMBERSHIP_INACTIVE` 추가, 화면 L-S6d, 재발급은 소속 행이 있으면 `LEFT`여도 유지(7.4·7.6).
- (2026-12-02) 🔎 진행: Zod 4.6 issue 코드·`z.iso.time({ precision: -1 })`은 B1 테스트로 확인 완료. zod 사본 1개는 B1에서 1차 확인(frontend의 zod 추가 후 재확인).
- (2026-12-03) 🔎 종결: Nest CSRF 거부 예외 구분은 B4 e2e로 확인(거부 문구 2종 모두 전역 필터에서 403 `CSRF_REJECTED`) — 위 목록에서 제거.

## 19. 출처 (2026-12-01 확인)
- 저장소 설치본: `node_modules/@nestjs/common` 12.6.3 — `pipes/standard-schema-validation.pipe.d.ts`, `decorators/http/route-params.decorator.d.ts`(`Cookies`·`SignedCookies`·schema 옵션), `serializer/standard-schema-serializer.interceptor.d.ts`, `interfaces/http/csrf-protection-options.interface.d.ts`, `interfaces/nest-application.interface.d.ts`(`enableCsrfProtection`, `useSecurityHeaders`), `services/console-logger.service.d.ts`(`json`); `node_modules/@nestjs/core/adapters/http-adapter.d.ts`(`setCookie`·`clearCookie`)
- NestJS 공식 문서: https://docs.nestjs.com/application/validation.md , https://docs.nestjs.com/techniques/cookies.md , https://docs.nestjs.com/security/authentication.md , https://docs.nestjs.com/security/rate-limiting.md
- Zod: https://zod.dev/error-customization (로캘 `ko`, `error` 파라미터, `z.config`) · npm `zod` 4.6.7
- npm 레지스트리(`npm view`): `@nestjs/throttler` 6.8.0, `@nestjs/jwt` 12.0.5, `jose` 6.2.19, `@nestjs/authentication` 0.1.8(최초 2026-09-29), `@nestjs/idempotency` 0.0.4, `nestjs-pino` 5.3.2, `class-validator` 0.15.1
- RFC 9457 Problem Details for HTTP APIs: https://www.rfc-editor.org/rfc/rfc9457
- 확인 필요(🔎, 정식 구현 첫 PR에서 실측 — 18.1): Safari의 `http://localhost` Secure 쿠키 수용, 웹뷰의 Web Locks API 지원, Zod 4.6 issue 코드 이름·`z.iso.time({ precision: -1 })`, Nest CSRF 거부 예외 구분 가능 여부, `@nestjs/authentication`의 사용자 정의 클레임, hoisted 설치에서 zod 사본 1개 여부

## 20. 변경 이력

| 날짜 | 내용 |
|---|---|
| 2026-12-01 | 승인 (Q1~Q12) |
| 2026-12-02 | **D-1 사용자 결정**: 정수 쿼리·경로 변수는 십진수 숫자열(`^[1-9][0-9]*$`) 또는 양의 안전 정수 number만 허용(3장·9.2). 기존 `z.coerce.number()` 표기 대체 — `0x1F`·`1e2`·공백·`true`·배열이 통과하던 문제 해소 |
| 2026-12-02 | **0-5 B1 구현 반영**(QA B1 D-2): 5.3에 `CSRF_REJECTED` 행 추가·5.2 CSRF 구분 확정(0-5 계획 Q4), 9.3 커서 형식(base64url 문자, 1~500자), 10장 응답 시점 Zod `precision: 3`·TIME 확인 결과, 12장 `domain/` 파일 배치(`account.ts`·`academy.ts`·`index.ts`). 18.1에 `MEMBERSHIP_INACTIVE` ↔ `state` 대응(1-1 이월) 추가 |
| 2026-12-03 | **1-1 인증 명세 반영**(01-auth 12장 C1~C15, 승인 2026-12-03): 7.3 refresh 필드 `null`+판별 유니온·재발급 `activeAcademyId`·로그아웃 `@Public`과 세션 찾는 순서, 7.4 재사용·폐기·transport 불일치·쿠키 삭제·`LEFT` 학원 유지, 7.5 소속 구분·`selectable`만 전환(404/409), 7.6 `MEMBERSHIP_INACTIVE`·WEB `CONSENT_PENDING` 건너뜀·`memberships` 규칙, 5.3 `ACADEMY_NOT_SELECTABLE`·임시 문구 3개 확정, 6장 분기 추가, 7.10 jose+argon2id, 8장 가드 세부, 14장 수치·실패 카운터·`TRUST_PROXY`, 16장 환경변수, 18.1 1-1 이월 종결. 비밀번호 변경 관련(C16·C17)은 1-6 |
| 2026-12-03 | **0-5 B4 반영**: 7.8 `CORS_ORIGINS` 검증·정규화 위치(AppConfig + `configureApp` 재검증)와 production 빈 값 기동 실패, 14장 수치 없는 `default` throttler + `@Throttle` 필수(계획 편차 ① 승인), 18.1 🔎 목록에서 CSRF 예외 구분 제거(B4 e2e로 종결) |
| 2026-12-02 | **사용자 승인 반영 (0-5 B3)**: 5.1 `field: ''`(본문 없음·객체 전체 검사 → 폼 상단 배너)·fieldErrors 최대 50개, 5.2 503에 DB 쿼리 시간 초과(10초)·잠금 대기 초과, 5.3 멱등 키 2개·`AUTH_REFRESH_CONCURRENT` 임시 문구(1-1 인증 설계 때 designer 확정), 5.4 Zod 한국어 기본 문구(`z.locales.ko()`), 5.5 신설(DB 오류 → 응답, `max_statement_time` 10초·적용 범위) |
| 2026-12-10 | **1-1 A5 사용자 결정(QA S-1·S-2)**: 8장 상태 화면 API 목록을 실제와 맞춤(세션 조회 = `AuthGuard`만, L-S5d 확인 기록 = `@AcademyRoles(CHIEF)`만, 재신청 = `@AllowAcademyStates(ACADEMY_REJECTED)` + 서비스 상태 확인), `@AcademyRoles` 기본 조건에 WEB은 보호자 동의 대기를 보지 않음 추가 |
| 2026-12-03 | **1-1 A1 사용자 결정(F1-P1)**: 5.4 공백만 있는 문자열도 빈 문자열로 봄(필수 `REQUIRED` / 선택 `INVALID_FORMAT`) |
| 2026-12-14 | 내부 컨텍스트 필드 이름 academyId → tokenAcademyId (QA A5 Y-4, API 계약 영향 없음) — 8장 |
