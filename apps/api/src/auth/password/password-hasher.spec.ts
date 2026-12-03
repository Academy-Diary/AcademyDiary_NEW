import * as crypto from 'node:crypto';
import { inspect } from 'node:util';

import {
  assertArgon2Available,
  hashPassword,
  isArgon2Available,
  PASSWORD_HASH_PARAMS,
  PasswordHasher,
  PasswordHashFormatError,
} from './password-hasher.js';

/** 테스트용 작은 비용 (계획 9장 — 운영 값은 아래 상수 테스트로 고정) */
const FAST = { memoryKiB: 64, passes: 1, parallelism: 1 };
const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;
const b64 = (buffer: Buffer) => buffer.toString('base64').replace(/=+$/, '');

describe('PasswordHasher', () => {
  const hasher = new PasswordHasher(FAST);

  it('운영 파라미터는 argon2id m=19456 KiB·t=2·p=1 (OWASP 최소 권장, decisions/auth.md)', () => {
    expect(PASSWORD_HASH_PARAMS).toEqual({ memoryKiB: 19_456, passes: 2, parallelism: 1 });
    expect(new PasswordHasher().params).toEqual(PASSWORD_HASH_PARAMS);
  });

  it('PHC 문자열: salt 16바이트·해시 32바이트, base64 패딩 없음, 255자 이하', async () => {
    const stored = await hasher.hash('secret1234');
    const match = PHC.exec(stored);
    expect(match).not.toBeNull();
    expect(match!.slice(1, 4)).toEqual(['64', '1', '1']);
    expect(Buffer.from(match![4]!, 'base64')).toHaveLength(16);
    expect(Buffer.from(match![5]!, 'base64')).toHaveLength(32);
    expect(stored.length).toBeLessThanOrEqual(255);
    expect(stored).not.toContain('secret1234');
  });

  it('같은 비밀번호도 salt가 달라 매번 다른 해시', async () => {
    expect(await hasher.hash('secret1234')).not.toBe(await hasher.hash('secret1234'));
  });

  it('맞는 비밀번호만 true (대소문자·공백 구분, 정규화 없음)', async () => {
    const stored = await hasher.hash('Secret1234!');
    expect(await hasher.verify('Secret1234!', stored)).toBe(true);
    for (const wrong of ['secret1234!', 'Secret1234! ', ' Secret1234!', 'Secret1234', '']) {
      expect(await hasher.verify(wrong, stored), wrong).toBe(false);
    }
  });

  it('128자까지 해시·검증, 129자·빈 문자열은 hash 거부·verify false', async () => {
    const max = 'a1'.repeat(64);
    const stored = await hasher.hash(max);
    expect(await hasher.verify(max, stored)).toBe(true);
    await expect(hasher.hash(`${max}x`)).rejects.toThrow(RangeError);
    await expect(hasher.hash('')).rejects.toThrow(RangeError);
    expect(await hasher.verify(`${max}x`, stored)).toBe(false);
  });

  it('검증은 저장된 해시의 파라미터로 — 운영 값을 바꿔도 예전 해시가 맞는다', async () => {
    const old = await hasher.hash('secret1234');
    const stronger = new PasswordHasher({ memoryKiB: 128, passes: 2, parallelism: 1 });
    expect(await stronger.verify('secret1234', old)).toBe(true);
  });

  it('Node 원본 argon2id 결과와 같다 (형식만 감싼 것 — 다른 구현과 호환)', async () => {
    const stored = await hasher.hash('secret1234');
    const [, , , , salt, hash] = PHC.exec(stored)!;
    const expected = crypto.argon2Sync('argon2id', {
      message: 'secret1234',
      nonce: Buffer.from(salt!, 'base64'),
      parallelism: 1,
      tagLength: 32,
      memory: 64,
      passes: 1,
    });
    expect(b64(expected)).toBe(hash);
  });

  describe('needsRehash — 지금 파라미터보다 약하면 true (01-auth 3.1-6)', () => {
    it('같으면 false, 메모리·반복이 작으면 true, 더 크면 false', async () => {
      const current = new PasswordHasher({ memoryKiB: 128, passes: 2, parallelism: 1 });
      expect(current.needsRehash(await current.hash('secret1234'))).toBe(false);
      expect(current.needsRehash(await new PasswordHasher({ memoryKiB: 64, passes: 2, parallelism: 1 }).hash('secret1234'))).toBe(true);
      expect(current.needsRehash(await new PasswordHasher({ memoryKiB: 128, passes: 1, parallelism: 1 }).hash('secret1234'))).toBe(true);
      expect(current.needsRehash(await new PasswordHasher({ memoryKiB: 256, passes: 3, parallelism: 1 }).hash('secret1234'))).toBe(false);
    });

    it('병렬도는 다르면 true (늘어도 줄어도 — QA Y-3)', async () => {
      const p1 = await new PasswordHasher({ memoryKiB: 128, passes: 2, parallelism: 1 }).hash('secret1234');
      const p2 = await new PasswordHasher({ memoryKiB: 128, passes: 2, parallelism: 2 }).hash('secret1234');
      expect(new PasswordHasher({ memoryKiB: 128, passes: 2, parallelism: 2 }).needsRehash(p1)).toBe(true);
      expect(new PasswordHasher({ memoryKiB: 128, passes: 2, parallelism: 1 }).needsRehash(p2)).toBe(true);
    });

    it('salt·해시가 짧으면 true', () => {
      const salt8 = b64(Buffer.alloc(8, 1));
      const salt16 = b64(Buffer.alloc(16, 1));
      const hash16 = b64(Buffer.alloc(16, 2));
      const hash32 = b64(Buffer.alloc(32, 2));
      expect(hasher.needsRehash(`$argon2id$v=19$m=64,t=1,p=1$${salt8}$${hash32}`)).toBe(true);
      expect(hasher.needsRehash(`$argon2id$v=19$m=64,t=1,p=1$${salt16}$${hash16}`)).toBe(true);
      expect(hasher.needsRehash(`$argon2id$v=19$m=64,t=1,p=1$${salt16}$${hash32}`)).toBe(false);
    });
  });

  describe('저장된 해시 형식 오류 → PasswordHashFormatError (값 없음)', () => {
    const salt = b64(Buffer.alloc(16, 1));
    const hash = b64(Buffer.alloc(32, 2));
    const bad = [
      '',
      'plaintext-LEAKME',
      `$argon2i$v=19$m=64,t=1,p=1$${salt}$${hash}`,
      `$argon2d$v=19$m=64,t=1,p=1$${salt}$${hash}`,
      `$argon2id$v=16$m=64,t=1,p=1$${salt}$${hash}`,
      `$argon2id$v=0019$m=64,t=1,p=1$${salt}$${hash}`,
      `$argon2id$m=64,t=1,p=1$${salt}$${hash}`,
      // 메모리 상한(256 MiB) 초과 — 조작된 해시로 서버를 멈추지 않게
      `$argon2id$v=19$m=999999999,t=1,p=1$${salt}$${hash}`,
      `$argon2id$v=19$m=64,t=11,p=1$${salt}$${hash}`,
      `$argon2id$v=19$m=64,t=1,p=5$${salt}$${hash}`,
      `$argon2id$v=19$m=7,t=1,p=1$${salt}$${hash}`,
      `$argon2id$v=19$m=064,t=1,p=1$${salt}$${hash}`,
      `$argon2id$v=19$m=64,t=1,p=1$${salt}==$${hash}`,
      `$argon2id$v=19$m=64,t=1,p=1$${salt}$${hash}$`,
      `$argon2id$v=19$m=64,t=1,p=1$${salt.slice(0, -1)}-$${hash}`,
      // salt 3바이트
      `$argon2id$v=19$m=64,t=1,p=1$AQEB$${hash}`,
    ];

    it.each(bad)('%s', async (stored) => {
      await expect(hasher.verify('secret1234', stored)).rejects.toBeInstanceOf(PasswordHashFormatError);
      expect(() => hasher.needsRehash(stored)).toThrow(PasswordHashFormatError);
    });

    it('오류에 저장값·입력값이 없다', async () => {
      const error = await hasher.verify('pw-LEAKME', 'plaintext-LEAKME').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(PasswordHashFormatError);
      expect(inspect(error, { showHidden: true, depth: 5 })).not.toContain('LEAKME');
    });
  });

  it('verifyDummy: 항상 false, 더미 해시는 한 번만 만들고 매번 실제 검증을 한다', async () => {
    const dummyHasher = new PasswordHasher(FAST);
    const hashSpy = vi.spyOn(dummyHasher, 'hash');
    const verifySpy = vi.spyOn(dummyHasher, 'verify');
    expect(await dummyHasher.verifyDummy('secret1234')).toBe(false);
    expect(await dummyHasher.verifyDummy('')).toBe(false);
    expect(hashSpy).toHaveBeenCalledTimes(1);
    // 없는 사용자도 같은 파라미터로 실제 검증을 한다 (응답 시간 동일 — 01-auth 3.1-4)
    expect(verifySpy).toHaveBeenCalledTimes(2);
    const dummy = await (hashSpy.mock.results[0]!.value as Promise<string>);
    expect(PHC.exec(dummy)!.slice(1, 4)).toEqual(['64', '1', '1']);
  });

  it('warmUp 뒤에는 첫 verifyDummy에서도 해시를 새로 만들지 않는다 (QA Y-2), 여러 번 불러도 1회', async () => {
    const warmed = new PasswordHasher(FAST);
    const hashSpy = vi.spyOn(warmed, 'hash');
    await Promise.all([warmed.warmUp(), warmed.warmUp()]);
    expect(hashSpy).toHaveBeenCalledTimes(1);
    hashSpy.mockClear();
    expect(await warmed.verifyDummy('secret1234')).toBe(false);
    expect(hashSpy).not.toHaveBeenCalled();
  });

  it('더미 해시 만들기가 실패하면 캐시를 비워 다음 호출이 다시 만든다', async () => {
    const flaky = new PasswordHasher(FAST);
    const hashSpy = vi.spyOn(flaky, 'hash').mockRejectedValueOnce(new Error('일시 실패'));
    await expect(flaky.warmUp()).rejects.toThrow('일시 실패');
    expect(await flaky.verifyDummy('secret1234')).toBe(false);
    expect(hashSpy).toHaveBeenCalledTimes(2);
  });

  it('허용 범위 밖 파라미터로는 만들 수 없다', () => {
    for (const params of [
      { memoryKiB: 7, passes: 1, parallelism: 1 },
      { memoryKiB: 64, passes: 0, parallelism: 1 },
      { memoryKiB: 64, passes: 1, parallelism: 0 },
      { memoryKiB: 262_145, passes: 1, parallelism: 1 },
      { memoryKiB: 64.5, passes: 1, parallelism: 1 },
    ]) {
      expect(() => new PasswordHasher(params)).toThrow(RangeError);
    }
  });
});

describe('hashPassword (시드 D2가 import)', () => {
  it('운영 파라미터로 해시하고 검증된다', async () => {
    const stored = await hashPassword('admin1234');
    expect(PHC.exec(stored)!.slice(1, 4)).toEqual(['19456', '2', '1']);
    const hasher = new PasswordHasher();
    expect(await hasher.verify('admin1234', stored)).toBe(true);
    expect(hasher.needsRehash(stored)).toBe(false);
  });
});

describe('argon2 사용 가능 확인 (기동 시)', () => {
  it('이 Node에는 있다 (engines >=24.11)', () => {
    expect(isArgon2Available()).toBe(true);
    expect(() => assertArgon2Available()).not.toThrow();
  });
});
