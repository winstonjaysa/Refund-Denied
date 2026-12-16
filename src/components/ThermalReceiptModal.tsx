import React, { useState } from 'react';
import type { SpriteAtlas } from '../assets/spriteAtlasLoader';
import type { ShiftReceiptSummary } from '../game/engine/ReturnDeniedEngine';

interface ThermalReceiptModalProps {
  atlas: SpriteAtlas;
  receipt: ShiftReceiptSummary;
  onNextShift: () => void;
  onRetry: () => void;
  onTitle: () => void;
}

function generateReceiptPng(receipt: ShiftReceiptSummary): string {
  const c = document.createElement('canvas');
  c.width = 480;
  c.height = 680;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#F3EED9';
  ctx.fillRect(0, 0, c.width, c.height);

  // Serrated tear edges
  ctx.fillStyle = '#1E1B18';
  for (let x = 0; x < c.width; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 8, 10);
    ctx.lineTo(x + 16, 0);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#1E1B18';
  ctx.textAlign = 'center';
  ctx.font = '700 34px "Anton", Impact, sans-serif';
  ctx.fillText('RETURN DENIED', c.width / 2, 66);

  ctx.font = '700 14px "JetBrains Mono", monospace';
  const titleLine =
    receipt.mode === 'daily'
      ? `DAILY 3-MIN RUSH · ${receipt.dailyLabel}`
      : `WAREHOUSE SHIFT #${receipt.shiftNumber} AUDIT`;
  ctx.fillText(titleLine, c.width / 2, 94);

  ctx.strokeStyle = '#1E1B18';
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(32, 114);
  ctx.lineTo(c.width - 32, 114);
  ctx.stroke();
  ctx.setLineDash([]);

  const rows: Array<[string, string]> = [
    ['STATUS', receipt.passed ? 'SHIFT CLEARED' : receipt.reason === 'fired_strikes' ? 'FIRED (3 STRIKES)' : 'QUOTA MISSED'],
    ['SHIFT EARNINGS', `$${receipt.shiftEarnings.toLocaleString()}`],
    ['SHIFT QUOTA', `$${receipt.quota.toLocaleString()}`],
    ['SCAMS SHREDDED', String(receipt.scamsShredded)],
    ['LEGIT REFUNDED', String(receipt.legitRefunded)],
    ['MAX COMBO', `x${Math.max(1, receipt.maxCombo)}`],
    ['MISTAKES', String(receipt.mistakes)],
    ['FINAL GRADE', receipt.grade],
  ];

  let y = 152;
  ctx.font = '700 16px "JetBrains Mono", monospace';
  for (const [k, v] of rows) {
    ctx.textAlign = 'left';
    ctx.fillText(k, 36, y);
    ctx.textAlign = 'right';
    ctx.fillText(v, c.width - 36, y);
    y += 32;
  }

  // Highlights
  y += 14;
  ctx.textAlign = 'left';
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.fillText('RECENT LOG:', 36, y);
  y += 22;
  for (const h of receipt.highlights.slice(0, 5)) {
    ctx.fillText(`${h.name.slice(0, 22).padEnd(23, ' ')} ${h.delta >= 0 ? '+' : ''}$${h.delta}`, 36, y);
    y += 22;
  }

  // Barcode
  const barY = c.height - 86;
  let bx = 76;
  for (let i = 0; i < 42; i++) {
    const w = ((i * 7 + receipt.shiftEarnings) % 3) + 2;
    ctx.fillRect(bx, barY, w, 46);
    bx += w + ((i % 2) + 2);
  }
  ctx.textAlign = 'center';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.fillText('NO REFUNDS ON EMOTIONAL DAMAGE', c.width / 2, c.height - 20);

  return c.toDataURL('image/png');
}

export const ThermalReceiptModal: React.FC<ThermalReceiptModalProps> = ({
  atlas,
  receipt,
  onNextShift,
  onRetry,
  onTitle,
}) => {
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const handleDownloadPng = () => {
    const url = generateReceiptPng(receipt);
    const link = document.createElement('a');
    link.href = url;
    link.download = `return-denied-shift-${receipt.shiftNumber}.png`;
    link.click();
    setExportStatus('Thermal receipt PNG saved.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#14161A]/85 safe-top safe-bottom">
      <div className="relative w-full max-w-sm max-h-[92dvh] overflow-y-auto animate-receipt-feed">
        {/* Printer slot mouth lip */}
        <div className="h-4 w-[92%] mx-auto rounded-t-md bg-[#2B2E33] border-[3px] border-b-0 border-[#1E1B18]" />

        {/* Thermal Receipt Paper Body */}
        <div className="relative bg-[#F3EED9] text-[#1E1B18] border-[3px] border-[#1E1B18] shadow-[0_14px_30px_rgba(0,0,0,0.55)] px-4 sm:px-5 py-4 sm:py-5">
          {/* Header */}
          <div className="text-center border-b-2 border-dashed border-[#1E1B18]/45 pb-3">
            <div className="font-stamp text-3xl tracking-wide leading-none">
              RETURN DENIED
            </div>
            <div className="font-receipt text-xs font-bold mt-1 text-[#1E1B18]/75">
              {receipt.mode === 'daily'
                ? `DAILY 3-MIN RUSH · ${receipt.dailyLabel}`
                : `SHIFT #${receipt.shiftNumber} AUDIT RECEIPT`}
            </div>
          </div>

          {/* Slammed Grade Ink Stamp */}
          <div className="relative my-3 flex items-center justify-between px-2">
            <div>
              <div className="font-receipt text-[11px] font-bold text-[#1E1B18]/70">VERDICT</div>
              <div
                className={`font-stamp text-2xl leading-tight ${
                  receipt.passed ? 'text-[#15803D]' : 'text-[#B91C1C]'
                }`}
              >
                {receipt.passed
                  ? 'SHIFT CLEARED'
                  : receipt.reason === 'fired_strikes'
                    ? 'FIRED · 3 STRIKES'
                    : 'QUOTA MISSED'}
              </div>
            </div>
            <div className="relative w-24 h-14 flex items-center justify-center -rotate-6">
              <img
                src={
                  receipt.passed
                    ? atlas.ui.stamp_frame_green.dataUrl
                    : atlas.ui.stamp_frame_red.dataUrl
                }
                alt=""
                className="w-full h-full object-contain"
              />
              <span
                className={`absolute font-stamp text-2xl ${
                  receipt.passed ? 'text-[#15803D]' : 'text-[#B91C1C]'
                }`}
              >
                RANK {receipt.grade}
              </span>
            </div>
          </div>

          {/* Itemized Tabular Breakdown */}
          <div className="font-receipt text-xs space-y-1.5 border-y-2 border-dashed border-[#1E1B18]/45 py-3">
            <div className="flex justify-between font-extrabold text-sm">
              <span>SHIFT EARNINGS</span>
              <span>${receipt.shiftEarnings.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span>QUOTA TARGET</span>
              <span>${receipt.quota.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span>SCAMS SHREDDED</span>
              <span>{receipt.scamsShredded}</span>
            </div>
            <div className="flex justify-between">
              <span>LEGIT REFUNDED</span>
              <span>{receipt.legitRefunded}</span>
            </div>
            <div className="flex justify-between">
              <span>BEST COMBO</span>
              <span>x{Math.max(1, receipt.maxCombo)}</span>
            </div>
            <div className="flex justify-between">
              <span>MISTAKES</span>
              <span className={receipt.mistakes > 0 ? 'text-[#B91C1C] font-bold' : ''}>
                {receipt.mistakes}
              </span>
            </div>
            <div className="flex justify-between pt-1 border-t border-[#1E1B18]/20 font-bold">
              <span>TOTAL BANKROLL</span>
              <span>${receipt.totalCash.toLocaleString()}</span>
            </div>
          </div>

          {/* Notable Recent Log */}
          {receipt.highlights.length > 0 && (
            <div className="mt-2.5 font-receipt text-[11px] space-y-1 max-h-24 overflow-hidden">
              {receipt.highlights.slice(0, 4).map((h, i) => (
                <div key={i} className="flex justify-between gap-2 text-[#1E1B18]/80">
                  <span className="truncate">{h.name}</span>
                  <span
                    className={`shrink-0 font-bold ${
                      h.delta >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {h.delta >= 0 ? `+$${h.delta}` : `-$${Math.abs(h.delta)}`}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Action Buttons */}
          <div className="mt-4 space-y-2">
            {receipt.mode === 'career' && receipt.passed ? (
              <button
                type="button"
                onClick={onNextShift}
                className="w-full py-2.5 rounded-lg bg-[#22C55E] hover:bg-[#34D36E] text-[#1E1B18] font-stamp text-xl tracking-wide comic-outline-sm stamp-press cursor-pointer"
              >
                START SHIFT #{receipt.shiftNumber + 1}
              </button>
            ) : (
              <button
                type="button"
                onClick={onRetry}
                className="w-full py-2.5 rounded-lg bg-[#F5B700] hover:bg-[#FFC926] text-[#1E1B18] font-stamp text-xl tracking-wide comic-outline-sm stamp-press cursor-pointer"
              >
                {receipt.mode === 'daily' ? 'REPLAY DAILY RUSH' : 'RETRY SHIFT'}
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="py-2 px-2 rounded-lg bg-[#EAE3CA] hover:bg-[#DFD6B8] text-[#1E1B18] font-receipt text-[11px] font-extrabold border-2 border-[#1E1B18] whitespace-nowrap cursor-pointer stamp-press"
              >
                EXPORT PNG
              </button>
              <button
                type="button"
                onClick={onTitle}
                className="py-2 px-2 rounded-lg bg-[#2B2E33] hover:bg-[#3B4047] text-[#F3EED9] font-receipt text-[11px] font-extrabold border-2 border-[#1E1B18] whitespace-nowrap cursor-pointer stamp-press"
              >
                TITLE DESK
              </button>
            </div>
            {exportStatus && (
              <div className="text-center font-receipt text-[11px] font-bold text-[#15803D]">
                {exportStatus}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
