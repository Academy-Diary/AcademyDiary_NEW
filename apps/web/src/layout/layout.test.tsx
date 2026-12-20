/** 웹 골격 (00-layout 2장): 역할 메뉴·권한 없음·반응형·학원 전환·내 계정 메뉴 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NAV_STORAGE_KEY } from '../stores/ui-store.ts';
import { setMockScenario } from '../test/msw.ts';
import { renderApp } from '../test/render-app.tsx';
import { createUser } from '../test/user.ts';
import { setViewportWidth } from '../test/viewport.ts';

function menuLinks() {
  return within(screen.getByRole('navigation', { name: '메뉴' }))
    .getAllByRole('link')
    .map((link) => link.textContent);
}

describe('역할 메뉴 (2.2)', () => {
  it('원장: 그룹 순서·"내 강의실"·학원 설정(맨 아래), 등원 기록은 숨김', async () => {
    renderApp('/members');
    await screen.findByRole('heading', { level: 1, name: '구성원' });
    expect(menuLinks()).toEqual([
      '구성원',
      '전체 강의실',
      '출석',
      '내 강의실',
      '퀴즈',
      '성적',
      '청구서',
      '납부 내역',
      '수강료·패키지',
      '공지',
      '상담',
    ]);
    expect(screen.getByRole('navigation', { name: '설정 메뉴' })).toHaveTextContent('학원 설정');
    expect(screen.getByRole('link', { name: '구성원' })).toHaveAttribute('aria-current', 'page');
  });

  it('강사: 수업·학습·소통, "강의실"', async () => {
    setMockScenario('teacher-ready');
    renderApp('/attendance');
    await screen.findByRole('heading', { level: 1, name: '출석' });
    expect(menuLinks()).toEqual(['출석', '강의실', '퀴즈', '성적', '공지', '상담']);
    expect(screen.queryByRole('navigation', { name: '설정 메뉴' })).not.toBeInTheDocument();
  });

  it('강사가 원장 전용 주소로 오면 콘텐츠 영역 L-S4 (리다이렉트 안 함)', async () => {
    setMockScenario('teacher-ready');
    const { history } = renderApp('/bills');
    expect(await screen.findByText('이 화면을 볼 수 있는 권한이 없어요')).toBeInTheDocument();
    expect(
      screen.getByText('원장만 이용할 수 있는 메뉴예요. 권한이 필요하면 원장님에게 문의해 주세요.'),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/bills');
    // 골격(사이드 내비)은 그대로
    expect(screen.getByRole('navigation', { name: '메뉴' })).toBeInTheDocument();
  });

  it('운영자가 아니면 /admin → L-S4 (원장은 두 번째 문장 생략)', async () => {
    renderApp('/admin/academies');
    expect(await screen.findByText('운영자만 이용할 수 있는 메뉴예요.')).toBeInTheDocument();
  });
});

describe('반응형 (2.4)', () => {
  it('1280: 펼침 240, 접기 버튼 없음', async () => {
    renderApp('/members');
    await screen.findByRole('heading', { level: 1, name: '구성원' });
    expect(screen.getByRole('complementary')).toHaveAttribute('data-variant', 'full');
    expect(screen.queryByRole('button', { name: '메뉴 접기' })).not.toBeInTheDocument();
  });

  it('1024~1279: 접으면 레일, 선택을 기억한다', async () => {
    setViewportWidth(1100);
    const user = createUser();
    renderApp('/members');
    await screen.findByRole('heading', { level: 1, name: '구성원' });
    await user.click(screen.getByRole('button', { name: '메뉴 접기' }));
    expect(screen.getByRole('complementary')).toHaveAttribute('data-variant', 'rail');
    expect(localStorage.getItem(NAV_STORAGE_KEY)).toContain('"navCollapsed":true');
    // 레일 짧은 라벨, 전체 이름은 접근성 이름으로
    expect(screen.getByRole('link', { name: '전체 강의실' })).toHaveTextContent('전체');
    await user.click(screen.getByRole('button', { name: '메뉴 펼치기' }));
    expect(screen.getByRole('complementary')).toHaveAttribute('data-variant', 'full');
  });

  it('768~1023: 레일 + "메뉴 펼치기" → 서랍', async () => {
    setViewportWidth(800);
    const user = createUser();
    renderApp('/members');
    await screen.findByRole('heading', { level: 1, name: '구성원' });
    expect(screen.getByRole('complementary')).toHaveAttribute('data-variant', 'rail');
    await user.click(screen.getByRole('button', { name: '메뉴 펼치기' }));
    const drawer = await screen.findByRole('dialog', { name: '메뉴' });
    expect(within(drawer).getByRole('link', { name: '수강료·패키지' })).toBeInTheDocument();
  });

  it('~767: 사이드 내비 없음, 헤더 "메뉴 열기" → 서랍, 메뉴를 누르면 닫힌다', async () => {
    setViewportWidth(360);
    const user = createUser();
    const { history } = renderApp('/members');
    await screen.findByRole('heading', { level: 1, name: '구성원' });
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '메뉴 열기' }));
    const drawer = await screen.findByRole('dialog', { name: '메뉴' });
    await user.click(within(drawer).getByRole('link', { name: '출석' }));
    await waitFor(() => expect(history.location.pathname).toBe('/attendance'));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: '메뉴' })).not.toBeInTheDocument(),
    );
  });
});

describe('학원 전환 (2.3)', () => {
  it('소속이 여럿: 대기·정지는 선택 불가, 다른 학원 고르면 "학원 전환은 준비 중이에요"', async () => {
    setMockScenario('chief-multi');
    const user = createUser();
    renderApp('/members');
    await screen.findByRole('heading', { level: 1, name: '구성원' });
    await user.click(screen.getByRole('button', { name: /다온수학학원/ }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: /한빛과학학원/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(within(menu).getByRole('menuitem', { name: /새싹국어학원/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await user.click(within(menu).getByRole('menuitem', { name: /별빛영어교실/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('학원 전환은 준비 중이에요');
  });

  it('"학원 키 입력" → 콘텐츠 영역 L-D1', async () => {
    const user = createUser();
    const { history } = renderApp('/members');
    await screen.findByRole('heading', { level: 1, name: '구성원' });
    await user.click(screen.getByRole('button', { name: /다온수학학원/ }));
    await user.click(await screen.findByRole('menuitem', { name: '학원 키 입력' }));
    expect(
      await screen.findByText('학원 키 입력 화면은 Phase 1-5에서 만들 예정이에요.'),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/preparing');
    expect(history.location.search).toContain('screen=join-academy');
  });
});

describe('헤더 (2.1·2.6)', () => {
  it('내 계정 메뉴: 운영자 겸 원장은 "운영자 영역으로"가 있다', async () => {
    setMockScenario('admin-chief');
    const user = createUser();
    const { history } = renderApp('/members');
    await screen.findByRole('heading', { level: 1, name: '구성원' });
    await user.click(screen.getByRole('button', { name: /내 계정/ }));
    await user.click(await screen.findByRole('menuitem', { name: '운영자 영역으로' }));
    await waitFor(() => expect(history.location.pathname).toBe('/admin/academies'));
    await user.click(screen.getByRole('button', { name: /내 계정/ }));
    expect(await screen.findByRole('menuitem', { name: '학원 화면으로' })).toBeInTheDocument();
  });

  it('내 계정 → 로그아웃은 L-D1', async () => {
    const user = createUser();
    renderApp('/members');
    await screen.findByRole('heading', { level: 1, name: '구성원' });
    await user.click(screen.getByRole('button', { name: /내 계정/ }));
    await user.click(await screen.findByRole('menuitem', { name: '로그아웃' }));
    expect(
      await screen.findByText('로그아웃 화면은 Phase 1-1에서 만들 예정이에요.'),
    ).toBeInTheDocument();
  });

  it('알림 패널: 작은 L-D1', async () => {
    const user = createUser();
    renderApp('/members');
    await screen.findByRole('heading', { level: 1, name: '구성원' });
    await user.click(screen.getByRole('button', { name: '알림' }));
    expect(
      await screen.findByText('알림 화면은 Phase 1-2에서 만들 예정이에요.'),
    ).toBeInTheDocument();
  });
});
