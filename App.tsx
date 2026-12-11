import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DialoguePanel } from './components/DialoguePanel';
import { DiscoveryBanner, WorldHud } from './components/WorldHud';
import { WorldMapOverlay } from './components/WorldMapOverlay';
import { VoxelWorldEngine } from './engine/VoxelWorldEngine';
import { Language, loadInitialLanguage, saveLanguage, UI_STRINGS } from './i18n';
import { BiomeId, DialogueSession, HudSnapshot, MapOverlaySnapshot } from './types';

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
  isGliding: false,
  isClimbing: false,
  isSwimming: false,
  isSailing: false,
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
  restPrompt: null,
  boatPrompt: null,
  sleepState: null,
};

const App: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<VoxelWorldEngine | null>(null);
  const discoveryTimerRef = useRef<number | null>(null);

  const [lang, setLang] = useState<Language>(() => loadInitialLanguage());
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [mapSnapshot, setMapSnapshot] = useState<MapOverlaySnapshot | null>(null);
  const [dialogueSession, setDialogueSession] = useState<DialogueSession | null>(null);
  const [discovery, setDiscovery] = useState<DiscoveryBanner | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const initialLangRef = useRef<Language>(lang);

  useEffect(() => {
    document.documentElement.lang = lang;
    saveLanguage(lang);
    engineRef.current?.setLanguage(lang);
  }, [lang]);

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
        onLandmarkDiscovered: (name, subtitle, description, kingdom) => {
          setDiscovery({
            name,
            subtitle,
            description: description ?? null,
            kingdom: kingdom ?? null,
          });
          if (discoveryTimerRef.current !== null) {
            window.clearTimeout(discoveryTimerRef.current);
          }
          discoveryTimerRef.current = window.setTimeout(() => {
            setDiscovery(null);
            discoveryTimerRef.current = null;
          }, 4800);
        },
        onContextLost: (lost) => setContextLost(lost),
      },
      initialLangRef.current
    );

    engineRef.current = engine;

    return () => {
      if (discoveryTimerRef.current !== null) {
        window.clearTimeout(discoveryTimerRef.current);
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSetTimeOfDay = useCallback((t: number) => {
    engineRef.current?.setTimeOfDay(t);
  }, []);

  const handleTogglePauseCycle = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setDayCyclePaused(!hud.isDayCyclePaused);
  }, [hud.isDayCyclePaused]);

  const handleToggleGlider = useCallback(() => {
    engineRef.current?.toggleGlider();
  }, []);

  const handleToggleCamp = useCallback(() => {
    engineRef.current?.toggleCamp();
  }, []);

  const handleBoatAction = useCallback(() => {
    engineRef.current?.handleBoatAction();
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
    engineRef.current?.zoomMap(0.76);
  }, []);

  const handleZoomOut = useCallback(() => {
    engineRef.current?.zoomMap(1.3);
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

      {/* Interactive 3D World Atlas Overlay OR Minimal Semantic Gameplay HUD */}
      {hud.isMapOpen && mapSnapshot ? (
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
          onChangeLanguage={handleChangeLanguage}
          onSetTimeOfDay={handleSetTimeOfDay}
          onTogglePauseCycle={handleTogglePauseCycle}
          onToggleGlider={handleToggleGlider}
          onToggleMap={handleToggleMap}
          onToggleCamp={handleToggleCamp}
          onBoatAction={handleBoatAction}
          onRestUntilMorning={handleRestUntilMorning}
          onTalkNpc={handleTalkNpc}
          onToggleAudio={handleToggleAudio}
          onChangeVolume={handleChangeVolume}
          onNewWorld={handleNewWorld}
          onLockPointer={handleLockPointer}
          onUiSound={handleUiSound}
        />
      )}

      {/* Morrowind-Style Hypertext NPC Dialogue Window */}
      {dialogueSession && !hud.isMapOpen && (
        <DialoguePanel
          lang={lang}
          session={dialogueSession}
          onSelectTopic={handleSelectDialogueTopic}
          onClose={handleCloseDialogue}
        />
      )}
    </div>
  );
};

export default App;