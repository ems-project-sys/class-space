import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { RateLimit } from '../common/guards/rate-limit.guard';
import { AuthService } from './auth.service';
import {
  ForgotPasswordDto,
  LoginDto,
  RefreshTokenDto,
  RegisterDto,
  ResetPasswordDto,
  SsoExchangeDto,
} from './dto/auth.dto';
import { JwtAuthGuard, type AuthenticatedRequest } from './jwt-auth.guard';

@Controller('api/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @RateLimit({ limit: 5, windowMs: 15 * 60 * 1000, keyPrefix: 'auth-register' })
  register(@Body() input: RegisterDto, @Req() req: Request) {
    return this.authService.register(input, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
  }

  @Post('login')
  @RateLimit({ limit: 10, windowMs: 15 * 60 * 1000, keyPrefix: 'auth-login' })
  login(@Body() input: LoginDto, @Req() req: Request) {
    return this.authService.login(input, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
  }

  @Post('refresh')
  @RateLimit({ limit: 20, windowMs: 15 * 60 * 1000, keyPrefix: 'auth-refresh' })
  refresh(@Body() input: RefreshTokenDto, @Req() req: Request) {
    return this.authService.refresh(input.refreshToken, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  logout(@Req() req: AuthenticatedRequest) {
    return this.authService.logout(req.user.sub, req.user.sid);
  }

  @Post('logout-all')
  @UseGuards(JwtAuthGuard)
  logoutAll(@Req() req: AuthenticatedRequest) {
    return this.authService.logoutAll(req.user.sub);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() req: AuthenticatedRequest) {
    return this.authService.getMe(req.user.sub);
  }

  @Post('forgot-password')
  @RateLimit({ limit: 5, windowMs: 15 * 60 * 1000, keyPrefix: 'auth-forgot' })
  forgotPassword(@Body() input: ForgotPasswordDto) {
    return this.authService.requestPasswordReset(input);
  }

  @Post('reset-password')
  @RateLimit({ limit: 5, windowMs: 15 * 60 * 1000, keyPrefix: 'auth-reset' })
  resetPassword(@Body() input: ResetPasswordDto) {
    return this.authService.resetPassword(input);
  }

  @Get('sso/config')
  ssoConfig() {
    return this.authService.getSsoConfig();
  }

  @Post('sso/exchange')
  @RateLimit({ limit: 10, windowMs: 15 * 60 * 1000, keyPrefix: 'auth-sso' })
  ssoExchange(@Body() input: SsoExchangeDto, @Req() req: Request) {
    return this.authService.exchangeSsoCode(input, {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
  }
}