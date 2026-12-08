import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from './auth.types.js';

const publicFields = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  accountType: true,
} as const;

/** The only place that reads password hashes. Everything else gets an AuthUser. */
@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findActiveById(id: string): Promise<AuthUser | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return Promise.resolve(null);
    return this.prisma.user.findFirst({
      where: { id, isActive: true },
      select: publicFields,
    });
  }

  async findCredentials(identifier: { email?: string; phone?: string }) {
    const where = identifier.email ? { email: identifier.email } : { phone: identifier.phone };
    const row = await this.prisma.user.findFirst({
      where: { ...where, isActive: true },
      select: { ...publicFields, passwordHash: true },
    });
    if (!row) return null;
    const { passwordHash, ...user } = row;
    return { user: user as AuthUser, passwordHash };
  }

  /** Creates the user, and for a business account its organisation with the user as owner, in one write. */
  create(data: {
    name: string;
    email?: string;
    phone?: string;
    passwordHash: string;
    accountType: 'PERSONAL' | 'BUSINESS';
    organisation?: { name: string; gstin?: string; stateCode?: string };
  }): Promise<AuthUser> {
    const { organisation, ...user } = data;
    return this.prisma.user.create({
      data: {
        ...user,
        ...(organisation && { membership: { create: { role: 'OWNER', organisation: { create: organisation } } } }),
      },
      select: publicFields,
    });
  }

  /** The profile the apps show: role, permissions and (for business accounts) the organisation. */
  profile(id: string) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id },
      select: {
        ...publicFields,
        membership: {
          select: { role: true, organisation: { select: { id: true, name: true, gstin: true, stateCode: true } } },
        },
      },
    });
  }

  updatePasswordHash(id: string, passwordHash: string) {
    return this.prisma.user.update({ where: { id }, data: { passwordHash } });
  }
}
