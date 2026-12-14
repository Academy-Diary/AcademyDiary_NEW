import { Controller, Get, SerializeOptions } from '@nestjs/common';
import { MemberRole } from '@academy/shared';
import { z } from 'zod';

import { Public } from './auth/decorators/public.js';

/**
 * 헬스 체크 응답. 클라이언트 앱이 쓰는 계약이 아니라 api 안에 둔다(shared 아님).
 * 본문 있는 운영 경로는 모두 응답 스키마를 붙인다 — 라우트 메타데이터 검사에 예외 목록이 없다(B5 Q3, PM 2026-12-14).
 */
export const HealthResponseSchema = z.object({ status: z.literal('ok'), roles: z.array(z.enum(MemberRole)) });

@Controller()
export class AppController {
  /** 헬스 체크. `@academy/shared` 연결 확인용으로 역할 목록을 함께 반환한다. */
  @Get('health')
  @Public()
  @SerializeOptions({ schema: HealthResponseSchema })
  health(): z.infer<typeof HealthResponseSchema> {
    return { status: 'ok', roles: Object.values(MemberRole) };
  }
}
