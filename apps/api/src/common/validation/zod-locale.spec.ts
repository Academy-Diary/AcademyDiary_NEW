import { z } from 'zod';

import { issuesToFieldErrors } from './issue-to-field-error.js';
import { configureZodLocale } from './zod-locale.js';

describe('Zod 기본 문구 한국어 (사용자 결정 2026-12-02)', () => {
  beforeAll(() => configureZodLocale());
  afterAll(() => z.config(z.locales.en())); // 다른 spec에 영향 없게 되돌림

  it('문구를 지정하지 않은 스키마의 기본 메시지가 한국어이고 입력값을 담지 않는다', async () => {
    const schema = z.object({
      name: z.string(),
      age: z.number().min(1),
      email: z.email(),
      role: z.enum(['CHIEF', 'TEACHER']),
      tags: z.array(z.string()).max(1),
    });
    const input = { name: 12345, age: -77, email: 'secret-mail', role: 'secret-role', tags: ['x-secret', 'y-secret'] };
    const result = await schema['~standard'].validate(input);
    const errors = await issuesToFieldErrors(result.issues!, { schema, input });
    expect(errors).toHaveLength(5);
    for (const error of errors) {
      expect(error.message).toMatch(/[가-힣]/);
      for (const value of ['12345', '-77', 'secret']) {
        expect(error.message).not.toContain(value);
      }
    }
  });
});
