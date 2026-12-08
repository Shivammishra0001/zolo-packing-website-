import { Controller, Get, Param, Query } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { z } from 'zod';
import { type ProductListQuery, productListQuery } from './catalogue.schemas.js';
import { CatalogueService } from './catalogue.service.js';

const slug = z.string().regex(/^[a-z0-9-]{1,120}$/);

@Public()
@Controller()
export class CatalogueController {
  constructor(private readonly catalogue: CatalogueService) {}

  @Get('products')
  list(@Query({ schema: productListQuery }) query: ProductListQuery) {
    return this.catalogue.listProducts(query);
  }

  @Get('products/:slug')
  get(@Param('slug', { schema: slug }) productSlug: string) {
    return this.catalogue.getProduct(productSlug);
  }

  @Get('categories')
  async categories() {
    const rows = await this.catalogue.listCategories();
    return {
      items: rows.map(({ _count, ...c }) => ({
        ...c,
        productCount: _count.products,
      })),
    };
  }
}
