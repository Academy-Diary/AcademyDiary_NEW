import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { LOCAL_ENV_FILES, loadLocalEnv, resolveDatabaseUrl } from './env.js';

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

  it('DATABASE_URL도 MARIADB_USER도 없으면 오류', () => {
    expect(() => resolveDatabaseUrl({})).toThrow('DATABASE_URL');
    expect(() => resolveDatabaseUrl({ DATABASE_URL: '', MARIADB_USER: '' })).toThrow('DATABASE_URL');
  });
});

describe('loadLocalEnv', () => {
  const apiRoot = resolve(import.meta.dirname, '../..');

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('실행 위치와 무관하게 apps/api/.env → 루트 .env 순서로 찾는다', () => {
    expect(LOCAL_ENV_FILES).toEqual([resolve(apiRoot, '.env'), resolve(apiRoot, '../../.env')]);
  });

  it('있는 파일만 순서대로 읽는다', () => {
    vi.stubEnv('NODE_ENV', 'test');
    const load = vi.spyOn(process, 'loadEnvFile').mockImplementation(() => undefined);
    loadLocalEnv();
    expect(load.mock.calls.map(([file]) => file)).toEqual(LOCAL_ENV_FILES.filter((file) => existsSync(file)));
  });

  it('NODE_ENV=production이면 아무것도 읽지 않는다', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const load = vi.spyOn(process, 'loadEnvFile').mockImplementation(() => undefined);
    loadLocalEnv();
    expect(load).not.toHaveBeenCalled();
  });
});
