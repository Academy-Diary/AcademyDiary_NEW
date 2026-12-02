/**
 * Zod 기본 오류 문구를 한국어로 (사용자 결정 2026-12-02).
 * - 스키마가 문구(`error`)를 지정하지 않은 issue의 `message`가 `fieldErrors[].message`로 나가므로 한국어로 맞춘다.
 * - Zod 4.6.7 `ko` 로캘은 타입 이름·한계값·정규식 패턴만 쓰고 입력값은 넣지 않는다(예외: `unrecognized_keys`는 키 이름 —
 *   요청 스키마는 strip이 기본이라 해당 없음, strictObject 규칙은 B5 conventions).
 * - `z.config()`는 전역 설정이라 shared에서 호출하지 않는다(00-common 11.2) — api의 `configureApp()`이 부른다(main·e2e 공통 경로).
 */
import { z } from 'zod';

export function configureZodLocale(): void {
  z.config(z.locales.ko());
}
