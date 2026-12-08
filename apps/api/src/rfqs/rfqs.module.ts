import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { RfqsController } from './rfqs.controller.js';
import { RfqsService } from './rfqs.service.js';

@Module({
  imports: [OrdersModule],
  controllers: [RfqsController],
  providers: [RfqsService],
  exports: [RfqsService],
})
export class RfqsModule {}
