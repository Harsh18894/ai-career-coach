import { BRAND } from '@/lib/brand';
import { SessionExperience } from '@/components/SessionExperience';

export const metadata = {
  title: `Your plan — ${BRAND.name}`,
  description: BRAND.description,
};

/** The plan for the chosen direction — the same session as /explore, on its other face. */
export default function PlanPage() {
  return <SessionExperience entry="plan" />;
}
