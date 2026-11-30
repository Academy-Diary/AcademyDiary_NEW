# AI 퀴즈 생성·개념 분류용 AI 제공자·모델 조사

> 문서 상태: 초안 · 담당: research
> 조사일: 2026-11-30 (가격·모델명·한도는 이 날짜 기준. 바뀌는 정보이므로 결정 직전에 다시 확인할 것)

---

## 1. 조사 목적

`docs/pm/requirements.md` 5장(퀴즈·취약 분석)과 0장의 "❓ AI 제공자·모델" 결정을 돕는다.
AI가 하는 일은 두 가지다.

1. 강사 프롬프트(가이드 9문항 응답 또는 자유 입력)로 **한국어 객관식 퀴즈 생성**: 4지/5지선다, 정답, 해설, 난이도, 개념 태그
2. **개념 분류**: 강의별 기존 개념 목록에서 태그를 고르고, 맞는 것이 없으면 새 개념을 "제안"만 함

이 문서는 추천까지만 한다. 결정은 사용자가 한다.

## 2. 프로젝트 조건 (평가 기준)

| 조건 | 내용 | 평가에 미치는 영향 |
|---|---|---|
| 출력 형식 | JSON 스키마 고정: `question`, `choices[]`, `answer_index`, `explanation`, `concept_tags[]`, `difficulty` | API 차원의 **스키마 강제(constrained decoding)** 가 필요함. "JSON 모드"만으로는 부족함 |
| 정확도 | 정답 오류·사실 오류는 치명적. 과목은 수학(수식)·영어 지문·국어 등 초·중·고 | 한국어 추론 품질이 가장 중요하고, 비용은 그다음 |
| 참고자료 | 교안 텍스트·PDF 업로드(선택) | PDF를 직접 넣을 수 있는지, 컨텍스트 길이 |
| 규모 | 학원당 구성원 100명 이하, 강사 몇 명 수준 | 호출량이 적으므로 단가 차이가 절대 금액으로는 작음 |
| 서버 | NestJS 12 (ESM, TypeScript ~6.0.3) | 공식 TS SDK, zod 연동 |
| 사용자층 | 학생(미성년자)이 앱을 씀. 단, **AI를 직접 쓰는 사람은 강사(성인)** 이고 학생은 강사가 검토한 결과만 봄 | 제공자의 미성년자 관련 약관 확인 필요 |
| 개발 | 당분간 로컬 | 무료 등급이나 소액 결제로 시작할 수 있는지 |
| 레거시 | `gemini-1.5-flash` + 프롬프트로 JSON 요청 → 코드펜스를 정규식으로 지우고 `JSON.parse` (스키마 강제 없음) | 참고만. `gemini-1.5-flash`는 이미 서비스되지 않음(2.0 계열까지 종료됨, 출처 [G1]) |

## 3. 후보

모델명은 모두 각 사 공식 문서에서 2026-11-30에 확인했다.

| 제공자 | 상위 모델 | 경량 모델 | 비고 |
|---|---|---|---|
| Anthropic | `claude-opus-5-5` (Opus 5.5), `claude-sonnet-5-5` (Sonnet 5.5) | `claude-haiku-5-5` (Haiku 5.5) | 최상위 `claude-fable-5-2`는 이 용도에 비해 과하고, 30일 보존이 필수여서 제외 [A1][A5] |
| Google | `gemini-4-hydrogen` (중상위·범용), 참고로 `gemini-4-carbon`·`gemini-4-argon` (최상위 추론) | `gemini-3.5-flash-lite` | 전부 Stable [G1][G2] |
| OpenAI | `gpt-6.2-sol` (범용 주력) | `gpt-6-luna` (대량·저비용) | 최상위 `gpt-6.2-astra`는 $8/$40이라 제외 [O1] |
| 업스테이지 | `solar-pro-4` (`solar-pro-4-260806`) | (Solar Mini 4. 공식 가격은 미확인) | 한국어 특화 [U1][U2] |
| 네이버 | `HCX-007` | — | 구조화 출력은 HCX-007만 지원 [N1] |

## 4. 비교표

가격 단위는 USD / 100만 토큰(MTok), 표준(실시간) 요금이다.

| 항목 | Claude Opus 5.5 | Claude Sonnet 5.5 | Claude Haiku 5.5 | Gemini 4 Hydrogen | Gemini 3.5 Flash-Lite | GPT-6.2 Sol | GPT-6 Luna | Solar Pro 4 | HCX-007 |
|---|---|---|---|---|---|---|---|---|---|
| 입력 / 출력 단가 | $4 / $20 | $2 / $10 | $0.10 / $0.50 (프롬프트 10만 토큰 이하) | $1.50 / $7.50 | $0.30 / $2.50 | $2 / $10 | $0.10 / $0.50 | 정가 $0.30 / $1.20 (현재 프로모션 $0.15 / $0.60) | **미확인** |
| 스키마 강제 | ✅ stable, 제약 디코딩으로 스키마 준수 보장 | ✅ 동일 | ✅ 동일 | ✅ 지원. 단, 문서상 "문법적으로 유효한 JSON"까지만 보장하고 값 검증은 앱이 해야 함 | ✅ (모델 페이지 미확인. 전 모델 공통 기능으로 추정) | ✅ `strict: true` 시 스키마 준수 보장 | ✅ (주력 모델과 같은 기능으로 추정, 미확인) | ✅ 지원 표기. 강제 수준은 미확인 | ✅ HCX-007만. 추론·이미지 입력과 동시 사용 불가 |
| PDF 직접 입력 | ✅ 최대 600페이지, 128MB | ✅ | ✅ | ✅ 50MB / 1,000페이지, 페이지당 약 560토큰(기본값) | ✅ (미확인) | ✅ `input_file`, 50MB (주력 모델 페이지에는 표기 없음) | 미확인 | ✗ (별도 Document Parse API 필요) | ✗ (텍스트만) |
| 컨텍스트 / 최대 출력 | 1M / 128K | 1M / 128K | 1M / 128K | 1M / 64K | 1M (미확인) | 1.05M / 128K | 1.05M / 128K | 512K / 128K | 128K / 32K |
| 지연 등급(제공자 표기) | 보통 | 빠름 | 가장 빠름 | 표기 없음 ("speed and efficiency") | "가장 빠름·저렴" | 표기 없음 | 표기 없음 | 미확인 | 미확인 |
| 한국어 근거 | 직전 세대 Opus 5: KMMLU-Pro 95.64 (개인 측정) | 직전 세대 Sonnet 5: 85.83 (개인 측정) | **근거 부족** | **근거 부족** | **근거 부족** | 직전 세대 GPT-5.6 Sol: 93.64 (개인 측정) | 직전 세대 GPT-5.6 Luna: 85.54 (개인 측정) | KMMLU-Pro 79.2 (자체 발표 집계) | 자체 주장만 있음 |
| TS SDK | `@anthropic-ai/sdk` (+ `zodOutputFormat`) | 〃 | 〃 | `@google/genai` | 〃 | `openai` (+ `zodTextFormat`) | 〃 | OpenAI 호환 여부 미확인 | 미확인 (LangChain Python 연동만 확인) |
| 한국 이용 | ✅ 지원 국가 | ✅ | ✅ | ✅ 공식 목록에 있음. 단, 서울 서버에서 위치 오류가 났다는 커뮤니티 보고가 있음 | ✅ | ✅ 지원 국가 | ✅ | ✅ | ✅ (국내 사업자) |
| 학습 활용(기본값) | 사용 안 함 | 〃 | 〃 | 유료: 사용 안 함 / **무료 등급: 사용함** | 〃 | 사용 안 함 | 〃 | 미확인 | 미확인 |
| 미성년자 약관 | 미성년자 대상 서비스는 안전장치를 두는 조건으로 허용 | 〃 | 〃 | ⚠️ **18세 미만이 접근할 가능성이 있는 API 클라이언트에서 사용 금지** | 〃 | 18세 미만 대상은 안전장치 필요. 13세 미만 개인정보는 ZDR 없이 처리 금지 | 〃 | 미확인 | 미확인 |

## 5. 항목별 근거

### 5.1 한국어 품질·추론(정답 정확도)

- **현재 세대 모델(Claude 5.5 / Gemini 4 / GPT-6.x)의 한국어 벤치마크는 찾지 못했다 → "근거 부족".**
- 보조 근거로 **직전 세대** 결과를 쓴다. 개인이 2026-08에 측정한 결과이고 공식 자료가 아니다 [B1].

| 모델 | KMMLU-HARD | KMMLU-Pro |
|---|---|---|
| Claude Opus 5 | 88.40 | 95.64 |
| GPT-5.6 Sol | 85.04 | 93.64 |
| GPT-5.6 Terra | 77.86 | 84.44 |
| Claude Sonnet 5 | 77.44 | 85.83 |
| GPT-5.6 Luna | 75.76 | 85.54 |

- 국내 모델은 KMMLU-Pro 기준 Solar Pro 4 79.2%, A.X K2 80.5%, K-EXAONE 2.0 69.1%다. 대부분 제공자가 발표한 수치를 모은 것이라 위 표와 직접 비교할 수 없다 [B2].
- Gemini는 한국어 벤치마크 수치를 찾지 못했다.
- 해석:
  - 직전 세대에서는 **상위 등급(Opus·Sol)과 그 아래 등급 사이의 차이가 국내 모델과 해외 모델 사이의 차이보다 컸다.**
  - KMMLU는 지식 객관식 시험이어서 "문항을 만들고 정답을 맞게 다는 능력"과 같지 않다. 그래서 **8장의 소규모 실측 평가가 결정의 핵심 근거가 되어야 한다.**

### 5.2 구조화 출력(JSON 스키마 강제)

- **Claude**: `output_config.format`(`type: "json_schema"`). Stable 기능이다 [A3].
  - 제약 디코딩(constrained decoding)으로 "항상 유효한 JSON, 필수 필드·타입 보장, 스키마 위반 때문에 재시도할 필요 없음"을 명시한다.
  - 지원하지 않는 것: `minimum`/`maximum`, `minLength`, 1을 넘는 `minItems`, `oneOf`, 재귀 스키마. 객체에는 `additionalProperties: false`가 필수다.
  - 새 스키마로 처음 요청할 때는 문법 컴파일 때문에 지연이 생긴다. 컴파일 결과는 24시간 캐시된다.
- **OpenAI**: Responses API의 `text.format`(`json_schema`, `strict: true`). "JSON 모드와 달리 스키마 준수를 보장"한다고 명시한다. 거부(refusal)는 별도 출력으로 온다 [O3].
- **Gemini**: `response_format`에 `mime_type: "application/json"`과 `schema`를 준다. 제약 디코딩을 쓴다 [G4].
  - 다만 문서는 "문법적으로 올바른 JSON"이라고만 하고, "값은 반드시 앱에서 검증하라"고 한다.
  - `minLength`/`maxLength`/`uniqueItems` 등은 **조용히 제거되고 강제되지 않는다.**
  - 현재 JS SDK 예시는 `client.interactions.create` 형태라서, 레거시의 `generateContent`와 API 모양이 다르다.
- **HCX-007**: Structured Outputs를 지원한다. 단, 추론·이미지 입력·Function calling과 **동시에 쓸 수 없다** [N1]. 수학 문항에서 추론을 끄고 생성해야 한다는 뜻이라 정확도 측면에서 불리하다.
- **Solar Pro 4**: "Structured outputs 지원"이라고만 표기되어 있고, 강제 방식은 미확인이다 [U2].

**이 프로젝트에 맞춘 스키마 설계 제안** (모든 제공자가 공통으로 지원하는 범위로 제한):

- `answer_index`
  - 숫자 범위(`minimum`/`maximum`)는 Claude가 지원하지 않는다.
  - 그래서 **`enum: [0,1,2,3,4]`** 로 두고, 4지선다인지는 앱에서 다시 검사한다.
- `choices` 개수(4 또는 5)
  - 스키마로 강제할 수 없는 제공자가 있다.
  - 그래서 **앱의 zod 검증**으로 확인하고, 틀리면 해당 문항만 다시 생성한다.
- `concept_tags`
  - **`enum`(강의의 기존 개념 ID 목록)** 으로 강제한다. 새 개념은 별도 필드 **`proposed_concepts[]`(자유 문자열)** 로 분리한다.
  - 이렇게 하면 요구사항 "기존 목록에서 고르거나, 새 개념은 제안만"이 스키마 수준에서 보장된다.
  - 이 enum은 강의마다 바뀌므로 Claude에서는 강의마다 첫 요청에 문법 컴파일 지연이 생긴다. 24시간 동안 캐시된다.
- `difficulty`: `enum: ["하","중","상"]`.

### 5.3 PDF·긴 문서 입력

- **Claude**: 모든 활성 모델이 PDF를 지원한다. 요청당 최대 600페이지(컨텍스트 1M 미만이면 100페이지), 128MB다. 페이지마다 텍스트와 이미지를 함께 처리한다 [A4].
  - 페이지당 토큰 수는 이번 조사에서 확인하지 못했다(미확인). 비용 추정에서는 페이지당 2,000토큰을 가정했다.
  - Files API는 ZDR 대상이 아니다. PDF는 요청 본문에 base64로 직접 넣는 쪽이 보존 측면에서 유리하다 [A5].
- **Gemini**: 50MB, 1,000페이지까지 받는다. Gemini 3·4는 페이지당 약 280(low) / 560(medium, 기본) / 1,120(high) 토큰이어서 **PDF 비용이 가장 낮다** [G5]. Files API에 올린 파일은 48시간 보관된다.
- **OpenAI**: `input_file`(base64, file_id, URL)로 받는다. 요청당 50MB이고, 텍스트와 페이지 이미지를 함께 넣는다. 페이지 수 제한은 표기되어 있지 않다 [O4]. GPT-6.2 Sol 모델 페이지에는 PDF 입력이 표기되어 있지 않아서, 지원 여부를 실측으로 확인해야 한다 [O5].
- **Solar·HCX**: 이 모델들에 PDF를 직접 넣을 수 없다. 서버에서 텍스트를 추출해 넣어야 하고(Upstage는 Document Parse API가 따로 있음), 수식·표가 많은 교안은 추출 품질이 문제가 된다.
- 교안 수십 페이지는 모든 후보의 컨텍스트(HCX 128K 이상) 안에 들어간다. 그래서 컨텍스트 길이는 변별 요소가 아니다.

### 5.4 가격과 학원당 월 비용 추정

**가정** (모두 추정치다. 실측 평가 때 실제 토큰 수로 보정해야 한다):

| 항목 | 값 | 근거 |
|---|---|---|
| 생성 횟수 | 강사 5명 × 주 3회 = 주 15회 → **월 65회** (4.33주) | PM 지시 예시 |
| 문항 수 | 회당 10문항 | 〃 |
| 입력(참고자료 없음) | 3,000토큰 (지시문, 가이드 응답, 스키마, 개념 목록) | 추정 |
| 입력(참고자료 있음) | 23,000토큰 (위 3,000 + PDF 10페이지 × 2,000) | 추정. Gemini는 페이지당 560이라 실제로는 더 적음 |
| 출력 | 6,000토큰 (문항 10개 × 약 300 = 3,000 + 추론/thinking 3,000) | 추정. 추론 토큰은 출력 단가로 과금됨 |
| 여유분 | 계산 결과 × 1.5 (재생성, 문항별 재시도, 개념 재분류) | 추정 |
| 환율 | 1 USD = 1,400원 | **미확인 가정** |

월 토큰량은 다음과 같다.
- 참고자료 없음: 입력 65 × 3,000 = **0.195M**, 출력 65 × 6,000 = **0.39M**
- 참고자료 있음: 입력 65 × 23,000 = **1.495M**, 출력 0.39M

계산식: 월 비용 = 입력M × 입력단가 + 출력M × 출력단가

| 모델 | 참고자료 없음 | 참고자료 있음 | 있음 ×1.5 (원화) |
|---|---|---|---|
| Claude Opus 5.5 ($4/$20) | 0.195×4 + 0.39×20 = **$8.58** | 1.495×4 + 7.80 = **$13.78** | $20.67 (약 29,000원) |
| Gemini 4 Carbon/Argon ($4/$20, 12/1부터) | $8.58 | $13.78 | $20.67 |
| Claude Sonnet 5.5 ($2/$10) | 0.39 + 3.90 = **$4.29** | 2.99 + 3.90 = **$6.89** | $10.34 (약 14,500원) |
| GPT-6.2 Sol ($2/$10) | $4.29 | $6.89 | $10.34 |
| Gemini 4 Hydrogen ($1.50/$7.50) | 0.29 + 2.93 = **$3.22** | 2.24 + 2.93 = **$5.17** | $7.76 (약 10,900원) |
| Gemini 3.5 Flash-Lite ($0.30/$2.50) | 0.06 + 0.98 = **$1.03** | 0.45 + 0.98 = **$1.42** | $2.13 (약 3,000원) |
| Solar Pro 4 (정가 $0.30/$1.20) | 0.06 + 0.47 = **$0.53** | 0.45 + 0.47 = **$0.92** | $1.38 (약 1,900원) |
| Claude Haiku 5.5 / GPT-6 Luna ($0.10/$0.50) | 0.02 + 0.20 = **$0.21** | 0.15 + 0.20 = **$0.34** | $0.51 (약 700원) |
| HCX-007 | 미확인 | 미확인 | — |

결과 해석:
- **가장 비싼 상위 모델도 학원당 월 3만 원 이하**다. 단가 차이가 커 보여도 이 규모에서는 절대 금액이 작다. 그래서 **정확도를 우선해 모델을 고르는 것이 합리적**이다.
- 비용의 대부분은 **출력(특히 추론 토큰)** 이다. 추론 강도(effort/thinking level)를 높이면 출력 토큰이 2~3배가 될 수 있다(미확인 추정).
- 토크나이저마다 한국어 토큰 수가 다르다. Claude는 4.7 이후 새 토크나이저가 같은 텍스트에서 약 30% 더 많은 토큰을 만든다고 명시한다 [A2]. 위 추정은 ±2배 오차가 있다고 봐야 한다.
- 할인 수단:
  - Claude는 프롬프트 캐시 읽기가 Opus·Sonnet 5.5에서 입력 단가의 5%다.
  - Batch는 50% 할인이지만 비동기다 [A2]. 강사가 생성 결과를 기다리는 화면이므로 Batch는 맞지 않는다.

### 5.5 지연 시간·사용량 한도

- **지연**
  - 공식 등급 표기가 있는 곳은 Anthropic뿐이다(Opus "보통", Sonnet "빠름", Haiku "가장 빠름") [A1].
  - 10문항에 추론까지 하면 **수십 초가 걸릴 수 있다(미확인 추정).** 어느 제공자를 쓰든 **비동기 생성(작업 상태 조회)이나 스트리밍 UX**를 전제로 설계하는 것이 안전하다.
- **Claude 한도** [A6]
  - 가장 낮은 Start 등급에서도 Sonnet·Haiku·Opus 5.5가 4,000 RPM, 입력 2M 토큰/분이다. 이 규모에서는 충분하다.
  - 월 지출 상한은 Start $500, Build $1,000이다. 조직 단위로 **직접 월 상한을 더 낮게 설정할 수 있다.**
  - 신규 조직은 이보다 낮은 Evaluation 등급에서 시작할 수 있다.
- **Gemini 한도** [G6]
  - 결제 계정을 연결하면 Tier 1이다(등급 상한 $250, 10분당 $10 지출 제한).
  - 모델별 RPM은 문서에 없고 AI Studio에서만 확인할 수 있다.
  - Hydrogen·3.8 Flash·Flash-Lite에는 무료 등급이 있다. 다만 **무료 등급 데이터는 학습에 쓰이므로** 실제 데이터를 넣으면 안 된다.
- **OpenAI 한도**: GPT-6.2 Sol의 최저 등급(Build)은 5,000 RPM, 1M TPM이다 [O5].

### 5.6 TypeScript SDK

| 제공자 | 패키지 | 구조화 출력 헬퍼 |
|---|---|---|
| Anthropic | `@anthropic-ai/sdk` | `zodOutputFormat` (`@anthropic-ai/sdk/helpers/zod`), `client.messages.parse()` → `parsed_output`. 지원하지 않는 제약은 설명문으로 옮긴 뒤, 응답을 원래 zod 스키마로 다시 검증한다 [A3] |
| OpenAI | `openai` | `zodTextFormat` (`openai/helpers/zod`), `responses.parse()` → `output_parsed` [O3] |
| Google | `@google/genai` | zod 헬퍼는 없다. JSON Schema를 직접 주고 `z.fromJSONSchema()`로 검증한다 [G4] |
| 업스테이지·네이버 | 공식 TS SDK 확인 못 함 | — |

- NestJS 12(ESM)와의 호환성은 이번 조사 범위 밖이다(미확인). 설치 단계에서 backend가 확인해야 한다.
- 제공자 공통 추상화 라이브러리로는 Vercel AI SDK(`ai`)가 있다. `generateText` + `Output.object({ schema })`로 여러 제공자의 구조화 생성을 같은 방식으로 다룬다 [V1]. 다만 제공자별 네이티브 스키마 강제를 쓰는지는 문서에서 확인하지 못했다(미확인).

### 5.7 한국 이용·결제

- Anthropic·OpenAI·Google 모두 **한국을 공식 지원 국가 목록에 포함**한다 [A7][O6][G7].
- Gemini는 서울 서버에서 "User location is not supported" 오류가 났다는 커뮤니티 보고가 있다 [G8]. 개별 사례이고 공식 확인은 아니다.
- 결제
  - Anthropic: USD, 신용카드(선불 크레딧), 대규모 고객은 청구서 결제 [A2]
  - OpenAI: USD. 결제 방식 세부는 미확인
  - Google: Cloud 결제 계정을 쓴다. 원화 결제 가능 여부는 미확인
  - 네이버 클라우드·업스테이지: 국내 결제 가능성이 높지만 미확인
- 해외 제공자를 쓰면 사업자 카드로 달러 결제를 하게 되고, 해외 결제 수수료와 부가세 처리를 확인해야 한다(미확인).

### 5.8 데이터 보존·학습 활용·미성년자

- **Anthropic** [A5]
  - API 데이터는 명시적 허락 없이 학습에 쓰지 않는다.
  - 대화 내용은 기본적으로 보존하지 않는다. 예외는 Fable·Mythos 계열(Covered Models)로, 30일 보존이 필수다. 그래서 추천 후보에서 제외했다.
  - 다만 안전 시스템이 플래그한 콘텐츠는 최대 2년 보존될 수 있다.
  - Batch(29일 보존)와 Files API(삭제할 때까지 보존)는 ZDR 대상이 아니다.
  - ZDR은 영업팀을 통해 신청한다.
  - 미성년자 대상 서비스는 "AI임을 고지" 등 안전장치를 두는 조건으로 허용한다 [A8].
- **OpenAI** [O2][O7]
  - API 데이터는 기본적으로 학습에 쓰지 않는다.
  - 오남용 모니터링을 위해 최대 30일 보존한다. Responses API의 애플리케이션 상태도 기본 30일 보존된다.
  - ZDR은 승인제다.
  - 18세 미만 대상 서비스는 안전장치가 필요하다. **13세 미만(또는 각국 동의 연령 미만)의 개인정보는 ZDR 없이 처리하지 말 것**을 요구한다.
- **Google** [G3][G9]
  - 유료 서비스는 학습에 쓰지 않는다. 오남용 감지를 위한 "제한된 기간" 로그가 있고, 기간은 명시되어 있지 않다.
  - **무료 서비스는 개선·개발에 쓰이고, 사람이 검토할 수 있다.**
  - ⚠️ 약관에 **"18세 미만을 대상으로 하거나 18세 미만이 접근할 가능성이 있는 API 클라이언트에서 사용 금지"** 조항이 있다.
  - 이 서비스는 학생 앱을 포함한다. AI 기능 자체는 강사 웹에서만 쓰지만, 이 조항에 해당하는지는 **법률 해석이 필요하다.** 레거시가 Gemini를 썼더라도 재구축 때 그대로 따르기 어려운 가장 큰 이유다.
- **학생 데이터가 들어가지 않도록 하는 방침(공통 제안)**
  1. 생성·분류 요청에 **학생 이름·ID·연락처·성적 원본을 넣지 않는다.** '취약 보완' 모드는 "취약 개념 이름 목록"만 넘긴다.
  2. 강사가 올린 PDF에 학생 정보가 있을 수 있다. 업로드 화면에 "학생 개인정보가 포함된 자료를 올리지 마세요"를 안내한다.
  3. 학생 답안은 AI에 보내지 않는다. 취약 분석은 문항의 `concept_tags`를 DB에서 집계해 계산한다(AI 호출 없음).
  4. 제공자의 파일 저장 기능(Files API)은 쓰지 않고, PDF는 요청에 직접 넣는다(보존 최소화).
  5. 무료 등급·플레이그라운드에는 실제 자료를 넣지 않는다.
  6. 위 원칙을 지키면 미성년자가 AI와 **직접** 상호작용하지 않는다. 그래도 학생에게 보이는 퀴즈 화면에 "AI가 생성하고 강사가 검토한 문항" 같은 고지를 두는 것을 검토한다.

### 5.9 교체 용이성(제공자를 나중에 바꾸기 쉽게)

1. **포트·어댑터 구조**
   - `apps/api`에 `QuizGenerator` 인터페이스(예: `generate(input): Promise<GeneratedQuiz>`, `classify(questions, concepts)`)를 둔다.
   - 제공자별 어댑터(`AnthropicQuizGenerator`, `OpenAiQuizGenerator` 등)를 NestJS provider 토큰으로 주입한다.
   - 설정은 환경변수(`AI_PROVIDER`, `AI_MODEL`)로 고른다.
2. **스키마는 한 곳에만 둔다**
   - `packages/shared`에 zod로 정의하고, 어댑터가 각 제공자 형식으로 변환한다.
   - 스키마는 **세 제공자가 공통으로 지원하는 기능만** 쓴다(5.2의 enum 방식, `additionalProperties: false`, 전 필드 required, `oneOf`·숫자 범위·길이 제약 금지).
   - 응답은 어떤 제공자든 **앱에서 zod로 한 번 더 검증**한다.
3. **프롬프트는 제공자 중립 템플릿으로 버전 관리한다.** 생성 결과에 `provider`, `model`, `prompt_version`을 함께 저장한다(나중에 품질 문제를 추적하는 데 필요하다).
4. **골든셋 평가**: 8장의 평가 세트를 저장해 두고, 모델·제공자를 바꿀 때 다시 돌려 회귀를 확인한다.
5. **선택지: Vercel AI SDK(`ai`)**
   - 어댑터를 직접 만드는 대신 이 라이브러리를 쓸 수 있다.
   - 장점은 교체 비용이 작다는 것이다.
   - 단점은 의존성이 하나 늘고, 제공자별 최신 기능(PDF 블록, 추론 강도 등)이 늦게 반영될 수 있다는 것이다.
   - 호출 지점이 1~2곳뿐이므로 **얇은 자체 어댑터가 더 단순할 수 있다.** 결정은 backend 검토 사항이다.

## 6. 추천

### 1순위: Anthropic Claude (생성 = `claude-opus-5-5`, 실측 결과에 따라 `claude-sonnet-5-5`로 내릴 수 있음)

이유:
1. **정확도 근거가 가장 강하다.** 직전 세대 Opus 5가 공개 측정에서 KMMLU-HARD·Pro 모두 1위였다(88.40 / 95.64) [B1]. 현재 세대 수치는 없으므로 실측으로 확인해야 한다.
2. **스키마 강제가 stable이고 "준수 보장"을 명시한다.** zod 헬퍼가 지원하지 않는 제약까지 응답 후 검증해 준다. 고정 스키마 요구사항에 가장 직접적으로 맞는다.
3. **PDF를 직접 넣을 수 있고**(600페이지, 1M 컨텍스트), 텍스트와 이미지를 함께 처리한다. 수식·도표가 든 교안에 유리하다.
4. **약관 위험이 낮다.** 기본적으로 학습에 쓰지 않고 내용을 보존하지 않는다. 미성년자 대상 서비스에 대한 허용 조건이 명시되어 있다.
5. 비용은 가장 비싼 축이지만 학원당 월 약 $13~21(여유분 1.5배 포함, 약 1.8만~2.9만 원)이다. 예산이 빠듯하면 **Sonnet 5.5로 절반**이 된다(여유분 포함 월 약 $6~10).
6. 개념 분류만 따로 하는 경량 작업(강사가 문항을 고친 뒤 태그를 다시 추천하는 경우 등)은 **Haiku 5.5**(월 1천 원 미만)로 나눌 수 있다. 같은 SDK와 같은 스키마 방식을 쓴다.

### 대안 1: OpenAI `gpt-6.2-sol`

- 단가가 Sonnet 5.5와 같다($2/$10). 직전 세대 GPT-5.6 Sol의 한국어 점수(93.64)는 Opus 5 다음이고 Sonnet 5보다 높았다.
- `strict` 구조화 출력이 스키마 준수를 보장한다.
- **Claude Opus 5.5가 실측에서 기대만큼 나오지 않거나, Sonnet급 가격에서 더 나은 정확도가 필요할 때 가장 유력한 대안**이다.
- 확인할 점:
  - 모델 페이지에 PDF 입력이 표기되어 있지 않다(실측으로 확인).
  - 13세 미만 개인정보 처리 시 ZDR이 필요하다. 위 방침대로 학생 데이터를 보내지 않으면 해당되지 않는다.

### 대안 2(저비용·PDF 효율): Google `gemini-4-hydrogen`

- PDF 토큰이 가장 적고, 단가도 낮다($1.50/$7.50).
- **18세 미만 관련 약관 조항이 해소되지 않으면 추천하지 않는다.** 스키마 보장 수준도 다른 두 곳보다 약하게 서술되어 있다.

### 국내 모델에 대한 의견

- **Solar Pro 4**: 매우 싸고($0.30/$1.20) 한국어 특화이며 512K 컨텍스트를 지원한다. 하지만 공개 근거가 자체 발표 수준(KMMLU-Pro 79.2)이라 상위 해외 모델보다 낮다. PDF를 직접 넣을 수 없고 TS SDK도 확인하지 못했다. **평가 후보 5순위로 넣어 볼 가치는 있지만**, 정답 정확도가 핵심인 이 기능의 1순위로는 근거가 부족하다.
- **HCX-007**: 구조화 출력과 추론을 동시에 쓸 수 없다. 수학 정답 정확도에 불리하다. 가격도 확인하지 못했다. **비추천**이다(근거: [N1]).

## 7. 위험 요소

| 위험 | 내용 | 완화 |
|---|---|---|
| 정답 오류 | 어떤 모델도 0%를 보장하지 않는다 | 강사 검토 화면(요구사항에 이미 있음)에서 정답·해설을 강조 표시한다. 생성 후 **같은 모델이나 다른 모델로 "정답 재풀이 검증"** 을 한 번 더 돌려 불일치 문항을 경고하는 방안을 검토한다(비용 약 2배, 그래도 월 수만 원 이내) |
| 가격·모델 변경 | Gemini 4 Carbon/Argon은 **2026-12-01 가격이 2배**로 오르고, 3.8/3.6 Flash는 2027-01-01에 오른다 [G3]. Gemini 2.5 계열은 12-01에 다른 모델로 자동 전환된다 [G1]. Claude 5.5 계열은 2027년 9~10월 이전에는 은퇴하지 않는다 [A1] | 5.9의 교체 구조, 생성 결과에 모델명 저장 |
| 약관(Gemini 18세 미만) | 이 서비스가 해당되는지 해석이 필요하다 | Gemini를 고를 경우 사전에 법률 검토 |
| 학생 개인정보 유출 | 강사가 올리는 PDF에 섞여 들어갈 수 있다 | 5.8 방침, 업로드 시 안내 |
| 지연 | 추론 + 10문항이면 수십 초 걸릴 수 있다(추정) | 비동기 작업과 진행 표시, 문항 수 상한(가이드상 최대 20) |
| 비용 폭주 | 버그나 남용으로 반복 호출이 생길 수 있다 | 제공자 콘솔에서 월 지출 상한을 설정하고(Claude 지원 확인 [A6]), 앱에서 학원·강사별 일일 생성 횟수를 제한 |
| 추정치 오차 | 토큰 수는 가정값이다 | 8장 평가에서 실제 `usage`를 기록해 4장의 추정을 다시 계산 |

## 8. 품질 검증 방법 제안 (소규모 평가 계획 — 실행하지 않음)

- **대상 모델(3개, 필요하면 5개)**: `claude-opus-5-5`, `claude-sonnet-5-5`, `gpt-6.2-sol` (선택: `gemini-4-hydrogen`, `solar-pro-4`)
- **준비물**: 각 제공자의 API 키(사용자 승인 후 발급). 예산 상한은 평가 전체 $30 이내로 잡는다(추정). 문항 120개 × 5개 모델이라도 4장 단가 기준으로 수 달러 수준이다.
- **샘플 프롬프트 세트(12개)**: 과목 6개 × 입력 방식 2개

| # | 과목·학년 | 가이드 응답 예 | 참고자료 |
|---|---|---|---|
| 1 | 초5 수학 — 분수의 덧셈 | 개념 확인, 하:중 = 5:5, 4지, 계산 | 없음 / 교안 PDF 3쪽 |
| 2 | 중2 수학 — 일차함수 | 시험 대비, 중:상 = 6:4, 5지, 계산 + 자료 해석(그래프) | 없음 / 수식 포함 PDF |
| 3 | 고1 수학 — 이차방정식 판별식 | 취약 보완, 상 위주, 5지, 함정 선지 포함 | 없음 / PDF |
| 4 | 중3 영어 — 독해(지문 제공) | 수업 복습, 4지, 사례 적용(주제·빈칸) | 영어 지문 텍스트 |
| 5 | 고2 국어 — 비문학 독해 | 시험 대비, 5지, 자료 해석 | 지문 텍스트 |
| 6 | 중1 과학 — 물질의 상태 변화 | 개념 확인, 4지, 개념 정의 | 없음 / PDF |

- 각 프롬프트를 **자유 입력 버전**과 **가이드 9문항 버전**으로 만든다. 같은 강의의 개념 목록(예: 8~12개)과 기대 개념 태그를 미리 정해 둔다.
- 1회 10문항 × 12개 × 모델 3개 = **문항 360개**

**자동 측정 항목**:
1. 스키마 통과율: 앱 zod 검증 기준. 선지 개수와 `answer_index` 범위 포함
2. 개념 태그가 기존 목록에서 선택된 비율과 `proposed_concepts` 남발 정도
3. 요청한 난이도 비율과 문항 수를 지켰는지
4. 지연(p50/p95)과 실제 입력·출력·추론 토큰 수, 그리고 이를 바탕으로 4장 비용 재계산

**사람 평가 항목**: 과목 강사 2명이 **모델명을 가린 채** 평가한다.
1. **정답 오류**: 정답이 틀림, 복수 정답, 정답 없음 → 가장 중요한 지표
2. 해설과 정답이 일치하는지, 사실 오류가 있는지
3. 출제 범위(가이드 2번, PDF)를 벗어났는지
4. 한국어 자연스러움과 학년 수준 적합성 (1~5점)
5. 오답 선지의 질 (그럴듯함, 1~5점)
6. 그대로 배포 가능 / 약간 수정 / 폐기

**판정 기준(제안)**:
- 정답 오류율 ≤ 1%를 1차 필터로 쓴다.
- 이 필터를 통과한 모델 가운데 "그대로 배포 가능" 비율이 가장 높은 모델을 고른다.
- 차이가 작으면(예: 5%p 이내) 가격과 지연이 낮은 모델을 고른다.
- 수학 문항은 정답 재풀이 검증 단계를 넣었을 때와 넣지 않았을 때를 함께 비교해, 검증 단계를 둘지 결정한다.

## 9. 사용자가 결정할 질문

1. **월 예산 상한**: 학원당 AI 비용을 얼마까지 허용할지(예: 월 1만 원 / 3만 원). 이에 따라 Opus급이냐 Sonnet급이냐가 갈린다.
2. **API 키·결제 주체**: 서비스 운영자 계정 하나로 모든 학원의 비용을 부담하고 요금에 포함할지, 학원이 각자 키를 등록할지. 운영자 부담이면 학원별 사용량 집계와 상한 기능이 필요하다.
3. **품질 평가(8장) 진행 여부**: 진행한다면 어느 제공자의 계정·키를 만들지. 계정 생성과 결제는 사용자가 직접 해야 한다.
4. **Gemini 후보 유지 여부**: 18세 미만 관련 약관 때문에 처음부터 제외할지, 법률 검토를 거쳐 유지할지.
5. **정답 재풀이 검증 단계**: 비용이 약 2배가 되더라도 생성 후 자동 검증을 넣을지.
6. **추상화 방식**: 자체 어댑터로 할지 Vercel AI SDK로 할지. backend 검토가 필요하다.
7. **AI 고지**: 학생 화면에 "AI 생성·강사 검토" 표시를 넣을지(일부 제공자 정책이 권장).

## 10. 출처 목록 (모두 2026-11-30 확인)

**Anthropic**
- [A1] Models overview — https://platform.claude.com/docs/en/about-claude/models/overview
- [A2] Pricing — https://platform.claude.com/docs/en/about-claude/pricing
- [A3] Structured outputs — https://platform.claude.com/docs/en/build-with-claude/structured-outputs
- [A4] PDF support — https://platform.claude.com/docs/en/build-with-claude/pdf-support
- [A5] API and data retention — https://platform.claude.com/docs/en/manage-claude/api-and-data-retention
- [A6] Rate limits — https://platform.claude.com/docs/en/api/rate-limits
- [A7] Supported countries — https://www.anthropic.com/supported-countries
- [A8] Guidelines for organizations serving minors — https://support.claude.com/en/articles/9307344 (검색 결과 요약으로 확인. 본문 전체는 읽지 않음)

**Google**
- [G1] Models — https://aistudio.google.com/docs/models (구 `ai.google.dev/gemini-api/docs/models`에서 리다이렉트됨)
- [G2] 모델별 페이지 — https://aistudio.google.com/docs/models/gemini-4-hydrogen , …/gemini-4-carbon , …/gemini-4-argon , …/gemini-4-neon , …/gemini-3.8-flash
- [G3] Pricing — https://aistudio.google.com/docs/pricing
- [G4] Structured output — https://aistudio.google.com/docs/structured-output
- [G5] Document processing — https://aistudio.google.com/docs/document-processing
- [G6] Rate limits — https://aistudio.google.com/docs/rate-limits
- [G7] Available regions — https://ai.google.dev/available_regions
- [G8] (커뮤니티, 보조) 서울 서버 위치 오류 보고 — https://discuss.ai.google.dev/t/gemini-api-returns-user-location-is-not-supported-from-a-seoul-server-south-korea/186896
- [G9] Gemini API Additional Terms — https://aistudio.google.com/docs/terms

**OpenAI**
- [O1] Models — https://developers.openai.com/api/docs/models
- [O2] Your data — https://developers.openai.com/api/docs/guides/your-data
- [O3] Structured outputs — https://developers.openai.com/api/docs/guides/structured-outputs
- [O4] PDF files — https://developers.openai.com/api/docs/guides/pdf-files
- [O5] gpt-6.2-sol — https://developers.openai.com/api/docs/models/gpt-6.2-sol
- [O6] Supported countries — https://developers.openai.com/api/docs/supported-countries
- [O7] Under 18 API guidance — https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance (검색 결과 요약으로 확인)
- 가격 — https://developers.openai.com/api/docs/pricing

**국내**
- [U1] Upstage models — https://console.upstage.ai/docs/models
- [U2] Solar Pro 4 — https://console.upstage.ai/docs/models/solar-pro-4
- [N1] CLOVA Studio 모델 — https://guide.ncloud-docs.com/docs/clovastudio-model (2026-11-24 갱신본). HCX 요금은 https://www.ncloud.com/product/aiService/clovaStudio 에서 찾지 못함 → 미확인

**벤치마크 (보조 근거)**
- [B1] (개인 측정, 비공식) evaluate-llm-on-korean-dataset — https://github.com/yoosful/evaluate-llm-on-korean-dataset (2026-08 실행)
- [B2] (집계 사이트, 자체 발표 위주) BenchLM KMMLU-Pro — https://benchlm.ai/benchmarks/kmmlupro

**기타**
- [V1] Vercel AI SDK — Generating structured data — https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data
