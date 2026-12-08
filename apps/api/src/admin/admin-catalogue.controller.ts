import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { PermissionsGuard, RequirePermission } from '../auth/permissions.js';
import { cursorQuery } from '../common/pagination.js';
import { productBody, productPatch, skuBody, skuPatch, stockBody } from './admin-catalogue.schemas.js';
import { AdminCatalogueService } from './admin-catalogue.service.js';

const uuid = z.uuid();
const listQuery = z.object({
  ...cursorQuery,
  q: z.string().trim().max(120).optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).optional(),
});
const skuSearch = z.object({ q: z.string().trim().min(1).max(80) });

@Controller('admin')
@UseGuards(PermissionsGuard)
export class AdminCatalogueController {
  constructor(private readonly catalogue: AdminCatalogueService) {}

  @Get('products')
  @RequirePermission('catalogue.manage')
  list(@Query({ schema: listQuery }) query: z.infer<typeof listQuery>) {
    return this.catalogue.list(query);
  }

  @Get('products/:id')
  @RequirePermission('catalogue.manage')
  get(@Param('id', { schema: uuid }) id: string) {
    return this.catalogue.get(id);
  }

  @Post('products')
  @RequirePermission('catalogue.manage')
  create(@CurrentUser() user: AuthUser, @Body({ schema: productBody }) body: z.infer<typeof productBody>) {
    return this.catalogue.create(user.id, body);
  }

  @Patch('products/:id')
  @RequirePermission('catalogue.manage')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: productPatch }) body: z.infer<typeof productPatch>,
  ) {
    return this.catalogue.update(user.id, id, body);
  }

  @Post('products/:id/skus')
  @RequirePermission('catalogue.manage')
  addSku(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: skuBody }) body: z.infer<typeof skuBody>,
  ) {
    return this.catalogue.addSku(user.id, id, body);
  }

  @Patch('skus/:id')
  @RequirePermission('catalogue.manage')
  updateSku(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: skuPatch }) body: z.infer<typeof skuPatch>,
  ) {
    return this.catalogue.updateSku(user.id, id, body);
  }

  @Post('skus/:id/stock')
  @RequirePermission('catalogue.manage')
  adjustStock(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: stockBody }) body: z.infer<typeof stockBody>,
  ) {
    return this.catalogue.adjustStock(user.id, id, body);
  }

  @Get('skus')
  @RequirePermission('catalogue.manage', 'rfqs.quote')
  searchSkus(@Query({ schema: skuSearch }) query: z.infer<typeof skuSearch>) {
    return this.catalogue.searchSkus(query.q);
  }

  @Get('warehouses')
  @RequirePermission('catalogue.manage')
  warehouses() {
    return this.catalogue.warehouses();
  }

  @Get('categories')
  @RequirePermission('catalogue.manage')
  categories() {
    return this.catalogue.categories();
  }
}
