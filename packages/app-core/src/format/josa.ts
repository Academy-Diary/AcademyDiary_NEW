/**
 * 받침에 따른 조사 (01-auth 화면 4.3 🔧·10.3 F-5) — "{학원명}은(는)·을(를)·(으)로" 자리.
 * 마지막 글자(앞뒤 공백 제외)의 받침으로 고르고, 한글이 아니면(영문·숫자·기호·빈 값) 두 형태를 함께 쓴다.
 */

/** 받침 종류: 없음 / ㄹ / 그 밖 받침 / 한글 아님(판단 불가) */
type Final = 'none' | 'rieul' | 'other' | 'unknown';

const HANGUL_FIRST = 0xac00;
const HANGUL_LAST = 0xd7a3;
/** 종성 표에서 ㄹ의 위치 */
const JONG_RIEUL = 8;

function finalOf(word: string): Final {
  const last = Array.from(word.trim()).at(-1);
  if (last === undefined) return 'unknown';
  const code = last.codePointAt(0) ?? 0;
  if (code < HANGUL_FIRST || code > HANGUL_LAST) return 'unknown';
  const jong = (code - HANGUL_FIRST) % 28;
  if (jong === 0) return 'none';
  return jong === JONG_RIEUL ? 'rieul' : 'other';
}

/** 은/는 — "다온수학학원은", "한빛아카데미는" */
export function withTopicParticle(word: string): string {
  const f = finalOf(word);
  return `${word}${f === 'unknown' ? '은(는)' : f === 'none' ? '는' : '은'}`;
}

/** 을/를 — "다온수학학원을", "한빛아카데미를" */
export function withObjectParticle(word: string): string {
  const f = finalOf(word);
  return `${word}${f === 'unknown' ? '을(를)' : f === 'none' ? '를' : '을'}`;
}

/** (으)로 — 받침 없음·ㄹ 받침은 "로", 그 밖 받침은 "으로" ("한빛아카데미로", "별빛교실로", "다온수학학원으로") */
export function withDirectionParticle(word: string): string {
  const f = finalOf(word);
  return `${word}${f === 'unknown' ? '(으)로' : f === 'other' ? '으로' : '로'}`;
}
