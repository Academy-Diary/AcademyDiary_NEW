/**
 * 사이드 메뉴 목록 — 펼침(240: 아이콘 20 + 글자 15, 높이 40) / 레일(72: 아이콘 24 + 짧은 라벨 12, 높이 44 이상).
 * 선택 항목: brand-50 배경 + brand-700 글자 600 + 왼쪽 3px brand-600 띠 (00-layout 2.1). aria-current="page"는 Link가 붙인다.
 */
import { MemberRole } from '@academy/shared';
import { Link } from '@tanstack/react-router';

import { resolveLabel, type MenuItemConfig } from '../nav/menu-config.ts';
import styles from './NavList.module.css';

export interface NavSection {
  title: string | null;
  items: MenuItemConfig[];
}

export function NavList({
  sections,
  role,
  variant,
  onNavigate,
  label,
}: {
  sections: NavSection[];
  /** 역할마다 다른 메뉴 이름(원장 "내 강의실" / 강사 "강의실") */
  role: MemberRole | null;
  variant: 'full' | 'rail';
  onNavigate?: () => void;
  /** nav 접근성 이름 */
  label: string;
}) {
  return (
    <nav aria-label={label} className={styles.nav} data-variant={variant}>
      {sections.map((section, index) => (
        <div key={section.title ?? `section-${index}`} className={styles.section}>
          {section.title && variant === 'full' ? (
            <h2 className={styles.groupTitle}>{section.title}</h2>
          ) : null}
          <ul
            className={styles.list}
            aria-label={variant === 'rail' ? (section.title ?? undefined) : undefined}
          >
            {section.items.map((item) => {
              const Icon = item.icon;
              // 역할이 없는 곳(운영자 영역)은 역할별 이름이 없는 메뉴뿐 — 기본값으로 원장 이름을 쓴다
              const labelRole = role ?? MemberRole.CHIEF;
              const name = resolveLabel(item.label, labelRole);
              const short = resolveLabel(item.railLabel, labelRole);
              return (
                <li key={item.id}>
                  <Link
                    to={item.to}
                    className={styles.item}
                    onClick={onNavigate}
                    aria-label={variant === 'rail' && short !== name ? name : undefined}
                  >
                    <Icon className={styles.icon} aria-hidden="true" />
                    <span className={styles.label}>{variant === 'rail' ? short : name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
