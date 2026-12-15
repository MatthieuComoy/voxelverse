import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AchievementsModal } from './components/AchievementsModal';
import { CaravanModal } from './components/CaravanModal';
import { CharacterCreator } from './components/CharacterCreator';
import { DialoguePanel } from './components/DialoguePanel';
import { HarborModal } from './components/HarborModal';
import { MainMenu } from './components/MainMenu';
import { QuestJournalModal } from './components/QuestJournalModal';
import { ShopModal } from './components/ShopModal';
import { DiscoveryBanner, WorldHud } from './components/WorldHud';
import { WorldMapOverlay } from './components/WorldMapOverlay';
import {
  ACHIEVEMENT_CATALOG,
  getLocalizedAchievementDesc,
  getLocalizedAchievementTitle,
} from './engine/achievementCatalog';
import {
  CharacterAppearance,
  loadSavedAppearance,
  saveAppearance,
} from './engine/characterCustomization';
import { MAX_ACTIVE_QUESTS, MAX_INVENTORY_SLOTS } from './engine/questSystem';
import { VoxelWorldEngine } from './engine/VoxelWorldEngine';
import { Language, loadInitialLanguage, saveLanguage, UI_STRINGS } from './i18n';
import {
  AchievementSnapshot,
  BiomeId,
  CaravanStationContext,
  DialogueSession,
  HarborStationContext,
  HudSnapshot,
  MapOverlaySnapshot,
  QuestProgressSnapshot,
  QuestRecord,
  ShopItemId,
  WeatherMode,
} from './types';

const SEED_STORAGE_KEY = 'voxelverse_world_seed_v2';

function loadInitialSeed(): number {
  try {
    const saved = localStorage.getItem(SEED_STORAGE_KEY);
    if (saved) {
      const parsed = parseInt(saved, 10);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  } catch {
    // Ignore storage access errors
  }
  return 42817; // Curated scenic initial seed with rolling meadows, peaks, rivers, and nearby village
}

function isTextTypingTarget(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) {
    const t = target.type.toLowerCase();
    return t !== 'range' && t !== 'checkbox' && t !== 'radio' && t !== 'button' && t !== 'submit';
  }
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  return false;
}

const INITIAL_HUD: HudSnapshot = {
  biome: BiomeId.GRASSY_PLAINS,
  regionName: 'Sunmeadow Plains',
  kingdom: null,
  altitude: 34,
  headingDeg: 0,
  cardinal: 'N',
  timeOfDay: 0.44,
  timeFormatted: '10:33',
  timePhase: 'Morning',
  isDayCyclePaused: false,
  weather: 'clear',
  weatherMode: 'auto',
  weatherIntensity: 0,
  isGliding: false,
  isClimbing: false,
  isSwimming: false,
  isSailing: false,
  isSailDeployed: false,
  isRidingCaravan: false,
  isRidingShip: false,
  isSitting: false,
  isSpyglassActive: false,
  spyglassZoom: 3.4,
  ownedGear: [],
  isInCave: false,
  isPointerLocked: false,
  isMapOpen: false,
  discoveredCount: 0,
  activeLandmarkName: null,
  activeLandmarkSubtitle: null,
  activeLandmarkDescription: null,
  activeLandmarkEconomy: null,
  nearestLandmarkName: null,
  nearestLandmarkKind: null,
  nearestLandmarkDist: 0,
  nearestLandmarkBearingDeg: 0,
  seed: 42817,
  audioEnabled: true,
  audioVolume: 0.55,
  loadedChunks: 0,
  hasActiveCamp: false,
  canPackCamp: false,
  canLaunchBoat: false,
  nearbyNpc: null,
  nearbyLostItem: null,
  nearbyCaravanPost: null,
  caravanRide: null,
  nearbyHarborPost: null,
  shipVoyage: null,
  restPrompt: null,
  boatPrompt: null,
  sleepState: null,
};

const INITIAL_QUEST_PROGRESS: QuestProgressSnapshot = {
  activeQuests: [],
  pinnedQuestId: null,
  completedCount: 0,
  gold: 0,
  inventory: [],
  maxInventorySlots: MAX_INVENTORY_SLOTS,
  ownedGear: [],
};

const INITIAL_ACHIEVEMENTS: AchievementSnapshot = {
  entries: ACHIEVEMENT_CATALOG.map((def) => ({
    id: def.id,
    unlocked: false,
    unlockedAt: null,
    currentValue: 0,
    targetValue: def.targetValue,
    discoveredPlaceName: null,
  })),
  unlockedCount: 0,
  totalCount: ACHIEVEMENT_CATALOG.length,
  stats: {
    highestAltitude: 0,
    deepestCaveDepth: 0,
    lowestCaveY: null,
    caveSectorsVisited: 0,
    biomeWondersDiscovered: 0,
    legendaryClassesDiscovered: 0,
  },
};

const App: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<VoxelWorldEngine | null>(null);
  const discoveryTimerRef = useRef<number | null>(null);

  const [lang, setLang] = useState<Language>(() => loadInitialLanguage());
  const savedProfile = useMemo(() => loadSavedAppearance(), []);
  const [appearance, setAppearance] = useState<CharacterAppearance>(
    () => savedProfile.appearance
  );
  const [hasPlayedSession, setHasPlayedSession] = useState<boolean>(
    () => savedProfile.hasSaved
  );
  const [mainMenuOpen, setMainMenuOpen] = useState<boolean>(true);
  const [creatorMode, setCreatorMode] = useState<'menu' | 'edit' | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [mapSnapshot, setMapSnapshot] = useState<MapOverlaySnapshot | null>(null);
  const [dialogueSession, setDialogueSession] = useState<DialogueSession | null>(null);
  const [questProgress, setQuestProgress] = useState<QuestProgressSnapshot>(INITIAL_QUEST_PROGRESS);
  const [achievements, setAchievements] = useState<AchievementSnapshot>(INITIAL_ACHIEVEMENTS);
  const [caravanStationContext, setCaravanStationContext] = useState<CaravanStationContext | null>(
    null
  );
  const [harborStationContext, setHarborStationContext] = useState<HarborStationContext | null>(
    null
  );
  const [journalTab, setJournalTab] = useState<'quests' | 'inventory' | null>(null);
  const [shopState, setShopState] = useState<{ open: boolean; merchantName: string | null }>({
    open: false,
    merchantName: null,
  });
  const [badgesOpen, setBadgesOpen] = useState<boolean>(false);
  const [discovery, setDiscovery] = useState<DiscoveryBanner | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const initialLangRef = useRef<Language>(lang);
  const currentLangRef = useRef<Language>(lang);
  const initialAppearanceRef = useRef<CharacterAppearance>(appearance);

  const showBanner = useCallback((banner: DiscoveryBanner, durationMs = 4800) => {
    setDiscovery(banner);
    if (discoveryTimerRef.current !== null) {
      window.clearTimeout(discoveryTimerRef.current);
    }
    discoveryTimerRef.current = window.setTimeout(() => {
      setDiscovery(null);
      discoveryTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    currentLangRef.current = lang;
    document.documentElement.lang = lang;
    saveLanguage(lang);
    engineRef.current?.setLanguage(lang);
  }, [lang]);

  useEffect(() => {
    engineRef.current?.setTitleScreenMode(mainMenuOpen && creatorMode === null);
    engineRef.current?.setInputPaused(
      mainMenuOpen ||
        creatorMode !== null ||
        caravanStationContext !== null ||
        harborStationContext !== null ||
        journalTab !== null ||
        shopState.open ||
        badgesOpen
    );
  }, [
    mainMenuOpen,
    creatorMode,
    caravanStationContext,
    harborStationContext,
    journalTab,
    shopState.open,
    badgesOpen,
  ]);

  // 'J' toggles Quest Journal, 'Tab' toggles Inventory, 'O' toggles Shop, 'U' toggles Explorer Badges
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTextTypingTarget(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (
        mainMenuOpen ||
        creatorMode !== null ||
        dialogueSession !== null ||
        caravanStationContext !== null ||
        harborStationContext !== null
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'j' || e.code === 'KeyJ') {
        e.preventDefault();
        setShopState({ open: false, merchantName: null });
        setBadgesOpen(false);
        setJournalTab((prev) => {
          const next = prev === 'quests' ? null : 'quests';
          if (next) engineRef.current?.setMapOpen(false);
          engineRef.current?.playUiSound(next ? 'open' : 'close');
          return next;
        });
      } else if (e.code === 'Tab') {
        e.preventDefault();
        setShopState({ open: false, merchantName: null });
        setBadgesOpen(false);
        setJournalTab((prev) => {
          const next = prev === 'inventory' ? null : 'inventory';
          if (next) engineRef.current?.setMapOpen(false);
          engineRef.current?.playUiSound(next ? 'open' : 'close');
          return next;
        });
      } else if (key === 'o' || e.code === 'KeyO') {
        e.preventDefault();
        setJournalTab(null);
        setBadgesOpen(false);
        setShopState((prev) => {
          const nextOpen = !prev.open;
          if (nextOpen) {
            engineRef.current?.setMapOpen(false);
            engineRef.current?.setSpyglassActive(false);
          }
          engineRef.current?.playUiSound(nextOpen ? 'open' : 'close');
          return { open: nextOpen, merchantName: null };
        });
      } else if (key === 'u' || e.code === 'KeyU') {
        e.preventDefault();
        setJournalTab(null);
        setShopState({ open: false, merchantName: null });
        setBadgesOpen((prev) => {
          const nextOpen = !prev;
          if (nextOpen) {
            engineRef.current?.setMapOpen(false);
            engineRef.current?.setSpyglassActive(false);
          }
          engineRef.current?.playUiSound(nextOpen ? 'open' : 'close');
          return nextOpen;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mainMenuOpen, creatorMode, dialogueSession, caravanStationContext, harborStationContext]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialSeed = loadInitialSeed();
    const engine = new VoxelWorldEngine(
      container,
      initialSeed,
      {
        onHudUpdate: (snapshot) => setHud(snapshot),
        onMapUpdate: (snapshot) => setMapSnapshot(snapshot),
        onDialogueChange: (session) => setDialogueSession(session),
        onQuestProgressChange: (snapshot) => setQuestProgress(snapshot),
        onAchievementsChange: (snapshot) => setAchievements(snapshot),
        onAchievementUnlocked: (event) => {
          const activeLang = currentLangRef.current;
          const strings = UI_STRINGS[activeLang];
          const tierLabel =
            event.definition.tier === 'gold'
              ? strings.badgeTierGold
              : event.definition.tier === 'silver'
                ? strings.badgeTierSilver
                : strings.badgeTierBronze;
          showBanner(
            {
              name: getLocalizedAchievementTitle(event.definition, activeLang),
              subtitle: strings.badgeUnlockedBannerKicker(tierLabel),
              description: getLocalizedAchievementDesc(event.definition, activeLang),
              goldEarned: event.rewardGold,
              achievement: {
                emblem: event.definition.emblem,
                category: event.definition.category,
                tier: event.definition.tier,
              },
            },
            6200
          );
        },
        onCaravanStationOpen: (context) => {
          setJournalTab(null);
          setShopState({ open: false, merchantName: null });
          setBadgesOpen(false);
          setHarborStationContext(null);
          setCaravanStationContext(context);
        },
        onHarborStationOpen: (context) => {
          setJournalTab(null);
          setShopState({ open: false, merchantName: null });
          setBadgesOpen(false);
          setCaravanStationContext(null);
          setHarborStationContext(context);
        },
        onQuestEventBanner: (banner) => {
          showBanner(banner, banner.goldEarned ? 5800 : 4600);
        },
        onLandmarkDiscovered: (name, subtitle, description, kingdom) => {
          showBanner({
            name,
            subtitle,
            description: description ?? null,
            kingdom: kingdom ?? null,
          });
        },
        onContextLost: (lost) => setContextLost(lost),
      },
      initialLangRef.current,
      initialAppearanceRef.current
    );

    engine.setInputPaused(true);
    engineRef.current = engine;
    setQuestProgress(engine.getQuestSnapshot());
    setAchievements(engine.getAchievementSnapshot());

    return () => {
      if (discoveryTimerRef.current !== null) {
        window.clearTimeout(discoveryTimerRef.current);
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, [showBanner]);

  const handleSetTimeOfDay = useCallback((t: number) => {
    engineRef.current?.setTimeOfDay(t);
  }, []);

  const handleTogglePauseCycle = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setDayCyclePaused(!hud.isDayCyclePaused);
  }, [hud.isDayCyclePaused]);

  const handleSetWeatherMode = useCallback((mode: WeatherMode) => {
    engineRef.current?.setWeatherMode(mode);
  }, []);

  const handleToggleGlider = useCallback(() => {
    engineRef.current?.toggleGlider();
  }, []);

  const handleToggleSpyglass = useCallback(() => {
    engineRef.current?.toggleSpyglass();
  }, []);

  const handleToggleCamp = useCallback(() => {
    engineRef.current?.toggleCamp();
  }, []);

  const handleBoatAction = useCallback(() => {
    engineRef.current?.handleBoatAction();
  }, []);

  const handleToggleBoatSail = useCallback(() => {
    engineRef.current?.toggleBoatSail();
  }, []);

  const handleRestUntilMorning = useCallback(() => {
    engineRef.current?.restUntilMorning();
  }, []);

  const handleTalkNpc = useCallback(() => {
    engineRef.current?.openDialogueWithNearbyNpc();
  }, []);

  const handleSelectDialogueTopic = useCallback((topicId: string) => {
    engineRef.current?.selectDialogueTopic(topicId);
  }, []);

  const handleCloseDialogue = useCallback(() => {
    engineRef.current?.closeDialogue();
  }, []);

  const handleOpenCaravanStation = useCallback(() => {
    engineRef.current?.openNearbyCaravanStation();
  }, []);

  const handleCloseCaravanStation = useCallback(() => {
    engineRef.current?.playUiSound('close');
    setCaravanStationContext(null);
  }, []);

  const handleStartCaravanJourney = useCallback(
    (originLandmarkId: string, destLandmarkId: string) => {
      setCaravanStationContext(null);
      engineRef.current?.startCaravanJourney(originLandmarkId, destLandmarkId);
    },
    []
  );

  const handleDismountCaravan = useCallback(() => {
    engineRef.current?.dismountCaravan();
  }, []);

  const handleOpenHarborStation = useCallback(() => {
    engineRef.current?.openNearbyHarborStation();
  }, []);

  const handleCloseHarborStation = useCallback(() => {
    engineRef.current?.playUiSound('close');
    setHarborStationContext(null);
  }, []);

  const handleStartShipVoyage = useCallback(
    (originLandmarkId: string, destLandmarkId: string) => {
      setHarborStationContext(null);
      engineRef.current?.startShipVoyage(originLandmarkId, destLandmarkId);
    },
    []
  );

  const handleDismountShip = useCallback(() => {
    engineRef.current?.dismountShip();
  }, []);

  const handleToggleSit = useCallback(() => {
    engineRef.current?.toggleSit();
  }, []);

  const handleCollectLostItem = useCallback(() => {
    engineRef.current?.collectNearbyLostItem();
  }, []);

  const handleOpenJournal = useCallback(() => {
    engineRef.current?.setMapOpen(false);
    setCaravanStationContext(null);
    setHarborStationContext(null);
    setShopState({ open: false, merchantName: null });
    setBadgesOpen(false);
    setJournalTab('quests');
  }, []);

  const handleOpenInventory = useCallback(() => {
    engineRef.current?.setMapOpen(false);
    setCaravanStationContext(null);
    setHarborStationContext(null);
    setShopState({ open: false, merchantName: null });
    setBadgesOpen(false);
    setJournalTab('inventory');
  }, []);

  const handleCloseJournal = useCallback(() => {
    engineRef.current?.playUiSound('close');
    setJournalTab(null);
  }, []);

  const handleOpenShop = useCallback((merchantName?: string) => {
    engineRef.current?.setMapOpen(false);
    engineRef.current?.setSpyglassActive(false);
    if (merchantName) {
      engineRef.current?.closeDialogue();
    }
    setCaravanStationContext(null);
    setHarborStationContext(null);
    setJournalTab(null);
    setBadgesOpen(false);
    setShopState({ open: true, merchantName: merchantName ?? null });
  }, []);

  const handleCloseShop = useCallback(() => {
    setShopState({ open: false, merchantName: null });
  }, []);

  const handleOpenBadges = useCallback(() => {
    engineRef.current?.setMapOpen(false);
    engineRef.current?.setSpyglassActive(false);
    setCaravanStationContext(null);
    setHarborStationContext(null);
    setJournalTab(null);
    setShopState({ open: false, merchantName: null });
    setBadgesOpen(true);
  }, []);

  const handleCloseBadges = useCallback(() => {
    setBadgesOpen(false);
  }, []);

  const handlePurchaseShopItem = useCallback((itemId: ShopItemId) => {
    if (!engineRef.current) {
      return { ok: false, remainingGold: 0 };
    }
    return engineRef.current.purchaseShopItem(itemId);
  }, []);

  const handleAcceptQuest = useCallback((quest: QuestRecord) => {
    if (!engineRef.current) return { ok: false as const };
    return engineRef.current.acceptQuest(quest);
  }, []);

  const handlePinQuest = useCallback((questId: string) => {
    engineRef.current?.pinQuest(questId);
  }, []);

  const handleAbandonQuest = useCallback((questId: string) => {
    engineRef.current?.abandonQuest(questId);
  }, []);

  const handleCompleteQuestWithActiveNpc = useCallback((questId: string) => {
    engineRef.current?.completeQuestWithActiveNpc(questId);
  }, []);

  const handleShowQuestOnMap = useCallback((x: number, z: number) => {
    setJournalTab(null);
    engineRef.current?.openMapAt(x, z);
  }, []);

  const handleGetNpcPosition = useCallback((npcId: string) => {
    return engineRef.current?.getNpcLivePosition(npcId) ?? null;
  }, []);

  const handleToggleMap = useCallback(() => {
    engineRef.current?.toggleMap();
  }, []);

  const handleCloseMap = useCallback(() => {
    engineRef.current?.setMapOpen(false);
  }, []);

  const handleCenterMap = useCallback(() => {
    engineRef.current?.centerMapOnPlayer();
  }, []);

  const handlePanMapTo = useCallback((x: number, z: number) => {
    engineRef.current?.panMapTo(x, z);
  }, []);

  const handleZoomIn = useCallback(() => {
    engineRef.current?.zoomMap(0.72);
  }, []);

  const handleZoomOut = useCallback(() => {
    engineRef.current?.zoomMap(1.38);
  }, []);

  const handleToggleMapBorders = useCallback(() => {
    engineRef.current?.toggleMapBorders();
  }, []);

  const handleToggleAudio = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setAudioEnabled(!hud.audioEnabled);
  }, [hud.audioEnabled]);

  const handleChangeVolume = useCallback((v: number) => {
    engineRef.current?.setAudioVolume(v);
  }, []);

  const handleNewWorld = useCallback(() => {
    const nextSeed = Math.floor(10000 + Math.random() * 899999);
    try {
      localStorage.setItem(SEED_STORAGE_KEY, String(nextSeed));
    } catch {
      // Ignore storage access errors
    }
    setDiscovery(null);
    setCaravanStationContext(null);
    setHarborStationContext(null);
    setJournalTab(null);
    setShopState({ open: false, merchantName: null });
    setBadgesOpen(false);
    engineRef.current?.regenerateWorld(nextSeed);
  }, []);

  const handleLockPointer = useCallback(() => {
    engineRef.current?.requestPointerLock();
  }, []);

  const handleUiSound = useCallback((kind: 'open' | 'close' | 'tap', pitchMult = 1) => {
    engineRef.current?.playUiSound(kind, pitchMult);
  }, []);

  const handleChangeLanguage = useCallback((nextLang: Language) => {
    setLang(nextLang);
    setDiscovery(null);
  }, []);

  const handleStartPlay = useCallback(() => {
    setHasPlayedSession(true);
    setMainMenuOpen(false);
    setCreatorMode(null);
  }, []);

  const handleOpenMainMenu = useCallback(() => {
    engineRef.current?.setMapOpen(false);
    engineRef.current?.closeDialogue();
    setCaravanStationContext(null);
    setHarborStationContext(null);
    setJournalTab(null);
    setShopState({ open: false, merchantName: null });
    setBadgesOpen(false);
    setCreatorMode(null);
    setMainMenuOpen(true);
  }, []);

  const handleCustomizeFromMenu = useCallback(() => {
    setCreatorMode('menu');
  }, []);

  const handleConfirmCharacter = useCallback((nextAppearance: CharacterAppearance) => {
    saveAppearance(nextAppearance);
    setAppearance(nextAppearance);
    setHasPlayedSession(true);
    engineRef.current?.setPlayerAppearance(nextAppearance);
    engineRef.current?.playUiSound('open', 1.08);
    setCreatorMode(null);
    setMainMenuOpen(false);
  }, []);

  const handleOpenCharacterCreator = useCallback(() => {
    setCreatorMode('edit');
  }, []);

  const handleCancelCharacterCreator = useCallback(() => {
    engineRef.current?.playUiSound('close');
    setCreatorMode(null);
  }, []);

  const readyQuestCount = useMemo(
    () => questProgress.activeQuests.filter((q) => q.status === 'ready_to_turn_in').length,
    [questProgress.activeQuests]
  );

  const dialogueTurnInQuests = useMemo(() => {
    if (!dialogueSession || !engineRef.current) return [];
    return engineRef.current.getActiveNpcTurnInQuests();
  }, [dialogueSession, questProgress.activeQuests, questProgress.inventory]);

  const dialogueAvailableOffer = useMemo(() => {
    if (!dialogueSession || !engineRef.current) return null;
    return engineRef.current.getActiveNpcFetchOffer();
  }, [dialogueSession, questProgress.activeQuests, questProgress.completedCount, lang]);

  const dialogueInProgressQuest = useMemo(() => {
    if (!dialogueSession || !engineRef.current) return null;
    return engineRef.current.getActiveNpcInProgressQuest();
  }, [dialogueSession, questProgress.activeQuests]);

  const playerPos = engineRef.current?.getPlayerPosition() ?? { x: 0, z: 0 };

  const t = UI_STRINGS[lang];

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Dedicated Isolated WebGL Canvas Container */}
      <div
        ref={mountRef}
        className="absolute inset-0 z-0 h-full w-full cursor-grab active:cursor-grabbing"
      />

      {/* Graceful WebGL Context Loss Fallback */}
      {contextLost && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center p-6 text-center"
          style={{
            background: 'linear-gradient(180deg, #4b94d1 0%, #9ad1f5 100%)',
          }}
        >
          <div className="ac-paper max-w-sm rounded-3xl p-6">
            <h2 className="font-display text-2xl font-semibold text-[#3b2f23]">
              {t.contextLostTitle}
            </h2>
            <p className="mt-2 text-sm text-[#6b5c4a]">{t.contextLostBody}</p>
          </div>
        </div>
      )}

      {/* Launch Main Menu over Live Scenic 3D Panorama */}
      {mainMenuOpen && creatorMode === null && !contextLost && (
        <MainMenu
          lang={lang}
          seed={hud.seed}
          regionName={hud.regionName}
          biome={hud.biome}
          audioEnabled={hud.audioEnabled}
          hasVisitedBefore={hasPlayedSession}
          onPlay={handleStartPlay}
          onCustomizeCharacter={handleCustomizeFromMenu}
          onNewWorld={handleNewWorld}
          onChangeLanguage={handleChangeLanguage}
          onToggleAudio={handleToggleAudio}
          onUiSound={handleUiSound}
        />
      )}

      {/* Interactive 3D World Atlas Overlay OR Minimal Semantic Gameplay HUD */}
      {!mainMenuOpen &&
        creatorMode === null &&
        (hud.isMapOpen && mapSnapshot ? (
          <WorldMapOverlay
            lang={lang}
            snapshot={mapSnapshot}
            discoveredCount={hud.discoveredCount}
            onClose={handleCloseMap}
            onCenterPlayer={handleCenterMap}
            onPanTo={handlePanMapTo}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onToggleBorders={handleToggleMapBorders}
            onUiSound={handleUiSound}
          />
        ) : (
          <WorldHud
            lang={lang}
            hud={hud}
            discovery={discovery}
            activeQuestCount={questProgress.activeQuests.length}
            readyQuestCount={readyQuestCount}
            inventoryItemCount={questProgress.inventory.length}
            unlockedBadgeCount={achievements.unlockedCount}
            totalBadgeCount={achievements.totalCount}
            gold={questProgress.gold}
            onChangeLanguage={handleChangeLanguage}
            onSetTimeOfDay={handleSetTimeOfDay}
            onTogglePauseCycle={handleTogglePauseCycle}
            onSetWeatherMode={handleSetWeatherMode}
            onToggleGlider={handleToggleGlider}
            onToggleSpyglass={handleToggleSpyglass}
            onToggleMap={handleToggleMap}
            onToggleCamp={handleToggleCamp}
            onBoatAction={handleBoatAction}
            onToggleBoatSail={handleToggleBoatSail}
            onRestUntilMorning={handleRestUntilMorning}
            onTalkNpc={handleTalkNpc}
            onOpenJournal={handleOpenJournal}
            onOpenInventory={handleOpenInventory}
            onOpenShop={() => handleOpenShop()}
            onOpenBadges={handleOpenBadges}
            onOpenCaravanStation={handleOpenCaravanStation}
            onDismountCaravan={handleDismountCaravan}
            onOpenHarborStation={handleOpenHarborStation}
            onDismountShip={handleDismountShip}
            onToggleSit={handleToggleSit}
            onCollectLostItem={handleCollectLostItem}
            onToggleAudio={handleToggleAudio}
            onChangeVolume={handleChangeVolume}
            onNewWorld={handleNewWorld}
            onOpenCharacterCreator={handleOpenCharacterCreator}
            onOpenMainMenu={handleOpenMainMenu}
            onLockPointer={handleLockPointer}
            onUiSound={handleUiSound}
          />
        ))}

      {/* Morrowind-Style Hypertext NPC Dialogue Window with Direct Fetch Quests */}
      {!mainMenuOpen && creatorMode === null && dialogueSession && !hud.isMapOpen && (
        <DialoguePanel
          lang={lang}
          session={dialogueSession}
          activeQuestCount={questProgress.activeQuests.length}
          maxActiveQuests={MAX_ACTIVE_QUESTS}
          turnInQuests={dialogueTurnInQuests}
          availableOffer={dialogueAvailableOffer}
          inProgressQuest={dialogueInProgressQuest}
          onSelectTopic={handleSelectDialogueTopic}
          onAcceptQuest={handleAcceptQuest}
          onCompleteQuest={handleCompleteQuestWithActiveNpc}
          onOpenShop={handleOpenShop}
          onClose={handleCloseDialogue}
        />
      )}

      {/* Town-Edge Caravan Route Station Modal */}
      {!mainMenuOpen && creatorMode === null && caravanStationContext && !hud.isMapOpen && (
        <CaravanModal
          lang={lang}
          context={caravanStationContext}
          playerGold={questProgress.gold}
          onStartJourney={handleStartCaravanJourney}
          onClose={handleCloseCaravanStation}
          onUiSound={handleUiSound}
        />
      )}

      {/* Grand Port City Maritime Ship Lines Modal */}
      {!mainMenuOpen && creatorMode === null && harborStationContext && !hud.isMapOpen && (
        <HarborModal
          lang={lang}
          context={harborStationContext}
          playerGold={questProgress.gold}
          onStartVoyage={handleStartShipVoyage}
          onClose={handleCloseHarborStation}
          onUiSound={handleUiSound}
        />
      )}

      {/* Explorer's Outfitter Shop Modal */}
      {!mainMenuOpen && creatorMode === null && shopState.open && !hud.isMapOpen && (
        <ShopModal
          lang={lang}
          gold={questProgress.gold}
          ownedGear={questProgress.ownedGear}
          merchantName={shopState.merchantName}
          onPurchase={handlePurchaseShopItem}
          onClose={handleCloseShop}
          onUiSound={handleUiSound}
        />
      )}

      {/* Explorer Achievement Badges Modal */}
      {!mainMenuOpen && creatorMode === null && badgesOpen && !hud.isMapOpen && (
        <AchievementsModal
          lang={lang}
          snapshot={achievements}
          onClose={handleCloseBadges}
          onUiSound={handleUiSound}
        />
      )}

      {/* Quest Journal & Basic Inventory Modal */}
      {!mainMenuOpen && creatorMode === null && journalTab !== null && !hud.isMapOpen && (
        <QuestJournalModal
          lang={lang}
          progress={questProgress}
          playerPos={playerPos}
          initialTab={journalTab}
          getNpcPosition={handleGetNpcPosition}
          onPinQuest={handlePinQuest}
          onAbandonQuest={handleAbandonQuest}
          onShowOnMap={handleShowQuestOnMap}
          onClose={handleCloseJournal}
          onUiSound={handleUiSound}
        />
      )}

      {/* 30x30x30 Interactive 3D Micro-Voxel Character Creator */}
      {creatorMode !== null && (
        <CharacterCreator
          initialAppearance={appearance}
          language={lang}
          isFirstStart={creatorMode === 'menu'}
          onLanguageChange={handleChangeLanguage}
          onConfirm={handleConfirmCharacter}
          onCancel={handleCancelCharacterCreator}
        />
      )}
    </div>
  );
};

export default App;