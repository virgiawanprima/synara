import { ProjectId, ThreadId, type Bot } from "@synara/contracts";
import { describe, expect, it } from "vitest";

import { botEditorFormFromBot } from "./botEditor.logic";
import { botAutosave, botDetailsActions } from "./botDetails.logic";

function bot(overrides: Partial<Bot> = {}): Bot {
  return {
    id: ProjectId.makeUnsafe("bot-1"),
    kind: "bot",
    name: "Frontend",
    role: "Interfaces",
    mascot: { shape: "clover", color: "#2fb36b" },
    instructions: "Match the tokens.",
    scope: { projects: "all", paths: [] },
    modelSelection: { provider: "codex", model: "gpt-6-luna" },
    autonomy: "auto",
    pinnedSkills: [],
    pinned: false,
    threadId: ThreadId.makeUnsafe("thread-1"),
    status: "idle",
    revision: 4,
    createdAt: "2026-11-05T00:00:00.000Z",
    updatedAt: "2026-11-05T00:00:00.000Z",
    ...overrides,
  };
}

describe("botDetailsActions", () => {
  it("offers Stop while the bot works or waits", () => {
    expect(botDetailsActions(bot({ status: "working" }))).toEqual([
      "model",
      "approvals",
      "stop",
      "settings",
    ]);
    expect(botDetailsActions(bot({ status: "waiting", kind: "main" }))).toContain("stop");
  });

  it("offers Pin or Unpin at rest, and neither for SynBot", () => {
    expect(botDetailsActions(bot())).toContain("pin");
    expect(botDetailsActions(bot({ pinned: true }))).toContain("unpin");
    expect(botDetailsActions(bot({ kind: "main" }))).toEqual(["model", "approvals", "settings"]);
  });
});

describe("botAutosave", () => {
  it("sends only the edited field, with the latest revision", () => {
    const opened = bot();
    const seen = botEditorFormFromBot(opened);
    const result = botAutosave({
      form: { ...seen, instructions: "Use the kit." },
      seen,
      latest: opened,
    });
    expect(result.update).toEqual({
      id: opened.id,
      expectedRevision: 4,
      instructions: "Use the kit.",
    });
  });

  it("keeps a change made elsewhere to a field the user did not touch", () => {
    const opened = bot();
    const seen = botEditorFormFromBot(opened);
    const latest = bot({ revision: 5, pinned: true, autonomy: "ask" });
    const result = botAutosave({
      form: { ...seen, instructions: "Use the kit." },
      seen,
      latest,
    });
    expect(result.form.pinned).toBe(true);
    expect(result.form.autonomy).toBe("ask");
    expect(result.seen).toEqual(botEditorFormFromBot(latest));
    expect(result.update).toEqual({
      id: opened.id,
      expectedRevision: 5,
      instructions: "Use the kit.",
    });
  });

  it("sends nothing once the store already has the edit", () => {
    const latest = bot({ revision: 5, instructions: "Use the kit." });
    const seen = botEditorFormFromBot(bot());
    const result = botAutosave({
      form: { ...seen, instructions: "Use the kit." },
      seen,
      latest,
    });
    expect(result.update).toBeNull();
  });

  it("holds a form that cannot be saved and says why", () => {
    const opened = bot();
    const seen = botEditorFormFromBot(opened);
    const result = botAutosave({ form: { ...seen, name: "  " }, seen, latest: opened });
    expect(result.update).toBeNull();
    expect(result.issue).toBe("name-required");
  });
});
