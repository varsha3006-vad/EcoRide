import { Controller, Get, Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { EsgModule } from './esg/esg.module';
import { RidesModule } from './rides/rides.module';
import { UsersModule } from './users/users.module';

@Controller()
export class HealthController {
  @Get('health')
  check() {
    return {
      status: 'ok',
      service: 'ecoride-backend',
      timestamp: new Date().toISOString(),
    };
  }
}

@Module({
  imports: [AuthModule, UsersModule, EsgModule, RidesModule],
  controllers: [HealthController],
})
export class AppModule {}
