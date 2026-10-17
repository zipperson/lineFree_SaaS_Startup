import { Module } from '@nestjs/common';
import { BrowseController } from './browse.controller.js';
import { FavoriteController } from './favorite.controller.js';
import { PublicBusinessController } from './public-business.controller.js';
import { BrowseService } from './browse.service.js';

@Module({
  controllers: [BrowseController, FavoriteController, PublicBusinessController],
  providers: [BrowseService],
})
export class BrowseModule {}
