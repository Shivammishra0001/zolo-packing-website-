import { Injectable } from '@nestjs/common';
import { AuthenticationRegistry, JwtBearerProvider } from '@nestjs/authentication';
import type { JwtClaims } from '@nestjs/authentication';
import type { AuthUser } from './auth.types.js';
import { UsersRepository } from './users.repository.js';

/** Bearer access tokens. The user (and role) is loaded on every request, never trusted from the token. */
@Injectable()
export class JwtAuth extends JwtBearerProvider<AuthUser> {
  constructor(
    private readonly users: UsersRepository,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this, { order: 1 });
  }

  protected validate({ sub }: JwtClaims) {
    return sub ? this.users.findActiveById(sub) : null;
  }
}
