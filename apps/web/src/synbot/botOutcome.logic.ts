// FILE: botOutcome.logic.ts
// Purpose: What a bot's face says about its state in the SynBot list (OpenBot's "mood by
//          priority"): a ring while it works or waits for the user, else a corner badge for how
//          its latest finished work ended (done or failed), until the user opens its chat after
//          that work settled. The latest work is the newest settled hand-off it received or task
//          it ran, whichever settled last; a stop after it (cancelled) clears the verdict.
//          "Done with problems" has no signal in the data, so it is never derived.
// Layer: Web domain logic (pure)
// Exports: BotRing, BotOutcomeKind, BotOutcome, botRing, latestBotOutcome, botOutcomeBadge

import type { Bot, BotDelegationState, HubWorkState } from "@synara/contracts";

import type { SynbotData } from "./synbotState.logic";

/** The ring around a face: amber while the bot waits for the user, blue while it works. */
export type BotRing = "attention" | "active";

/** How the latest finished work ended. "warn" (done with problems) is for surfaces that can
 * tell it; the snapshot cannot. */
export type BotOutcomeKind = "good" | "bad" | "warn";

export interface BotOutcome {
  readonly kind: BotOutcomeKind;
  /** When the work settled (ISO). */
  readonly at: string;
}

export function botRing(status: Bot["status"] | undefined): BotRing | null {
  switch (status) {
    case "waiting":
      return "attention";
    case "working":
      return "active";
    default:
      return null;
  }
}

type Settled = "completed" | "failed" | "cancelled";

const SETTLED_DELEGATION: ReadonlySet<BotDelegationState> = new Set<Settled>([
  "completed",
  "failed",
  "cancelled",
]);
const SETTLED_TASK: ReadonlySet<HubWorkState> = new Set<Settled>([
  "completed",
  "failed",
  "cancelled",
]);

const timeOf = (iso: string): number => {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? Number.NEGATIVE_INFINITY : ms;
};

/**
 * How `botId`'s newest settled work ended: the hand-offs it received and the tasks it ran,
 * whichever settled last. A stopped (cancelled) one after a verdict means there is none to show.
 */
export function latestBotOutcome(data: SynbotData, botId: string): BotOutcome | null {
  const settled: Array<{ readonly state: Settled; readonly at: string }> = [];
  for (const delegation of data.delegations) {
    if (delegation.toBotId !== botId || !SETTLED_DELEGATION.has(delegation.state)) continue;
    settled.push({
      state: delegation.state as Settled,
      at: delegation.settledAt ?? delegation.startedAt ?? delegation.createdAt,
    });
  }
  for (const entry of data.tasks) {
    if (entry.botId !== botId || !SETTLED_TASK.has(entry.task.state)) continue;
    settled.push({ state: entry.task.state as Settled, at: entry.task.updatedAt });
  }
  let last: (typeof settled)[number] | null = null;
  for (const item of settled) {
    if (last === null || timeOf(item.at) > timeOf(last.at)) last = item;
  }
  if (last === null || last.state === "cancelled") return null;
  return { kind: last.state === "completed" ? "good" : "bad", at: last.at };
}

/**
 * The corner badge a face shows: only while the bot rests (no ring), and only until the user
 * opened its chat after the work settled (`seenAt`, the newest outcome time they saw).
 */
export function botOutcomeBadge(
  status: Bot["status"] | undefined,
  outcome: BotOutcome | null,
  seenAt: string | undefined,
): BotOutcomeKind | null {
  if (status !== "idle" || outcome === null) return null;
  if (seenAt !== undefined && timeOf(seenAt) >= timeOf(outcome.at)) return null;
  return outcome.kind;
}
