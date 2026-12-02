/** 앱 전체(라우터·쿼리·UI 제공자)를 메모리 기록으로 그린다 */
import { UiProvider } from '@academy/ui';
import { createMemoryHistory } from '@tanstack/react-router';
import { render } from '@testing-library/react';

import { App } from '../app/App.tsx';
import { createAppContext } from '../app/context.ts';

export const TEST_API_BASE = 'http://localhost/api/v1';

export function renderApp(path = '/') {
  const history = createMemoryHistory({ initialEntries: [path] });
  const context = createAppContext({ baseUrl: TEST_API_BASE, history });
  const result = render(
    <UiProvider product="web">
      <App context={context} />
    </UiProvider>,
  );
  return { ...result, context, history };
}
