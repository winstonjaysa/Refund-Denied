import React from 'react';
import { SHIFT_PERK_BY_ID, type ShiftPerkId } from '../data/shiftPerks';
import type { ShiftQuest } from '../game/systems/questTracker';

interface ShiftQuestsTabProps {
  quests: ShiftQuest[];
  activePerks: Partial<Record<ShiftPerkId, number>>;
  frenzyGauge: number;
  frenzyActive: boolean;
  frenzyTimeRemaining: number;
  inTheZone: boolean;
  compact?: boolean;
}

export const ShiftQuestsTab: React.FC<ShiftQuestsTabProps> = ({
  quests,
  activePerks,
  frenzyGauge,
  frenzyActive,
  frenzyTimeRemaining,
  inTheZone,
  compact = false,
}) => {
  const perkEntries = Object.entries(activePerks).filter(
    (entry): entry is [ShiftPerkId, number] => (entry[1] ?? 0) > 0
  );

  if (compact) {
    const doneCount = quests.filter((q) => q.completed).length;
    const nextQuest = quests.find((q) => !q.completed) ?? quests[0];
    return (
      <div className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#F3EED9] text-[#1E1B18] border-2 border-[#1E1B18] font-receipt text-[10px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="px-1 py-0.5 bg-[#1E1B18] text-[#F5B700] font-extrabold shrink-0">
            {frenzyActive
              ? `FRENZY ${Math.ceil(frenzyTimeRemaining)}s`
              : `HEAT ${Math.round(frenzyGauge)}%`}
          </span>
          {nextQuest && (
            <span
              className={`truncate font-bold ${
                nextQuest.completed ? 'line-through decoration-[#E63946] decoration-2 opacity-60' : ''
              }`}
            >
              {nextQuest.label} ({nextQuest.progress}/{nextQuest.target})
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0 font-extrabold">
          {inTheZone && (
            <span className="px-1 bg-[#F5B700] text-[#1E1B18] border border-[#1E1B18]">
              ZONE
            </span>
          )}
          <span className="text-[#15803D]">
            {doneCount}/{quests.length}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg bg-[#F3EED9] text-[#1E1B18] comic-outline-sm p-3 space-y-2">
      {/* Header + Live Frenzy Meter Bar */}
      <div className="flex items-center justify-between border-b border-dashed border-[#1E1B18]/35 pb-1.5 font-receipt text-[10px] font-extrabold">
        <span>SHIFT QUESTS &amp; PERKS</span>
        <span
          className={`px-1.5 py-0.5 rounded-sm border border-[#1E1B18] ${
            frenzyActive
              ? 'bg-[#E63946] text-[#F5B700]'
              : inTheZone
                ? 'bg-[#F5B700] text-[#1E1B18]'
                : 'bg-[#2B2E33] text-[#F3EED9]'
          }`}
        >
          {frenzyActive
            ? `FRENZY ${Math.ceil(frenzyTimeRemaining)}s`
            : inTheZone
              ? 'IN THE ZONE'
              : `HEAT ${Math.round(frenzyGauge)}%`}
        </span>
      </div>

      {/* 3 Live Shift Quests with Chunky Red Sharpie Strikethrough */}
      <div className="space-y-1.5">
        {quests.map((q) => {
          const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.target)) * 100));
          return (
            <div key={q.id} className="space-y-0.5">
              <div className="flex items-center justify-between gap-2 font-receipt text-[11px]">
                <span
                  className={`font-bold truncate ${
                    q.completed
                      ? 'line-through decoration-[#E63946] decoration-[2.5px] text-[#1E1B18]/55'
                      : 'text-[#1E1B18]'
                  }`}
                >
                  {q.label}
                </span>
                <span
                  className={`shrink-0 font-extrabold ${
                    q.completed ? 'text-[#15803D]' : 'text-[#1E1B18]/80'
                  }`}
                >
                  {q.completed ? `+$${q.reward}` : `${q.progress}/${q.target}`}
                </span>
              </div>
              <div className="h-1.5 w-full bg-[#1E1B18]/15 rounded-xs overflow-hidden border border-[#1E1B18]/40">
                <div
                  className={`h-full transition-all duration-200 ${
                    q.completed ? 'bg-[#22C55E]' : 'bg-[#F5B700]'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Stacked Active Roguelite Shift Perks */}
      {perkEntries.length > 0 && (
        <div className="pt-1.5 border-t border-dashed border-[#1E1B18]/35 flex flex-wrap gap-1">
          {perkEntries.map(([id, count]) => {
            const spec = SHIFT_PERK_BY_ID[id];
            if (!spec) return null;
            return (
              <span
                key={id}
                title={spec.description}
                className="px-1.5 py-0.5 rounded-xs bg-[#FDE047] border border-[#1E1B18] font-receipt text-[9px] font-extrabold"
              >
                {spec.name}
                {count > 1 ? ` ×${count}` : ''}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
};
