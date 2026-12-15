/**
 * 인증 MSW 시나리오 테스트 공통 준비 (테스트 전용 — 빌드에서 제외, tsconfig exclude).
 * 불러온 테스트 파일마다 가짜 서버 하나를 띄우고, 테스트가 끝날 때마다 상태·기록·가짜 시계를 되돌린다.
 */
import { ApiErrorBodySchema } from '@academy/shared';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, vi } from 'vitest';

import type { RefreshTokenStorage } from '../auth/transport.js';
import { cookieTransport } from '../auth/transport.js';
import { createApiClient, type ApiClient, type ApiClientConfig } from '../http/client.js';
import { noLockRunner } from '../http/web-locks.js';
import { createMockAuthState, createMockHandlers } from '../mocks/handlers.js';
import { webScenarios, type MockScenario, type WebScenarioName } from '../mocks/scenarios.js';

const BASE = 'http://app.test/api/v1';

let scenario: MockScenario = webScenarios['chief-ready'];
export const mockState = createMockAuthState();
const server = setupServer(
  ...createMockHandlers({ getScenario: () => scenario, state: mockState }),
);
/** 이번 테스트에서 나간 재발급 요청 수 */
export const refreshCalls: string[] = [];
server.events.on('request:start', ({ request }) => {
  if (request.url.endsWith('/auth/refresh')) refreshCalls.push(request.url);
});
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  mockState.reset();
  refreshCalls.length = 0;
  vi.useRealTimers();
});
afterAll(() => server.close());

/** 시나리오 고르기 (웹 이름 또는 직접 만든 시나리오) */
export function pick(next: WebScenarioName | MockScenario): void {
  scenario = typeof next === 'string' ? webScenarios[next] : next;
}

/**
 * 보통 요청의 시간 초과 — 넉넉히. 병렬 `pnpm test` 부하에서 가짜 서버 응답이 61~129ms 걸려
 * 50ms 시간 초과가 먼저 울린 적이 있다(QA C1-4 B-3 리뷰 Y-1).
 * 지연 시나리오(`session-slow` 2초 등)는 이 값보다 짧게 쓰거나 `overrides`로 시간 초과를 늘린다(QA R1-3)
 */
const TEST_TIMEOUT_MS = 2_000;
/**
 * 시간 초과를 보는 요청(응답 없음 시나리오 — `delay('infinite')`)에만 쓰는 시간 초과.
 * 부하 때 정상 응답(61~129ms)보다 충분히 길게 — 시나리오가 실수로 응답하면 그 응답이 먼저 와서 테스트가 실패한다(agy Gemini 재검토 #1)
 */
const HANG_TIMEOUT_MS = 500;

export function api(overrides: Partial<ApiClientConfig> = {}) {
  return createApiClient({
    baseUrl: BASE,
    transport: cookieTransport,
    locks: noLockRunner,
    timeoutMs: TEST_TIMEOUT_MS,
    concurrentRetryDelayMs: 0,
    ...overrides,
  });
}

/**
 * 응답 없는 요청을 보낼 클라이언트 — 시간 초과만 짧다. 준비 요청(시작·로그인)은 `api()`로 넉넉히 하고,
 * 준비한 클라이언트를 주면 그 토큰 저장소를 같이 써서 로그인 상태로 보낸다(준비까지 짧으면 부하 때 준비가 끊긴다 — Y-1)
 */
export function hangingApi(signedIn?: ApiClient) {
  return api({ timeoutMs: HANG_TIMEOUT_MS, ...(signedIn && { tokenStore: signedIn.tokens }) });
}

export const credentials = {
  loginId: 'daon_chief',
  password: 'secret1234',
  product: 'WEB',
} as const;

interface CallInit {
  method?: 'GET' | 'POST';
  body?: unknown;
  token?: string;
}

function mockRequest(path: string, init: CallInit, body?: BodyInit): Request {
  return new Request(`${BASE}${path}`, {
    method: init.method ?? 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
    },
    body: body ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
    ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
  } as RequestInit);
}

/** 클라이언트 없이 가짜 서버를 직접 부른다 (응답 본문·헤더 확인용) */
export function call(path: string, init: CallInit = {}): Promise<Response> {
  return fetch(mockRequest(path, init));
}

/**
 * `open()` 전까지 본문이 끝나지 않는 요청 — 핸들러가 본문을 읽는 사이에 다른 요청을 끼워 넣는다(경합 재현).
 * `setupServer`는 본문을 다 받은 뒤 핸들러를 부르므로, MSW `getResponse(handlers, request)`로 핸들러를 직접 실행할 때 쓴다.
 */
export function gatedRequest(path: string, init: CallInit = {}) {
  let open!: () => void;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      await gate;
      controller.enqueue(new TextEncoder().encode(JSON.stringify(init.body ?? {})));
      controller.close();
    },
  });
  return { request: mockRequest(path, init, stream), open };
}

/** `getResponse`로 직접 실행할 보통 요청 */
export function plainRequest(path: string, init: CallInit = {}): Request {
  return mockRequest(path, init);
}

/** 00-common 5.3 기본 message — 가짜 서버가 보내는 코드만 */
const DEFAULT_MESSAGE_5_3: Record<string, string> = {
  VALIDATION_FAILED: '입력 내용을 확인해 주세요.',
  AUTH_REQUIRED: '로그인이 필요해요.',
  AUTH_TOKEN_EXPIRED: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  AUTH_SESSION_REVOKED: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  AUTH_INVALID_CREDENTIALS: '아이디 또는 비밀번호가 맞지 않아요. 다시 확인해 주세요.',
  AUTH_REFRESH_INVALID: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  AUTH_REFRESH_CONCURRENT: '잠시 후 다시 시도해 주세요.',
  CSRF_REJECTED: '요청을 처리하지 못했어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.',
  NOT_FOUND: '찾을 수 없는 항목이에요.',
  ACADEMY_NOT_SELECTABLE: '지금은 이 학원으로 전환할 수 없어요.',
  RATE_LIMITED: '요청이 많아 잠시 막혔어요. 잠시 후 다시 시도해 주세요.',
  INTERNAL_ERROR: '일시적인 문제로 처리하지 못했어요. 잠시 후 다시 시도해 주세요.',
};

/** 에러 응답: 00-common 5.1 형식(`ApiErrorBodySchema`) + 헤더 `X-Request-Id` = 본문 `requestId` + 5.3 기본 문구 */
export async function expectErrorBody(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  const body = ApiErrorBodySchema.parse(await response.json());
  expect(body).toMatchObject({ status, code, message: DEFAULT_MESSAGE_5_3[code] });
  expect(response.headers.get('X-Request-Id')).toBe(body.requestId);
  return body;
}

/** 셸 저장소 흉내 */
export function memoryStorage(initial: string | null) {
  const box = { value: initial };
  const storage: RefreshTokenStorage = {
    get: async () => box.value,
    set: async (token) => {
      box.value = token;
    },
    delete: async () => {
      box.value = null;
    },
  };
  return { storage, box };
}
