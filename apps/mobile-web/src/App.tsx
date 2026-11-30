import { MOBILE_ROLES } from '@academy/shared';
import { isInShell } from './bridge/client';

export default function App() {
  return (
    <main>
      <h1>아카데미 다이어리</h1>
      <p>학부모·학생 모바일 웹 — 사용 역할: {MOBILE_ROLES.join(', ')}</p>
      <p>실행 환경: {isInShell() ? '앱(웹뷰)' : '브라우저'}</p>
    </main>
  );
}
