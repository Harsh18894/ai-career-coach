import { describe, expect, it, vi } from 'vitest';
import { TYPEWRITER, advance, createTypingGate, cutForTyping } from './typewriter';

describe('advance (the typing pace)', () => {
  it('types at the base pace when little is waiting', () => {
    // 100 characters waiting, 100ms later: 12 typed at 120/s.
    expect(advance(0, 100, 100)).toBeCloseTo(12);
  });

  it('speeds up so it is never more than ~1.5s behind', () => {
    // 3,000 characters waiting: at 120/s that would be 25s behind; it types them in 1.5s instead.
    const afterOneSecond = advance(0, 3000, 1000);
    expect(afterOneSecond).toBeCloseTo(3000 / TYPEWRITER.maxLagSeconds);
  });

  it('counts text queued behind it, so a backlog speeds the current item up', () => {
    expect(advance(0, 100, 100, 2000)).toBeGreaterThan(advance(0, 100, 100));
  });

  it('never overshoots the text', () => {
    expect(advance(95, 100, 10_000)).toBe(100);
    expect(advance(100, 100, 50)).toBe(100);
  });
});

describe('cutForTyping', () => {
  it('cuts plain text at the count', () => {
    expect(cutForTyping('Hello there', 5)).toBe('Hello');
  });

  it('shows a bold run being typed in bold, not as asterisks', () => {
    // "Here are **3 cust" -> the run is closed for display so it renders bold.
    expect(cutForTyping('Here are **3 customized** paths', 17)).toBe('Here are **3 cust**');
  });

  it('holds back a marker that is only half typed or has nothing after it yet', () => {
    expect(cutForTyping('Here are **3', 10)).toBe('Here are ');
    expect(cutForTyping('Here are **3', 11)).toBe('Here are ');
  });

  it('never ends on half of an emoji', () => {
    const text = 'Go 🚀 now';
    expect(cutForTyping(text, 4)).toBe('Go ');
  });
});

describe('createTypingGate', () => {
  it('lets a waiter through at once when nothing is typing', async () => {
    await expect(createTypingGate().wait()).resolves.toBeUndefined();
  });

  it('holds a waiter until typing finishes', async () => {
    const gate = createTypingGate();
    gate.pending();
    let released = false;
    const waiting = gate.wait().then(() => (released = true));
    await Promise.resolve();
    expect(released).toBe(false);
    gate.finished();
    await waiting;
    expect(released).toBe(true);
  });

  it('never holds a result back longer than its cap', async () => {
    vi.useFakeTimers();
    const gate = createTypingGate();
    gate.pending();
    let released = false;
    const waiting = gate.wait(4000).then(() => (released = true));
    await vi.advanceTimersByTimeAsync(3999);
    expect(released).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await waiting;
    expect(released).toBe(true);
    vi.useRealTimers();
  });
});
