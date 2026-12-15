/**
 * 학원 단위 전체 화면 상태 — 모바일 (00-layout 4장 L-S5c·L-S6c·L-S6d·L-S9, 01-auth 4.3·8.2·8.3·8.4 D-2).
 * 버튼 모양: [로그아웃] Secondary, 주 버튼 Primary (design-system 7.1, 2026-12-14 사용자 결정).
 */
import { queryKeys } from '@academy/app-core';
import { mobileSessions, type MockScenario } from '@academy/app-core/mocks';
import type { SessionMembership, SessionResponse } from '@academy/shared';
import type { StateTone } from '@academy/ui';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { mockServer, setMockScenario } from '../test/msw.ts';
import { renderApp } from '../test/render-app.tsx';
import { createUser } from '../test/user.ts';

const ok = (data: SessionResponse): MockScenario => ({ refresh: 'ok', session: 'ok', data });

/** 화면의 버튼이 이 순서(주 버튼이 위)·이름(접근성 이름)·모양인지 */
function expectButtons(expected: readonly (readonly [string, 'primary' | 'secondary'])[]) {
  const all = screen.getAllByRole('button');
  expect(all).toHaveLength(expected.length);
  expected.forEach(([name, variant], i) => {
    expect(all[i]).toHaveAccessibleName(name);
    expect(all[i]).toHaveAttribute('data-variant', variant);
  });
}

async function heading(name: string) {
  return screen.findByRole('heading', { level: 1, name });
}

/** 아이콘 원의 의미색·Lucide 아이콘 (00-layout 4장 화면별 아이콘·의미색) */
function expectIcon(tone: StateTone, icon: string) {
  const circle = document.querySelector('[data-slot="state-screen"] [data-tone]');
  expect(circle).toHaveAttribute('data-tone', tone);
  expect(circle?.querySelector('svg')).toHaveClass(`lucide-${icon}`);
}

/** 활성 학원 이름만 바꾼 세션 (null이면 학원 정보 없음 — 방어) */
function withAcademyName(base: SessionResponse, academyName: string | null): SessionResponse {
  const active = base.activeAcademy;
  return {
    ...base,
    activeAcademy: academyName === null || !active ? null : { ...active, academyName },
  };
}

function errorJson(status: number, code: string) {
  return HttpResponse.json(
    { status, code, message: `서버 문구 ${code}`, requestId: 'req-test-0014' },
    { status, headers: { 'X-Request-Id': 'req-test-0014' } },
  );
}

/** 다른 학원 소속이지만 선택할 수 없음 (학부모 가입 승인 대기 — D-1 4줄) */
const pendingOther: SessionMembership = {
  academyId: 7,
  academyName: '별빛영어교실',
  academyStatus: 'APPROVED',
  memberId: 88,
  role: 'PARENT',
  memberStatus: 'PENDING',
  selectable: false,
};

const SUSPENDED = '이용이 정지된 학원이에요';
const INACTIVE = '이 학원을 더 이상 이용할 수 없어요';
const NO_ACADEMY = '이용할 수 있는 학원이 없어요';

describe('/status 전체 화면 상태 (모바일)', () => {
  it('L-S5c 보호자 동의 대기: [새로고침] Primary + [로그아웃] Secondary', async () => {
    setMockScenario('student-consent');
    const { history } = renderApp('/attendance');
    expect(await heading('보호자 동의를 기다리고 있어요')).toBeInTheDocument();
    expect(history.location.pathname).toBe('/status');
    expect(
      screen.getByText(
        '만 14세 미만은 보호자 동의가 있어야 이용할 수 있어요. 학부모님 앱으로 동의 요청을 보냈어요.',
      ),
    ).toBeInTheDocument();
    expectButtons([
      ['새로고침', 'primary'],
      ['로그아웃', 'secondary'],
    ]);
    expectIcon('warning', 'hourglass');
  });

  it('L-S6c 이용 정지, 다른 소속 없음: 받침 조사 + [로그아웃] Secondary 하나', async () => {
    setMockScenario('parent-suspended');
    renderApp('/');
    expect(await heading(SUSPENDED)).toBeInTheDocument();
    expect(
      screen.getByText('다온수학학원은 현재 이용할 수 없어요. 원장님에게 문의해 주세요.'),
    ).toBeInTheDocument();
    expectButtons([['로그아웃', 'secondary']]);
    expectIcon('danger', 'ban');
  });

  // 학원명은 앞뒤 공백을 지운 값 + 그 값의 조사, 비면 학원 정보 없음과 같게 "이 학원은" (S-1)
  it.each([
    [null, '이 학원은'],
    ['', '이 학원은'],
    ['   ', '이 학원은'],
    ['한빛아카데미', '한빛아카데미는'],
    ['  한빛아카데미  ', '한빛아카데미는'],
  ] as const)(
    'L-S6c 학원명 %j → "%s 현재 이용할 수 없어요." (01-auth 4.3·8.3)',
    async (name, subject) => {
      setMockScenario(ok(withAcademyName(mobileSessions.parentSuspended, name)));
      renderApp('/');
      expect(await heading(SUSPENDED)).toBeInTheDocument();
      expect(
        screen.getByText(`${subject} 현재 이용할 수 없어요. 원장님에게 문의해 주세요.`),
      ).toBeInTheDocument();
    },
  );

  it('L-S6c 선택할 수 있는 다른 소속 있음: [다른 학원 선택] Primary + [로그아웃] Secondary', async () => {
    setMockScenario('parent-suspended-multi');
    renderApp('/');
    expect(await heading('이용이 정지된 학원이에요')).toBeInTheDocument();
    expectButtons([
      ['다른 학원 선택', 'primary'],
      ['로그아웃', 'secondary'],
    ]);
  });

  it('L-S6c 다른 소속이 있어도 선택할 수 없으면(승인 대기) [다른 학원 선택] 없음 (D-2)', async () => {
    const base = mobileSessions.parentSuspended;
    setMockScenario(ok({ ...base, memberships: [...base.memberships, pendingOther] }));
    renderApp('/');
    expect(await heading('이용이 정지된 학원이에요')).toBeInTheDocument();
    expectButtons([['로그아웃', 'secondary']]);
  });

  it('L-S6d 소속 해제, 다른 소속 있음: 학원명 + [다른 학원 선택] Primary + [로그아웃] Secondary, [새로고침] 없음', async () => {
    setMockScenario('parent-inactive');
    renderApp('/');
    expect(await heading(INACTIVE)).toBeInTheDocument();
    expect(
      screen.getByText('다온수학학원의 소속이 해제됐어요. 궁금한 점은 학원에 문의해 주세요.'),
    ).toBeInTheDocument();
    expectButtons([
      ['다른 학원 선택', 'primary'],
      ['로그아웃', 'secondary'],
    ]);
    expectIcon('neutral', 'door-closed');
  });

  it('L-S6d 다른 소속 없음: [가족 코드로 학원 추가] Primary + [로그아웃] Secondary', async () => {
    setMockScenario(ok({ ...mobileSessions.parentInactive, memberships: [pendingOther] }));
    renderApp('/');
    expect(await heading(INACTIVE)).toBeInTheDocument();
    expectButtons([
      ['가족 코드로 학원 추가', 'primary'],
      ['로그아웃', 'secondary'],
    ]);
  });

  it('L-S6d 학원 정보 없음(activeAcademy = null, 방어): "이 학원의 소속이 해제됐어요."', async () => {
    setMockScenario('membership-inactive-null');
    renderApp('/');
    expect(await heading(INACTIVE)).toBeInTheDocument();
    expect(
      screen.getByText('이 학원의 소속이 해제됐어요. 궁금한 점은 학원에 문의해 주세요.'),
    ).toBeInTheDocument();
    expectButtons([
      ['가족 코드로 학원 추가', 'primary'],
      ['로그아웃', 'secondary'],
    ]);
  });

  it.each([
    ['', '이 학원의'],
    ['   ', '이 학원의'],
    ['  한빛아카데미  ', '한빛아카데미의'],
  ] as const)(
    'L-S6d 학원명 %j → "%s 소속이 해제됐어요." (01-auth 4.3·8.2)',
    async (name, subject) => {
      setMockScenario(ok(withAcademyName(mobileSessions.parentInactive, name)));
      renderApp('/');
      expect(await heading(INACTIVE)).toBeInTheDocument();
      expect(
        screen.getByText(`${subject} 소속이 해제됐어요. 궁금한 점은 학원에 문의해 주세요.`),
      ).toBeInTheDocument();
    },
  );

  it('L-S9 이용할 학원 없음: 모바일 문구 + [가족 코드로 학원 추가] Primary + [로그아웃] Secondary', async () => {
    setMockScenario('no-academy');
    renderApp('/');
    expect(await heading(NO_ACADEMY)).toBeInTheDocument();
    expect(
      screen.getByText(
        '가족 코드가 있다면 학원을 추가할 수 있어요. 원장·강사는 웹에서 이용해 주세요.',
      ),
    ).toBeInTheDocument();
    expectButtons([
      ['가족 코드로 학원 추가', 'primary'],
      ['로그아웃', 'secondary'],
    ]);
    expectIcon('neutral', 'inbox');
  });

  it('원장·강사 전용 상태(학원 승인 대기)가 모바일에 오면 L-S9 (01-auth 3장 판정 8, 방어)', async () => {
    const base = mobileSessions.mobileWrongRole;
    setMockScenario(ok({ ...base, state: 'ACADEMY_PENDING' }));
    renderApp('/');
    expect(await heading(NO_ACADEMY)).toBeInTheDocument();
  });

  it.each([
    ['로그아웃', 'Phase 1-1', 'parent-suspended', SUSPENDED],
    ['다른 학원 선택', 'Phase 1-1', 'parent-suspended-multi', SUSPENDED],
    ['가족 코드로 학원 추가', 'Phase 1-4', 'no-academy', NO_ACADEMY],
  ] as const)(
    '[%s] → 전체 화면 L-D1(개발용, %s), [뒤로]로 상태 화면에 돌아온다 — 왕복해도 기록이 쌓이지 않음(tester B-2)',
    async (name, phase, scenario, title) => {
      setMockScenario(scenario);
      const user = createUser();
      const { history } = renderApp('/');
      expect(await heading(title)).toBeInTheDocument();
      const startIndex = history.location.state.__TSR_index;
      let lengthAfterFirst = 0;
      for (let round = 1; round <= 3; round += 1) {
        await user.click(screen.getByRole('button', { name }));
        expect(await heading('이 화면은 준비 중이에요')).toBeInTheDocument();
        expect(
          screen.getByText(`${name} 화면은 ${phase}에서 만들 예정이에요.`),
        ).toBeInTheDocument();
        expect(screen.getByText('개발용')).toBeInTheDocument();
        expect(history.location.pathname).toBe('/status');
        await user.click(screen.getByRole('button', { name: '뒤로' }));
        expect(await heading(title)).toBeInTheDocument();
        // 기록을 되돌렸다 = 처음 상태 화면 칸 (뒤로가기 한 번이면 앱 밖 — 같은 상태 화면이 다시 나오지 않음)
        expect(history.location.state.__TSR_index).toBe(startIndex);
        if (round === 1) lengthAfterFirst = history.length;
      }
      expect(history.length).toBe(lengthAfterFirst); // 앞으로 가기 칸 1개뿐 — 왕복 수만큼 늘지 않음
    },
  );

  it('L-D1에서 기기 뒤로가기 → [뒤로]와 같이 상태 화면 (tester B-2)', async () => {
    setMockScenario('no-academy');
    const user = createUser();
    const { history } = renderApp('/');
    await user.click(await screen.findByRole('button', { name: '가족 코드로 학원 추가' }));
    expect(await heading('이 화면은 준비 중이에요')).toBeInTheDocument();
    act(() => history.back());
    expect(await heading(NO_ACADEMY)).toBeInTheDocument();
    expect(history.location.search).toBe('');
  });

  it('주소로 바로 연 L-D1의 [뒤로]는 기록을 바꿔 끼워 상태 화면으로 (앞 기록이 없어도 앱 밖으로 나가지 않음, QA I-2)', async () => {
    setMockScenario('no-academy');
    const user = createUser();
    const { history } = renderApp('/status?screen=add-academy');
    expect(await heading('이 화면은 준비 중이에요')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '뒤로' }));
    expect(await heading(NO_ACADEMY)).toBeInTheDocument();
    expect(history.location.search).toBe('');
    expect(history.length).toBe(1);
  });

  it('L-D1 [뒤로]를 이동이 끝나기 전에 또 눌러도 한 번만 되돌린다 (QA Y-2 — 더블클릭이면 앱 밖으로 나감)', async () => {
    setMockScenario('no-academy');
    const { history } = renderApp('/');
    expect(await heading(NO_ACADEMY)).toBeInTheDocument();
    act(() => history.push('/status')); // 상태 화면 앞에도 기록이 있다 (두 칸 되돌아가면 드러남)
    const startIndex = history.location.state.__TSR_index;
    // 브라우저처럼 되돌리기가 나중에 반영되게 — 메모리 기록은 바로 바뀌어 두 번째 누름이 다른 길로 빠진다
    const backNow = history.back.bind(history);
    history.back = (options) => void setTimeout(() => backNow(options), 0);
    fireEvent.click(await screen.findByRole('button', { name: '가족 코드로 학원 추가' }));
    const back = await screen.findByRole('button', { name: '뒤로' });
    fireEvent.click(back);
    fireEvent.click(back);
    expect(await heading(NO_ACADEMY)).toBeInTheDocument();
    await waitFor(() => expect(history.location.state.__TSR_index).toBe(startIndex));
    await new Promise((resolve) => setTimeout(resolve, 10)); // 남은 되돌리기가 있으면 반영될 시간
    expect(history.location.state.__TSR_index).toBe(startIndex);
  });

  it('상태 화면에서 연 표시가 있어도 되돌아갈 기록이 없으면(기록 1칸) [뒤로]는 바꿔 끼워 상태 화면으로 (agy Gemini B-2 #1)', async () => {
    setMockScenario('no-academy');
    const user = createUser();
    const { history, context } = renderApp('/status?screen=add-academy');
    expect(await heading('이 화면은 준비 중이에요')).toBeInTheDocument();
    // 탭 복제 등으로 표시만 남고 앞 기록은 없는 경우
    act(() => history.replace('/status?screen=add-academy', { fromStatusScreen: true }));
    await waitFor(() => expect(context.router.state.location.state.fromStatusScreen).toBe(true));
    expect(history.length).toBe(1);
    await user.click(screen.getByRole('button', { name: '뒤로' }));
    expect(await heading(NO_ACADEMY)).toBeInTheDocument();
    expect(history.location.search).toBe('');
    expect(history.length).toBe(1);
  });

  it('모르는 ?screen= 값은 버리고 상태 화면을 보인다', async () => {
    setMockScenario('no-academy');
    renderApp('/status?screen=unknown');
    expect(await heading(NO_ACADEMY)).toBeInTheDocument();
  });

  it('[새로고침]: 누르는 동안 "확인 중", 동의가 끝났으면 첫 탭으로', async () => {
    setMockScenario('student-consent');
    const user = createUser();
    const { history } = renderApp('/');
    const refresh = await screen.findByRole('button', { name: '새로고침' });

    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockServer.use(
      http.get('*/api/v1/auth/session', async () => {
        await gate;
        return HttpResponse.json(mobileSessions.studentReady);
      }),
    );
    await user.click(refresh);
    expect(await screen.findByRole('button', { name: '확인 중' })).toHaveAttribute(
      'aria-busy',
      'true',
    );

    release();
    await waitFor(() => expect(history.location.pathname).toBe('/attendance'));
    expect(
      await screen.findByText('출석 화면은 Phase 3-1에서 만들 예정이에요.'),
    ).toBeInTheDocument();
  });

  it('세션 캐시가 READY로 바뀌었는데 아직 /status면 L-S9를 그리지 않고 첫 탭으로', async () => {
    setMockScenario('student-consent');
    const { context, history } = renderApp('/');
    expect(await heading('보호자 동의를 기다리고 있어요')).toBeInTheDocument();
    // 첫 탭으로 옮겨 가는 동안 L-S9가 잠깐도 그려지지 않는다
    let sawNoAcademy = false;
    const observer = new MutationObserver(() => {
      if (document.body.textContent?.includes(NO_ACADEMY)) sawNoAcademy = true;
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    act(() => context.queryClient.setQueryData(queryKeys.session(), mobileSessions.studentReady));
    await waitFor(() => expect(history.location.pathname).toBe('/attendance'));
    await screen.findByText('출석 화면은 Phase 3-1에서 만들 예정이에요.');
    observer.disconnect();
    expect(sawNoAcademy).toBe(false);
  });

  it('[새로고침]: 상태가 그대로면 같은 화면, 버튼이 원래대로 돌아온다', async () => {
    setMockScenario('student-consent');
    const user = createUser();
    const { history } = renderApp('/');
    await user.click(await screen.findByRole('button', { name: '새로고침' }));
    expect(await screen.findByRole('button', { name: '새로고침' })).not.toHaveAttribute(
      'aria-busy',
    );
    expect(await heading('보호자 동의를 기다리고 있어요')).toBeInTheDocument();
    expect(history.location.pathname).toBe('/status');
  });

  it('[새로고침]: 세션을 받지 못해도 화면이 깨지지 않고 다시 누를 수 있다 (실패 안내 D-3은 1-1 M3)', async () => {
    setMockScenario('student-consent');
    const user = createUser();
    renderApp('/');
    const refresh = await screen.findByRole('button', { name: '새로고침' });
    mockServer.use(http.get('*/api/v1/auth/session', () => HttpResponse.error()));
    await user.click(refresh);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '새로고침' })).not.toHaveAttribute('aria-busy'),
    );
    expect(
      screen.getByRole('heading', { level: 1, name: '보호자 동의를 기다리고 있어요' }),
    ).toBeInTheDocument();
  });

  it('[새로고침] 중 로그인 만료(세션 401 → 재발급 401) → /login?reason=expired + L-S8 배너', async () => {
    setMockScenario('student-consent');
    const user = createUser();
    const { context, history } = renderApp('/');
    const refresh = await screen.findByRole('button', { name: '새로고침' });
    // 거쳐 간 주소를 모두 적는다 — 배너 없는 /login(requireSession의 리다이렉트)을 거치지 않아야 한다(agy Gemini #1)
    const visited: string[] = [];
    const unsubscribe = history.subscribe(({ location }) => visited.push(location.href));
    mockServer.use(
      http.get('*/api/v1/auth/session', () => errorJson(401, 'AUTH_TOKEN_EXPIRED')),
      http.post('*/api/v1/auth/refresh', () => errorJson(401, 'AUTH_REFRESH_INVALID')),
    );
    await user.click(refresh);
    expect(
      await screen.findByText('로그인이 만료됐어요. 다시 로그인해 주세요.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(context.router.state.status).toBe('idle'));
    unsubscribe();
    expect(history.location.href).toBe('/login?reason=expired');
    expect(visited).toEqual(['/login?reason=expired']);
  });

  it('들어갈 수 있는 사람이 /status로 오면 첫 탭으로', async () => {
    const { history } = renderApp('/status');
    await waitFor(() => expect(history.location.pathname).toBe('/attendance'));
  });
});
