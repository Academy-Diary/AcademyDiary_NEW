// 테스트 공통 설정 (jsdom). MSW·브라우저 API 스텁은 0-5 B 단계에서 추가한다.
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
