import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { inspect } from 'node:util';

import {
  assertDatabaseUrlFormat,
  DB_CONFIG_MISSING,
  isMissingDatabaseConfigError,
  LOCAL_ENV_FILES,
  loadLocalEnv,
  MissingDatabaseConfigError,
  resolveDatabaseUrl,
} from './env.js';

// loadLocalEnv가 실제 .env 파일 유무에 따라 결과가 달라지지 않도록 existsSync를 제어한다 (agy 4)
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return { ...actual, existsSync: vi.fn(actual.existsSync) };
});

/** 던진 오류를 돌려준다 (던지지 않으면 undefined) */
function thrownByFn(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('resolveDatabaseUrl', () => {
  it('DATABASE_URL이 있으면 그것을 쓴다', () => {
    expect(resolveDatabaseUrl({ DATABASE_URL: 'mysql://a:b@h:1/x', MARIADB_USER: 'u', DB_NAME: 'y' })).toBe(
      'mysql://a:b@h:1/x',
    );
  });

  it('없으면 MARIADB_* + DB_NAME으로 만들고 사용자·비밀번호를 URL 인코딩한다', () => {
    expect(
      resolveDatabaseUrl({
        MARIADB_USER: 'ac@demy',
        MARIADB_PASSWORD: 'p@ss/w',
        MARIADB_HOST: 'db.local',
        MARIADB_PORT: '3307',
        DB_NAME: 'academy_test',
      }),
    ).toBe('mysql://ac%40demy:p%40ss%2Fw@db.local:3307/academy_test');
  });

  it('호스트·포트·DB 이름 기본값은 127.0.0.1 / 3306 / academy_dev', () => {
    expect(resolveDatabaseUrl({ MARIADB_USER: 'academy', MARIADB_PASSWORD: 'pw' })).toBe(
      'mysql://academy:pw@127.0.0.1:3306/academy_dev',
    );
  });

  it('빈 문자열은 미설정으로 취급한다', () => {
    expect(
      resolveDatabaseUrl({
        DATABASE_URL: '',
        MARIADB_USER: 'academy',
        MARIADB_PASSWORD: '',
        MARIADB_HOST: '',
        MARIADB_PORT: ' ',
        DB_NAME: '',
      }),
    ).toBe('mysql://academy:@127.0.0.1:3306/academy_dev');
  });

  it('IPv6 호스트는 대괄호로 감싼다', () => {
    const url = resolveDatabaseUrl({ MARIADB_USER: 'a', MARIADB_HOST: '::1' });
    expect(url).toBe('mysql://a:@[::1]:3306/academy_dev');
    expect(new URL(url).hostname).toBe('[::1]');
  });

  it.each(['academy_test', 'academy_dev', 'Academy2_x'])('DB_NAME이 영문자·숫자·밑줄이면 통과한다 (%s)', (name) => {
    expect(resolveDatabaseUrl({ MARIADB_USER: 'a', DB_NAME: name })).toBe(`mysql://a:@127.0.0.1:3306/${name}`);
  });

  it.each(['academy#x', 'academy?ssl=true', 'academy/other', 'academy test', 'academy-dev', 'académie'])(
    'DB_NAME에 허용하지 않는 문자가 있으면 오류 (%s)',
    (name) => {
      expect(() => resolveDatabaseUrl({ MARIADB_USER: 'a', DB_NAME: name })).toThrow(
        'DB_NAME은 영문자·숫자·밑줄(_)만 사용할 수 있습니다',
      );
    },
  );

  it('DATABASE_URL을 쓸 때는 DB_NAME을 검사하지 않는다', () => {
    expect(resolveDatabaseUrl({ DATABASE_URL: 'mysql://a:b@h:1/x', DB_NAME: 'bad#name' })).toBe('mysql://a:b@h:1/x');
  });

  it.each(['0', '65536', '33o7', 'abc', '3307 ', '-1', '1.5', '03307', '1e3'])(
    'MARIADB_PORT가 1~65535 정수가 아니면 값 없는 오류 (%s)',
    (port) => {
      const error = thrownByFn(() =>
        resolveDatabaseUrl({ MARIADB_USER: 'academy', MARIADB_PASSWORD: 'SECRETPW123', MARIADB_PORT: port }),
      );
      // '3307 '은 trim 후 통과해야 한다
      if (port === '3307 ') {
        expect(error).toBeUndefined();
        return;
      }
      expect((error as Error).message).toContain('MARIADB_PORT');
      expect(inspect(error, { showHidden: true, depth: 10 })).not.toContain('SECRETPW123');
    },
  );

  it.each(['1', '3306', '65535'])('MARIADB_PORT 경계값 통과 (%s)', (port) => {
    expect(resolveDatabaseUrl({ MARIADB_USER: 'a', MARIADB_PORT: port })).toBe(`mysql://a:@127.0.0.1:${port}/academy_dev`);
  });

  it.each([
    'mysql://academy:SECRETPW123@127.0.0.1:notaport/academy_test',
    'mysql://academy:SECRETPW123@127.0.0.1:0/academy_test',
    'mysql://academy:SECRETPW123@127.0.0.1:3307/academy_test?multipleStatements=true',
    'mysql://academy:SECRETPW123@127.0.0.1:3307/academy_test#x',
    'mysql://academy:pa#SECRETPW123@127.0.0.1:3307/academy_test',
    'mariadb://academy:SECRETPW123@127.0.0.1:3307/academy_test',
    'mysql://academy:SECRETPW123@/academy_test',
    'SECRETPW123',
  ])('DATABASE_URL 형식이 잘못되면 URL을 담지 않은 오류 (%s)', (url) => {
    const error = thrownByFn(() => resolveDatabaseUrl({ DATABASE_URL: url }));
    expect(error).toBeInstanceOf(Error);
    expect(isMissingDatabaseConfigError(error)).toBe(false); // drizzle.config.ts가 삼키지 않는다
    expect((error as Error).message).toContain('DB 접속 URL 형식이 올바르지 않습니다');
    const text = inspect(error, { showHidden: true, depth: 10 });
    expect(text).not.toContain('SECRETPW123');
    expect(text).not.toContain('127.0.0.1');
    expect((error as { cause?: unknown }).cause).toBeUndefined();
  });

  it('MARIADB_HOST에 URL에 쓸 수 없는 문자가 있으면 값 없는 오류', () => {
    const error = thrownByFn(() =>
      resolveDatabaseUrl({ MARIADB_USER: 'a', MARIADB_PASSWORD: 'SECRETPW123', MARIADB_HOST: 'db host' }),
    );
    expect((error as Error).message).toContain('DB 접속 URL 형식이 올바르지 않습니다');
    expect(inspect(error, { showHidden: true, depth: 10 })).not.toContain('SECRETPW123');
  });

  it('assertDatabaseUrlFormat: 정상 URL은 통과한다 (포트 생략·IPv6 포함)', () => {
    for (const url of ['mysql://a:b@127.0.0.1:3307/x', 'mysql://a@localhost/x', 'mysql://a:@[::1]:3306/x_test']) {
      expect(() => assertDatabaseUrlFormat(url)).not.toThrow();
    }
  });

  it('DATABASE_URL도 MARIADB_USER도 없으면 오류', () => {
    expect(() => resolveDatabaseUrl({})).toThrow('DATABASE_URL');
    expect(() => resolveDatabaseUrl({ DATABASE_URL: '', MARIADB_USER: '' })).toThrow('DATABASE_URL');
  });
});

/** 던진 오류를 돌려준다 (던지지 않으면 테스트 실패) */
function thrownBy(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('예외가 발생하지 않았습니다');
}

describe('MissingDatabaseConfigError (M1 — drizzle.config.ts가 접속 정보 없음만 무시하도록)', () => {
  it.each([{}, { DATABASE_URL: '', MARIADB_USER: '' }, { DATABASE_URL: ' ', MARIADB_USER: ' ', DB_NAME: 'x' }])(
    '접속 정보가 없으면 MissingDatabaseConfigError (code DB_CONFIG_MISSING) — %o',
    (env) => {
      const error = thrownBy(() => resolveDatabaseUrl(env));
      expect(error).toBeInstanceOf(MissingDatabaseConfigError);
      expect(error).toBeInstanceOf(Error);
      expect(error).toMatchObject({ name: 'MissingDatabaseConfigError', code: DB_CONFIG_MISSING });
      expect(DB_CONFIG_MISSING).toBe('DB_CONFIG_MISSING');
      expect(isMissingDatabaseConfigError(error)).toBe(true);
    },
  );

  it('접속 정보가 없어도 DB_NAME이 잘못됐다는 오류보다 접속 정보 없음이 먼저다 (generate·check 진행 가능)', () => {
    expect(isMissingDatabaseConfigError(thrownBy(() => resolveDatabaseUrl({ DB_NAME: 'academy-dev' })))).toBe(true);
  });

  it('DB_NAME 형식 오류는 MissingDatabaseConfigError가 아니다 (drizzle.config.ts가 삼키지 않도록)', () => {
    const error = thrownBy(() => resolveDatabaseUrl({ MARIADB_USER: 'a', DB_NAME: 'academy-dev' }));
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(MissingDatabaseConfigError);
    expect((error as { code?: unknown }).code).toBeUndefined();
    expect(isMissingDatabaseConfigError(error)).toBe(false);
  });

  it('모듈이 두 번 로드돼 클래스가 달라도 code로 판별한다 (drizzle-kit tsx CJS 로더 대비)', () => {
    const foreign = Object.assign(new Error('다른 사본에서 던진 오류'), {
      name: 'MissingDatabaseConfigError',
      code: 'DB_CONFIG_MISSING',
    });
    expect(isMissingDatabaseConfigError(foreign)).toBe(true);
  });

  it.each([
    null,
    undefined,
    'DB_CONFIG_MISSING',
    { code: 'DB_CONFIG_MISSING' }, // Error가 아닌 객체
    Object.assign(new Error('x'), { code: 'ECONNREFUSED' }),
    new Error('DB 접속 정보가 없습니다'),
  ])('그 밖의 값은 접속 정보 없음 오류가 아니다 (%o)', (value) => {
    expect(isMissingDatabaseConfigError(value)).toBe(false);
  });
});

describe('loadLocalEnv', () => {
  const apiRoot = resolve(import.meta.dirname, '../..');

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.mocked(existsSync).mockReset();
  });

  it('실행 위치와 무관하게 apps/api/.env → 루트 .env 순서로 찾는다', () => {
    expect(LOCAL_ENV_FILES).toEqual([resolve(apiRoot, '.env'), resolve(apiRoot, '../../.env')]);
  });

  it.each([
    { name: '둘 다 있음', present: [true, true], expected: [0, 1] },
    { name: 'apps/api/.env만', present: [true, false], expected: [0] },
    { name: '루트 .env만', present: [false, true], expected: [1] },
    { name: '둘 다 없음', present: [false, false], expected: [] },
  ])('있는 파일만 apps/api/.env → 루트 .env 순서로 읽는다 ($name)', ({ present, expected }) => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.mocked(existsSync).mockImplementation((file) => present[LOCAL_ENV_FILES.indexOf(String(file))] === true);
    const load = vi.spyOn(process, 'loadEnvFile').mockImplementation(() => undefined);
    loadLocalEnv();
    expect(load.mock.calls.map(([file]) => file)).toEqual(expected.map((i) => LOCAL_ENV_FILES[i]));
  });

  it('NODE_ENV=production이면 아무것도 읽지 않는다', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.mocked(existsSync).mockReturnValue(true);
    const load = vi.spyOn(process, 'loadEnvFile').mockImplementation(() => undefined);
    loadLocalEnv();
    expect(load).not.toHaveBeenCalled();
  });
});
