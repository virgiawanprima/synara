// FILE: botDetails.logic.ts
// Purpose: Pure rules of a bot's details (the pane that replaces its chat): which action tiles
//          it shows, and what one autosave sends. Edits save on their own: each save diffs the
//          form against the bot as the store has it now (its latest revision), after folding in
//          any change made elsewhere to a field the user has not touched.
// Layer: Web domain logic (no React, no I/O)
// Exports: BotDetailsAction, botDetailsActions, botAutosave

import type { Bot, BotsUpdateInput } from "@synara/contracts";

import {
  botEditorFormFromBot,
  botEditorIssue,
  botUpdateInput,
  rebaseBotEditorForm,
  type BotEditorForm,
  type BotEditorIssue,
} from "./botEditor.logic";

export type BotDetailsAction = "model" | "approvals" | "stop" | "pin" | "unpin" | "settings";

/**
 * The tiles under the bot's name, in order: its model, its approvals (what it does with new
 * work), Stop while it works or waits (otherwise Pin or Unpin; SynBot cannot be pinned), then
 * SynBot settings.
 */
export function botDetailsActions(
  bot: Pick<Bot, "kind" | "status" | "pinned">,
): readonly BotDetailsAction[] {
  const busy = bot.status === "working" || bot.status === "waiting";
  const third: BotDetailsAction | null = busy
    ? "stop"
    : bot.kind === "main"
      ? null
      : bot.pinned
        ? "unpin"
        : "pin";
  return ["model", "approvals", ...(third ? [third] : []), "settings"];
}

/**
 * One autosave step. `seen` is the bot's form as last folded into `form`; `latest` is the bot as
 * the store has it now. Fields the user did not touch take `latest`'s values, so a save never
 * reverts a change made elsewhere. Returns the merged form, the new `seen`, and the update to
 * send (null when nothing changed or the form cannot be saved, `issue` saying why).
 */
export function botAutosave(input: {
  readonly form: BotEditorForm;
  readonly seen: BotEditorForm;
  readonly latest: Bot;
}): {
  readonly form: BotEditorForm;
  readonly seen: BotEditorForm;
  readonly update: BotsUpdateInput | null;
  readonly issue: BotEditorIssue | null;
} {
  const seen = botEditorFormFromBot(input.latest);
  const form = rebaseBotEditorForm(input.form, input.seen, seen);
  const issue = botEditorIssue(form);
  return { form, seen, issue, update: issue ? null : botUpdateInput(input.latest, form) };
}
