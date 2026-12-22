import { Body, Controller, Get, Param, Patch, Req, UseGuards } from '@nestjs/common';
import { IsOptional, IsString } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UsersService } from './users.service';

class UpdateProfileDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  department?: string;

  @IsOptional()
  @IsString()
  designation?: string;

  @IsOptional()
  @IsString()
  office?: string;
}

/**
 * REST endpoints for corporate employee profiles and ESG credit balances.
 */
@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  getMe(@Req() req: any) {
    return this.usersService.findById(req.user.sub);
  }

  @Patch('me')
  updateMe(@Req() req: any, @Body() body: UpdateProfileDto) {
    return this.usersService.updateProfile(req.user.sub, body);
  }

  @Get()
  listEmployees() {
    return this.usersService.listAll();
  }

  @Get(':id/credits')
  async getCredits(@Param('id') id: string) {
    const profile = await this.usersService.findById(id);
    return {
      userId: profile.id,
      email: profile.email,
      credits: profile.credits,
      carbonSavedKg: profile.carbonSaved,
      esgScore: profile.esgScore,
    };
  }
}
