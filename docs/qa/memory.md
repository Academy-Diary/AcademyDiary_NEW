# QA 메모리

## 현재 상태
- 2026-12-01: Drizzle PoC(`poc/drizzle` @ `f8d2991`) 코드 리뷰 완료 — 🔴0 🟠2 🟡12, 설계 이슈 3. 보고서 `docs/qa/reports/2026-12-01-poc-drizzle.md`
- 2026-12-01: 재검사 1회차(PR (b)안, 미커밋 변경) — 🔴0 🟠0, 새 🟡5. **PR 생성 가능.** 같은 보고서 "재검사 1회차" 절
- 2026-12-01: 재검사 2회차(Copilot 리뷰 반영, HEAD b31ea19 + 미커밋) — 🔴0 🟠0 새 🟡2(M1·M2). N2·N4 해소, N3 재발(PM). **커밋 가능.** 같은 보고서 "재검사 2회차" 절
- 2026-12-02: 0-5 B1(shared 기반, 미커밋) 검사 — 블로커0 주요0 경미6 참고5, 설계 이슈 3(D-1 coerce 관대함, D-2 00-common 문서 동기화, D-3 MEMBERSHIP_INACTIVE↔state). **통과.** 보고서 `docs/qa/reports/2026-12-02-0-5-b1-shared.md`
- 2026-12-02: B1 재검사 1회차 — B-1~B-6·D-1(십진수 숫자열 `positiveIntParam`)·agy 반영 확인, 새 🟡 R1-1(`'0'`→INVALID_FORMAT vs 0→OUT_OF_RANGE). **통과.** 같은 보고서 "재검사 1회차" 절
- 2026-12-02: 0-5 B2(DB 기반, `feat/0-5-b2-db` 미커밋) 검사 — 블로커0 주요2(B2-1 잘못된 URL이면 ERR_INVALID_URL `input`에 비밀번호 원문 로그, B2-2 maxIdle=connectionLimit이라 idleTimeout 무효) 경미3. M1·N5·Q-9 해소, Q-7 부분. **수정 필요.** 보고서 `docs/qa/reports/2026-12-02-0-5-b2-db.md`
- 2026-12-02: B2 재검사 1회차 — B2-1·B2-2·B2-5·agy 2~7 해소, 새 🟡 R1-1(e2e 주석 타이머 주기) R1-2(connectionLimit≤2면 maxIdle=limit로 유휴 정리 꺼짐) R1-3(.env.example 쿼리 불가 안내) ⚪ R1-4(URL 쿼리 거부 → drizzle-kit generate·check도 실패, 실서버 TLS는 ssl 옵션·dbCredentials 객체 필요). **통과.** 같은 보고서 "재검사 1회차" 절
- 2026-12-02: 0-5 frontend PR A(worktree agent-a71f3bb0aae8a391c) 검사 — 블로커0 주요2(A-1 brand-outline 배지 점선→설계 실선, A-2 Banner 닫기 28px<모바일 44) 경미9 참고6, 설계 확인 4. **수정 필요.** 보고서 `docs/qa/reports/2026-12-02-0-5-a-ui.md`
- 2026-12-02: PR A 재검사 1회차 — 13건 모두 확인, **통과** (🟡1 R1-A watch CSS 전체 삭제 후 복사, ⚪6). B-1(test:e2e·Playwright) PM 결정 대기, 설계 확인 Z-1~Z-4(Pretendard Variable 표기, on-inverse 흰색 투명도, 비색상 토큰 이름 등록, 웹뷰 확대 허용). 보고서 같은 파일 "재검사 1회차" 절
- 2026-12-03: 0-5 frontend PR B(worktree fe-b, `feat/0-5-b-web` 미커밋) 검사 — 🔴0 🟠3(B-1 시작 단계 오류가 `_app` defaultErrorComponent로 전체 화면 틀·main·h1 없이 표시, B-2 재발급 403 CSRF가 7.15.2와 다름(시작=로그인 화면이어야 함 → L-S3a/L-S4), B-3 api 2초 성능 테스트가 병렬 `pnpm test` 3회 중 2회 실패) 🟡11 ⚪6, 설계 이슈 6(D-1 학원 반려 소속 표시, D-2 L-S6b 다른 학원 선택 조건, D-3 새로고침 실패 안내, D-4 비운영자 /admin, D-5 상태 아이콘, D-6 사용 중 CSRF 배너 범위). **수정 필요.** 보고서 `docs/qa/reports/2026-12-03-0-5-b-web.md`
- 2026-12-03: PR B 재검사 1회차 — B-1·B-2·B-4~B-15·agy 4건 해소 확인(탐침 P1~P12 재실행, 빌드 MSW 0건). B-3은 PR #11 `8254ab7`(병합 후 병렬 `pnpm test` 확인 필요). 새 ⚪ R1-1 web tsconfig Prettier, R1-2 사용 중 재발급 403 뒤 옛 토큰 남아 다시 시도 반복(1-1), R1-3 재조회 실패 시 세션 요청 4회, R1-4 승인 계획 문서에 구현 기록 추가(turbo "PM 결정" 확인 필요). **통과.** 같은 보고서 "재검사 1회차" 절
- 2026-12-03: 1-1 D1 `0000_account_core`(worktree feat-1-1-d1-account-core 미커밋) 검사 — 🔴0 🟠0 🟡3(Y-1 DB 제약 거부 실측 테스트 없음, Y-2 FK 자동 인덱스가 ix_와 중복 남는지 확인 필요, Y-3 `ck_auth_session_expiry` 때문에 만료 세션 픽스처는 created_at 명시) ⚪5, 설계 이슈 S-1(병합 전 academy_test 적용 실측 여부) S-2(전화번호 CHECK 범위·8자리 대표번호). **통과, 코드 재검사 불필요**(적용 후 4.3 출력 대조). 보고서 `docs/qa/reports/2026-12-03-1-1-d1-account-core.md`
- 2026-12-03: D1 재검사 1 — DBA가 academy_test에 ① 적용·실측(R1~R19). QA 읽기 전용 조회로 CHECK 13·FK 9(CASCADE 2)·bin 5·인덱스(중복 FK 인덱스 없음)·행 0·이력 1 확인. Y-2·Y-3·S-1 해소, Y-1은 e2e 회귀 테스트만 tester 이관, N-5(globalSetup migrate 경로 미실행) 확인 필요. **통과.** 새 ⚪ CHECK 괄호 정규화(왼쪽 결합이라 같은 뜻), 롤백 후 AUTO_INCREMENT 증가
- 2026-12-03: 1-1 PR A1(shared 인증 스키마, worktree `feat-1-1-a1-shared-auth` 미커밋) 검사 — 🔴0 🟠0 🟡3(Y-1 공백만 loginId → TOO_SHORT vs 명세 REQUIRED, Y-2 테스트 누락 BODY expiresAt null·중첩 session, Y-3 refreshToken `''` 있음/없음 판정) ⚪6, 설계 이슈 S-1(로그인 30/128자 초과 문구 = Zod 기본 "string이 너무 큽니다"). 708줄. **통과, 재검사 불필요.** 보고서 `docs/qa/reports/2026-12-03-1-1-a1-shared.md`. A6·A7 때 Y-1·Y-3·W-3(빈 본문 undefined) 확인, F1 때 8장 차이표(selectable·refreshTransport·activeAcademyId 픽스처) 확인
- 2026-12-03: A1 재검사 1 — Y-1(파이프 공통: 공백뿐=빈 문자열, 00-common 5.4)·Y-2·Y-3(''=본문에 있음)·S-1(30/128 초과 문구)·W-3(prefault) 해소, 804줄. 새 ⚪ R1-a REQUIRED+다른 검사 문구, R1-b S-1 문구·maxLength가 designer·frontend 계획에 없음(PM), R1-c 이력 순서, R1-d z.input undefined. **통과, 재검사 불필요.** A6·A7: '' 토큰·빈 본문 e2e
- 2026-12-03: 0-5 PR C1-1(app-core 모바일 판정·픽스처, worktree feat-0-5-c1-mobile-web 미커밋) 검사 — 🔴0 🟠0 🟡3(Y-1 픽스처 주석 '키=시나리오 이름' 거짓, Y-2 모바일 운영자 NO_ACADEMY 픽스처 없음, Y-3 0-5 계획에 C 나누기·C1-1~4 구현 기록 없음) ⚪4(L-S6d·selectable은 F1 뒤 rebase, REJECTED 테스트, 내보내기 순서). **통과, 재검사 불필요.** 보고서 `docs/qa/reports/2026-12-03-0-5-c1-1-app-core.md`
- 2026-12-03: C1-1 재검사 1 — Y-1~Y-3·I-3·I-4 해소, I-1·I-2는 F1 rebase로 이월(PM 결정, 0-5 계획 기록). 새 ⚪ R1-1 수정분 미스테이지(커밋 전 git add 필요). **통과, 재검사 불필요.** 같은 보고서 "재검사 1" 절
- 2026-12-03: 1-1 PR A2(설정·해시, worktree `feat-1-1-a2-config-hash` 미커밋) 검사 — 🔴0 🟠0 🟡4(Y-1 `TRUST_PROXY` `/1` 두 개로 모두 신뢰 통과(production도, 실측 req.ip=위조값), Y-2 첫 `verifyDummy` 23ms vs 12ms(더미 해시 지연 생성)·reject 캐시, Y-3 `needsRehash`가 p 무시, Y-4 `TestController` `GET __test/ip` 미사용) ⚪6, 설계 이슈 S-1(CIDR 최소 접두사). A2a ~623 / A2b ~387줄(main.ts hunk 분할 필요). **통과, 재검사 불필요.** 보고서 `docs/qa/reports/2026-12-03-1-1-a2-config-hash.md`. A3: 설정 객체 로그(I-3), A5~A7: 컨트롤러 모듈은 정적 imports(I-4), A6: 더미 예열(Y-2)
- 2026-12-03: 1-1 F1(app-core 계약 교체, worktree 미커밋) 검사 — 🔴0 🟠2(O-1 사용 중 재발급 403 뒤 access 삭제 → 다음 메뉴 이동이 재발급 없이 /login(화면 2.8 위반·회귀), O-2 web이 `onActiveAcademyChanged` 미연결) 🟡3 ⚪5, 설계 확인 Z-1(활성 학원 변경 시 캐시 비움 여부). 이월 0-5 B R1-2·C1-1 I-1·I-2 해소. PR 782줄(docs 제외). **수정 필요, 재검사 1회.** 보고서 `docs/qa/reports/2026-12-03-1-1-f1-contracts.md`
- 2026-12-03: F1 재검사 1 — O-1(403 때 access 유지 + `accessStale`, 다음 요청은 재발급부터)·O-2/Z-1(캐시 비움 + 세션 재조회)·Y-1·Y-3 해소, Y-2 일부(403·409·429 MSW는 F2), Retry-After F2 이동 무변화 확인. 새 ⚪2, 설계 확인 Z-2(학원 바뀐 재발급 뒤 원요청 재전송 — aid 기준 변경 요청이 다른 학원에 반영될 수 있음, 첫 aid 기준 변경 API 전에 결정). 968줄. **통과, 재검사 불필요.** 새 파일 refresh-recovery.test.tsx 미추적(커밋 때 add)
- 2026-12-03: 1-1 PR D2 개발용 시드(worktree feat-1-1-d1-account-core, 브랜치 feat/1-1-d2-seed 미커밋) 검사 — 🔴0 🟠0 🟡5(Y-1 teacher_leaving 수동 SQL·상태표 문서 없음, Y-2 시각 순서(joined<ack, created_at=실행 시각), Y-3 seedAdmin 역할 미검사·고정 이메일 1062 안내 없음, Y-4 기대 state 판정 함수 대조 테스트 없음(A4), Y-5 역할 리터럴) ⚪8, 설계 이슈 S-1(샘플 '일부만 있으면 오류' 편차 기록) S-2(동의 대기 학생 소속 상태 — 1-4). 15계정 기대 state 재계산 전부 일치. ~775줄. **통과, 재검사 불필요.** 보고서 `docs/qa/reports/2026-12-03-1-1-d2-seed.md`. A4 때 Y-4 확인
- C1-2~C1-4 때 확인: Y-1~Y-3 반영, F1 병합 순서(selectable·MEMBERSHIP_INACTIVE 픽스처), 모바일 원장·강사 전용 상태 → L-S9 방어(/status)
- 2026-12-03: 0-5 PR C1-2(mobile-web 기반·시작 흐름, worktree feat-0-5-c1-mobile-web 미커밋, 안 G — 오류 화면은 C1-3) 검사 — 🔴0 🟠0 🟡2(Y-1 C1-3·C1-4용 도우미 미사용 코드, Y-2 ROLE_LABEL·isMobileRoleValue 중복) ⚪8, 설계 확인 Z-1(/status 자리 문구 '학원 상태 안내 … Phase 0-5'). F1 콜백 3개 웹과 동일 연결, 탐침 P1로 onActiveAcademyChanged 확인. 946줄. **통과, 재검사 불필요.** 보고서 `docs/qa/reports/2026-12-03-0-5-c1-2-mobile-base.md`
- C1-3 때 확인: TanStack 기본 오류 화면 해소(_app·/status 경로 errorComponent·[다시 시도]·한국어 — C1-2 I-1), refresh-recovery 회귀 테스트 복원(I-4), Y-1 도우미 실제 사용. M1: mobile-web Vite `xfwd`(I-2). M2: 시작 로딩 AU-C1(I-3 — 지금은 _app 카드 스켈레톤)
- C1-4 때 확인: 모바일 원장·강사 전용 상태 → L-S9 방어(/status), Z-1 자리 문구 교체
- PR C·1-1 때 확인: B-3 병합 후 병렬 test, R1-2(사용 중 재발급 거부 배너·토큰 정리), D-1~D-5 designer 확정 반영, B-14 실기기 읽힘, N-2 Web Locks 대기
- PR B·C 검사 때 확인: 로딩 라이브 영역(B-3), IconButton 툴팁 기본값(B-6), turbo test:e2e·Playwright 계산 스타일 비교(B-1), 글꼴 CSS 크기 결정(B-8), expo-doctor(react-dom 선언)
- 2026-12-02: 0-5 backend B3(HTTP 기반, 메인 폴더 feat/0-5-b3-http) 검사 — 🟠1(B3-1 필수/선택 재검증 O(n²): null 2만 개 100KB 본문 → 130초 이벤트 루프 정지, fieldErrors 상한 없음) 🟡4 ⚪6, 설계 이슈 3(S-1 1969→503, S-2 임시 문구 3개, S-3 root field ''). **수정 필요.** 보고서 `docs/qa/reports/2026-12-02-0-5-b3-http.md`. 이월 Q-1·B2-3·B2-4·R1-1 처리 확인
- 2026-12-02: B3 재검사 1회차 — 12건 해소 확인(null×20000 130초→24ms, 로거 방어선, no-store 대소문자, CORS 순서 실측). 새 🟡 R1-1: 재검증 캐시(인덱스→*)가 union·refine·튜플 원소별 필수 여부를 섞음(순서 의존) — 상한 50으로 이미 재검증 ≤50회라 캐시 불필요. **통과**(R1-1 수정 권장). 같은 보고서 "재검사 1회차" 절
- 2026-12-02: B3 재검사 2회차 — R1-1 캐시 제거 확인(4케이스 정상), 1969·1205→503(1205 재시도 대상 아님 — 충돌 없음), 임시 문구·field ''·ko 로캘(입력값 0건 실측)·00-common 5.5 일치. **통과, 재검사 불필요.** 새 ⚪ record 키가 field에 노출, ko 문구 영문 타입명
- 2026-12-02~03: 0-5 B4(보안 기반, feat/0-5-b4-security 미커밋) 검사 — 🔴0 🟠0 🟡4(Y1 큰 PORT 영문·중복 issue, Y2 CORS 항목 번호가 빈 항목 제외, Y3 @Throttle 누락이 요청 때만 500 → B5 메타데이터 검사, Y4 AppConfig DI 미등록·nodeEnv 미사용) ⚪7, 설계 이슈 S-1(Vite 프록시로 개발 중 IP 제한 한 버킷) S-2(계획 편차 ①~⑤ 승인 기록). **통과.** 보고서 `docs/qa/reports/2026-12-02-0-5-b4-security.md`. B3-8 해소
- 2026-12-03: B4 재검사 1회차 — Y1·Y2·W3·W6·agy#1·#3·#4 해소(실서버 실측), Y4·편차 ①~⑤ 계획에 기록. 새 ⚪ R1-1(NODE_ENV trim: AppConfig는 trim, env.ts는 정확 비교 → ' production '이면 .env 읽음) R1-2(00-common 상단 상태 표기 미갱신 — PM) R1-3(spec try/catch). **통과, 재검사 불필요.** B5 확인: Y3 @Throttle 메타데이터 검사, agy#2 AppLogger 중첩 Error
- 2026-12-03: 0-5 B5(테스트·규칙, worktree chore-0-5-b5 미커밋) 검사 — 🔴0 🟠0 🟡2(Y1 AppLogger가 Map·Set·클래스 인스턴스 안 Error를 Nest inspect로 원문 출력(json도), Y2 getter 던지는 plain object 로그 시 로거가 예외 — B5 회귀) ⚪6. Q-12·Q-14·B4 Y3·B3-10·R2-A·agy B4 #2 해소. **통과, 재검사 불필요.** 보고서 `docs/qa/reports/2026-12-03-0-5-b5-tests.md`. PM 확인: Docker 끈 pnpm test 기준(W3), academy_test 테이블 7개 출처(W5), conventions 승인
- 2026-12-03: B5 재검사 1 — Y1(Map·Set 재귀, 그 밖 인스턴스 `[객체: 이름]`)·Y2(getter 미호출·최상위 getter는 getContextAndMessagesToPrint 재정의·로그 호출 무예외)·W2(기본 ThrottlerGuard 검사)·W6 해소 실측. 새 ⚪ R1-1(최상위 Proxy params 표식 없이 빠짐) R1-2(심볼 키 미출력). **통과, 재검사 불필요.** 같은 보고서 "재검사 1" 절
- 1-1 검사 때 확인: throttler 실패만 세기·키 2종(W7), trust proxy를 켜면 XFF 우회 회귀 테스트, AppConfig 주입(Y4), 파일 제공 시 CORP same-origin(W2)
- (B3에서 확인 완료 — R1-1 통일, 같은 칸 첫 issue만, 원본 값 기준 REQUIRED 판정 동작) 기존 메모: R1-1 코드 불일치, 같은 칸 중복 fieldErrors(B1 B-2), REQUIRED 판정이 coerce 스키마의 ''/null(→0→too_small)을 원본 값으로 판정하는지
- 미해결로 추적할 것 (정식 구현 첫 PR에서 재검사): Q-1(B3에서 필터 경로 해소, Nest 내부 로그 경로는 B3-2로 추적), N5(main.ts loadLocalEnv가 ESM import 평가 뒤 실행 — 모듈 최상위 env 읽기 금지), Q-7(풀 설정·기동 확인), Q-12(단위 테스트 DB 차단), M1(drizzle.config가 DB_NAME 오류를 삼킴)
- 설계 이슈 D-2(교차 학원 참조)·D-3(login_id 대소문자)는 Phase 0~1 스키마 제안서에서 결정 여부 확인

## 반복되는 문제 유형 (검사 시 우선 확인)
- **TanStack Router 오류 위치**: 레이아웃 경로(`_app` 등) `beforeLoad` 오류는 root `errorComponent`가 아니라 그 경로의 오류 컴포넌트(`defaultErrorComponent`)가 그린다 → "시작 단계 전체 화면" 의도가 빠지기 쉽다. 시작 오류 시나리오를 브라우저로 열어 틀·main·h1 확인
- **리다이렉트 쌍방 조건**: A→B, B→A 리다이렉트 조건이 서로 여집합인지(잘못된 데이터에서 "Too many redirects")
- **스크롤 컨테이너가 window가 아닐 때**: 라우터 scrollRestoration·스크롤 그림자가 안쪽 컨테이너를 놓침
- **fetch 시간 초과 신호가 본문 읽기에도 걸림**: 본문 읽기 실패를 NetworkError로만 바꾸면 시간 초과가 오분류
- **`path.join(dir, outDir)`**: outDir이 절대 경로면 잘못 이어 붙음 → `resolve`
- **벽시계 기준 성능 테스트**: turbo 병렬 실행에서 불안정 — 작업 수가 늘면 다른 패키지 테스트가 깨질 수 있음. 기본 병렬과 `--concurrency=1`을 모두 여러 번 실행
- 승인 문서의 하위 절(예: design-system 7.15.2 CSRF)이 계획서에 언급되지 않아 구현에서 빠지는지 — 계획서만이 아니라 디자인 문서 "0-5 확인 반영" 항목 전체를 대조
- **DB 오류 로그의 개인정보**: Drizzle `DrizzleQueryError` 메시지에 `params` 값이 들어간다. 전역 예외 필터가 params를 제거하는지 매번 확인
- **트랜잭션 헬퍼 우회/중첩**: 직접 `db.transaction` 호출, `runInTransaction(tx, ...)` 중첩, 콜백 안 외부 부수효과(푸시 등)
- **학원 경계**: FK만으로는 다른 학원 소속 참조를 막지 못함 → 서비스에서 academy_id 일치 검증하는지 확인 (설계 이슈 D-2 결정 대기)
- **SUM/AVG**: `.mapWith(Number)` 누락, NULL 처리
- **raw SQL UPDATE**: `updated_at` 직접 설정 여부 (`$onUpdate`는 Drizzle UPDATE에서만 동작)
- **PoC/임시 코드 산출물 포함**: `tsconfig.build.json` exclude 확인
- 공용 상수 대신 문자열 리터럴 역할값(`'PARENT'` 등)
- **미커밋 요구사항·문서 변경 혼입**: PR 대상이 작업 폴더일 때 `docs/pm/requirements.md`, `docs/designer/` 등 범위 밖 변경이 섞였는지 `git status`로 확인
- **env 로드 순서**: ESM import 끌어올림 때문에 `main.ts`의 `loadLocalEnv()`보다 모듈 평가가 먼저 → 모듈 최상위 `process.env` 읽기 grep
- **예외를 통째로 삼키는 catch**: 새 검증을 추가하면 기존 `catch {}`(예: drizzle.config `databaseUrlOrEmpty`)가 그 오류도 숨기는지 확인
- **메모리·문서의 커밋 해시·완료 표기**: 에이전트 메모리의 커밋 참조·체크박스가 실제와 맞는지
- **zod coerce 관대함**: `z.coerce.number()`는 `0x1F`·`1e2`·앞뒤 공백·`true`·`[5]`를 숫자로 통과시킴. 숫자 쿼리·경로 변수 스키마마다 확인
- **zod 4 `.int()` + `.max(MAX_SAFE_INTEGER)` 중복**: issue 2개 → 같은 칸 fieldErrors 중복
- **shared 스키마의 영문 기본 문구**: `error` 없는 `.max()` 등 → fieldErrors에 영문 노출
- **테스트 이름과 내용 불일치**: "A·B면 거부" 이름인데 A만 검사
- **비밀정보 노출은 message·stack만 보지 말 것**: Node `ERR_INVALID_URL`은 `input` 속성에 URL 원문(비밀번호 포함), Nest ExceptionHandler가 inspect로 속성까지 출력. 실제 프로세스 로그를 grep하거나 `util.inspect(error)`로 검사
- **mysql2 유휴 정리**: 타이머 주기는 고정 1000ms, `maxIdle` 초과분은 idleTimeout과 무관하게 즉시 정리, `maxIdle >= connectionLimit`이면 타이머 자체 없음 (pool.js:50, 321-343)
- **설정값 테스트 ≠ 동작**: mysql2 `idleTimeout`은 `maxIdle < connectionLimit`일 때만 동작(lib/base/pool.js:50). 풀 옵션은 동작으로 확인
- **UI 공용 컴포넌트 크기가 제품 토큰을 안 따름**: web·mobile 공용 컴포넌트의 고정 rem 크기 → 모바일 44×44 터치 영역 위반 여부
- **설계 문서 최신본 위치**: designer 미커밋 변경이 메인 폴더에만 있을 수 있음 → worktree 사본과 diff 후 최신본 기준으로 대조
- **라이브 영역**: role=status/alert를 내용과 함께 새로 마운트하면 읽히지 않을 수 있음(영역 상시 + 내용 변경이 안전)
- **문서 상태 표기**: 코드 주석이 "승인됨"을 근거로 드는 문서의 상단 상태가 갱신됐는지
- 접근성 수정(라이브 영역 지연 등)은 jsdom으로 "영역 먼저" 구조만 확인 가능 → 실제 스크린리더 읽힘은 tester 실기기 시나리오로 넘긴다. 비차단 로드처럼 성능 수정은 크기뿐 아니라 표시 시점·CLS 측정 여부를 확인
- 라이브러리 기능을 "다시 구현"한 곳은 부모가 가진 보호 장치(예: Nest 파이프 maxErrorMessagesLength)가 빠졌는지 확인 — 입력 크기에 비례하는 반복 작업은 실측(B3-1)
- 로그 정리를 "예외 필터 한 곳"에 두면 Nest 내부 로그(RouterResponseController 등)가 우회한다 → 로거 단 방어선 여부 확인(B3-2). Express 라우팅은 대소문자 무시 → 경로 문자열 비교 미들웨어는 대문자 경로로 확인(B3-3)
- 성능 수정에 "캐시·일반화 키"가 들어오면 정확성 회귀(원소별로 다른 결과를 하나로 묶음)를 먼저 의심하고, 상한만으로 이미 경계가 생기는지 확인(B3 R1-1)

- **설정 검증 오류 경로**: 앱 로캘(`configureZodLocale`) 설정 전에 도는 Zod 검증은 `error` 없는 검사가 영문으로 나온다(B4 Y1). 값 대신 번호로 알리는 오류는 번호 기준(필터 전/후)을 확인(B4 Y2)
- **"실수하면 500" 장치**: 요청 시점에만 드러나는지 → 메타데이터 검사로 기동/테스트 때 잡게 권장(B4 Y3)
- **같은 환경변수를 두 곳에서 판정**(예: NODE_ENV — AppConfig vs env.ts): trim·대소문자 규칙이 같은지 확인(B4 R1-1)
- **로그 방어선 재귀 정리**: plain object만 재귀하면 Map·Set·클래스 인스턴스는 Nest ConsoleLogger가 json 형식에서도 `util.inspect` 문자열로 넣어 Error 원문이 샌다. `Object.entries` 재귀는 getter를 호출해 로거가 예외를 던질 수 있음(기본 ConsoleLogger는 안 던짐) — 둘 다 실측(B5 Y1·Y2)
- **레이트 리밋 키**: `req.ip`가 프록시(Vite·실서버) 뒤에서 하나로 묶이는지, trust proxy 설정 시 XFF 위조 우회 여부
- **"모두 신뢰" 거부 규칙의 우회**: `/0`만 막으면 `/1` 두 개(0.0.0.0/1,128.0.0.0/1)로 같은 효과 — 목록 합집합 기준으로 확인(A2 Y-1)
- **지연 생성 캐시(`??=` Promise)**: 첫 호출 비용 차이(타이밍 오라클)·reject가 영구 캐시되는지(A2 Y-2)

- **마이그레이션 PR**: 선언(spec·스냅샷)만 검사되고 CHECK·복합 FK가 실제 DB에서 거부하는지는 적용해야 안다 → 병합 전 적용 실측 여부를 확인. drizzle-kit은 FK(ALTER)를 CREATE INDEX보다 먼저 붙여 FK 자동 인덱스가 생길 수 있음. `A > created_at` 같은 CHECK는 테스트 픽스처 함정

- **MariaDB CHECK 정규화**: `information_schema.CHECK_CONSTRAINTS.CHECK_CLAUSE`가 괄호를 빼고 저장 → 결합 순서로 뜻이 바뀌지 않는지 보고, 위반 실측으로 확인
- **trim + min(1)의 공백만 입력**: api 변환은 원본 값으로 REQUIRED 판정 → `'   '`는 TOO_SHORT. 명세가 REQUIRED라 쓰면 어긋남(1-1 A1 Y-1)
- **변환 뒤 검사하는 형식 규칙**: `toLowerCase()` 후 ASCII 정규식이면 켈빈 기호(U+212A)→k 통과. 정규화 순서 확인
- **shared 응답 스키마 교체 시 MSW 픽스처**: 새 필수 필드(판별 키 등)가 기존 픽스처를 파싱 실패시키는지 — 교체 PR에 픽스처 갱신 포함 여부

- **파이프 공통 규칙 변경**: 한 기능 때문에 바꾼 변환 규칙이 다른 칸(경로 변수·enum·number)의 코드를 바꾸는지 표로 실측(A1 R1-2)
- **사용자 결정 문구**가 api 명세에만 들어가고 designer 문구표·frontend 계획에 빠지는지 grep
- **픽스처·시나리오 이름 대응 주석**: 픽스처 키(camelCase)와 `?mock=` 시나리오 이름(케밥)이 1:1이라는 주석이 실제와 맞는지 — tester가 그대로 씀(C1-1 Y-1)
- **PR 재분할**: 승인 계획의 PR 표와 실제 나눔이 다르면 계획 문서 구현 기록이 있는지(memory에만 있는 경우 많음)

- **토큰을 지우는 수정의 부작용**: "로그인 상태 = 메모리 토큰 있음" 판정(web `auth.isSignedIn`·`requireSession`)이 있으면 토큰 삭제가 곧 로그아웃처럼 동작한다 → 삭제 뒤 경로 이동을 탐침(F1 O-1)
- **app-core 콜백 추가 PR**: 새 콜백(`onXxx`)을 만들고 앱(web·mobile-web)에서 연결했는지 `createApiClient` 호출부 grep — 연결 담당 PR이 계획 표에 없으면 빠진다(F1 O-2)

- **재발급 뒤 원요청 재전송**: 재발급이 다른 학원(`activeAcademyId`)을 돌려줘도 원요청(특히 POST)을 새 토큰으로 다시 보내는지 — 학원 경계(F1 Z-2)

- **시드·운영 스크립트 가드**: production·DB 이름·호스트 검사를 빌드한 CLI로 실측(대소문자 NODE_ENV, 인코딩된 DB 이름 `%5F`, `localhost.`·`127.1`·IPv4-mapped, URL 쿼리). 호스트 검사는 SSH 터널을 못 막음. "멱등"은 같은 키의 다른 역할 행·고정 UNIQUE 값(이메일) 충돌까지 확인(D2 Y-3)
- **샘플 데이터 시각**: DB 기본값 created_at(실행 시각)과 상대 시각(joined_at 등)이 섞이면 순서가 뒤집힘(D2 Y-2)
- **코드 주석이 가리키는 문서**("보고서의 …")가 실제로 있는지 grep(D2 Y-1)
- **병렬 테스트 부하**: 앱 테스트 수가 늘면(예: mobile-web 2→13) 변경 밖 web·api 시간 의존 테스트가 turbo 병렬에서 간헐 실패 — 병렬 여러 회 실행해 변경 밖 실패인지 구분(C1-2 I-5)
- **PR 분할 뒤 남은 도우미**: 경계를 옮긴 PR(안 G 등)에서 옮긴 화면이 쓰던 도우미(라벨 표·onBack·reset 등)가 남아 미사용인지 grep(C1-2 Y-1)

## 검사 방법 메모
- **mobile-web 탐침**: web 방식과 같음 — 스크래치 vitest `setupFiles`=`apps/mobile-web/src/test/setup.ts`, `renderApp`·`setMockScenario`를 절대 경로 import. 브라우저는 `apps/mobile-web`에서 `pnpm exec vite --mode mock --port 5192 --strictPort` + chromium 390×844, `?mock=<시나리오>`
- **web 탐침 테스트(제품 폴더 밖)**: scratchpad에 `node_modules` → 저장소 루트 심볼릭 링크, vitest 설정을 scratchpad에 두고 `root`=scratchpad, `server.fs.allow`=[저장소, scratchpad], `setupFiles`=`apps/web/src/test/setup.ts`. 제품 파일 import는 절대 경로, `@academy/app-core/mocks`는 `packages/app-core/dist/mocks/index.js` 절대 경로(스크래치에서 workspace 이름 해석 안 됨). `--silent=false --reporter=verbose`로 console 확인. node 환경 탐침은 setupFiles 없는 별도 설정(web setup이 window 사용)
- **브라우저 실측**: `apps/web`에서 `pnpm exec vite --mode mock --port 5191 --strictPort`(백그라운드) → `node <scratch>/x.mjs`에서 `<repo>/node_modules/playwright/index.mjs`의 chromium. 끝나면 `pkill -f "vite --mode mock --port 5191"`
- Node 24는 `navigator.locks`가 있어 Web Locks 탭 간 직렬화를 실제 잠금으로 단위 검증 가능(가짜 fetch에 공유 쿠키 변수로 회전·409 흉내)
- e2e: Docker MariaDB `127.0.0.1:3307`, 루트 `.env`. `corepack pnpm --filter @academy/api test:e2e`. 실행 전후 `academy_test` 행 수를 `docker exec ... mariadb` 읽기 조회로 비교
- 타입 가설 검증은 스크래치 폴더에 파일 만들고 절대 경로 import로 `tsc` (제품 폴더에 파일 쓰지 않기)
- 테스트 DB 안전장치(`_test` 접미사 + 로컬 호스트): mysql2 3.24.6 parseUrl은 host·port·database·user·password를 쿼리 파라미터로 덮어쓰지 않음 → URL 쿼리 우회 불가 확인됨
- **주의: `drizzle-kit check`도 `apps/api/drizzle/meta/_journal.json`을 만든다**(out 폴더 없을 때). QA가 실행하면 직후 생성물 삭제·`git status` 확인. 가급적 스크래치 설정(`out`을 스크래치 절대 경로, `NODE_PATH=<repo>/node_modules`)으로 실행
- 잔여 테이블 정리 검증: 테스트 DB에 정리 대상 이름의 테이블을 CREATE만 하고 e2e로 코드가 지우는지 확인(QA는 DROP 직접 실행 안 함). LIKE 의미는 `SELECT 'x' LIKE '...' ESCAPE '!'` 식 평가로 확인
- drizzle-kit 설정 로더(tsx CJS)에서 `import.meta.dirname`=undefined, `import.meta.url`은 있음(실측)
- shared dist 확인: `apps/api`에서 `node --input-type=module -e "import * as s from '@academy/shared'..."`로 스키마 edge case 실측. zod 로드 여부는 `node:module` `registerHooks` resolve 훅으로 URL 수집(require.cache는 require(esm) 모듈을 안 보여 판단 불가)
- 번들 트리 셰이킹: `apps/web`에서 `pnpm exec vite build --outDir <스크래치>` 후 `ZodError` grep
- turbo 캐시 때문에 `pnpm typecheck --force`로 재실행해 기록
- 기동 실패 실측: `cd apps/api && DATABASE_URL='mysql://u:SECRET@127.0.0.1:<포트|문자>/academy_test' PORT=3999 node dist/main.js 2>&1 | grep SECRET`, 종료 코드 확인(Nest 초기화 실패 = exit 1)
- drizzle.config 판정: `node --require $(node -e "console.log(require.resolve('tsx/cjs',{paths:['.']}))") -e "require('./drizzle.config.ts')"`를 `env -i NODE_ENV=production ...`으로(.env 로드 건너뜀). drizzle-kit 명령은 실행하지 않아 journal 생성 없음
- worktree 검사: worktree 폴더에서 `corepack pnpm install --frozen-lockfile`·`build/typecheck/lint/test --force`. React 사본은 `find . -path '*/node_modules/react/package.json'`와 `pnpm why -r react`. 빌드 CSS 크기·글꼴 조각은 `apps/web/dist/assets`에서 gzip·`@font-face` 수 측정
- 보안 경계 실측: 스크래치 `.mjs`에서 `createRequire(apps/api/package.json)`로 Nest 로드, 데코레이터를 함수로 적용(`Get('t')(C.prototype,'t',desc)`) + dist `configureApp`으로 작은 앱을 `listen(0)` → fetch로 CSRF·throttle 우회 시험(DB 불필요)
- **서버 종료는 PID로**(`pkill -f dist/main.js` 금지 — 다른 에이전트 서버까지 죽일 수 있음). 출력 파일은 /tmp 말고 스크래치에
- **generate 재현(DB·작업 폴더 무변경)**: 스크래치에 `node_modules` 링크 + `drizzle.config.ts`(schema=절대 경로, out='./drizzle' 상대, url '') → `<repo>/node_modules/.bin/drizzle-kit generate --config ...`. ① 기존 `drizzle/` 복사본 위 → "No schema changes", ② 빈 폴더 + `--name <태그>` → SQL diff·snapshot은 `jq 'del(.id,.prevId)'` 비교로 수동 수정 여부 확인. check도 스크래치에서
- 런타임 확인: 루트에서 `PORT=<임의> node apps/api/dist/main.js` → `/health`, SIGTERM. production 분기는 `env -i NODE_ENV=production`

## 작업 로그
- 2026-12-03 0-5 C1-2: install(frozen)·build --force 7(dist MSW 0·워커 삭제, index gzip 146.7KB)·typecheck --force 12·lint --force 10(mobile-web 기존 경고 1)·test 순차 10/10(mobile-web 13)·병렬 7회 중 2회 변경 밖 실패(web layout·api B3-1). 스크래치 탐침 P1~P7, 브라우저 mock 390 시나리오 7개·만료 배너·700폭. DB 명령 안 함. 통과
- 2026-12-03 1-1 A2: typecheck --force 12·lint --force 10·test --force 10/10(api 415) 통과, e2e·DB 미실행(PM 지시). 스크래치 tsc 빌드로 production 기동 실패 5종 exit 1·비밀값 0회, Express trust proxy 4값 XFF 실측, argon2 운영 파라미터 타이밍(verify 12~13ms, 첫 dummy 23ms). 통과
- 2026-12-03 F1 재검사 1: build·typecheck --force 12·lint --force 10·test --force 순차 10/10(app-core 155, web 52)·Playwright 7/7. 스크래치 탐침 P1~P5(P1·P2 해소 확인, P3 거부 뒤 401 → L-S8, P4 동시 3개 재발급 1·원요청 0, P5 학원 바뀐 뒤 POST 재전송). 통과
- 2026-12-03 1-1 F1: install(frozen)·build·typecheck --force 12·lint --force 10(mobile-web 기존 경고 1)·test --force 순차 10/10(app-core 164, web 50)·web Playwright 7/7. 스크래치 vitest 탐침 P1(403 → 이동 = /login)·P2(activeAcademyId 999 → 세션 재조회 0회), shared dist ZodError 토큰 노출 4종 0회. DB 명령 안 함
- 2026-12-03 B5 재검사 1: typecheck 12·lint 10·test 10(api 338)·api e2e 68(1회, academy_test 7→7) 통과. 스크래치 빌드 탐침 18종(Map 키/값·Set·클래스·URL·Buffer·getter 카운터·최상위 getter·Proxy·cause getter·배열 getter·심볼) json·text 유출 0·던짐 0. 통과
- 2026-12-03 0-5 B5: typecheck --force 12·lint --force 10·test --force 10(api 327, shared 141)·api e2e 68(1회, academy_test 7→7, 이전 0개와 다름) 통과. 스크래치 tsc 빌드(`--outDir`·`--tsBuildInfoFile` 스크래치)로 AppLogger 경계 실측, shared 사본으로 test/ type-aware lint 동작 실측, turbo `--dry=json`으로 env·캐시 확인. 통과
- 2026-12-01 Drizzle PoC 리뷰: typecheck·lint·test(17)·test:e2e(17) 모두 통과. 정식 코드(database/db.module/transaction/test setup/compose) 큰 결함 없음. PR 전 3건(src/poc dist 포함, 요구사항 변경 혼합 커밋, engines >=22.12), 설계 이슈 D-1(PoC 코드·마이그레이션 main 병합 여부) D-2(교차 학원 참조) D-3(login_id 대소문자)
- 2026-12-01 재검사 1회차: typecheck·lint·test(42)·test:e2e(11, 4회 연속)·build 통과, e2e 전후 두 DB 테이블 0개. Q-2·Q-3·Q-5·Q-6·Q-8·Q-11·agy#1~#10 해소, Q-4 조건부(미커밋 requirements 변경 N3). 새 🟡 N1(check가 journal 생성) N2(probe 잔여) N3(요구사항 혼입) N4(문서 상태·.nvmrc) N5(env 로드 순서). PR 가능
- 2026-12-01 재검사 2회차: typecheck·lint·test(61)·test:e2e(11, 2회)·build 통과, 전후 두 DB 0개. 잔여 probe 재현→globalSetup 1개 삭제 실측. N2·N4 해소, N1 대부분 해소, N3 재발(requirements +1줄·designer 미추적). 새 🟡 M1(drizzle.config catch) M2(backend memory 해시 오기). 커밋 가능
- 2026-12-02 0-5 B1 shared: build·test(52)·typecheck --force(8)·lint --force(5)·루트 test(shared 52, api 61) 통과. ENUM 8종 DBA 8장·DDL 대조 일치, ErrorCode 29 = 5.3 28 + CSRF_REJECTED, domain 진입점 zod 미로드(ESM 훅)·web 번들 zod 없음, 락파일 의도 범위. 경미 B-1~B-6, 설계 이슈 D-1~D-3. 통과
- 2026-12-02 B1 재검사 1회차: build·typecheck --force(8)·lint --force(5)·test --force(shared 138, api 61) 통과. turbo dry-run으로 shared#test←shared#build 확인. D-1 edge case(16진수·지수·공백·선행0·개행·전각·boolean·배열·null·2^53) 전부 거부, issue 1개. 락파일 +@types/node만. shared lint 없음은 PM 결정으로 남김
- 2026-12-02 0-5 B2: build·typecheck --force(8)·lint --force(5)·test(shared 138, api 81)·test:e2e(16, 3회) 통과, e2e 전후 두 DB 0개, drizzle/ 없음. 기동 실패 7가지 실측(형식 오류 URL·포트 오타에서 비밀번호 노출). idleTimeout 무효 실측(maxIdle 10→유휴 3 유지, 9→0), 서버 wait_timeout 끊김은 mysql2가 감지(실측). 수정 필요
- 2026-12-02 B2 재검사 1회차: build·typecheck --force(8)·lint --force(5)·test --force(shared 138, api 121)·test:e2e(22, 3회 연속) 통과, e2e 전후 두 DB 0개, drizzle/ 없음. 기동 실패 12가지 실측(형식 오류·포트·쿼리·#·%ZZ·호스트 공백 등) 비밀번호·호스트 0회, 정상 기동 /health 200. drizzle.config tsx 로드로 쿼리 URL 거부 확인. 통과
- 2026-12-02 0-5 PR A(ui): install(frozen, 경고0)·build 6·typecheck 10·lint 7·test 8(ui 69) 통과. React 19.3.0 1쌍, lockfile 의도 범위, 토큰 값 design-system 전부 일치·컴포넌트 hex/원시 토큰 0. 웹 CSS 180KB(gzip 62KB, @font-face 276)·woff 276개 dist 포함. check-tokens는 이름 오타만 검출(원시 토큰·hex 미검출) 실측. 수정 필요
- 2026-12-02 PR A 재검사 1회차: 명령 전부 통과(ui 85). check-tokens에 틀린 CSS(hex·rgb·px·원시 토큰·줄바꿈 var·주석/문자열 무시·제품 짝) 실측 통과. 글꼴 CSS 48KB 분리·woff2 92·dist 3.3MB, 개발 서버 ?url 동작 확인. tsconfig Prettier 경고는 b66c44b부터 있던 것
- 2026-12-02 B3: build 5·typecheck 8·lint·test(api 254, shared 141)·e2e 51 통과. dist를 scratchpad 스크립트로 불러 재검증 경계(du·union·default·refine·transform-pipe·preprocess)·O(n²)·no-store 대소문자·스트리밍 중 오류 로그 실측
- 2026-12-02 B3 재검사 1회차: 명령 전부 통과(e2e 53). 캐시 오판 4종·상한 성능·로거(스트림·nested·stack 인자)·CORS/no-store/CL 실측
- 2026-12-02 B3 재검사 2회차: 전체 명령 통과(e2e 54). 캐시 회귀 4케이스·ko 로캘 13 issue 입력값 표식 실측
- 2026-12-02~03 0-5 B4: typecheck --force 10·lint --force 7·test(api 292, shared 141, ui 88)·e2e 68(2회)·build 통과, e2e 전후 두 DB 0개. 설정 오류 7종 값 노출 0·exit 1, CSRF 경계 10종·XFF/대소문자/끝 슬래시 throttle 우회 불가, 실서버 설정 반영 확인. 통과
- 2026-12-03 B4 재검사 1회차: typecheck --force 10·lint --force 7(오류 0)·test(api 308)·e2e 68(2회)·build 통과, 전후 두 DB 0개. 설정 오류 8종 실서버 실측 SECRET 0회·exit 1, 정규화 출처 CORS/CSRF 정상. 서버 종료는 PID로(SIGTERM 시 exit 143은 Nest 종료 훅의 재신호 — 정상). 통과
- 2026-12-03 0-5 PR B: install(frozen)·build 7·typecheck 12·lint 9(mobile-web 기존 경고 1)·test 순차 10/10(app-core 76, web 39, ui 95, api 275, shared 141, mobile-web 2)·병렬 3회 중 2회 api 실패·e2e 5/5. 탐침 P1~P10(리다이렉트 반복·사용 중 만료·403 학원 상태·Web Locks 탭 2개·본문 시간 초과·CSRF 403·제목 수준), 스크린샷 7장, 스크롤 실측. 기본 dist MSW 0건, 절대 outDir은 워커 잔존. 수정 필요
- 2026-12-03 1-1 A1 shared: build·typecheck --force 12·lint --force 9·test --force 10/10(shared 249, api 312) 통과, DB 명령 안 함(PM 지시). dist 실측(COOKIE 토큰 누출 거부·strip·ko 기본 문구·켈빈·공백만). 문구 4+3개 designer와 글자 일치. 통과
- 2026-12-03 A1 재검사 1: typecheck --force 12·lint --force 9·test --force 10/10(shared 256, api 316). tsx로 api `issue-to-field-error.ts`를 스크래치에서 직접 import해 공백·NBSP·ZWSP·enum·ID·prefault(undefined/null/[]) 실측
- 2026-12-03 PR B 재검사 1회차: build 7·typecheck 12·lint 9·test 순차 10/10(app-core 85, web 50, ui 96)·e2e 7/7·vite build(기본·절대 outDir 워커 0). 기존 탐침 재사용 + P11(403 + 재조회 5xx)·P12(사용 중 재발급 403). 통과
- 2026-12-03 1-1 D1: typecheck --force 12·lint --force 9·test 10/10(api 318, schema.spec 9) 통과. 스크래치 generate 2종(무변경·빈 폴더 재생성 SQL 동일)·check 정상, 작업 폴더 무변경. 제안서 3장·ERD v1.1·01-auth 9장 대조 일치, PR 약 494줄(생성물 964줄 제외). e2e·migrate 미실행(PM 지시). 통과
- 2026-12-03 D1 재검사 1: api typecheck·lint·test 318 통과, SQL 무변경. academy_test는 `docker exec academy-diary-mariadb-1 sh -c 'exec mariadb -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" academy_test'`로 information_schema·COUNT만(비밀값 출력 없음). 통과
- 2026-12-03 0-5 C1-1: typecheck --force 12·lint --force 9(mobile-web 기존 경고 1)·test 순차·병렬 각 10/10(app-core 97). 01-auth 3장 모바일 열 12행·API 2.6 목록 조건 대조. 통과
- 2026-12-03 C1-1 재검사 1: typecheck --force 12·lint --force 9·test 순차 10/10(app-core 98)·prettier check 통과. backup/c1-full 줄 수 실측 1,892(보고 1,889). 통과
- 2026-12-03 1-1 D2 시드: typecheck --force 12·lint --force 10·test --force 10/10(api 449, 시드 spec 30) 통과. `tsc -p tsconfig.build.json --outDir <scratch>` + scratch node_modules(루트 항목 심볼릭 + apps/api/node_modules/@academy) + `{"type":"module"}`로 CLI 18경우 `env -i` 실측(.env 안 읽힘), 비밀번호 출력 0회. 주의: 가드 통과 경우는 닫힌 포트(127.0.0.1:1)로 — `%5F` 경우는 3307에 가짜 자격증명 접속 시도됨(쓰기 없음). DB 쓰기 안 함. 통과
