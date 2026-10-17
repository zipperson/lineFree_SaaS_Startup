import { Controller, Get, Param } from '@nestjs/common';
import { BrowseService } from './browse.service.js';

/**
 * Public per-business landing surface. Unauthenticated (like
 * `/public/queues/:token`) so the /b/[slug] page can render a business's
 * queues and bookable resources before the customer logs in. Reachable by
 * direct link regardless of `verified` — the discovery LIST still gates on
 * verification, but a shared link works immediately. No customer data exposed.
 */
@Controller('public/businesses')
export class PublicBusinessController {
  constructor(private readonly browse: BrowseService) {}

  @Get(':slug')
  getBySlug(@Param('slug') slug: string) {
    return this.browse.getBusinessBySlug(slug);
  }
}
