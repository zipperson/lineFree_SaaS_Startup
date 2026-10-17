// URL-safe slug generation for public per-business links (/b/[slug]).
//
// A business's slug is generated ONCE from its name at signup and then frozen:
// renaming the business must not change the slug, so links already shared on
// Google Maps / Facebook keep working. These helpers are framework-free so
// they can run inside a Prisma transaction (signup) or the seed script.

/**
 * Turn an arbitrary business name into a URL-safe base slug:
 *   "Juan's Barbershop & Spa"  ->  "juans-barbershop-spa"
 *   "  Café  Niño  "           ->  "cafe-nino"
 * Lowercases, strips accents, drops anything that isn't a-z0-9, and collapses
 * runs of separators into single hyphens. Falls back to "business" when the
 * name has no usable characters (e.g. emoji-only).
 */
export function slugifyName(name: string): string {
  const base = name
    .normalize('NFKD') // split accented chars into base + combining mark
    .replace(/[\u0300-\u036f]/g, '') // drop the combining marks
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-') // non-alphanumerics -> hyphen
    .replace(/^-+|-+$/g, '') // trim leading/trailing hyphens
    .replace(/-{2,}/g, '-'); // collapse repeats
  return base || 'business';
}

/**
 * Allocate a unique slug from a name, appending -2, -3, … on collision.
 *
 * `exists(slug)` returns true when the slug is already taken. Pass a checker
 * bound to your Prisma client (or transaction client) so this works both in a
 * signup transaction and in the seed script. A safety cap avoids an unbounded
 * loop; past it we fall back to a random suffix.
 */
export async function allocateUniqueSlug(
  name: string,
  exists: (slug: string) => Promise<boolean>,
): Promise<string> {
  const base = slugifyName(name);
  if (!(await exists(base))) return base;
  for (let n = 2; n <= 1000; n++) {
    const candidate = `${base}-${n}`;
    if (!(await exists(candidate))) return candidate;
  }
  // Extremely unlikely: fall back to a random suffix.
  return `${base}-${Math.random().toString(36).slice(2, 8)}`;
}
