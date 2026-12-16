import React from 'react';
import type { SpriteAtlas } from '../assets/spriteAtlasLoader';
import type { HudSnapshot } from '../game/engine/ReturnDeniedEngine';

interface DiegeticLcdProps {
  atlas?: SpriteAtlas;
  hud: HudSnapshot;
  compact?: boolean;
  mobileBar?: boolean;
}

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const DiegeticLcd: React.FC<DiegeticLcdProps> = ({
  hud,
  compact = false,
  mobileBar = false,
}) => {
  const quotaPct = Math.min(100, Math.round((hud.shiftEarnings / Math.max(1, hud.quota)) * 100));
  const lowTime = hud.phase === 'PLAYING' && hud.timeRemaining <= 15 && hud.tutorialStep === 'none';

  if (mobileBar) {
    return (
      <div
        className="w-full sm:flex-1 min-w-0 rounded-lg bg-[#8E9E79] border-2 border-[#1E1B18] shadow-[inset_0_2px_6px_rgba(20,28,16,0.4)] px-2.5 py-1 text-[#1F281A] lcd-scanlines select-none overflow-hidden"
        aria-label="Cash Register Display"
      >
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-x-2.5 font-receipt">
          {/* Money & Shift Quota */}
          <div className="min-w-0">
            <div className="text-[9px] font-bold leading-none opacity-80 truncate">
              {hud.tutorialStep !== 'none'
                ? 'TRAINING'
                : hud.mode === 'daily'
                  ? `DAILY ${hud.dailyLabel.slice(5)}`
                  : `SHIFT #${hud.shiftNumber} · Q ${quotaPct}%`}
            </div>
            <div className="text-base sm:text-lg font-extrabold leading-tight tracking-tight truncate">
              ${hud.cash.toLocaleString()}
            </div>
          </div>

          {/* Time */}
          <div className="border-l border-[#1F281A]/25 pl-2.5 text-right leading-none shrink-0">
            <div className="text-[9px] font-bold opacity-75">TIME</div>
            <div className={`text-sm sm:text-base font-extrabold mt-0.5 ${lowTime ? 'text-[#991B1B]' : ''}`}>
              {hud.tutorialStep !== 'none' ? 'HOLD' : formatTimer(hud.timeRemaining)}
            </div>
          </div>

          {/* Combo */}
          <div className="border-l border-[#1F281A]/25 pl-2.5 text-right leading-none shrink-0">
            <div className="text-[9px] font-bold opacity-75">COMBO</div>
            <div className="font-stamp text-sm sm:text-base mt-0.5">x{Math.max(1, hud.combo)}</div>
          </div>

          {/* Strikes */}
          <div
            className="border-l border-[#1F281A]/25 pl-2 flex flex-col items-center gap-0.5 shrink-0"
            aria-label={`Strikes ${hud.strikes} of ${hud.maxStrikes}`}
          >
            {Array.from({ length: hud.maxStrikes }).map((_, idx) => (
              <span
                key={idx}
                className={`block w-2.5 h-1.5 border border-[#1F281A] rounded-[1px] ${
                  idx < hud.strikes ? 'bg-[#B91C1C]' : 'bg-[#1F281A]/15'
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative select-none ${compact ? 'w-full max-w-[270px]' : 'w-full'}`}
      aria-label="Cash Register Display"
    >
      {/* Crisp riveted industrial steel register housing */}
      <div className="relative rounded-xl bg-gradient-to-b from-[#4B515A] via-[#3A3F47] to-[#2B2E33] p-2.5 comic-outline overflow-hidden">
        {/* 4 recessed corner rivets */}
        <span aria-hidden="true" className="pointer-events-none absolute top-1.5 left-1.5 w-1.5 h-1.5 rounded-full bg-[#1E1B18] shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]" />
        <span aria-hidden="true" className="pointer-events-none absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#1E1B18] shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 left-1.5 w-1.5 h-1.5 rounded-full bg-[#1E1B18] shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#1E1B18] shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]" />

        {/* Backlit olive LCD screen with scanlines & inner bevel */}
        <div className="relative rounded-md bg-[#8E9E79] border-[2.5px] border-[#1E1B18] shadow-[inset_0_3px_10px_rgba(20,28,16,0.45)] px-3 py-2 text-[#1F281A] lcd-scanlines">
          {/* Top row: Shift/Mode + Countdown */}
          <div className="flex items-center justify-between font-receipt text-[11px] font-extrabold tracking-tight border-b border-[#1F281A]/25 pb-1">
            <span>
              {hud.mode === 'daily' ? `DAILY ${hud.dailyLabel.slice(5)}` : `SHIFT #${hud.shiftNumber}`}
            </span>
            <span className={lowTime ? 'text-[#991B1B] font-black' : ''}>
              TIME {formatTimer(hud.timeRemaining)}
            </span>
          </div>

          {/* Primary Cash & Combo Row */}
          <div className="flex items-baseline justify-between mt-1.5">
            <div>
              <div className="font-receipt text-[10px] font-bold opacity-75 leading-none">
                BANKROLL
              </div>
              <div className="font-receipt text-2xl font-extrabold leading-tight tracking-tight drop-shadow-[1px_1px_0_rgba(31,40,26,0.16)]">
                ${hud.cash.toLocaleString()}
              </div>
            </div>
            <div className="text-right">
              <div className="font-receipt text-[10px] font-bold opacity-75 leading-none">
                COMBO
              </div>
              <div className="font-stamp text-xl leading-tight">
                {hud.combo > 1 ? `x${hud.combo}` : 'x1'}
              </div>
            </div>
          </div>

          {/* Shift Quota Progress Bar */}
          {!compact && (
            <div className="mt-2">
              <div className="flex items-center justify-between font-receipt text-[10px] font-bold">
                <span>QUOTA ${hud.shiftEarnings} / ${hud.quota}</span>
                <span>{quotaPct}%</span>
              </div>
              <div className="mt-1 h-2.5 w-full bg-[#1F281A]/20 border border-[#1F281A]/50 rounded-[2px] overflow-hidden">
                <div
                  className="h-full bg-[#1F281A] transition-transform duration-150 origin-left"
                  style={{ transform: `scaleX(${quotaPct / 100})` }}
                />
              </div>
            </div>
          )}

          {/* Strike Counter */}
          <div className="mt-2 flex items-center justify-between font-receipt text-[10px] font-extrabold">
            <span>STRIKES</span>
            <div className="flex items-center gap-1.5">
              {Array.from({ length: hud.maxStrikes }).map((_, idx) => {
                const active = idx < hud.strikes;
                return (
                  <span
                    key={idx}
                    className={`inline-block w-4 h-2.5 border border-[#1F281A] rounded-[2px] ${
                      active ? 'bg-[#B91C1C]' : 'bg-[#1F281A]/12'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
