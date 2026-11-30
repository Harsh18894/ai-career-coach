'use client';

import React from 'react';
import HachiAvatar from './HachiAvatar';

/** Same avatar/bubble shell as an assistant MessageBubble, but with the "typing" dots in place
 * of text — so the coach visibly "is" the one typing, instead of a separate floating indicator. */
export default function ThinkingBubble() {
  // Unboxed, like Hachi's messages. The dots pulse rather than bounce — a bounce reads as
  // excitement beside "this is taking a moment" — and stop entirely under reduced motion,
  // which the old bouncing dots ignored.
  return (
    <div className="my-6 flex w-full items-start gap-3 animate-fade-in" role="status" aria-label="Hachi is typing">
      <HachiAvatar />
      <div className="flex items-center gap-1.5 pt-3.5" aria-hidden="true">
        {[0, 200, 400].map((delay) => (
          <span
            key={delay}
            className="h-1.5 w-1.5 rounded-full bg-ink-muted animate-pulse motion-reduce:animate-none"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </div>
    </div>
  );
}
