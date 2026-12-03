/**
 * 학원 단위로 막힌 전체 화면 상태 (00-layout 4장) — `session.state`로만 고른다(00-common 7.6).
 * L-S5a 승인 대기(원장) · L-S5b 승인 대기(강사) · L-S5c 보호자 동의 대기 · L-S5d 승인됨(1회)
 * L-S6a 반려(원장) · L-S6b 반려(강사) · L-S6c 이용 정지 · L-S9 웹에서 쓸 학원 없음
 * 아직 없는 기능의 버튼(로그아웃·다른 학원 선택·재신청·시작하기·합류 신청)은 전체 화면 L-D1로 간다(0-5 Q3).
 */
import { formatDate, webMemberships } from '@academy/app-core';
import { MemberRole, SessionState, type SessionResponse } from '@academy/shared';
import { Button, StateScreen } from '@academy/ui';
import { Ban, Check, CircleX, Hourglass, Inbox } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import type { PreparingScreenId } from '../nav/preparing.ts';
import { withObjectParticle, withTopicParticle } from './josa.ts';
import styles from './states.module.css';

export interface StatusScreenProps {
  session: SessionResponse;
  /** [새로고침] — 세션을 다시 받는다 */
  onRefresh: () => Promise<unknown>;
  /** 아직 없는 기능 버튼 → 전체 화면 L-D1 */
  onPreparing: (screen: PreparingScreenId) => void;
}

function RefreshButton({ onRefresh }: { onRefresh: () => Promise<unknown> }) {
  const [pending, setPending] = useState(false);
  return (
    <Button
      variant="primary"
      isLoading={pending}
      loadingText="새로고침 중"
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

/** 활성 학원 말고 다른 웹 소속이 있는지 ([다른 학원 선택]은 소속이 더 있을 때만 — L-S5b·L-S6c) */
function hasOtherMembership(session: SessionResponse): boolean {
  const activeId = session.activeAcademy?.academyId;
  return webMemberships(session).some((m) => m.academyId !== activeId);
}

/** L-S5a 진행 단계 */
function Steps() {
  return (
    <ol className={styles.steps} aria-label="진행 단계">
      <li className={styles.step} data-state="done">
        <Check aria-hidden="true" />
        신청 완료
      </li>
      <li className={styles.stepLine} aria-hidden="true" />
      <li className={styles.step} data-state="current" aria-current="step">
        <Hourglass aria-hidden="true" />
        운영자 검토 중
      </li>
      <li className={styles.stepLine} aria-hidden="true" />
      <li className={styles.step}>승인 후 이용</li>
    </ol>
  );
}

function screenFor({ session, onRefresh, onPreparing }: StatusScreenProps): {
  icon: ReactNode;
  tone: 'warning' | 'success' | 'danger' | 'neutral';
  title: string;
  description: string;
  extra?: ReactNode;
  actions: ReactNode;
} {
  const academy = session.activeAcademy;
  const academyName = academy?.academyName ?? '';
  const isChief = academy?.role === MemberRole.CHIEF;
  const logout = (variant: 'secondary' | 'tertiary') => (
    <Button variant={variant} onPress={() => onPreparing('logout')}>
      로그아웃
    </Button>
  );
  const otherAcademy = (
    <Button variant="secondary" onPress={() => onPreparing('other-academy')}>
      다른 학원 선택
    </Button>
  );

  switch (session.state) {
    case SessionState.ACADEMY_PENDING: {
      const reapplied = academy?.reappliedAt ?? null;
      const date = formatDate(reapplied ?? academy?.appliedAt ?? null);
      const dateLabel = reapplied ? '재신청일' : '신청일';
      return {
        icon: <Hourglass />,
        tone: 'warning',
        title: '학원 등록을 검토하고 있어요',
        description:
          '운영자가 승인하면 바로 이용할 수 있어요. 승인 여부는 운영자가 가입하신 이메일로 직접 연락드려요.',
        extra: (
          <>
            <p className={styles.meta}>
              학원명 {academyName}
              {date ? ` · ${dateLabel} ${date}` : ''}
            </p>
            <Steps />
          </>
        ),
        actions: (
          <>
            <RefreshButton onRefresh={onRefresh} />
            {logout('secondary')}
          </>
        ),
      };
    }
    case SessionState.MEMBERSHIP_PENDING:
      return {
        icon: <Hourglass />,
        tone: 'warning',
        title: `${academyName} 원장님의 승인을 기다리고 있어요`,
        description: '원장님이 승인하면 이 학원 메뉴를 이용할 수 있어요.',
        actions: (
          <>
            <RefreshButton onRefresh={onRefresh} />
            {hasOtherMembership(session) ? otherAcademy : null}
            {logout('tertiary')}
          </>
        ),
      };
    case SessionState.CONSENT_PENDING:
      // 웹에서는 생기지 않는 상태(학생은 모바일) — 서버 값이 이렇게 오면 모바일 문구 그대로 보인다
      return {
        icon: <Hourglass />,
        tone: 'warning',
        title: '보호자 동의를 기다리고 있어요',
        description:
          '만 14세 미만은 보호자 동의가 있어야 이용할 수 있어요. 학부모님 앱으로 동의 요청을 보냈어요.',
        actions: (
          <>
            <RefreshButton onRefresh={onRefresh} />
            {logout('secondary')}
          </>
        ),
      };
    case SessionState.ACADEMY_REJECTED: {
      const reason = academy?.rejectReason?.trim();
      return {
        icon: <CircleX />,
        tone: 'danger',
        title: '학원 등록이 반려됐어요',
        description: '아래 반려 사유를 확인하고, 학원 정보를 고쳐 다시 신청해 주세요.',
        extra: (
          <div className={styles.reason}>
            <strong className={styles.reasonTitle}>반려 사유</strong>
            {reason ? reason : '운영자가 사유를 남기지 않았어요.'}
          </div>
        ),
        actions: (
          <>
            <Button variant="primary" onPress={() => onPreparing('reapply')}>
              정보 수정해 재신청
            </Button>
            {logout('secondary')}
          </>
        ),
      };
    }
    case SessionState.MEMBERSHIP_REJECTED:
      return {
        icon: <CircleX />,
        tone: 'danger',
        title: '가입 신청이 반려됐어요',
        description: `${academyName}에서 가입 신청을 반려했어요. 학원 키를 다시 확인하거나 원장님에게 문의해 주세요.`,
        actions: (
          <>
            {otherAcademy}
            {logout('tertiary')}
          </>
        ),
      };
    case SessionState.ACADEMY_SUSPENDED:
      return {
        icon: <Ban />,
        tone: 'danger',
        title: '이용이 정지된 학원이에요',
        description: `${withTopicParticle(academyName)} 현재 이용할 수 없어요. ${isChief ? '운영자에게' : '원장님에게'} 문의해 주세요.`,
        actions: (
          <>
            {hasOtherMembership(session) ? otherAcademy : null}
            {logout('tertiary')}
          </>
        ),
      };
    case SessionState.READY:
      if (academy?.approvalAckRequired) {
        return {
          icon: <Check />,
          tone: 'success',
          title: '학원 등록이 승인됐어요',
          description: `이제 ${withObjectParticle(academyName)} 이용할 수 있어요. 먼저 가족 코드와 학원 키를 발급해 구성원을 모아 보세요.`,
          actions: (
            <Button variant="primary" onPress={() => onPreparing('start')}>
              시작하기
            </Button>
          ),
        };
      }
      // READY인데 웹 역할이 아닌 경우(잘못된 데이터) — 웹에서 쓸 학원이 없는 것과 같다
      return noAcademy(onPreparing, logout);
    case SessionState.NO_ACADEMY:
    default:
      return noAcademy(onPreparing, logout);
  }
}

function noAcademy(
  onPreparing: StatusScreenProps['onPreparing'],
  logout: (variant: 'secondary' | 'tertiary') => ReactNode,
) {
  return {
    icon: <Inbox />,
    tone: 'neutral' as const,
    title: '웹에서 이용할 수 있는 학원이 없어요',
    description:
      '학부모·학생은 모바일 앱에서 이용해 주세요. 강사라면 학원 키로 합류를 신청할 수 있어요.',
    actions: (
      <>
        <Button variant="primary" onPress={() => onPreparing('join-academy')}>
          학원 키로 합류 신청
        </Button>
        {logout('secondary')}
      </>
    ),
  };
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
    >
      {screen.extra}
    </StateScreen>
  );
}
