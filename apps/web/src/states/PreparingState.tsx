import { StateScreen, Tag } from '@academy/ui';
import { Construction } from 'lucide-react';

/**
 * L-D1 준비 중 자리 화면 — **개발 전용** (00-layout 4장). 아직 구현하지 않은 기능 자리.
 * 아이콘 64 원(neutral) + "개발용" 태그 + 제목 + 설명, 버튼 없음. 패널 안에서는 작게(compact).
 */
export function PreparingState({
  name,
  phase,
  size = 'page',
  headingLevel = 2,
}: {
  name: string;
  phase: string;
  size?: 'page' | 'compact';
  headingLevel?: 1 | 2 | 3;
}) {
  return (
    <StateScreen
      icon={<Construction />}
      tone="neutral"
      size={size}
      headingLevel={headingLevel}
      eyebrow={<Tag>개발용</Tag>}
      title="이 화면은 준비 중이에요"
      description={`${name} 화면은 ${phase}에서 만들 예정이에요.`}
    />
  );
}
