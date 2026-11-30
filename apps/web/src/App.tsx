import { WEB_ROLES } from '@academy/shared';

export default function App() {
  return (
    <main>
      <h1>아카데미 다이어리</h1>
      <p>원장·강사·운영자 웹 — 사용 역할: {WEB_ROLES.join(', ')}</p>
    </main>
  );
}
