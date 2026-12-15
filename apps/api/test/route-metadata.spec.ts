/**
 * 라우트 메타데이터 검사 (단위, DB 없음) — 0-5 계획 4.5 B5.
 * 운영 `AppModule`의 모든 컨트롤러 + e2e 테스트 컨트롤러가 대상이다. 새 컨트롤러는 모듈에 등록하기만 하면 자동으로 검사된다.
 * 응답 스키마 검사(B5 Q3)만은 **운영 컨트롤러만** 본다 — 테스트 컨트롤러에는 직렬화 실패·누락을 일부러 만드는 경로가 있다.
 */
import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post, Query, SerializeOptions, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { MemberRole, SessionState } from '@academy/shared';
import { z } from 'zod';

import { AppModule } from '../src/app.module.js';
import { AcademyRoles } from '../src/auth/decorators/academy-roles.js';
import { AdminOnly } from '../src/auth/decorators/admin-only.js';
import { AllowAcademyStates } from '../src/auth/decorators/allow-academy-states.js';
import { Public } from '../src/auth/decorators/public.js';
import { APP_THROTTLER, AppThrottlerGuard } from '../src/common/throttling/app-throttler.js';
import {
  collectControllers,
  findAuthDecoratorMisuse,
  findBaseThrottlerGuards,
  findParamsWithoutSchema,
  findRoutesWithoutResponseSchema,
  findThrottledWithoutLimits,
} from './support/route-metadata.js';
import { GuardTestController } from './support/guard-test.controller.js';
import { TestController } from './support/test-app.js';

/** 의도적 예외 — 추가할 때는 이유를 주석으로 남긴다 */
const SCHEMA_ALLOWLIST: readonly string[] = [];
const THROTTLE_ALLOWLIST: readonly string[] = [
  // e2e: 수치 없이 가드만 붙인 경로가 500으로 드러나는지 확인하는 경로 (security.e2e-spec)
  'TestController.throttledUnconfigured',
];

async function targets() {
  return [...(await collectControllers(AppModule)), TestController, GuardTestController];
}

describe('라우트 메타데이터 검사', () => {
  it('AppModule 트리에서 컨트롤러를 찾는다 (동적 모듈 포함, 인스턴스 없이)', async () => {
    const names = (await collectControllers(AppModule)).map((c) => c.name);
    expect(names).toContain('AppController');
  });

  it('모든 @Body·@Query·@Param에 schema가 있다', async () => {
    expect(findParamsWithoutSchema(await targets(), SCHEMA_ALLOWLIST)).toEqual([]);
  });

  it('AppThrottlerGuard를 붙인 모든 경로에 @Throttle default limit·ttl이 있다', async () => {
    expect(findThrottledWithoutLimits(await targets(), THROTTLE_ALLOWLIST)).toEqual([]);
  });

  it('기본 ThrottlerGuard를 직접 쓰는 경로가 없다 (AppThrottlerGuard만)', async () => {
    expect(findBaseThrottlerGuards(await targets())).toEqual([]);
  });

  it('인증 데코레이터 오용이 없다 (@Public + 학원·운영자 가드, @AcademyRoles 없는 @AllowAcademyStates)', async () => {
    expect(findAuthDecoratorMisuse(await targets())).toEqual([]);
  });

  it('운영 AppModule의 본문 있는 모든 경로에 응답 스키마가 있다 (@HttpCode(204)만 제외, 허용 목록 없음)', async () => {
    expect(findRoutesWithoutResponseSchema(await collectControllers(AppModule))).toEqual([]);
  });

  it('허용 목록 항목이 실제로 위반일 때만 남아 있다 (낡은 예외 방지)', async () => {
    const all = await targets();
    expect(findThrottledWithoutLimits(all)).toEqual(expect.arrayContaining([...THROTTLE_ALLOWLIST]));
  });

  describe('검사기 자체 (대조군)', () => {
    const schema = z.object({ a: z.string() });

    @Controller('bad')
    class BadController {
      @Post(':id')
      create(@Param('id') _id: string, @Body() _body: unknown, @Query({ schema }) _q: unknown, @Headers('x') _h: string) {}

      @Get('ok')
      ok(@Param('id', { schema: z.string() }) _id: string) {}

      @Get('limited')
      @UseGuards(AppThrottlerGuard)
      @Throttle({ [APP_THROTTLER]: { limit: 1, ttl: 1000 } })
      limited() {}

      @Get('unlimited')
      @UseGuards(AppThrottlerGuard)
      unlimited() {}

      @Get('instance-guard')
      @UseGuards(new AppThrottlerGuard({ throttlers: [] }, {} as never, {} as never))
      instanceGuard() {}

      /** 라우트가 아닌 메서드는 대상이 아니다 */
      helper(_x: unknown) {}
    }

    @Controller('class-level')
    @UseGuards(AppThrottlerGuard)
    @Throttle({ [APP_THROTTLER]: { limit: 1, ttl: 1000 } })
    class ClassLevelController {
      @Get()
      list() {}
    }

    @Controller('class-guard-only')
    @UseGuards(AppThrottlerGuard)
    class ClassGuardOnlyController {
      @Get()
      list() {}
    }

    class SubGuard extends AppThrottlerGuard {}

    @Controller('sub')
    class SubGuardController {
      @Get()
      @UseGuards(SubGuard)
      list() {}
    }

    it('schema 없는 Body·Param을 찾고, Headers·라우트 아닌 메서드는 무시한다', () => {
      expect(findParamsWithoutSchema([BadController])).toEqual(['BadController.create#0 @Param', 'BadController.create#1 @Body']);
    });

    it('허용 목록(메서드·파라미터 단위)으로 뺄 수 있다', () => {
      expect(findParamsWithoutSchema([BadController], ['BadController.create#1'])).toEqual(['BadController.create#0 @Param']);
      expect(findParamsWithoutSchema([BadController], ['BadController.create'])).toEqual([]);
    });

    it('가드(클래스·인스턴스·하위 클래스, 메서드·클래스 단위)만 있고 수치가 없으면 찾는다', () => {
      expect(
        findThrottledWithoutLimits([BadController, ClassLevelController, ClassGuardOnlyController, SubGuardController]),
      ).toEqual(['BadController.instanceGuard', 'BadController.unlimited', 'ClassGuardOnlyController.list', 'SubGuardController.list']);
    });

    it('기본 ThrottlerGuard(메서드·클래스 단위)는 찾고, AppThrottlerGuard 계열은 통과', () => {
      @Controller('base')
      class BaseGuardController {
        @Get('a')
        @UseGuards(ThrottlerGuard)
        @Throttle({ [APP_THROTTLER]: { limit: 1, ttl: 1000 } })
        a() {}
      }
      @Controller('base-class')
      @UseGuards(ThrottlerGuard)
      class BaseClassController {
        @Get()
        list() {}
      }
      expect(findBaseThrottlerGuards([BaseGuardController, BaseClassController, BadController, SubGuardController])).toEqual([
        'BaseClassController.list',
        'BaseGuardController.a',
      ]);
    });

    it('인증 데코레이터 오용(메서드·클래스 단위 조합)을 찾고, 올바른 조합은 통과', () => {
      @Controller('public-class')
      @Public()
      class PublicClassController {
        @Get('roles')
        @AcademyRoles(MemberRole.TEACHER)
        roles() {}

        @Get('admin')
        @AdminOnly()
        admin() {}

        @Get('open')
        open() {}
      }

      @Controller('allow-class')
      @AllowAcademyStates(SessionState.ACADEMY_PENDING)
      class AllowClassController {
        @Get('alone')
        alone() {}

        @Get('paired')
        @AcademyRoles(MemberRole.CHIEF)
        paired() {}
      }

      @Controller('roles-class')
      @AcademyRoles(MemberRole.CHIEF)
      class RolesClassController {
        @Get('allow')
        @AllowAcademyStates(SessionState.ACADEMY_REJECTED)
        allow() {}

        @Get('public')
        @Public()
        open() {}
      }

      expect(findAuthDecoratorMisuse([PublicClassController, AllowClassController, RolesClassController])).toEqual([
        'AllowClassController.alone @AllowAcademyStates without @AcademyRoles',
        'PublicClassController.admin @Public + @AdminOnly',
        'PublicClassController.roles @Public + @AcademyRoles',
        'RolesClassController.open @Public + @AcademyRoles',
      ]);
    });

    it('응답 스키마 누락(메서드·클래스 단위)을 찾고, 메서드·클래스 schema와 @HttpCode(204)는 통과', () => {
      @Controller('response')
      class ResponseController {
        @Get('none')
        none() {}

        @Get('method')
        @SerializeOptions({ schema })
        method() {}

        /** schema 없이 다른 옵션만 — 직렬화가 검증하지 않는다 */
        @Get('options-only')
        @SerializeOptions({ validateOptions: {} })
        optionsOnly() {}

        @Post('no-content')
        @HttpCode(HttpStatus.NO_CONTENT)
        noContent() {}

        /** 204가 아닌 상태 코드는 제외 대상이 아니다 */
        @Post('ok')
        @HttpCode(HttpStatus.OK)
        ok() {}
      }

      @Controller('response-class')
      @SerializeOptions({ schema })
      class ClassSchemaController {
        @Get()
        list() {}

        /** 메서드가 schema 없는 옵션만 줘도 클래스 schema가 남는다(인터셉터의 키별 병합) */
        @Get('options-only')
        @SerializeOptions({ validateOptions: {} })
        optionsOnly() {}
      }

      expect(findRoutesWithoutResponseSchema([ResponseController, ClassSchemaController])).toEqual([
        'ResponseController.none',
        'ResponseController.ok',
        'ResponseController.optionsOnly',
      ]);
    });

    it('동적 모듈·forwardRef의 컨트롤러도 모은다', async () => {
      class Leaf {}
      Reflect.defineMetadata('controllers', [SubGuardController], Leaf);
      class Root {}
      Reflect.defineMetadata(
        'imports',
        [{ module: class Dyn {}, controllers: [ClassLevelController] }, { forwardRef: () => Leaf }, Promise.resolve(Leaf)],
        Root,
      );
      const names = (await collectControllers(Root)).map((c) => c.name).sort();
      expect(names).toEqual(['ClassLevelController', 'SubGuardController']);
    });
  });
});
