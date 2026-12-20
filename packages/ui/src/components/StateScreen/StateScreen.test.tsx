import { render, screen } from '@testing-library/react';
import { Construction } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { Tag } from '../Badge/Badge.tsx';
import { Button } from '../Button/Button.tsx';
import { StateScreen } from './StateScreen.tsx';

describe('StateScreen', () => {
  it('제목으로 이름 붙은 영역 + 제목·설명·버튼 순서', () => {
    render(
      <StateScreen
        icon={<Construction />}
        tone="danger"
        title="일시적인 문제로 화면을 불러오지 못했어요"
        description="잠시 후 다시 시도해 주세요."
        actions={<Button>다시 시도</Button>}
        footer={<span>요청 ID 0193a6f2</span>}
      />,
    );
    const region = screen.getByRole('region', { name: '일시적인 문제로 화면을 불러오지 못했어요' });
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('일시적인 문제로');
    expect(region).toHaveTextContent('잠시 후 다시 시도해 주세요.');
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(region).toHaveTextContent('요청 ID 0193a6f2');
    // 버튼 줄은 e2e가 찾는 이름표를 단다 (버튼째 줄넘김·가장자리 여백 측정)
    expect(screen.getByRole('button', { name: '다시 시도' }).parentElement).toHaveAttribute(
      'data-slot',
      'state-screen-actions',
    );
  });

  it('아이콘은 장식, tone은 data 속성', () => {
    const { container } = render(<StateScreen icon={<Construction />} tone="warning" title="t" />);
    const icon = container.querySelector('[data-tone]');
    expect(icon).toHaveAttribute('data-tone', 'warning');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
  });

  it('L-D1처럼 제목 위 태그, 버튼 없음', () => {
    render(
      <StateScreen
        icon={<Construction />}
        eyebrow={<Tag>개발용</Tag>}
        title="이 화면은 준비 중이에요"
        description="구성원 화면은 Phase 1-4에서 만들 예정이에요."
      />,
    );
    expect(screen.getByText('개발용')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('compact·제목 수준 지정', () => {
    const { container } = render(
      <StateScreen
        icon={<Construction />}
        title="아직 강의실이 없어요"
        size="compact"
        headingLevel={3}
      />,
    );
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('아직 강의실이 없어요');
    expect(container.firstElementChild).toHaveAttribute('data-size', 'compact');
  });
});
