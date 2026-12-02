import type { ReactNode } from 'react';

import styles from './PageHeader.module.css';

/** 페이지 머리 (00-layout 2.1): 제목 h1 + 설명(선택) + 오른쪽 주 동작(화면당 1개). 아래 여백 24 */
export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={styles.head}>
      <div className={styles.text}>
        <h1 className={styles.title}>{title}</h1>
        {description ? <p className={styles.description}>{description}</p> : null}
      </div>
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
