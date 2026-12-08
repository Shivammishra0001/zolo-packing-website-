import { z } from 'zod';
import { cursorQuery } from '../common/pagination.js';

export const productListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(80).optional(),
  material: z.string().trim().max(60).optional(),
  minPrice: z.coerce.number().int().min(0).optional(), // paise
  maxPrice: z.coerce.number().int().min(0).optional(), // paise
  sort: z.enum(['newest', 'price_asc', 'price_desc', 'name']).default('newest'),
  ...cursorQuery,
});
export type ProductListQuery = z.infer<typeof productListQuery>;
