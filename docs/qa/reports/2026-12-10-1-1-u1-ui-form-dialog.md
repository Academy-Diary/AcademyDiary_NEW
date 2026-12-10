# QA 보고서 — 1-1 U1 packages/ui TextField·PasswordField·Dialog

- 검사일: 2026-12-10
- 대상: worktree `feat-ui-form-dialog`(브랜치 `feat/ui-form-dialog`, HEAD `92e36f3`)의 미커밋 변경 중 `packages/ui`·`docs/frontend`
  - 새 파일: `packages/ui/src/components/TextField/`(tsx 116 · css 128 · test 103), `PasswordField/`(tsx 101 · css 63 · test 127), `Dialog/`(tsx 79 · css 80 · test 127)
  - 수정: `packages/ui/src/index.ts`(+6), `styles/tokens.css`(+3 −1), `tokens-web.css`(+14), `tokens-mobile.css`(+16), `styles/styles.test.ts`(+20), `docs/frontend/memory.md`(+8), `docs/frontend/plans/1-1-auth.md`(+1)
  - `docs/designer/*` 변경(별도 PR)은 코드와 맞는지 대조할 때만 봄
- 기준(승인됨): `docs/designer/changes/2026-12-10-u1-field-dialog-values.md`(사용자 승인 2026-12-10 — 이번 값의 기준), `docs/designer/design-system.md` 3.3·5.1·7.2·7.9·7.10·8장, `docs/designer/screens/01-auth.md` 4.1·5.5·11장, `docs/frontend/plans/1-1-auth.md` U1 행, `docs/frontend/decisions/frontend-stack.md`(React Aria + CSS Modules, `packages/ui` tsc + CSS 복사)
- 검사자: qa (제품 코드 수정 없음, DB 명령 없음. 실측은 스크래치 폴더에서만)

## 판정

> **재검사 2(9장, 후속 확인): 통과** — Y-2 변이 6종 모두 잡힘, I-10 새 버그 없음, 🟡 0 · ⚪ 2(새).
>
> **재검사 1(8장, 2026-12-10): 통과** — 🔴 0 · 🟠 0 · 🟡 1(Y-2 테스트 보강) · ⚪ 4(새). 재검사 2 불필요.

**수정 필요(작음), 재검사 1회(수정분만).** 🔴 0 · 🟠 1 · 🟡 1 · ⚪ 8, 설계 이슈 4.

결정안의 값(간격 8·8·4, `input-padding-x` 12/16, `field-message-*` 13·18/14·20, `dialog-*` 6종, 모바일 폭 440, `color-field-error`)은 토큰 파일과 실제 Chromium 계산 값 모두 글자·숫자까지 일치한다. 접근성 중점 항목(라벨 연결, 에러가 설명으로 읽힘·`aria-invalid`, 보기 버튼 이름 교체·`aria-pressed` 없음·polite 알림이 처음엔 비어 있음·포커스 유지, Caps Lock 안내, `alertdialog`·Esc·딤·포커스 가두기·복귀·Tab 첫 순서 [취소], 넘칠 때 본문 키보드 스크롤)도 jsdom 테스트와 실제 브라우저(CDP 접근성 트리) 양쪽에서 확인했다.

고칠 것은 하나다: **에러 칸에 마우스를 올리면 바깥 1px가 회색(neutral-700)으로 바뀌어 "danger 2px" 테두리가 깨진다**(O-1, 00-foundation 프로토타입은 유지). 테스트는 컴포넌트 동작 변이는 거의 다 잡지만 CSS 값은 결정안 값의 절반 정도만 지킨다(Y-1 — O-1도 이 때문에 놓침). 설계 이슈는 React Aria가 넣는 숨은 "무시" 버튼(S-1), 보이게 한 채 제출할 때 다시 숨길지(S-2), 읽기 전용 칸의 포커스 모양(S-3), 문서의 "aria-hidden" 표현(S-4)이다.

## 1. 실행 결과

| 명령 | 결과 |
|---|---|
| `corepack pnpm install --frozen-lockfile` | 성공(lockfile 무변경 — `node_modules`의 잉여 패키지 136개만 정리됨) |
| `pnpm build --force` | 7/7 성공 |
| `pnpm typecheck --force` | 12/12 성공(캐시 0) |
| `pnpm lint --force` | 10/10 성공. ui 경고 0, 토큰 검사 통과(ui CSS 23개·토큰 225개). 경고는 mobile-web 기존 1건뿐 |
| `pnpm test --force --concurrency=1` | 10/10 성공 — **ui 117**, app-core 284, api 568, shared 256, web 52, mobile-web 13 |
| `pnpm test --force`(병렬) 2회 | 2회 모두 10/10 성공(변경 밖 간헐 실패 없음) |
| `prettier --check packages/ui/src` | 통과. md 3개(`docs/frontend/memory.md`·`plans/1-1-auth.md`·designer 결정안) 경고는 HEAD에서도 docs 49개가 같은 상태(기존 관행, I-8) |
| `packages/ui` dist | `components/{TextField,PasswordField,Dialog}/`에 `.js`·`.d.ts`·map·**`.module.css` 복사됨**. src와 dist의 CSS 목록 동일, dist에 `*.test.*`·`test/` 0개, `index.js`가 세 컴포넌트를 내보냄. `FieldBase`는 모듈에서만 내보내고 `exports` 맵(`"."`만)으로는 접근 불가 |

### PR 크기 (1,000줄 기준)
| 구분 | 줄 수 |
|---|---|
| 새 파일 9개(소스 567 · 테스트 357) | 924 |
| 추적 파일 변경(`index.ts`·토큰 3개·`styles.test.ts`·frontend 문서 2개) | +68 −1 |
| **합계** | **약 993** — 기준 이하. 다만 O-1·Y-1 수정·테스트를 더하면 1,000을 넘을 수 있음(PM 판단: frontend 문서 9줄 포함 여부) |

`git status`의 designer 변경은 PM 지시대로 별도 PR 대상이다. 코드 쪽 주석·계획 문서가 `docs/designer/changes/2026-12-10-u1-field-dialog-values.md`를 근거로 들므로 designer PR이 먼저(또는 함께) 병합돼야 참조가 끊기지 않는다(I-4).

## 2. 설계 대조

### 2.1 토큰 값 (결정안 4.2·4.3 ↔ `tokens-web.css`·`tokens-mobile.css`·`tokens.css`)
| 토큰 | 결정안 웹 / 모바일 | 구현 웹 / 모바일 | 실측(Chromium 계산 값) | 결과 |
|---|---|---|---|---|
| `color-field-error` | danger-600 | `var(--danger-600)` (공통) | 테두리·문구·아이콘 `rgb(220,38,38)` | 일치 |
| `input-padding-x` | 12 / 16 | `space-4` / `space-5` | 12px / 16px | 일치 |
| `field-message-size`·`-line` | 13·18 / 14·20 | caption 참조 / `0.875rem`·`1.25rem` | 13/18 · 14/20 | 일치 |
| `dialog-width` | 400 / 440 | `25rem` / `27.5rem` | 웹 400, 모바일 390폭 350·800폭 440·320폭 280(화면 −40) | 일치 |
| `dialog-radius` | radius-lg / radius-xl | 같음 | 12px / 16px | 일치 |
| `dialog-padding` | 20 24 16 / 24 20 20 | `space-6 space-7 space-5` / `space-7 space-6 space-6` | 같음 | 일치 |
| `dialog-body-gap` | 16 / 8 | `space-5` / `space-3` | 제목→본문 16 / 8 | 일치 |
| `dialog-actions-gap` | 24 / 20 | `space-7` / `space-6` | 본문→버튼 24 / 20 | 일치 |
| `dialog-actions-columns` | `none`(내용 폭·오른쪽) / `1fr 2fr` | 같음 | 웹 [취소 58][로그아웃 82] 오른쪽 끝 24, 모바일 100.7 : 201.3, 버튼 사이 8 | 일치 |
| `web`·`mobile` 이름 목록 | 같아야 함 | 같음(토큰 검사 5번 통과) | — | 일치 |

- `tokens.css`의 `--color-on-inverse-*` 주석 정리는 결정안 6.3 참고대로다.
- 토큰 검사 도구(`academy-check-tokens`)가 새 CSS에서도 동작하는지 스크래치 사본에 `#fff`·`rgba()`·`6px`·`--danger-600`·오타 변수 `--dialog-widht`를 넣어 실행 → 5건 모두 검출. 실제 새 CSS는 통과. `Highlight`(forced-colors 시스템 색)·`2rem`·`1rem` 같은 rem 리터럴은 도구 허용 범위다(I-6).

### 2.2 입력 칸 (design-system 7.2 · 결정안 2.1~2.3·6.1 · 01-auth 4.1·11장)
| 항목 | 설계 | 실측 웹 1280 / 모바일 390 | 결과 |
|---|---|---|---|
| 라벨 → 칸 | 8 | 8 / 8 | 일치 |
| 칸 → 도움말·에러 | 8 | 8 / 8 | 일치 |
| 에러 + Caps Lock 문구끼리 | 4, Caps 혼자면 칸에서 8 | 4, 혼자 8 | 일치 |
| 칸 높이·글자 | 40·15 / 48·16 | 40·15 / 48·16 | 일치 |
| 라벨 | `text-label`, `color-text-primary` | 14/20/600 · 15/22/600, neutral-900 | 일치 |
| 도움말 색 | secondary | neutral-600 | 일치 |
| 에러 | danger 2px + ⚠16 + 문구, 아이콘↔글자 4 | 1px 테두리 + 안쪽 1px 그림자 = 2px, 아이콘 16, gap 4 | 일치 (hover 때 깨짐 — **O-1**) |
| hover(웹만) | neutral-700 | neutral-700, `(hover: hover)`에서만 | 일치 |
| focus | brand 2px, 링 대신 테두리 | brand 2px(테두리+그림자), 입력 `outline: none` | 일치 |
| 에러 중 focus | (프로토타입) 에러 유지 | danger 2px 유지 | 일치 |
| read-only | neutral-100, 테두리 없음, 본문색 | 투명 테두리·neutral-100·neutral-900 | 일치 (포커스 모양은 S-3) |
| disabled | neutral-100 · neutral-300 · neutral-400 | 같음 | 일치 |
| forced-colors | (8장 포커스 표시) | 포커스 시 칸에 `Highlight` 외곽선 | 적절 |
| Caps Lock 안내 | warning-700, ⚠16, 테두리 변화 없음, polite | `color-status-warning-fg`, 16, `aria-invalid` 없음, 늘 있는 polite 영역 | 일치 |
| 아이디 칸 속성 | `autocomplete`·`autocapitalize`·`spellcheck`·`enterkeyhint` | 그대로 전달(테스트) | 일치 |
| 비밀번호 칸 | `type=password`, 대문자·자동 고침 끔 | `autocapitalize=none`·`autocorrect=off`·`spellcheck=false` 고정 | 일치 |
| 필수 표시 | 브라우저 검증 말풍선 없이 | `validationBehavior="aria"` → `aria-required`만, `required` 없음 | 적절 |

- `aria-describedby`는 실제로 그려진 요소의 id만 가리킨다(React Aria `useSlotId`) — 브라우저에서 도움말·에러 칸은 존재하는 id 1개, 없는 칸은 속성 없음. 끊긴 IDREF 없음.

### 2.3 보기 버튼 (결정안 3장 · design-system 7.2 변형 · 01-auth 11장)
| 항목 | 설계 | 구현·실측 | 결과 |
|---|---|---|---|
| 요소 | 일반 버튼(ToggleButton 아님) | RAC `Button`, `type="button"` | 일치 |
| 이름 | "{칸 라벨} 보기/숨기기"가 글자와 함께 바뀜 | `aria-label={`${label} …`}` — CDP 접근성 트리 "비밀번호 숨기기", 칸 여러 개면 "새 비밀번호 보기"로 구분 | 일치 |
| `aria-pressed` | 없음 | CDP `pressed` 속성 없음(3개 버튼 모두) | 일치 |
| `aria-controls` | 대상 칸 | 칸 id(직접 준 id 포함) | 일치 |
| 알림 | 누른 직후 polite "비밀번호가 보여요/숨겨졌어요", 처음엔 읽지 않음 | 칸 바로 뒤 숨은 `aria-live="polite"` 영역, 처음 빈 문자열, 누르면 문구 | 일치 |
| 읽는 순서 | 칸 → 알림 → 버튼 | DOM 순서 동일(테스트로 고정) | 일치 |
| 포커스 | 누른 뒤에도 버튼 | 클릭·Space 모두 버튼 유지 | 일치 |
| 모양 | Tertiary 글자, `text-label`, 높이 웹 32 / 모바일 44, 폭 고정·모바일 최소 44 | brand-600 14/20/600 · 15/22/600, 32×52.3 / 44×54.9, 오른쪽·위아래 4 / 2, 누르기 전후 폭 동일 | 일치 |
| 키보드 포커스 링 | 2px brand + 2px | 2px solid brand, offset 2 | 일치 |
| 비활성 칸 | (공통) | 칸 disabled면 버튼도 disabled | 적절 |

### 2.4 확인 대화상자 (design-system 7.9 접근성·7.10 · 결정안 2.5·4.2·5장 · 01-auth 5.5)
| 항목 | 설계 | 구현·실측(웹 1280, 모바일 390·800·320) | 결과 |
|---|---|---|---|
| 역할·이름·설명 | `alertdialog`, 제목 = 이름, 본문 = 설명 | `role="alertdialog"`, `aria-labelledby`=h2, `aria-describedby`=본문 | 일치 |
| 제목 | h2 | h2, 20/28/700 · 19/26/700, margin 0 | 일치 |
| 본문 | `color-text-primary`·body | 15/22 · 16/24, neutral-900 | 일치 |
| 닫기(X) | 없음 | 보이는 X 없음 — 단 숨은 "무시" 버튼(**S-1**) | 일치(S-1 확인) |
| 열 때 포커스 | 대화상자 자체 | `activeElement` = alertdialog(tabindex −1), Enter 눌러도 주 동작 실행 안 됨 | 일치 |
| Tab 첫 순서 | [취소] | Tab → 취소 → 로그아웃 → 취소(순환), Shift+Tab 역순 | 일치 |
| Esc·딤 | 닫힘 = 취소 | 둘 다 닫힘, 연 버튼으로 포커스 복귀 | 일치 |
| 바깥 내용 | 스크린리더가 읽거나 옮겨 가지 못함 | 브라우저: 바깥 형제 요소에 **`inert`**(CDP 접근성 트리에서 제외, `focus()` 불가). jsdom: `aria-hidden` 대체 | 결과 충족(S-4 표현) |
| 크기 | 7.10 + `dialog-*` | 2.1 표 | 일치 |
| 최대 높이 | 화면 −80(모바일 안전 영역도), 넘치면 제목·버튼 고정·본문만 스크롤 | 1280×320·390×420·844×390 모두 위아래 40, 제목·버튼 화면 안, 본문만 스크롤 | 일치 |
| 넘칠 때 키보드 스크롤 | 🔧 방법은 frontend | 넘칠 때만 본문 `tabIndex=0` → Tab 첫 순서 본문(2px 포커스 링) → ↓·PageDown으로 스크롤(scrollTop 164~249) → Tab [취소] | 일치 |
| 넘침 재판정 | (글자 확대·작은 화면) | 열린 뒤 창 높이 844→260이면 `tabindex=0`, 되돌리면 제거(ResizeObserver 실측). 글자 200%(390×844)는 높이 680으로 넘치지 않음 | 적절 |
| 딤·그림자·층 | `color-bg-overlay`, `shadow-xl`, `z-modal` | 같음(딤도 z-modal — 기존 Sheet와 같은 방식) | 일치 |
| 애니메이션 | 5.5 투명도만 | 딤 fade 300ms만 | 일치 |
| 범위 | 7.10 전용, 7.9 일반 모달은 W2 `modal-*` | `actions` 필수, X 없음 | 일치 |
| AU-M5 진행 중 닫기 막기 | 결정안 7장(M4 전 확정) | 옵션 없음 — 계획 구현 기록·frontend 메모리에 M4 이월 기록 | 이월 확인 |

### 2.5 설계에 없는 속성·변형
- 공개 prop은 `TextField`(label·description·errorMessage·placeholder·autoCapitalize·ref·className + React Aria TextField 기본 prop), `PasswordField`(+ `capsLockHint`), `Dialog`(isOpen·onOpenChange·title·children·actions·className)뿐이다. 변형(variant/size)은 없다. `capsLockHint`는 01-auth 4.1·5.1(웹만)에 근거가 있다.
- `TextFieldProps`에서 `type`·`isInvalid`·`validate`·`validationBehavior`를 막아 에러는 `errorMessage` 한 경로로만 들어온다.
- `label`이 `string`이어서 foundation 프로토타입의 "(선택)" 표시(400 굵기·보조색)는 지금 API로 그릴 수 없다. 1-1 로그인에는 선택 칸이 없어 이번 범위 밖(I-9, 1-3·1-4 가입 화면 때 필요).

## 3. 테스트가 회귀를 잡는지 (변이 검사)

스크래치 사본(`packages/ui/src` 복사본 + 저장소 `node_modules` 링크)에서 변이 하나씩 넣고 해당 테스트를 돌렸다. 제품 파일은 건드리지 않았다.

| 묶음 | 변이 수 | 잡힘 | 살아남음 |
|---|---|---|---|
| TextField 동작(validationBehavior native, 빈 문자열 에러, 에러 안 그림, 라벨 연결 끊음, ref 미전달, after 안 그림, isInvalid 미전달, 에러+도움말 동시) | 8 | 8 | 0 |
| PasswordField 동작(이름 고정, `aria-pressed` 추가, 알림 문구 뒤바뀜, 알림 처음부터 채움, 알림 영역 조건부 마운트, assertive, `aria-controls` 제거, 대문자·자동 고침·맞춤법 3종, blur 끄기, keyup 제거, Caps 영역 조건부, 버튼 disabled 미전달, 누르면 칸으로 포커스, type 고정, capsLockHint 기본 true, id 무시, Caps 문구, Caps 안내 끔) | 21 | 20 | **1**: keydown 읽기 제거(keyup만으로 테스트 통과) |
| Dialog 동작(dialog 역할, 딤 닫기 끔, Esc 끔, 설명 연결 끊음, 본문 항상/절대 tabIndex, 넘침 판정 `>=`, 제목 h3, 제목 slot 제거, 열 때 첫 버튼 자동 포커스, 모달 대신 단순 div) | 11 | 10 | **1**: ResizeObserver 제거(jsdom 스텁 — 브라우저 실측으로 대신 확인) |
| CSS·토큰 값 | 14 | 3(라벨 간격, 문구끼리 간격, 모바일 input-padding-x) | **11**: 에러 테두리 색, 에러 2px 그림자, `color-field-error` 값, 모바일 `dialog-radius`, 웹 `dialog-padding`, 모바일 `dialog-actions-columns`, 보기 버튼 최소 폭, 보기 버튼 높이, 본문 스크롤, 오버레이 위아래 40, Caps 안내 색 |

컴포넌트 동작(접근성 속성·포커스·닫기·라이브 영역)은 테스트가 거의 모두 지킨다. CSS 값은 결정안이 승인한 값 가운데 `styles.test.ts`에 적힌 11개만 지키고, 나머지는 바꿔도 통과한다 → Y-1.

## 4. 이슈

### 🟠 O-1 에러 칸에 마우스를 올리면 바깥 1px가 회색으로 바뀜 — "danger 2px" 깨짐
- 파일: `packages/ui/src/components/TextField/TextField.module.css:60-64`(hover 규칙), `:78-81`(에러 규칙)
- 문제: hover 선택자 `.field:not([data-readonly]) .control[data-hovered]:not([data-focus-within], [data-disabled])`의 우선순위(클래스 5개 상당)가 에러 규칙 `.control[data-invalid]`(2개)보다 높다. 그래서 에러 칸에 마우스를 올리면 `border-color`만 neutral-700으로 바뀌고 안쪽 그림자는 danger로 남아 **바깥 1px 회색 + 안쪽 1px 빨강**이 된다.
- 근거: design-system 7.2 상태 표 error "danger-600 테두리 2px"(`color-field-error`), TextField.module.css:77 주석 "에러: danger 2px — 포커스 중에도 유지 (프로토타입 00-foundation is-error)". 결정안 0장 3번이 기준으로 삼는 `00-foundation/design-system.html:120,124`는 `.input:hover`보다 `.input.is-error`가 뒤에 있어 hover 중에도 2px danger가 유지된다.
- 확인 방법: Chromium(`(hover: hover)` = true)에서 에러 칸 입력에 hover → `getComputedStyle(control).borderTopColor` = `rgb(62,70,82)`(neutral-700), `boxShadow` = `rgb(220,38,38) 0 0 0 1px inset`. 일반 칸 hover는 neutral-700으로 정상. 웹 1280·모바일 토큰 모두 같은 결과(모바일은 실제 터치 기기에서 hover 미적용이라 웹에서 주로 보임). 마우스로 에러 칸을 다시 눌러 고치려는 순간마다 보인다.
- 수정 방향(참고): hover 규칙에 `:not([data-invalid])`를 더하거나, 에러 규칙 우선순위를 올린다. 회귀 테스트를 함께 둔다(Y-1).
- 담당: frontend

### 🟡 Y-1 CSS 값 회귀를 테스트가 대부분 못 잡음 (O-1도 이 때문에 통과)
- 파일: `packages/ui/src/styles/styles.test.ts:32-50`
- 문제: 3장 표처럼 CSS·토큰 변이 14개 중 11개가 살아남는다. 사용자가 승인한 값 중 `color-field-error`, 에러 테두리 2px 규칙, `dialog-radius`·`dialog-padding`·`dialog-body-gap`·`dialog-actions-gap`·`dialog-actions-columns`, 보기 버튼 높이·최소 폭(8장 모바일 44)을 바꿔도 `pnpm test`가 통과한다. 동작 쪽은 Caps Lock keydown 처리(변이 P13 — macOS는 Caps Lock을 켤 때 keydown만 오는 브라우저가 있어 keyup만으로는 부족할 수 있음, **확인 필요**)만 비어 있다.
- 근거: PM 지시 "테스트가 회귀를 실제로 잡는지", 결정안 9장(승인된 값), design-system 8장 터치 영역.
- 확인 방법: 이 보고서 3장 변이 표(스크래치 `mut/run.mjs`). 예: `tokens-mobile.css`의 `--dialog-radius: var(--radius-xl)` → `radius-lg`로 바꿔도 ui 테스트 117개 통과.
- 수정 방향(참고): 이미 쓰는 방식(소스 CSS 정규식, `styles.test.ts`)으로 승인 값 나머지와 "에러 중 hover에도 danger 유지" 규칙을 단언하고, Caps Lock은 keydown만 보내는 경우(`fireEvent.keyDown` + `getModifierState`)를 따로 시험한다. 브라우저 계산 값 비교는 ui 패키지에 Playwright가 없으므로 이번 범위에서는 요구하지 않는다.
- 담당: frontend

### ⚪ 참고
- **I-1 Caps Lock — 마우스로 칸에 들어가면 첫 키 전까지 안내 없음**: `PasswordField.tsx:37-40,50-53`은 키 이벤트로만 읽는다. Tab으로 들어오면 keyup으로 바로 읽지만, Caps Lock을 켠 채 칸을 클릭하면 첫 글자를 칠 때까지 안내가 없다(마우스 이벤트도 `getModifierState`를 지원). 01-auth 4.1 "포커스가 있고 켜져 있으면"을 엄밀히 보면 빈틈이지만 첫 키에 바로 나타나 실사용 영향은 작다. 실제 키(macOS·Windows)는 헤드리스에서 켤 수 없어 tester 실기기 확인으로 넘긴다.
- **I-2 frontend 메모리 수치**: `docs/frontend/memory.md` "ui 테스트 119" ↔ 실측 117(이전 96 + 새 21).
- **I-3 브랜치 이름**: 계획 U1 행은 `feat/1-1-u1-ui-form`, 실제 작업 브랜치는 `feat/ui-form-dialog`. 커밋·PR 때 PM 정리.
- **I-4 designer PR 순서**: 코드 주석(`Dialog.tsx:22,48`, `PasswordField.tsx:19`, `tokens-mobile.css:59`, `styles.test.ts:32`)과 계획 구현 기록이 미추적 `docs/designer/changes/2026-12-10-u1-field-dialog-values.md`를 가리킨다. designer PR을 먼저 또는 함께 병합해야 한다.
- **I-5 넘칠 때 포커스 받는 본문에 역할·이름 없음**: `Dialog.tsx:67-77`. Tab으로 본문에 들어가면 스크린리더가 글만 읽고 "스크롤 영역"이라는 안내는 없다. 확인 대화상자 본문은 이미 설명으로 읽히므로 문제는 작다. 스크린리더별 읽힘은 tester 실기기 시나리오에 넣는다.
- **I-6 리터럴 크기**: 보기 버튼 `max(2rem, var(--inline-button-hit-size))`(`PasswordField.module.css:6`)의 2rem(웹 32), 아이콘 `1rem`은 토큰이 아니다. 토큰 검사 허용 범위이고 7.2 문장 값과 같다. `inline-button-hit-size`를 보기 버튼에도 쓰는 것(3.3 표의 근거 칸은 배너 닫기·복사)은 8장 취지와 맞는다.
- **I-7 범위 밖 — 기존 오버레이 `outline: none` 우선순위**: frontend 메모리에 "Drawer·Popover·Menu·Sheet 6곳도 같은 패턴(base.css가 나중에 불려 같은 우선순위면 `:focus-visible` 외곽선이 이김), 미수정, PM 보고"로 남아 있다. 이번 검사 대상이 아니어서 확인하지 않았다(확인 필요 — 별도 작업).
- **I-8 Prettier**: 코드(`packages/ui/src`)는 통과. md 경고 3건은 HEAD에서도 docs 49개가 같은 상태라 이번 변경 문제로 보지 않는다.
- **I-9 "(선택)" 표시**: `label: string`이라 foundation 프로토타입의 "(선택)"(400 굵기·보조색)을 라벨 안에서 다르게 그릴 수 없다(2.5). 1-3·1-4 가입 화면 때 API(예: 선택 표시 prop) 필요 여부를 정하면 된다.

## 5. 설계 이슈 (PM → 사용자·designer)

### S-1 (🟡급) 대화상자 앞에 숨은 "무시" 버튼이 스크린리더에 읽힘
- 위치: `Dialog.tsx:31`(`isDismissable`). 같은 이유로 기존 `Drawer.tsx:31`도 해당.
- 내용: React Aria `Modal`은 `isDismissable`일 때 **보이지 않는 닫기 버튼**(`DismissButton`, tabindex −1)을 alertdialog **앞**에 넣는다. 이름은 React Aria ko-KR 문자열 "무시"다(`react-aria/dist/private/intl/overlays/ko-KR` `dismiss: "무시"`). CDP 접근성 트리에서 `button "무시"`가 무시되지 않고 남아 있어, 모바일 스크린리더(VoiceOver·TalkBack)는 대화상자에서 한 칸 뒤로 넘기면 "무시, 버튼"을 읽는다. 키보드 Tab 순서에는 없다.
- 근거: design-system 7.10 "닫기(X) 없음 — [취소]·Esc·딤으로 닫히며 모두 취소와 같다", 9장 문구 규칙(버튼은 동작 이름). "무시"는 승인 문구에 없고 뜻도 "취소"와 다르게 들린다.
- 선택지(결정은 사용자·designer): A) 그대로 둠(터치 스크린리더용 딤 대체) — 문구 "무시"를 받아들임. B) 숨은 버튼을 없앰 — [취소]가 이미 같은 일을 하므로 alertdialog에는 불필요. 구현은 `isDismissable`을 끄고 딤 클릭을 직접 처리하는 식(frontend 확인 필요). C) 숨은 버튼은 두고 이름만 바꿈 — React Aria가 문구 교체 prop을 주지 않아 구현 비용 확인 필요.
- 재현: 대화상자를 연 뒤 CDP `Accessibility.getFullAXTree`에서 이름 "무시"인 button 노드 확인(스크래치 `br/m4.mjs`), DOM `[data-slot="dialog"]`의 첫 자식이 숨은 버튼을 담은 div.

### S-2 (🟡급) 비밀번호를 보이게 한 채 제출하면 다시 숨길지
- 위치: `PasswordField.tsx:32`(보임 상태는 컴포넌트 안에만 있음, 폼 제출과 무관).
- 내용: 결정안 3.2·10장이 근거로 든 GOV.UK 비밀번호 칸(`password-input.mjs` 5.7.1, 원문 확인)은 **폼 제출 때와 뒤로가기 복원(`pageshow` persisted) 때 다시 숨긴다**. 승인 설계(7.2·01-auth 4.1·11장)에는 이 규칙이 없고 구현도 하지 않았다. 그래서 AU-W1·M1에서 보이게 한 채 로그인 → 401이면 "비밀번호 비움 + 비밀번호 칸 포커스"(01-auth 4.1) 뒤에도 칸이 보이는 상태로 남는다. 제출 순간 `type="text"`면 브라우저 비밀번호 관리자·자동 완성 기록이 다르게 동작할 수 있다는 점은 **확인 필요**(브라우저별 실측 안 함).
- 결정할 것: 제출 때(또는 로그인 실패로 비밀번호를 비울 때) 숨김으로 되돌릴지. 되돌린다면 `PasswordField`가 소속 폼의 submit을 들을지, 화면(W1·M2)이 상태를 제어할지는 frontend가 정한다.

### S-3 (⚪급) 읽기 전용 칸에 포커스가 있을 때 모양이 정해지지 않음
- 위치: `TextField.module.css:66-75`.
- 내용: 구현은 read-only 규칙(투명 테두리)이 focus 규칙보다 우선이라 **투명 테두리 + 안쪽 1px brand 선**(포커스 2px의 절반)이 된다. foundation 프로토타입은 read-only + focus면 2px 투명 테두리로 포커스가 **보이지 않는다**. 7.2에는 이 조합이 없다. AU-W1에서 비밀번호 칸에서 Enter로 제출하면 "로그인 중" 동안 칸이 read-only + 포커스 상태로 보인다(8장 "포커스 표시").
- 결정할 것: 지금 모양(1px)을 인정할지, read-only에서도 2px 포커스를 보일지.

### S-4 (⚪급) 문서의 "바깥 요소에 aria-hidden" 표현
- 위치: design-system 7.9 접근성 행("React Aria 기본은 바깥 요소에 `aria-hidden`"), 결정안 5장, `Dialog.tsx:24` 주석, `Dialog.test.tsx:64` 주석.
- 내용: React Aria 1.22의 `useModalOverlay`는 `ariaHideOutside(..., { shouldUseInert: true })`로, `inert`를 지원하는 브라우저(현행 Chrome·Safari·WebView 모두)에서는 바깥 요소에 **`inert`**를 건다. `aria-hidden`은 jsdom처럼 `inert`가 없는 환경의 대체 경로다. 실측: 대화상자가 열린 동안 `#root`·형제 요소 `inert=true`, `aria-hidden` 없음, CDP 접근성 트리에서 바깥 버튼 제외, `focus()` 불가. 7.9가 정한 "결과"(바깥을 읽거나 옮겨 가지 못함)는 오히려 더 강하게 지켜진다.
- 결정할 것: 없음(문구 정확도만). designer·frontend가 다음 문서·주석 손볼 때 "inert(대체: aria-hidden)"로 고치면 된다. Playwright `ariaSnapshot()`은 `inert`를 반영하지 않아 바깥이 보이는 것처럼 나오므로 tester는 CDP 접근성 트리로 확인해야 한다.

## 6. tester로 넘길 실기기·스크린리더 확인
1. VoiceOver(macOS Safari·iOS 셸)·TalkBack: 비밀번호 칸 진입 때 알림이 읽히지 않는지, 보기를 누른 직후 "비밀번호가 보여요"/"숨겨졌어요"와 바뀐 이름이 읽히는지, `aria-pressed`("선택됨/눌림") 안내가 없는지.
2. 실제 Caps Lock 키(macOS Chrome·Safari, Windows Chrome): 칸 안에서 켜고 끌 때, Tab으로 들어올 때, 켠 채 마우스로 칸을 누를 때(I-1).
3. AU-M5 대화상자: 열릴 때 제목·본문을 먼저 읽는지, 바깥으로 이동하지 못하는지, 한 칸 뒤로 넘길 때 "무시" 버튼이 읽히는지(S-1), 글자 크기 최대·가로 모드에서 버튼이 화면 안에 있는지.

## 7. 재검사 범위
- O-1 수정과 그 회귀 테스트(Y-1 중 최소 hover 규칙)를 확인한다. 나머지 Y-1 보강과 ⚪는 frontend 판단.
- 설계 이슈 S-1~S-3이 바뀌는 쪽으로 결정되면 그 부분만 다시 본다.
- 실측 스크립트: 스크래치 `mut/run.mjs`·`run2.mjs`(변이), `br/m1~m6.mjs`(Chromium 실측, `br/vite.config.mjs`로 `packages/ui/dist`를 별칭 연결한 스크래치 Vite 서버 :5197 — 끝난 뒤 PID로 종료).

---

## 8. 재검사 1 (2026-12-10)

- 대상: 같은 worktree의 미커밋 변경 중 수정분 — `TextField.module.css`, `PasswordField.tsx`·`.test.tsx`, `Dialog.tsx`·`.test.tsx`, `Drawer.tsx`·`.test.tsx`, 새 `utils/useDimDismiss.ts`, `styles/styles.test.ts`, `docs/frontend/memory.md`·`plans/1-1-auth.md`. frontend 보고 `/private/tmp/claude-501/s/305233042753/scratchpad/u1-fix-report.md`, PR 나눔 패치 `u1a.patch`·`u1b.patch`(같은 폴더).
- 추가 기준: `docs/designer/changes/2026-12-10-u1-qa-design-issues.md`(사용자 승인 2026-12-10 — S-1 대화상자 B·서랍 C, S-2, S-3, S-4).
- 검사자: qa (제품 코드 수정 없음. 변이·실측은 스크래치 폴더에서만, Vite :5197은 끝난 뒤 PID로 종료).

### 8.1 판정

**통과.** 🔴 0 · 🟠 0 · 🟡 1 · ⚪ 4(새), 새 설계 이슈 0. **재검사 2는 필요 없다.** 🟡 Y-2(테스트 보강)는 차단 사항이 아니며, frontend가 반영하면 QA는 8.4의 해당 변이만 다시 돌려 확인한다(PM 판단).

1차 지적 O-1·Y-1·S-4와 결정안 S-1~S-3은 모두 결정안대로 반영되었다. 코드 읽기, jsdom 테스트, Chromium 실측(CDP 접근성 트리 포함) 결과가 서로 맞는다. 수정 때문에 생긴 동작 버그는 찾지 못했다. 1차에 살아남은 CSS 변이 14개와 Caps keydown 변이는 이제 모두 잡힌다. 다만 이번에 새로 들어간 코드 가운데 테스트가 지키지 않는 곳이 남았다(Y-2): 포커스 2px, 일부 상태 조합, 딤을 click에서 닫는 이유, 서랍 숨은 버튼의 숨김 처리.

### 8.2 실행 결과

| 명령 | 결과 |
|---|---|
| `pnpm install --frozen-lockfile` | 통과 |
| `pnpm build --force` | 7/7 |
| `pnpm typecheck --force` | 12/12 |
| `pnpm lint --force` | 10/10. oxlint 오류 0(mobile-web 경고 1건은 이번 변경 밖 앱). 토큰 검사: ui CSS 23개·토큰 225개 통과 |
| `pnpm test --force --concurrency=1` / 병렬 | 10/10 / 10/10. ui **126**(1차 117 + 9), app-core 284, api 568, shared 256, web 52, mobile-web 13. ui 실행에 React 경고(flushSync·act) 없음 |
| `prettier --check packages/ui/src` | 통과 |
| `packages/ui/dist` | `utils/useDimDismiss.js`·`.d.ts` 생성, Dialog·TextField CSS 복사, 테스트 파일 0 |
| PR 나눔 | `u1a.patch`(+793 −1 = 794줄)와 `u1b.patch`(+438 −2 = 440줄)를 HEAD 사본에 차례로 적용하면 작업 폴더의 `packages/ui/src`·`docs/frontend`와 같다. U1a만 적용한 사본: tsc(빌드·테스트 설정)·토큰 검사(CSS 22개·토큰 219개)·oxlint·prettier 통과, vitest 117 통과 |

### 8.3 반영 항목 확인

| 항목 | 결정·기준 | 구현 위치 | 확인 → 결과 |
|---|---|---|---|
| O-1 에러 칸 hover | 7.2·foundation 프로토타입(hover 중에도 에러 유지) | `TextField.module.css:61-66` hover 규칙의 `:not`에 `[data-invalid]` 추가 | Chromium 실측: 에러 칸 hover → 테두리 `rgb(220,38,38)`, 안쪽 1px도 같은 색 ✅. 회귀 테스트 `styles.test.ts:62-70` — 변이 C1(제외 삭제) 잡힘 |
| Y-1 CSS·토큰 회귀 | 1차 Y-1 | `styles.test.ts:32-134`(U1a·U1b 묶음), `PasswordField.test.tsx` "keydown만 오는 브라우저" | 1차 CSS 변이 14개 **모두 잡힘**(1차에는 3/14), P13(keydown) 잡힘. D8(ResizeObserver)은 jsdom에 레이아웃이 없어 여전히 생존 — 1차처럼 실측으로만 확인 |
| S-4 문구 | 결정안 4장 | `Dialog.tsx:25` "바깥 inert(대체: aria-hidden)", `Dialog.test.tsx:64` | 읽어서 확인 ✅ |
| S-1 Dialog 숨은 버튼 없음 | 결정안 1.2(B) | `Dialog.tsx:28,33` `isDismissable` 제거, `useDimDismiss` 사용 | CDP AX 트리의 버튼 = [취소, 로그아웃]뿐, 대화상자 안 이름 없는 버튼 0 ✅. 테스트 `Dialog.test.tsx:55` — 변이 D1(`isDismissable` 되살림) 잡힘 |
| S-1 딤: 누른 곳·뗀 곳 모두 딤일 때만 | 결정안 1.2 | `utils/useDimDismiss.ts:9-25` | 마우스 끌기 실측: 본문→딤, 딤→본문, 딤→[취소], 딤→[로그아웃] 모두 닫히지 않음, 주 동작도 실행되지 않음 / 딤 클릭과 Esc는 닫힘 ✅. 모바일 뷰포트 터치: 딤 탭으로 닫히고, 탭이 아래 화면 버튼으로 떨어지지 않음(click 대상 = 오버레이) ✅. 버튼 위에서 뗄 때: RAC `usePress`가 누르지 않은 상태의 pointerup을 막지 않아 오버레이 `onPointerUp`이 플래그를 지움(react-aria 3.53.1 소스와 실측 모두 확인) |
| S-1 Esc | 결정안 1.2(기본값 유지) | RAC 기본(`isKeyboardDismissDisabled` 없음) | Dialog·Drawer 테스트 — 변이 D3 잡힘 ✅ |
| S-1 Drawer "메뉴 닫기" | 결정안 1.3(C), 이름 "{서랍 이름} 닫기" | `Drawer.tsx:30-49` 서랍 맨 앞 `<button type="button" tabIndex={-1} aria-label={`${ariaLabel} 닫기`} className="u-visually-hidden">` | CDP AX 트리 버튼 = ["메뉴 닫기"], 크기 1×1, tabindex −1, 첫 자식, Tab 첫 이동 = "구성원", 서랍 안→딤 끌기는 닫히지 않음, 딤 클릭은 닫힘 ✅. 서랍 안 `Menu`(학원 전환과 같은 구성)를 연 채 딤을 누르면 메뉴만 닫히고 서랍은 남음, Esc도 메뉴만 닫음(한 겹씩) ✅ — 메뉴가 열린 동안 서랍 오버레이가 `inert`라 클릭이 오버레이에 닿지 않음 |
| S-2 제출 때 숨김 | 결정안 2.1 | `PasswordField.tsx:41-58` 소속 폼 `submit` 리스너 + `flushSync` | 실측: 보이게 한 뒤 Enter 제출·버튼 제출 모두 화면 `onSubmit`(React)에서 `type=password`, 알림 "", 버튼 이름 "비밀번호 보기" ✅. 다른 폼을 제출할 때는 그대로 둠 ✅. 제출 뒤 포커스는 칸에 그대로 |
| S-2 뒤로가기 복원 | 결정안 2.1·2.4 | 같은 곳, `pageshow` + `persisted` 검사 | 합성 `PageTransitionEvent`: persisted=false면 그대로, true면 숨기고 알림 "" ✅. 자동 숨김 뒤 다시 [보기]를 누르면 "비밀번호가 보여요"를 다시 알림 ✅ |
| S-2 알림 비움 | 결정안 2.1·2.2-4 | `setVisibilityNotice('')` | 테스트 `PasswordField.test.tsx:54-88` — 변이 P2(비우지 않음)·P9("숨겨졌어요" 알림) 잡힘 ✅ |
| S-3 read-only + focus = 2px brand | 결정안 3.2·3.3 | `TextField.module.css:69-75` 투명 테두리를 focus·error·disabled가 아닐 때만 | 실측: read-only + focus → `rgb(51,85,209)` + 안쪽 1px 같은 색, 배경 neutral-100 ✅. "로그인 중"(제출 뒤 read-only + 포커스) 칸도 같은 2px brand ✅ |
| S-3 우선순위 disabled > error > focus > hover > 기본 | 결정안 3.3 | `TextField.module.css:5`(주석), 61-95 | 아래 조합 실측이 모두 일치 ✅ |

조합 실측(Chromium 웹, `channel:'chromium'`로 hover 사용, 전환 300ms 뒤 측정):

| 상태 | 바깥 테두리 | 안쪽 1px | 배경 |
|---|---|---|---|
| 기본 | `rgb(124,133,146)` | 없음 | 흰색 |
| 에러, 에러+hover, 에러+focus, 에러+focus+hover | danger-600 `rgb(220,38,38)` | danger-600 | 흰색 |
| focus, focus+hover | brand-600 `rgb(51,85,209)` | brand-600 | 흰색 |
| read-only, read-only+hover | 투명 | 없음 | neutral-100 |
| read-only+focus, read-only+focus+hover | brand-600 | brand-600 | neutral-100 |
| read-only+에러(기본·hover·focus) | danger-600 | danger-600 | neutral-100 |
| disabled, disabled+hover, disabled+에러, disabled+read-only | `rgb(205,210,217)` | 없음 | neutral-100 |

### 8.4 변이 검사 (이번 수정분)

방법은 다음과 같다. 스크래치 사본 `mut/ui`를 현재 소스로 다시 복사하고, 기준 실행이 통과하는지 확인했다. 그다음 변이를 하나씩 넣고 `src/components`·`src/styles` 테스트(124개)를 실행했다. 문자열 치환이 정확히 한 번 일어났는지 확인했고, 실행이 끝날 때마다 원래대로 되돌렸다(끝난 뒤 사본과 작업 폴더가 같음을 확인).

**새 변이 35개 중 21개가 잡혔다.** 잡힌 변이:
- TextField CSS: C1 hover 에러 제외, C5 read-only 무조건 투명, C8 disabled 그림자 남김, C10 focus·error 순서 뒤집기
- PasswordField: P1 flushSync 없음, P2 알림 안 비움, P3 persisted 검사 없음, P4 submit 리스너 없음, P5 pageshow 리스너 없음, P9 자동 숨김 때 알림
- useDimDismiss: H1 뗀 곳 검사 없음, H2 누른 곳 검사 없음
- Dialog: D1 `isDismissable` 되살림, D2 딤 처리 없음, D3 Esc 끔
- Drawer: R1 `isDismissable` 되살림, R2 딤 처리 없음, R3 이름 "닫기", R4 Tab 순서 안, R5 눌러도 안 닫힘, R7 맨 뒤로 이동

살아남은 14개:

| 변이 | 효과 | 판단 |
|---|---|---|
| C2 hover `:not`에서 `[data-focus-within]` 삭제 | 포커스 칸에 마우스를 올리면 바깥 1px가 회색(border-strong)이 되고 안쪽만 brand로 남음. O-1과 같은 종류 | **Y-2** |
| C4 read-only 투명 `:not`에서 `[data-disabled]` 삭제 | disabled + read-only 칸의 테두리가 투명해짐(disabled 테두리 사라짐) | **Y-2** |
| C6 focus 안쪽 그림자 삭제 / C7 focus 테두리 색 삭제 | 포커스가 1px로 줄거나 바깥선이 회색이 됨 — S-3의 "2px brand"가 깨짐. `styles.test.ts:72` 테스트 이름은 "읽기 전용도 focus·error 2px"인데 focus 값은 단언하지 않음 | **Y-2** |
| H5 pointerup에서 닫기 | 딤에서 손을 떼는 순간 닫혀, 뒤이은 click이 아래 화면 요소에 떨어질 수 있음(`useDimDismiss.ts:19` 주석이 밝힌 위험). `user.pointer`는 pointerup과 click을 모두 보내므로 차이가 드러나지 않음 | **Y-2** |
| R6 서랍 숨은 버튼에서 `u-visually-hidden` 삭제 | 서랍 맨 위에 빈 버튼이 보임 | **Y-2** |
| P6 submit을 문서 전체에서 들음 | 다른 폼(검색 등)을 제출해도 비밀번호가 숨겨짐 | ⚪ 영향 작음 |
| P7 리스너 정리 없음 / P8 deps `[]` | 언마운트 뒤 리스너가 남음 / id가 바뀌어도 옛 폼을 들음 | ⚪ I-10 |
| H3 click에서 대상 검사 없음 | 딤에서 누른 뒤 pointerup이 오버레이에 오지 않으면(창 밖에서 뗌 등), 다음 키보드 click이 대화상자를 닫을 수 있음 | ⚪ 등가에 가까움 |
| H4 click 뒤 초기화 없음 | 다음 pointerdown이 플래그를 다시 정하므로 효과가 거의 없음 | 등가에 가까움 |
| C3 hover `:not`에서 `[data-disabled]` 삭제 | RAC `Group`은 disabled면 `useHover`를 끄므로 `data-hovered`가 붙지 않음(`react-aria-components/dist/private/Group.mjs:28-32` 확인) | 등가 |
| C9 read-only 투명 규칙의 우선순위를 올림 | `:not`이 focus·error·disabled를 이미 빼므로 결과가 같음 | 등가 |
| R8 숨은 버튼에서 `type` 삭제 | 서랍은 포털로 그려져 폼 안에 들어가지 않음 | 등가에 가까움 |

1차 변이 다시 실행(`run1b.mjs`, 1차 CSS 14개 + P13 + D8): 15/16 잡힘. 생존은 D8(ResizeObserver)뿐이다.

frontend 보고의 "새 변이 20개·기존 값 변이 27개 모두 잡힘"은 frontend가 만든 변이 기준이다. 위 표는 QA가 따로 만든 변이라 둘은 서로 모순되지 않는다.

### 8.5 새 이슈

#### 🟡 Y-2 새 코드의 회귀를 테스트가 일부 못 잡음 — 수정 담당: frontend
- 위치: `packages/ui/src/styles/styles.test.ts:62-86`, `components/Dialog/Dialog.test.tsx:108-127`, `components/Drawer/Drawer.test.tsx:33`.
- 문제: 8.4 표에서 Y-2로 표시한 5종(C2, C4, C6, C7, H5, R6 — C6·C7은 같은 포커스 값이라 한 종으로 셈)이다. 지금 코드는 실측으로 맞지만(8.3), 다음 수정에서 깨져도 테스트는 통과한다. 특히 C2는 1차 O-1처럼 "hover 규칙이 다른 상태를 덮는" 종류이고, C6·C7은 S-3 결정의 핵심 값(2px brand)이다.
- 근거: 결정안 `2026-12-10-u1-qa-design-issues.md` 1.2(딤)·1.3(숨은 버튼)·3.2·3.3(read-only 포함 포커스 2px, 우선순위), design-system 8장(포커스 2px).
- 제안(방법은 frontend가 정함):
  1. `styles.test.ts:72` 테스트에 다음 단언을 더한다: `.control[data-focus-within]` 블록의 `border-color: var(--color-border-focus)`와 `box-shadow: inset 0 0 0 1px var(--color-border-focus)`, hover `:not`에 `[data-focus-within]`이 있음, read-only 투명 규칙 `:not`에 `[data-disabled]`가 있음.
  2. `Dialog.test.tsx`: 오버레이에 `fireEvent.pointerDown`·`pointerUp`만 보냈을 때는 열려 있고, `click`이 와야 닫히는지 본다.
  3. `Drawer.test.tsx`: 숨은 버튼에 `toHaveClass('u-visually-hidden')`가 있는지 본다.
- 확인 방법: 스크래치 `mut/run3.mjs`의 C2·C4·C6·C7·H5·R6이 "잡힘"으로 바뀌면 된다.

#### ⚪ 참고 (새)
- **I-10 PasswordField가 소속 폼을 id로 한 번만 찾음**: `PasswordField.tsx:43-58`은 `getElementById(inputId)?.form`을 마운트 때(그리고 `inputId`가 바뀔 때)만 읽는다. 그래서 ① 같은 id가 문서에 둘 있으면 다른 요소의 폼을 듣고, ② 칸이 같은 id로 다른 폼으로 옮겨지면 옛 폼을 계속 듣는다. 지금 화면 구성(W1·M2: 한 폼 안에 비밀번호 칸 하나)에서는 일어나지 않는다. input `ref`에서 `.form`을 읽으면 id에 의존하지 않게 된다. 리스너 정리와 deps 변이(P7·P8)도 테스트가 보지 않는다.
- **I-11 캡처 단계에서는 숨기기 전 상태가 보임**: 실측 결과 `window` 캡처 리스너에서는 `type=text`였다. 폼 리스너(나중 등록)·React `onSubmit`·`document` 버블에서는 `password`였다. 화면이 `onSubmitCapture`나 캡처 리스너로 비밀번호 칸을 읽지만 않으면 문제없다. 브라우저 자동 완성 기록과 비밀번호 관리자가 실제로 이 값을 비밀번호로 처리하는지는 결정안 2.2 🔎대로 tester 실기기 확인 대상이다(QA는 확인하지 않음 — 확인 필요).
- **I-12 read-only 배경이 disabled 배경을 이김**: `TextField.module.css:69-71`의 `.field[data-readonly] .control`(구체성 0,3,0)이 `.control[data-disabled]`(0,2,0)보다 구체적이다. 그래서 disabled + read-only 칸의 배경은 read-only 값을 따른다. 지금은 `--color-bg-subtle`과 `--color-disabled-bg`가 둘 다 neutral-100이라 보이는 차이가 없다(실측도 같음). 5행 주석 "규칙 순서가 곧 우선순위"는 테두리에만 맞는다. 두 토큰 값이 갈라질 때 주의해야 한다.
- **I-13 서랍 숨은 버튼을 직접 만듦(결정안 1.3 🔧과 방법만 다름)**: 결정안은 React Aria `DismissButton`에 `aria-label`을 주는 방식을 예상했다. 그러나 `DismissButton`은 `react-aria-components`가 내보내지 않는다(`react-aria`의 `Overlay`에 있음, 확인함). `@academy/ui`는 `react-aria`를 직접 의존하지 않으므로(package.json 확인) 같은 모양(숨김·tabIndex −1·누르면 닫기)으로 직접 만들었다(`Drawer.tsx:41-49`). 결과(이름, Tab 순서 밖, 첫 자리, AX 트리)는 결정안과 같으므로 QA는 문제로 보지 않는다. frontend가 PM 확인을 요청한 사항이다.

### 8.6 1차 항목 상태
- O-1 → 해소. Y-1 → 해소(Y-2로 이어짐). S-1~S-4 → 결정안 승인·반영으로 해소.
- I-2(frontend 메모리 수치) → 고쳐짐("ui 테스트 126(U1a만 117)", 실측과 같음).
- I-1, I-5, I-6, I-8, I-9 → 바뀐 것 없음(기록으로 남김). I-7(기존 오버레이 `outline: none` 6곳) → 여전히 범위 밖이며 frontend 메모리에 PM 보고로 남아 있음.
- I-3 브랜치 이름: PR이 U1a·U1b로 나뉘었으므로 PM이 커밋할 때 브랜치 이름을 함께 정리한다.
- I-4 designer PR 순서: 코드 주석이 이제 `changes/2026-12-10-u1-qa-design-issues.md`도 가리킨다(`TextField.module.css:5`, `useDimDismiss.ts:4`). 미추적 `docs/designer/changes/` 2개를 U1a·U1b보다 먼저 또는 함께 병합해야 한다.

### 8.7 tester로 넘길 것 (6장 갱신)
1. (6장 3번 대체) 터치 스크린리더(VoiceOver·TalkBack): 확인 대화상자에서 한 칸 뒤로 넘겨도 "무시" 같은 숨은 버튼이 없는지. 웹 768 미만 서랍에서는 "메뉴 닫기, 버튼"이 읽히고 눌러서 닫히는지.
2. 비밀번호를 보이게 한 채 로그인(성공·실패)한 뒤, Chrome·Safari·Edge 자동 완성 기록에 비밀번호가 남지 않는지, 비밀번호 관리자가 저장을 제안하는지(결정안 2.2 🔎, I-11).
3. 뒤로가기 복원(bfcache): 비밀번호를 보이게 한 채 다른 페이지로 갔다가 뒤로 오면 숨김 상태인지(Safari·Chrome, 셸 웹뷰).
4. 터치 기기: 딤을 탭해 닫을 때 아래 화면이 눌리지 않는지, 긴 본문을 스크롤하다 손가락이 딤에서 끝날 때 닫히지 않는지.

### 8.8 도구 (스크래치)
- 폴더: `/private/tmp/claude-501/-Users-kimminsoo--herdr-worktrees-academy-diary-feat-ui-form-dialog/bbc8126f-d9eb-4a5f-bacf-75d8b411b34b/scratchpad`
- `mut/run3.mjs`: 재검사 변이 35개. `mut/run1b.mjs`: 1차 CSS 변이·P13·D8 재실행. `br/r1.mjs`: 상태 조합·S-2·S-1 실측. `br/r2.mjs`·`br/nested.html`: 서랍 안 메뉴가 겹칠 때. `br/App.tsx`: 폼 2개·Drawer 추가.

---

## 9. 재검사 2 (후속 확인, 2026-12-10)

- 대상: 재검사 1의 Y-2·I-10·I-12를 반영한 수정분. frontend 보고는 `/private/tmp/claude-501/s/305233042753/scratchpad/u1-fix-report-2.md`, 패치 `u1a.patch`·`u1b.patch`는 같은 폴더(다시 만든 것).
- **판정: 통과.** 🔴 0 · 🟠 0 · 🟡 0 · 새 ⚪ 2. 재검사는 더 필요 없다.

### 9.1 실행
- 다음은 모두 통과했다: build --force 7/7, typecheck --force 12/12, lint --force 10/10(토큰 검사 포함, mobile-web 기존 경고 1건), test --force 순차·병렬 각 10/10(ui **128**), prettier(`packages/ui/src`). ui 테스트 실행 중 React 경고는 없었다.
- 패치: U1a는 +843 −1 = 844줄, U1b는 +452 −2 = 454줄이다. HEAD 사본에 차례로 적용하면 작업 폴더의 `packages/ui/src`·`docs/frontend`와 같다. U1a만 적용한 사본에서도 tsc·토큰 검사·oxlint·prettier가 통과하고 vitest 118개가 통과한다.

### 9.2 Y-2 — 6종 모두 잡힘
| 변이 | 결과 | 잡은 테스트 |
|---|---|---|
| C2 hover `:not`에서 `[data-focus-within]` 삭제 | 잡힘 | `styles.test.ts` 에러·hover 테스트 |
| C4 읽기 전용 투명 `:not`에서 `[data-disabled]` 삭제 | 잡힘 | `styles.test.ts` 우선순위 테스트 |
| C6 포커스 안쪽 그림자 삭제 / C7 포커스 테두리 색 삭제 | 둘 다 잡힘 | 같은 테스트(포커스 블록 단언 추가) |
| H5 pointerup에서 닫기 | 잡힘 | `Dialog.test.tsx` 딤 테스트(`pointerDown`·`pointerUp`만으로는 열림 유지) |
| R6 서랍 숨은 버튼에서 `u-visually-hidden` 삭제 | 잡힘 | `Drawer.test.tsx` `toHaveClass` |

### 9.3 I-10 — 문서 캡처 리스너 + 제출 순간 폼 확인 + ref 합침 (`PasswordField.tsx:39-73`)
- 읽은 결과: `submit`은 문서 캡처 단계에서 듣고, 제출 순간 `event.target === inputRef.current?.form`인지 확인한 뒤 숨긴다. 정리할 때도 같은 capture 플래그로 지운다. 화면 ref는 함수 ref와 객체 ref를 모두 받아 내부 ref와 합친다. 새 버그는 찾지 못했다.
- 스크래치 탐침(jsdom)으로 확인한 것:
  - 화면의 `onSubmitCapture`와 `onSubmit` 모두에서 `type=password`였다. I-11의 React 캡처 경우까지 해소된다.
  - 함수 ref는 붙을 때 `INPUT`, 뗄 때 `null`을 받는다.
  - 렌더할 때마다 새로 만든 인라인 ref도 최신 것이 칸을 받는다.
- 변이 15개 중 12개가 잡혔다. 잡힌 것: 폼 확인 없음(= 1차 P6), 버블 단계, 폼 요소 리스너, window 캡처, submit·pageshow 정리 없음(= 1차 P7), 정리 때 capture 플래그 빠짐, 화면 ref 안 넘김, 내부 ref 안 채움, flushSync 없음, persisted 검사 없음, 알림 안 비움.
  - 그중 "폼 요소 리스너"와 "window 캡처" 변이는 리스너 등록 호출을 보는 테스트(`언마운트하면 … 지운다`)만 잡는다. "`onSubmitCapture`보다 먼저 돈다"는 성질 자체를 단언하는 테스트는 없다(위 탐침으로만 확인).
- 살아남은 변이 3개:
  - 폼을 마운트 때 고정(= 1차 P8): React에서는 칸을 다시 마운트하지 않고 다른 폼으로 옮길 방법이 사실상 없어 등가에 가깝다.
  - `useCallback` deps `[]`: 화면 ref가 바뀌어도 옛 ref를 계속 쓴다. 영향 작음.
  - 함수 ref를 부르지 않음: 아래 I-15.

### 9.4 새 ⚪
- **I-14 합친 ref가 React 19 ref 정리 함수를 무시함**: `PasswordField.tsx:41-48`. 화면의 함수 ref가 정리 함수를 돌려주어도 실행되지 않는다. 대신 언마운트 때 `null`로 다시 불린다(탐침: `["붙음:INPUT","붙음:null"]`). React Hook Form의 `register`·`Controller` ref는 정리 함수를 돌려주지 않으므로 지금은 영향이 없다.
- **I-15 함수 ref 경로를 테스트하지 않음**: 테스트는 `createRef`(객체 ref)만 쓴다. W1·M2에서 쓸 React Hook Form `Controller`의 `field.ref`는 함수다. 지금 코드는 맞게 동작한다(탐침 확인). W1·M2 화면 테스트에서 "401 뒤 비밀번호 칸 포커스"(01-auth 4.1)를 확인하면 이 경로도 함께 검증된다.

### 9.5 그 밖
- I-12: `TextField.module.css:69`에 주석이 추가된 것을 확인했다(두 토큰이 같은 값일 때만 맞다는 내용).
- I-13: 그대로 둠(PM 확인 사항).
- 도구(스크래치): `mut/run4.mjs`(변이 21개), 탐침은 실행 뒤 지웠다(결과 `probe-out.txt`).
