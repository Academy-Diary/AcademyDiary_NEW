/**
 * 탭 첫 화면 자리 — L-D1 (탭별 권한 검사는 guards.ts tabGuard).
 * 기능을 구현하면 해당 경로 파일이 이 도우미 대신 실제 화면을 쓴다.
 */
import { useSession } from '../hooks/useAppContext.ts';
import { isMobileRoleValue, tabPhase, tabs, type TabKey } from '../nav/tabs-config.ts';
import { PreparingState } from '../states/PreparingState.tsx';

export function TabPage({ tab }: { tab: TabKey }) {
  const session = useSession();
  const role = session.activeAcademy?.role;
  // `_app` 검사(canEnterMobileAcademy)와 탭 검사를 통과했으므로 역할은 학부모·학생이다
  const phase = isMobileRoleValue(role) ? tabPhase(tab, role) : '';
  return <PreparingState name={tabs[tab].label} phase={phase} headingLevel={1} />;
}
