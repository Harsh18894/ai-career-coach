'use client';

import React, { memo } from 'react';
import { useTypewriter } from '@/components/ui/Typewriter';
import { HachiAvatar } from '@/components/brand/HachiMark';
import { ShieldAlert } from 'lucide-react';
import { ChatMessage } from '@/lib/state/conversation';

interface MessageBubbleProps {
  message: ChatMessage;
  /** This reply is still arriving: the avatar's dot breathes until it is whole. */
  isStreaming?: boolean;
  /** Written in this visit (not restored): type it out letter by letter, smoothing the network's
   * uneven chunks, and keep typing after the stream ends until it has caught up. */
  live?: boolean;
}

// Simple custom parser to render basic markdown-style text (**bold**, paragraphs, list items)
function formatMessageContent(text: string) {
  if (!text) return null;

  const paragraphs = text.split('\n\n');

  return paragraphs.map((paragraph, pIdx) => {
    const lines = paragraph.split('\n');
    const isList = lines.every(line => line.trim().startsWith('- ') || line.trim().startsWith('* '));

    if (isList) {
      return (
        <ul key={pIdx} className="list-disc pl-5 my-2 space-y-1">
          {lines.map((line, lIdx) => {
            const cleanLine = line.trim().substring(2);
            return <li key={lIdx}>{renderInlineElements(cleanLine)}</li>;
          })}
        </ul>
      );
    }

    return (
      <p key={pIdx} className="mb-3 last:mb-0">
        {lines.map((line, lIdx) => (
          <span key={lIdx}>
            {renderInlineElements(line)}
            {lIdx < lines.length - 1 && <br />}
          </span>
        ))}
      </p>
    );
  });
}

// Only bold (**text**) is supported — anything else passes through as plain text.
function renderInlineElements(text: string) {
  const parts = text.split(/(\*\*.*?\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={index} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

// Memoized: during a streamed reply, ChatWindow's `messages` array is rebuilt every token, but
// every *unchanged* message object keeps its same reference — only the actively-streaming one
// gets a new object. React.memo lets every other bubble (and its markdown-lite parsing below)
// skip re-rendering on every token instead of re-running on each one.
function MessageBubble({ message, isStreaming = false, live = false }: MessageBubbleProps) {
  const isAssistant = message.role === 'assistant';
  const isSystem = message.role === 'system';
  const typed = useTypewriter(message.content, { animate: live && isAssistant });
  const typing = live && isAssistant && !typed.done;

  if (isSystem) {
    return (
      <div className="flex justify-center my-4">
        <div className="flex items-center gap-2 px-4 py-2 bg-paper border border-border-soft text-ink-muted rounded-full text-xs font-medium">
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>{message.content}</span>
        </div>
      </div>
    );
  }

  // The time is kept, but as a hover title rather than a stamp under every message — it was
  // the most repeated thing on the screen and the least read.
  const time = new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  /* Who is speaking is carried by typeface as well as position, the same rule the plan and the
   * review follow: Hachi in its own voice (serif, unboxed — it is the guide, not a widget), the
   * person in the "your words" face (the same face their resume lines are quoted in). No
   * bordered bubbles, no shadows: a conversation, not a support chat. */
  if (isAssistant) {
    return (
      <div className="my-6 flex w-full items-start gap-3 animate-fade-in" title={time}>
        <HachiAvatar state={isStreaming || typing ? 'typing' : 'idle'} />
        <div className="min-w-0 max-w-[68ch] pt-1 font-voice text-[17px] leading-[1.6] text-ink">
          {/* The avatar is decorative, so the speaker is said in words for screen readers. */}
          <span className="sr-only">Hachi said: </span>
          {typing ? (
            // Typed letters for the eye; the whole reply for screen readers, which read sentences.
            <>
              <div aria-hidden="true">{formatMessageContent(typed.visible)}</div>
              <div className="sr-only">{message.content}</div>
            </>
          ) : (
            formatMessageContent(message.content)
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="my-6 flex w-full justify-end animate-fade-in" title={time}>
      <div className="max-w-[85%] rounded-sheet bg-evidence-tint px-4 py-2.5 font-yours text-[14.5px] leading-relaxed text-evidence sm:max-w-[70%]">
        <span className="sr-only">You said: </span>
        {formatMessageContent(message.content)}
      </div>
    </div>
  );
}

export default memo(MessageBubble);
