/**
 * L-W2 학원 전환 (00-layout 2.3) — 사이드 내비 맨 위 버튼 + 드롭다운(폭 280).
 * 전환 실행(토큰 재발급)은 1-1 → 지금은 다른 학원을 고르면 드롭다운 안 에러 자리에 "학원 전환은 준비 중이에요"(L-D1 규칙).
 */
import { webMemberships } from '@academy/app-core';
import { Badge, Menu, MenuItem, MenuSeparator, MenuTrigger, Pressable, Tag } from '@academy/ui';
import {
  AcademyStatus,
  MemberStatus,
  type SessionResponse,
  type SessionMembership,
} from '@academy/shared';
import { useNavigate } from '@tanstack/react-router';
import { Check, ChevronDown } from 'lucide-react';
import { useState, type Key } from 'react';

import { ROLE_LABEL } from '../nav/menu-config.ts';
import styles from './AcademySwitcher.module.css';

const JOIN_KEY = '__join__';

/** 선택할 수 없는 소속의 배지 (2.3 — 승인 대기·정지는 회색·선택 불가) */
function blockedBadge(m: SessionMembership): { label: string; tone: 'warning' | 'danger' } | null {
  if (m.academyStatus === AcademyStatus.SUSPENDED) return { label: '이용 정지', tone: 'danger' };
  if (m.academyStatus === AcademyStatus.REJECTED) return { label: '반려됨', tone: 'danger' };
  if (m.memberStatus === MemberStatus.PENDING || m.academyStatus === AcademyStatus.PENDING)
    return { label: '승인 대기', tone: 'warning' };
  return null;
}

/** 학원 심볼 (학원명 첫 글자, 32) */
export function AcademySymbol({ name }: { name: string }) {
  const initial = Array.from(name.trim())[0] ?? '';
  return (
    <span className={styles.symbol} aria-hidden="true">
      {initial}
    </span>
  );
}

export function AcademySwitcher({
  session,
  variant = 'full',
  onNavigate,
}: {
  session: SessionResponse;
  /** full: 사이드 상단 버튼(높이 64) / rail: 레일 맨 위 학원 심볼만 */
  variant?: 'full' | 'rail';
  /** 메뉴에서 다른 화면으로 이동할 때 (서랍 닫기) */
  onNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const [isOpen, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const active = session.activeAcademy;
  const memberships = webMemberships(session);
  const multiple = memberships.length > 1;
  const disabledKeys = memberships.filter((m) => blockedBadge(m)).map((m) => String(m.academyId));
  const academyName = active?.academyName ?? '';
  const roleLabel = active ? ROLE_LABEL[active.role] : '';

  function onAction(key: Key) {
    if (key === JOIN_KEY) {
      setOpen(false);
      onNavigate?.();
      void navigate({ to: '/preparing', search: { screen: 'join-other-academy' } });
      return;
    }
    if (String(active?.academyId) === String(key)) {
      setOpen(false);
      return;
    }
    // 학원 전환 실행은 1-1 (L-D1: 화면 이동 없이 드롭다운 안 에러 자리에 안내)
    setNotice('학원 전환은 준비 중이에요');
  }

  return (
    <MenuTrigger
      isOpen={isOpen}
      onOpenChange={(open) => {
        setOpen(open);
        if (!open) setNotice(null);
      }}
    >
      <Pressable
        className={variant === 'rail' ? styles.railTrigger : styles.trigger}
        aria-label={variant === 'rail' ? `학원 전환, ${academyName} ${roleLabel}` : undefined}
      >
        <AcademySymbol name={academyName} />
        {variant === 'full' ? (
          <>
            <span className={styles.text}>
              <span className={styles.name}>{academyName}</span>
              <span className={styles.role}>{roleLabel}</span>
            </span>
            {multiple ? <ChevronDown className={styles.chevron} aria-hidden="true" /> : null}
          </>
        ) : null}
      </Pressable>
      <Menu
        aria-label="학원 선택"
        placement={variant === 'rail' ? 'right top' : 'bottom start'}
        className={styles.menu}
        header={multiple ? '학원 선택' : undefined}
        footer={notice ?? undefined}
        footerLive="alert"
        disabledKeys={disabledKeys}
        shouldCloseOnSelect={false}
        onAction={onAction}
      >
        {multiple
          ? memberships.map((m) => {
              const badge = blockedBadge(m);
              const selected = m.academyId === active?.academyId;
              return (
                <MenuItem
                  key={m.academyId}
                  id={String(m.academyId)}
                  textValue={`${m.academyName} ${ROLE_LABEL[m.role]}${badge ? ` ${badge.label}` : ''}`}
                  aria-current={selected ? 'true' : undefined}
                >
                  <span className={styles.check} aria-hidden="true">
                    {selected ? <Check /> : null}
                  </span>
                  <span className={styles.itemName}>{m.academyName}</span>
                  <span className={styles.itemTags}>
                    {badge ? <Badge tone={badge.tone}>{badge.label}</Badge> : null}
                    <Tag>{ROLE_LABEL[m.role]}</Tag>
                  </span>
                </MenuItem>
              );
            })
          : null}
        {multiple ? <MenuSeparator /> : null}
        <MenuItem id={JOIN_KEY}>다른 학원 합류 신청 (학원 키)</MenuItem>
      </Menu>
    </MenuTrigger>
  );
}
