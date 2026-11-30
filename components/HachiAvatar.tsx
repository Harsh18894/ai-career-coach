import React from 'react';

/**
 * Hachi's mark in the conversation: the brand dot on ink, matching the "HACHI●" wordmark.
 * It replaced a letter "A" (a leftover from the product's earlier name) that read as a bug.
 * Decorative — who is speaking is announced in text by the bubble itself.
 */
export default function HachiAvatar() {
  return (
    <div
      aria-hidden="true"
      className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-ink"
    >
      <span className="h-2.5 w-2.5 rounded-full bg-signal" />
    </div>
  );
}
