import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

/** The public pages, one entry each. Personal pages (/plan, /you) are left out on purpose. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/review`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE_URL}/explore`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${SITE_URL}/about`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE_URL}/privacy`, changeFrequency: 'yearly', priority: 0.3 },
  ];
}
