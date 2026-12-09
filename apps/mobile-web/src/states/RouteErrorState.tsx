/**
 * 경로 오류 → 상태 화면 (00-common 6장 분기, 00-layout 4장).
 * - RouteErrorState: 탭 경로 안 오류 → 탭 화면 틀 안(콘텐츠 영역 — 상단 바와 탭 바 사이)에 그린다
 * - FullPageRouteError: 레이아웃 경로(`_app`·`/status`)·루트의 시작 단계 오류 → 전체 화면 틀(웹 QA B-1과 같은 규칙)
 *
 * | 오류 | 화면 |
 * |---|---|
 * | 탭 권한 검사 실패·서버 403 FORBIDDEN | L-S4 |
 * | 404 | L-S3b |
 * | 네트워크 | L-S7 |
 * | 그 밖(5xx·시간 초과·응답 형식 오류·재발급 403 거부·학원 바뀜) | L-S3a |
 *
 * 사용 중 재발급 403 거부 배너(01-auth 2.8)는 1-1 M3 — 그 전까지는 L-S3a(웹과 같음).
 */
import { isForbiddenError, isNotFoundError, NetworkError } from '@academy/app-core';
import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';

import { FullPageLayout } from '../layout/FullPageLayout.tsx';
import { ForbiddenState, NotFoundState, OfflineState, ServerErrorState } from './CommonStates.tsx';
import { isForbiddenRouteError } from './errors.ts';

function ErrorBody({ error, retry }: { error: unknown; retry: () => Promise<void> }) {
  if (isForbiddenRouteError(error)) return <ForbiddenState allowed={error.allowed} />;
  // 서버 403 FORBIDDEN: 허용 역할을 모르므로 두 번째 문장만
  if (isForbiddenError(error)) return <ForbiddenState allowed={[]} />;
  if (isNotFoundError(error)) return <NotFoundState />;
  if (error instanceof NetworkError) return <OfflineState onRetry={retry} />;
  return <ServerErrorState error={error} onRetry={retry} />;
}

/** [다시 시도]: 시작 결과를 잊고(오류로 끝난 시작은 원래 기억하지 않음) 경로를 다시 검사한다 */
function useRetry({ reset }: Pick<ErrorComponentProps, 'reset'>) {
  const router = useRouter();
  const { auth } = router.options.context;
  return async () => {
    auth.reset();
    reset();
    await router.invalidate();
  };
}

/** 탭 경로 안 (콘텐츠 영역) — 콘텐츠 영역에 다른 h1이 없으므로 제목은 h1 */
export function RouteErrorState({ error, reset }: ErrorComponentProps) {
  const retry = useRetry({ reset });
  return <ErrorBody error={error} retry={retry} />;
}

/** 레이아웃 경로·시작 단계 (전체 화면) */
export function FullPageRouteError({ error, reset }: ErrorComponentProps) {
  const retry = useRetry({ reset });
  return (
    <FullPageLayout>
      <ErrorBody error={error} retry={retry} />
    </FullPageLayout>
  );
}
