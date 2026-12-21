import { HttpStatus, Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { BusinessException } from '../common/exceptions/business.exception.js';
import { ErrorCode } from '../common/exceptions/error-codes.enum.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';

const USER_PUBLIC_SELECT = {
  id: true,
  email: true,
  fullName: true,
  currency: true,
  createdAt: true,
  updatedAt: true,
} as const;

import {RedisService} from '../redis/redis.service.js';
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService,private readonly redis:RedisService) {}

  async getMe(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: USER_PUBLIC_SELECT,
    });

    if (!user) {
      throw new BusinessException(
        ErrorCode.UNAUTHORIZED,
        'Tài khoản không tồn tại',
        HttpStatus.UNAUTHORIZED,
      );
    }

    return user;
  }

  async updateProfile(userId: number, dto: UpdateProfileDto) {
    await this.getMe(userId);

    const profile=await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
        ...(dto.currency !== undefined
          ? { currency: dto.currency.trim().toUpperCase() }
          : {}),
      },
      select: USER_PUBLIC_SELECT,
    });
    await this.redis.delByPattern(`cache:analytics:${userId}:*`);return profile;
  }

  async changePassword(userId: number, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    });

    if (!user) {
      throw new BusinessException(
        ErrorCode.UNAUTHORIZED,
        'Tài khoản không tồn tại',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const isMatch = await bcrypt.compare(
      dto.currentPassword,
      user.passwordHash,
    );

    if (!isMatch) {
      throw new BusinessException(
        ErrorCode.INVALID_CURRENT_PASSWORD,
        'Mật khẩu hiện tại không chính xác',
        HttpStatus.BAD_REQUEST,
      );
    }

    const newHash = await bcrypt.hash(dto.newPassword, 10);

    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash,sessionVersion:{increment:1} },
    });

    return { passwordChanged: true };
  }
}
