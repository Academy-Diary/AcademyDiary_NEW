import { Button } from '@academy/ui';
import { screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import App from './App.tsx';
import { renderMobile as render } from './test/render.tsx';

describe('mobile-web 앱 골격', () => {
  it('첫 화면이 뜬다', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('아카데미 다이어리');
  });

  // React 사본이 여러 개면(앱 react ≠ 루트 react) 훅을 쓰는 RAC 컴포넌트가 "Invalid hook call"로 깨진다 (plans 0-5 8.3)
  it('@academy/ui(React Aria) 컴포넌트를 앱의 React로 렌더링한다 — React 단일 사본', () => {
    function Counter() {
      const [n] = useState(1);
      return <Button>{`저장 ${n}`}</Button>;
    }
    render(<Counter />);
    expect(screen.getByRole('button', { name: '저장 1' })).toBeInTheDocument();
  });
});
