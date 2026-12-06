import { ProjectId, ThreadId, type BotDelegation, type HubWorkItem } from "@synara/contracts";
import { describe, expect, it } from "vitest";

import { botOutcomeBadge, botRing, latestBotOutcome } from "./botOutcome.logic";
import { EMPTY_SYNBOT_DATA, type SynbotData } from "./synbotState.logic";

const QA = ProjectId.makeUnsafe("bot-qa");
const OTHER = ProjectId.makeUnsafe("bot-other");

const delegation = (overrides: Partial<BotDelegation>): BotDelegation =>
  ({
    id: "d1",
    fromBotId: ProjectId.makeUnsafe("bot-main"),
    fromThreadId: ThreadId.makeUnsafe("thread-main"),
    toBotId: QA,
    toThreadId: ThreadId.makeUnsafe("thread-qa"),
    brief: "Review the change",
    state: "completed",
    createdAt: "2026-12-01T10:00:00.000Z",
    startedAt: "2026-12-01T10:00:05.000Z",
    settledAt: "2026-12-01T10:05:00.000Z",
    ...overrides,
  }) as BotDelegation;

const task = (state: HubWorkItem["state"], updatedAt: string, botId = QA) => ({
  botId,
  task: { id: `w-${updatedAt}`, title: "Test", state, updatedAt } as HubWorkItem,
});

const data = (overrides: Partial<SynbotData>): SynbotData => ({
  ...EMPTY_SYNBOT_DATA,
  ...overrides,
});

describe("the ring around a bot's face", () => {
  it("is amber while it waits for the user, blue while it works, absent otherwise", () => {
    expect(botRing("waiting")).toBe("attention");
    expect(botRing("working")).toBe("active");
    expect(botRing("idle")).toBeNull();
    expect(botRing("paused")).toBeNull();
    expect(botRing(undefined)).toBeNull();
  });
});

describe("a bot's latest outcome", () => {
  it("has none before any work settled for that bot", () => {
    expect(latestBotOutcome(EMPTY_SYNBOT_DATA, QA)).toBeNull();
    const elsewhere = data({
      delegations: [delegation({ toBotId: OTHER })],
      tasks: [task("completed", "2026-12-01T11:00:00.000Z", OTHER)],
    });
    expect(latestBotOutcome(elsewhere, QA)).toBeNull();
  });

  it("ignores work still in progress", () => {
    const world = data({
      delegations: [delegation({ state: "working", settledAt: null })],
      tasks: [task("working", "2026-12-01T11:00:00.000Z"), task("idle", "2026-12-01T11:01:00Z")],
    });
    expect(latestBotOutcome(world, QA)).toBeNull();
  });

  it("reads a received hand-off: done or failed, at its settle time", () => {
    expect(latestBotOutcome(data({ delegations: [delegation({})] }), QA)).toEqual({
      kind: "good",
      at: "2026-12-01T10:05:00.000Z",
    });
    expect(
      latestBotOutcome(data({ delegations: [delegation({ state: "failed" })] }), QA)?.kind,
    ).toBe("bad");
  });

  it("does not count a hand-off the bot sent", () => {
    const sent = delegation({ fromBotId: QA, toBotId: OTHER, state: "failed" });
    expect(latestBotOutcome(data({ delegations: [sent] }), QA)).toBeNull();
  });

  it("takes whichever settled last between hand-offs and tasks", () => {
    const taskLater = data({
      delegations: [delegation({ state: "completed" })],
      tasks: [task("failed", "2026-12-01T10:30:00.000Z")],
    });
    expect(latestBotOutcome(taskLater, QA)).toEqual({
      kind: "bad",
      at: "2026-12-01T10:30:00.000Z",
    });
    const handOffLater = data({
      delegations: [delegation({ state: "completed", settledAt: "2026-12-01T11:00:00.000Z" })],
      tasks: [task("failed", "2026-12-01T10:30:00.000Z")],
    });
    expect(latestBotOutcome(handOffLater, QA)?.kind).toBe("good");
  });

  it("has no verdict when the newest settled work was stopped", () => {
    const stoppedAfter = data({
      delegations: [delegation({ state: "completed" })],
      tasks: [task("cancelled", "2026-12-01T10:30:00.000Z")],
    });
    expect(latestBotOutcome(stoppedAfter, QA)).toBeNull();
    const stoppedBefore = data({
      delegations: [delegation({ state: "failed" })],
      tasks: [task("cancelled", "2026-12-01T10:01:00.000Z")],
    });
    expect(latestBotOutcome(stoppedBefore, QA)?.kind).toBe("bad");
  });
});

describe("the outcome badge on a bot's face", () => {
  const done = { kind: "good", at: "2026-12-01T10:05:00.000Z" } as const;

  it("shows while the bot rests and the user has not opened its chat since", () => {
    expect(botOutcomeBadge("idle", done, undefined)).toBe("good");
    expect(botOutcomeBadge("idle", done, "2026-12-01T09:00:00.000Z")).toBe("good");
  });

  it("goes once the user saw that outcome", () => {
    expect(botOutcomeBadge("idle", done, done.at)).toBeNull();
    expect(botOutcomeBadge("idle", done, "2026-12-01T12:00:00.000Z")).toBeNull();
  });

  it("gives way to the ring while the bot works or waits, and shows nothing without work", () => {
    expect(botOutcomeBadge("working", done, undefined)).toBeNull();
    expect(botOutcomeBadge("waiting", done, undefined)).toBeNull();
    expect(botOutcomeBadge("paused", done, undefined)).toBeNull();
    expect(botOutcomeBadge("idle", null, undefined)).toBeNull();
  });
});
