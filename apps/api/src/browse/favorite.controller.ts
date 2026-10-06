import {
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { BrowseService } from './browse.service.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { CustomerOnly } from '../auth/decorators/account-type.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import type { AuthUser } from '../auth/auth.types.js';
import { isCustomer } from '../auth/auth.types.js';

/** Customer favorites: list, add, remove. */
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class FavoriteController {
  constructor(private readonly browse: BrowseService) {}

  // Full business cards for the Favorites view.
  @CustomerOnly()
  @Get('me/favorites')
  list(@CurrentUser() user: AuthUser) {
    if (!isCustomer(user)) return [];
    return this.browse.listFavorites(user.sub);
  }

  // Just the favorited business IDs (to render hearts).
  @CustomerOnly()
  @Get('me/favorites/ids')
  ids(@CurrentUser() user: AuthUser) {
    if (!isCustomer(user)) return [];
    return this.browse.listFavoriteIds(user.sub);
  }

  @CustomerOnly()
  @Post('me/favorites/:businessId')
  add(@CurrentUser() user: AuthUser, @Param('businessId') businessId: string) {
    if (!isCustomer(user)) return null;
    return this.browse.addFavorite(user.sub, businessId);
  }

  @CustomerOnly()
  @Delete('me/favorites/:businessId')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('businessId') businessId: string,
  ) {
    if (!isCustomer(user)) return null;
    return this.browse.removeFavorite(user.sub, businessId);
  }
}
