import { BRAND } from '@/lib/brand';
import { SessionExperience } from '@/components/SessionExperience';

export const metadata = {
  title: `Your plan — ${BRAND.name}`,
  description: BRAND.description,
  // This browser's own plan, read from its storage: nothing here for a search engine.
  robots: { index: false, follow: true },
};

/** The plan for the chosen direction — the same session as /explore, on its other face. */
export default function PlanPage() {
  return <SessionExperience entry="plan" />;
}
