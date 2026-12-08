import { Controller, Get, Module } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service.js';

@Public()
@Controller('releases')
export class ReleasesController {
  constructor(private readonly prisma: PrismaService) {}

  /** The active signed Android build, or { release: null } when none has been published. */
  @Get('android')
  async android() {
    const release = await this.prisma.appRelease.findFirst({
      where: { platform: 'android', isActive: true },
      orderBy: { versionCode: 'desc' },
      select: {
        versionName: true,
        versionCode: true,
        fileUrl: true,
        sizeBytes: true,
        sha256: true,
        minAndroidVersion: true,
        releaseNotes: true,
        publishedAt: true,
      },
    });
    return { release };
  }
}

@Module({ controllers: [ReleasesController] })
export class ReleasesModule {}
