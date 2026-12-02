/**
 * 공통 상태 화면 (00-layout 4장) — 웹 문구. 콘텐츠 영역 안·전체 화면 모두 같은 모양(StateScreen).
 */
import { displayRequestId } from '@academy/app-core';
import { MemberRole, SystemRole } from '@academy/shared';
import { Button, RequestId, StateScreen } from '@academy/ui';
import { useNavigate } from '@tanstack/react-router';
import { CircleExclamationPoint, Lock, Search, WifiOff } from 'lucide-react';
import { useState } from 'react';

import { ROLE_LABEL } from '../nav/menu-config.ts';

const ADMIN = SystemRole.ADMIN;

function GoHomeButton() {
  const navigate = useNavigate();
  return (
    <Button variant="secondary" onPress={() => void navigate({ to: '/' })}>
      처음 화면으로
    </Button>
  );
}

/** L-S4 권한 없음 — "{역할}만 이용할 수 있는 메뉴예요." (원장이 보면 두 번째 문장 생략) */
export function ForbiddenState({
  allowed,
  viewerRole,
}: {
  allowed: readonly (MemberRole | typeof SystemRole.ADMIN)[];
  viewerRole: MemberRole | null;
}) {
  const names = allowed.map((role) => (role === ADMIN ? '운영자' : ROLE_LABEL[role])).join('·');
  const first = names ? `${names}만 이용할 수 있는 메뉴예요.` : '';
  const second = viewerRole === MemberRole.CHIEF ? '' : '권한이 필요하면 원장님에게 문의해 주세요.';
  return (
    <StateScreen
      icon={<Lock />}
      tone="warning"
      headingLevel={1}
      title="이 화면을 볼 수 있는 권한이 없어요"
      description={[first, second].filter(Boolean).join(' ') || undefined}
      actions={<GoHomeButton />}
    />
  );
}

/** L-S3b 찾을 수 없음 */
export function NotFoundState() {
  return (
    <StateScreen
      icon={<Search />}
      tone="neutral"
      headingLevel={1}
      title="찾을 수 없는 화면이에요"
      description="주소가 바뀌었거나 삭제된 항목일 수 있어요."
      actions={<GoHomeButton />}
    />
  );
}

/** [다시 시도] — 다시 시도하는 동안 버튼 안 스피너 */
function RetryButton({ onRetry }: { onRetry: () => Promise<unknown> | void }) {
  const [pending, setPending] = useState(false);
  return (
    <Button
      variant="secondary"
      isLoading={pending}
      loadingText="다시 시도 중"
      onPress={async () => {
        setPending(true);
        try {
          await onRetry();
        } finally {
          setPending(false);
        }
      }}
    >
      다시 시도
    </Button>
  );
}

/** L-S3a 일시적 에러 (5xx·시간 초과·응답 형식 오류). 5xx이고 요청 ID를 알면 버튼 아래 요청 ID (7.15.1) */
export function ServerErrorState({
  error,
  onRetry,
  headingLevel = 1,
}: {
  error: unknown;
  onRetry: () => Promise<unknown> | void;
  headingLevel?: 1 | 2;
}) {
  const requestId = displayRequestId(error);
  return (
    <StateScreen
      icon={<CircleExclamationPoint />}
      tone="danger"
      headingLevel={headingLevel}
      title="일시적인 문제로 화면을 불러오지 못했어요"
      description="잠시 후 다시 시도해 주세요. 문제가 계속되면 운영자에게 알려 주세요."
      actions={<RetryButton onRetry={onRetry} />}
      footer={requestId ? <RequestId requestId={requestId} /> : undefined}
    />
  );
}

/** L-S7 첫 로딩부터 네트워크 실패 — 전체 화면 */
export function OfflineState({
  onRetry,
  headingLevel = 1,
}: {
  onRetry: () => Promise<unknown> | void;
  headingLevel?: 1 | 2;
}) {
  return (
    <StateScreen
      icon={<WifiOff />}
      tone="warning"
      headingLevel={headingLevel}
      title="인터넷에 연결되어 있지 않아요"
      description="Wi-Fi나 모바일 데이터를 확인한 뒤 다시 시도해 주세요."
      actions={<RetryButton onRetry={onRetry} />}
    />
  );
}
