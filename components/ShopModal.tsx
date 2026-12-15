import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Lock,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getLocalizedShopItemDesc,
  getLocalizedShopItemName,
  getLocalizedShopItemPerk,
  SHOP_CATALOG,
} from '../engine/shopCatalog';
import { Language, UI_STRINGS } from '../i18n';
import { ShopItemDefinition, ShopItemId } from '../types';
import { getLostItemIcon } from './QuestJournalModal';

interface ShopModalProps {
  lang: Language;
  gold: number;
  ownedGear: ShopItemId[];
  merchantName?: string | null;
  onPurchase: (itemId: ShopItemId) => {
    ok: boolean;
    reason?: 'already_owned' | 'insufficient_gold';
    remainingGold: number;
  };
  onClose: () => void;
  onUiSound: (kind: 'open' | 'close' | 'tap', pitchMult?: number) => void;
}

export const ShopModal: React.FC<ShopModalProps> = ({
  lang,
  gold,
  ownedGear,
  merchantName,
  onPurchase,
  onClose,
  onUiSound,
}) => {
  const s = UI_STRINGS[lang];
  const ownedSet = new Set(ownedGear);
  const [recentBuyId, setRecentBuyId] = useState<ShopItemId | null>(null);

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

  const explorationItems = SHOP_CATALOG.filter((i) => i.group === 'exploration');
  const upgradeItems = SHOP_CATALOG.filter((i) => i.group === 'upgrades');

  const handleBuy = (item: ShopItemDefinition) => {
    const res = onPurchase(item.id);
    if (res.ok) {
      setRecentBuyId(item.id);
    }
  };

  const renderCard = (item: ShopItemDefinition, featured: boolean) => {
    const Icon = getLostItemIcon(item.visualKind);
    const isOwned = ownedSet.has(item.id);
    const canAfford = gold >= item.priceGold;
    const missing = Math.max(0, item.priceGold - gold);
    const justBought = recentBuyId === item.id;
    const name = getLocalizedShopItemName(item, lang);
    const perk = getLocalizedShopItemPerk(item, lang);
    const desc = getLocalizedShopItemDesc(item, lang);

    return (
      <div
        key={item.id}
        className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-colors ${
          isOwned
            ? 'border-[#c8decb] bg-[#f3f9f5]'
            : featured
              ? 'border-[#e5cfa3] bg-[#fdf8ec]'
              : 'border-[#e8dfc9] bg-[#fffdf7]'
        } ${justBought ? 'ring-2 ring-[#4e9f6e]/50' : ''}`}
      >
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                  isOwned
                    ? 'border-[#b9dbc4] bg-[#e5f3ea] text-[#2f7a4f]'
                    : featured
                      ? 'border-[#e6c98e] bg-[#f9eed4] text-[#b86d1f]'
                      : 'border-[#e8dfc9] bg-[#f5efe0] text-[#766654]'
                }`}
              >
                <Icon className="h-5 w-5" />
              </div>

              <div className="min-w-0">
                <div className="font-display text-[17px] font-semibold leading-tight text-[#3b2f23]">
                  {name}
                </div>
                <div className="mt-0.5 text-[11.5px] font-medium text-[#3b8257]">
                  {perk}
                </div>
              </div>
            </div>

            {!isOwned && (
              <div className="flex items-center gap-1 font-mono-tabular text-[13.5px] font-bold text-[#a86910] shrink-0">
                <Coins className="h-3.5 w-3.5 text-[#d4911d]" />
                <span>{item.priceGold}</span>
              </div>
            )}
          </div>

          <p className="text-[12.5px] leading-relaxed text-[#5c4d3c]">{desc}</p>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[#ece3cf] pt-3">
          {isOwned ? (
            <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#2f7a4f]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{s.shopOwnedLabel}</span>
            </div>
          ) : !canAfford ? (
            <div className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#9b7347]">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>{s.shopNeedMoreGold(missing)}</span>
            </div>
          ) : (
            <span className="text-[11.5px] text-[#766654]">
              {lang === 'fr' ? 'Déblocage permanent' : 'Permanent unlock'}
            </span>
          )}

          {isOwned ? (
            <span className="font-mono-tabular text-[11.5px] font-semibold text-[#3b8257]">
              {item.hotkey
                ? lang === 'fr'
                  ? item.id === 'spyglass'
                    ? 'Touche V'
                    : `Touche ${item.hotkey}`
                  : `Key ${item.hotkey}`
                : '✓'}
            </span>
          ) : (
            <button
              type="button"
              disabled={!canAfford}
              onClick={() => handleBuy(item)}
              className={`ac-pressable inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-semibold whitespace-nowrap shrink-0 ${
                canAfford
                  ? 'bg-[#4e9f6e] text-[#fffdf7] hover:bg-[#3b8257] cursor-pointer'
                  : 'bg-[#e8dec7] text-[#8d7f6c] cursor-not-allowed'
              }`}
            >
              <span>{canAfford ? s.shopBuyBtn(item.priceGold) : s.shopNotEnoughGold}</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: 'rgba(28, 22, 16, 0.44)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onUiSound('close');
          onClose();
        }
      }}
    >
      <div className="ac-paper ac-pop-up flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl">
        {/* Header with Title & Live Gold Purse */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8dfc9] bg-[#f7f1e3] px-6 py-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#e3c283] bg-[#fbf2dc] text-[#b86d1f]">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display truncate text-2xl font-semibold tracking-tight text-[#3b2f23]">
                {s.shopTitle}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[#766654]">
                {merchantName && (
                  <>
                    <span className="font-semibold text-[#3b8257]">{merchantName}</span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>{s.shopSubtitle}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 font-mono-tabular text-[14px] font-bold text-[#a86910]">
              <Coins className="h-4 w-4 text-[#d4911d]" />
              <span>{s.goldCoinsLabel(gold)}</span>
            </div>

            <button
              type="button"
              onClick={() => {
                onUiSound('close');
                onClose();
              }}
              aria-label={s.closeMenuAria}
              className="ac-pressable flex h-8 w-8 items-center justify-center rounded-full bg-[#eae0ca] text-[#5c4d3c] hover:bg-[#dfd2b6] hover:text-[#3b2f23] shrink-0 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Outfitter Catalog */}
        <div className="ac-scroll flex-1 overflow-y-auto px-6 py-5 space-y-6">
          <section className="space-y-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[#b86d1f]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>{s.shopExplorationSection}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {explorationItems.map((item) => renderCard(item, true))}
            </div>
          </section>

          <section className="space-y-3">
            <div className="text-[11px] font-semibold tracking-wide text-[#766654]">
              {s.shopUpgradesSection}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {upgradeItems.map((item) => renderCard(item, false))}
            </div>
          </section>
        </div>

        {/* Quiet Footer Hint */}
        <div className="flex items-center justify-between gap-3 border-t border-[#e8dfc9] bg-[#f7f1e3] px-6 py-3 text-[12px] text-[#766654] shrink-0">
          <span>{s.shopEarnHint}</span>
          <span className="font-mono-tabular text-[11.5px] font-semibold text-[#5c4d3c] whitespace-nowrap">
            {ownedGear.length} / {SHOP_CATALOG.length}
          </span>
        </div>
      </div>
    </div>
  );
};
