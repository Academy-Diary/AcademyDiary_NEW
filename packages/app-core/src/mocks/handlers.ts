/**
 * MSW 핸들러 — 01-auth 3.2(재발급)·3.4(세션)·00-common 5.1(에러 본문) 계약을 흉내 낸다.
 * 응답은 shared 스키마(`RefreshResponseSchema`·`SessionResponseSchema`)를 통과하는 모양이다(handlers.test.ts).
 * 실제 API(1-1)가 생기면 개발 서버 기본값은 실제 API다(`dev:mock` = `vite --mode mock`일 때만 가짜).
 * 경로는 `*\/api/v1/...` — 브라우저(상대 경로)·테스트(절대 주소) 모두 맞는다.
 */
import { http, HttpResponse, delay } from 'msw';

import type { MockScenario } from './scenarios.js';

export const MOCK_ACCESS_TOKEN = 'mock-access-token';
const ACCESS_TTL_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 60 * 24 * 60 * 60 * 1000;

function requestId(): string {
  return crypto.randomUUID();
}

function errorResponse(status: number, code: string, message: string) {
  const id = requestId();
  return HttpResponse.json(
    { status, code, message, requestId: id },
    { status, headers: { 'X-Request-Id': id } },
  );
}

export interface MockHandlerOptions {
  /** 현재 시나리오 (테스트·개발 서버가 바꿀 수 있게 함수로 받는다) */
  getScenario: () => MockScenario;
  /** 재발급 성공 응답의 access 토큰 (테스트에서 회전을 흉내 낼 때) */
  accessToken?: () => string;
}

export function createMockHandlers({
  getScenario,
  accessToken = () => MOCK_ACCESS_TOKEN,
}: MockHandlerOptions) {
  let rotation = 0;
  return [
    http.post('*/api/v1/auth/refresh', async ({ request }) => {
      const scenario = getScenario();
      if (scenario.refresh === 'network-error') return HttpResponse.error();
      if (scenario.refresh === 'unauthorized') {
        return errorResponse(
          401,
          'AUTH_REFRESH_INVALID',
          '로그인이 만료됐어요. 다시 로그인해 주세요.',
        );
      }
      if (scenario.refresh === 'server-error') {
        return errorResponse(
          500,
          'INTERNAL_ERROR',
          '일시적인 문제로 처리하지 못했어요. 잠시 후 다시 시도해 주세요.',
        );
      }
      let body: unknown = null;
      try {
        body = await request.json();
      } catch {
        body = null;
      }
      const sent = (typeof body === 'object' && body !== null ? body : {}) as {
        refreshToken?: unknown;
        academyId?: unknown;
      };
      const usesBody = typeof sent.refreshToken === 'string';
      // 보낸 학원은 그 학원의 소속 행이 있을 때만 유지한다(01-auth 2.6 "재발급 때 유지" — 시나리오 세션의 활성 학원·목록으로 흉내).
      // 아니면 시나리오 세션의 활성 학원(기본 학원 규칙 흉내) → 앱은 activeAcademyId가 달라 세션을 다시 받는다
      const fallbackAcademyId = scenario.data?.activeAcademy?.academyId ?? null;
      const keepable = new Set([
        ...(fallbackAcademyId === null ? [] : [fallbackAcademyId]),
        ...(scenario.data?.memberships.map((m) => m.academyId) ?? []),
      ]);
      const activeAcademyId =
        typeof sent.academyId === 'number' && keepable.has(sent.academyId)
          ? sent.academyId
          : fallbackAcademyId;
      const now = Date.now();
      rotation += 1;
      return HttpResponse.json(
        {
          accessToken: accessToken(),
          accessTokenExpiresAt: new Date(now + ACCESS_TTL_MS).toISOString(),
          ...(usesBody
            ? {
                refreshTransport: 'BODY',
                refreshToken: `mock-refresh-${rotation}`,
                refreshTokenExpiresAt: new Date(now + REFRESH_TTL_MS).toISOString(),
              }
            : { refreshTransport: 'COOKIE', refreshToken: null, refreshTokenExpiresAt: null }),
          activeAcademyId,
        },
        { headers: { 'X-Request-Id': requestId() } },
      );
    }),

    http.get('*/api/v1/auth/session', async ({ request }) => {
      const scenario = getScenario();
      if (request.headers.get('Authorization') !== `Bearer ${accessToken()}`) {
        return errorResponse(401, 'AUTH_REQUIRED', '로그인이 필요해요.');
      }
      switch (scenario.session) {
        case 'invalid':
          // 필수 필드 누락·알 수 없는 state 값 — 방어 파싱 확인용
          return HttpResponse.json({ user: { id: 'x' }, state: 'SOMETHING_NEW' });
        case 'html':
          return new HttpResponse('<!doctype html><title>502</title>', {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          });
        case 'server-error':
          return errorResponse(
            500,
            'INTERNAL_ERROR',
            '일시적인 문제로 처리하지 못했어요. 잠시 후 다시 시도해 주세요.',
          );
        case 'slow':
          await delay(2000);
          break;
        case 'ok':
          break;
      }
      if (!scenario.data) return errorResponse(401, 'AUTH_REQUIRED', '로그인이 필요해요.');
      return HttpResponse.json(scenario.data, { headers: { 'X-Request-Id': requestId() } });
    }),
  ];
}
