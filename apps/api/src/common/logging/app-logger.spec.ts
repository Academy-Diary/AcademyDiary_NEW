import { DrizzleQueryError } from 'drizzle-orm';

import { createRequestContext, runWithRequestContext } from '../request-context/request-context.js';
import { AppLogger, resolveLogFormat } from './app-logger.js';

function capture(run: () => void): string {
  const chunks: string[] = [];
  const out = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => (chunks.push(String(chunk)), true));
  const err = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => (chunks.push(String(chunk)), true));
  try {
    run();
  } finally {
    out.mockRestore();
    err.mockRestore();
  }
  return chunks.join('');
}

describe('AppLogger', () => {
  it('resolveLogFormat: json만 JSON', () => {
    expect(resolveLogFormat('json')).toBe('json');
    expect(resolveLogFormat(' json ')).toBe('json');
    expect(resolveLogFormat(undefined)).toBe('text');
    expect(resolveLogFormat('')).toBe('text');
    expect(resolveLogFormat('JSON')).toBe('text');
  });

  it('JSON 형식: 요청 안이면 params.requestId가 붙고 한 줄', () => {
    const logger = new AppLogger('json');
    const context = createRequestContext();
    const text = capture(() => runWithRequestContext(context, () => logger.log('메시지', { a: 1 }, 'Ctx')));
    const lines = text.trim().split('\n');
    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]!) as Record<string, any>;
    expect(parsed).toMatchObject({ level: 'log', message: '메시지', context: 'Ctx', params: { requestId: context.requestId, a: 1 } });
  });

  it('요청 밖이면 requestId 없음, error도 params로', () => {
    const logger = new AppLogger('json');
    const parsed = JSON.parse(capture(() => logger.error('실패', { code: 'X' }, 'Ctx')).trim()) as Record<string, any>;
    expect(parsed).toMatchObject({ level: 'error', params: { code: 'X' } });
    expect(parsed.params.requestId).toBeUndefined();
  });

  it('text 형식도 요청 ID를 한 줄에 포함', () => {
    const logger = new AppLogger('text');
    const context = createRequestContext();
    const text = capture(() => runWithRequestContext(context, () => logger.log('메시지', 'Ctx')));
    expect(text.trim().split('\n')).toHaveLength(1);
    expect(text).toContain(context.requestId);
  });

  it('Error를 직접 받으면(Nest 내부 logger.error(err)) 원문 대신 요약 — SQL·params·메시지 없음 (QA B3-2)', () => {
    const logger = new AppLogger('json');
    const cause = Object.assign(new Error("Duplicate entry 'kim@example.com' for key 'uq'"), { errno: 1062, code: 'ER_DUP_ENTRY', sqlState: '23000' });
    const error = new DrizzleQueryError('insert into user (email) values (?)', ['kim@example.com'], cause);
    const text = capture(() => logger.error(error));
    const parsed = JSON.parse(text.trim()) as Record<string, any>;
    expect(parsed.message).toBe('처리되지 않은 오류 (DrizzleQueryError)');
    expect(parsed.params.error).toEqual({ name: 'DrizzleQueryError', db: { name: 'Error', errno: 1062, code: 'ER_DUP_ENTRY', sqlState: '23000' } });
    for (const banned of ['kim@example.com', 'insert', 'params:', 'Duplicate']) {
      expect(text).not.toContain(banned);
    }
  });

  it('text 형식도 같고, params 안의 Error·스택 문자열 인자도 정리된다', () => {
    const logger = new AppLogger('text');
    const secret = new Error('secret-010-1234-5678');
    const text = capture(() => {
      logger.error(secret);
      logger.warn('경고', { error: secret }, 'Ctx');
      logger.error('실패', `Error: secret-010-1234-5678\n    at fn (file.js:1:2)`, 'Ctx');
    });
    expect(text).not.toContain('secret-010-1234-5678');
    expect(text).toContain('at fn (file.js:1:2)');
  });
});
