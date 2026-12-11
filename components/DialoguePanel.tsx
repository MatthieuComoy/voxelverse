import React, { useEffect, useMemo, useRef } from 'react';
import { MessageSquare, X } from 'lucide-react';
import { DIALOGUE_CATEGORIES, Language, UI_STRINGS } from '../i18n';
import { DialogueCategory, DialogueMessage, DialogueSession, DialogueTopic } from '../types';
import { KingdomCrest } from './KingdomCrest';

interface DialoguePanelProps {
  lang: Language;
  session: DialogueSession;
  onSelectTopic: (topicId: string) => void;
  onClose: () => void;
}

interface TextSegment {
  text: string;
  topicId: string | null;
}

function segmentHypertext(
  text: string,
  mentions: DialogueMessage['mentionedTopics']
): TextSegment[] {
  if (!mentions.length) return [{ text, topicId: null }];

  const unique = new Map<string, string>();
  for (const m of mentions) {
    const key = m.label.toLowerCase();
    if (!unique.has(key)) unique.set(key, m.topicId);
  }
  const sortedTerms = Array.from(unique.entries()).sort((a, b) => b[0].length - a[0].length);

  const lower = text.toLowerCase();
  const ranges: Array<{ start: number; end: number; topicId: string }> = [];

  for (const [term, topicId] of sortedTerms) {
    let from = 0;
    while (from < lower.length) {
      const idx = lower.indexOf(term, from);
      if (idx === -1) break;
      const end = idx + term.length;
      const beforeOk = idx === 0 || !/[\p{L}\p{N}]/u.test(lower[idx - 1]);
      const afterOk = end === lower.length || !/[\p{L}\p{N}]/u.test(lower[end]);
      const overlaps = ranges.some((r) => idx < r.end && end > r.start);
      if (beforeOk && afterOk && !overlaps) {
        ranges.push({ start: idx, end, topicId });
      }
      from = end;
    }
  }

  if (ranges.length === 0) return [{ text, topicId: null }];
  ranges.sort((a, b) => a.start - b.start);

  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start > cursor) {
      segments.push({ text: text.slice(cursor, r.start), topicId: null });
    }
    segments.push({ text: text.slice(r.start, r.end), topicId: r.topicId });
    cursor = r.end;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), topicId: null });
  }
  return segments;
}

export const DialoguePanel: React.FC<DialoguePanelProps> = ({
  lang,
  session,
  onSelectTopic,
  onClose,
}) => {
  const s = UI_STRINGS[lang];
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [session.messages.length]);

  const groupedTopics = useMemo(() => {
    const categoryOrder = DIALOGUE_CATEGORIES[lang];
    const map = new Map<DialogueCategory, DialogueTopic[]>();
    for (const cat of categoryOrder) {
      map.set(cat.id, []);
    }
    for (const t of session.topics) {
      const bucket = map.get(t.category);
      if (bucket) bucket.push(t);
    }
    return categoryOrder
      .map((cat) => ({
        ...cat,
        items: map.get(cat.id) ?? [],
      }))
      .filter((g) => g.items.length > 0);
  }, [session.topics, lang]);

  const visitedSet = useMemo(() => new Set(session.visitedTopicIds), [session.visitedTopicIds]);

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex items-end justify-center p-4 sm:p-6">
      <div
        className="ac-paper ac-pop-up pointer-events-auto flex w-full max-w-3xl flex-col overflow-hidden rounded-3xl"
        style={{ height: 'min(420px, 60vh)' }}
      >
        {/* Cozy Storybook Speaker Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[#e8dfc9] bg-[#f7f1e3] px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <KingdomCrest crest={session.npc.kingdom} size={32} className="shrink-0" />
            <div className="min-w-0">
              <div className="font-display truncate text-2xl font-semibold tracking-tight text-[#3b2f23]">
                {session.npc.name}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[#766654]">
                <span className="font-semibold text-[#3b8257]">{session.npc.roleTitle}</span>
                <span aria-hidden="true">·</span>
                <span>{session.npc.homeLandmarkName}</span>
                <span aria-hidden="true">·</span>
                <span>{session.npc.kingdom.name}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="ac-pressable flex items-center gap-1.5 rounded-full bg-[#eae0ca] px-3.5 py-1.5 text-[12px] font-semibold text-[#3b2f23] hover:bg-[#dfd2b6] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X className="h-3.5 w-3.5 text-[#766654]" />
            <span>{s.goodbye}</span>
          </button>
        </div>

        {/* Morrowind Hypertext Speech Box + Cozy Categorized Subjects Sidebar */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Left Column: Conversation Chronicle */}
          <div
            ref={scrollRef}
            className="ac-scroll flex-1 overflow-y-auto px-5 py-4 space-y-4"
          >
            {session.messages.map((msg) => {
              const segments = segmentHypertext(msg.text, msg.mentionedTopics);
              return (
                <div key={msg.id} className="ac-pop-in space-y-1">
                  {msg.topicLabel && (
                    <div className="text-[11px] font-semibold tracking-wide text-[#4e9f6e]">
                      {msg.topicLabel}
                    </div>
                  )}
                  <p className="text-[14.5px] leading-relaxed text-[#3b2f23]">
                    {segments.map((seg, i) =>
                      seg.topicId ? (
                        <button
                          key={`${msg.id}_${i}`}
                          type="button"
                          onClick={() => onSelectTopic(seg.topicId!)}
                          className="inline font-semibold text-[#c06d1c] underline decoration-[#e39638]/70 decoration-2 underline-offset-2 transition-colors hover:text-[#3b8257] hover:decoration-[#4e9f6e] cursor-pointer"
                        >
                          {seg.text}
                        </button>
                      ) : (
                        <React.Fragment key={`${msg.id}_${i}`}>{seg.text}</React.Fragment>
                      )
                    )}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Right Column: Categorized Subjects Sidebar */}
          <aside className="ac-scroll w-full sm:w-60 md:w-64 shrink-0 overflow-y-auto border-t sm:border-t-0 sm:border-l border-[#e8dfc9] bg-[#f3ecdc] px-4 py-3.5">
            <div className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[#766654]">
              <MessageSquare className="h-3.5 w-3.5 text-[#4e9f6e]" />
              <span>{s.askAbout}</span>
            </div>

            <div className="space-y-3.5">
              {groupedTopics.map((group) => (
                <div key={group.id}>
                  <div className="mb-1 text-[10.5px] font-semibold tracking-wide text-[#94836e]">
                    {group.label}
                  </div>
                  <div className="flex flex-col gap-1">
                    {group.items.map((topic) => {
                      const isActive = session.activeTopicId === topic.id;
                      const isVisited = visitedSet.has(topic.id);
                      return (
                        <button
                          key={topic.id}
                          type="button"
                          onClick={() => onSelectTopic(topic.id)}
                          className={`ac-pressable flex items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-left text-[13px] cursor-pointer ${
                            isActive
                              ? 'bg-[#4e9f6e] font-semibold text-[#fffdf7]'
                              : topic.isNew
                                ? 'bg-[#faefd9] font-semibold text-[#b86d1f] hover:bg-[#f3e1bd]'
                                : isVisited
                                  ? 'text-[#877764] hover:bg-[#e9dfc9] hover:text-[#3b2f23]'
                                  : 'font-medium text-[#3b2f23] hover:bg-[#e9dfc9]'
                          }`}
                        >
                          <span className="truncate">{topic.label}</span>
                          {topic.isNew && !isActive && (
                            <span className="text-[10px] font-semibold text-[#c06d1c] shrink-0">
                              {s.newTag}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
