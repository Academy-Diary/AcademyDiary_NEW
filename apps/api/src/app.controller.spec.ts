import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller.js';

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
});
