import React from 'react';
import type { SpriteAtlas } from '../assets/spriteAtlasLoader';

interface StampControlsProps {
  atlas: SpriteAtlas;
  disabled: boolean;
  highlight?: 'slice' | 'refund' | 'shred' | null;
  bellHeat?: number;
  shredderLocked?: boolean;
  goldStamps?: boolean;
  onRefund: () => void;
  onShred: () => void;
  onBell: () => void;
  onSlice: () => void;
}

export const StampControls: React.FC<StampControlsProps> = ({
  atlas,
  disabled,
  highlight = null,
  bellHeat = 0,
  shredderLocked = false,
  goldStamps = false,
  onRefund,
  onShred,
  onBell,
  onSlice,
}) => {
  const redHotBell = bellHeat >= 0.6;
  return (
    <div className="w-full max-w-full overflow-x-auto overscroll-x-contain touch-pan-x clipboard-scroll">
      <div className="flex items-center justify-between gap-1.5 sm:gap-2 w-full min-w-[316px] px-1 py-1">
        {/* Physical Green Wooden REFUND Stamp (Solid Gold trim at Rank 7!) */}
        <button
          type="button"
          disabled={disabled}
          onClick={onRefund}
          className={`min-h-[48px] flex-1 shrink-0 min-w-[96px] sm:min-w-0 flex items-center justify-center gap-1.5 sm:gap-2 py-2 px-2 sm:px-3 rounded-lg disabled:opacity-45 text-[#1E1B18] comic-outline-sm stamp-press cursor-pointer whitespace-nowrap ${
            goldStamps
              ? 'bg-gradient-to-b from-[#FDE047] to-[#22C55E] ring-2 ring-[#F5B700]'
              : 'bg-[#22C55E] hover:bg-[#34D36E]'
          } ${highlight === 'refund' ? 'ring-4 ring-[#F5B700] scale-[1.02]' : ''}`}
          title="Stamp Refund (A / Left Arrow)"
        >
          <img
            src={atlas.ui.stamp_green.dataUrl}
            alt="Refund Stamp"
            className="w-6 h-6 sm:w-8 sm:h-8 object-contain shrink-0"
          />
          <div className="text-left leading-none">
            <div className="font-stamp text-sm sm:text-lg tracking-wide">REFUND</div>
            <div className="hidden sm:block font-receipt text-[10px] font-bold opacity-80">LEFT · A</div>
          </div>
        </button>

        {/* Center Tactile Quick Open + Impatient Service Bell */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            disabled={disabled}
            onClick={onSlice}
            className={`min-h-[48px] min-w-[52px] shrink-0 py-2 px-2 sm:px-2.5 rounded-lg bg-[#C89B67] hover:bg-[#D6AA78] disabled:opacity-45 text-[#1E1B18] comic-outline-sm stamp-press cursor-pointer font-receipt text-[11px] font-extrabold whitespace-nowrap ${
              highlight === 'slice' ? 'ring-4 ring-[#F5B700] scale-[1.03]' : ''
            }`}
            title="Slice Sealed Box (Space)"
          >
            OPEN
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onBell}
            className={`min-h-[48px] min-w-[46px] sm:min-w-[48px] shrink-0 flex items-center justify-center p-1.5 rounded-full disabled:opacity-45 comic-outline-sm stamp-press cursor-pointer transition-colors ${
              redHotBell
                ? 'bg-[#E63946] ring-4 ring-[#F5B700] animate-pulse'
                : 'bg-[#3A3F47] hover:bg-[#4B525C]'
            }`}
            title="Ring Service Bell (+$10 Rush Tip, Spam for Triple Wave!)"
            aria-label="Ring Service Bell"
          >
            <img
              src={atlas.ui.service_bell.dataUrl}
              alt="Service Bell"
              className="w-6 h-6 sm:w-8 sm:h-8 object-contain"
            />
          </button>
        </div>

        {/* Physical Red Wooden SHRED Stamp */}
        <button
          type="button"
          disabled={disabled || shredderLocked}
          onClick={onShred}
          className={`min-h-[48px] flex-1 shrink-0 min-w-[96px] sm:min-w-0 flex items-center justify-center gap-1.5 sm:gap-2 py-2 px-2 sm:px-3 rounded-lg disabled:opacity-45 comic-outline-sm stamp-press cursor-pointer whitespace-nowrap ${
            shredderLocked
              ? 'bg-[#464C54] text-[#F5B700]'
              : goldStamps
                ? 'bg-gradient-to-b from-[#F5B700] to-[#E63946] text-[#F3EED9] ring-2 ring-[#F5B700]'
                : 'bg-[#E63946] hover:bg-[#F04C58] text-[#F3EED9]'
          } ${highlight === 'shred' ? 'ring-4 ring-[#F5B700] scale-[1.02]' : ''}`}
          title="Stamp Shred (D / Right Arrow)"
        >
          <img
            src={atlas.ui.stamp_red.dataUrl}
            alt="Shred Stamp"
            className="w-6 h-6 sm:w-8 sm:h-8 object-contain shrink-0"
          />
          <div className="text-left leading-none">
            <div className="font-stamp text-sm sm:text-lg tracking-wide">
              {shredderLocked ? 'LOCKED' : 'SHRED'}
            </div>
            <div className="hidden sm:block font-receipt text-[10px] font-bold opacity-90">
              {shredderLocked ? 'AUDIT' : 'RIGHT · D'}
            </div>
          </div>
        </button>
      </div>
    </div>
  );
};
