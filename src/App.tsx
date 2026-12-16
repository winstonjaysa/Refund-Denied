import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, Music, Pause, Play, ClipboardList, HelpCircle } from 'lucide-react';
import { type SpriteAtlas, loadSpriteAtlas } from './assets/spriteAtlasLoader';
import { SoundDirector } from './audio/soundDirector';
import { AnimatedItemCardVisual } from './components/AnimatedItemCardVisual';
import { BribeEnvelopeOverlay } from './components/BribeEnvelopeOverlay';
import { ClipboardPanel } from './components/ClipboardPanel';
import { DiegeticLcd } from './components/DiegeticLcd';
import { ShiftQuestsTab } from './components/ShiftQuestsTab';
import { StampControls } from './components/StampControls';
import { StickyNoteDraftOverlay } from './components/StickyNoteDraftOverlay';
import { ThermalReceiptModal } from './components/ThermalReceiptModal';
import { TitleOverlay } from './components/TitleOverlay';
import { VipDilemmaModal } from './components/VipDilemmaModal';
import { WORLD_HEIGHT, WORLD_WIDTH } from './core/constants';
import {
  type CustomReturnPayload,
  type SaveData,
  type UpgradeId,
  loadSaveData,
  parseCustomReturnFromUrl,
} from './core/saveManager';
import { REVEALABLE_ITEMS } from './data/itemCatalog';
import {
  type GameMode,
  type HudSnapshot,
  ReturnDeniedEngine,
} from './game/engine/ReturnDeniedEngine';

export default function App() {
  const stageSlotRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ReturnDeniedEngine | null>(null);
  const soundRef = useRef<SoundDirector | null>(null);

  const [atlas, setAtlas] = useState<SpriteAtlas | null>(null);
  const [loadPct, setLoadPct] = useState(5);
  const [loadStage, setLoadStage] = useState('Initializing warehouse counter...');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [mobileClipboardOpen, setMobileClipboardOpen] = useState(false);
  const [stageBox, setStageBox] = useState<{ w: number; h: number }>({ w: 360, h: 640 });

  // 1. Load & white-matte slice all 8 supplied comic sprite sheets
  useEffect(() => {
    let active = true;
    loadSpriteAtlas((pct, stage) => {
      if (!active) return;
      setLoadPct(pct);
      setLoadStage(stage);
    })
      .then((loaded) => {
        if (!active) return;
        setAtlas(loaded);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load sprite sheets.');
      });
    return () => {
      active = false;
    };
  }, []);

  // 2. Exact aspect-locked 9:16 ResizeObserver so the physics desk NEVER stretches or clips
  //    on ANY phone (320px SE, 19.5:9 iPhone Pro Max, Android tall, foldable, iPad, or landscape!)
  useEffect(() => {
    const slot = stageSlotRef.current;
    if (!slot) return;
    const aspect = WORLD_WIDTH / WORLD_HEIGHT;

    const recalc = () => {
      const rect = slot.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      let w = rect.width;
      let h = w / aspect;
      if (h > rect.height) {
        h = rect.height;
        w = h * aspect;
      }
      setStageBox({ w: Math.floor(w), h: Math.floor(h) });
    };

    recalc();
    const ro = new ResizeObserver(recalc);
    ro.observe(slot);
    window.addEventListener('orientationchange', recalc);
    return () => {
      ro.disconnect();
      window.removeEventListener('orientationchange', recalc);
    };
  }, [atlas]);

  // 3. Mount isolated 120Hz ReturnDeniedEngine on the canvas once atlas is ready
  useEffect(() => {
    if (!atlas || !canvasRef.current) return;
    if (!soundRef.current) {
      soundRef.current = new SoundDirector();
    }
    const initialSave = loadSaveData();
    const customFromUrl = parseCustomReturnFromUrl();

    const engine = new ReturnDeniedEngine(
      canvasRef.current,
      atlas,
      soundRef.current,
      initialSave,
      customFromUrl,
      (snapshot) => setHud(snapshot)
    );
    engineRef.current = engine;
    engine.start();

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [atlas]);

  // 4. Keyboard shortcuts (Enter/Space Start, A/Left Refund, D/Right Shred, Space Open, Esc Pause, M Mute, B Bell)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      const engine = engineRef.current;
      if (!engine || !hud) return;

      if (hud.phase === 'TITLE_MENU') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          engine.startShift('career');
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        if (mobileClipboardOpen) {
          setMobileClipboardOpen(false);
        } else {
          engine.togglePause();
        }
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        engine.toggleMute();
        return;
      }

      if (hud.phase !== 'PLAYING') return;

      if (e.key === ' ') {
        e.preventDefault();
        engine.slicePriorityBox();
      } else if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') {
        e.preventDefault();
        engine.stampVerdict('refund');
      } else if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') {
        e.preventDefault();
        engine.stampVerdict('shred');
      } else if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        engine.ringServiceBell();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hud, mobileClipboardOpen]);

  const handleStart = (mode: GameMode) => engineRef.current?.startShift(mode);
  const handleBuyUpgrade = (id: UpgradeId) => {
    engineRef.current?.buyUpgrade(id);
  };
  const handleImportSave = (data: SaveData) => {
    engineRef.current?.replaceSaveData(data);
  };
  const handleQueueCustomReturn = (payload: CustomReturnPayload) => {
    engineRef.current?.queueCustomReturn(payload);
  };

  if (loadError) {
    return (
      <div className="w-full h-[100dvh] flex items-center justify-center bg-[#1E2125] p-6 text-[#F3EED9]">
        <div className="max-w-md rounded-xl bg-[#2B2E33] p-6 comic-outline text-center space-y-3">
          <div className="font-stamp text-3xl text-[#E63946]">COUNTER OFFLINE</div>
          <p className="font-receipt text-xs">{loadError}</p>
        </div>
      </div>
    );
  }

  if (!atlas) {
    return (
      <div className="w-full h-[100dvh] flex items-center justify-center bg-[#1E2125] p-6">
        <div className="w-full max-w-sm rounded-xl bg-[#2B2E33] p-6 comic-outline text-[#F3EED9] space-y-4">
          <div className="font-stamp text-3xl tracking-wide text-center text-[#F5B700]">
            RETURN DENIED
          </div>
          <div className="h-4 w-full bg-[#1E2125] border-2 border-[#1E1B18] rounded overflow-hidden">
            <div
              className="h-full bg-[#22C55E] transition-all duration-150"
              style={{ width: `${loadPct}%` }}
            />
          </div>
          <div className="font-receipt text-xs text-center text-[#F3EED9]/80">{loadStage}</div>
        </div>
      </div>
    );
  }

  const isPlaying = hud?.phase === 'PLAYING';
  const discoveredCount = hud
    ? REVEALABLE_ITEMS.filter((i) => hud.save.discoveredItems.includes(i.id)).length
    : 0;

  const stampHighlight: 'slice' | 'refund' | 'shred' | null =
    hud?.tutorialStep === 'slice_legit' || hud?.tutorialStep === 'slice_scam'
      ? 'slice'
      : hud?.tutorialStep === 'refund_legit'
        ? 'refund'
        : hud?.tutorialStep === 'shred_scam'
          ? 'shred'
          : null;

  return (
    <div className="relative w-full h-[100dvh] flex flex-col lg:flex-row items-stretch justify-center steel-panel-bg overflow-hidden">
      {/* =================================================================== */}
      {/* MOBILE / TABLET TOP BAR (< 1024px) — ZERO CANVAS OCCLUSION!         */}
      {/* =================================================================== */}
      {hud && hud.phase !== 'TITLE_MENU' && (
        <header className="lg:hidden shrink-0 safe-top px-2 pb-1.5 bg-[#24272C] border-b-[3px] border-[#1E1B18] flex flex-col sm:flex-row sm:items-center gap-1.5 z-20">
          <DiegeticLcd atlas={atlas} hud={hud} mobileBar />
          <div className="grid grid-cols-5 sm:flex sm:items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setMobileClipboardOpen(true)}
              className="h-9 sm:min-h-[44px] sm:min-w-[44px] px-1 flex items-center justify-center gap-1 rounded-lg bg-[#8A613E] text-[#F3EED9] comic-outline-sm stamp-press cursor-pointer font-receipt text-[9px] font-bold whitespace-nowrap"
              aria-label="Open Upgrades & Dex Clipboard"
              title="Upgrades & Dex"
            >
              <ClipboardList className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="sm:hidden">SHOP</span>
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.startTutorial()}
              className="h-9 sm:min-h-[44px] sm:min-w-[44px] px-1 flex items-center justify-center gap-1 rounded-lg bg-[#F5B700] text-[#1E1B18] comic-outline-sm stamp-press cursor-pointer font-receipt text-[9px] font-extrabold whitespace-nowrap"
              aria-label="Replay 2-Box Training"
              title="How to Play"
            >
              <HelpCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="sm:hidden">HELP</span>
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleBgmMute()}
              className={`h-9 sm:min-h-[44px] sm:min-w-[44px] px-1 flex items-center justify-center gap-1 rounded-lg comic-outline-sm stamp-press cursor-pointer font-receipt text-[9px] font-bold whitespace-nowrap ${
                hud.bgmMuted || hud.muted
                  ? 'bg-[#2B2E33] text-[#F3EED9]/45'
                  : 'bg-[#3A3F47] text-[#F5B700]'
              }`}
              aria-label="Toggle Music"
              title={hud.bgmMuted ? 'Music Off' : 'Music On'}
            >
              <Music className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="sm:hidden">BGM</span>
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleMute()}
              className="h-9 sm:min-h-[44px] sm:min-w-[44px] px-1 flex items-center justify-center gap-1 rounded-lg bg-[#3A3F47] text-[#F3EED9] comic-outline-sm stamp-press cursor-pointer font-receipt text-[9px] font-bold whitespace-nowrap"
              aria-label="Toggle Sound"
            >
              {hud.muted ? (
                <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              )}
              <span className="sm:hidden">{hud.muted ? 'OFF' : 'SFX'}</span>
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.togglePause()}
              className="h-9 sm:min-h-[44px] sm:min-w-[44px] px-1 flex items-center justify-center gap-1 rounded-lg bg-[#3A3F47] text-[#F3EED9] comic-outline-sm stamp-press cursor-pointer font-receipt text-[9px] font-bold whitespace-nowrap"
              aria-label="Pause Shift"
            >
              {hud.phase === 'PAUSED' ? (
                <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              ) : (
                <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              )}
              <span className="sm:hidden">{hud.phase === 'PAUSED' ? 'PLAY' : 'PAUSE'}</span>
            </button>
          </div>
        </header>
      )}

      {/* =================================================================== */}
      {/* LEFT INDUSTRIAL COUNTER WING (Desktop >= 1024px)                    */}
      {/* =================================================================== */}
      <aside className="hidden lg:flex flex-col justify-between w-[290px] xl:w-[320px] shrink-0 p-4 border-r-[3px] border-[#1E1B18] bg-[#26292E]/90 z-10">
        <div className="space-y-4">
          {hud && <DiegeticLcd atlas={atlas} hud={hud} />}

          {/* Live Animated Customer Excuse Slip */}
          <div className="rounded-lg bg-[#F3EED9] text-[#1E1B18] comic-outline-sm p-3.5 min-h-[178px] flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between border-b border-dashed border-[#1E1B18]/40 pb-1.5 font-receipt text-[10px] font-extrabold">
                <span>RETURN SLIP INSPECTOR</span>
                <span>
                  {hud?.activeItem
                    ? `${hud.activeItem.mass.toFixed(1)} KG`
                    : 'WAITING'}
                </span>
              </div>

              {hud?.activeItem ? (
                <div
                  key={`${hud.activeItem.itemId}-${hud.activeItem.revealed ? 'r' : 's'}`}
                  className="mt-2.5 flex items-start gap-2.5 animate-spring-pop"
                >
                  <AnimatedItemCardVisual
                    atlas={atlas}
                    itemId={
                      hud.activeItem.revealed || hud.activeItem.xrayScanned
                        ? hud.activeItem.itemId
                        : 'box_small'
                    }
                    sizeClass="w-16 h-16"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm leading-tight">
                      {hud.activeItem.name}
                    </div>
                    <div className="font-receipt text-[10px] font-bold text-[#1E1B18]/65 mt-0.5">
                      {hud.activeItem.customerName}
                    </div>
                    <p className="font-receipt text-[11px] italic leading-snug mt-1 text-[#1E1B18]/90">
                      {hud.activeItem.revealed
                        ? hud.activeItem.excuse
                        : hud.activeItem.xrayScanned
                          ? 'X-Ray scan complete — slice or sort!'
                          : 'Tap or swipe parcel to open.'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-6 text-center font-receipt text-xs text-[#1E1B18]/55">
                  Open a parcel on the belt to read the customer’s return slip.
                </div>
              )}
            </div>

            {hud?.activeItem && (hud.activeItem.revealed || hud.activeItem.xrayScanned) && (
              <div className="mt-2.5 pt-1.5 border-t border-dashed border-[#1E1B18]/30 flex items-center justify-between font-receipt text-[11px] font-extrabold">
                <span>VALUE ${hud.activeItem.value}</span>
                <span
                  className={
                    hud.activeItem.verdict === 'refund' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }
                >
                  {hud.activeItem.verdict === 'refund' ? 'LEGIT -> REFUND' : 'SCAM -> SHRED'}
                </span>
              </div>
            )}
          </div>

          {/* Diegetic Pinned Shift Quests & Active Perks Tab */}
          {hud && hud.phase !== 'TITLE_MENU' && (
            <ShiftQuestsTab
              quests={hud.quests}
              activePerks={hud.activePerks}
              frenzyGauge={hud.frenzyGauge}
              frenzyActive={hud.frenzyActive}
              frenzyTimeRemaining={hud.frenzyTimeRemaining}
              inTheZone={hud.inTheZone}
            />
          )}
        </div>

        {/* Bottom Left Utility Switches */}
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => engineRef.current?.toggleMute()}
              className="flex items-center justify-center gap-1 py-2 px-2 rounded-lg bg-[#3A3F47] hover:bg-[#49505A] text-[#F3EED9] font-receipt text-[11px] font-bold comic-outline-sm stamp-press cursor-pointer whitespace-nowrap"
            >
              {hud?.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span>{hud?.muted ? 'MUTE' : 'SFX'}</span>
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleBgmMute()}
              className={`flex items-center justify-center gap-1 py-2 px-2 rounded-lg font-receipt text-[11px] font-bold comic-outline-sm stamp-press cursor-pointer whitespace-nowrap ${
                hud?.bgmMuted || hud?.muted
                  ? 'bg-[#2B2E33] text-[#F3EED9]/50 hover:bg-[#3A3F47]'
                  : 'bg-[#3A3F47] hover:bg-[#49505A] text-[#F5B700]'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              <span>{hud?.bgmMuted ? 'OFF' : 'BGM'}</span>
            </button>
            <button
              type="button"
              disabled={hud?.phase !== 'PLAYING' && hud?.phase !== 'PAUSED'}
              onClick={() => engineRef.current?.togglePause()}
              className="flex items-center justify-center gap-1 py-2 px-2 rounded-lg bg-[#3A3F47] hover:bg-[#49505A] disabled:opacity-45 text-[#F3EED9] font-receipt text-[11px] font-bold comic-outline-sm stamp-press cursor-pointer whitespace-nowrap"
            >
              {hud?.phase === 'PAUSED' ? (
                <Play className="w-3.5 h-3.5" />
              ) : (
                <Pause className="w-3.5 h-3.5" />
              )}
              <span>{hud?.phase === 'PAUSED' ? 'GO' : 'PAUSE'}</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => engineRef.current?.startTutorial()}
            className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#F5B700] hover:bg-[#FFC926] text-[#1E1B18] font-receipt text-xs font-extrabold comic-outline-sm stamp-press cursor-pointer whitespace-nowrap"
          >
            <HelpCircle className="w-4 h-4" />
            <span>HOW TO PLAY (2-BOX TRAINING)</span>
          </button>
          <div className="font-receipt text-[10px] text-[#F3EED9]/55 text-center">
            A Refund · D Shred · Space Open · B Bell · Esc Pause
          </div>
        </div>
      </aside>

      {/* =================================================================== */}
      {/* CENTER HERO INTERACTIVE 9:16 PHYSICS DESK                           */}
      {/* =================================================================== */}
      <main
        ref={stageSlotRef}
        className="relative flex-1 min-w-0 min-h-0 flex items-center justify-center bg-[#1A1D21] overflow-hidden"
      >
        {/* Exact ResizeObserver-fitted 9:16 Stage — zero stretch on any phone or tablet! */}
        <div
          className="relative shadow-[0_0_60px_rgba(0,0,0,0.65)] overflow-hidden"
          style={{ width: `${stageBox.w}px`, height: `${stageBox.h}px` }}
        >
          <canvas
            ref={canvasRef}
            className="block w-full h-full touch-none cursor-grab active:cursor-grabbing"
          />

          {/* Interactive 2-Box Training Coach Banner */}
          {hud && hud.phase === 'PLAYING' && hud.tutorialStep !== 'none' && (
            <div className="pointer-events-none absolute top-2.5 inset-x-2.5 z-25 flex justify-center">
              <div className="pointer-events-auto w-full max-w-[440px] rounded-xl bg-[#F5B700] text-[#1E1B18] comic-outline px-3 py-2 animate-spring-pop">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-receipt text-[10px] font-extrabold tracking-wide uppercase">
                    {hud.tutorialStep === 'slice_legit' && 'TRAINING 1/4 · CLOCK PAUSED'}
                    {hud.tutorialStep === 'refund_legit' && 'TRAINING 2/4 · LEGIT RETURN'}
                    {hud.tutorialStep === 'slice_scam' && 'TRAINING 3/4 · NEXT PARCEL'}
                    {hud.tutorialStep === 'shred_scam' && 'TRAINING 4/4 · SCAM DETECTED'}
                  </span>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.skipTutorial()}
                    className="font-receipt text-[10px] font-extrabold underline cursor-pointer hover:opacity-75 px-1"
                  >
                    SKIP
                  </button>
                </div>
                <div className="font-stamp text-base sm:text-lg leading-tight mt-0.5">
                  {hud.tutorialStep === 'slice_legit' &&
                    'TAP OR SWIPE THE BOX (OR PRESS OPEN) TO CUT IT OPEN'}
                  {hud.tutorialStep === 'refund_legit' &&
                    'CLEAN TOASTER! DRAG IT LEFT OR PRESS GREEN [REFUND]'}
                  {hud.tutorialStep === 'slice_scam' &&
                    'GREAT! NOW TAP OR SWIPE THIS DUCT-TAPED BOX OPEN'}
                  {hud.tutorialStep === 'shred_scam' &&
                    'IT’S A SCAM BRICK! DRAG IT RIGHT OR PRESS RED [SHRED]'}
                </div>
              </div>
            </div>
          )}

          {/* Shady Bribe Envelope Push-Your-Luck Overlay */}
          {hud && hud.phase === 'PLAYING' && hud.activeBribe && (
            <BribeEnvelopeOverlay
              offer={hud.activeBribe}
              onAccept={() => engineRef.current?.acceptActiveBribe()}
              onSlice={() => engineRef.current?.sliceActiveBribe()}
            />
          )}

          {/* 3-Sticky-Note Roguelite Shift Perk Draft */}
          {hud && hud.phase === 'PERK_DRAFT' && hud.perkDraftOptions.length > 0 && (
            <StickyNoteDraftOverlay
              options={hud.perkDraftOptions}
              activePerks={hud.activePerks}
              onPick={(perkId) => engineRef.current?.pickShiftPerk(perkId)}
            />
          )}

          {/* Desktop Bottom Overlay Stamps (left Return Slip Inspector already displays the active item cleanly!) */}
          {hud && hud.phase !== 'TITLE_MENU' && (
            <div className="hidden lg:block pointer-events-none absolute bottom-2 inset-x-2 z-20">
              <div className="pointer-events-auto">
                <StampControls
                  atlas={atlas}
                  disabled={!isPlaying}
                  highlight={stampHighlight}
                  bellHeat={hud.bellHeat}
                  shredderLocked={hud.shredderLocked}
                  goldStamps={hud.corporateRankLevel >= 7}
                  onRefund={() => engineRef.current?.stampVerdict('refund')}
                  onShred={() => engineRef.current?.stampVerdict('shred')}
                  onBell={() => engineRef.current?.ringServiceBell()}
                  onSlice={() => engineRef.current?.slicePriorityBox()}
                />
              </div>
            </div>
          )}

          {/* Pause Overlay */}
          {hud && hud.phase === 'PAUSED' && (
            <div className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-[#14161A]/80">
              <div className="w-full max-w-xs rounded-xl bg-[#F3EED9] text-[#1E1B18] comic-outline p-5 text-center space-y-3 animate-spring-pop">
                <div className="font-stamp text-3xl tracking-wide">SHIFT PAUSED</div>
                <p className="font-receipt text-xs text-[#1E1B18]/75">
                  Conveyor stopped. Your combo and bankroll are safe.
                </p>
                <button
                  type="button"
                  onClick={() => engineRef.current?.togglePause()}
                  className="min-h-[48px] w-full py-2.5 rounded-lg bg-[#22C55E] hover:bg-[#34D36E] text-[#1E1B18] font-stamp text-xl comic-outline-sm stamp-press cursor-pointer"
                >
                  RESUME SHIFT
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.returnToTitle()}
                  className="min-h-[44px] w-full py-2 rounded-lg bg-[#2B2E33] hover:bg-[#3C4148] text-[#F3EED9] font-receipt text-xs font-extrabold border-2 border-[#1E1B18] cursor-pointer"
                >
                  RETURN TO TITLE DESK
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Title Counter Screen Overlay spans full main viewport cleanly on every screen size */}
        {hud && hud.phase === 'TITLE_MENU' && (
          <TitleOverlay
            atlas={atlas}
            shiftNumber={hud.shiftNumber}
            dailyLabel={hud.dailyLabel}
            bestDailyScore={hud.save.bestDailyScore}
            discoveredCount={discoveredCount}
            totalItemsCount={REVEALABLE_ITEMS.length}
            onStart={handleStart}
          />
        )}
      </main>

      {/* =================================================================== */}
      {/* MOBILE / TABLET BOTTOM COUNTER APRON (< 1024px) — THUMB-FRIENDLY!   */}
      {/* =================================================================== */}
      {hud && hud.phase !== 'TITLE_MENU' && (
        <footer className="lg:hidden w-full max-w-full min-w-0 shrink-0 safe-bottom px-2 pt-1.5 bg-[#24272C] border-t-[3px] border-[#1E1B18] space-y-1.5 z-20">
          {hud.phase === 'PLAYING' &&
            hud.activeItem &&
            (hud.activeItem.revealed || hud.activeItem.xrayScanned) && (
              <div
                key={`mob-clue-${hud.activeItem.itemId}`}
                className="rounded-lg bg-[#F3EED9] text-[#1E1B18] comic-outline-sm px-2.5 py-1.5 flex items-center justify-between gap-2 animate-spring-pop"
              >
                <AnimatedItemCardVisual
                  atlas={atlas}
                  itemId={hud.activeItem.itemId}
                  sizeClass="w-10 h-10"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-xs leading-tight truncate">
                    {hud.activeItem.name}
                  </div>
                  <div className="font-receipt text-[10px] italic text-[#1E1B18]/80 truncate">
                    {hud.activeItem.excuse}
                  </div>
                </div>
                <div
                  className={`shrink-0 font-stamp text-xs px-2 py-0.5 rounded border-2 border-[#1E1B18] whitespace-nowrap ${
                    hud.activeItem.verdict === 'refund'
                      ? 'bg-[#22C55E] text-[#1E1B18]'
                      : 'bg-[#E63946] text-[#F3EED9]'
                  }`}
                >
                  {hud.activeItem.verdict === 'refund' ? '← REFUND' : 'SHRED →'}
                </div>
              </div>
            )}

          {hud.phase === 'PLAYING' && hud.quests.length > 0 && (
            <ShiftQuestsTab
              quests={hud.quests}
              activePerks={hud.activePerks}
              frenzyGauge={hud.frenzyGauge}
              frenzyActive={hud.frenzyActive}
              frenzyTimeRemaining={hud.frenzyTimeRemaining}
              inTheZone={hud.inTheZone}
              compact
            />
          )}

          <StampControls
            atlas={atlas}
            disabled={!isPlaying}
            highlight={stampHighlight}
            bellHeat={hud.bellHeat}
            shredderLocked={hud.shredderLocked}
            goldStamps={hud.corporateRankLevel >= 7}
            onRefund={() => engineRef.current?.stampVerdict('refund')}
            onShred={() => engineRef.current?.stampVerdict('shred')}
            onBell={() => engineRef.current?.ringServiceBell()}
            onSlice={() => engineRef.current?.slicePriorityBox()}
          />
        </footer>
      )}

      {/* =================================================================== */}
      {/* RIGHT HARDBOARD CLIPBOARD WING (Desktop >= 1024px)                  */}
      {/* =================================================================== */}
      <aside className="hidden lg:flex flex-col w-[320px] xl:w-[360px] shrink-0 p-4 border-l-[3px] border-[#1E1B18] bg-[#26292E]/90 z-10">
        {hud && (
          <ClipboardPanel
            atlas={atlas}
            save={hud.save}
            onBuyUpgrade={handleBuyUpgrade}
            onImportSave={handleImportSave}
            onQueueCustomReturn={handleQueueCustomReturn}
          />
        )}
      </aside>

      {/* Mobile Slide-Over Clipboard Drawer */}
      {mobileClipboardOpen && hud && (
        <div className="lg:hidden fixed inset-0 z-50 bg-[#14161A]/85 p-2.5 sm:p-4 safe-top safe-bottom flex items-center justify-center">
          <div className="w-full max-w-md h-[90dvh] animate-spring-pop">
            <ClipboardPanel
              atlas={atlas}
              save={hud.save}
              onBuyUpgrade={handleBuyUpgrade}
              onImportSave={handleImportSave}
              onQueueCustomReturn={handleQueueCustomReturn}
              onClose={() => setMobileClipboardOpen(false)}
            />
          </div>
        </div>
      )}

      {/* VIP Moral Dilemma Spotlight Modal */}
      {hud && hud.phase === 'VIP_DILEMMA' && hud.pendingVip && (
        <VipDilemmaModal
          atlas={atlas}
          vip={hud.pendingVip}
          onVerdict={(choice) => engineRef.current?.resolveVipDilemma(choice)}
          onContinue={() => engineRef.current?.resumeFromVip()}
        />
      )}

      {/* End-of-Shift Thermal Receipt Printer Modal */}
      {hud && hud.phase === 'SHIFT_RECEIPT' && hud.receipt && (
        <ThermalReceiptModal
          atlas={atlas}
          receipt={hud.receipt}
          onNextShift={() => engineRef.current?.startShift('career')}
          onRetry={() => engineRef.current?.startShift(hud.mode)}
          onTitle={() => engineRef.current?.returnToTitle()}
        />
      )}
    </div>
  );
}
