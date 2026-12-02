/**
 * 오류 원인 체인 순회 — 로그 요약·DB 오류 분류가 함께 쓴다.
 * - `cause`와 `AggregateError.errors`(예: Node 24 `autoSelectFamily`로 여러 주소에 접속하다 모두 실패한 경우)를 함께 따라간다.
 * - 바깥부터 너비 우선, 깊이 최대 5단계·항목 최대 32개, 순환은 건너뛴다(로그 요약이 입력 크기에 비례해 커지지 않도록).
 */

const MAX_CAUSE_DEPTH = 5;
const MAX_CHAIN_ITEMS = 32;

function childrenOf(value: unknown): unknown[] {
  if (typeof value !== 'object' || value === null) {
    return [];
  }
  const children: unknown[] = [];
  const { errors, cause } = value as { errors?: unknown; cause?: unknown };
  if (Array.isArray(errors)) {
    children.push(...errors.slice(0, MAX_CHAIN_ITEMS));
  }
  if (cause !== undefined && cause !== null) {
    children.push(cause);
  }
  return children;
}

/** 원인 체인을 바깥부터 차례로 (순환·깊이·개수 제한) */
export function* causeChain(error: unknown): Generator<unknown> {
  if (error === undefined || error === null) {
    return;
  }
  const seen = new Set<unknown>([error]);
  let level: unknown[] = [error];
  let yielded = 0;
  for (let depth = 0; depth <= MAX_CAUSE_DEPTH && level.length > 0; depth++) {
    const next: unknown[] = [];
    for (const item of level) {
      if (yielded >= MAX_CHAIN_ITEMS) {
        return;
      }
      yield item;
      yielded++;
      for (const child of childrenOf(item)) {
        if (!seen.has(child)) {
          seen.add(child);
          next.push(child);
        }
      }
    }
    level = next;
  }
}
