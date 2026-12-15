/**
 * MSW 핸들러 — 01-auth 3.1(로그인)·3.2(재발급)·3.3(전환)·3.4(세션)·3.5(로그아웃)·00-common 5.1(에러 본문) 계약을 흉내 낸다.
 * 성공 응답은 shared 스키마를, 에러 응답은 `ApiErrorBodySchema`를 통과한다(handlers.test.ts·auth-scenarios.test.ts).
 * 잘못된 데이터 시나리오만 일부러 어긋난다.
 * 실제 API(1-1)가 생기면 개발 서버 기본값은 실제 API다(`dev:mock` = `vite --mode mock`일 때만 가짜).
 * 경로는 `*\/api/v1/...` — 브라우저(상대 경로)·테스트(절대 주소) 모두 맞는다.
 * 상태를 바꾸는 핸들러는 본문을 먼저 읽고, 판정·상태 변경은 기다림 없이 한 번에 한다 —
 * 그사이 끝난 로그아웃을 덮어써 다시 로그인 상태로 만들지 않게(실서버도 로그아웃이 이긴다, QA F2c Y-1).
 */
import {
  AcademyStatus,
  AuthProduct,
  ErrorCode,
  LOGIN_ID_INPUT_MAX_LENGTH,
  LoginRequestSchema,
  MemberRole,
  RefreshTransport,
  SessionState,
  UserStatus,
  type ActiveAcademy,
  type SessionMembership,
  type SessionResponse,
} from '@academy/shared';
import { http, HttpResponse, delay } from 'msw';

import { defaultMessageForCode } from '../http/errors.js';
import type { MockFailure, MockRefreshResult, MockScenario } from './scenarios.js';

export const MOCK_ACCESS_TOKEN = 'mock-access-token';
const ACCESS_TTL_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 60 * 24 * 60 * 60 * 1000;
/** 전환으로 원장 학원이 활성이 될 때의 신청 시각 (픽스처와 같은 값) */
const APPLIED_AT = '2026-11-30T01:20:00.000Z';
/** 전환으로 원장 반려 학원이 활성이 될 때의 예시 사유 (픽스처 `chiefRejected`와 같은 문장) */
const SAMPLE_REJECT_REASON = '사업자 정보와 학원 이름이 일치하지 않아요.';

/** app-core `DEFAULT_MESSAGES`에 없는 코드의 00-common 5.3 기본 message (서버가 보낼 문장 그대로) */
const INVALID_CREDENTIALS_MESSAGE = '아이디 또는 비밀번호가 맞지 않아요. 다시 확인해 주세요.';
const NOT_SELECTABLE_MESSAGE = '지금은 이 학원으로 전환할 수 없어요.';
const REFRESH_CONCURRENT_MESSAGE = '잠시 후 다시 시도해 주세요.';

function requestId(): string {
  return crypto.randomUUID();
}

interface ErrorExtra {
  message?: string;
  headers?: Record<string, string>;
  fieldErrors?: { field: string; code: string; message: string }[];
}

function errorResponse(status: number, code: string, extra: ErrorExtra = {}) {
  const id = requestId();
  return HttpResponse.json(
    {
      status,
      code,
      message: extra.message ?? defaultMessageForCode(code),
      requestId: id,
      ...(extra.fieldErrors ? { fieldErrors: extra.fieldErrors } : {}),
    },
    { status, headers: { 'X-Request-Id': id, ...extra.headers } },
  );
}

/** 500 / 연결 실패 / 응답 없음(앱의 시간 초과가 끊는다 — node에서는 프로세스를 붙잡지 않음) */
async function failure(kind: MockFailure) {
  if (kind === 'network-error') return HttpResponse.error();
  if (kind === 'timeout') await delay('infinite');
  return errorResponse(500, ErrorCode.INTERNAL_ERROR, {
    message: '일시적인 문제로 처리하지 못했어요. 잠시 후 다시 시도해 주세요.',
  });
}

function rateLimited(scenario: MockScenario) {
  return errorResponse(429, ErrorCode.RATE_LIMITED, {
    headers: scenario.retryAfter === undefined ? {} : { 'Retry-After': scenario.retryAfter },
  });
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** shared 스키마가 내는 아이디 길이 초과 문구 (서버와 같은 문장) */
function loginIdTooLongMessage(): string {
  const result = LoginRequestSchema.safeParse({
    loginId: 'a'.repeat(LOGIN_ID_INPUT_MAX_LENGTH + 1),
    password: 'x',
    product: 'WEB',
    refreshTransport: 'COOKIE',
  });
  return result.error?.issues[0]?.message ?? defaultMessageForCode(ErrorCode.VALIDATION_FAILED);
}

/** 전환 뒤 `state` (01-auth 2.4 — 위에서부터 처음 맞는 것. 선택 가능한 소속만 오므로 학원 정지·소속 대기는 없다) */
function switchedState(session: SessionResponse, target: SessionMembership): SessionState {
  if (
    session.product === AuthProduct.MOBILE &&
    session.user.status === UserStatus.PENDING_CONSENT
  ) {
    return SessionState.CONSENT_PENDING;
  }
  if (target.academyStatus === AcademyStatus.PENDING) return SessionState.ACADEMY_PENDING;
  if (target.academyStatus === AcademyStatus.REJECTED) return SessionState.ACADEMY_REJECTED;
  return SessionState.READY;
}

/**
 * 전환 대상 소속 → 활성 학원·상태 (`selectable`인 것만 온다 — 01-auth 2.4·2.6·3.4).
 * - 지금 활성 학원으로 다시 전환(3.3-4 멱등): 활성 학원 필드는 그대로, `state`만 다시 계산
 * - 다른 학원: 원장만 `appliedAt`, 원장 반려 학원은 예시 사유
 * - 흉내 내지 않음: 다른 학원으로 갈 때 `approvalAckRequired`(승인 확인 기록 — 1-3)·`reappliedAt`은 항상 false·null
 */
function switchedSession(session: SessionResponse, target: SessionMembership): SessionResponse {
  const state = switchedState(session, target);
  if (session.activeAcademy?.academyId === target.academyId) return { ...session, state };
  const { selectable: _selectable, ...fields } = target;
  const isChief = target.role === MemberRole.CHIEF;
  const activeAcademy: ActiveAcademy = {
    ...fields,
    rejectReason:
      isChief && target.academyStatus === AcademyStatus.REJECTED ? SAMPLE_REJECT_REASON : null,
    appliedAt: isChief ? APPLIED_AT : null,
    reappliedAt: null,
    approvalAckRequired: false,
  };
  return { ...session, state, activeAcademy };
}

/**
 * 가짜 서버가 기억하는 로그인 상태. 시나리오 객체가 바뀌면 다음 요청 때 처음으로 돌아간다.
 * 같은 시나리오를 여러 테스트가 이어 쓰면 `reset()`을 부른다(예: afterEach·시나리오를 고를 때).
 */
export interface MockAuthState {
  reset(): void;
}

interface AuthStateData {
  scenario: MockScenario | null;
  /** initial = 시나리오 그대로(시작 재발급 전), signed-in = 토큰 발급됨, signed-out = 로그아웃·재발급 401 뒤 */
  auth: 'initial' | 'signed-in' | 'signed-out';
  /** 로그인·전환으로 바뀐 세션 (null = 시나리오 `data`) */
  session: SessionResponse | null;
  /** 지금 access의 만료 시각 (null = 만료 없음) */
  accessExpiresAt: number | null;
  /** concurrent-once: 이번 재발급에서 409를 이미 보냄 → 다시 보낸 재발급은 성공 (재발급마다 409 한 번 뒤 성공) */
  concurrentSent: boolean;
  rotation: number;
}

const stateData = new WeakMap<MockAuthState, AuthStateData>();

function initialData(): AuthStateData {
  return {
    scenario: null,
    auth: 'initial',
    session: null,
    accessExpiresAt: null,
    concurrentSent: false,
    rotation: 0,
  };
}

export function createMockAuthState(): MockAuthState {
  const state: MockAuthState = {
    reset() {
      stateData.set(state, initialData());
    },
  };
  state.reset();
  return state;
}

export interface MockHandlerOptions {
  /** 현재 시나리오 (테스트·개발 서버가 바꿀 수 있게 함수로 받는다) */
  getScenario: () => MockScenario;
  /** 발급하는 access 토큰 (테스트에서 회전을 흉내 낼 때) */
  accessToken?: () => string;
  /** 로그인 상태 (테스트가 `reset()`하려면 직접 만들어 넘긴다) */
  state?: MockAuthState;
}

export function createMockHandlers({
  getScenario,
  accessToken = () => MOCK_ACCESS_TOKEN,
  state = createMockAuthState(),
}: MockHandlerOptions) {
  /** 이번 요청의 시나리오와 상태 (시나리오가 바뀌었으면 상태를 처음으로) */
  function current(): { scenario: MockScenario; st: AuthStateData } {
    const scenario = getScenario();
    let st = stateData.get(state) ?? initialData();
    if (st.scenario !== scenario) st = { ...initialData(), scenario };
    stateData.set(state, st);
    return { scenario, st };
  }

  function currentSession(scenario: MockScenario, st: AuthStateData): SessionResponse | null {
    return st.session ?? scenario.data;
  }

  /** access 발급 — 로그인 상태로 바꾸고 응답 필드를 만든다 */
  function issueAccess(scenario: MockScenario, st: AuthStateData) {
    const now = Date.now();
    st.auth = 'signed-in';
    st.accessExpiresAt = scenario.accessTtlMs === undefined ? null : now + scenario.accessTtlMs;
    return {
      accessToken: accessToken(),
      accessTokenExpiresAt: new Date(now + (scenario.accessTtlMs ?? ACCESS_TTL_MS)).toISOString(),
    };
  }

  /** 로그인·재발급 응답의 refresh 필드 (요청이 BODY면 본문에 실음 — 판별 유니온) */
  function refreshFields(st: AuthStateData, usesBody: boolean) {
    if (!usesBody) {
      return { refreshTransport: 'COOKIE', refreshToken: null, refreshTokenExpiresAt: null };
    }
    st.rotation += 1;
    return {
      refreshTransport: 'BODY',
      refreshToken: `mock-refresh-${st.rotation}`,
      refreshTokenExpiresAt: new Date(Date.now() + REFRESH_TTL_MS).toISOString(),
    };
  }

  /** 인증이 필요한 요청의 Bearer 검사 (AuthGuard 흉내 — 01-auth 4.1). 통과면 null */
  function guard(request: Request, st: AuthStateData) {
    if (request.headers.get('Authorization') !== `Bearer ${accessToken()}`) {
      return errorResponse(401, ErrorCode.AUTH_REQUIRED, { message: '로그인이 필요해요.' });
    }
    if (st.auth === 'signed-out') return errorResponse(401, ErrorCode.AUTH_SESSION_REVOKED);
    if (st.accessExpiresAt !== null && Date.now() >= st.accessExpiresAt) {
      return errorResponse(401, ErrorCode.AUTH_TOKEN_EXPIRED);
    }
    return null;
  }

  function signOut(st: AuthStateData): void {
    st.auth = 'signed-out';
    st.session = null;
    st.accessExpiresAt = null;
  }

  async function refreshFailure(
    result: Exclude<MockRefreshResult, 'ok'>,
    scenario: MockScenario,
    st: AuthStateData,
  ) {
    switch (result) {
      case 'unauthorized':
        signOut(st);
        return errorResponse(401, ErrorCode.AUTH_REFRESH_INVALID, {
          message: '로그인이 만료됐어요. 다시 로그인해 주세요.',
        });
      case 'csrf':
        return errorResponse(403, ErrorCode.CSRF_REJECTED);
      case 'concurrent':
      case 'concurrent-once':
        st.concurrentSent = true;
        return errorResponse(409, ErrorCode.AUTH_REFRESH_CONCURRENT, {
          message: REFRESH_CONCURRENT_MESSAGE,
        });
      case 'rate-limited':
        return rateLimited(scenario);
      default:
        return failure(result);
    }
  }

  return [
    http.post('*/api/v1/auth/refresh', async ({ request }) => {
      const sent = await readBody(request); // 먼저 읽는다 — 아래는 기다림 없이 (Y-1)
      const { scenario, st } = current();
      const result: MockRefreshResult =
        st.auth === 'initial'
          ? scenario.refresh
          : st.auth === 'signed-out'
            ? 'unauthorized'
            : (scenario.refreshInUse ?? 'ok');
      const passes = result === 'ok' || (result === 'concurrent-once' && st.concurrentSent);
      if (!passes) return refreshFailure(result as Exclude<MockRefreshResult, 'ok'>, scenario, st);
      st.concurrentSent = false;

      // 보낸 학원은 그 학원의 소속 행이 있을 때만 유지한다(01-auth 2.6 "재발급 때 유지" — 세션의 활성 학원·목록으로 흉내).
      // 아니면 세션의 활성 학원(기본 학원 규칙 흉내) → 앱은 activeAcademyId가 달라 세션을 다시 받는다
      const session = currentSession(scenario, st);
      const fallbackAcademyId = session?.activeAcademy?.academyId ?? null;
      const keepable = new Set([
        ...(fallbackAcademyId === null ? [] : [fallbackAcademyId]),
        ...(session?.memberships.map((m) => m.academyId) ?? []),
      ]);
      const activeAcademyId =
        typeof sent.academyId === 'number' && keepable.has(sent.academyId)
          ? sent.academyId
          : fallbackAcademyId;
      return HttpResponse.json(
        {
          ...issueAccess(scenario, st),
          ...refreshFields(st, typeof sent.refreshToken === 'string'),
          activeAcademyId,
        },
        { headers: { 'X-Request-Id': requestId() } },
      );
    }),

    http.get('*/api/v1/auth/session', async ({ request }) => {
      if (getScenario().session === 'slow') await delay(2000); // 기다린 뒤 판정 (Y-1과 같은 이유)
      const { scenario, st } = current();
      const denied = guard(request, st);
      if (denied) return denied;
      switch (scenario.session) {
        case 'invalid':
          // 필수 필드 누락·알 수 없는 state 값 — 방어 파싱 확인용
          return HttpResponse.json({ user: { id: 'x' }, state: 'SOMETHING_NEW' });
        case 'raw':
          return HttpResponse.json(scenario.rawSession ?? null);
        case 'html':
          return new HttpResponse('<!doctype html><title>502</title>', {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          });
        case 'server-error':
          return failure('server-error');
        case 'timeout':
          return failure('timeout');
        case 'slow':
        case 'ok':
          break;
      }
      const session = currentSession(scenario, st);
      if (!session)
        return errorResponse(401, ErrorCode.AUTH_REQUIRED, { message: '로그인이 필요해요.' });
      return HttpResponse.json(session, { headers: { 'X-Request-Id': requestId() } });
    }),

    http.post('*/api/v1/auth/login', async ({ request }) => {
      const sent = await readBody(request); // 먼저 읽는다 — 아래는 기다림 없이 (Y-1)
      const { scenario, st } = current();
      const result = scenario.login ?? 'ok';
      switch (result) {
        case 'ok':
          break;
        case 'invalid-credentials':
          return errorResponse(401, ErrorCode.AUTH_INVALID_CREDENTIALS, {
            message: INVALID_CREDENTIALS_MESSAGE,
          });
        case 'rate-limited':
          return rateLimited(scenario);
        case 'validation':
          return errorResponse(400, ErrorCode.VALIDATION_FAILED, {
            fieldErrors: [{ field: 'loginId', code: 'TOO_LONG', message: loginIdTooLongMessage() }],
          });
        case 'validation-form':
          // 본문 전체에 걸린 검사 → 폼 상단 배너 (00-common 5.1 `field: ''`)
          return errorResponse(400, ErrorCode.VALIDATION_FAILED, {
            fieldErrors: [
              {
                field: '',
                code: 'INVALID_TYPE',
                message: defaultMessageForCode(ErrorCode.VALIDATION_FAILED),
              },
            ],
          });
        case 'csrf':
          return errorResponse(403, ErrorCode.CSRF_REJECTED);
        case 'empty-body':
          return new HttpResponse(null, { status: 200, headers: { 'X-Request-Id': requestId() } });
        default:
          return failure(result);
      }
      // 활성 학원은 시나리오 `data` 그대로 — 실서버는 마지막 전환 학원(`last_*_academy_id`, 01-auth 2.5)이지만 단순화 (QA F2c I-3)
      const session = scenario.data;
      if (!session) {
        return errorResponse(401, ErrorCode.AUTH_INVALID_CREDENTIALS, {
          message: INVALID_CREDENTIALS_MESSAGE,
        });
      }
      st.session = session;
      st.concurrentSent = false;
      return HttpResponse.json(
        {
          ...issueAccess(scenario, st),
          ...refreshFields(st, sent.refreshTransport === RefreshTransport.BODY),
          session,
        },
        { headers: { 'X-Request-Id': requestId() } },
      );
    }),

    http.post('*/api/v1/auth/switch-academy', async ({ request }) => {
      const { academyId } = await readBody(request); // 먼저 읽는다 — 아래는 기다림 없이 (Y-1)
      const { scenario, st } = current();
      const denied = guard(request, st);
      if (denied) return denied;
      const result = scenario.switchAcademy ?? 'ok';
      switch (result) {
        case 'ok':
          break;
        case 'not-found':
          return errorResponse(404, ErrorCode.NOT_FOUND);
        case 'not-selectable':
          return errorResponse(409, ErrorCode.ACADEMY_NOT_SELECTABLE, {
            message: NOT_SELECTABLE_MESSAGE,
          });
        case 'invalid-session':
          // 상태는 바꾸지 않는다 (앱이 파싱에 실패해 토큰을 쓰지 않음)
          return HttpResponse.json({
            accessToken: 'mock-invalid-session-token',
            accessTokenExpiresAt: '2026-12-03T01:15:00.000Z',
            session: { user: { id: 'x' }, state: 'SOMETHING_NEW', memberships: null },
          });
        default:
          return failure(result);
      }
      const session = currentSession(scenario, st);
      const target = session?.memberships.find((m) => m.academyId === academyId);
      // 목록 밖 404, 선택 불가 409 (01-auth 3.3)
      if (!session || !target) return errorResponse(404, ErrorCode.NOT_FOUND);
      if (!target.selectable) {
        return errorResponse(409, ErrorCode.ACADEMY_NOT_SELECTABLE, {
          message: NOT_SELECTABLE_MESSAGE,
        });
      }
      const next = switchedSession(session, target);
      st.session = next;
      return HttpResponse.json(
        { ...issueAccess(scenario, st), session: next },
        { headers: { 'X-Request-Id': requestId() } },
      );
    }),

    http.post('*/api/v1/auth/logout', async () => {
      const { scenario, st } = current();
      const result = scenario.logout ?? 'ok';
      switch (result) {
        case 'ok':
          signOut(st);
          return new HttpResponse(null, { status: 204, headers: { 'X-Request-Id': requestId() } });
        case 'unauthorized':
          signOut(st);
          return errorResponse(401, ErrorCode.AUTH_REQUIRED, { message: '로그인이 필요해요.' });
        case 'csrf':
          return errorResponse(403, ErrorCode.CSRF_REJECTED);
        default:
          return failure(result);
      }
    }),
  ];
}
