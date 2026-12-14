# 상태·오류 화면 버튼 모양 — 사용자 결정 반영 기록

> 구분: 사용자 결정 반영 기록 · 담당: designer · 작성: 2026-12-14 · 결정: 사용자 2026-12-14 (C1-4 상태 화면 시안 검토 — PM이 만든 비교 페이지)
> 요청: PM. 반영한 문서의 상태 줄은 PM이 관리하므로 고치지 않았다.
> PM 답(2026-12-14): 6장 해석 2건 승인, 5장 Q1·Q4·Q5 승인 → 8장에 추가 반영. **Q2는 W3 시안 검토 때, Q3는 1-6 설계 때 정한다(미결).**
> 확인한 것: `design-system.md` 1장·7.1·7.15(승인됨), `screens/00-layout.md` 4장(승인됨), `screens/01-auth.md` 2.5·8장·12장(승인됨), 프로토타입 `00-foundation/{design-system,web-layout,mobile-layout}.html`·`01-auth/{web-auth,mobile-auth}.html`, QA 보고서 `docs/qa/reports/2026-12-09-0-5-c1-3-mobile-errors.md` Y-2·Z-2(읽기만 함), 구현 `apps/mobile-web/src/states/CommonStates.tsx`(읽기만 함)

---

## 1. 사용자 결정 (원문 요지)

| # | 결정 |
|---|---|
| 1 | 상태·오류 화면의 **[로그아웃]은 모두 Secondary(outline)**. 화면 종류나 '다른 학원 소속 있음/없음'에 따라 Tertiary로 바꾸지 않는다. |
| | 모바일 예: L-S5c 보호자 동의 대기 = [새로고침] Primary + [로그아웃] Secondary |
| | L-S6c 이용 정지 = 다른 학원 있음: [다른 학원 선택] Primary + [로그아웃] Secondary / 없음: [로그아웃] Secondary 하나 |
| | L-S6d 소속 해제 = 있음: [다른 학원 선택] Primary + [로그아웃] Secondary / 없음: [가족 코드로 학원 추가] Primary + [로그아웃] Secondary |
| | L-S9 이용할 학원 없음 = [가족 코드로 학원 추가] Primary + [로그아웃] Secondary |
| | 그래서 시안의 '결정 1(갈 곳 없는 L-S6c의 로그아웃 모양)'은 따로 정하지 않아도 된다. |
| 2 | **[다시 시도]는 모두 Secondary(outline)**. 탭 안 L-S3a, 화면 전체 L-S3a, L-S7 모두. 로딩 중 문구는 그대로 둔다. |
| 3 | 같은 규칙을 **웹(원장·강사·운영자) 상태·오류 화면에도 적용**한다(구현은 frontend W3 때). |

## 2. 규칙을 적은 곳 (한 곳)

- `design-system.md` **7.1 버튼** 끝: "☑️ 상태·오류 화면의 [로그아웃]·[다시 시도] 모양". 대상은 00-layout 4장의 공통 상태 화면(L-S*)과 그 모양을 쓰는 오류 화면(01-auth 2.5 요청 제한 화면)이고, 웹과 모바일에 똑같이 적용한다.
- 화면 명세(00-layout 4장 표, 01-auth 8장)에는 버튼마다 모양 표기만 붙이고 규칙 원문은 7.1을 가리키게 했다.

## 3. 바뀐 문서·절

| 문서 | 바뀐 절 |
|---|---|
| `docs/designer/design-system.md` | 7.1(규칙 추가), 13장 변경 이력 |
| `docs/designer/screens/00-layout.md` | 4장 상태 화면 표의 버튼 칸(L-S3a·L-S5a·L-S5b·L-S5c·L-S6a·L-S6b·L-S6c·L-S6d·L-S7·L-S9), 표 아래 "버튼 모양" 줄 추가, 7장 변경 이력 |
| `docs/designer/screens/01-auth.md` | 2.5 요청 제한 화면, 8.1 [로그아웃], 8.2 L-S6d 버튼 표, 8.4 D-2 표·본문, 13장 변경 이력 |
| `docs/designer/prototypes/00-foundation/mobile-layout.html` | L-S5c·L-S9 [로그아웃], L-S7 전체 화면 [다시 시도], 설계 메모 4곳(L-S3a·L-S5c·L-S9·L-S7) |
| `docs/designer/prototypes/00-foundation/web-layout.html` | L-S5b [로그아웃], L-S6c [다른 학원 선택]·[로그아웃], 설계 메모 4곳(L-S3a·L-S5b·L-S6c·L-S9) |

## 4. 이전 값 → 새 값

### 4.1 문서

00-layout 4장 표에는 원래 버튼 모양 표기가 거의 없었다. 그래서 프로토타입·구현마다 모양이 달랐다. "이전"에는 문서 표기와 함께, 참고로 당시 프로토타입 모양을 적는다.

| 문서·절 | 화면·버튼 | 이전 | 새 |
|---|---|---|---|
| design-system 7.1 | 상태·오류 화면 공통 | 규칙 없음 | [로그아웃]·[다시 시도]는 언제나 Secondary. 화면이나 다른 소속 유무에 따라 바꾸지 않음. [다시 시도] loading 표시는 그대로 |
| 00-layout 4장 | L-S3a [다시 시도] | 표기 없음(프로토타입 Secondary, 모바일 구현 Primary — QA Y-2) | (Secondary — 콘텐츠 영역 안·화면 전체 모두) |
| | L-S5a [로그아웃] | 표기 없음(웹 프로토타입 Secondary) | (Secondary) |
| | L-S5b [로그아웃] | 표기 없음(web-layout **Tertiary** / web-auth Secondary) | (Secondary) |
| | L-S5c [새로고침]·[로그아웃] | 표기 없음(mobile-layout Primary + **Tertiary**) | [새로고침](Primary) [로그아웃](Secondary) |
| | L-S6a [로그아웃] | 표기 없음(웹 프로토타입 Secondary) | (Secondary) |
| | L-S6b 버튼 | 표기 없음(Primary는 01-auth 8.4 D-2에만 있었음) | [다른 학원 선택](Primary) [로그아웃](Secondary) / 없으면 [학원 키로 합류 신청](Primary) [로그아웃](Secondary) |
| | L-S6c 버튼 | 표기 없음(web-layout [다른 학원 선택] Secondary + [로그아웃] **Tertiary**). 다른 소속이 없을 때 문장 없음 | [다른 학원 선택](Primary) [로그아웃](Secondary) / 다른 소속이 없으면 [로그아웃](Secondary) 하나 |
| | L-S6d 버튼 | 표기 없음(Primary는 01-auth 8.2에만 있었음) | [다른 학원 선택](Primary) [로그아웃](Secondary) / 없으면 웹 [학원 키로 합류 신청](Primary)·모바일 [가족 코드로 학원 추가](Primary) + [로그아웃](Secondary) |
| | L-S7 전체 화면 [다시 시도] | 표기 없음(mobile-layout **Primary**, 모바일 구현 Primary) | (Secondary — 전체 화면. 배너에는 버튼 없음) |
| | L-S9 버튼 | 표기 없음(mobile-layout Primary + **Tertiary**, web-layout Primary + Secondary) | 웹 [학원 키로 합류 신청](Primary) [로그아웃](Secondary) / 모바일 [가족 코드로 학원 추가](Primary) [로그아웃](Secondary) |
| | 표 아래 | 없음 | "☑️ 버튼 모양" 줄 — design-system 7.1을 가리키고, 표기가 없는 버튼은 이번 결정 범위 밖임을 적음 |
| 01-auth 2.5 | 요청 제한 화면 [다시 시도] | "L-S3a와 같은 모양"(모양 표기 없음) | [다시 시도](Secondary — L-S3a와 같음, design-system 7.1) |
| 01-auth 8.1 | [로그아웃] | "6장과 같음(모바일은 AU-M5 포함)" | 뒤에 "모양은 화면이나 다른 소속 유무와 관계없이 Secondary" 추가 |
| 01-auth 8.2 | L-S6d 버튼 표 4칸 | [로그아웃] | [로그아웃](Secondary) |
| 01-auth 8.4 D-2 | L-S6b·L-S6d 행 | [로그아웃], L-S6d는 [학원 키로 합류 신청]·[가족 코드로 학원 추가] 모양 표기 없음 | [로그아웃](Secondary), L-S6d 두 버튼 (Primary) |
| | L-S5b·L-S6c 행 | "[다른 학원 선택] 없이 00-layout 나머지 버튼만" | 뒤에 "(L-S6c는 [로그아웃](Secondary) 하나)" 추가 |
| | 본문 "있을 때 L-S6b는…" | [다른 학원 선택](Primary) / [로그아웃] | [다른 학원 선택](Primary) / [로그아웃](Secondary) |

### 4.2 프로토타입

| 파일 | 화면·버튼 | 이전 | 새 |
|---|---|---|---|
| `00-foundation/mobile-layout.html` | L-S5c [로그아웃] | `btn-tertiary` | `btn-secondary` |
| | L-S9 [로그아웃] | `btn-tertiary` | `btn-secondary` |
| | L-S7 전체 화면 [다시 시도] | `btn-primary` | `btn-secondary` |
| | 설계 메모(L-S3a·L-S5c·L-S9·L-S7) | — | 버튼 모양과 결정 날짜 한 줄씩 |
| `00-foundation/web-layout.html` | L-S5b [로그아웃] | `btn-tertiary` | `btn-secondary` |
| | L-S6c [다른 학원 선택] | `btn-secondary` | `btn-primary` |
| | L-S6c [로그아웃] | `btn-tertiary` | `btn-secondary` |
| | 설계 메모(L-S3a·L-S5b·L-S6c·L-S9) | — | 버튼 모양과 결정 날짜 한 줄씩. L-S5b에는 "[새로고침]·[다른 학원 선택] 모양은 PM 확인 중" |
| `01-auth/web-auth.html` | L-S5b·L-S6d [로그아웃] | `btn-secondary` | 변경 없음(이미 맞음) |
| `01-auth/mobile-auth.html` | L-S6d [로그아웃] | `btn-secondary` | 변경 없음(이미 맞음) |
| `00-foundation/design-system.html` | 섹션 에러 블록 [다시 시도] | `btn-secondary` | 변경 없음(이번 결정 대상 밖 — 5장 Q4) |

## 5. 고치지 않고 질문으로 돌린 것

| ID (상태) | 내용 | 디자이너 추천 |
|---|---|---|
| Q1 (✅ 승인·반영 — 8장) | **원칙 1·7.1 "Primary 1개"와의 관계.** design-system 1장 원칙 1은 "주요 동작은 화면당 1개(Primary 버튼 1개)"이고, 7.1 Primary 용도는 "화면의 주 동작 **1개**"다. 이번 결정으로 **Primary가 하나도 없는 상태 화면**이 생긴다: L-S3a·L-S7·01-auth 2.5([다시 시도] 하나), 다른 소속이 없을 때의 L-S6c([로그아웃] 하나). "최대 1개"로 읽으면 충돌하지 않는다(L-S3b·L-S4 [처음 화면으로]도 이미 Secondary 하나). 하지만 "반드시 1개"로 읽으면 충돌한다 | 원칙은 그대로 두고, 원칙 1 괄호에 "(Primary 버튼은 최대 1개 — 상태 화면처럼 없을 수도 있음)"을 덧붙여 뜻을 분명히 하기. 사용자 승인 후 반영 |
| Q2 (⏳ 미결 — **W3 웹 상태 화면 시안 검토 때** PM이 사용자에게 묻는다) | **버튼이 3개인 상태 화면.** 00-layout 4장 "모양"은 "버튼(주 1개 + 보조 1개까지)"이다. 그런데 L-S5b([새로고침] [다른 학원 선택] [로그아웃])와, 학원이 둘 이상인 원장의 L-S5a·L-S6a(01-auth 8.3 — [다른 학원 선택] 추가)는 버튼이 3개다. 지금까지 web-layout은 L-S5b의 [로그아웃]을 Tertiary로 그려 "보조"를 하나로 맞췄는데, 이번 결정으로 Secondary가 2개가 됐다. 또 이 화면들의 [새로고침]·[다른 학원 선택] 모양이 문서에 없다. 프로토타입도 서로 다르다(web-layout L-S5b: [새로고침] Primary / web-auth L-S5b: 셋 다 Secondary) | ① 4장 "모양"을 "주 1개 + 보조 2개까지"로 고치기. ② L-S5a·L-S5b [새로고침]은 L-S5c와 같은 Primary로. ③ 버튼이 3개일 때 [다른 학원 선택]은 Secondary로 두고, 순서는 주 → [다른 학원 선택] → [로그아웃](세 화면 모두 웹 전용). L-S6a는 [정보 수정해 재신청](Primary) → [다른 학원 선택](Secondary) → [로그아웃](Secondary). 승인되면 web-auth L-S5b 프로토타입도 맞춤 |
| Q3 (⏳ 미결 — **1-6 설계 때** 정한다) | **AU-W2·AU-M2(1-6 이월, 비밀번호 변경 강제 화면)의 [로그아웃]은 Tertiary다**(01-auth 12.2, 두 프로토타입 모두). 이 화면은 상태 화면이 아니라 폼 화면이다. 하지만 01-auth 8.1은 계정 표시 규칙을 "전체 화면 상태와 같은 규칙"으로 묶고 있다. 이번 결정의 "상태·오류 화면"에 들어가는지 정해야 한다 | 1-6 설계 때 정하기. 이 화면도 막힌 전체 화면이고 빠져나갈 길은 [로그아웃]뿐이라, 같은 Secondary로 맞추는 것을 추천 |
| Q4 (✅ 승인·반영 — 8장) | **[다시 시도]의 범위.** 결정 원문은 L-S3a(탭 안·화면 전체)와 L-S7이다. designer는 01-auth 2.5 요청 제한 화면을 "L-S3a와 같은 모양"이라는 기존 문장에 따라 같은 규칙에 넣었다(해석). 다음은 규칙 밖으로 두었다. 첫째, 7.15 섹션 로드 실패 블록의 [다시 시도]다. 프로토타입은 이미 Secondary라 모양은 같다. 둘째, 드롭다운·목록 끝·알림 패널의 "· [다시 시도]" 글자 버튼이다. 셋째, danger 토스트의 "다시 시도" 동작이다 | 2.5는 지금처럼 포함. 섹션 로드 실패 블록은 규칙에 넣기(모양 변화 없음, 7.15 표에 "(Secondary)" 표기만 추가). 글자 버튼·토스트 동작은 다른 컴포넌트이므로 그대로 둠 |
| Q5 (✅ 승인·반영 — 8장) | **[다시 시도]·[새로고침]의 아이콘.** 프로토타입은 `refresh` 아이콘을 붙였지만 design-system 7.18 아이콘 표에는 없고, 구현에도 없다. 이 문제는 QA Z-2의 두 번째 질문이며, 이번 결정에는 들어 있지 않다 | 아이콘 없이 글자만 쓰기(구현 그대로). 상태 화면에는 이미 64 아이콘 원이 있어서 버튼 아이콘은 중복이다. 승인되면 프로토타입에서 아이콘을 지움 |

## 6. 해석해 반영한 것 — ✅ PM 승인(2026-12-14, 사용자 결정 범위 그대로)

- **웹 L-S6c [다른 학원 선택]을 Primary로 적었다.** 결정 1은 모바일 L-S6c를 예로 들었고, 결정 3은 같은 규칙을 웹에도 적용하라고 했다. 01-auth에서 웹 L-S6b·L-S6d의 [다른 학원 선택]은 이미 Primary였다. 그래서 웹 L-S6c도 같게 했다. web-layout 프로토타입은 Secondary에서 Primary로 바꿨다.
- **01-auth 2.5 요청 제한 화면 [다시 시도]를 Secondary로 적었다**(5장 Q4).
- **L-S6b·L-S6d·L-S9 웹의 Primary 표기**([다른 학원 선택]·[학원 키로 합류 신청])는 새로 정한 것이 아니다. 01-auth 8.2·8.4 D-2에 이미 있던 것을 00-layout 표에 옮겨 적었다.

## 7. 구현 참고 (frontend — PM 전달용)

- 모바일 웹 `apps/mobile-web/src/states/CommonStates.tsx`의 `RetryButton`은 `variant="primary"`로 고정되어 있다. 주석도 "모바일은 Primary(이 화면의 유일한 할 일)"이다. 이번 결정과 맞추려면 콘텐츠 영역 L-S3a·전체 화면 L-S3a·L-S7 모두 Secondary로 바꿔야 한다. loading 문구 "다시 시도 중"은 그대로 둔다. QA C1-3 보고서의 Y-2·Z-2 중 '버튼 변형' 부분은 이 결정으로 해소된다(모두 Secondary). 아이콘 부분은 Q5 승인으로 "글자만"이 됐다. 구현은 이미 글자만이라 바꿀 것이 없다. 섹션 로드 실패 블록의 [다시 시도]도 Secondary다(Q4).
- C1-4 모바일 상태 화면(L-S5c·L-S6c·L-S6d·L-S9)의 [로그아웃]은 Secondary다. 웹은 W3 때 같은 규칙을 적용한다.

## 8. 추가 반영 (PM 답 2026-12-14 — Q1·Q4·Q5 승인)

| 문서·파일 | 절·화면 | 이전 | 새 |
|---|---|---|---|
| `design-system.md` | 1장 원칙 1 | 주요 동작은 화면당 1개(Primary 버튼 1개) | 주요 동작은 화면당 최대 1개(Primary 버튼은 최대 1개 — 상태 화면처럼 없을 수 있음) (Q1) |
| | 7.1 버튼 표 Primary 용도 | 화면의 주 동작 **1개** | 화면의 주 동작 — **최대 1개**(상태 화면처럼 없을 수 있음) (Q1) |
| | 7.1 상태·오류 화면 규칙 — 대상 문장 | L-S*와 01-auth 2.5 | 7.15 섹션 로드 실패 블록의 [다시 시도]를 더하고, 드롭다운·목록 끝·알림 패널의 글자 버튼과 토스트 동작(7.12)은 대상이 아님을 명시 (Q4) |
| | 7.1 같은 규칙 — [다시 시도] 행 | L-S3a(콘텐츠 영역 안·화면 전체), L-S7 | 뒤에 "7.15 섹션 로드 실패 블록" 추가 (Q4) |
| | 7.15 표 "섹션 로드 실패" 행 | [다시 시도] | [다시 시도](Secondary — 7.1 상태·오류 화면 규칙) (Q4) |
| | 7.18 | 없음 | ☑️ 상태 화면·섹션 로드 실패 블록의 [다시 시도]·[새로고침]은 아이콘 없이 글자만 (Q5 — QA C1-3 Z-2가 아이콘 사용 여부를 문서에 적어 달라고 해서 한 줄 추가) |
| | 13장 | — | 추가 반영 3줄 |
| `prototypes/00-foundation/mobile-layout.html` | L-S3a [다시 시도], L-S5c [새로고침], L-S7 [다시 시도] | `refresh` 아이콘 + 글자 | 글자만 (Q5) |
| `prototypes/00-foundation/web-layout.html` | L-S3a [다시 시도], L-S5a·L-S5b [새로고침] | `refresh` 아이콘 + 글자 | 글자만 (Q5) |
| | L-S5b 설계 메모 | "[새로고침]·[다른 학원 선택]의 모양은 아직 문서에 정하지 않았어요(PM 확인 중)" | "버튼 3개일 때 [새로고침]·[다른 학원 선택]의 모양과 배치는 W3 시안 검토 때 정해요" (Q2 처리 시점) |
| `prototypes/00-foundation/design-system.html` | 섹션 에러 블록 견본 2곳 [다시 시도] | `refresh` 아이콘 + 글자 | 글자만 (Q5) |
| | 버튼 절 설명 | 화면당 Primary 1개 | 화면당 Primary 최대 1개(상태 화면처럼 없을 수 있음) (Q1) |
| 이 문서 | 머리말·5장·6장·7장 | — | PM 답 기록, Q 상태 표시(Q1·Q4·Q5 승인·반영, Q2·Q3 미결·처리 시점), 6장 승인, 7장 아이콘·섹션 블록 문장 |

- 쓰이지 않게 된 `i-refresh` 심볼 정의(프로토타입 3개)는 그대로 두었다. 화면에는 보이지 않는다.
- 01-auth·00-layout은 이번 추가 반영으로 바뀌지 않았다. Q2·Q3이 정해지면 그때 고친다.
