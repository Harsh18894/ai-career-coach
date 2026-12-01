/**
 * The site's public origin, for canonical links, the sitemap and link previews.
 *
 * NEXT_PUBLIC_SITE_URL wins when set (a custom domain). Otherwise Vercel's own production domain,
 * which it provides at build and run time; localhost in development.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')
).replace(/\/$/, '');
