'use client';

import React from 'react';
import { HachiAvatar } from '@/components/brand/HachiMark';

/** Same avatar/bubble shell as an assistant MessageBubble, but with the "typing" dots in place
 * of text — so the coach visibly "is" the one typing, instead of a separate floating indicator. */
export default function ThinkingBubble() {
  // Unboxed, like Hachi's messages. The dots pulse rather than bounce — a bounce reads as
  // excitement beside "this is taking a moment" — and stop entirely under reduced motion,
  // which the old bouncing dots ignored.
  return (
    <div className="my-6 flex w-full items-start gap-3 animate-fade-in" role="status" aria-label="Hachi is typing">
      {/* The mark itself shows the thinking: its branch draws toward the dot and back. */}
      <HachiAvatar state="thinking" />
      <p aria-hidden="true" className="pt-1.5 text-small text-ink-muted">Thinking…</p>
    </div>
  );
}
