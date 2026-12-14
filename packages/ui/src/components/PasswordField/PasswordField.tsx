import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { Button as AriaButton } from 'react-aria-components';
import { TriangleExclamationPoint } from 'lucide-react';
import { cx } from '../../utils/cx.ts';
import { FieldBase, type TextFieldProps } from '../TextField/TextField.tsx';
import fieldStyles from '../TextField/TextField.module.css';
import styles from './PasswordField.module.css';

// 대문자·자동 고침·맞춤법 검사는 이 컴포넌트가 항상 끈다
export interface PasswordFieldProps extends Omit<
  TextFieldProps,
  'autoCapitalize' | 'autoCorrect' | 'spellCheck'
> {
  /** 포커스 중 Caps Lock이 켜지면 칸 아래 안내(polite). 웹 로그인만 — 모바일은 쓰지 않음(01-auth 4.1·5.1) */
  capsLockHint?: boolean;
}

/**
 * 비밀번호 칸 (design-system 7.2, 01-auth 4.1·11장, U1 결정안 3장). "보기"/"숨기기" 버튼 이름은 "{라벨} 보기/숨기기"로
 * 글자와 함께 바뀌고(WCAG 2.5.3) `aria-pressed`는 없다. 누른 직후 숨은 polite 영역이 결과를 읽고, 포커스는 버튼에 남는다.
 * 보일 때 모바일 키보드가 값을 바꾸지 않게 autocapitalize·autocorrect·spellcheck를 끈다.
 * 폼을 제출할 때·뒤로가기로 페이지가 복원될 때는 숨김으로 되돌리고 알리지 않는다(QA 설계 이슈 결정안 2장).
 */
export function PasswordField({
  capsLockHint = false,
  id,
  isDisabled,
  label,
  ref,
  ...rest
}: PasswordFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [isVisible, setVisible] = useState(false);
  // 누른 결과 알림 — 이름만 바뀌면 바로 읽지 않는 스크린리더가 있다(VoiceOver)
  const [visibilityNotice, setVisibilityNotice] = useState('');
  const [capsLockOn, setCapsLockOn] = useState(false);
  // 칸 요소 — 화면이 준 ref(포커스 이동용)와 함께 쓴다
  const inputRef = useRef<HTMLInputElement | null>(null);
  const setInputRef = useCallback(
    (node: HTMLInputElement | null) => {
      inputRef.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );

  // 제출할 때마다(결과·화면 검증과 상관없이)와 뒤로가기 복원(pageshow persisted) 때 숨김으로, 알림은 비운다.
  // 문서 캡처 단계에서 듣고 제출된 폼이 지금 칸의 폼(input.form)인지 그때 확인한다 — 화면의 React 핸들러보다
  // 먼저 돌고 flushSync로 그 자리에서 type="password"로 바꾼다(요청 전에 숨겨져 있어야 자동 완성 기록에 안 남음).
  useEffect(() => {
    const doc = inputRef.current?.ownerDocument;
    if (!doc) return;
    const hide = () =>
      flushSync(() => {
        setVisible(false);
        setVisibilityNotice('');
      });
    const onSubmit = (event: Event) => {
      if (event.target === inputRef.current?.form) hide();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) hide();
    };
    doc.addEventListener('submit', onSubmit, true);
    doc.defaultView?.addEventListener('pageshow', onPageShow);
    return () => {
      doc.removeEventListener('submit', onSubmit, true);
      doc.defaultView?.removeEventListener('pageshow', onPageShow);
    };
  }, []);

  // 키를 누르고 뗄 때마다 다시 읽는다 (Caps Lock 키 자체, Tab으로 들어온 뒤의 keyup 포함)
  const readCapsLock = (event: KeyboardEvent) => {
    if (capsLockHint) setCapsLockOn(event.getModifierState('CapsLock'));
  };

  return (
    <FieldBase
      {...rest}
      label={label}
      id={inputId}
      ref={setInputRef}
      isDisabled={isDisabled}
      type={isVisible ? 'text' : 'password'}
      slotName="password-field"
      inputProps={{
        onKeyDown: readCapsLock,
        onKeyUp: readCapsLock,
        onBlur: () => setCapsLockOn(false),
        autoCapitalize: 'none',
        autoCorrect: 'off',
        spellCheck: false,
      }}
      trailing={
        <>
          {/* 읽는 순서 칸 → 알림 → 버튼. 늘 두고 내용만 바꾼다 (QA B-14) */}
          <span aria-live="polite" className="u-visually-hidden">
            {visibilityNotice}
          </span>
          <AriaButton
            isDisabled={isDisabled}
            aria-label={`${label} ${isVisible ? '숨기기' : '보기'}`}
            aria-controls={inputId}
            onPress={() => {
              setVisible(!isVisible);
              setVisibilityNotice(isVisible ? '비밀번호가 숨겨졌어요' : '비밀번호가 보여요');
            }}
            className={styles.toggle}
          >
            {/* 두 글자를 겹쳐 넓은 쪽 폭으로 고정한다 — 눌러도 버튼 폭이 변하지 않게 */}
            <span className={styles.toggleLabels} aria-hidden="true">
              <span className={styles.toggleLabel} data-active={!isVisible || undefined}>
                보기
              </span>
              <span className={styles.toggleLabel} data-active={isVisible || undefined}>
                숨기기
              </span>
            </span>
          </AriaButton>
        </>
      }
      after={
        capsLockHint ? (
          // 라이브 영역은 늘 두고 내용만 채운다 (새로 마운트한 라이브 영역은 놓칠 수 있음 — QA B-14)
          <div aria-live="polite" data-slot="caps-lock-hint" className={fieldStyles.messageSlot}>
            {capsLockOn ? (
              <p className={cx(fieldStyles.message, styles.capsLock)}>
                <TriangleExclamationPoint aria-hidden="true" className={fieldStyles.messageIcon} />
                <span>Caps Lock이 켜져 있어요</span>
              </p>
            ) : null}
          </div>
        ) : null
      }
    />
  );
}
