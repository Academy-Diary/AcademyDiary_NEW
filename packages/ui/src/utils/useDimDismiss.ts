import { useRef, type SyntheticEvent } from 'react';

/**
 * 딤(오버레이 바탕) 클릭으로 닫기 — Dialog·Drawer 공용 (U1 QA 설계 이슈 결정안 1.2·1.3).
 * React Aria `isDismissable`은 숨은 닫기 버튼("무시")을 함께 넣으므로 끄고 여기서 직접 처리한다.
 * 누른 곳과 뗀 곳이 **모두 딤**일 때만 닫는다(대화상자 안에서 글자를 끌어 선택하다 딤에서 떼면 닫지 않음).
 * 돌려준 속성을 `ModalOverlay`에 그대로 넘긴다. Esc 닫기는 React Aria 기본(isKeyboardDismissDisabled=false).
 */
export function useDimDismiss(onDismiss: () => void) {
  const pressedOnDim = useRef(false);
  const isDim = (event: SyntheticEvent) => event.target === event.currentTarget;
  return {
    onPointerDown: (event: SyntheticEvent) => {
      pressedOnDim.current = isDim(event);
    },
    onPointerUp: (event: SyntheticEvent) => {
      if (!isDim(event)) pressedOnDim.current = false;
    },
    // 닫기는 click에서 — pointerup에서 닫으면 뒤이은 click이 아래 화면에 떨어질 수 있다
    onClick: (event: SyntheticEvent) => {
      if (pressedOnDim.current && isDim(event)) onDismiss();
      pressedOnDim.current = false;
    },
  };
}
