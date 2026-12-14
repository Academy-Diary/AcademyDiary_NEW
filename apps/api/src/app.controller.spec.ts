import { CLASS_SERIALIZER_OPTIONS } from '@nestjs/common/serializer/class-serializer.constants.js';
import { Test, TestingModule } from '@nestjs/testing';
import { AppController, HealthResponseSchema } from './app.controller.js';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('health는 ok와 4개 역할을 반환한다', () => {
    expect(appController.health()).toEqual({
      status: 'ok',
      roles: ['CHIEF', 'TEACHER', 'PARENT', 'STUDENT'],
    });
  });

  it('응답 스키마를 붙이고, 지금 응답이 그 스키마를 그대로 통과한다 (B5 Q3)', () => {
    const handler = Object.getOwnPropertyDescriptor(AppController.prototype, 'health')!.value as object;
    expect(Reflect.getMetadata(CLASS_SERIALIZER_OPTIONS, handler)).toEqual({ schema: HealthResponseSchema });
    expect(HealthResponseSchema.parse(appController.health())).toEqual(appController.health());
  });
});
