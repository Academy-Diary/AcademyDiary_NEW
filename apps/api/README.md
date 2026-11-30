# @academy/api

아카데미 다이어리의 API 서버입니다. NestJS 12 (ESM 전용), TypeScript ~6.0, Vitest.

## 실행

```bash
cp .env.example .env
pnpm --filter @academy/api dev      # http://localhost:3000
```

| 엔드포인트 | 설명 |
|---|---|
| `GET /health` | 헬스 체크 — `{ status: 'ok', roles: [...] }` |

환경 변수는 [`.env.example`](.env.example)을 참고하세요.

## 명령

```bash
pnpm --filter @academy/api dev         # 개발 서버 (watch)
pnpm --filter @academy/api build       # 빌드 (dist/)
pnpm --filter @academy/api start:prod  # 빌드 결과 실행
pnpm --filter @academy/api typecheck
pnpm --filter @academy/api lint        # oxlint
pnpm --filter @academy/api test        # 단위 테스트 (src/**/*.spec.ts)
pnpm --filter @academy/api test:e2e    # e2e 테스트 (test/)
```

## 작성 규칙

- ESM 전용 — 상대 import에 `.js` 확장자를 붙이고, `__dirname` 대신 `import.meta.dirname`을 사용합니다.
- API 요청·응답 타입과 도메인 상수는 `@academy/shared`에 둡니다.
- API는 승인된 명세(`docs/backend/api/`)에 있는 것만 구현합니다.
- NestJS 12 관련 세부 가이드는 [`AGENTS.md`](AGENTS.md), 프로젝트 공통 규칙은 루트 [`CLAUDE.md`](../../CLAUDE.md)를 참고하세요.
