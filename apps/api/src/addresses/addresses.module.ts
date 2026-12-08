import { Module } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { Controller, Get } from '@nestjs/common';
import { AddressesController } from './addresses.controller.js';
import { INDIAN_STATES } from './india.js';

@Public()
@Controller('meta')
class MetaController {
  @Get('states')
  states() {
    return {
      items: Object.entries(INDIAN_STATES).map(([code, name]) => ({
        code,
        name,
      })),
    };
  }
}

@Module({ controllers: [AddressesController, MetaController] })
export class AddressesModule {}
