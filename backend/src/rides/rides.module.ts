import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EsgModule } from '../esg/esg.module';
import { UsersModule } from '../users/users.module';
import { RidesController } from './rides.controller';
import { RidesGateway } from './rides.gateway';
import { RidesService } from './rides.service';

@Module({
  imports: [AuthModule, EsgModule, UsersModule],
  controllers: [RidesController],
  providers: [RidesService, RidesGateway],
  exports: [RidesService],
})
export class RidesModule {}
