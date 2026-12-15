/**
 * 시작 흐름 (00-common 17.1-3): 재발급 → 세션 → 진입 판정(01-auth 3장 모바일 열),
 * 시작 단계 오류(01-auth 2.1 — L-S3a·L-S7 전체 화면)·없는 주소(L-S3b)·탭 권한(L-S4)·오프라인 배너(L-S7).
 */
import { onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { mockServer, setMockScenario } from '../test/msw.ts';
import { renderApp } from '../test/render-app.tsx';
import { createUser } from '../test/user.ts';

const EXPIRED = '로그인이 만료됐어요. 다시 로그인해 주세요.';
const LOGIN_PREPARING = '로그인 화면은 Phase 1-1에서 만들 예정이에요.';
const SERVER_ERROR = '일시적인 문제로 화면을 불러오지 못했어요';
const OFFLINE = '인터넷에 연결되어 있지 않아요';
const FORBIDDEN = '이 화면을 볼 수 있는 권한이 없어요';

function errorJson(status: number, code: string, requestId = 'req-test-0001') {
  return HttpResponse.json(
    { status, code, message: `서버 문구 ${code}`, requestId },
    { status, headers: { 'X-Request-Id': requestId } },
  );
}

describe('시작 흐름', () => {
  it('학부모는 첫 탭 "출석"(L-D1)으로 간다', async () => {
    const { history } = renderApp('/');
    expect(
      await screen.findByText('출석 화면은 Phase 3-2에서 만들 예정이에요.'),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/attendance');
    expect(screen.getByText('개발용')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: '이 화면은 준비 중이에요' }),
    ).toBeInTheDocument();
  });

  it('학생도 첫 탭 "출석" — 학생 출석은 Phase 3-1', async () => {
    setMockScenario('student-ready');
    const { history } = renderApp('/');
    expect(
      await screen.findByText('출석 화면은 Phase 3-1에서 만들 예정이에요.'),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/attendance');
  });

  it('로그인 안 됨(시작 재발급 401) → 로그인 자리, 만료 배너 없음', async () => {
    setMockScenario('signed-out');
    const { history } = renderApp('/attendance');
    expect(await screen.findByText(LOGIN_PREPARING)).toBeInTheDocument();
    expect(history.location.pathname).toBe('/login');
    expect(screen.queryByText(EXPIRED)).not.toBeInTheDocument();
  });

  it('로그인 화면 ?reason=expired → L-S8 배너', async () => {
    setMockScenario('signed-out');
    renderApp('/login?reason=expired');
    expect(await screen.findByText(EXPIRED)).toBeInTheDocument();
  });

  it('앱 시작 재발급 403 → 로그인 화면(배너 없음), L-S4 아님', async () => {
    mockServer.use(http.post('*/api/v1/auth/refresh', () => errorJson(403, 'CSRF_REJECTED')));
    const { history } = renderApp('/');
    expect(await screen.findByText(LOGIN_PREPARING)).toBeInTheDocument();
    expect(history.location.pathname).toBe('/login');
    expect(screen.queryByText(EXPIRED)).not.toBeInTheDocument();
    expect(screen.queryByText(FORBIDDEN)).not.toBeInTheDocument();
  });

  it('재발급 5xx → 전체 화면 L-S3a(모바일 문구) + 요청 ID', async () => {
    setMockScenario('refresh-error');
    renderApp('/');
    const main = await screen.findByRole('main');
    expect(
      await within(main).findByRole('heading', { level: 1, name: SERVER_ERROR }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('잠시 후 다시 시도해 주세요. 문제가 계속되면 원장님에게 알려 주세요.'),
    ).toBeInTheDocument();
    // [다시 시도]는 Secondary (design-system 7.1, 2026-12-14)
    expect(screen.getByRole('button', { name: '다시 시도' })).toHaveAttribute(
      'data-variant',
      'secondary',
    );
    expect(screen.getByRole('button', { name: '요청 ID 복사' })).toBeInTheDocument();
    // TanStack 기본 오류 화면(영문)이 아니다 (C1-2 QA I-1)
    expect(screen.queryByText('Something went wrong!')).not.toBeInTheDocument();
  });

  it('재발급 네트워크 오류 → 전체 화면 L-S7 + [다시 시도]', async () => {
    setMockScenario('offline');
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: OFFLINE })).toBeInTheDocument();
    expect(
      screen.getByText('Wi-Fi나 모바일 데이터를 확인한 뒤 다시 시도해 주세요.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toHaveAttribute(
      'data-variant',
      'secondary',
    );
  });

  it('/status로 시작했는데 재발급 네트워크 오류 → 같은 전체 화면 L-S7 (`/status` 경로 오류 컴포넌트)', async () => {
    setMockScenario('offline');
    renderApp('/status');
    expect(await screen.findByRole('heading', { level: 1, name: OFFLINE })).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
  });

  it.each(['session-invalid', 'session-html'] as const)(
    '세션 응답 형식 오류(%s) → L-S3a, 요청 ID 없음',
    async (name) => {
      setMockScenario(name);
      renderApp('/');
      expect(await screen.findByText(SERVER_ERROR)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '요청 ID 복사' })).not.toBeInTheDocument();
    },
  );

  it('L-S3a [다시 시도] → 성공하면 첫 탭', async () => {
    setMockScenario('session-error');
    const user = createUser();
    const { history } = renderApp('/');
    // 5xx는 쿼리가 1번 자동 재시도(약 1초) 한 뒤 화면에 보인다
    const retry = await screen.findByRole('button', { name: '다시 시도' }, { timeout: 4000 });
    setMockScenario('parent-ready');
    await user.click(retry);
    await waitFor(() => expect(history.location.pathname).toBe('/attendance'));
    expect(
      await screen.findByText('출석 화면은 Phase 3-2에서 만들 예정이에요.'),
    ).toBeInTheDocument();
  });

  it('L-S7 [다시 시도] → 연결되면 첫 탭', async () => {
    setMockScenario('offline');
    const user = createUser();
    const { history } = renderApp('/');
    const retry = await screen.findByRole('button', { name: '다시 시도' });
    setMockScenario('parent-ready');
    await user.click(retry);
    await waitFor(() => expect(history.location.pathname).toBe('/attendance'));
  });

  it('없는 주소 → 전체 화면 L-S3b, [처음 화면으로] → 첫 탭', async () => {
    const user = createUser();
    const { history } = renderApp('/no-such-page');
    expect(
      await screen.findByRole('heading', { level: 1, name: '찾을 수 없는 화면이에요' }),
    ).toBeInTheDocument();
    expect(screen.getByText('주소가 바뀌었거나 삭제된 항목일 수 있어요.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '처음 화면으로' }));
    await waitFor(() => expect(history.location.pathname).toBe('/attendance'));
    expect(
      await screen.findByText('출석 화면은 Phase 3-2에서 만들 예정이에요.'),
    ).toBeInTheDocument();
  });

  it.each([
    ['no-academy', '이용할 수 있는 학원이 없어요'],
    ['admin', '이용할 수 있는 학원이 없어요'],
    ['wrong-role', '이용할 수 있는 학원이 없어요'],
    ['student-consent', '보호자 동의를 기다리고 있어요'],
  ] as const)('탭에 들어갈 수 없는 세션(%s) → /status 전체 화면 "%s"', async (name, title) => {
    setMockScenario(name);
    const { history } = renderApp('/attendance');
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(history.location.pathname).toBe('/status');
  });

  it('들어갈 수 있는 세션으로 /status에 오면 첫 탭으로', async () => {
    const { history } = renderApp('/status');
    await screen.findByText('출석 화면은 Phase 3-2에서 만들 예정이에요.');
    expect(history.location.pathname).toBe('/attendance');
  });
});

describe('탭 경로·권한 (L-S4)', () => {
  it('학생이 학원비 탭 주소로 오면 콘텐츠 영역 L-S4 "학부모만" — 리다이렉트하지 않음', async () => {
    setMockScenario('student-ready');
    const { history } = renderApp('/bills');
    expect(await screen.findByRole('heading', { level: 1, name: FORBIDDEN })).toBeInTheDocument();
    expect(
      screen.getByText(
        '학부모만 이용할 수 있는 메뉴예요. 권한이 필요하면 원장님에게 문의해 주세요.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '처음 화면으로' })).toBeInTheDocument();
    expect(history.location.pathname).toBe('/bills');
    // 탭 화면 틀(콘텐츠 영역) 안이다
    expect(document.getElementById('main-content')).toContainElement(
      screen.getByRole('heading', { level: 1, name: FORBIDDEN }),
    );
  });

  it('학부모가 퀴즈 탭 주소로 오면 L-S4 "학생만"', async () => {
    renderApp('/quizzes');
    expect(await screen.findByText(/^학생만 이용할 수 있는 메뉴예요\./)).toBeInTheDocument();
  });

  it('L-S4 [처음 화면으로] → 첫 탭', async () => {
    setMockScenario('student-ready');
    const user = createUser();
    const { history } = renderApp('/bills');
    await user.click(await screen.findByRole('button', { name: '처음 화면으로' }));
    await waitFor(() => expect(history.location.pathname).toBe('/attendance'));
  });

  it.each([
    ['parent-ready', '/grades', '성적 화면은 Phase 4-6에서 만들 예정이에요.'],
    ['parent-ready', '/bills', '학원비 화면은 Phase 5-3에서 만들 예정이에요.'],
    ['parent-ready', '/notices', '공지 화면은 Phase 6-1에서 만들 예정이에요.'],
    ['parent-ready', '/consultations', '상담 화면은 Phase 6-2에서 만들 예정이에요.'],
    ['student-ready', '/quizzes', '퀴즈 화면은 Phase 4-4에서 만들 예정이에요.'],
    ['student-ready', '/grades', '성적 화면은 Phase 4-6에서 만들 예정이에요.'],
    ['student-ready', '/notices', '공지 화면은 Phase 6-1에서 만들 예정이에요.'],
    ['student-ready', '/consultations', '상담 화면은 Phase 6-2에서 만들 예정이에요.'],
  ] as const)('%s는 %s 탭에 들어간다 (L-D1)', async (scenario, path, text) => {
    setMockScenario(scenario);
    const { history } = renderApp(path);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(history.location.pathname).toBe(path);
  });

  it('탭 주소라도 로그인 안 됐으면 로그인 화면 (권한 검사보다 먼저)', async () => {
    setMockScenario('signed-out');
    const { history } = renderApp('/quizzes');
    expect(await screen.findByText(LOGIN_PREPARING)).toBeInTheDocument();
    expect(history.location.pathname).toBe('/login');
  });
});

describe('사용 중 오류', () => {
  it('403 학원 상태 → 세션 재조회 → /status', async () => {
    const { context, history } = renderApp('/attendance');
    await screen.findByText('출석 화면은 Phase 3-2에서 만들 예정이에요.');
    setMockScenario('parent-suspended');
    mockServer.use(http.get('*/api/v1/probe', () => errorJson(403, 'ACADEMY_SUSPENDED')));
    await context.api.get('/probe').catch(() => undefined);
    expect(
      await screen.findByRole('heading', { level: 1, name: '이용이 정지된 학원이에요' }),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/status');
  });

  it('사용 중 401 → 재발급도 401 → 로그인 화면 + L-S8 배너', async () => {
    const { context, history } = renderApp('/attendance');
    await screen.findByText('출석 화면은 Phase 3-2에서 만들 예정이에요.');
    setMockScenario('signed-out');
    mockServer.use(http.get('*/api/v1/probe', () => errorJson(401, 'AUTH_TOKEN_EXPIRED')));
    await context.api.get('/probe').catch(() => undefined);
    expect(await screen.findByText(EXPIRED)).toBeInTheDocument();
    expect(history.location.pathname).toBe('/login');
  });

  it('403 학원 상태 뒤 세션 재조회가 실패하면 옛 세션(탭 화면)에 머물지 않고 전체 화면 L-S3a (웹 agy#3)', async () => {
    const { context } = renderApp('/attendance');
    await screen.findByText('출석 화면은 Phase 3-2에서 만들 예정이에요.');
    mockServer.use(http.get('*/api/v1/probe', () => errorJson(403, 'ACADEMY_SUSPENDED')));
    setMockScenario('session-error');
    await context.api.get('/probe').catch(() => undefined);
    // 5xx는 쿼리가 1번 자동 재시도(약 1초)한 뒤 오류 화면
    const heading = await screen.findByRole(
      'heading',
      { level: 1, name: SERVER_ERROR },
      { timeout: 4000 },
    );
    expect(screen.getByRole('main')).toContainElement(heading);
    expect(
      screen.queryByText('출석 화면은 Phase 3-2에서 만들 예정이에요.'),
    ).not.toBeInTheDocument();
    // 전체 화면 틀 (탭 화면 콘텐츠 영역이 아님)
    expect(document.getElementById('main-content')).toBeNull();
  });
});

describe('오프라인 배너 (L-S7) — 앱에 붙어 있음', () => {
  it('탭 화면에서 연결이 끊기면 콘텐츠(main) 밖, 화면 맨 위 배너', async () => {
    renderApp('/attendance');
    const main = await screen.findByRole('main');
    await screen.findByText('출석 화면은 Phase 3-2에서 만들 예정이에요.');
    try {
      act(() => onlineManager.setOnline(false));
      const banner = await screen.findByText(
        '인터넷 연결이 끊겼어요. 연결되면 자동으로 다시 불러올게요.',
      );
      expect(main).not.toContainElement(banner);
    } finally {
      act(() => onlineManager.setOnline(true));
    }
  });
});
