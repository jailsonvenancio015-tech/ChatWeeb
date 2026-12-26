import React from 'react';
import type { UserProfile } from '../types/app';
import { parseRichTextSegments } from '../utils/richLinks';

interface MentionTextProps {
  text: string;
  profiles: Record<string, UserProfile>;
  onMentionClick: (userId: string) => void;
  mentionClassName?: string;
  linkClassName?: string;
}

export const MentionText: React.FC<MentionTextProps> = ({
  text,
  profiles,
  onMentionClick,
  mentionClassName = 'font-semibold underline decoration-current/40 underline-offset-2 hover:opacity-80 cursor-pointer',
  linkClassName = 'underline decoration-current/60 underline-offset-2 font-medium break-all hover:opacity-80',
}) => {
  const segments = parseRichTextSegments(text);
  const byHandle = new Map<string, UserProfile>();
  for (const prof of Object.values(profiles)) {
    byHandle.set(prof.handle.toLowerCase(), prof);
  }

  return (
    <>
      {segments.map((seg, idx) => {
        if (seg.type === 'mention') {
          const handleKey = seg.value.slice(1).toLowerCase();
          const matched = byHandle.get(handleKey);
          if (matched) {
            return (
              <button
                key={idx}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onMentionClick(matched.id);
                }}
                className={mentionClassName}
              >
                {seg.value}
              </button>
            );
          }
          return (
            <span key={idx} className="font-semibold">
              {seg.value}
            </span>
          );
        }

        if (seg.type === 'url' && seg.href) {
          return (
            <a
              key={idx}
              href={seg.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className={linkClassName}
            >
              {seg.value}
            </a>
          );
        }

        if (seg.type === 'hashtag') {
          return (
            <span key={idx} className="font-semibold opacity-90">
              {seg.value}
            </span>
          );
        }

        return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
      })}
    </>
  );
};
