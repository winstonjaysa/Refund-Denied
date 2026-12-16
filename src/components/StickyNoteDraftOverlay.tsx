import React from 'react';
import type { ShiftPerkId, ShiftPerkSpec } from '../data/shiftPerks';

interface StickyNoteDraftOverlayProps {
  options: ShiftPerkSpec[];
  activePerks: Partial<Record<ShiftPerkId, number>>;
  onPick: (perkId: ShiftPerkId) => void;
}

const NOTE_PALETTE: Record<
  ShiftPerkSpec['noteColor'],
  { bg: string; fold: string; badgeBg: string; rotate: string }
> = {
  yellow: {
    bg: 'bg-[#FDE047] hover:bg-[#FEF08A]',
    fold: 'bg-[#EAB308]',
    badgeBg: 'bg-[#1E1B18] text-[#FDE047]',
    rotate: '-rotate-1 sm:-rotate-2',
  },
  pink: {
    bg: 'bg-[#F9A8D4] hover:bg-[#FBCFE8]',
    fold: 'bg-[#EC4899]',
    badgeBg: 'bg-[#1E1B18] text-[#F9A8D4]',
    rotate: 'rotate-1 sm:rotate-1',
  },
  mint: {
    bg: 'bg-[#86EFAC] hover:bg-[#BBF7D0]',
    fold: 'bg-[#22C55E]',
    badgeBg: 'bg-[#1E1B18] text-[#86EFAC]',
    rotate: '-rotate-1 sm:rotate-2',
  },
};

export const StickyNoteDraftOverlay: React.FC<StickyNoteDraftOverlayProps> = ({
  options,
  activePerks,
  onPick,
}) => {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center p-2.5 sm:p-4 bg-[#14161A]/75 backdrop-blur-[1px]">
      <div className="w-full max-w-[460px] space-y-2.5 animate-spring-pop">
        {/* Stamped Desk Header */}
        <div className="rounded-lg bg-[#2B2E33] text-[#F3EED9] comic-outline px-3 py-2 text-center">
          <div className="font-receipt text-[10px] font-extrabold tracking-widest text-[#F5B700]">
            MID-SHIFT BREAKROOM MEMO · PICK ONE SYNERGY
          </div>
          <div className="font-stamp text-xl sm:text-2xl tracking-wide leading-tight mt-0.5">
            SLAP A SHIFT PERK ON THE MAT
          </div>
        </div>

        {/* 3 Crinkled Post-It Sticky Notes */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {options.map((perk, idx) => {
            const theme = NOTE_PALETTE[perk.noteColor];
            const currentStacks = activePerks[perk.id] ?? 0;

            return (
              <button
                key={perk.id}
                type="button"
                onClick={() => onPick(perk.id)}
                style={{ animationDelay: `${idx * 65}ms` }}
                className={`relative text-left p-3 pt-4 rounded-sm border-[3px] border-[#1E1B18] shadow-[4px_5px_0_#1E1B18] text-[#1E1B18] transition-transform hover:scale-[1.03] hover:-translate-y-1 active:translate-y-0.5 cursor-pointer flex flex-col justify-between min-h-[116px] sm:min-h-[188px] ${theme.bg} ${theme.rotate}`}
              >
                {/* Translucent Scotch Tape Strip */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 w-12 h-4 bg-[#F3EED9]/75 border border-[#1E1B18]/40 -rotate-2"
                />

                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`px-1.5 py-0.5 font-receipt text-[9px] font-extrabold tracking-wider uppercase ${theme.badgeBg}`}
                    >
                      {perk.badgeText}
                    </span>
                    {currentStacks > 0 && (
                      <span className="font-receipt text-[10px] font-extrabold bg-[#1E1B18]/15 px-1.5 py-0.5 rounded-sm">
                        LV {currentStacks}→{currentStacks + 1}
                      </span>
                    )}
                  </div>

                  <div className="font-stamp text-base sm:text-lg leading-tight mt-1.5">
                    {perk.name}
                  </div>
                  <div className="font-receipt text-[10px] font-extrabold uppercase text-[#1E1B18]/75 mt-0.5">
                    {perk.shortTag}
                  </div>
                  <p className="font-receipt text-[11px] leading-snug mt-1.5 text-[#1E1B18]/90">
                    {perk.description}
                  </p>
                </div>

                <div className="mt-2 pt-1.5 border-t border-dashed border-[#1E1B18]/35 flex items-center justify-between font-receipt text-[10px] font-extrabold">
                  <span>TAP TO STICK</span>
                  <span>+1 STACK</span>
                </div>

                {/* Dog-ear paper fold corner */}
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute bottom-0 right-0 w-3.5 h-3.5 border-t-2 border-l-2 border-[#1E1B18]/45 ${theme.fold}`}
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
