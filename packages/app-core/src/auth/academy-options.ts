/**
 * 학원 전환 목록 (01-auth 화면 4.3·4.4·5.3, 8.4 D-1·D-2 / API 2.6).
 * 웹 드롭다운·AU-W4 모달·모바일 바텀시트가 같은 순서·배지·선택 불가 이유를 쓰도록 여기 모은다.
 * 누를 수 있는지는 서버가 계산한 `selectable`만 본다. 배지·이유 문구는 학원·소속 상태로 정한다.
 */
import {
  AcademyStatus,
  AuthProduct,
  MemberStatus,
  type SessionMembership,
  type SessionResponse,
} from '@academy/shared';

import { mobileMemberships, webMemberships } from './session.js';

export type AcademyBadgeTone = 'danger' | 'warning';

export interface AcademyBadge {
  label: string;
  tone: AcademyBadgeTone;
}

export interface AcademyOption {
  membership: SessionMembership;
  /** 현재 활성 학원(✓) */
  current: boolean;
  /** 상태 배지 하나(D-1). 없으면 null */
  badge: AcademyBadge | null;
  /** 누를 수 있는지 = 서버 `selectable` */
  selectable: boolean;
  /** 선택 불가 이유(웹 툴팁 / 모바일 항목 아래 글자). 선택 가능하면 null */
  disabledReason: string | null;
}

/** 원장 본인이 아닌 역할의 대기·반려 학원(방어)·그 밖 선택 불가의 일반 문구 */
const GENERIC_DISABLED_REASON = '지금은 선택할 수 없는 학원이에요';

/** D-1 배지: 위에서 처음 맞는 줄 하나. 학원 상태가 소속 상태보다 먼저 */
export function academyBadge(m: SessionMembership): AcademyBadge | null {
  if (m.academyStatus === AcademyStatus.SUSPENDED) return { label: '이용 정지', tone: 'danger' };
  if (m.academyStatus === AcademyStatus.REJECTED) return { label: '반려됨', tone: 'danger' };
  if (m.academyStatus === AcademyStatus.PENDING) return { label: '승인 대기', tone: 'warning' };
  if (m.memberStatus === MemberStatus.PENDING) return { label: '승인 대기', tone: 'warning' };
  return null;
}

/** D-1 선택 불가 이유. `selectable = true`면 null */
export function unselectableReason(m: SessionMembership): string | null {
  if (m.selectable) return null;
  if (m.academyStatus === AcademyStatus.SUSPENDED) return '이용이 정지된 학원이에요';
  if (m.academyStatus === AcademyStatus.REJECTED || m.academyStatus === AcademyStatus.PENDING) {
    return GENERIC_DISABLED_REASON;
  }
  if (m.memberStatus === MemberStatus.PENDING) return '승인되면 선택할 수 있어요';
  // D-1 표 5줄(APPROVED ∧ ACTIVE)은 서버가 true로 준다. false로 오면(방어) 일반 문구
  return GENERIC_DISABLED_REASON;
}

/** 숫자는 값 순서로("2반" → "10반", QA I-2) */
const nameCollator = new Intl.Collator('ko-KR', { numeric: true });

/** 학원명 가나다순, 같으면 academyId 순(순서가 흔들리지 않게) */
function byName(a: SessionMembership, b: SessionMembership): number {
  return nameCollator.compare(a.academyName, b.academyName) || a.academyId - b.academyId;
}

/** 이 제품의 목록 표시 소속(서버가 걸러 주지만 방어로 한 번 더 — 역할·`REJECTED`·`LEFT` 제외) */
function productMemberships(session: SessionResponse, product: AuthProduct): SessionMembership[] {
  return product === AuthProduct.WEB ? webMemberships(session) : mobileMemberships(session);
}

/**
 * 4.3 목록 순서: ① 현재 학원 ② 선택 가능 가나다순 ③ 선택 불가 가나다순.
 * 현재 학원이 목록에 없으면(L-S6d — `LEFT`는 목록 밖) ✓ 항목 없이 ②부터.
 * 같은 학원이 두 번 오면(잘못된 데이터) 처음 것만 쓴다.
 */
export function academyOptions(session: SessionResponse, product: AuthProduct): AcademyOption[] {
  const activeId = session.activeAcademy?.academyId ?? null;
  const seen = new Set<number>();
  const unique = productMemberships(session, product).filter((m) => {
    if (seen.has(m.academyId)) return false;
    seen.add(m.academyId);
    return true;
  });

  const current = unique.filter((m) => m.academyId === activeId);
  const others = unique.filter((m) => m.academyId !== activeId);
  const ordered = [
    ...current,
    ...others.filter((m) => m.selectable).sort(byName),
    ...others.filter((m) => !m.selectable).sort(byName),
  ];

  return ordered.map((m) => ({
    membership: m,
    current: m.academyId === activeId,
    badge: academyBadge(m),
    selectable: m.selectable,
    disabledReason: unselectableReason(m),
  }));
}

/**
 * D-2 [다른 학원 선택] 표시 조건: `selectable = true`이고 현재 학원이 아닌 소속이 1개 이상.
 * 없으면 빈 목록만 열리므로 버튼을 숨긴다. 모달·시트와 같은 목록(`academyOptions` — 중복 제거 포함)으로 센다(QA Y-1).
 */
export function canChooseOtherAcademy(session: SessionResponse, product: AuthProduct): boolean {
  return academyOptions(session, product).some((o) => o.selectable && !o.current);
}
