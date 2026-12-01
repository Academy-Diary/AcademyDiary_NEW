import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { DbModule } from './db/db.module.js';

@Module({
  imports: [DbModule],
  controllers: [AppController],
})
export class AppModule {}
