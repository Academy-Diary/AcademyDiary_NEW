# Research 메모리

## 현재 상태
- 2026-11-30: AI 퀴즈 생성·개념 분류용 제공자·모델 조사 완료 (초안) → `docs/research/2026-11-30-ai-quiz-model.md`
  - 추천: 1순위 Claude(`claude-opus-5-5`, 실측 결과에 따라 `claude-sonnet-5-5`로 내릴 수 있음, 경량 분류는 `claude-haiku-5-5`) / 대안 1 `gpt-6.2-sol` / 대안 2 `gemini-4-hydrogen`(18세 미만 약관 조항 해소가 전제)
  - 사용자 결정 대기 (PM 경유)

## 재사용할 만한 출처
- Anthropic 모델·가격·구조화 출력·보존: platform.claude.com/docs/en/about-claude/models/overview, …/about-claude/pricing, …/build-with-claude/structured-outputs, …/manage-claude/api-and-data-retention, …/api/rate-limits
- Google Gemini: 문서가 `aistudio.google.com/docs/*`로 옮겨짐 (models, pricing, structured-output, document-processing, rate-limits, terms). `ai.google.dev/gemini-api/docs/*`는 301 리다이렉트됨
- OpenAI: 문서가 `developers.openai.com/api/docs/*`로 옮겨짐 (models, pricing, guides/structured-outputs, guides/pdf-files, guides/your-data, supported-countries)
- 국내: console.upstage.ai/docs/models/<모델>, guide.ncloud-docs.com/docs/clovastudio-model
- 한국어 벤치(비공식): github.com/yoosful/evaluate-llm-on-korean-dataset, benchlm.ai (자체 발표 집계)

## 미해결 질문
- 현재 세대(Claude 5.5 / Gemini 4 / GPT-6.x)의 한국어 벤치마크 없음 → 실측 평가 필요
- HCX-007 토큰 요금 미확인, Solar Pro 4의 TS SDK·OpenAI 호환 여부 미확인
- Claude PDF 페이지당 토큰 수 미확인 (추정에는 2,000을 가정)
- gpt-6.2-sol의 PDF 입력 지원 여부 (모델 페이지에 표기 없음)
- Gemini 약관 "18세 미만이 접근할 가능성이 있는 API 클라이언트" 조항에 이 서비스가 해당하는지 (법률 해석)
- 원화 결제·환율(1,400원 가정) 미확인

## 작업 로그
- 2026-11-30: AI 퀴즈 모델 조사. 공식 문서로 3사 현재 모델명·가격·구조화 출력·PDF·보존 정책·한도를 확인하고, 국내 2사를 검토함. 학원당 월 비용을 추정하고(가정 명시), 평가 계획을 작성함
  - 주의: Gemini 4 Carbon/Argon은 2026-12-01에 가격 2배, Gemini 3.8/3.6 Flash는 2027-01-01에 인상
  - 주의: 이번 세션에서는 Bash·Grep 도구를 쓸 수 없었음 (Read·Write·Edit·WebSearch·WebFetch만 사용)
