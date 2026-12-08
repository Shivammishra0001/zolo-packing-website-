import { Injectable } from '@nestjs/common';
import { AuthenticationStorage } from '@nestjs/authentication';
import type { RefreshTokenRecord, RefreshTokenStore } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';

/** Keeps rotating refresh tokens in PostgreSQL so sessions survive restarts and work across instances. */
@Injectable()
export class PrismaRefreshTokenStore implements RefreshTokenStore {
  constructor(
    private readonly prisma: PrismaService,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const row = await this.prisma.refreshToken.findUnique({ where: { id } });
    if (!row) return undefined;
    const record: RefreshTokenRecord = {
      id: row.id,
      familyId: row.familyId,
      userId: row.userId,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      familyExpiresAt: row.familyExpiresAt,
    };
    if (row.usedAt) record.usedAt = row.usedAt;
    if (row.claims) record.claims = row.claims as Record<string, unknown>;
    return record;
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    await this.prisma.$transaction([
      // Keep the table bounded: families past their absolute expiry can never be used again.
      this.prisma.refreshToken.deleteMany({
        where: { familyExpiresAt: { lt: record.createdAt } },
      }),
      this.prisma.revokedTokenFamily.deleteMany({
        where: { familyExpiresAt: { lt: record.createdAt } },
      }),
      this.prisma.refreshToken.create({
        data: {
          id: record.id,
          familyId: record.familyId,
          userId: record.userId,
          createdAt: record.createdAt,
          expiresAt: record.expiresAt,
          familyExpiresAt: record.familyExpiresAt,
          usedAt: record.usedAt ?? null,
          claims: (record.claims as Prisma.InputJsonValue | undefined) ?? undefined,
        },
      }),
    ]);
  }

  /** One conditional write: of several concurrent calls, exactly one wins. */
  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    const result = await this.prisma.refreshToken.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at },
    });
    return result.count === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    const latest = await this.prisma.refreshToken.findFirst({
      where: { familyId },
      orderBy: { familyExpiresAt: 'desc' },
      select: { familyExpiresAt: true },
    });
    // Unknown family: still record it (a far-future expiry), so tokens saved later are refused.
    const familyExpiresAt = latest?.familyExpiresAt ?? new Date(Date.now() + 400 * 86_400_000);
    // Insert-or-ignore (not upsert): concurrent reuse detections revoke the same family at once.
    await this.prisma.revokedTokenFamily.createMany({
      data: [{ familyId, familyExpiresAt }],
      skipDuplicates: true,
    });
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    return (await this.prisma.revokedTokenFamily.count({ where: { familyId } })) > 0;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    const families = await this.prisma.refreshToken.groupBy({
      by: ['familyId'],
      where: { userId },
      _max: { familyExpiresAt: true },
    });
    if (!families.length) return;
    await this.prisma.revokedTokenFamily.createMany({
      data: families.map((f) => ({
        familyId: f.familyId,
        familyExpiresAt: f._max.familyExpiresAt ?? new Date(),
      })),
      skipDuplicates: true,
    });
  }
}
