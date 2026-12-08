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
import { isStaff, permissionsFor } from './permissions.js';
import { UsersRepository } from './users.repository.js';

/**
 * Browsers keep the refresh token in an HttpOnly cookie that scripts can't read. They opt in with the
 * `X-Client: web` header, which also forces a CORS preflight, so other sites can't trigger refreshes.
 * Native apps send and receive the refresh token in the body and keep it in OS secure storage.
 */
const COOKIE_PATH = '/api/v1/auth';
/** Cookie clients and their cookie names. The admin portal has its own, so a staff session never leaks into the shop. */
const COOKIE_CLIENTS: Record<string, string> = { web: 'zp_rt', admin: 'zp_admin_rt' };
const cookieFor = (client: string | undefined) => (client ? COOKIE_CLIENTS[client] : undefined);

function readCookie(header: string | undefined, name: string) {
  for (const part of (header ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

type Tokens = { accessToken: string; refreshToken?: string };

function deliver<T extends Tokens>(res: Response, client: string | undefined, tokens: T) {
  const cookie = cookieFor(client);
  if (!cookie || !tokens.refreshToken) return tokens;
  res.cookie(cookie, tokens.refreshToken, {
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
const staffOnly = () =>
  new AppError(HttpStatus.FORBIDDEN, 'STAFF_ONLY', 'This portal is for Zolo staff. Sign in on the shop instead.');
const sessionExpired = () =>
  new AppError(HttpStatus.UNAUTHORIZED, 'SESSION_EXPIRED', 'Your session has ended. Please sign in again.');

@Controller('auth')
export class AuthController {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly tokens: TokenService,
    private readonly users: UsersRepository,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('register')
  async register(
    @Body({ schema: registerSchema }) body: RegisterInput,
    @Headers('x-client') client: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (client === 'admin') throw staffOnly(); // staff accounts are created by an admin, never self-registered
    const user = await this.credentials.register(body);
    return deliver(res, client, { user, ...(await this.tokens.issue(user.id, { method: 'password' })) });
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
    if (client === 'admin' && !isStaff(user.role)) throw staffOnly();
    return deliver(res, client, { user, ...(await this.tokens.issue(user.id, { method: 'password' })) });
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
    const name = cookieFor(client);
    const token = body.refreshToken ?? (name ? readCookie(cookie, name) : undefined);
    if (!token) throw sessionExpired();
    try {
      return deliver(res, client, await this.tokens.refresh(token));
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
    const name = cookieFor(client);
    const token = body.refreshToken ?? (name ? readCookie(cookie, name) : undefined);
    if (token) await this.tokens.revoke(token);
    if (name) res.clearCookie(name, { path: COOKIE_PATH });
  }

  /** The signed-in user with their role's permissions and, for business accounts, their organisation. */
  @Get('me')
  async me(@CurrentUser() user: AuthUser) {
    const { membership, ...profile } = await this.users.profile(user.id);
    return {
      user: profile,
      organisation: membership ? { ...membership.organisation, memberRole: membership.role } : null,
      permissions: permissionsFor(user.role),
      isStaff: isStaff(user.role),
    };
  }
}
