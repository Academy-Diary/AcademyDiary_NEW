/**
 * `trust proxy` 실제 동작 (단위 — DB 없음, 01-auth 6.3 ☑️Q7·Q8).
 * 운영과 같은 `configureApp()`을 실제 Express 앱에 적용하고 `req.ip`(throttler·로그인 실패 카운터가 쓰는 값)를 확인한다.
 * supertest는 루프백(127.0.0.1)에서 접속한다 = 개발 중 Vite 프록시 위치.
 * 계획 3.3의 "e2e"를 DB 없는 단위 테스트로 대신한다(`pnpm test`에서 항상 실행). e2e `TestController`는 DB를 주입받아
 * 쓸 수 없으므로 이 파일 안에만 쓰는 컨트롤러를 둔다(운영 `AppModule`에는 넣지 않음 — conventions 5장 취지 그대로, QA Y-4).
 */
import { Controller, Get, type INestApplication, Ip } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';

import { configureApp, initApp } from '../src/app.setup.js';
import type { TrustProxy } from '../src/config/app-config.js';

@Controller('__ip')
class IpController {
  @Get()
  ip(@Ip() ip: string) {
    return { ip };
  }
}

async function ipWith(trustProxy: TrustProxy, forwardedFor?: string): Promise<string> {
  const moduleRef = await Test.createTestingModule({ controllers: [IpController] }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>({ logger: false });
  try {
    configureApp(app, { corsOrigins: [], trustProxy, logger: { log: () => undefined } });
    await initApp(app);
    const req = request(app.getHttpServer()).get('/api/v1/__ip');
    const res = await (forwardedFor === undefined ? req : req.set('X-Forwarded-For', forwardedFor));
    expect(res.status).toBe(200);
    return (res.body as { ip: string }).ip;
  } finally {
    await app.close();
  }
}

const LOOPBACK = /^(::ffff:)?127\.0\.0\.1$|^::1$/;

describe('trust proxy — req.ip', () => {
  it('false(기본): X-Forwarded-For를 무시하고 접속 주소', async () => {
    expect(await ipWith(false, '203.0.113.7')).toMatch(LOOPBACK);
  });

  it('loopback: 프록시(xfwd)가 덧붙인 오른쪽 끝 주소', async () => {
    expect(await ipWith('loopback', '203.0.113.7')).toBe('203.0.113.7');
  });

  it('loopback: 클라이언트가 위조해 앞에 넣은 값은 무시 (오른쪽 끝 = 프록시가 본 실제 주소)', async () => {
    expect(await ipWith('loopback', '198.51.100.66, 203.0.113.7')).toBe('203.0.113.7');
  });

  it('loopback: 헤더가 없으면 접속 주소', async () => {
    expect(await ipWith('loopback')).toMatch(LOOPBACK);
  });

  it('접속 주소가 신뢰 목록 밖이면 X-Forwarded-For 위조를 무시', async () => {
    expect(await ipWith(['10.0.0.1', '192.168.0.0/16'], '203.0.113.7')).toMatch(LOOPBACK);
  });

  it('신뢰 목록(CIDR)에 접속 주소가 있으면 오른쪽 끝 주소', async () => {
    expect(await ipWith(['127.0.0.0/8', '::1/128'], '198.51.100.66, 203.0.113.7')).toBe('203.0.113.7');
  });

  it('홉 수 1: 오른쪽 끝 1개만 신뢰', async () => {
    expect(await ipWith(1, '198.51.100.66, 203.0.113.7')).toBe('203.0.113.7');
  });
});
