import type { ReactNode, Ref } from 'react';
import {
  FieldError,
  Group,
  Input,
  Label,
  Text,
  TextField as AriaTextField,
  type InputProps as AriaInputProps,
  type TextFieldProps as AriaTextFieldProps,
} from 'react-aria-components';
import { TriangleExclamationPoint } from 'lucide-react';
import { cx } from '../../utils/cx.ts';
import styles from './TextField.module.css';

export interface TextFieldProps extends Omit<
  AriaTextFieldProps,
  | 'children'
  | 'className'
  | 'style'
  | 'render'
  | 'type'
  | 'isInvalid'
  | 'validate'
  | 'validationBehavior'
> {
  /** 라벨 — 항상 칸 위에 보인다(7.2). placeholder가 라벨을 대신하지 않는다 */
  label: string;
  /** 도움말 (칸 아래). 에러 문구가 있으면 그 자리를 에러 문구가 대신한다 */
  description?: ReactNode;
  /**
   * 에러 문구. 있으면 에러 상태: 테두리 danger 2px + 칸 아래 ⚠ 문구 + `aria-invalid`·`aria-describedby`(7.2).
   * 검증 시점(제출·blur·다시 입력)은 폼(화면)이 정한다.
   */
  errorMessage?: string;
  /** 예시만 (예: "예: 010-1234-5678") */
  placeholder?: string;
  autoCapitalize?: 'off' | 'none' | 'on' | 'sentences' | 'words' | 'characters';
  /** 입력 칸 요소 — 첫 에러 칸·로그인 실패 시 비밀번호 칸으로 포커스를 옮길 때 */
  ref?: Ref<HTMLInputElement>;
  className?: string;
}

/** TextField·PasswordField 공용 틀 (index에서 내보내지 않음) */
interface FieldBaseProps extends TextFieldProps {
  type: 'text' | 'password';
  slotName: string;
  /** 칸 안 오른쪽 (비밀번호 보기 버튼) */
  trailing?: ReactNode;
  /** 도움말·에러 아래 (Caps Lock 안내) */
  after?: ReactNode;
  inputProps?: Pick<
    AriaInputProps,
    'onKeyDown' | 'onKeyUp' | 'onBlur' | 'autoCorrect' | 'spellCheck' | 'autoCapitalize'
  >;
}

export function FieldBase({
  label,
  description,
  errorMessage,
  placeholder,
  autoCapitalize,
  ref,
  className,
  type,
  slotName,
  trailing,
  after,
  inputProps,
  ...rest
}: FieldBaseProps) {
  const isInvalid = Boolean(errorMessage);
  return (
    <AriaTextField
      {...rest}
      type={type}
      isInvalid={isInvalid}
      // 검증은 폼이 하고 결과만 받는다. 'native'면 브라우저 검증 말풍선·제출 차단이 끼어든다
      validationBehavior="aria"
      data-slot={slotName}
      className={cx(styles.field, className)}
    >
      <Label className={styles.label}>{label}</Label>
      <Group className={styles.control}>
        <Input
          ref={ref}
          placeholder={placeholder}
          autoCapitalize={autoCapitalize}
          {...inputProps}
          className={styles.input}
        />
        {trailing}
      </Group>
      {isInvalid ? (
        <FieldError className={cx(styles.message, styles.error)}>
          <TriangleExclamationPoint aria-hidden="true" className={styles.messageIcon} />
          <span>{errorMessage}</span>
        </FieldError>
      ) : description ? (
        <Text slot="description" className={styles.message}>
          {description}
        </Text>
      ) : null}
      {after}
    </AriaTextField>
  );
}

/**
 * 텍스트 입력 칸 (design-system 7.2). 라벨(위) → 칸 → 도움말 또는 에러 문구.
 * 라벨 연결·`aria-invalid`·`aria-describedby`는 React Aria TextField가 처리한다.
 */
export function TextField(props: TextFieldProps) {
  return <FieldBase {...props} type="text" slotName="text-field" />;
}
