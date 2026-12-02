/**
 * 메뉴 화면 자리 — 페이지 제목 + L-D1 (경로 권한 검사는 guards.ts academyMenuGuard).
 * 기능을 구현하면 해당 경로 파일이 이 도우미 대신 실제 화면을 쓴다.
 */
import { MemberRole } from '@academy/shared';

import { useSession } from '../hooks/useAppContext.ts';
import { PageHeader } from '../layout/PageHeader.tsx';
import {
  academyMenu,
  adminMenu,
  resolveLabel,
  type AcademyMenuId,
  type AdminMenuId,
} from '../nav/menu-config.ts';
import { PreparingState } from '../states/PreparingState.tsx';

export function AcademyMenuPage({ id }: { id: AcademyMenuId }) {
  const session = useSession();
  const item = academyMenu[id];
  const title = resolveLabel(item.label, session.activeAcademy?.role ?? MemberRole.CHIEF);
  return (
    <>
      <PageHeader title={title} />
      <PreparingState name={title} phase={item.phase} />
    </>
  );
}

export function AdminMenuPage({ id }: { id: AdminMenuId }) {
  const item = adminMenu[id];
  const title = resolveLabel(item.label, MemberRole.CHIEF);
  return (
    <>
      <PageHeader title={title} />
      <PreparingState name={title} phase={item.phase} />
    </>
  );
}
