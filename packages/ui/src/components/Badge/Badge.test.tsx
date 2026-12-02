import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Avatar, avatarInitial } from '../Avatar/Avatar.tsx';
import { Badge, CountBadge, NewDot, Tag } from './Badge.tsx';

describe('Badge·Tag', () => {
  it('배지는 라벨 글자를 그대로 보이고 tone을 노출한다', () => {
    render(
      <Badge tone="success" icon={<svg data-testid="i" />}>
        출석
      </Badge>,
    );
    const badge = screen.getByText('출석');
    expect(badge).toHaveAttribute('data-tone', 'success');
    expect(screen.getByTestId('i').parentElement).toHaveAttribute('aria-hidden', 'true');
  });

  it('태그 변형', () => {
    render(
      <>
        <Tag>원장</Tag>
        <Tag variant="brand">내 담당</Tag>
      </>,
    );
    expect(screen.getByText('원장')).toHaveAttribute('data-variant', 'neutral');
    expect(screen.getByText('내 담당')).toHaveAttribute('data-variant', 'brand');
  });

  it.each([
    [3, '3'],
    [99, '99'],
    [100, '99+'],
    [12345, '99+'],
  ])('CountBadge %d → %s', (count, text) => {
    const { container } = render(<CountBadge count={count} />);
    expect(container).toHaveTextContent(text);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'CountBadge %d는 그리지 않는다',
    (count) => {
      const { container } = render(<CountBadge count={count} />);
      expect(container).toBeEmptyDOMElement();
    },
  );

  it('NewDot: label이 있으면 이미지로 읽힌다', () => {
    const { rerender } = render(<NewDot label="새 알림 있음" />);
    expect(screen.getByRole('img', { name: '새 알림 있음' })).toBeInTheDocument();
    rerender(<NewDot />);
    expect(screen.queryByRole('img')).toBeNull();
  });
});

describe('Avatar', () => {
  it.each([
    ['김하늘', '김'],
    ['  minsoo ', 'M'],
    ['', ''],
    [null, ''],
    [undefined, ''],
    ['👨‍👩‍👧 가족', '👨‍👩‍👧'],
  ])('첫 글자 %s → %s', (name, initial) => {
    expect(avatarInitial(name)).toBe(initial);
  });

  it('기본은 장식, decorative=false면 이름을 읽는다', () => {
    const { rerender, container } = render(<Avatar name="김하늘" />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    rerender(<Avatar name="김하늘" decorative={false} size="md" />);
    expect(screen.getByRole('img', { name: '김하늘' })).toHaveAttribute('data-size', 'md');
  });

  it('사진을 불러오지 못하면 첫 글자로 바뀐다', () => {
    const { container } = render(<Avatar name="김하늘" src="/broken.png" />);
    const img = container.querySelector('img')!;
    fireEvent.error(img);
    expect(container.querySelector('img')).toBeNull();
    expect(container).toHaveTextContent('김');
  });
});
