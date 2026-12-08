import { Module } from '@nestjs/common';
import { CatalogueModule } from '../catalogue/catalogue.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { RfqsModule } from '../rfqs/rfqs.module.js';
import { AdminCatalogueController } from './admin-catalogue.controller.js';
import { AdminCatalogueService } from './admin-catalogue.service.js';
import { AdminOrdersController } from './admin-orders.controller.js';
import { AdminPeopleController } from './admin-people.controller.js';
import { AdminRfqsController } from './admin-rfqs.controller.js';
import { DashboardController } from './dashboard.controller.js';

/** Staff routes under /admin. Every handler declares the permission it needs (see auth/permissions.ts). */
@Module({
  imports: [CatalogueModule, OrdersModule, RfqsModule],
  controllers: [
    DashboardController,
    AdminOrdersController,
    AdminCatalogueController,
    AdminPeopleController,
    AdminRfqsController,
  ],
  providers: [AdminCatalogueService],
})
export class AdminModule {}
