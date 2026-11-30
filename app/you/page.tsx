import { BRAND } from '@/lib/brand';
import { CareerHome } from '@/components/home/CareerHome';

export const metadata = {
  title: `Your career file — ${BRAND.name}`,
  description: BRAND.description,
};

/** The returning person's home: this week's step first, everything saved underneath. */
export default function YouPage() {
  return <CareerHome />;
}
