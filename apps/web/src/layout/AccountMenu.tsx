/**
 * 내 계정 메뉴 (00-layout 2.1·2.5): 아바타 32 + 이름 → 내 정보 / 비밀번호 변경 / (운영자) 운영자 영역·학원 화면 / 로그아웃.
 * 내 정보·비밀번호 변경·로그아웃은 아직 없는 기능 → 콘텐츠 영역 L-D1 (0-5 Q3).
 */
import { canEnterWebAcademy, isAdmin } from '@academy/app-core';
import type { SessionResponse } from '@academy/shared';
import { Avatar, Menu, MenuItem, MenuSeparator, MenuTrigger, Pressable } from '@academy/ui';
import { useNavigate } from '@tanstack/react-router';
import { ChevronDown } from 'lucide-react';
import type { Key } from 'react';

import { FIRST_PAGE } from '../nav/menu-config.ts';
import type { PreparingScreenId } from '../nav/preparing.ts';
import styles from './Header.module.css';

export function AccountMenu({
  session,
  area,
}: {
  session: SessionResponse;
  area: 'academy' | 'admin';
}) {
  const navigate = useNavigate();
  const showAdminLink = area === 'academy' && isAdmin(session);
  const showAcademyLink = area === 'admin' && canEnterWebAcademy(session);
  const preparingPath = area === 'admin' ? '/admin/preparing' : '/preparing';

  function onAction(key: Key) {
    if (key === 'to-admin') {
      void navigate({ to: FIRST_PAGE.ADMIN });
    } else if (key === 'to-academy') {
      void navigate({ to: '/' });
    } else {
      void navigate({ to: preparingPath, search: { screen: key as PreparingScreenId } });
    }
  }

  return (
    <MenuTrigger>
      <Pressable className={styles.account} aria-label={`내 계정, ${session.user.name}`}>
        <Avatar name={session.user.name} />
        <span className={styles.accountName}>{session.user.name}</span>
        <ChevronDown className={styles.accountChevron} aria-hidden="true" />
      </Pressable>
      <Menu aria-label="내 계정" placement="bottom end" onAction={onAction}>
        <MenuItem id="profile">내 정보</MenuItem>
        <MenuItem id="password">비밀번호 변경</MenuItem>
        {showAdminLink ? <MenuItem id="to-admin">운영자 영역으로</MenuItem> : null}
        {showAcademyLink ? <MenuItem id="to-academy">학원 화면으로</MenuItem> : null}
        <MenuSeparator />
        <MenuItem id="logout">로그아웃</MenuItem>
      </Menu>
    </MenuTrigger>
  );
}
