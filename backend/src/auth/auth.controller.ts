import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsString } from 'class-validator';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

class VerifyTokenDto {
  @IsString()
  token: string;
}

/**
 * Handles Azure AD (Entra ID) and Google Workspace SSO callbacks and JWT verification.
 */
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('azure')
  @UseGuards(AuthGuard('azure-ad'))
  azureLogin() {
    // Passport redirects to Microsoft Entra ID login page
  }

  @Post('azure/callback')
  @UseGuards(AuthGuard('azure-ad'))
  async azureCallback(@Req() req: any, @Res() res: any) {
    const result = await this.authService.loginWithSso(req.user);
    return this.respondWithSsoResult(res, result);
  }

  @Get('google')
  @UseGuards(AuthGuard('google'))
  googleLogin() {
    // Passport redirects to Google Workspace OAuth consent screen
  }

  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  async googleCallback(@Req() req: any, @Res() res: any) {
    const result = await this.authService.loginWithSso(req.user);
    return this.respondWithSsoResult(res, result);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  getCurrentUser(@Req() req: any) {
    return req.user;
  }

  @Post('token/verify')
  @HttpCode(200)
  async verifyToken(@Body() dto: VerifyTokenDto) {
    try {
      const payload = await this.authService.verifyToken(dto.token);
      return { valid: true, user: payload };
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }

  private respondWithSsoResult(
    res: any,
    result: { accessToken: string; user: Record<string, any> },
  ) {
    const frontendUrl = process.env.FRONTEND_URL;
    if (frontendUrl && process.env.SSO_REDIRECT_WITH_TOKEN === 'true') {
      const url = new URL('/auth/callback', frontendUrl);
      url.searchParams.set('token', result.accessToken);
      return res.redirect(url.toString());
    }
    return res.status(200).json(result);
  }
}
