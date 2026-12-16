import React from 'react';
import type { ActiveBribeOffer } from '../game/systems/bribeEventController';

interface BribeEnvelopeOverlayProps {
  offer: ActiveBribeOffer;
  onAccept: () => void;
  onSlice: () => void;
}

export const BribeEnvelopeOverlay: React.FC<BribeEnvelopeOverlayProps> = ({
  offer,
  onAccept,
  onSlice,
}) => {
  return (
    <div className="pointer-events-none absolute bottom-2 lg:bottom-[72px] inset-x-2 z-30 flex justify-center">
      <div className="pointer-events-auto w-full max-w-[430px] rounded-md bg-[#C89B67] border-[3px] border-[#1E1B18] shadow-[4px_5px_0_#1E1B18] text-[#1E1B18] p-2.5 animate-spring-pop">
        {/* Stained Manila Envelope Flap & Handwritten Note */}
        <div className="flex items-start justify-between gap-2 border-b-2 border-dashed border-[#1E1B18]/40 pb-1.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 bg-[#1E1B18] text-[#F5B700] font-receipt text-[9px] font-extrabold tracking-wider">
                SHADY BRIBE ENVELOPE
              </span>
              <span className="font-receipt text-[10px] font-extrabold text-[#7C2D12]">
                35% AUDIT RISK
              </span>
            </div>
            <p className="font-receipt text-[11px] font-bold italic leading-snug mt-1">
              {offer.note}
            </p>
          </div>
          <div className="shrink-0 font-stamp text-xl text-[#15803D] bg-[#F3EED9] px-2 py-0.5 rounded border-2 border-[#1E1B18] -rotate-2">
            +${offer.amount}
          </div>
        </div>

        {/* Diegetic Push-Your-Luck Controls */}
        <div className="grid grid-cols-2 gap-2 mt-2">
          <button
            type="button"
            onClick={onAccept}
            className="min-h-[42px] py-1.5 px-2 rounded bg-[#22C55E] hover:bg-[#34D36E] text-[#1E1B18] comic-outline-sm stamp-press cursor-pointer text-center leading-tight"
          >
            <div className="font-stamp text-sm sm:text-base">STAMP APPROVE</div>
            <div className="font-receipt text-[9px] font-extrabold">
              POCKET +${offer.amount} CASH
            </div>
          </button>
          <button
            type="button"
            onClick={onSlice}
            className="min-h-[42px] py-1.5 px-2 rounded bg-[#E63946] hover:bg-[#F04C58] text-[#F3EED9] comic-outline-sm stamp-press cursor-pointer text-center leading-tight"
          >
            <div className="font-stamp text-sm sm:text-base">SLICE IT OPEN</div>
            <div className="font-receipt text-[9px] font-extrabold">
              50% $1.2K GOLD / 50% TRAP
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
