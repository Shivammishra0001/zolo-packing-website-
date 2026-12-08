import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdminModule } from './admin/admin.module.js';
import { AuditModule } from './audit/audit.service.js';
import { AddressesModule } from './addresses/addresses.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CartModule } from './cart/cart.module.js';
import { CatalogueModule } from './catalogue/catalogue.module.js';
import { CheckoutModule } from './checkout/checkout.module.js';
import { HttpErrorFilter } from './common/http-error.filter.js';
import { HealthModule } from './health/health.controller.js';
import { OrdersModule } from './orders/orders.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RfqsModule } from './rfqs/rfqs.module.js';
import { ReleasesModule } from './releases/releases.controller.js';
import { WishlistModule } from './wishlist/wishlist.module.js';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: Number(process.env.THROTTLE_LIMIT ?? 300) }],
    }),
    AuthModule, // first: its global guard sets the user
    HealthModule,
    CatalogueModule,
    CartModule,
    WishlistModule,
    AddressesModule,
    CheckoutModule,
    OrdersModule,
    PaymentsModule,
    ReleasesModule,
    RfqsModule,
    AdminModule,
  ],
  providers: [
    ThrottlerGuard,
    { provide: APP_GUARD, useExisting: ThrottlerGuard }, // useExisting lets tests replace it
    { provide: APP_FILTER, useClass: HttpErrorFilter },
  ],
})
export class AppModule {}
