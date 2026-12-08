import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { PermissionsGuard, RequirePermission } from '../auth/permissions.js';
import { cursorQuery } from '../common/pagination.js';
import { declineBody, quoteBody } from '../rfqs/rfqs.schemas.js';
import { RfqsService } from '../rfqs/rfqs.service.js';

const uuid = z.uuid();
const listQuery = z.object({
  ...cursorQuery,
  status: z.enum(['SUBMITTED', 'QUOTED', 'ACCEPTED', 'DECLINED', 'CANCELLED']).optional(),
});

@Controller('admin/rfqs')
@UseGuards(PermissionsGuard)
export class AdminRfqsController {
  constructor(private readonly rfqs: RfqsService) {}

  @Get()
  @RequirePermission('rfqs.view')
  list(@Query({ schema: listQuery }) query: z.infer<typeof listQuery>) {
    return this.rfqs.list({ status: query.status }, query.limit, query.cursor);
  }

  @Get(':id')
  @RequirePermission('rfqs.view')
  get(@Param('id', { schema: uuid }) id: string) {
    return this.rfqs.get(id);
  }

  @Post(':id/quotes')
  @RequirePermission('rfqs.quote')
  quote(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: quoteBody }) body: z.infer<typeof quoteBody>,
  ) {
    return this.rfqs.issueQuote(id, user.id, body);
  }

  @Post(':id/decline')
  @HttpCode(200)
  @RequirePermission('rfqs.quote')
  decline(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: declineBody }) body: z.infer<typeof declineBody>,
  ) {
    return this.rfqs.decline(id, user.id, body.reason);
  }
}
