import type { Request } from 'express';
import { ForbiddenException } from '@nestjs/common';

export const REFRESH_COOKIE_NAME = 'fintrack_refresh';

export function getAllowedOrigins(): string[] {
  return (process.env.APP_ORIGINS ?? 'http://localhost,http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: (process.env.APP_ENV ?? process.env.NODE_ENV) === 'production',
    sameSite: 'strict' as const,
    path: '/api/v1/auth',
  };
}

export function readBrowserRefreshToken(req: Request): string | undefined {
  const origin = req.get('origin');
  const allowed = getAllowedOrigins();
  if (
    req.get('x-fintrack-client') !== 'web' ||
    (origin && !allowed.includes(origin))
  ) {
    throw new ForbiddenException();
  }
  const raw = req.headers.cookie
    ?.split(';')
    .map((segment) => segment.trim())
    .find((segment) => segment.startsWith(`${REFRESH_COOKIE_NAME}=`))
    ?.slice(REFRESH_COOKIE_NAME.length + 1);
  if (!raw) return undefined;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
