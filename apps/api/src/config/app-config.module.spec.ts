import { Inject, Injectable, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AppConfig, loadAppConfig } from './app-config.js';
import { AppConfigModule } from './app-config.module.js';

@Injectable()
class Consumer {
  constructor(@Inject(AppConfig) readonly config: AppConfig) {}
}

/** AppConfigModule을 import하지 않는 다른 모듈 — @Global이라 주입되어야 한다 */
@Module({ providers: [Consumer], exports: [Consumer] })
class FeatureModule {}

describe('AppConfigModule (01-auth 8장)', () => {
  const config = loadAppConfig({ JWT_ACCESS_SECRET: 'x'.repeat(32), TRUST_PROXY: '10.0.0.1' });

  it('forRoot(config) 값이 다른 모듈에도 전역 주입된다', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppConfigModule.forRoot(config), FeatureModule] }).compile();
    const injected = moduleRef.get(Consumer).config;
    expect(injected).toEqual(config);
    expect(moduleRef.get(AppConfig)).toBe(injected);
    await moduleRef.close();
  });

  it('주입된 설정은 중첩 객체·배열까지 얼어 있고, 넘긴 원본은 그대로', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppConfigModule.forRoot(config)] }).compile();
    const injected = moduleRef.get(AppConfig);
    expect(injected).not.toBe(config);
    expect(Object.isFrozen(injected)).toBe(true);
    expect(Object.isFrozen(injected.auth)).toBe(true);
    expect(Object.isFrozen(injected.auth.refreshTokenTtlSeconds)).toBe(true);
    expect(Object.isFrozen(injected.corsOrigins)).toBe(true);
    expect(Object.isFrozen(injected.trustProxy)).toBe(true);
    expect(Object.isFrozen(config.auth)).toBe(false);
    await moduleRef.close();
  });
});
