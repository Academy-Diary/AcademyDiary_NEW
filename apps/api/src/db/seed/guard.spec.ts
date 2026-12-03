import { assertSeedTarget, readSeedPassword } from './guard.js';

const DEV_URL = 'mysql://academy:secret-pw@127.0.0.1:3307/academy_dev';

describe('assertSeedTarget — 시드 대상 안전장치', () => {
  it('로컬 academy_dev는 통과', () => {
    expect(() => assertSeedTarget({}, DEV_URL)).not.toThrow();
    expect(() => assertSeedTarget({ NODE_ENV: 'development' }, 'mysql://a:b@localhost:3307/academy_dev')).not.toThrow();
    expect(() => assertSeedTarget({}, 'mysql://a:b@[::1]:3307/academy_dev')).not.toThrow();
  });

  it.each(['production', ' production ', 'PRODUCTION'])('NODE_ENV=%j이면 거부', (value) => {
    expect(() => assertSeedTarget({ NODE_ENV: value }, DEV_URL)).toThrow(/production/);
  });

  it.each(['academy_test', 'academy_dev_x', 'ACADEMY_DEV', 'academy%5Fdev', 'other', ''])('DB 이름 %j 거부', (name) => {
    expect(() => assertSeedTarget({}, `mysql://a:b@127.0.0.1:3307/${name}`)).toThrow(/academy_dev만/);
  });

  it('원격 호스트 거부', () => {
    expect(() => assertSeedTarget({}, 'mysql://a:b@db.example.com:3306/academy_dev')).toThrow(/로컬/);
  });

  it('오류 메시지에 접속 정보를 넣지 않는다', () => {
    let message = '';
    try {
      assertSeedTarget({}, 'mysql://academy:secret-pw@127.0.0.1:3307/academy_test');
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toContain('secret-pw');
    expect(message).not.toContain('academy:');
  });
});

describe('readSeedPassword — 비밀번호는 env로만, shared passwordSchema로 검사', () => {
  it('형식에 맞으면 그대로 돌려준다 (trim 안 함)', () => {
    expect(readSeedPassword({ SEED_ADMIN_PASSWORD: 'devOnly123' }, 'SEED_ADMIN_PASSWORD')).toBe('devOnly123');
  });

  it.each([undefined, ''])('없으면 변수 이름으로 오류 (%j)', (value) => {
    expect(() => readSeedPassword({ SEED_SAMPLE_PASSWORD: value }, 'SEED_SAMPLE_PASSWORD')).toThrow(
      /SEED_SAMPLE_PASSWORD가 필요/,
    );
  });

  it.each(['short1a', 'onlyletters', '12345678', 'has space1', '한글비번abc1', 'a1'.repeat(33)])(
    '형식이 틀리면 값 없이 오류 (%j)',
    (value) => {
      let message = '';
      try {
        readSeedPassword({ SEED_ADMIN_PASSWORD: value }, 'SEED_ADMIN_PASSWORD');
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toMatch(/SEED_ADMIN_PASSWORD 형식/);
      expect(message).not.toContain(value);
    },
  );
});
