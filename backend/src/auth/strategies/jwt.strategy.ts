import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { ErrorCode } from '../../common/exceptions/error-codes.enum.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { RedisService } from '../../redis/redis.service.js';

import {PrismaService} from '../../prisma/prisma.service.js';
export interface AccessTokenPayload {
  version?:number;
  sub: number;
  email: string;
  jti: string;
  iat?: number;
  exp: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: ConfigService,private readonly prisma:PrismaService,
    private readonly redisService: RedisService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  async validate(payload: AccessTokenPayload): Promise<AuthenticatedUser> {
    const isBlacklisted = await this.redisService.exists(
      `blacklist:${payload.jti}`,
    );

    const account=await this.prisma.user.findUnique({where:{id:payload.sub},select:{sessionVersion:true}});
    if (isBlacklisted || !account || account.sessionVersion!==(payload.version??0)) {
      throw new BusinessException(
        ErrorCode.TOKEN_INVALID_OR_EXPIRED,
        'Token đã bị thu hồi',
        HttpStatus.UNAUTHORIZED,
      );
    }

    return {
      id: payload.sub,
      email: payload.email,
      jti: payload.jti,
      exp: payload.exp,
    };
  }
}
