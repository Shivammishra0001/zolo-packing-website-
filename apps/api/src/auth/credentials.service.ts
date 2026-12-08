import { Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { conflict, isUniqueViolation } from '../common/errors.js';
import { gstinState, normalizeIndianMobile } from '../addresses/india.js';
import type { RegisterInput } from './auth.schemas.js';
import { UsersRepository } from './users.repository.js';

@Injectable()
export class CredentialsService {
  constructor(
    private readonly users: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async register(input: RegisterInput) {
    try {
      return await this.users.create({
        name: input.name,
        email: input.email,
        phone: input.phone,
        passwordHash: await this.passwordHasher.hash(input.password),
        accountType: input.accountType,
        organisation:
          input.accountType === 'BUSINESS' && input.business
            ? {
                name: input.business.companyName,
                gstin: input.business.gstin,
                stateCode: input.business.gstin ? (gstinState(input.business.gstin) ?? undefined) : undefined,
              }
            : undefined,
      });
    } catch (error) {
      if (isUniqueViolation(error))
        throw conflict('ACCOUNT_EXISTS', 'An account with this email, mobile or GSTIN already exists');
      throw error;
    }
  }

  /** The user, or null when the identifier or password is wrong. Unknown accounts take as long as wrong passwords. */
  async verify(identifier: string, password: string) {
    const phone = normalizeIndianMobile(identifier);
    const lookup = phone ? { phone } : { email: identifier.toLowerCase() };
    const found = await this.users.findCredentials(lookup);
    const valid = await this.passwordHasher.verify(password, found?.passwordHash);
    if (!valid || !found) return null;
    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      await this.users.updatePasswordHash(found.user.id, await this.passwordHasher.hash(password));
    }
    return found.user;
  }
}
