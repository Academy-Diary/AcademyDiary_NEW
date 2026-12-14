import type { FactoryProvider } from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants.js';

import { AuthModule } from './auth.module.js';
import { PasswordHasher } from './password/password-hasher.js';
import { LoginFailureLimiter, MemoryLoginFailureLimiter } from './rate-limit/login-failure-limiter.js';

function factoryOf(token: unknown): FactoryProvider {
  const providers = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, AuthModule) as unknown[];
  const found = providers.find((p): p is FactoryProvider => typeof p === 'object' && p !== null && (p as FactoryProvider).provide === token);
  if (!found || typeof found.useFactory !== 'function') throw new Error('factory provider 없음');
  return found;
}

describe('AuthModule', () => {
  it('해시·실패 카운터는 useFactory — 부를 때마다(앱마다) 새 인스턴스, 카운터는 메모리 구현', () => {
    const hasher = factoryOf(PasswordHasher);
    const limiter = factoryOf(LoginFailureLimiter);
    expect(hasher.useFactory()).toBeInstanceOf(PasswordHasher);
    expect(hasher.useFactory()).not.toBe(hasher.useFactory());
    expect(limiter.useFactory()).toBeInstanceOf(MemoryLoginFailureLimiter);
    expect(limiter.useFactory()).not.toBe(limiter.useFactory());
  });

  it('onModuleInit이 더미 해시 예열(warmUp)을 기다리고, 실패하면 기동 오류로 올린다', async () => {
    let finished = false;
    const warmUp = vi.fn(() => new Promise<void>((resolve) => setTimeout(() => resolve(void (finished = true)), 5)));
    await new AuthModule({ warmUp } as unknown as PasswordHasher).onModuleInit();
    expect(warmUp).toHaveBeenCalledOnce();
    expect(finished).toBe(true);

    const failing = { warmUp: vi.fn().mockRejectedValue(new Error('no argon2')) } as unknown as PasswordHasher;
    await expect(new AuthModule(failing).onModuleInit()).rejects.toThrow('no argon2');
  });
});
