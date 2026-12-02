import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button as AriaButton } from 'react-aria-components';
import styles from './Toast.module.css';

/** 자동으로 사라지는 시간 (design-system 7.12): 4초, 동작 버튼이 있으면 6초 */
export const TOAST_DURATION_MS = 4000;
export const TOAST_DURATION_WITH_ACTION_MS = 6000;

export interface ToastOptions {
  /** 성공 피드백 문구 (최대 2줄, 예: "저장했어요") */
  message: string;
  /**
   * default: 성공 피드백(neutral-800 배경).
   * danger: 표시할 자리가 없는 배경 작업의 가벼운 실패만 (7.12 예외 — "다시 시도" 동작과 함께)
   */
  tone?: 'default' | 'danger';
  /** 동작 1개 (예: "되돌리기", "다시 시도"). 누르면 실행 후 토스트를 닫는다 */
  action?: { label: string; onAction: () => void };
}

interface ActiveToast extends ToastOptions {
  id: number;
}

interface ToastApi {
  /** 토스트를 띄운다. 동시에 1개만 — 새 토스트가 이전 것을 대체한다 */
  show: (options: ToastOptions) => void;
  dismiss: () => void;
}

const ToastContext = createContext<ToastApi | null>(null);

/** 토스트를 쓰는 화면에서 호출. ToastProvider 안에서만 쓸 수 있다 */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast는 ToastProvider 안에서만 쓸 수 있어요');
  return api;
}

/**
 * 토스트 제공자 + 표시 영역 (design-system 7.12, 직접 구현 — frontend-stack Q7).
 * 표시 영역은 항상 그려 두는 role="status" 라이브 영역이라 새 문구가 스크린리더에 읽힌다.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const nextId = useRef(0);

  const show = useCallback((options: ToastOptions) => {
    nextId.current += 1;
    setToast({ ...options, id: nextId.current });
  }, []);
  const dismiss = useCallback(() => setToast(null), []);
  // 지정한 토스트만 닫는다 — 그 사이 새 토스트가 떴으면 새 것은 두고 넘어간다
  const close = useCallback((id: number) => {
    setToast((current) => (current?.id === id ? null : current));
  }, []);
  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        data-slot="toast-region"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={styles.region}
      >
        {toast ? <ToastItem key={toast.id} toast={toast} onClose={close} /> : null}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onClose }: { toast: ActiveToast; onClose: (id: number) => void }) {
  const duration = toast.action ? TOAST_DURATION_WITH_ACTION_MS : TOAST_DURATION_MS;
  const remaining = useRef(duration);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // 마우스 올림·키보드 포커스 중 하나라도 있으면 멈춘다
  const holds = useRef({ hover: false, focus: false });

  const start = useCallback(() => {
    clearTimeout(timer.current);
    startedAt.current = Date.now();
    timer.current = setTimeout(() => onClose(toast.id), remaining.current);
  }, [onClose, toast.id]);

  const pause = useCallback(() => {
    if (timer.current === undefined) return;
    clearTimeout(timer.current);
    timer.current = undefined;
    remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current));
  }, []);

  const setHold = useCallback(
    (kind: 'hover' | 'focus', value: boolean) => {
      holds.current[kind] = value;
      if (holds.current.hover || holds.current.focus) pause();
      else if (timer.current === undefined) start();
    },
    [pause, start],
  );

  useEffect(() => {
    start();
    return () => clearTimeout(timer.current);
  }, [start]);

  return (
    <div
      data-slot="toast"
      data-tone={toast.tone ?? 'default'}
      className={styles.toast}
      onMouseEnter={() => setHold('hover', true)}
      onMouseLeave={() => setHold('hover', false)}
      onFocus={() => setHold('focus', true)}
      onBlur={() => setHold('focus', false)}
    >
      <span className={styles.message}>{toast.message}</span>
      {toast.action ? (
        <AriaButton
          className={styles.action}
          onPress={() => {
            // 먼저 이 토스트를 닫고 동작을 실행한다 → 동작이 새 토스트를 띄워도 지워지지 않고,
            // 동작이 예외를 던져도 토스트는 닫힌다
            onClose(toast.id);
            toast.action?.onAction();
          }}
        >
          {toast.action.label}
        </AriaButton>
      ) : null}
    </div>
  );
}
