/**
 * 받침에 따른 조사 (화면 문구의 {학원명}을(를)·은(는) — 00-layout 4장 L-S5d·L-S6c).
 * 마지막 글자가 한글이 아니면(영문·숫자 등) 두 형태를 함께 쓴다.
 */
function finalConsonant(word: string): boolean | null {
  const last = word.trim().at(-1);
  if (!last) return null;
  const code = last.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return null;
  return (code - 0xac00) % 28 !== 0;
}

export function withObjectParticle(word: string): string {
  const has = finalConsonant(word);
  return `${word}${has === null ? '을(를)' : has ? '을' : '를'}`;
}

export function withTopicParticle(word: string): string {
  const has = finalConsonant(word);
  return `${word}${has === null ? '은(는)' : has ? '은' : '는'}`;
}
