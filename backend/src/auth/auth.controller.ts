import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface.js';
import {
  REFRESH_COOKIE_NAME,
  readBrowserRefreshToken,
  refreshCookieOptions,
} from './auth-cookie.js';
import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';
import { LogoutDto } from './dto/logout.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { RegisterDto } from './dto/register.dto.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const web = req.get('x-fintrack-client') === 'web';
    if (web) {
      readBrowserRefreshToken(req);
    }
    const { refreshToken, ...data } = await this.authService.login(
      dto,
      req.ip ?? 'unknown',
    );
    if (!web) {
      return { ...data, refreshToken };
    }
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      ...refreshCookieOptions(),
      maxAge: 7 * 86400000,
    });
    return data;
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const web = req.get('x-fintrack-client') === 'web';
    const token = web
      ? readBrowserRefreshToken(req)
      : (req.body as RefreshTokenDto)?.refreshToken;
    if (typeof token !== 'string' || !token) {
      throw new UnauthorizedException();
    }
    const result = await this.authService.refresh({ refreshToken: token });
    if (!web) {
      return result;
    }
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, {
      ...refreshCookieOptions(),
      maxAge: 7 * 86400000,
    });
    return { accessToken: result.accessToken };
  }

  @Post('logout')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  logout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: LogoutDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (req.get('x-fintrack-client') === 'web') {
      dto = { refreshToken: readBrowserRefreshToken(req) };
      res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions());
    }
    return this.authService.logout(user, dto);
  }
}
