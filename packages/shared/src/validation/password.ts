/**
 * 비밀번호 형식 (01-auth 7장, ☑️Q9) — 값을 **정할 때**(가입 1-3~1-5, 변경·재설정 1-6) 쓰는 규칙. 로그인은 이 규칙을 검사하지 않는다.
 * 8~64자, 영문 1자 이상 + 숫자 1자 이상, ASCII 출력 문자(`!`~`~`)만 — 공백·한글·전각 문자 거부. trim 안 함.
 * 길이·조합·ASCII 위반 모두 같은 문구 한 문장(사용자 결정 2026-12-03, designer 01-auth 7.3).
 * "비밀번호 = 아이디" 거부는 서버 업무 검사(1-6)라 여기 없다.
 */
import { z } from 'zod';

export const PASSWORD_PATTERN = /^(?=[\x21-\x7E]*[A-Za-z])(?=[\x21-\x7E]*[0-9])[\x21-\x7E]{8,64}$/;

/** 칸 아래 도움말(항상 표시) */
export const PASSWORD_HELP_TEXT = '영문과 숫자를 섞어 8~64자';
/** 형식 오류(스키마 `error`) */
export const PASSWORD_FORMAT_MESSAGE = '비밀번호는 영문과 숫자를 섞어 8~64자로 입력해 주세요. 띄어쓰기는 쓸 수 없어요.';

export const passwordSchema = z
  .string({ error: PASSWORD_FORMAT_MESSAGE })
  .regex(PASSWORD_PATTERN, { error: PASSWORD_FORMAT_MESSAGE });
