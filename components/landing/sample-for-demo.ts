import type { CareerPath, Roadmap } from '@/lib/ai/schemas';
import type { DemoSample } from './SampleJourney';
import sampleRun from './sample-run.json';

/** The sample run, cut down to what the homepage demo shows. Runs on the server (the homepage is a
 * server component), so the full run — every week's tasks — never reaches the browser. */
export function sampleForDemo(): DemoSample {
  const run = sampleRun as unknown as { paths: CareerPath[]; plans: Record<string, Roadmap> };
  return {
    paths: run.paths.map(({ title, tier, fitRationale, salaryRange, ambitionCheck }) => ({
      title,
      tier,
      fitRationale,
      salaryRange,
      ambitionCheck,
    })),
    plans: Object.fromEntries(
      Object.entries(run.plans).map(([title, plan]) => [
        title,
        {
          totalDuration: plan.totalDuration,
          weeklyHoursCommitment: plan.weeklyHoursCommitment,
          totalWeeks: plan.totalWeeks,
          phases: plan.phases.map((ph) => ({
            type: ph.type,
            title: ph.title,
            weeks: ph.weeks.map(({ week, focus }) => ({ week, focus })),
          })),
        },
      ])
    ),
  };
}
