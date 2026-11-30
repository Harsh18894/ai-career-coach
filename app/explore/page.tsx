import { BRAND } from '@/lib/brand';
import { SessionExperience } from '@/components/SessionExperience';

export const metadata = {
  title: `Find your direction — ${BRAND.name}`,
  description: BRAND.description,
};

/** The conversation: intake, questions, and the three paths. See SessionExperience. */
export default function ExplorePage() {
  return <SessionExperience entry="explore" />;
}
