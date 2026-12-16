import React, { useState } from 'react';
import type { SpriteAtlas } from '../assets/spriteAtlasLoader';
import type { GameMode } from '../game/engine/ReturnDeniedEngine';
import { AnimatedItemCardVisual } from './AnimatedItemCardVisual';

interface TitleOverlayProps {
  atlas: SpriteAtlas;
  shiftNumber: number;
  dailyLabel: string;
  bestDailyScore: number;
  discoveredCount: number;
  totalItemsCount: number;
  onStart: (mode: GameMode) => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  atlas,
  shiftNumber,
  dailyLabel,
  bestDailyScore,
  discoveredCount,
  totalItemsCount,
  onStart,
}) => {
  const [selectedMode, setSelectedMode] = useState<GameMode>('career');

  return (
    <div className="absolute inset-0 z-30 flex flex-col items-center justify-between gap-3 px-3 sm:px-5 py-4 sm:py-8 safe-top safe-bottom overflow-y-auto bg-gradient-to-b from-[#14161A]/88 via-[#14161A]/54 to-[#14161A]/92 pointer-events-auto">
      {/* Top quiet stats strip */}
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] sm:text-xs font-receipt text-[#F3EED9]/85 tracking-wide shrink-0">
        <span>SHIFT #{shiftNumber}</span>
        <span aria-hidden="true">·</span>
        <span>DEX {discoveredCount}/{totalItemsCount}</span>
        {bestDailyScore > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>DAILY BEST ${bestDailyScore.toLocaleString()}</span>
          </>
        )}
      </div>

      {/* Center bespoke inline SVG Rubber-Stamp Title Lockup + Visual Strip + Start Bell */}
      <div className="flex flex-col items-center gap-3.5 sm:gap-5 max-w-md w-full my-auto animate-spring-pop">
        <div className="relative w-full max-w-[300px] sm:max-w-[380px] select-none">
          <svg
            viewBox="0 0 460 190"
            className="w-full h-auto drop-shadow-[0_10px_22px_rgba(0,0,0,0.68)]"
            role="img"
            aria-label="RETURN DENIED"
          >
            <g transform="rotate(-2.5 230 95)">
              <rect
                x="14"
                y="18"
                width="432"
                height="154"
                rx="14"
                fill="#1E1B18"
                stroke="#1E1B18"
                strokeWidth="8"
              />
              <rect
                x="20"
                y="24"
                width="420"
                height="142"
                rx="10"
                fill="#F3EED9"
                stroke="#E63946"
                strokeWidth="6"
              />
              <rect
                x="30"
                y="34"
                width="400"
                height="122"
                rx="6"
                fill="none"
                stroke="#E63946"
                strokeWidth="2.5"
                strokeDasharray="10 5"
              />
              <circle cx="44" cy="48" r="3.5" fill="#1E1B18" />
              <circle cx="416" cy="48" r="3.5" fill="#1E1B18" />
              <circle cx="44" cy="142" r="3.5" fill="#1E1B18" />
              <circle cx="416" cy="142" r="3.5" fill="#1E1B18" />

              <text
                x="230"
                y="88"
                textAnchor="middle"
                fontFamily="Anton, Impact, sans-serif"
                fontSize="54"
                letterSpacing="4"
                fill="#1E1B18"
              >
                RETURN
              </text>
              <text
                x="230"
                y="142"
                textAnchor="middle"
                fontFamily="Anton, Impact, sans-serif"
                fontSize="60"
                letterSpacing="5"
                fill="#E63946"
                stroke="#1E1B18"
                strokeWidth="3.5"
                paintOrder="stroke"
              >
                DENIED
              </text>
            </g>
          </svg>
          <p className="mt-1.5 text-center font-receipt text-[11px] sm:text-xs text-[#F3EED9] tracking-wide">
            OPEN BOXES · REFUND GOOD ITEMS · SHRED SCAMS
          </p>
        </div>

        {/* Visual 3-Step Animated Quick Guide */}
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 w-full max-w-[370px] bg-[#F3EED9] text-[#1E1B18] p-2 sm:p-2.5 rounded-xl comic-outline-sm">
          <div className="flex flex-col items-center text-center gap-0.5">
            <AnimatedItemCardVisual atlas={atlas} itemId="box_small" sizeClass="w-10 h-10 sm:w-11 sm:h-11" />
            <div className="font-stamp text-xs sm:text-sm leading-none">1. OPEN</div>
            <div className="font-receipt text-[9px] sm:text-[10px] font-bold leading-tight text-[#1E1B18]/80">
              Tap or swipe box
            </div>
          </div>

          <div className="flex flex-col items-center text-center gap-0.5 border-x border-dashed border-[#1E1B18]/30 px-1">
            <AnimatedItemCardVisual atlas={atlas} itemId="toaster" sizeClass="w-10 h-10 sm:w-11 sm:h-11" />
            <div className="font-stamp text-xs sm:text-sm leading-none text-[#15803D]">2. LEFT</div>
            <div className="font-receipt text-[9px] sm:text-[10px] font-bold leading-tight text-[#1E1B18]/80">
              Clean → REFUND
            </div>
          </div>

          <div className="flex flex-col items-center text-center gap-0.5">
            <AnimatedItemCardVisual atlas={atlas} itemId="alarm_clock" sizeClass="w-10 h-10 sm:w-11 sm:h-11" />
            <div className="font-stamp text-xs sm:text-sm leading-none text-[#B91C1C]">3. RIGHT</div>
            <div className="font-receipt text-[9px] sm:text-[10px] font-bold leading-tight text-[#1E1B18]/80">
              Scam → SHRED
            </div>
          </div>
        </div>

        {/* Mode Selector (Career Shift vs Seeded Daily 3-Min Rush) */}
        <div className="flex items-center gap-1.5 bg-[#1E2125] p-1.5 rounded-lg comic-outline-sm w-full max-w-[340px]">
          <button
            type="button"
            onClick={() => setSelectedMode('career')}
            className={`min-h-[40px] flex-1 py-2 px-2 rounded text-xs font-receipt font-bold whitespace-nowrap transition-colors cursor-pointer ${
              selectedMode === 'career'
                ? 'bg-[#F5B700] text-[#1E1B18]'
                : 'text-[#F3EED9]/80 hover:text-[#F3EED9]'
            }`}
          >
            Career Shift #{shiftNumber}
          </button>
          <button
            type="button"
            onClick={() => setSelectedMode('daily')}
            className={`min-h-[40px] flex-1 py-2 px-2 rounded text-xs font-receipt font-bold whitespace-nowrap transition-colors cursor-pointer ${
              selectedMode === 'daily'
                ? 'bg-[#22C55E] text-[#1E1B18]'
                : 'text-[#F3EED9]/80 hover:text-[#F3EED9]'
            }`}
          >
            Daily 3m ({dailyLabel.slice(5)})
          </button>
        </div>

        {/* Diegetic Brass Service Bell Primary Start CTA */}
        <button
          type="button"
          onClick={() => onStart(selectedMode)}
          className="min-h-[56px] group relative flex items-center gap-3.5 px-6 sm:px-7 py-3 rounded-xl bg-[#F5B700] hover:bg-[#FFC926] text-[#1E1B18] comic-outline stamp-press cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F5B700]"
        >
          <img
            src={atlas.ui.service_bell.dataUrl}
            alt="Brass Service Bell"
            className="w-10 h-10 sm:w-12 sm:h-12 object-contain drop-shadow-[0_3px_0_#1E1B18] group-hover:scale-105 transition-transform"
          />
          <div className="text-left">
            <div className="font-stamp text-xl sm:text-2xl leading-none tracking-wide">
              START SHIFT
            </div>
            <div className="font-receipt text-[10px] sm:text-[11px] font-bold opacity-80 mt-0.5">
              {selectedMode === 'career'
                ? 'Guided 2-Box Training · Then 90s Shift'
                : 'Seeded 3-Minute Global Rush'}
            </div>
          </div>
        </button>
      </div>

      {/* Single flat control hint line */}
      <div className="text-center font-receipt text-[10px] sm:text-xs text-[#F3EED9]/80 px-2 shrink-0">
        Tap / Swipe Box to Open · Flick Left Refund / Right Shred · A Refund · D Shred
      </div>
    </div>
  );
};
