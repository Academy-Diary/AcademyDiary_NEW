/**
 * 진입 판정 (01-auth 화면 3장 표 1~12) — 로그인·앱 시작·전환·세션 재조회 후 어느 화면으로 갈지.
 * 판단 근거는 `session`뿐이다(토큰 해석 금지). 위에서 처음 맞는 줄 하나를 고른다.
 * 웹과 모바일이 같은 표를 쓰도록 이 함수 하나에 모은다(1-1 계획 3.3).
 */
import {
  AuthProduct,
  MemberRole,
  SessionState,
  SystemRole,
  type SessionResponse,
} from '@academy/shared';

import { isMobileRole, isWebRole } from './session.js';

/** 전체 화면 상태 화면 ID (00-layout 4장, 01-auth 8장) */
export type EntryStatusScreen =
  'L-S5a' | 'L-S5b' | 'L-S5c' | 'L-S6a' | 'L-S6b' | 'L-S6c' | 'L-S6d' | 'L-S9';

export type Entry =
  /** 운영자 영역 첫 화면(웹만) */
  | { kind: 'admin' }
  /** 전체 화면 상태 */
  | { kind: 'status'; screen: EntryStatusScreen }
  /** 승인 확인 1회 화면 L-S5d(웹 원장만) */
  | { kind: 'ack' }
  /** 역할별 첫 화면(원장 → 구성원 / 강사 → 출석 / 학부모·학생 → 출석 탭) */
  | { kind: 'first'; role: MemberRole };

const status = (screen: EntryStatusScreen): Entry => ({ kind: 'status', screen });

/** 이 제품의 역할인지 */
function isProductRole(role: MemberRole | null | undefined, product: AuthProduct): boolean {
  return product === AuthProduct.WEB ? isWebRole(role) : isMobileRole(role);
}

/** 판정 2 "웹 소속도 있음": 목록 소속 또는 활성 학원 중 웹 역할이 하나라도 있음 */
function hasWebMembership(session: SessionResponse): boolean {
  return (
    isWebRole(session.activeAcademy?.role) || session.memberships.some((m) => isWebRole(m.role))
  );
}

/**
 * 웹에만 나오는 상태(원장·강사 전용 7~10)를 모바일에서 받으면 L-S9 모바일로 방어한다
 * (0-5 C1-1 결정 "모바일 원장·강사 전용 상태 → L-S9 방어 유지").
 */
function webOnly(product: AuthProduct, screen: EntryStatusScreen): Entry {
  return product === AuthProduct.WEB ? status(screen) : status('L-S9');
}

export function resolveEntry(session: SessionResponse, product: AuthProduct): Entry {
  const web = product === AuthProduct.WEB;
  const admin = session.user.systemRole === SystemRole.ADMIN;

  // 1·2 운영자: 웹은 운영자 영역(AU-Q5 A). 모바일은 운영자 전용 줄이 없어 아래 판정(NO_ACADEMY → L-S9)으로 간다
  if (web && admin && (session.state === SessionState.NO_ACADEMY || hasWebMembership(session))) {
    return { kind: 'admin' };
  }

  switch (session.state) {
    // 3 보호자 동의 대기: 웹은 서버가 건너뛰므로 나오지 않는다 → 방어로 L-S9 웹(B-4)
    case SessionState.CONSENT_PENDING:
      return web ? status('L-S9') : status('L-S5c');
    case SessionState.NO_ACADEMY:
      return status('L-S9');
    case SessionState.MEMBERSHIP_INACTIVE:
      return status('L-S6d');
    case SessionState.ACADEMY_SUSPENDED:
      return status('L-S6c');
    case SessionState.ACADEMY_REJECTED:
      return webOnly(product, 'L-S6a');
    case SessionState.ACADEMY_PENDING:
      return webOnly(product, 'L-S5a');
    case SessionState.MEMBERSHIP_REJECTED:
      return webOnly(product, 'L-S6b');
    case SessionState.MEMBERSHIP_PENDING:
      return webOnly(product, 'L-S5b');
    case SessionState.READY:
      return resolveReady(session, product);
    default:
      // 스키마 검사를 통과했으면 오지 않는다(새 state 값이 생겼을 때 방어)
      return status('L-S9');
  }
}

/** 11·12 READY: 활성 학원이 없거나 이 제품의 역할이 아니면(잘못된 데이터) L-S9 (0-5 B-4) */
function resolveReady(session: SessionResponse, product: AuthProduct): Entry {
  const active = session.activeAcademy;
  if (active === null || !isProductRole(active.role, product)) return status('L-S9');
  // 11 승인 확인은 웹(원장)만 — 모바일 열은 "—"
  if (product === AuthProduct.WEB && active.approvalAckRequired) return { kind: 'ack' };
  return { kind: 'first', role: active.role };
}
