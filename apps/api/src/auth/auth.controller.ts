import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Post, Res } from '@nestjs/common';
import { CurrentUser, Public, RefreshTokenError, TokenService } from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { AppError } from '../common/errors.js';
import {
  type LoginInput,
  loginSchema,
  optionalRefreshSchema,
  type RegisterInput,
  registerSchema,
} from './auth.schemas.js';
import type { AuthUser } from './auth.types.js';
import { CredentialsService } from './credentials.service.js';

/**
 * Browsers keep the refresh token in an HttpOnly cookie that scripts can't read. They opt in with the
 * `X-Client: web` header, which also forces a CORS preflight, so other sites can't trigger refreshes.
 * Native apps send and receive the refresh token in the body and keep it in OS secure storage.
 */
const REFRESH_COOKIE = 'zp_rt';
const COOKIE_PATH = '/api/v1/auth';

function readCookie(header: string | undefined, name: string) {
  for (const part of (header ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

type Tokens = { accessToken: string; refreshToken?: string };

function deliver<T extends Tokens>(res: Response, isWeb: boolean, tokens: T) {
  if (!isWeb || !tokens.refreshToken) return tokens;
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: COOKIE_PATH,
    maxAge: 30 * 86_400_000,
  });
  const { refreshToken: _omit, ...rest } = tokens;
  return rest;
}

const invalidCredentials = () =>
  new AppError(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS', 'Email/mobile or password is incorrect');
const sessionExpired = () =>
  new AppError(HttpStatus.UNAUTHORIZED, 'SESSION_EXPIRED', 'Your session has ended. Please sign in again.');

@Controller('auth')
export class AuthController {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly tokens: TokenService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('register')
  async register(
    @Body({ schema: registerSchema }) body: RegisterInput,
    @Headers('x-client') client: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.credentials.register(body);
    return deliver(res, client === 'web', { user, ...(await this.tokens.issue(user.id, { method: 'password' })) });
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  async login(
    @Body({ schema: loginSchema }) body: LoginInput,
    @Headers('x-client') client: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.credentials.verify(body.identifier, body.password);
    if (!user) throw invalidCredentials();
    return deliver(res, client === 'web', { user, ...(await this.tokens.issue(user.id, { method: 'password' })) });
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Body({ schema: optionalRefreshSchema }) body: { refreshToken?: string },
    @Headers('x-client') client: string | undefined,
    @Headers('cookie') cookie: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const isWeb = client === 'web';
    const token = body.refreshToken ?? (isWeb ? readCookie(cookie, REFRESH_COOKIE) : undefined);
    if (!token) throw sessionExpired();
    try {
      return deliver(res, isWeb, await this.tokens.refresh(token));
    } catch (error) {
      if (error instanceof RefreshTokenError) throw sessionExpired();
      throw error;
    }
  }

  /** Signs this device out. Same answer for unknown tokens (RFC 7009). */
  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Body({ schema: optionalRefreshSchema }) body: { refreshToken?: string },
    @Headers('x-client') client: string | undefined,
    @Headers('cookie') cookie: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const isWeb = client === 'web';
    const token = body.refreshToken ?? (isWeb ? readCookie(cookie, REFRESH_COOKIE) : undefined);
    if (token) await this.tokens.revoke(token);
    if (isWeb) res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return { user };
  }
}
