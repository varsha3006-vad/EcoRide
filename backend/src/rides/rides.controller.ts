import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RidesService } from './rides.service';

class CreateRideDto {
  @IsString()
  pickup: string;

  @IsString()
  destination: string;

  @IsString()
  departureTime: string;

  @IsNumber()
  @Min(1)
  @Max(8)
  seatsTotal: number;

  @IsIn(['Electric', 'Hybrid', 'ICE_Gasoline', 'ICE_Diesel'])
  fuelType: 'Electric' | 'Hybrid' | 'ICE_Gasoline' | 'ICE_Diesel';

  @IsOptional()
  @IsBoolean()
  isRecurring?: boolean;

  @IsOptional()
  @IsBoolean()
  isPeakHour?: boolean;
}

class BookRideDto {
  @IsString()
  pickup: string;

  @IsString()
  dropPoint: string;
}

class DecideBookingDto {
  @IsIn(['Accepted', 'Rejected'])
  decision: 'Accepted' | 'Rejected';
}

class CompleteRideDto {
  @IsNumber()
  @Min(0.1)
  distanceKm: number;
}

class TriggerSosDto {
  @IsOptional()
  @IsNumber()
  lat?: number;

  @IsOptional()
  @IsNumber()
  lng?: number;
}

/**
 * REST endpoints for ride publishing, booking approvals, ride completion, and SOS incidents.
 */
@Controller('rides')
@UseGuards(JwtAuthGuard)
export class RidesController {
  constructor(private readonly ridesService: RidesService) {}

  @Get()
  listRides() {
    return this.ridesService.listRides();
  }

  @Post()
  createRide(@Req() req: any, @Body() dto: CreateRideDto) {
    return this.ridesService.createRide(
      { userId: req.user.sub, email: req.user.email, name: req.user.name },
      dto,
    );
  }

  @Get(':id')
  getRide(@Param('id') id: string) {
    return this.ridesService.getRideById(id);
  }

  @Post(':id/book')
  bookSeat(@Param('id') id: string, @Req() req: any, @Body() dto: BookRideDto) {
    return this.ridesService.requestSeat(
      id,
      { userId: req.user.sub, email: req.user.email },
      dto,
    );
  }

  @Patch(':id/requests/:requestId')
  decideBooking(
    @Param('id') id: string,
    @Param('requestId') requestId: string,
    @Req() req: any,
    @Body() dto: DecideBookingDto,
  ) {
    return this.ridesService.decideBookingRequest(
      id,
      requestId,
      { userId: req.user.sub, email: req.user.email },
      dto.decision,
    );
  }

  @Post(':id/complete')
  completeRide(@Param('id') id: string, @Req() req: any, @Body() dto: CompleteRideDto) {
    return this.ridesService.completeRide(
      id,
      { userId: req.user.sub, email: req.user.email },
      dto.distanceKm,
    );
  }

  @Post(':id/sos')
  triggerSos(@Param('id') id: string, @Req() req: any, @Body() dto: TriggerSosDto) {
    return this.ridesService.recordSosAlert(
      id,
      { userId: req.user.sub, email: req.user.email },
      dto,
    );
  }

  @Get(':id/sos')
  getSosIncidents(@Param('id') id: string) {
    return this.ridesService.getSosIncidentsForRide(id);
  }
}
