/**
 * 학원 단위로 막힌 전체 화면 상태 — 모바일 (00-layout 4장, 01-auth 3장 모바일 열·8.2·8.4 D-2).
 * 화면은 `resolveEntry(session, MOBILE)`로만 고른다: L-S5c 보호자 동의 대기 · L-S6c 이용 정지 · L-S6d 소속 해제 · L-S9 이용할 학원 없음.
 * 원장·강사 전용 상태(판정 7~10)·READY인데 학부모·학생이 아닌 역할(잘못된 데이터)은 app-core가 L-S9로 돌린다.
 * 버튼 모양: [로그아웃]은 언제나 Secondary(design-system 7.1, 2026-12-14 사용자 결정).
 * 아직 없는 기능의 버튼(로그아웃·다른 학원 선택·가족 코드로 학원 추가)은 전체 화면 L-D1로 간다.
 * 🔧 1-1 M3에서 더함: "{아이디}(으)로 로그인했어요" 줄·"마지막 확인" 줄(8.1), [새로고침] 실패 안내(D-3), 앱 복귀 재조회.
 */
import {
  canChooseOtherAcademy,
  resolveEntry,
  withTopicParticle,
  type EntryStatusScreen,
} from '@academy/app-core';
import { AuthProduct, type SessionResponse } from '@academy/shared';
import { Button, StateScreen, type StateTone } from '@academy/ui';
import { Ban, DoorClosed, Hourglass, Inbox } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import type { PreparingScreenId } from '../nav/preparing.ts';

/** 모바일에 나오는 전체 화면 상태 */
type MobileStatusScreen = Extract<EntryStatusScreen, 'L-S5c' | 'L-S6c' | 'L-S6d' | 'L-S9'>;

/**
 * 이 세션이 보일 상태 화면. 탭에 들어갈 수 있는 세션(`first`)은 경로가 첫 탭으로 보내므로 여기 오지 않는다.
 * 웹 전용 결과(운영자 영역·승인 확인·원장·강사 상태)가 오면(방어) L-S9.
 */
function mobileStatusScreen(session: SessionResponse): MobileStatusScreen {
  const entry = resolveEntry(session, AuthProduct.MOBILE);
  if (entry.kind !== 'status') return 'L-S9';
  switch (entry.screen) {
    case 'L-S5c':
    case 'L-S6c':
    case 'L-S6d':
      return entry.screen;
    default:
      return 'L-S9';
  }
}

export interface StatusScreenProps {
  session: SessionResponse;
  /** [새로고침] — 세션을 다시 받아 판정을 다시 한다 */
  onRefresh: () => Promise<unknown>;
  /** 아직 없는 기능 버튼 → 전체 화면 L-D1 */
  onPreparing: (screen: PreparingScreenId) => void;
}

/** [새로고침] (Primary) — 누르는 동안 스피너 + "확인 중"(01-auth 8.1) */
function RefreshButton({ onRefresh }: { onRefresh: () => Promise<unknown> }) {
  const [pending, setPending] = useState(false);
  return (
    <Button
      variant="primary"
      isLoading={pending}
      loadingText="확인 중"
      onPress={async () => {
        setPending(true);
        try {
          await onRefresh();
        } finally {
          setPending(false);
        }
      }}
    >
      새로고침
    </Button>
  );
}

interface ScreenContent {
  icon: ReactNode;
  tone: StateTone;
  title: string;
  description: string;
  actions: ReactNode;
}

function screenFor({ session, onRefresh, onPreparing }: StatusScreenProps): ScreenContent {
  // 학원명은 앞뒤 공백을 지운 값으로 쓰고 조사도 그 값으로 고른다(01-auth 4.3).
  // 학원 정보가 없거나 지운 값이 비면 "이 학원" 문장(01-auth 8.2·8.3, 00-layout 4장 표)
  const academy = session.activeAcademy?.academyName.trim() || '이 학원';
  const logout = (
    <Button variant="secondary" onPress={() => onPreparing('logout')}>
      로그아웃
    </Button>
  );
  const otherAcademy = (
    <Button variant="primary" onPress={() => onPreparing('other-academy')}>
      다른 학원 선택
    </Button>
  );
  const addAcademy = (
    <Button variant="primary" onPress={() => onPreparing('add-academy')}>
      가족 코드로 학원 추가
    </Button>
  );
  // D-2: 선택할 수 있는 다른 소속(현재 학원 제외)이 1개 이상일 때만 [다른 학원 선택]
  const canChooseOther = canChooseOtherAcademy(session, AuthProduct.MOBILE);

  switch (mobileStatusScreen(session)) {
    case 'L-S5c':
      return {
        icon: <Hourglass />,
        tone: 'warning',
        title: '보호자 동의를 기다리고 있어요',
        description:
          '만 14세 미만은 보호자 동의가 있어야 이용할 수 있어요. 학부모님 앱으로 동의 요청을 보냈어요.',
        actions: (
          <>
            <RefreshButton onRefresh={onRefresh} />
            {logout}
          </>
        ),
      };
    case 'L-S6c':
      // 다른 소속이 없으면 [로그아웃] 하나 (모바일에는 원장이 없어 문의 대상은 늘 원장님 — 학원 정보가 없어도, 8.3)
      return {
        icon: <Ban />,
        tone: 'danger',
        title: '이용이 정지된 학원이에요',
        description: `${withTopicParticle(academy)} 현재 이용할 수 없어요. 원장님에게 문의해 주세요.`,
        actions: (
          <>
            {canChooseOther ? otherAcademy : null}
            {logout}
          </>
        ),
      };
    case 'L-S6d':
      // 다른 소속이 없으면 L-S9와 같은 버튼 (8.2)
      return {
        icon: <DoorClosed />,
        tone: 'neutral',
        title: '이 학원을 더 이상 이용할 수 없어요',
        description: `${academy}의 소속이 해제됐어요. 궁금한 점은 학원에 문의해 주세요.`,
        actions: (
          <>
            {canChooseOther ? otherAcademy : addAcademy}
            {logout}
          </>
        ),
      };
    case 'L-S9':
      return {
        icon: <Inbox />,
        tone: 'neutral',
        title: '이용할 수 있는 학원이 없어요',
        description:
          '가족 코드가 있다면 학원을 추가할 수 있어요. 원장·강사는 웹에서 이용해 주세요.',
        actions: (
          <>
            {addAcademy}
            {logout}
          </>
        ),
      };
  }
}

export function StatusScreen(props: StatusScreenProps) {
  const screen = screenFor(props);
  return (
    <StateScreen
      icon={screen.icon}
      tone={screen.tone}
      headingLevel={1}
      title={screen.title}
      description={screen.description}
      actions={screen.actions}
    />
  );
}
