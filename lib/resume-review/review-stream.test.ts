import { describe, expect, it, vi } from 'vitest';
import type { ResumeSegment, ReviewModelOutput } from './schemas';
import type { PersonaClassification } from './persona';

/* =====================================================================================
 * The streamed review shows each finding as it is written — and never one that has not
 * passed its checks. This is the rule the review used to refuse streaming for (rubric §8):
 * an invented quote or an invented number must never reach the screen, even for a moment.
 * The model is a mock that writes a fixed answer in small pieces.
 * ===================================================================================== */

const BULLET_ID = 'role-abc-b-111';
const BULLET_TEXT = 'Worked on the billing service alongside two other engineers.';

const SEGMENT: ResumeSegment = {
  contact: { name: 'Test Person', email: null, phone: null, location: null, links: [] },
  summary: null,
  roles: [
    {
      id: 'role-abc',
      title: 'Engineer',
      company: 'Acme',
      location: null,
      startDate: '2020',
      endDate: 'Present',
      durationMonths: 48,
      isInternship: false,
      bullets: [{ id: BULLET_ID, text: BULLET_TEXT }],
    },
  ],
  education: [],
  projects: [],
  skills: ['TypeScript'],
  other: [],
};
const RAW_TEXT = `Test Person\n\nEngineer, Acme (2020 - Present)\n- ${BULLET_TEXT}\n\nSkills: TypeScript`;

const finding = (over: Partial<ReviewModelOutput['findings'][number]>): ReviewModelOutput['findings'][number] => ({
  dimension: 'quantified_impact',
  severity: 'improvement',
  targetBulletId: BULLET_ID,
  targetSection: null,
  originalText: BULLET_TEXT,
  suggestedText: 'Built the billing service with two engineers, cutting [X%] of failed charges.',
  reason: 'Says what you did, not what changed.',
  addedPlaceholders: ['[X%]'],
  ...over,
});

const OUTPUT: ReviewModelOutput = {
  overallRead: 'Solid engineering, under-quantified.',
  dimensionNotes: [{ dimension: 'quantified_impact', note: 'Mostly duties.' }],
  findings: [
    finding({}),
    // A quote that is not in the resume.
    finding({ originalText: 'Led a team of twelve engineers across three countries.', reason: 'invented quote' }),
    // A rewrite that invents a number.
    finding({ suggestedText: 'Built the billing service, cutting failed charges by 37%.', addedPlaceholders: [], reason: 'invented number' }),
  ],
  projectSuggestions: null,
  internshipGuidance: null,
  narrativeAssessment: null,
  recruiterScan: null,
  requirementCoverage: null,
};

const modelAnswer = { current: OUTPUT };

vi.mock('../ai/client', () => ({
  getOpenAIClient: () => ({
    chat: {
      completions: {
        create: async () =>
          (async function* () {
            const pieces = JSON.stringify(modelAnswer.current).match(/[\s\S]{1,25}/g)!;
            for (const piece of pieces) yield { choices: [{ delta: { content: piece }, finish_reason: null }] };
            yield { choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } };
          })(),
      },
    },
  }),
}));

const { reviewPreparedStream } = await import('./index');
const { postValidateReview } = await import('./post-validate');

const classification = {
  persona: 'mid_level',
  confidence: 0.9,
  careerSwitcher: false,
  inferredRegion: null,
  signals: [],
} as unknown as PersonaClassification;

describe('the streamed review', () => {
  it('shows the honest read, then only the findings that pass their checks, then the full result', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const events: { type: string; text?: string; finding?: { reason: string } }[] = [];
    const stream = reviewPreparedStream({ rawResumeText: RAW_TEXT, segment: SEGMENT, classification, path: 'independent' });
    let outcome;
    while (true) {
      const next = await stream.next();
      if (next.done) {
        outcome = next.value;
        break;
      }
      events.push(next.value as never);
    }

    expect(events[0]).toEqual({ type: 'overall', text: OUTPUT.overallRead });
    const shown = events.filter((e) => e.type === 'finding').map((e) => e.finding!.reason);
    expect(shown).toEqual(['Says what you did, not what changed.']);
    expect(shown).not.toContain('invented quote');
    expect(shown).not.toContain('invented number');

    // The final result is exactly what post-validation makes of the whole answer.
    const expected = postValidateReview({
      output: OUTPUT,
      segment: SEGMENT,
      rawResumeText: RAW_TEXT,
      persona: 'mid_level',
      careerSwitcher: false,
      path: 'independent',
      region: null,
      jobDescription: null,
    });
    expect(outcome.result).toEqual(expected.result);
    expect(outcome.dropped).toHaveLength(2);
  });

  it('does not show fixes the caps will certainly cut: what is shown stays in the final review', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    // Twenty valid fixes on the same line, all the same severity: far past the per-role cap.
    modelAnswer.current = {
      ...OUTPUT,
      findings: Array.from({ length: 20 }, (_, i) => finding({ reason: `fix ${i}` })),
    };
    const shown: string[] = [];
    const stream = reviewPreparedStream({ rawResumeText: RAW_TEXT, segment: SEGMENT, classification, path: 'independent' });
    let outcome;
    while (true) {
      const next = await stream.next();
      if (next.done) {
        outcome = next.value;
        break;
      }
      if (next.value.type === 'finding') shown.push(next.value.finding.id);
    }
    const kept = new Set(outcome.result.findings.map((f) => f.id));
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.length).toBeLessThan(20);
    expect(shown.every((id) => kept.has(id))).toBe(true);
    modelAnswer.current = OUTPUT;
  });
});
