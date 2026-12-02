/**
 * 탭 사이 재발급 직렬화 (00-common 7.4-5): Web Locks API(`navigator.locks`)가 있으면 그 안에서 실행한다.
 * 없으면(일부 웹뷰 🔎 — C 단계 실기기 확인) 탭 안 단일화만 한다. 셸은 웹뷰 1개라 없어도 문제 없다.
 */
export interface LockRunner {
  run<T>(name: string, task: () => Promise<T>): Promise<T>;
}

interface LockManagerLike {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
}

function browserLocks(): LockManagerLike | null {
  const nav = (globalThis as { navigator?: { locks?: LockManagerLike } }).navigator;
  return nav?.locks && typeof nav.locks.request === 'function' ? nav.locks : null;
}

/** `navigator.locks`가 있으면 사용, 없으면 바로 실행 */
export function createLockRunner(locks: LockManagerLike | null = browserLocks()): LockRunner {
  return {
    run(name, task) {
      return locks ? locks.request(name, task) : task();
    },
  };
}

/** 탭 사이 직렬화를 하지 않는 실행기 (테스트용) */
export const noLockRunner: LockRunner = { run: (_name, task) => task() };
