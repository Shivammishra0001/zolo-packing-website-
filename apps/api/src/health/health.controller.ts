import { Controller, Get, HttpStatus, Module } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { SkipThrottle } from '@nestjs/throttler';
import { AppError } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** The process is up. */
  @Get()
  live() {
    return { status: 'ok' };
  }

  /** The process can reach the database. */
  @Get('ready')
  async ready() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok' };
    } catch {
      throw new AppError(HttpStatus.SERVICE_UNAVAILABLE, 'DB_UNAVAILABLE', 'Database unreachable');
    }
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
