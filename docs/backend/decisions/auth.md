# 인증 구현 라이브러리 · 비밀번호 해시 비교 (00-common Q12)

> 문서 상태: 승인됨 (2026-12-03) · 담당: backend · 작성: 2026-12-03
> 기준: `docs/backend/api/00-common.md` 7장(특히 7.10 — Q12 1-1 이월), `docs/backend/api/01-auth.md`(초안), `docs/dba/changes/2026-12-01-phase1-initial-schema.md` 3.7·3.8
> **추천까지만 한다. 결정은 사용자**(01-auth Q10·Q12).
> ☑️ **사용자 결정 (2026-12-03)**: Q10 A(`jose` 직접), Q12 A(argon2id) — 추천안 확정. 01-auth 13.1

---

## 0. 결론 (추천)

| 항목 | 추천 | 한 줄 이유 |
|---|---|---|
| JWT (access) | **A. `jose` 6.2.x 직접 사용** | ESM·의존성 0, 사용자 클레임 자유, 오류 코드로 만료/무효 구분 |
| refresh·세션 | **직접 구현** (DBA `auth_session`·`refresh_token` 테이블) | 00-common 계약(10초 동시 유예, 제품별 수명, 웹 refresh 쿠키)이 `@nestjs/authentication`과 맞지 않음 |
| 비밀번호 해시 | **Node 내장 `crypto.argon2`(argon2id, m=19 MiB·t=2·p=1)** | OWASP 1순위 알고리즘·최소 권장값, 새 의존성 없음, 실측 12 ms·19 MiB |
| `@nestjs/authentication` | **이번에는 쓰지 않음.** 1.0이 나오면 다시 비교 | 0.1.x(2개월에 10회 릴리스), 위 계약 불일치 |

설치 패키지: `jose` 1개(`apps/api` dependencies).

---

## 1. 지켜야 할 계약 (00-common 7장·01-auth — 라이브러리와 무관하게 이미 승인됨)

| # | 계약 | 출처 |
|---|---|---|
| R1 | access = JWT HS256 15분, payload에 `sid`·`aid`(활성 학원)·`typ` | 00-common 7.1 |
| R2 | 매 요청 `sid`로 세션 폐기 여부를 DB 확인 | 00-common 7.1 |
| R3 | refresh = 불투명 256비트, DB에는 SHA-256만, 1회용 회전 + 재사용 탐지 | 00-common 7.4 |
| R4 | **사용 후 10초 이내 재사용은 409 `AUTH_REFRESH_CONCURRENT`(폐기 안 함)** — 여러 탭 | 00-common 7.4-2 |
| R5 | **제품별 refresh 수명**(웹 7일·앱 60일), 슬라이딩, 절대 만료 없음 | 00-common 7.1·Q2, DBA 3.7 |
| R6 | 웹 = access는 메모리 + refresh는 httpOnly 쿠키(`Path=/api/v1/auth`), 셸 = refresh 본문 | 00-common 7.2·Q3 |
| R7 | 재발급 요청의 `academyId`로 같은 학원 access 재발급(전환 없이) | 00-common 2.4·7.4-3 |
| R8 | 로그인 실패 제한(아이디·IP, **실패만**) | 00-common 14장, 01-auth 6장 |
| R9 | 에러 코드 구분(만료/무효/폐기/재사용/동시) | 00-common 5.3 |
| R10 | ESM, TS 6, Nest 12, Node 24 | CLAUDE.md |

---

## 2. 후보

| 안 | 구성 |
|---|---|
| **A. 직접 구현 + `jose`** | JWT: `jose` 6.2.19(`SignJWT`, `jwtVerify`). 비밀번호: Node 내장. refresh·세션: 우리 서비스 + Drizzle |
| A'. 직접 구현 + `@nestjs/jwt` | JWT: `@nestjs/jwt` 12.0.5(내부 `jsonwebtoken` 9.0.3). 나머지 A와 같음 |
| B. `@nestjs/authentication` 0.1.8 전면 | `TokenService`(access+refresh), `SignInService`(브라우저 세션 쿠키), `PasswordHasher`, 저장소 인터페이스를 Drizzle로 구현 |
| C. B의 부품만 | `PasswordHasher`·`JwtSigner`·`JwtVerifier`만 import, 세션·refresh는 직접 |

---

## 3. 실측 (2026-12-03, Node 24.23.0 · OpenSSL 3.5.9 · Apple M3, 스크래치 폴더에서 `npm pack` 후 tarball 확인·실행 — 저장소 설치 없음)

### 3.1 `@nestjs/authentication` 0.1.8 (tarball `dist/` 확인)

| 확인 | 결과 | 계약 영향 |
|---|---|---|
| 패키지 | ESM(`type: module`), 런타임 의존성 0, peer `@nestjs/common`·`core` ^12(`microservices`·`websockets`는 optional). npm 최초 2026-09-29, **0.0.1~0.1.8 10회 릴리스**(마지막 2026-11-26) | 1.0 전 — API 변동 위험 |
| **사용자 정의 클레임 (00-common 🔎)** | **지원.** `TokenService.issue(userId, { claims })`의 `claims`가 access와 이후 재발급 토큰에 실림. `refresh(token, { claims: (current, userId) => … })` 매퍼로 재발급 때 바꿀 수 있음(`jwt/token.service.d.ts`). 공식 문서도 "multi-tenant의 workspace 같은 세션 단위 값" 예시. 단 `iss·sub·aud·exp·nbf·iat·jti·amr·auth_time`은 잠김 | R1·R7 **가능** (`aid`를 claims로) |
| **동시 재발급** | `refresh()`: `record.usedAt`이 있으면 무조건 `reused()` → **family 전체 폐기**. `markRefreshTokenUsed()`는 compare-and-set이고 진 쪽도 재사용 처리. 문서: "a switch and a refresh sent at the same time count as a reuse" (`token.service.js` `refresh`) | **R4 불가** — 여러 탭이 같은 쿠키로 동시에 재발급하면 정상 사용자가 로그아웃됨 |
| refresh 수명 | 모듈 옵션 `refreshToken.ttl`(기본 30d) 1개 + `absoluteTtl`(기본 90d, family 절대 만료) (`refresh-token-options.interface.d.ts`) | **R5 불가**(제품별 수명은 인스턴스를 둘 만들어야 함, 절대 만료는 우리 결정과 다름) |
| 브라우저 모델 | `SignInService` = 서버 세션 쿠키(`__Host-sid`, 절대 7d·유휴 1d). `TokenService`는 "쿠키를 쓰지 않는 클라이언트(모바일·CLI)"용 | **R6과 다름** — 웹도 TokenService로 쓰고 쿠키는 우리가 직접 붙이는 우회 필요 |
| access 폐기 확인 | `JwtBearerProvider`는 서명·클레임만 검증, family 폐기 여부를 보지 않음("Issued access tokens live until they expire") | R2는 어차피 직접 구현 |
| family id | 라이브러리가 만든 문자열 id(`RefreshTokenRecord.familyId: string`). 저장소 인터페이스는 `string` id·`undefined`(null 아님) 규칙 | DBA `auth_session.id`(BIGINT) = `sid`와 매핑 계층 필요 |
| 로그인 실패 제한 | 없음. 문서: "doesn't limit request rates. That's the job of `@nestjs/throttler`". 내장 잠금은 2단계 인증 코드만 | R8은 어차피 직접 |
| 비밀번호 | `PasswordHasher` = scrypt(기본 N=2^17·r=8·p=1), `$scrypt$ln=17,r=8,p=1$salt$hash` 자기서술 형식, 없는 사용자용 더미 검증, `needsRehash()`, NFKC 정규화, 4 KiB 상한 | 좋은 구현 — 우리 해시 함수 설계에 참고(형식·더미 검증·재해시) |

### 3.2 `jose` 6.2.19
| 확인 | 결과 |
|---|---|
| 패키지 | ESM(`type: module`), **의존성 0**, Web Crypto 기반(`dist/webapi`) |
| 클레임 | `new SignJWT({ sid: '8410', aid: 3, typ: 'access' }).setSubject('12').setIssuer(…).setAudience(…).setIssuedAt().setExpirationTime('15m').sign(key)` → 검증 결과 payload에 그대로 유지 |
| 오류 구분 | 만료 `ERR_JWT_EXPIRED`(`errors.JWTExpired`), 서명 불일치 `ERR_JWS_SIGNATURE_VERIFICATION_FAILED` → `AUTH_TOKEN_EXPIRED` / `AUTH_TOKEN_INVALID` 매핑이 코드값으로 가능(메시지 비교 불필요) |
| 알고리즘 고정 | `jwtVerify(token, key, { algorithms: ['HS256'], issuer, audience })` |
| 성능 | HS256 검증 1000회 21 ms(1회 0.02 ms) |
| 유지 | npm 수정 2026-11-30, 6.x 안정 메이저 |

### 3.3 `@nestjs/jwt` 12.0.5
| 확인 | 결과 |
|---|---|
| 패키지 | ESM 래퍼지만 내부 의존성 `jsonwebtoken` 9.0.3(CJS) + `@types/jsonwebtoken`. peer Nest 8~12 |
| 판단 | Nest DI 모듈(`JwtModule`)이 편하지만, 우리는 AppConfig에서 키를 받아 서비스 하나로 감싸면 충분. CJS 의존성이 2개 늘고 오류 구분은 클래스(`TokenExpiredError`) 기반 — `jose`보다 나은 점이 없음 |

### 3.4 비밀번호 해시 (Node 내장, 같은 머신)
| 설정 | 메모리 | 1회(중앙값) | 동시 8회 |
|---|---|---|---|
| **argon2id** m=19456 KiB, t=2, p=1 (OWASP 최소 권장) | 19 MiB | **12 ms** | 35 ms |
| scrypt N=2^15, r=8, p=3 (OWASP 대안) | 32 MiB | 120 ms | 269 ms |
| scrypt N=2^17, r=8, p=1 (`@nestjs/authentication` 기본) | 128 MiB | 166 ms | 394 ms |

- `crypto.argon2`: Node **v24.7.0에 추가**(Node v24.x `doc/api/crypto.md` "added: v24.7.0"), 실험 표시 없음. 루트 `engines` `>=24.11`이라 항상 있음. OpenSSL 3.2 이상 필요 — 공식 Node 빌드는 OpenSSL 3.5를 내장(실측 3.5.9). 시스템 OpenSSL로 빌드한 배포판 Node에서는 없을 수 있으므로 **기동 시 `typeof crypto.argon2 === 'function'` 확인 → 없으면 기동 실패**.
- 메모리: scrypt 128 MiB는 libuv 스레드풀(기본 4)이 동시에 돌면 512 MiB까지 쓴다. 작은 서버로 이전할 때 부담. argon2id는 같은 OWASP 기준에서 메모리·시간 모두 작다.
- 해시 문자열 형식(PHC): `$argon2id$v=19$m=19456,t=2,p=1$<salt base64>$<hash base64>` — `user.password_hash` VARCHAR(255)에 충분. 파라미터가 형식에 들어 있어 나중에 올려도 `needsRehash()`로 로그인 때 교체.
- 구현 규칙(3.1에서 참고): 없는 사용자는 더미 해시로 검증(응답 시간 동일), `timingSafeEqual`, 입력 128자 상한(01-auth 3.1), 비밀번호 정규화는 하지 않는다(01-auth 7장에서 ASCII만 허용하므로 NFKC가 필요 없음).
- 시드(DBA 10.3)는 이 해시 함수를 import한다.

---

## 4. 비교표

| 기준 | A. jose 직접 | A'. @nestjs/jwt | B. @nestjs/authentication | C. B의 부품만 |
|---|---|---|---|---|
| R1 클레임(`aid`·`sid`) | ✅ | ✅ | ✅ (claims·매퍼) | ✅ (`JwtSigner`) |
| R4 10초 동시 유예 | ✅ 직접 | ✅ 직접 | ❌ 동시 = 재사용 → 로그아웃 | ✅ 직접 |
| R5 제품별 수명·슬라이딩 | ✅ | ✅ | ❌ 단일 ttl + 절대 만료 | ✅ |
| R6 웹 refresh 쿠키 | ✅ Nest 내장 `setCookie` | ✅ | △ 우회(TokenService + 직접 쿠키) | ✅ |
| R2·R8 | 직접 | 직접 | 직접(라이브러리에 없음) | 직접 |
| 의존성 | jose 1개(0 deps) | 2개(CJS 포함) | 1개(0 deps) | 1개 |
| 안정성 | 6.x 안정 | 12.x 안정 | **0.1.x**, 2개월 10회 릴리스 | 0.1.x 내부 클래스에 묶임 |
| 직접 작성량 | 많음(세션·회전·가드 — 어차피 B도 R2·R4·R8은 직접) | A와 같음 | 저장소 어댑터 + 우회 코드 | A와 비슷 |
| 테스트 | 우리 코드 전부 단위 테스트 | 같음 | 라이브러리 계약 테스트(`authenticationStoreContract`) 제공 | |

- B를 쓰려면 00-common의 승인된 계약 중 R4(동시 유예)·R5(제품별 수명)를 바꾸거나 라이브러리를 감싸야 한다. 감싸는 코드가 직접 구현보다 작지 않다.
- C는 해시·JWT라는 가장 작은 부분만 얻으면서 0.x 패키지에 묶인다. JWT는 `jose`로, 해시는 Node 내장으로 같은 일을 몇십 줄에 한다.

---

## 5. 추천 구성 (A)

```
apps/api/src/auth/
  auth.module.ts
  auth.controller.ts            login · refresh · switch-academy · session · logout
  auth.service.ts               로그인·회전·전환 흐름 (runInTransaction)
  session-state.ts              세션 state·selectable 계산 (가드와 공유, 순수 함수)
  tokens/access-token.service.ts   jose SignJWT/jwtVerify, 오류 코드 → ErrorCode
  tokens/refresh-token.ts       생성(randomBytes 32 → base64url), SHA-256
  password/password-hasher.ts   argon2id 해시·검증·needsRehash·더미 검증 (시드가 import)
  rate-limit/login-failure-limiter.ts   실패 카운터 (01-auth 6.2)
  guards/{auth,academy,admin}.guard.ts, decorators/{public,current-auth,academy-roles,allow-academy-states,admin-only}.ts
  cookies.ts                    ad_rt 설정·삭제 (Nest setCookie — maxAge 초)
```
- 패키지: `jose`(정확한 버전 고정 `6.2.19` 또는 `^6.2.19` — 구현 계획에서 결정).
- `@nestjs/authentication`은 1.0 공개 시 동시 재발급 정책·제품별 수명 지원 여부를 다시 본다(메모리 "미해결"에 기록).

## 6. 위험과 대응

| 위험 | 대응 |
|---|---|
| 직접 구현의 보안 실수(회전 경쟁, 타이밍) | DBA 3.8 `FOR UPDATE` 직렬화, 더미 해시, `timingSafeEqual`, 01-auth 5장 테스트 목록(재사용·동시·transport 불일치·만료 허용 로그아웃), QA 보안 검사 항목 |
| `crypto.argon2` 없는 Node 빌드 | 기동 시 확인 후 실패(위 3.4). 대안이 필요하면 scrypt 형식(`$scrypt$…`)을 함께 검증하도록 확장 가능(형식 접두사로 구분) |
| `jose` 메이저 변경 | 사용하는 API는 `SignJWT`·`jwtVerify`·`errors` 3개 — 감싼 서비스 1개만 고치면 됨 |

## 7. 사용자 결정 질문 (01-auth 13장과 같은 번호)
| # | 질문 | 추천 |
|---|---|---|
| Q10 | 인증 라이브러리: A jose 직접 / A' @nestjs/jwt / B @nestjs/authentication / C 부품만 | **A** |
| Q12 | 비밀번호 해시: argon2id(m=19 MiB, t=2, p=1) / scrypt(N=2^17, r=8, p=1) | **argon2id** |

## 8. 출처 (2026-12-03 확인)
- npm 레지스트리(`npm view`): `@nestjs/authentication` 0.1.8(time: created 2026-09-29, 0.1.8 2026-11-26), `jose` 6.2.19(modified 2026-11-30), `@nestjs/jwt` 12.0.5(deps `jsonwebtoken` 9.0.3), `@nestjs/throttler` 6.8.0, `vite` 8.4.1
- tarball(`npm pack`, 스크래치 폴더): `@nestjs/authentication` `dist/jwt/token.service.{js,d.ts}`, `dist/interfaces/{refresh-token-options,refresh-token-store,token,jwt-options,session,password-hasher-options}.interface.d.ts`, `dist/services/password-hasher.service.d.ts`, `dist/session/sign-in.service.d.ts`, `dist/jwt/jwt-bearer.provider.js`
- NestJS 공식 문서: https://docs.nestjs.com/security/authentication.md (claims·재사용 정책·rate limit은 throttler 담당·trust proxy)
- Node.js 문서: https://github.com/nodejs/node/blob/v24.x/doc/api/crypto.md (`crypto.argon2`, added v24.7.0)
- OWASP Password Storage Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html (argon2id m=19 MiB·t=2·p=1, scrypt N=2^17·r=8·p=1 최소 권장)
- 실행 측정: 스크래치 스크립트(scrypt·argon2id 시간, jose 서명·검증·오류 코드) — 저장소에 남기지 않음
