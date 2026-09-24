import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CatalogService } from './catalog.service.js';
import {
  CreateResourceDto,
  CreateServiceDto,
  UpdateResourceDto,
  UpdateServiceDto,
} from './dto/catalog.dto.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { StaffOnly } from '../auth/decorators/account-type.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { isStaff } from '../auth/auth.types.js';

// Staff-only CRUD for the Services Manager (services + bookable resources).
@Controller('catalog')
@UseGuards(JwtAuthGuard, RolesGuard)
@StaffOnly()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  // ----- Services ----------------------------------------------------------

  @Get('services')
  listServices(@CurrentUser() user: AuthUser) {
    if (!isStaff(user)) return [];
    return this.catalog.listServices(user.businessId);
  }

  @Post('services')
  createService(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateServiceDto,
  ) {
    if (!isStaff(user)) return null;
    return this.catalog.createService(user.businessId, dto);
  }

  @Patch('services/:id')
  updateService(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateServiceDto,
  ) {
    if (!isStaff(user)) return null;
    return this.catalog.updateService(user.businessId, id, dto);
  }

  @Delete('services/:id')
  deleteService(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.catalog.deleteService(user.businessId, id);
  }

  // ----- Resources ---------------------------------------------------------

  @Get('resources')
  listResources(@CurrentUser() user: AuthUser) {
    if (!isStaff(user)) return [];
    return this.catalog.listResources(user.businessId);
  }

  @Post('resources')
  createResource(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateResourceDto,
  ) {
    if (!isStaff(user)) return null;
    return this.catalog.createResource(user.businessId, dto);
  }

  @Patch('resources/:id')
  updateResource(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateResourceDto,
  ) {
    if (!isStaff(user)) return null;
    return this.catalog.updateResource(user.businessId, id, dto);
  }

  @Delete('resources/:id')
  deleteResource(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!isStaff(user)) return null;
    return this.catalog.deleteResource(user.businessId, id);
  }
}
