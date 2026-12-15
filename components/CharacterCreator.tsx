import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  Palette,
  RotateCcw,
  Scissors,
  Shuffle,
  Smile,
  Sparkles,
  User,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Language } from '../i18n';
import {
  CharacterAppearance,
  EYE_PALETTE,
  EYE_STYLES,
  HAIR_PALETTE,
  HAIR_STYLES,
  HEAD_STYLES,
  NOSE_STYLES,
  OUTFIT_PALETTE,
  SCARF_PALETTE,
  SKIN_PALETTE,
  StyleOptionMeta,
  generateRandomAppearance,
} from '../engine/characterCustomization';
import { buildPlayerPreviewGroup, safeDisposeObject3D } from '../engine/microVoxelActors';

type CreatorTab = 'hair' | 'head' | 'eyes' | 'nose' | 'colors';
type CameraMode = 'face' | 'body';

interface CharacterCreatorProps {
  initialAppearance: CharacterAppearance;
  language: Language;
  isFirstStart: boolean;
  onLanguageChange: (lang: Language) => void;
  onConfirm: (appearance: CharacterAppearance) => void;
  onCancel?: () => void;
}

function hexToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

function detectSoftwareWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    return /swiftshader|llvmpipe|softpipe|mesa|software|angle.*swiftshader/i.test(rendererStr);
  } catch {
    return false;
  }
}

export const CharacterCreator: React.FC<CharacterCreatorProps> = ({
  initialAppearance,
  language,
  isFirstStart,
  onLanguageChange,
  onConfirm,
  onCancel,
}) => {
  const [appearance, setAppearance] = useState<CharacterAppearance>({ ...initialAppearance });
  const [activeTab, setActiveTab] = useState<CreatorTab>('hair');
  const [cameraMode, setCameraMode] = useState<CameraMode>('face');

  const stageRef = useRef<HTMLDivElement | null>(null);
  const appearanceRef = useRef<CharacterAppearance>(appearance);
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  const yawRef = useRef<number>(0.24);
  const dragStateRef = useRef<{ dragging: boolean; lastX: number }>({
    dragging: false,
    lastX: 0,
  });
  const rigSlotRef = useRef<{
    root: THREE.Group;
    rig: ReturnType<typeof buildPlayerPreviewGroup> | null;
  } | null>(null);

  appearanceRef.current = appearance;
  cameraModeRef.current = cameraMode;

  // Rebuild the 3D micro-voxel character whenever any style or color changes
  useEffect(() => {
    const slot = rigSlotRef.current;
    if (!slot) return;
    if (slot.rig) {
      slot.root.remove(slot.rig.group);
      safeDisposeObject3D(slot.rig.group);
      slot.rig = null;
    }
    const nextRig = buildPlayerPreviewGroup(appearance);
    slot.root.add(nextRig.group);
    slot.rig = nextRig;
  }, [appearance]);

  // Isolated Three.js studio preview stage
  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;

    const isSoftware = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftware,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftware ? 1 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftware;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Subtle studio IBL environment so micro-voxel surfaces have soft natural bounce light
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.42;

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    const curCamPos = new THREE.Vector3(0, 1.72, 2.35);
    const curLookAt = new THREE.Vector3(0, 1.56, 0);
    camera.position.copy(curCamPos);
    camera.lookAt(curLookAt);

    // Warm golden key + sky fill + gentle rim light
    const hemi = new THREE.HemisphereLight(0xdff2ff, 0x8ea86b, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4dd, 1.65);
    keyLight.position.set(2.8, 4.4, 3.6);
    if (!isSoftware) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(512, 512);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 14;
      const s = 2.2;
      keyLight.shadow.camera.left = -s;
      keyLight.shadow.camera.right = s;
      keyLight.shadow.camera.top = s;
      keyLight.shadow.camera.bottom = -s;
      keyLight.shadow.bias = -0.001;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xaad9ff, 0.65);
    rimLight.position.set(-2.6, 2.8, -2.8);
    scene.add(rimLight);

    // Cozy grassy-stone meadow turntable pedestal
    const pedestalGroup = new THREE.Group();
    const stoneBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 1.02, 0.18, 24),
      new THREE.MeshStandardMaterial({ color: 0xb9b09c, roughness: 0.9, metalness: 0.04 })
    );
    stoneBase.position.y = -0.14;
    stoneBase.receiveShadow = !isSoftware;
    pedestalGroup.add(stoneBase);

    const grassTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.88, 0.9, 0.08, 24),
      new THREE.MeshStandardMaterial({ color: 0x7cb363, roughness: 0.88, metalness: 0.02 })
    );
    grassTop.position.y = -0.03;
    grassTop.receiveShadow = !isSoftware;
    pedestalGroup.add(grassTop);

    // Tiny cozy meadow pebble & flower accents around pedestal rim
    const flowerColors = [0xf5d66b, 0xf2a4b6, 0xfff8e7];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.35;
      const r = 0.72;
      const dot = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.07, 0.07),
        new THREE.MeshStandardMaterial({
          color: flowerColors[i % flowerColors.length],
          roughness: 0.8,
        })
      );
      dot.position.set(Math.cos(a) * r, 0.03, Math.sin(a) * r);
      dot.rotation.y = a;
      pedestalGroup.add(dot);
    }
    scene.add(pedestalGroup);

    const characterRoot = new THREE.Group();
    scene.add(characterRoot);

    const initialRig = buildPlayerPreviewGroup(appearanceRef.current);
    characterRoot.add(initialRig.group);
    rigSlotRef.current = { root: characterRoot, rig: initialRig };

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const targetCamPos = new THREE.Vector3();
    const targetLookAt = new THREE.Vector3();

    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const scheduleNext = () => {
      if (disposed) return;
      if (isSoftware) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            if (!sync || gl.clientWaitSync(sync, 0, 0) !== gl.TIMEOUT_EXPIRED) {
              if (sync) gl.deleteSync(sync);
              timerId = window.setTimeout(() => {
                if (!disposed) rafId = requestAnimationFrame(tick);
              }, 80);
            } else {
              timerId = window.setTimeout(poll, 16);
            }
          };
          poll();
          return;
        }
        timerId = window.setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(tick);
        }, 80);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      // Smooth turntable rotation + gentle idle animation
      characterRoot.rotation.y = THREE.MathUtils.damp(
        characterRoot.rotation.y,
        yawRef.current,
        10,
        dt
      );
      pedestalGroup.rotation.y = characterRoot.rotation.y;

      const rig = rigSlotRef.current?.rig;
      if (rig) {
        const breathe = Math.sin(elapsed * 2.1);
        rig.group.position.y = Math.abs(breathe) * 0.014;
        rig.leftArm.rotation.z = -0.08 - breathe * 0.025;
        rig.rightArm.rotation.z = 0.08 + breathe * 0.025;
        rig.leftArm.rotation.x = Math.sin(elapsed * 1.4) * 0.05;
        rig.rightArm.rotation.x = -Math.sin(elapsed * 1.4) * 0.05;
        rig.head.rotation.y = Math.sin(elapsed * 0.9) * 0.07;
        rig.head.rotation.x = Math.sin(elapsed * 1.3) * 0.03;
        rig.scarfTail.rotation.x = -0.18 + Math.sin(elapsed * 3.8) * 0.14;
        rig.scarfTail.rotation.y = Math.cos(elapsed * 2.7) * 0.12;
      }

      // Smoothly transition between Close-Up Face & Full Body framing
      if (cameraModeRef.current === 'face') {
        targetCamPos.set(0, 1.72, 2.08);
        targetLookAt.set(0, 1.57, 0);
      } else {
        targetCamPos.set(0, 1.36, 4.15);
        targetLookAt.set(0, 1.04, 0);
      }

      curCamPos.lerp(targetCamPos, 1 - Math.exp(-8 * dt));
      curLookAt.lerp(targetLookAt, 1 - Math.exp(-8 * dt));
      camera.position.copy(curCamPos);
      camera.lookAt(curLookAt);

      renderer.render(scene, camera);
      scheduleNext();
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      resizeObserver.disconnect();
      if (rigSlotRef.current?.rig) {
        safeDisposeObject3D(rigSlotRef.current.rig.group);
      }
      rigSlotRef.current = null;
      safeDisposeObject3D(pedestalGroup);
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const isFr = language === 'fr';

  const activeStyleMeta = useMemo((): {
    list: ReadonlyArray<StyleOptionMeta>;
    current: number;
    field: 'hairStyle' | 'headStyle' | 'eyeStyle' | 'noseStyle';
    label: string;
  } | null => {
    if (activeTab === 'hair') {
      return {
        list: HAIR_STYLES,
        current: appearance.hairStyle,
        field: 'hairStyle',
        label: isFr ? 'Coiffure' : 'Hairstyle',
      };
    }
    if (activeTab === 'head') {
      return {
        list: HEAD_STYLES,
        current: appearance.headStyle,
        field: 'headStyle',
        label: isFr ? 'Forme de tête' : 'Head Shape',
      };
    }
    if (activeTab === 'eyes') {
      return {
        list: EYE_STYLES,
        current: appearance.eyeStyle,
        field: 'eyeStyle',
        label: isFr ? 'Yeux' : 'Eye Style',
      };
    }
    if (activeTab === 'nose') {
      return {
        list: NOSE_STYLES,
        current: appearance.noseStyle,
        field: 'noseStyle',
        label: isFr ? 'Nez' : 'Nose Style',
      };
    }
    return null;
  }, [activeTab, appearance, isFr]);

  const handleSelectTab = (tab: CreatorTab) => {
    setActiveTab(tab);
    if (tab === 'colors') {
      setCameraMode('body');
    } else {
      setCameraMode('face');
    }
  };

  const cycleField = (
    field: 'hairStyle' | 'headStyle' | 'eyeStyle' | 'noseStyle',
    delta: number
  ) => {
    setAppearance((prev) => ({
      ...prev,
      [field]: (prev[field] + delta + 30) % 30,
    }));
  };

  const handleRandomize = () => {
    const seed = Math.floor(Math.random() * 1_000_000_000);
    setAppearance(generateRandomAppearance(seed, false));
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStateRef.current = { dragging: true, lastX: e.clientX };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.dragging) return;
    const dx = e.clientX - dragStateRef.current.lastX;
    dragStateRef.current.lastX = e.clientX;
    yawRef.current += dx * 0.012;
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStateRef.current.dragging = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const tabs: Array<{
    id: CreatorTab;
    label: string;
    count?: string;
    icon: React.ReactNode;
  }> = [
    { id: 'hair', label: isFr ? 'Coiffures' : 'Hair', count: '30', icon: <Scissors className="h-4 w-4" /> },
    { id: 'head', label: isFr ? 'Têtes' : 'Heads', count: '30', icon: <Smile className="h-4 w-4" /> },
    { id: 'eyes', label: isFr ? 'Yeux' : 'Eyes', count: '30', icon: <Eye className="h-4 w-4" /> },
    { id: 'nose', label: isFr ? 'Nez' : 'Noses', count: '30', icon: <User className="h-4 w-4" /> },
    { id: 'colors', label: isFr ? 'Couleurs' : 'Colors', icon: <Palette className="h-4 w-4" /> },
  ];

  return (
    <div className="fixed inset-0 z-30 flex flex-col md:flex-row bg-gradient-to-br from-[#89c9e8] via-[#c7e6d6] to-[#e9e3be] text-[#3f3121] select-none overflow-hidden">
      {/* LEFT / CENTER: Live 3D Micro-Voxel Character Stage */}
      <div className="relative flex-1 min-h-[38vh] md:min-h-0 flex flex-col">
        {/* Top Left Title & Language Toggle */}
        <div className="pointer-events-none absolute top-4 left-4 right-4 z-10 flex items-start justify-between gap-3">
          <div className="pointer-events-auto ac-paper rounded-2xl px-4 py-2.5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#4c8f68] text-[#fffaf0]">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <div className="ac-title text-lg font-extrabold leading-tight text-[#3d2e1e]">
                {isFr ? 'Atelier du Voyageur' : 'Traveler Workshop'}
              </div>
              <div className="text-xs font-bold text-[#7c6648]">
                {isFr
                  ? '30 coiffures • 30 têtes • 30 yeux • 30 nez'
                  : '30 hairstyles • 30 heads • 30 eyes • 30 noses'}
              </div>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5 ac-paper rounded-xl p-1">
            <button
              type="button"
              onClick={() => onLanguageChange('fr')}
              className={`rounded-lg px-2.5 py-1 text-xs font-extrabold transition ${
                isFr
                  ? 'bg-[#4c8f68] text-[#fffaf0]'
                  : 'text-[#6c573c] hover:bg-[#efe6cf]'
              }`}
            >
              FR
            </button>
            <button
              type="button"
              onClick={() => onLanguageChange('en')}
              className={`rounded-lg px-2.5 py-1 text-xs font-extrabold transition ${
                !isFr
                  ? 'bg-[#4c8f68] text-[#fffaf0]'
                  : 'text-[#6c573c] hover:bg-[#efe6cf]'
              }`}
            >
              EN
            </button>
          </div>
        </div>

        {/* Interactive 3D Canvas Container */}
        <div
          ref={stageRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="h-full w-full cursor-grab active:cursor-grabbing touch-none"
        />

        {/* Bottom Floating Stage Controls (Camera Zoom + Rotate Reset + Hint) */}
        <div className="pointer-events-none absolute bottom-4 left-4 right-4 z-10 flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto flex items-center gap-2 ac-paper rounded-2xl p-1.5">
            <button
              type="button"
              onClick={() => setCameraMode('face')}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                cameraMode === 'face'
                  ? 'bg-[#4c8f68] text-[#fffaf0]'
                  : 'text-[#5b4730] hover:bg-[#efe6cf]'
              }`}
            >
              <ZoomIn className="h-3.5 w-3.5" />
              {isFr ? 'Gros plan visage' : 'Face Close-Up'}
            </button>
            <button
              type="button"
              onClick={() => setCameraMode('body')}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                cameraMode === 'body'
                  ? 'bg-[#4c8f68] text-[#fffaf0]'
                  : 'text-[#5b4730] hover:bg-[#efe6cf]'
              }`}
            >
              <ZoomOut className="h-3.5 w-3.5" />
              {isFr ? 'Corps entier' : 'Full Body'}
            </button>
            <button
              type="button"
              onClick={() => {
                yawRef.current = 0.24;
              }}
              title={isFr ? 'Recentrer la vue' : 'Reset angle'}
              className="flex items-center justify-center rounded-xl p-1.5 text-[#5b4730] hover:bg-[#efe6cf] transition"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>

          <div className="hidden sm:block ac-paper rounded-xl px-3 py-1.5 text-xs font-bold text-[#6f5a3e]">
            {isFr ? 'Glissez pour faire pivoter à 360°' : 'Drag to rotate 360°'}
          </div>
        </div>
      </div>

      {/* RIGHT: Cozy Customization Atelier Drawer */}
      <div className="flex flex-col w-full md:w-[430px] lg:w-[476px] h-[62vh] md:h-full bg-[#fbf5e6] border-t-4 md:border-t-0 md:border-l-4 border-[#d7c6a0] shadow-2xl">
        {/* Category Tabs */}
        <div className="grid grid-cols-5 gap-1.5 p-3 border-b-2 border-[#e5d8b8] bg-[#f4ebd4]">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl py-2 px-1 text-[11px] font-extrabold transition ${
                  active
                    ? 'bg-[#4c8f68] text-[#fffaf0] shadow-sm'
                    : 'bg-[#fbf5e6] text-[#665137] hover:bg-[#efe3c6] border border-[#dfcfab]'
                }`}
              >
                {tab.icon}
                <span className="truncate max-w-full leading-none">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Tab Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {activeStyleMeta ? (
            <>
              {/* Active Style Banner + Quick Prev/Next Arrows */}
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#f3e9d2] border-2 border-[#dfcfa9] p-2.5">
                <button
                  type="button"
                  onClick={() => cycleField(activeStyleMeta.field, -1)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#fbf5e6] border border-[#d6c59d] text-[#4b3a27] hover:bg-[#eadcb8] transition"
                  aria-label="Previous"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <div className="min-w-0 text-center">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#856e4d]">
                    {activeStyleMeta.label} • {activeStyleMeta.current + 1} / 30
                  </div>
                  <div className="ac-title text-base font-extrabold text-[#3c2d1d] truncate">
                    {isFr
                      ? activeStyleMeta.list[activeStyleMeta.current].fr
                      : activeStyleMeta.list[activeStyleMeta.current].en}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => cycleField(activeStyleMeta.field, 1)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#fbf5e6] border border-[#d6c59d] text-[#4b3a27] hover:bg-[#eadcb8] transition"
                  aria-label="Next"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>

              {/* 30-Option Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {activeStyleMeta.list.map((opt) => {
                  const selected = activeStyleMeta.current === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setAppearance((prev) => ({
                          ...prev,
                          [activeStyleMeta.field]: opt.id,
                        }))
                      }
                      className={`group flex flex-col items-start rounded-xl px-2.5 py-2 text-left transition border-2 ${
                        selected
                          ? 'bg-[#4c8f68] border-[#356c4c] text-[#fffaf0] shadow-sm'
                          : 'bg-[#fffcf3] border-[#e4d6b5] text-[#4c3b28] hover:border-[#b79c6d] hover:bg-[#f6eedb]'
                      }`}
                    >
                      <span
                        className={`text-[10px] font-black tracking-wide ${
                          selected ? 'text-[#d9f3e2]' : 'text-[#967e5b]'
                        }`}
                      >
                        #{String(opt.id + 1).padStart(2, '0')}
                      </span>
                      <span className="text-xs font-extrabold leading-snug line-clamp-2">
                        {isFr ? opt.fr : opt.en}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            /* Colors & Outfit Palette Swatches */
            <div className="space-y-4">
              <ColorSwatchSection
                title={isFr ? 'Teint de peau' : 'Skin Tone'}
                palette={SKIN_PALETTE}
                selectedIdx={appearance.skinToneIdx}
                isFr={isFr}
                onSelect={(idx) => setAppearance((p) => ({ ...p, skinToneIdx: idx }))}
              />
              <ColorSwatchSection
                title={isFr ? 'Couleur de cheveux' : 'Hair Color'}
                palette={HAIR_PALETTE}
                selectedIdx={appearance.hairColorIdx}
                isFr={isFr}
                onSelect={(idx) => setAppearance((p) => ({ ...p, hairColorIdx: idx }))}
              />
              <ColorSwatchSection
                title={isFr ? 'Couleur des yeux' : 'Eye Color'}
                palette={EYE_PALETTE}
                selectedIdx={appearance.eyeColorIdx}
                isFr={isFr}
                onSelect={(idx) => setAppearance((p) => ({ ...p, eyeColorIdx: idx }))}
              />
              <ColorSwatchSection
                title={isFr ? 'Tunique d’explorateur' : 'Explorer Tunic'}
                palette={OUTFIT_PALETTE}
                selectedIdx={appearance.outfitColorIdx}
                isFr={isFr}
                onSelect={(idx) => setAppearance((p) => ({ ...p, outfitColorIdx: idx }))}
              />
              <ColorSwatchSection
                title={isFr ? 'Écharpe' : 'Scarf'}
                palette={SCARF_PALETTE}
                selectedIdx={appearance.scarfColorIdx}
                isFr={isFr}
                onSelect={(idx) => setAppearance((p) => ({ ...p, scarfColorIdx: idx }))}
              />
            </div>
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="p-3.5 border-t-2 border-[#e5d8b8] bg-[#f4ebd4] flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleRandomize}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-[#fffaf0] border-2 border-[#d6c49a] px-3.5 py-2.5 text-sm font-extrabold text-[#4d3b26] hover:bg-[#efe3c6] transition"
            title={isFr ? 'Générer aléatoirement' : 'Randomize look'}
          >
            <Shuffle className="h-4 w-4 text-[#4c8f68]" />
            <span className="hidden sm:inline">{isFr ? 'Aléatoire' : 'Random'}</span>
          </button>

          {!isFirstStart && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-2xl bg-[#efe4ca] border-2 border-[#d5c39c] px-3.5 py-2.5 text-sm font-extrabold text-[#5c4832] hover:bg-[#e5d6b5] transition"
            >
              {isFr ? 'Annuler' : 'Cancel'}
            </button>
          )}

          <button
            type="button"
            onClick={() => onConfirm(appearance)}
            className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-[#4c8f68] hover:bg-[#3f7c58] active:scale-[0.99] text-[#fffaf0] px-4 py-2.5 text-sm font-black shadow-md transition"
          >
            <Sparkles className="h-4 w-4" />
            {isFirstStart
              ? isFr
                ? 'Commencer l’aventure'
                : 'Start Adventure'
              : isFr
                ? 'Enregistrer le look'
                : 'Save Look'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface ColorSwatchSectionProps {
  title: string;
  palette: ReadonlyArray<{ hex: number; en: string; fr: string }>;
  selectedIdx: number;
  isFr: boolean;
  onSelect: (idx: number) => void;
}

const ColorSwatchSection: React.FC<ColorSwatchSectionProps> = ({
  title,
  palette,
  selectedIdx,
  isFr,
  onSelect,
}) => {
  const active = palette[selectedIdx] ?? palette[0];
  return (
    <div className="rounded-2xl bg-[#fffcf3] border-2 border-[#e4d6b5] p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-black uppercase tracking-wider text-[#6f5a3d]">
          {title}
        </span>
        <span className="text-xs font-bold text-[#4c8f68]">
          {isFr ? active.fr : active.en}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {palette.map((entry, idx) => {
          const isSelected = idx === selectedIdx;
          return (
            <button
              key={`${title}-${idx}`}
              type="button"
              onClick={() => onSelect(idx)}
              title={isFr ? entry.fr : entry.en}
              className={`h-8 w-8 rounded-xl border-2 transition ${
                isSelected
                  ? 'scale-110 border-[#2e5e41] ring-2 ring-[#4c8f68]/45 shadow-sm'
                  : 'border-[#c9b78f] hover:scale-105'
              }`}
              style={{ backgroundColor: hexToCss(entry.hex) }}
            />
          );
        })}
      </div>
    </div>
  );
};
