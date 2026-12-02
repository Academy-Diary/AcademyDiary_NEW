/**
 * 경로 오류 → 상태 화면 (00-common 6장 분기).
 * - content: 메뉴 경로 안 오류 → 골격(사이드 내비·헤더)은 두고 콘텐츠 영역에 그린다
 * - page: 레이아웃 경로(`_app`·`/status`·`/admin`)의 시작 단계 오류 → 전체 화면 틀(위 막대 + 가운데 카드, QA B-1)
 *
 * | 오류 | 화면 |
 * |---|---|
 * | 경로 권한 검사 실패·서버 403 FORBIDDEN | L-S4 |
 * | 404 | L-S3b |
 * | 네트워크 | L-S7 |
 * | 그 밖(5xx·시간 초과·응답 형식 오류·재발급 403 거부) | L-S3a |
 */
import {
  isForbiddenError,
  isNotFoundError,
  NetworkError,
  queryKeys,
  type Session,
} from '@academy/app-core';
import type { MemberRole } from '@academy/shared';
import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';

import { FullPageLayout } from '../layout/FullPageLayout.tsx';
import { ForbiddenState, NotFoundState, OfflineState, ServerErrorState } from './CommonStates.tsx';
import { isForbiddenRouteError } from './errors.ts';
import styles from './states.module.css';

function ErrorBody({
  error,
  retry,
  viewerRole,
}: {
  error: unknown;
  retry: () => Promise<void>;
  viewerRole: MemberRole | null;
}) {
  if (isForbiddenRouteError(error)) {
    return <ForbiddenState allowed={error.allowed} viewerRole={error.viewerRole} />;
  }
  // 서버 403 FORBIDDEN: 허용 역할은 모르지만 보는 사람 역할은 세션에서 (원장이면 두 번째 문장 생략 — B-12)
  if (isForbiddenError(error)) return <ForbiddenState allowed={[]} viewerRole={viewerRole} />;
  if (isNotFoundError(error)) return <NotFoundState />;
  if (error instanceof NetworkError) return <OfflineState onRetry={retry} />;
  return <ServerErrorState error={error} onRetry={retry} />;
}

function useErrorState({ reset }: Pick<ErrorComponentProps, 'reset'>) {
  const router = useRouter();
  const { queryClient, auth } = router.options.context;
  const session = queryClient.getQueryData<Session>(queryKeys.session()) ?? null;
  const retry = async () => {
    auth.reset();
    reset();
    await router.invalidate();
  };
  return { session, retry };
}

/** 메뉴 경로 안 (콘텐츠 영역) — 제목은 h1 (콘텐츠 영역에 다른 h1이 없으므로, B-12) */
export function RouteErrorState({ error, reset }: ErrorComponentProps) {
  const { session, retry } = useErrorState({ reset });
  return (
    <div className={styles.surface}>
      <ErrorBody error={error} retry={retry} viewerRole={session?.activeAcademy?.role ?? null} />
    </div>
  );
}

/** 레이아웃 경로·시작 단계 (전체 화면) */
export function FullPageRouteError({ error, reset }: ErrorComponentProps) {
  const { session, retry } = useErrorState({ reset });
  return (
    <FullPageLayout userName={session?.user.name ?? null}>
      <ErrorBody error={error} retry={retry} viewerRole={session?.activeAcademy?.role ?? null} />
    </FullPageLayout>
  );
}
