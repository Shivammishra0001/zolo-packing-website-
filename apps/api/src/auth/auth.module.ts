import { Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { config } from '../config.js';
import { AuthController } from './auth.controller.js';
import { CredentialsService } from './credentials.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { PrismaRefreshTokenStore } from './refresh-token.store.js';
import { UsersRepository } from './users.repository.js';

@Module({
  imports: [
    // Registers a global guard: every route needs a signed-in user unless marked @Public().
    AuthenticationModule.forRoot({
      accessToken: {
        key: config().JWT_SECRET,
        ttl: '15m',
        issuer: 'zolo-api',
        audience: 'zolo-clients',
      },
      refreshToken: { ttl: '30d', absoluteTtl: '90d' },
    }),
  ],
  controllers: [AuthController],
  providers: [UsersRepository, CredentialsService, JwtAuth, PrismaRefreshTokenStore],
  exports: [UsersRepository],
})
export class AuthModule {}
