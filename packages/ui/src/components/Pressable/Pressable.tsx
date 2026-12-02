import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components';

export type PressableProps = AriaButtonProps;

/**
 * 모양 없는 누름 버튼 — 메뉴·팝오버 트리거처럼 Button(7.1) 변형에 맞지 않는 자리 전용
 * (웹 사이드 상단 학원 전환 버튼, 내 계정 버튼 등). 모양은 쓰는 쪽 CSS가 정하고,
 * 키보드·터치·포커스(data-focus-visible 등)는 React Aria가 처리한다. 앱이 react-aria-components를 직접 의존하지 않게 한다.
 */
export function Pressable(props: PressableProps) {
  return <AriaButton data-slot="pressable" {...props} />;
}
