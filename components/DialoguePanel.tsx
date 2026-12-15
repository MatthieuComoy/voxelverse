import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  MapPin,
  MessageSquare,
  ShoppingBag,
  X,
} from 'lucide-react';
import {
  DIALOGUE_CATEGORIES,
  Language,
  QUEST_TYPE_LABELS,
  UI_STRINGS,
} from '../i18n';
import {
  DialogueCategory,
  DialogueMessage,
  DialogueSession,
  DialogueTopic,
  QuestRecord,
} from '../types';
import { KingdomCrest } from './KingdomCrest';
import { getLostItemIcon } from './QuestJournalModal';

interface DialoguePanelProps {
  lang: Language;
  session: DialogueSession;
  activeQuestCount: number;
  maxActiveQuests: number;
  turnInQuests: QuestRecord[];
  availableOffer: QuestRecord | null;
  inProgressQuest: QuestRecord | null;
  onSelectTopic: (topicId: string) => void;
  onAcceptQuest: (quest: QuestRecord) => { ok: boolean; reason?: 'full' | 'duplicate' };
  onCompleteQuest: (questId: string) => void;
  onOpenShop?: (merchantName: string) => void;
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
  activeQuestCount,
  maxActiveQuests,
  turnInQuests,
  availableOffer,
  inProgressQuest,
  onSelectTopic,
  onAcceptQuest,
  onCompleteQuest,
  onOpenShop,
  onClose,
}) => {
  const s = UI_STRINGS[lang];
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [questNotice, setQuestNotice] = useState<string | null>(null);

  useEffect(() => {
    setQuestNotice(null);
  }, [session.npc.id]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [session.messages.length, availableOffer?.id, turnInQuests.length, inProgressQuest?.id]);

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

  const handleAcceptOffer = () => {
    if (!availableOffer) return;
    const res = onAcceptQuest(availableOffer);
    if (res.ok) {
      setQuestNotice(s.questAcceptedBanner);
    } else if (res.reason === 'full') {
      setQuestNotice(s.questLogFull);
    }
  };

  const isLogFull = activeQuestCount >= maxActiveQuests;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex items-end justify-center p-4 sm:p-6">
      <div
        className="ac-paper ac-pop-up pointer-events-auto flex w-full max-w-3xl flex-col overflow-hidden rounded-3xl"
        style={{ height: 'min(490px, 72vh)' }}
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
                {session.npc.temperamentLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="italic text-[#8a6d43]">
                      {session.npc.temperamentLabel}
                      {session.npc.isBadMood && session.npc.personality !== 'grumpy'
                        ? lang === 'fr'
                          ? ' (mal luné)'
                          : ' (sour mood)'
                        : ''}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{session.npc.homeLandmarkName}</span>
                <span aria-hidden="true">·</span>
                <span>{session.npc.kingdom.name}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenShop &&
              (session.npc.role === 'merchant' ||
                session.npc.role === 'carpenter' ||
                session.npc.role === 'blacksmith') && (
                <button
                  type="button"
                  onClick={() => onOpenShop(session.npc.name)}
                  className="ac-pressable flex items-center gap-1.5 rounded-full bg-[#c87228] px-3.5 py-1.5 text-[12px] font-semibold text-[#fffdf7] hover:bg-[#b5631e] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>{s.openMerchantShopBtn}</span>
                </button>
              )}

            <button
              type="button"
              onClick={onClose}
              className="ac-pressable flex items-center gap-1.5 rounded-full bg-[#eae0ca] px-3.5 py-1.5 text-[12px] font-semibold text-[#3b2f23] hover:bg-[#dfd2b6] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <X className="h-3.5 w-3.5 text-[#766654]" />
              <span>{s.goodbye}</span>
            </button>
          </div>
        </div>

        {/* Morrowind Hypertext Speech Box + Cozy Categorized Subjects Sidebar */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Left Column: Conversation Chronicle & Direct Fetch Quest Box */}
          <div className="flex min-h-0 flex-1 flex-col">
            <div
              ref={scrollRef}
              className="ac-scroll flex-1 overflow-y-auto px-5 py-4 space-y-4"
            >
              {session.messages.map((msg) => {
                const segments = segmentHypertext(msg.text, msg.mentionedTopics);
                const isDismissed = msg.tone === 'dismissed';
                const isRedirect = msg.tone === 'redirect';
                return (
                  <div key={msg.id} className="ac-pop-in space-y-1">
                    {msg.topicLabel && (
                      <div
                        className={`text-[11px] font-semibold tracking-wide ${
                          isDismissed
                            ? 'text-[#9b6a50]'
                            : isRedirect
                              ? 'text-[#a3752c]'
                              : 'text-[#4e9f6e]'
                        }`}
                      >
                        {msg.topicLabel}
                      </div>
                    )}
                    <p
                      className={`text-[14.5px] leading-relaxed ${
                        isDismissed
                          ? 'italic text-[#75675a]'
                          : isRedirect
                            ? 'text-[#4b3c2c]'
                            : 'text-[#3b2f23]'
                      }`}
                    >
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
                    {msg.revealedPlaces && msg.revealedPlaces.length > 0 && (
                      <div className="flex items-center gap-1.5 pt-0.5 text-[11.5px] font-medium text-[#2f7a4f]">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {lang === 'fr' ? 'Découvert sur la carte 3D : ' : 'Marked on 3D map: '}
                          {msg.revealedPlaces.map((p) => p.name).join(', ')}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Ready-to-Turn-In Fetch Quest (Player physically holds the lost object in inventory!) */}
              {turnInQuests.length > 0 && (
                <div className="space-y-2 border-t border-[#e8dfc9] pt-3">
                  {turnInQuests.map((quest) => {
                    const ItemIcon = getLostItemIcon(quest.itemVisual);
                    return (
                      <div
                        key={quest.id}
                        className="rounded-2xl border border-[#cde3d4] bg-[#f1f8f3] p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-semibold text-[#2f7a4f]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{s.questTurnInReady}</span>
                          <span aria-hidden="true">·</span>
                          <span>{quest.title}</span>
                        </div>
                        <p className="text-[13.5px] leading-relaxed text-[#3b2f23]">
                          “{quest.turnInText}”
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#5c4d3c]">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-[#3b2f23]">
                              <ItemIcon className="h-3.5 w-3.5 text-[#a86910]" />
                              <span>{quest.itemName}</span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-[#a86910]">
                              <Coins className="h-3.5 w-3.5 text-[#d4911d]" />
                              <span>+{s.goldCoinsLabel(quest.rewardGold)}</span>
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onCompleteQuest(quest.id)}
                            className="ac-pressable rounded-full bg-[#4e9f6e] px-4 py-1.5 text-[12px] font-semibold text-[#fffdf7] hover:bg-[#3b8257] whitespace-nowrap cursor-pointer"
                          >
                            {s.deliverItemBtn(quest.rewardGold)}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Direct Handcrafted Fetch Quest Offer (shown immediately for villagers with a golden !) */}
              {availableOffer && turnInQuests.length === 0 && (
                <div className="ac-pop-in rounded-2xl border border-[#e3c283] bg-[#fbf5e6] p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-semibold text-[#a86910]">
                    {React.createElement(getLostItemIcon(availableOffer.itemVisual), {
                      className: 'h-3.5 w-3.5',
                    })}
                    <span>{s.villagerRequestLabel}</span>
                    <span className="text-[#c5b392]" aria-hidden="true">
                      ·
                    </span>
                    <span>{QUEST_TYPE_LABELS[lang][availableOffer.taskType]}</span>
                  </div>

                  <div className="font-display text-lg font-semibold text-[#3b2f23]">
                    {availableOffer.title}
                  </div>
                  <p className="text-[13px] leading-relaxed text-[#5c4d3c]">
                    {availableOffer.pitch}
                  </p>

                  <div className="flex items-start gap-1.5 text-[12px] font-medium text-[#3b2f23]">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c97a16]" />
                    <span>{availableOffer.objectiveText}</span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ebd9b5] pt-2.5">
                    <div className="flex items-center gap-1.5 text-[12px]">
                      <Coins className="h-3.5 w-3.5 text-[#d4911d]" />
                      <span className="text-[#6b5c4a]">{s.rewardPreviewLabel} :</span>
                      <span className="font-mono-tabular font-semibold text-[#a86910]">
                        {s.goldCoinsLabel(availableOffer.rewardGold)}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={isLogFull}
                      onClick={handleAcceptOffer}
                      className={`ac-pressable rounded-full px-4 py-1.5 text-[12px] font-semibold whitespace-nowrap ${
                        isLogFull
                          ? 'bg-[#e8dec7] text-[#8d7f6c] cursor-not-allowed'
                          : 'bg-[#4e9f6e] text-[#fffdf7] hover:bg-[#3b8257] cursor-pointer'
                      }`}
                    >
                      {isLogFull ? s.questLogFull : s.acceptQuest}
                    </button>
                  </div>
                </div>
              )}

              {/* Reminder when player accepted this NPC's quest and is still searching for the lost item */}
              {inProgressQuest && !inProgressQuest.itemCollected && turnInQuests.length === 0 && (
                <div className="rounded-2xl border border-[#e4dac5] bg-[#f7f1e3] p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#8a6d43]">
                    {React.createElement(getLostItemIcon(inProgressQuest.itemVisual), {
                      className: 'h-3.5 w-3.5 text-[#c97a16]',
                    })}
                    <span>
                      {s.inProgressQuest} · {inProgressQuest.title}
                    </span>
                  </div>
                  <div className="flex items-start gap-1.5 text-[12.5px] text-[#5c4d3c]">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c97a16]" />
                    <span>{inProgressQuest.objectiveText}</span>
                  </div>
                </div>
              )}

              {questNotice && (
                <div className="text-[12px] font-semibold text-[#3b8257]">{questNotice}</div>
              )}
            </div>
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
