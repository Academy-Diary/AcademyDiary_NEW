import { Controller, Get } from '@nestjs/common';
import { MemberRole } from '@academy/shared';

import { Public } from './auth/decorators/public.js';

@Controller()
export class AppController {
  /** 헬스 체크. `@academy/shared` 연결 확인용으로 역할 목록을 함께 반환한다. */
  @Get('health')
  @Public()
  health() {
    return { status: 'ok', roles: Object.values(MemberRole) };
  }
}
