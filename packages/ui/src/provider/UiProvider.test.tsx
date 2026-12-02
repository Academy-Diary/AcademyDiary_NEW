// React Aria 로캘 ko-KR 고정 (브라우저 언어와 무관 — PR A에서 jsdom 기본 en-US 확인)
import { render, screen } from '@testing-library/react';
import { useLocale } from 'react-aria-components';
import { describe, expect, it } from 'vitest';
import { UiProvider, useUiProduct } from './UiProvider.tsx';

function Probe() {
  const { locale } = useLocale();
  return (
    <p>
      {locale}/{useUiProduct()}
    </p>
  );
}

describe('UiProvider', () => {
  it('RAC 로캘을 ko-KR로 고정하고 제품 값을 전달한다', () => {
    render(
      <UiProvider product="mobile">
        <Probe />
      </UiProvider>,
    );
    expect(screen.getByText('ko-KR/mobile')).toBeInTheDocument();
  });
});
