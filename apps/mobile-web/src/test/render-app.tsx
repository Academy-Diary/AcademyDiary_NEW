/** 앱 전체(라우터·쿼리·UI 제공자)를 메모리 기록으로 그린다 */
import { createMemoryHistory } from '@tanstack/react-router';

import { App } from '../app/App.tsx';
import { createAppContext } from '../app/context.ts';
import { renderMobile } from './render.tsx';

export const TEST_API_BASE = 'http://localhost/api/v1';

export function renderApp(path = '/') {
  const history = createMemoryHistory({ initialEntries: [path] });
  const context = createAppContext({ baseUrl: TEST_API_BASE, history });
  const result = renderMobile(<App context={context} />);
  return { ...result, context, history };
}
