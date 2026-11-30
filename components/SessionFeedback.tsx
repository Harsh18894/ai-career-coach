'use client';

import React, { useState } from 'react';
import { track } from '@/lib/analytics';
import { FEEDBACK_ANSWERS, type FeedbackAnswer } from '@/lib/analytics-events';
import { Button } from '@/components/ui/Button';

/* =====================================================================================
 * The one-question prompt, shown once a session has produced something.
 *
 * One question, three buttons, no free-text box. The free-text box is where somebody types
 * their situation — which would put resume-adjacent prose into the analytics stream and break
 * the guarantee the rest of this system is built on. If someone wants to say more, the "who
 * built this" section on the landing page invites it, and that route goes to a human rather
 * than to a log line.
 *
 * "Partly" exists because a two-way answer forces people who found it half-useful into whichever
 * side is closer, and half-useful is the most informative answer a first version can get.
 * ===================================================================================== */

const LABELS: Record<FeedbackAnswer, string> = {
  useful: 'Yes',
  partly: 'Somewhat',
  not_useful: 'Not really',
};

export function SessionFeedback({ path }: { path?: 'sample' | 'own_resume' | 'no_resume' }) {
  const [answered, setAnswered] = useState<FeedbackAnswer | null>(null);

  if (answered) {
    return (
      <div
        className="my-6 border-t border-border-soft pt-4 text-small text-ink-muted"
        role="status"
      >
        Thanks — that&rsquo;s genuinely useful.
        {answered !== 'useful' && (
          <>
            {' '}
            If you have a minute, the repo linked in the footer is the best place to say what was
            off. Specific beats polite.
          </>
        )}
      </div>
    );
  }

  return (
    // A quiet line after the work, not a card competing with it.
    <div className="my-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border-soft pt-4">
      <p id="session-feedback-q" className="text-small font-semibold text-ink">
        Was this useful?
      </p>
      <div className="flex flex-wrap gap-2" role="group" aria-labelledby="session-feedback-q">
        {FEEDBACK_ANSWERS.map((answer) => (
          <Button
            key={answer}
            variant="secondary"
            size="sm"
            onClick={() => {
              setAnswered(answer);
              track('session_feedback', { answer, ...(path ? { path } : {}) });
            }}
          >
            {LABELS[answer]}
          </Button>
        ))}
      </div>
    </div>
  );
}
