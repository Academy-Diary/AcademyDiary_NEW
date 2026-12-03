# 백엔드 코딩 규칙 (apps/api · packages/shared)

> 문서 상태: **승인됨 (2026-12-03)** · 담당: backend · 작성: 2026-12-03 (0-5 B5)
> 근거: `docs/backend/plans/0-5-common-infra.md`(승인 2026-12-02) 2.1-19·4.5·5장 B5, `docs/backend/api/00-common.md`, QA 보고서 `docs/qa/reports/2026-12-02-0-5-b3-http.md`(B3-5·B3-6·B3-7·B3-10·R1-C·R2-A)·`2026-12-02-0-5-b4-security.md`(Y3)·`2026-12-03-0-5-b5-tests.md`(Y1·Y2·W2), `docs/backend/decisions/orm.md` 부록 C2, backend 에이전트 정의 `.claude/agents/backend.md`(엔드포인트별 단위 테스트·권한·다른 학원 차단 테스트 — 5장).
> 이 문서는 **이미 승인된 설계를 코드에서 지키는 방법**만 모은다. 새 동작·엔드포인트를 정하지 않는다. 충돌하면 00-common·기능 명세가 우선한다.

---

## 1. 요청 검증 (Zod · 전역 검증 파이프)

| # | 규칙 | 이유 · 자동 검사 |
|---|---|---|
| 1.1 | 컨트롤러의 모든 `@Body`·`@Query`·`@Param`에 `{ schema }`를 준다. `@Req()`로 본문을 직접 읽지 않는다 | schema 없는 파라미터는 전역 파이프가 검증하지 않고 그대로 통과한다. **자동 검사**: `test/route-metadata.spec.ts`(`AppModule` 트리의 모든 컨트롤러 + e2e `TestController`). 의도적 예외는 그 파일의 `SCHEMA_ALLOWLIST`에 이유 주석과 함께 |
| 1.2 | (①) 요청 스키마에서 **경로(키 이름·위치)를 바꾸는** `transform`·`pipe`를 쓰지 않는다 (예: `z.object({ a }).transform(v => ({ b: v.a }))`, `.pipe(다른 모양)`) | 파이프는 issue의 `path`로 원본 값을 찾아 `REQUIRED`를 판정하고 `field`를 만든다(00-common 5.4). 경로가 바뀌면 `field`가 요청에 없는 이름이 된다(QA B3-5). 값만 바꾸는 `trim()`·`toLowerCase()`는 괜찮다 |
| 1.3 | (①) `refine`·`superRefine`·`transform`에 부작용(DB 조회·외부 호출·로그·전역 상태 변경)을 넣지 않는다. 존재 여부·중복 확인은 서비스에서 | 필수/선택 판정을 위해 문제 칸마다 스키마를 다시 실행한다(최대 50회, `issue-to-field-error.ts`) |
| 1.4 | (②) `z.strictObject`를 쓰면 `unrecognized_keys` 문구를 지정한다 (`z.strictObject({...}, { error: (i) => i.code === 'unrecognized_keys' ? '알 수 없는 항목이 있어요' : undefined })`) | 기본 문구에 **입력 키 이름**이 들어가 응답 `fieldErrors[].message`로 나간다(QA B3-6). 기본은 `z.object`(모르는 필드 버림, 00-common 3장) |
| 1.5 | `z.record`를 요청 스키마에 쓰지 않는다. 꼭 필요하면 키 스키마로 허용 문자를 제한한다 | 오류 `field`에 사용자가 보낸 키가 그대로 들어간다(QA R2-A) |
| 1.6 | (③) shared 스키마의 `error`에 **입력값을 쓰는 함수형 문구**를 넣지 않는다. 함수형은 issue 코드로 문구를 고르는 용도만 | 직렬화 실패 메시지(`Serialization failed: …`)는 issue 문구를 이어 붙여 로그에 남긴다(QA B3-7, `sanitize-error.ts`) |
| 1.7 | 필드 문구는 각 스키마의 `error`로. shared에서 `z.config()`를 호출하지 않는다(api만 `configureZodLocale()`) | 00-common 11.2 |
| 1.8 | 응답이 있는 핸들러는 `@SerializeOptions({ schema })`로 응답 스키마를 지정한다(스키마에 없는 필드는 빠진다) | 00-common 11.5. 자동 검사는 아직 없음(미결 — `docs/backend/memory.md`) |

## 2. 오류 · 로그

| # | 규칙 | 이유 |
|---|---|---|
| 2.1 | 서비스가 던지는 업무 오류는 `AppException(ErrorCode.X, { fieldErrors?, details? })`만 | 평면 에러 본문·status는 필터가 `error-messages.ts` 표로 정한다(00-common 5장) |
| 2.2 | 우리 코드의 `Error` 메시지에 입력값·식별자·SQL·접속 정보를 넣지 않는다 | 필터는 그 밖 오류의 스택 프레임만 남기지만, 메시지 규칙이 전제다 |
| 2.3 | (⑤) 로그에 오류를 넣을 때는 `summarizeErrorForLog(error)`를 거친 값을 넣는다. params에 Error를 중첩해 넣지 않고, 클래스 인스턴스(엔티티·연결·설정 객체)도 넣지 않는다 — 필요한 필드만 꺼내 plain 값으로 | `AppLogger`의 방어선(규칙을 대신하지 않음): ① plain object·배열·**Map(키·값)·Set** 안의 Error를 **깊이 5**까지 요약(넘는 컨테이너는 통째로 `[생략: 깊이 초과]` — Error가 없어도 생략됨, 순환은 `[생략: 순환 참조]`) ② Date·RegExp는 그대로 ③ **그 밖의 클래스 인스턴스(Buffer·URL 포함)는 `[객체: 이름]`으로만** 남긴다 — Nest는 plain object가 아닌 값을 json 형식에서도 `util.inspect` 원문으로 넣어 안의 Error 메시지·`sqlMessage`·비공개 필드가 그대로 나가기 때문(QA B5 Y1). 열거 가능한 자기 속성만 재귀하는 안은 Error가 아닌 비밀값(접속 설정 등)과 비열거 필드를 막지 못하고, inspect 결과를 예측하기 어려워 택하지 않음 ④ getter는 부르지 않고 `[생략: getter]`, 읽기·요약 실패는 `[생략: 읽기 실패]`, 정리·출력 전체가 실패하면 `[로그 정리 실패]` 한 줄 — **로그 호출은 절대 던지지 않는다**(QA B5 Y2) |
| 2.4 | 메시지 자리의 Error 요약은 `params.error`, 호출자가 `error` 키를 이미 썼으면 `params.messageError`에 남는다 | 둘 다 남는다(B5). 호출자는 `messageError` 키를 쓰지 않는다 |
| 2.5 | 로그에 쿼리 파라미터·요청 본문·쿼리 문자열·비밀값·`DrizzleQueryError`의 `message`·`stack`·`params`를 넣지 않는다. DB 오류는 errno·code·sqlState만 | 00-common 15.3, QA Q-1 |

## 3. 요청 제한 (throttler)

- 제한할 경로에 `@UseGuards(AppThrottlerGuard)` + `@Throttle({ [APP_THROTTLER]: { limit, ttl } })`(ttl 밀리초)를 **함께** 붙인다. 전역 가드는 없다(00-common 14장).
- 빠뜨리면 첫 요청에서 500. **자동 검사**: `test/route-metadata.spec.ts`가 가드(클래스·인스턴스·하위 클래스, 메서드·클래스 단위)가 있는 모든 경로에 `default` limit·ttl 메타데이터가 있는지 확인한다. 예외는 `THROTTLE_ALLOWLIST`(지금은 e2e의 `TestController.throttledUnconfigured` 1개).
- `@nestjs/throttler`의 기본 `ThrottlerGuard`를 직접 붙이지 않는다(수치 없는 default throttler 때문에 500, `Retry-After`·`RATE_LIMITED` 형식도 빠짐). 같은 파일이 검사한다(QA B5 W2). `@SkipThrottle()`과 가드를 함께 쓰는 경로가 생기면 허용 목록에 이유와 함께 넣는다.

## 4. DB · 트랜잭션 (Drizzle 0.45 · MariaDB)

- 트랜잭션은 `runInTransaction`만(READ COMMITTED, 1213·1020 최대 3회 재시도, 1205는 재시도 안 함). 콜백 안에서 외부 부수효과(푸시·메일·파일) 금지 — 재시도로 여러 번 실행된다.
- `runInTransaction`에는 최상위 `Database`만 넘긴다(tx를 넘기면 컴파일 오류 + 런타임 TypeError). 트랜잭션 안의 하위 함수는 `DbOrTx`로 받는다.
- `db.query`(관계형 쿼리 API) 금지(MariaDB LATERAL 미지원). `drizzle()`에 `schema`·`mode`를 넘기지 않는다.
- `drizzle-kit push/pull` 금지. 스키마·마이그레이션은 DBA 소유 — 필요하면 요청으로 올린다.
- `SUM`·`AVG`는 `.mapWith(Number)`, NULL 가능 집계는 `coalesce`.
- errno는 `getDbErrno()`로(`DrizzleQueryError.cause.errno`).
- 세션 상한 `max_statement_time = 10`초는 SELECT만이 아니라 모든 문장에 적용된다(1969 → 503).
- 환경변수는 `src/db/env.ts`(DB)·`src/config/app-config.ts`(앱)로만 해석한다. 빈 문자열 = 미설정.

## 5. 테스트

| 종류 | 위치 · 실행 | 규칙 |
|---|---|---|
| 단위 | `src/**/*.spec.ts`, `test/**/*.spec.ts` · `pnpm test` | **DB 없이** 통과해야 한다. `test/setup/unit-env.ts`가 `DATABASE_URL`·`TEST_DATABASE_URL`을 닫힌 포트(`127.0.0.1:1`)로 고정한다(QA Q-12) — 실수로 접속하면 즉시 `ECONNREFUSED` |
| e2e | `test/**/*.e2e-spec.ts` · `pnpm test:e2e`(루트, turbo) 또는 `pnpm --filter @academy/api test:e2e` | 실제 `academy_test`(Docker 로컬 MariaDB). 안전장치: `<이름>_test` + 로컬 호스트만. 파일 직렬. 만든 행·테이블만 정리, 정리는 `try/finally`로 `app.close()` 보장 |

- e2e 앱은 `test/support/test-app.ts`의 `createTestApp()`으로 만든다(운영과 같은 `configureApp`·`initApp`, 테스트 전용 컨트롤러 주입). 예외: 앱 생성 실패 자체를 확인하는 테스트(`db.e2e-spec.ts`의 fail fast)는 모듈만 컴파일한다.
- 테스트 전용 경로는 `TestController`에만 둔다. 운영 `AppModule`에는 넣지 않는다.
- 모든 엔드포인트에 단위 테스트, 권한 없는 접근·다른 학원 데이터 접근 차단 테스트 필수.
- 시간 의존 테스트는 벽시계 대신 가짜 시계·작업량 기준으로 검사한다.
- 로그 노출 검사는 출력 전체 문자열(`captureOutput()`) 또는 `util.inspect(error, { showHidden: true })` 기준.
- turbo `test:e2e`는 캐시하지 않고, api(`apps/api/turbo.json`)는 셸의 `TEST_DATABASE_URL`·`ALLOW_REMOTE_TEST_DB`·`DATABASE_URL`·`MARIADB_*`·`DB_NAME`만 통과시킨다(`.env` 파일은 `loadLocalEnv()`가 직접 읽는다).

## 6. 의존성 · 기타

- (④) api의 `zod`는 `dependencies`(`catalog:`)에 둔다 — `src/config/app-config.ts`·`src/common/validation/zod-locale.ts`가 런타임에 쓴다(QA B3-10 종결). 버전은 루트 catalog 하나로 맞춘다.
- lint 범위: api `src/ test/ vitest.config.ts vitest.config.e2e.ts`, shared `src/ test/ vitest.config.ts`(QA Q-14). `drizzle.config.ts`는 DBA 동의 후 추가(미결).
- ESM: 상대 import는 `.js`, `__dirname` 대신 `import.meta.dirname`. TypeScript `~6.0.3`.
- 주석·문서는 한국어.
