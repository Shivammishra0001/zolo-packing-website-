import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from './auth.types.js';

const publicFields = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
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

  create(data: { name: string; email?: string; phone?: string; passwordHash: string }): Promise<AuthUser> {
    return this.prisma.user.create({ data, select: publicFields });
  }

  updatePasswordHash(id: string, passwordHash: string) {
    return this.prisma.user.update({ where: { id }, data: { passwordHash } });
  }
}
