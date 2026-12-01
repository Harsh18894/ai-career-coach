import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

/** Public pages are crawlable; the API is not. Personal pages (/plan, /you) carry noindex
 * themselves — and hold nothing personal on the server anyway: plans live in the browser. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: '/api/' },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
