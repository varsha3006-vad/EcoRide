import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { IsBoolean, IsIn, IsNumber, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UsersService } from '../users/users.service';
import { EsgService } from './esg.service';

class CalculateEsgDto {
  @IsNumber()
  @Min(0.1)
  distanceKm: number;

  @IsNumber()
  @Min(0)
  passengerCount: number;

  @IsIn(['Electric', 'Hybrid', 'ICE_Gasoline', 'ICE_Diesel'])
  fuelType: 'Electric' | 'Hybrid' | 'ICE_Gasoline' | 'ICE_Diesel';

  @IsNumber()
  @Min(1)
  capacity: number;

  @IsBoolean()
  isRecurring: boolean;

  @IsBoolean()
  isPeakHour: boolean;
}

/**
 * REST endpoints exposing ESG emission factors, calculations, and credit summaries.
 */
@Controller('esg')
@UseGuards(JwtAuthGuard)
export class EsgController {
  constructor(
    private readonly esgService: EsgService,
    private readonly usersService: UsersService,
  ) {}

  @Get('factors')
  getEmissionFactors() {
    return {
      singleOccupancyKgPerKm: 0.171,
      carpoolBaseKgPerKm: 0.052,
      propulsionMultipliers: {
        Electric: 0.0,
        Hybrid: 0.35,
        ICE_Gasoline: 1.0,
        ICE_Diesel: 1.1,
      },
      creditRules: {
        perKm: 1.2,
        evBonus: 25,
        hybridBonus: 15,
        highOccupancyBonus: 10,
        recurringBonus: 15,
        peakHourBonus: 10,
      },
    };
  }

  @Post('calculate')
  calculate(@Body() dto: CalculateEsgDto) {
    return this.esgService.calculateRideEsgImpact(
      dto.distanceKm,
      dto.passengerCount,
      { fuelType: dto.fuelType, capacity: dto.capacity },
      dto.isRecurring,
      dto.isPeakHour,
    );
  }

  @Get('credits/me')
  async getMyCredits(@Req() req: any) {
    const user = await this.usersService.findById(req.user.sub);
    return {
      userId: user.id,
      credits: user.credits,
      carbonSavedKg: user.carbonSaved,
      esgScore: user.esgScore,
    };
  }
}
