import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { cursorQuery } from '../common/pagination.js';
import { acceptBody, rfqBody } from './rfqs.schemas.js';
import { RfqsService } from './rfqs.service.js';

const uuid = z.uuid();
const listQuery = z.object(cursorQuery);

/** The buyer's own quote requests. Any signed-in customer can ask; business accounts are linked to their company. */
@Controller('rfqs')
export class RfqsController {
  constructor(private readonly rfqs: RfqsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body({ schema: rfqBody }) body: z.infer<typeof rfqBody>) {
    return this.rfqs.create(user.id, body);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query({ schema: listQuery }) query: z.infer<typeof listQuery>) {
    return this.rfqs.listMine(user.id, query.limit, query.cursor);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', { schema: uuid }) id: string) {
    return this.rfqs.getMine(user.id, id);
  }

  @Post(':id/accept')
  @HttpCode(200)
  accept(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: acceptBody }) body: z.infer<typeof acceptBody>,
  ) {
    return this.rfqs.accept(user.id, id, body.quoteVersionId, body.addressId);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('id', { schema: uuid }) id: string) {
    return this.rfqs.cancelMine(user.id, id);
  }
}
