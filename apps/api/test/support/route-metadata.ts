/**
 * 컨트롤러 라우트 메타데이터 검사 (0-5 계획 4.5 — B5). 앱을 띄우지 않고(DB 없이) 데코레이터 메타데이터만 읽는다.
 * - schema 누락: `@Body`·`@Query`·`@Param`에 `{ schema }`가 없으면 전역 검증 파이프가 그 값을 검증하지 않는다(B3 4.3).
 * - `@Throttle` 누락: `AppThrottlerGuard`를 붙이고 수치를 지정하지 않으면 첫 요청에서 500이 된다(B4 4.4, QA B4 Y3).
 * - 기본 `ThrottlerGuard` 직접 사용: 모듈의 수치 없는 default throttler 때문에 500이 되고 `Retry-After`·`RATE_LIMITED` 형식도 빠진다(QA B5 W2).
 * - 인증 데코레이터 오용(QA A5 Y-2): `@Public` + `@AcademyRoles`/`@AdminOnly`, `@AcademyRoles` 없는 `@AllowAcademyStates` — 요청 때 500.
 * - 응답 스키마 누락(B5 Q3): 본문 있는 경로에 `@SerializeOptions({ schema })`가 없으면 스키마에 없는 값(DB 열 등)이 그대로 나간다.
 * 의도적 예외는 호출하는 쪽의 허용 목록(`<컨트롤러>.<메서드>` 또는 `<컨트롤러>.<메서드>#<파라미터 번호>`)으로 뺀다.
 */
import { GUARDS_METADATA, HTTP_CODE_METADATA, MODULE_METADATA, PATH_METADATA, ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum.js';
import { CLASS_SERIALIZER_OPTIONS } from '@nestjs/common/serializer/class-serializer.constants.js';
import { HttpStatus, type Type } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

import { ACADEMY_ROLES_KEY } from '../../src/auth/decorators/academy-roles.js';
import { ADMIN_ONLY_KEY } from '../../src/auth/decorators/admin-only.js';
import { ALLOW_ACADEMY_STATES_KEY } from '../../src/auth/decorators/allow-academy-states.js';
import { IS_PUBLIC_KEY } from '../../src/auth/decorators/public.js';
import { APP_THROTTLER, AppThrottlerGuard } from '../../src/common/throttling/app-throttler.js';

/** `@nestjs/throttler` 6.8.0 `throttler.constants.js`의 키(패키지 진입점에서 내보내지 않음) + throttler 이름 */
export const THROTTLER_LIMIT_KEY = `THROTTLER:LIMIT${APP_THROTTLER}`;
export const THROTTLER_TTL_KEY = `THROTTLER:TTL${APP_THROTTLER}`;

/** schema가 있어야 하는 파라미터 종류 */
const SCHEMA_REQUIRED: ReadonlyMap<number, string> = new Map([
  [RouteParamtypes.BODY, 'Body'],
  [RouteParamtypes.QUERY, 'Query'],
  [RouteParamtypes.PARAM, 'Param'],
]);

type ModuleRef = Type<unknown> | { module: Type<unknown>; controllers?: Type<unknown>[]; imports?: unknown[] };

/** 모듈 트리(정적 `@Module` 메타데이터 + 동적 모듈)에서 컨트롤러를 모은다. 모듈 인스턴스는 만들지 않는다 */
export async function collectControllers(root: Type<unknown>): Promise<Type<unknown>[]> {
  const controllers = new Set<Type<unknown>>();
  const visited = new Set<unknown>();
  const visit = async (entry: unknown): Promise<void> => {
    let ref = (await entry) as ModuleRef | { forwardRef: () => ModuleRef } | undefined;
    if (ref && typeof ref === 'object' && 'forwardRef' in ref) ref = ref.forwardRef();
    if (!ref || visited.has(ref)) return;
    visited.add(ref);
    const moduleClass = typeof ref === 'function' ? ref : ref.module;
    const staticControllers = (Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, moduleClass) ?? []) as Type<unknown>[];
    const staticImports = (Reflect.getMetadata(MODULE_METADATA.IMPORTS, moduleClass) ?? []) as unknown[];
    const dynamic: { controllers?: Type<unknown>[]; imports?: unknown[] } = typeof ref === 'function' ? {} : ref;
    for (const controller of [...staticControllers, ...(dynamic.controllers ?? [])]) controllers.add(controller);
    for (const child of [...staticImports, ...(dynamic.imports ?? [])]) await visit(child);
    if (typeof ref !== 'function') await visit(ref.module);
  };
  await visit(root);
  return [...controllers];
}

interface RouteHandler {
  controller: Type<unknown>;
  name: string;
  handler: (...args: unknown[]) => unknown;
}

/** 컨트롤러의 라우트 메서드(`@Get` 등으로 경로 메타데이터가 있는 것)만. 상속받은 메서드 포함 */
export function routeHandlers(controller: Type<unknown>): RouteHandler[] {
  const result: RouteHandler[] = [];
  const seen = new Set<string>();
  for (let proto = controller.prototype as object | null; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
    for (const name of Object.getOwnPropertyNames(proto)) {
      if (name === 'constructor' || seen.has(name)) continue;
      seen.add(name);
      const handler = Object.getOwnPropertyDescriptor(proto, name)?.value as unknown;
      if (typeof handler === 'function' && Reflect.getMetadata(PATH_METADATA, handler) !== undefined) {
        result.push({ controller, name, handler: handler as RouteHandler['handler'] });
      }
    }
  }
  return result;
}

const label = (route: RouteHandler) => `${route.controller.name}.${route.name}`;

/** schema 없는 `@Body`·`@Query`·`@Param` 목록 (`<컨트롤러>.<메서드>#<번호> @<종류>`) */
export function findParamsWithoutSchema(controllers: Type<unknown>[], allow: readonly string[] = []): string[] {
  const problems: string[] = [];
  for (const controller of controllers) {
    for (const route of routeHandlers(controller)) {
      const args = (Reflect.getMetadata(ROUTE_ARGS_METADATA, controller, route.name) ?? {}) as Record<
        string,
        { index: number; schema?: unknown }
      >;
      for (const [key, meta] of Object.entries(args)) {
        const kind = SCHEMA_REQUIRED.get(Number(key.split(':')[0]));
        const id = `${label(route)}#${meta.index}`;
        if (kind && meta.schema === undefined && !allow.includes(id) && !allow.includes(label(route))) {
          problems.push(`${id} @${kind}`);
        }
      }
    }
  }
  return problems.sort();
}

/** 가드(클래스 또는 인스턴스)가 `base`이거나 그 하위 클래스인지 */
function isGuardOf(guard: unknown, base: abstract new (...args: never[]) => unknown): boolean {
  return guard instanceof base || (typeof guard === 'function' && (guard === base || guard.prototype instanceof base));
}

function guardsOf(target: object): unknown[] {
  return (Reflect.getMetadata(GUARDS_METADATA, target) ?? []) as unknown[];
}

function usesAppThrottlerGuard(target: object): boolean {
  return guardsOf(target).some((guard) => isGuardOf(guard, AppThrottlerGuard));
}

/** `ThrottlerGuard` 계열인데 `AppThrottlerGuard` 계열이 아닌 가드(메서드·클래스 단위)를 쓰는 라우트 */
export function findBaseThrottlerGuards(controllers: Type<unknown>[]): string[] {
  const problems: string[] = [];
  const isBase = (guard: unknown) => isGuardOf(guard, ThrottlerGuard) && !isGuardOf(guard, AppThrottlerGuard);
  for (const controller of controllers) {
    for (const route of routeHandlers(controller)) {
      if (guardsOf(route.handler).some(isBase) || guardsOf(controller).some(isBase)) {
        problems.push(label(route));
      }
    }
  }
  return problems.sort();
}

/** `AppThrottlerGuard`(메서드 또는 클래스)가 붙었는데 `default` limit·ttl이 메서드에도 클래스에도 없는 라우트 */
export function findThrottledWithoutLimits(controllers: Type<unknown>[], allow: readonly string[] = []): string[] {
  const problems: string[] = [];
  for (const controller of controllers) {
    for (const route of routeHandlers(controller)) {
      if (!usesAppThrottlerGuard(route.handler) && !usesAppThrottlerGuard(controller)) continue;
      const has = (key: string) =>
        Reflect.getMetadata(key, route.handler) !== undefined || Reflect.getMetadata(key, controller) !== undefined;
      if ((!has(THROTTLER_LIMIT_KEY) || !has(THROTTLER_TTL_KEY)) && !allow.includes(label(route))) {
        problems.push(label(route));
      }
    }
  }
  return problems.sort();
}

/** 메서드 값이 있으면 그것, 없으면 클래스 값 — 가드의 `getAllAndOverride([handler, class])`와 같은 규칙 */
function routeMeta(route: RouteHandler, key: string): unknown {
  return Reflect.getMetadata(key, route.handler) ?? Reflect.getMetadata(key, route.controller);
}

/**
 * 인증 데코레이터 오용 (QA A5 Y-2). 모두 컴파일은 되지만 요청 때 500이다:
 * - `@Public` + `@AcademyRoles`/`@AdminOnly`: AuthGuard가 건너뛰어 인증 컨텍스트가 없다
 * - `@AllowAcademyStates`만 있고 `@AcademyRoles` 없음: 학원 확인 없이 열리지 않게 `AcademyGuard`가 설정 오류를 낸다
 */
export function findAuthDecoratorMisuse(controllers: Type<unknown>[]): string[] {
  const problems: string[] = [];
  for (const controller of controllers) {
    for (const route of routeHandlers(controller)) {
      const hasRoles = routeMeta(route, ACADEMY_ROLES_KEY) !== undefined;
      if (routeMeta(route, IS_PUBLIC_KEY) === true) {
        if (hasRoles) problems.push(`${label(route)} @Public + @AcademyRoles`);
        if (routeMeta(route, ADMIN_ONLY_KEY) === true) problems.push(`${label(route)} @Public + @AdminOnly`);
      }
      if (routeMeta(route, ALLOW_ACADEMY_STATES_KEY) !== undefined && !hasRoles) {
        problems.push(`${label(route)} @AllowAcademyStates without @AcademyRoles`);
      }
    }
  }
  return problems.sort();
}

/** `@SerializeOptions`의 schema (없으면 undefined) */
function serializerSchemaOf(target: object): unknown {
  return (Reflect.getMetadata(CLASS_SERIALIZER_OPTIONS, target) as { schema?: unknown } | undefined)?.schema;
}

/**
 * 응답 스키마 누락 (B5 Q3, 00-common 11.5 — DB 행을 그대로 돌려줘도 스키마에 없는 열이 나가지 않게).
 * 메서드에도 클래스에도 `@SerializeOptions({ schema })`가 없는 라우트. Nest `StandardSchemaSerializerInterceptor`와 같이
 * 키별로 본다(메서드 옵션에 schema가 없으면 클래스 schema). 본문 없는 `@HttpCode(204)` 경로는 자동 제외(예: 로그아웃).
 * 허용 목록은 받지 않는다 — 본문이 있는 운영 경로는 예외 없이 스키마를 붙인다(PM 2026-12-14, health 포함).
 */
export function findRoutesWithoutResponseSchema(controllers: Type<unknown>[]): string[] {
  const problems: string[] = [];
  for (const controller of controllers) {
    for (const route of routeHandlers(controller)) {
      if (Reflect.getMetadata(HTTP_CODE_METADATA, route.handler) === HttpStatus.NO_CONTENT) continue;
      if (serializerSchemaOf(route.handler) === undefined && serializerSchemaOf(controller) === undefined) problems.push(label(route));
    }
  }
  return problems.sort();
}
