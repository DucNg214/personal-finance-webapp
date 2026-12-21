import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { createHash, randomUUID } from 'node:crypto';
import { BusinessException } from '../common/exceptions/business.exception.js';
import { ErrorCode } from '../common/exceptions/error-codes.enum.js';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';
import { LoginDto } from './dto/login.dto.js';
import { LogoutDto } from './dto/logout.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { RegisterDto } from './dto/register.dto.js';

interface RefreshTokenPayload {
  sub: number;
  email: string;
  tokenId: string;
  version: number;
}

@Injectable()
export class AuthService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlSeconds: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {
    this.accessSecret =
      this.configService.getOrThrow<string>('JWT_ACCESS_SECRET');
    this.refreshSecret =
      this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');
    if (
      (process.env.APP_ENV ?? process.env.NODE_ENV) === 'production' &&
      ([this.accessSecret, this.refreshSecret].some(
        (s) => s.length < 32 || s.includes('change-in-production'),
      ) ||
        this.accessSecret === this.refreshSecret)
    )
      throw new Error('Cần hai JWT secret riêng, mỗi secret ít nhất 32 ký tự');
    this.accessTtlSeconds = this.parseDurationToSeconds(
      this.configService.get<string>('JWT_ACCESS_EXPIRES_IN', '15m'),
      15 * 60,
    );
    this.refreshTtlSeconds = this.parseDurationToSeconds(
      this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '7d'),
      7 * 24 * 60 * 60,
    );
  }

  async register(dto: RegisterDto) {
    const normalizedEmail = dto.email.trim().toLowerCase();

    const existingUser = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (existingUser) {
      throw new BusinessException(
        ErrorCode.EMAIL_ALREADY_EXISTS,
        'Email đã được đăng ký',
        HttpStatus.CONFLICT,
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const user = await this.prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        fullName: dto.fullName.trim(),
        currency: dto.currency?.trim().toUpperCase() || 'VND',
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        currency: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return user;
  }

  async login(dto: LoginDto, ip: string) {
    const normalizedEmail = dto.email.trim().toLowerCase();

    const emailKey = createHash('sha256').update(normalizedEmail).digest('hex');
    const [ipAttempts, accountAttempts] = await Promise.all([
      this.redisService.countWindow('login:ip:' + ip, 60),
      this.redisService.countWindow('login:account:' + emailKey, 60),
    ]);
    if (ipAttempts > 20 || accountAttempts > 10)
      throw new BusinessException(
        ErrorCode.BAD_REQUEST,
        'Vui lòng thử lại sau một phút',
        429,
      );
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      throw new BusinessException(
        ErrorCode.INVALID_CREDENTIALS,
        'Email hoặc mật khẩu không chính xác',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const isPasswordValid = await bcrypt.compare(
      dto.password,
      user.passwordHash,
    );

    if (!isPasswordValid) {
      throw new BusinessException(
        ErrorCode.INVALID_CREDENTIALS,
        'Email hoặc mật khẩu không chính xác',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const tokens = await this.issueTokenPair(
      user.id,
      user.email,
      user.sessionVersion,
    );

    return {
      ...tokens,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        currency: user.currency,
      },
    };
  }

  async refresh(dto: RefreshTokenDto) {
    let payload: RefreshTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(
        dto.refreshToken,
        { secret: this.refreshSecret },
      );
    } catch {
      throw new BusinessException(
        ErrorCode.TOKEN_INVALID_OR_EXPIRED,
        'Refresh token không hợp lệ hoặc đã hết hạn',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const redisKey = this.refreshTokenKey(payload.sub, payload.tokenId);
    const exists = await this.redisService.del(redisKey);
    const account = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { sessionVersion: true },
    });

    if (
      !exists ||
      !account ||
      account.sessionVersion !== (payload.version ?? 0)
    ) {
      throw new BusinessException(
        ErrorCode.TOKEN_INVALID_OR_EXPIRED,
        'Refresh token đã bị thu hồi hoặc không tồn tại',
        HttpStatus.UNAUTHORIZED,
      );
    }

    return this.issueTokenPair(
      payload.sub,
      payload.email,
      account.sessionVersion,
    );
  }

  async logout(user: AuthenticatedUser, dto: LogoutDto) {
    if (dto.refreshToken) {
      try {
        const refreshPayload =
          await this.jwtService.verifyAsync<RefreshTokenPayload>(
            dto.refreshToken,
            { secret: this.refreshSecret },
          );
        if (refreshPayload.sub === user.id) {
          await this.redisService.del(
            this.refreshTokenKey(refreshPayload.sub, refreshPayload.tokenId),
          );
        }
      } catch {
        // Ignore invalid/expired refresh token during logout
      }
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    const remainingTtl = Math.max(user.exp - nowSeconds, 1);

    await this.redisService.set(`blacklist:${user.jti}`, '1', remainingTtl);

    return { loggedOut: true };
  }

  private async issueTokenPair(userId: number, email: string, version: number) {
    const jti = randomUUID();
    const tokenId = randomUUID();

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        { sub: userId, email, jti, version },
        { secret: this.accessSecret, expiresIn: this.accessTtlSeconds },
      ),
      this.jwtService.signAsync(
        { sub: userId, email, tokenId, version },
        { secret: this.refreshSecret, expiresIn: this.refreshTtlSeconds },
      ),
    ]);

    await this.redisService.set(
      this.refreshTokenKey(userId, tokenId),
      '1',
      this.refreshTtlSeconds,
    );

    return {
      accessToken,
      refreshToken,
    };
  }

  private refreshTokenKey(userId: number, tokenId: string): string {
    return `refresh_token:${userId}:${tokenId}`;
  }

  private parseDurationToSeconds(raw: string, fallbackSeconds: number): number {
    const trimmed = raw.trim();
    const match = /^(\d+)([smhd]?)$/i.exec(trimmed);
    if (!match) {
      return fallbackSeconds;
    }

    const value = Number(match[1]);
    const unit = match[2].toLowerCase();

    switch (unit) {
      case 's':
      case '':
        return value;
      case 'm':
        return value * 60;
      case 'h':
        return value * 60 * 60;
      case 'd':
        return value * 24 * 60 * 60;
      default:
        return fallbackSeconds;
    }
  }
}
