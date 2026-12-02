/**
 * 전역 검증 파이프 — Nest 12 `StandardSchemaValidationPipe` 확장 (00-common 11.3, 0-5 계획 4.3).
 * - `@Body({ schema })`·`@Query({ schema })`·`@Param('id', { schema })`처럼 schema가 **있는** 파라미터만 검증한다(부모 동작 그대로).
 * - 실패하면 `AppException(VALIDATION_FAILED)` + `fieldErrors`(issue-to-field-error.ts). 입력값은 응답·로그에 넣지 않는다.
 * - 부모의 `exceptionFactory`는 issue만 받으므로, REQUIRED 판정에 필요한 원본 값·스키마를 넘기려고 `transform`을 다시 구현한다
 *   (부모 transform과 같은 순서: schema 확인 → toValidate → stripProtoKeys → validate → 변환된 값 반환).
 */
import { type ArgumentMetadata, Injectable, StandardSchemaValidationPipe } from '@nestjs/common';
import { ErrorCode } from '@academy/shared';

import { AppException } from '../errors/app-exception.js';
import { issuesToFieldErrors } from './issue-to-field-error.js';

@Injectable()
export class AppValidationPipe extends StandardSchemaValidationPipe {
  constructor() {
    super({ transform: true });
  }

  override async transform<T = any>(value: T, metadata: ArgumentMetadata): Promise<T> {
    const schema = metadata.schema;
    if (!schema || !this.toValidate(metadata)) {
      return value;
    }
    this.stripProtoKeys(value);
    const result = await this.validate<T>(value, schema, this.validateOptions);
    if (result.issues) {
      const fieldErrors = await issuesToFieldErrors(result.issues, {
        schema,
        input: value,
        ...(metadata.data === undefined ? {} : { parameterName: metadata.data }),
      });
      throw new AppException(ErrorCode.VALIDATION_FAILED, { fieldErrors });
    }
    return result.value;
  }
}
