import React, { useState } from 'react';
import type { SpriteAtlas } from '../assets/spriteAtlasLoader';
import { ITEM_BY_ID } from '../data/itemCatalog';
import type { VipDilemma } from '../data/vipDilemmas';
import { AnimatedItemCardVisual } from './AnimatedItemCardVisual';

interface VipDilemmaModalProps {
  atlas: SpriteAtlas;
  vip: VipDilemma;
  onVerdict: (choice: 'refund' | 'shred') => void;
  onContinue: () => void;
}

export const VipDilemmaModal: React.FC<VipDilemmaModalProps> = ({
  atlas,
  vip,
  onVerdict,
  onContinue,
}) => {
  const [decision, setDecision] = useState<'refund' | 'shred' | null>(null);
  const itemSpec = ITEM_BY_ID[vip.itemId];

  const handlePick = (choice: 'refund' | 'shred') => {
    if (decision) return;
    setDecision(choice);
    onVerdict(choice);
  };

  const shredPct = 100 - vip.refundCrowdPct;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#14161A]/85 safe-top safe-bottom">
      <div className="relative w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-xl bg-[#F3EED9] text-[#1E1B18] comic-outline p-4 sm:p-5 animate-spring-pop">
        {/* Top spotlight header */}
        <div className="flex items-center justify-between gap-2 border-b-2 border-dashed border-[#1E1B18]/35 pb-2.5">
          <div className="min-w-0">
            <div className="font-stamp text-xl sm:text-2xl text-[#E63946] leading-none">
              VIP COUNTER DILEMMA
            </div>
            <div className="font-receipt text-[11px] sm:text-xs font-bold text-[#1E1B18]/75 mt-1 truncate">
              {vip.customerName} · {vip.customerTitle}
            </div>
          </div>
          <div className="text-right font-receipt shrink-0">
            <div className="text-[10px] font-bold opacity-70">CLAIMED</div>
            <div className="text-base sm:text-lg font-extrabold">${vip.claimedValue}</div>
          </div>
        </div>

        {/* Animated Live Prop Item Showcase + stamped ink frame overlay */}
        <div className="relative my-3.5 flex items-center gap-3 sm:gap-4 bg-[#E6DFC5] border-2 border-[#1E1B18] rounded-lg p-3">
          <AnimatedItemCardVisual
            atlas={atlas}
            itemId={vip.itemId}
            sizeClass="w-20 h-20 sm:w-24 sm:h-24"
          />
          <div className="min-w-0 flex-1">
            <div className="font-bold text-sm sm:text-base leading-tight">
              {itemSpec?.name ?? 'Mystery VIP Item'}
            </div>
            <p className="font-receipt text-[11px] sm:text-xs leading-relaxed mt-1.5 text-[#1E1B18]/90">
              {vip.receiptNote}
            </p>
          </div>

          {decision && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative -rotate-6 animate-spring-pop">
                <img
                  src={
                    decision === 'refund'
                      ? atlas.ui.stamp_frame_green.dataUrl
                      : atlas.ui.stamp_frame_red.dataUrl
                  }
                  alt=""
                  className="w-40 sm:w-48 h-auto opacity-95"
                />
                <span
                  className={`absolute inset-0 flex items-center justify-center font-stamp text-xl sm:text-2xl tracking-wider ${
                    decision === 'refund' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  {decision === 'refund' ? 'REFUNDED' : 'DENIED'}
                </span>
              </div>
            </div>
          )}
        </div>

        {!decision ? (
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 mt-2">
            <button
              type="button"
              onClick={() => handlePick('refund')}
              className="min-h-[54px] flex items-center justify-center gap-2 py-2.5 px-2.5 sm:px-3 rounded-lg bg-[#22C55E] hover:bg-[#34D36E] text-[#1E1B18] comic-outline-sm stamp-press cursor-pointer"
            >
              <img src={atlas.ui.stamp_green.dataUrl} alt="" className="w-8 h-8 sm:w-9 sm:h-9 object-contain shrink-0" />
              <div className="text-left leading-none">
                <div className="font-stamp text-lg sm:text-xl">REFUND</div>
                <div className="font-receipt text-[11px] font-bold">+${vip.refundReward}</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handlePick('shred')}
              className="min-h-[54px] flex items-center justify-center gap-2 py-2.5 px-2.5 sm:px-3 rounded-lg bg-[#E63946] hover:bg-[#F04C58] text-[#F3EED9] comic-outline-sm stamp-press cursor-pointer"
            >
              <img src={atlas.ui.stamp_red.dataUrl} alt="" className="w-8 h-8 sm:w-9 sm:h-9 object-contain shrink-0" />
              <div className="text-left leading-none">
                <div className="font-stamp text-lg sm:text-xl">SHRED</div>
                <div className="font-receipt text-[11px] font-bold">+${vip.shredReward}</div>
              </div>
            </button>
          </div>
        ) : (
          <div className="space-y-3 mt-2 animate-spring-pop">
            <div className="font-receipt text-xs font-bold bg-[#1E1B18] text-[#F3EED9] rounded-md px-3 py-2">
              {decision === 'refund' ? vip.refundOutcome : vip.shredOutcome}
            </div>

            {/* Crowd-Vote % Comparison Bar */}
            <div>
              <div className="flex items-center justify-between font-receipt text-[10px] sm:text-[11px] font-bold mb-1">
                <span className="text-[#15803D]">REFUNDED {vip.refundCrowdPct}%</span>
                <span className="text-[#1E1B18]/65 hidden sm:inline">CROWD VOTE</span>
                <span className="text-[#B91C1C]">SHREDDED {shredPct}%</span>
              </div>
              <div className="flex h-4 w-full rounded overflow-hidden border-2 border-[#1E1B18]">
                <div
                  className="bg-[#22C55E] h-full transition-all duration-500"
                  style={{ width: `${vip.refundCrowdPct}%` }}
                />
                <div
                  className="bg-[#E63946] h-full transition-all duration-500"
                  style={{ width: `${shredPct}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={onContinue}
              className="min-h-[48px] w-full py-2.5 rounded-lg bg-[#F5B700] hover:bg-[#FFC926] text-[#1E1B18] font-stamp text-xl tracking-wide comic-outline-sm stamp-press cursor-pointer"
            >
              BACK TO COUNTER
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
