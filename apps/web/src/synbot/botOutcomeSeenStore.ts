// FILE: botOutcomeSeenStore.ts
// Purpose: Per bot, the newest outcome time (ISO) the user saw by having its chat open, so the
//          list's corner badge (botOutcome.logic.ts) goes once the user looked and stays gone
//          across relaunches. Small: a time per bot, the oldest dropped past a cap.
// Layer: Browser storage (per execution host, like the latest project)
// Exports: useBotOutcomeSeenStore

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { executionStorage } from "../lib/hosts/executionStorage";

const STORAGE_KEY = "synara:synbot-outcome-seen:v1";

/** More bots than anyone keeps: the oldest marks go first. */
const MAX_ENTRIES = 200;

interface BotOutcomeSeenStore {
  readonly seenAtByBotId: Readonly<Record<string, string>>;
  /** Records that the user saw `botId`'s outcome settled at `at`; an older time is ignored. */
  readonly markSeen: (botId: string, at: string) => void;
}

const timeOf = (iso: string) => {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? Number.NEGATIVE_INFINITY : ms;
};

export const useBotOutcomeSeenStore = create<BotOutcomeSeenStore>()(
  persist(
    (set, get) => ({
      seenAtByBotId: {},
      markSeen: (botId, at) => {
        const current = get().seenAtByBotId[botId];
        if (current !== undefined && timeOf(current) >= timeOf(at)) return;
        const entries = Object.entries(get().seenAtByBotId)
          .filter(([id]) => id !== botId)
          .toSorted((left, right) => timeOf(right[1]) - timeOf(left[1]))
          .slice(0, MAX_ENTRIES - 1);
        set({ seenAtByBotId: { ...Object.fromEntries(entries), [botId]: at } });
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => executionStorage),
      partialize: (state) => ({ seenAtByBotId: state.seenAtByBotId }),
      // A corrupt value never reaches the list: only string times survive.
      merge: (persisted, current) => {
        const raw = (persisted as { seenAtByBotId?: unknown } | undefined)?.seenAtByBotId;
        const seenAtByBotId: Record<string, string> = {};
        if (raw && typeof raw === "object") {
          for (const [botId, at] of Object.entries(raw)) {
            if (typeof at === "string") seenAtByBotId[botId] = at;
          }
        }
        return { ...current, seenAtByBotId };
      },
    },
  ),
);
