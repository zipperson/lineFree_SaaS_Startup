import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { BrowseService } from './browse.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';

/**
 * Any authenticated account can browse businesses (customers use this to
 * discover queues/resources to join/book).
 */
@Controller('businesses')
@UseGuards(JwtAuthGuard)
export class BrowseController {
  constructor(private readonly browse: BrowseService) {}

  @Get()
  list() {
    return this.browse.listBusinesses();
  }

  @Get(':id')
  getOne(@Param('id') id: string) {
    return this.browse.getBusiness(id);
  }
}
