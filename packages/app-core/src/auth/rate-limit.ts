/**
 * 요청 제한(429 `RATE_LIMITED`) 안내 문장 (01-auth 화면 7.2·2.5).
 * 문구 = [무엇이 막혔는지 첫 문장] + [언제 다시 할 수 있는지 둘째 문장]. 남은 시간은 응답을 받은 순간 한 번만 계산한다(카운트다운 없음).
 */

/** 첫 문장 종류 — 1-1에서 쓰는 것만. 비밀번호 확인·코드 입력·인증 메일은 해당 기능(1-4~1-6) 때 추가 */
export type RateLimitContext = 'login' | 'default';

const FIRST_SENTENCE: Record<RateLimitContext, string> = {
  /** AU-W1·AU-M1 */
  login: '로그인 시도가 많아 잠시 막혔어요.',
  /** 사용 중 재발급·그 밖(서버 기본 message와 같음) */
  default: '요청이 많아 잠시 막혔어요.',
};

const SOON = '잠시 후 다시 시도해 주세요.';

/** 로그인 429 배너의 다음 줄 (화면 4.1) */
export const LOGIN_RATE_LIMIT_HINT =
  '비밀번호가 기억나지 않으면 아이디·비밀번호 찾기를 이용해 주세요.';

/** 둘째 문장: 없음·60초 이하 → "잠시 후", 61초 이상 → "{올림(초/60)}분 뒤에" (900 → 15분, 61 → 2분) */
export function retryAfterSentence(retryAfterSeconds: number | null): string {
  if (
    retryAfterSeconds === null ||
    !Number.isFinite(retryAfterSeconds) ||
    retryAfterSeconds <= 60
  ) {
    return SOON;
  }
  return `${Math.ceil(retryAfterSeconds / 60)}분 뒤에 다시 시도해 주세요.`;
}

/** 첫 문장 + 둘째 문장 (예: "로그인 시도가 많아 잠시 막혔어요. 15분 뒤에 다시 시도해 주세요.") */
export function rateLimitMessage(
  context: RateLimitContext,
  retryAfterSeconds: number | null,
): string {
  return `${FIRST_SENTENCE[context]} ${retryAfterSentence(retryAfterSeconds)}`;
}

/** 2.5 요청 제한 화면(제목 "잠시 후 다시 시도해 주세요")의 설명 — 제목과 같아지면 "요청이 많아 잠시 막혔어요."만 */
export function rateLimitScreenDescription(retryAfterSeconds: number | null): string {
  const second = retryAfterSentence(retryAfterSeconds);
  return second === SOON ? FIRST_SENTENCE.default : second;
}
