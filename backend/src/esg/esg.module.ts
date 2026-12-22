import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { EsgController } from './esg.controller';
import { EsgService } from './esg.service';

@Module({
  imports: [UsersModule],
  controllers: [EsgController],
  providers: [EsgService],
  exports: [EsgService],
})
export class EsgModule {}
