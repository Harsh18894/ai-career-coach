import type { Destination } from '@/components/trajectory/Trajectory';
import { TIER_TIMELINE } from '@/lib/ai/tiers';

/* =====================================================================================
 * What the homepage illustration says: three KINDS of move, not three job titles.
 *
 * It used to show one fictional sample's titles (revenue operations, GTM finance). On the hero
 * that read as "this is a tool for that field", and visitors from nursing, teaching or anywhere
 * else had to translate before they could see themselves in it. The three kinds of move are the
 * product's real tiers, said in words anyone can map onto their own career.
 *
 * The section below the hero stays specific on purpose: it is labelled as real output from one
 * sample run, and there the specificity is the evidence.
 *
 * The timelines are the same bands the plan generator works to (lib/ai/tiers.ts), at the same
 * weekly hours the path comparison states, so the homepage promises nothing the product does
 * not do.
 * ===================================================================================== */

const timeline = (tier: Destination['tier']) =>
  `Usually ${TIER_TIMELINE[tier].monthsLabel.replace('-', '–')}, at about 4–6 hours a week`;

export const HERO_DIRECTIONS: Destination[] = [
  {
    id: 'change-direction',
    label: 'Change direction',
    tier: 'ambitious',
    calibration:
      'A bigger move: a new field, or a much wider role. Hachi says plainly how far it is and what would close the gap.',
    detail: timeline('ambitious'),
  },
  {
    id: 'step-up',
    label: 'Step up',
    tier: 'realistic',
    calibration:
      'The move your experience best supports, and the one most worth aiming for. Hachi points to what you have done that backs it.',
    detail: timeline('realistic'),
  },
  {
    id: 'grow-where-you-are',
    label: 'Grow where you are',
    tier: 'conservative',
    calibration: 'The smallest gap from today, often a title catching up with work you already do.',
    detail: timeline('conservative'),
  },
];
