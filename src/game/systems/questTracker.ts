export type QuestKind =
  | 'multi_slice'
  | 'heavy_shred'
  | 'streak_reach'
  | 'bank_shot'
  | 'fast_sort'
  | 'frenzy_trigger'
  | 'rare_sort'
  | 'clutch_save';

export interface ShiftQuest {
  id: string;
  kind: QuestKind;
  label: string;
  progress: number;
  target: number;
  reward: number;
  completed: boolean;
  justCompletedAt: number;
}

const QUEST_TEMPLATES: Array<{
  kind: QuestKind;
  label: (target: number) => string;
  target: number;
  reward: number;
}> = [
  {
    kind: 'multi_slice',
    label: (t) => `Multi-Slice ${t} boxes quickly`,
    target: 3,
    reward: 200,
  },
  {
    kind: 'heavy_shred',
    label: (t) => `Shred ${t} Heavy Items (6kg+)`,
    target: 2,
    reward: 200,
  },
  {
    kind: 'streak_reach',
    label: (t) => `Hit a ${t}-Streak`,
    target: 8,
    reward: 225,
  },
  {
    kind: 'bank_shot',
    label: (t) => `Score ${t} Rail Bank Shots`,
    target: 2,
    reward: 220,
  },
  {
    kind: 'fast_sort',
    label: (t) => `Blitz-Sort ${t} items (<1.4s)`,
    target: 4,
    reward: 200,
  },
  {
    kind: 'frenzy_trigger',
    label: () => `Trigger Black Friday Frenzy`,
    target: 1,
    reward: 250,
  },
  {
    kind: 'rare_sort',
    label: (t) => `Process ${t} Foil or Gold Rare`,
    target: 1,
    reward: 200,
  },
  {
    kind: 'clutch_save',
    label: (t) => `Pull off ${t} Overflow Clutch Save`,
    target: 1,
    reward: 250,
  },
];

export class QuestTracker {
  quests: ShiftQuest[] = [];

  resetForShift(rngNext: () => number): void {
    const pool = [...QUEST_TEMPLATES];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rngNext() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    this.quests = pool.slice(0, 3).map((tpl, idx) => ({
      id: `q_${idx}_${tpl.kind}`,
      kind: tpl.kind,
      label: tpl.label(tpl.target),
      progress: 0,
      target: tpl.target,
      reward: tpl.reward,
      completed: false,
      justCompletedAt: 0,
    }));
  }

  record(kind: QuestKind, amount: number, nowSec: number, isAbsolute = false): ShiftQuest[] {
    const newlyCompleted: ShiftQuest[] = [];
    for (const q of this.quests) {
      if (q.completed || q.kind !== kind) continue;
      q.progress = isAbsolute
        ? Math.max(q.progress, Math.min(q.target, amount))
        : Math.min(q.target, q.progress + amount);
      if (q.progress >= q.target) {
        q.completed = true;
        q.justCompletedAt = nowSec;
        newlyCompleted.push(q);
      }
    }
    return newlyCompleted;
  }

  snapshot(): ShiftQuest[] {
    return this.quests.map((q) => ({ ...q }));
  }
}
