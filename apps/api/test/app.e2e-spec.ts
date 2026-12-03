import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';

import { createTestApp } from './support/test-app.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App> | undefined;

  beforeEach(async () => {
    app = await createTestApp(); // 운영과 같은 configureApp 구성 — /health는 /api/v1 접두사 밖
  });

  afterEach(async () => {
    await app?.close();
  });

  it('/health (GET)', () => {
    return request(app!.getHttpServer())
      .get('/health')
      .expect(200)
      .expect((res) => expect(res.body.status).toBe('ok'));
  });
});
