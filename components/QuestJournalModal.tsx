import React, { useEffect, useState } from 'react';
import {
  Anchor,
  Backpack,
  BookOpen,
  Briefcase,
  Coins,
  Compass,
  Crosshair,
  Flame,
  Footprints,
  Hammer,
  Heart,
  KeyRound,
  MapPin,
  Package,
  ShoppingBasket,
  Star,
  Trash2,
  Wind,
  X,
} from 'lucide-react';
import { Language, QUEST_TYPE_LABELS, UI_STRINGS } from '../i18n';
import { MAX_ACTIVE_QUESTS } from '../engine/questSystem';
import { InventoryItem, LostItemVisualKind, QuestProgressSnapshot } from '../types';

export function getLostItemIcon(
  kind: LostItemVisualKind
): React.ComponentType<{ className?: string }> {
  switch (kind) {
    case 'pouch':
      return Briefcase;
    case 'tool':
      return Hammer;
    case 'key':
      return KeyRound;
    case 'book':
      return BookOpen;
    case 'lantern':
      return Flame;
    case 'basket':
      return ShoppingBasket;
    case 'locket':
      return Heart;
    case 'spyglass':
      return Crosshair;
    case 'glider':
      return Wind;
    case 'boat':
      return Anchor;
    case 'compass':
      return Compass;
    case 'boots':
      return Footprints;
    case 'satchel':
      return Backpack;
    default:
      return Package;
  }
}

interface QuestJournalModalProps {
  lang: Language;
  progress: QuestProgressSnapshot;
  playerPos: { x: number; z: number };
  initialTab?: 'quests' | 'inventory';
  getNpcPosition?: (npcId: string) => { x: number; z: number } | null;
  onPinQuest: (questId: string) => void;
  onAbandonQuest: (questId: string) => void;
  onShowOnMap: (x: number, z: number) => void;
  onClose: () => void;
  onUiSound: (kind: 'open' | 'close' | 'tap', pitchMult?: number) => void;
}

export const QuestJournalModal: React.FC<QuestJournalModalProps> = ({
  lang,
  progress,
  playerPos,
  initialTab = 'quests',
  getNpcPosition,
  onPinQuest,
  onAbandonQuest,
  onShowOnMap,
  onClose,
  onUiSound,
}) => {
  const s = UI_STRINGS[lang];
  const [tab, setTab] = useState<'quests' | 'inventory'>(initialTab);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(
    progress.inventory[0]?.id ?? null
  );

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (progress.inventory.length === 0) {
      setSelectedItemId(null);
    } else if (!selectedItemId || !progress.inventory.some((i) => i.id === selectedItemId)) {
      setSelectedItemId(progress.inventory[0].id);
    }
  }, [progress.inventory, selectedItemId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && !e.repeat) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const selectedItem: InventoryItem | null =
    progress.inventory.find((i) => i.id === selectedItemId) ?? progress.inventory[0] ?? null;

  const slotCells = Array.from({ length: progress.maxInventorySlots }, (_, idx) => {
    return progress.inventory[idx] ?? null;
  });

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: 'rgba(28, 22, 16, 0.44)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ac-paper ac-pop-up flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl">
        {/* Header with Gold Purse & Tab Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8dfc9] bg-[#f7f1e3] px-6 py-4 shrink-0">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-[#3b2f23]">
              {s.journalTitle}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-[#766654]">
              <span>{s.completedTally(progress.completedCount)}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-[#a86910]">
                <Coins className="h-3.5 w-3.5 text-[#d4911d]" />
                <span>{s.goldCoinsLabel(progress.gold)}</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-full bg-[#ebe1cb] p-1">
              <button
                type="button"
                onClick={() => {
                  onUiSound('tap', 1.04);
                  setTab('quests');
                }}
                className={`ac-pressable flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold whitespace-nowrap cursor-pointer ${
                  tab === 'quests'
                    ? 'bg-[#4e9f6e] text-[#fffdf7]'
                    : 'text-[#5c4d3c] hover:text-[#3b2f23]'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>
                  {s.activeQuestsTab} ({progress.activeQuests.length}/{MAX_ACTIVE_QUESTS})
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onUiSound('tap', 1.08);
                  setTab('inventory');
                }}
                className={`ac-pressable flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold whitespace-nowrap cursor-pointer ${
                  tab === 'inventory'
                    ? 'bg-[#4e9f6e] text-[#fffdf7]'
                    : 'text-[#5c4d3c] hover:text-[#3b2f23]'
                }`}
              >
                <Backpack className="h-3.5 w-3.5" />
                <span>
                  {s.inventoryTab} ({progress.inventory.length}/{progress.maxInventorySlots})
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={s.closeMenuAria}
              className="ac-pressable flex h-9 w-9 items-center justify-center rounded-full bg-[#eae0ca] text-[#5c4d3c] hover:bg-[#dfd2b6] hover:text-[#3b2f23] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tab Body */}
        <div className="ac-scroll flex-1 overflow-y-auto px-6 py-5">
          {tab === 'quests' ? (
            progress.activeQuests.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-[#e8dfc9] bg-[#f5efe0] px-6 py-14 text-center">
                <BookOpen className="h-7 w-7 text-[#94836e]" />
                <div className="font-display text-xl font-semibold text-[#3b2f23]">
                  {s.noActiveQuestsTitle}
                </div>
                <p className="max-w-md text-[13px] leading-relaxed text-[#6b5c4a]">
                  {s.noActiveQuestsBody}
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {progress.activeQuests.map((quest) => {
                  const isPinned = progress.pinnedQuestId === quest.id;
                  const isReady = quest.status === 'ready_to_turn_in' && quest.itemCollected;
                  const ItemIcon = getLostItemIcon(quest.itemVisual);
                  const liveNpcPos = isReady ? getNpcPosition?.(quest.giverNpcId) ?? null : null;
                  const destX = isReady ? (liveNpcPos?.x ?? quest.giverX) : quest.target.x;
                  const destZ = isReady ? (liveNpcPos?.z ?? quest.giverZ) : quest.target.z;
                  const dist = Math.round(Math.hypot(destX - playerPos.x, destZ - playerPos.z));

                  return (
                    <div
                      key={quest.id}
                      className={`rounded-2xl border p-4 ${
                        isReady
                          ? 'border-[#b9dbc4] bg-[#f2f9f4]'
                          : 'border-[#e4dac5] bg-[#fffdf7]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-semibold">
                            <ItemIcon className="h-3.5 w-3.5 text-[#c97a16]" />
                            <span className="text-[#a86910]">
                              {QUEST_TYPE_LABELS[lang][quest.taskType]}
                            </span>
                            <span className="text-[#b5a790]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[#766654]">
                              {quest.giverName} ({quest.giverSettlementName})
                            </span>
                            <span className="text-[#b5a790]" aria-hidden="true">
                              ·
                            </span>
                            <span className={isReady ? 'text-[#2f7a4f]' : 'text-[#8a6d43]'}>
                              {isReady ? s.readyToTurnIn : s.inProgressQuest}
                            </span>
                          </div>

                          <h3 className="font-display mt-0.5 text-xl font-semibold text-[#3b2f23]">
                            {quest.title}
                          </h3>
                          <p className="mt-1 text-[13px] leading-relaxed text-[#5c4d3c]">
                            {quest.pitch}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onPinQuest(quest.id)}
                            className={`ac-pressable flex items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px] font-semibold whitespace-nowrap cursor-pointer ${
                              isPinned
                                ? 'bg-[#e39638] text-[#fffdf7]'
                                : 'bg-[#f2ead8] text-[#5c4d3c] hover:bg-[#e8dec7]'
                            }`}
                          >
                            <Star className={`h-3.5 w-3.5 ${isPinned ? 'fill-current' : ''}`} />
                            <span>{isPinned ? s.pinnedQuest : s.pinQuest}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onAbandonQuest(quest.id)}
                            title={s.abandonQuest}
                            aria-label={s.abandonQuest}
                            className="ac-pressable flex h-8 w-8 items-center justify-center rounded-full bg-[#f2ead8] text-[#876d57] hover:bg-[#f2ded9] hover:text-[#9c3a2d] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Objective & Gold Reward Footer */}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#e9e0cc] pt-3">
                        <div className="space-y-1 text-[12px]">
                          <div className="flex items-center gap-1.5 font-medium text-[#3b2f23]">
                            <MapPin
                              className={`h-3.5 w-3.5 shrink-0 ${
                                isReady ? 'text-[#2f7a4f]' : 'text-[#c97a16]'
                              }`}
                            />
                            <span>
                              {isReady
                                ? s.returnToNpcLabel(quest.giverName, quest.giverSettlementName)
                                : quest.objectiveText}
                            </span>
                            <span className="font-mono-tabular text-[#766654]">· {dist}m</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[11.5px] text-[#6b5c4a]">
                            <Coins className="h-3.5 w-3.5 shrink-0 text-[#d4911d]" />
                            <span>{s.rewardPreviewLabel} :</span>
                            <span className="font-mono-tabular font-semibold text-[#a86910]">
                              +{s.goldCoinsLabel(quest.rewardGold)}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            onUiSound('tap', 1.05);
                            onShowOnMap(destX, destZ);
                          }}
                          className="ac-pressable flex items-center gap-1.5 rounded-full bg-[#efe5ce] px-3.5 py-1.5 text-[12px] font-semibold text-[#3b2f23] hover:bg-[#e5d7b8] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <MapPin className="h-3.5 w-3.5 text-[#4a97b8]" />
                          <span>{s.showOnMap}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-5">
              {/* Purse & Capacity Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e4dac5] bg-[#f7f1e3] px-5 py-3.5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f7e5be] text-[#b57610]">
                    <Coins className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-[#766654]">
                      {lang === 'fr' ? 'Bourse d’or' : 'Gold Purse'}
                    </div>
                    <div className="font-display font-mono-tabular text-xl font-semibold text-[#3b2f23]">
                      {s.goldCoinsLabel(progress.gold)}
                    </div>
                  </div>
                </div>

                <div className="text-right text-[12px] text-[#6b5c4a]">
                  <span className="font-mono-tabular font-semibold text-[#3b2f23]">
                    {s.inventorySlotsLabel(progress.inventory.length, progress.maxInventorySlots)}
                  </span>
                </div>
              </div>

              {/* Basic 20-Slot Inventory Grid */}
              <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-5">
                {slotCells.map((item, idx) => {
                  if (!item) {
                    return (
                      <div
                        key={`empty_${idx}`}
                        className="flex aspect-square items-center justify-center rounded-2xl border border-dashed border-[#dfd4bc] bg-[#f7f2e6]/70"
                        aria-hidden="true"
                      />
                    );
                  }

                  const Icon = getLostItemIcon(item.visualKind);
                  const isSelected = selectedItem?.id === item.id;
                  const isQuest = item.category === 'quest';
                  const isGear = item.category === 'gear';

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onUiSound('tap', 1.06);
                        setSelectedItemId(item.id);
                      }}
                      className={`ac-pressable relative flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border p-2 text-center cursor-pointer transition-colors ${
                        isSelected
                          ? 'border-[#4e9f6e] bg-[#eef7f1]'
                          : isQuest
                            ? 'border-[#e3c283] bg-[#fdf7e8] hover:bg-[#faf0d7]'
                            : isGear
                              ? 'border-[#b9dbc4] bg-[#eef7f1] hover:bg-[#e3f2e8]'
                              : 'border-[#e4dac5] bg-[#fffdf7] hover:bg-[#f7f1e3]'
                      }`}
                    >
                      <div
                        className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                          isQuest
                            ? 'bg-[#f6e3ba] text-[#a86910]'
                            : isGear
                              ? 'bg-[#dff0e5] text-[#2f7a4f]'
                              : 'bg-[#efe6d2] text-[#5c4d3c]'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="w-full truncate text-[11px] font-semibold text-[#3b2f23]">
                        {item.name}
                      </span>
                      {item.quantity > 1 && (
                        <span className="font-mono-tabular absolute right-2 top-1.5 text-[10.5px] font-bold text-[#766654]">
                          ×{item.quantity}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Selected Item Inspector OR Empty Hint */}
              {selectedItem ? (
                <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[#e4dac5] bg-[#fffdf7] p-4">
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                        selectedItem.category === 'quest'
                          ? 'bg-[#f6e3ba] text-[#a86910]'
                          : selectedItem.category === 'gear'
                            ? 'bg-[#dff0e5] text-[#2f7a4f]'
                            : 'bg-[#efe6d2] text-[#5c4d3c]'
                      }`}
                    >
                      {React.createElement(getLostItemIcon(selectedItem.visualKind), {
                        className: 'h-5 w-5',
                      })}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-semibold">
                        <span
                          className={
                            selectedItem.category === 'quest'
                              ? 'text-[#a86910]'
                              : selectedItem.category === 'gear'
                                ? 'text-[#2f7a4f]'
                                : 'text-[#766654]'
                          }
                        >
                          {selectedItem.category === 'quest'
                            ? s.questItemCategory
                            : selectedItem.category === 'gear'
                              ? s.gearItemCategory
                              : s.miscItemCategory}
                        </span>
                        {selectedItem.quantity > 1 && (
                          <>
                            <span className="text-[#b5a790]" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-mono-tabular text-[#766654]">
                              ×{selectedItem.quantity}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="font-display text-lg font-semibold text-[#3b2f23]">
                        {selectedItem.name}
                      </div>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-[#5c4d3c]">
                        {selectedItem.description}
                      </p>
                      {selectedItem.ownerName && selectedItem.ownerSettlementName && (
                        <div className="mt-1.5 text-[12px] font-medium text-[#2f7a4f]">
                          {s.belongsToLabel(
                            selectedItem.ownerName,
                            selectedItem.ownerSettlementName
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {selectedItem.questId && (
                    <button
                      type="button"
                      onClick={() => {
                        const q = progress.activeQuests.find(
                          (item) => item.id === selectedItem.questId
                        );
                        if (!q) return;
                        const livePos = getNpcPosition?.(q.giverNpcId) ?? null;
                        onUiSound('tap', 1.05);
                        onShowOnMap(livePos?.x ?? q.giverX, livePos?.z ?? q.giverZ);
                      }}
                      className="ac-pressable flex items-center gap-1.5 rounded-full bg-[#efe5ce] px-3.5 py-1.5 text-[12px] font-semibold text-[#3b2f23] hover:bg-[#e5d7b8] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <MapPin className="h-3.5 w-3.5 text-[#4a97b8]" />
                      <span>{s.showOnMap}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-[#e8dfc9] bg-[#f5efe0] px-6 py-8 text-center">
                  <div className="font-display text-lg font-semibold text-[#3b2f23]">
                    {s.inventoryEmptyTitle}
                  </div>
                  <p className="max-w-md text-[12.5px] leading-relaxed text-[#6b5c4a]">
                    {s.inventoryEmptyBody}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
