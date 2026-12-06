// FILE: botCreate.ts
// Purpose: The one way a single new bot is made, shared by New bot's steps (NewBotDialog) and
//          the card SynBot shows in its own chat (NewBotInChat): `bots.create` with a request id
//          per submit (a retry of the same payload reuses the failed attempt's id), then the bot
//          goes into SynBot's store so the list shows it at once.
// Layer: SynBot editor I/O
// Exports: FailedBotCreate, BotCreateResult, submitBotCreate

import type { Bot } from "@synara/contracts";
import { describeErrorMessage } from "@synara/shared/errorMessages";

import { resolveSaveAttemptRequestId } from "~/components/chat/group/groupSettingsDialog.logic";
import { readNativeApi } from "~/nativeApi";
import { useSynbotStore } from "~/synbot/synbotStore";

import { botCreateInput, type BotEditorForm } from "./botEditor.logic";

/** The last failed create: a retry of the same form reuses its request id. */
export interface FailedBotCreate {
  readonly requestId: string;
  readonly fingerprint: string;
}

export type BotCreateResult =
  | { readonly ok: true; readonly bot: Bot }
  | { readonly ok: false; readonly error: string; readonly failed: FailedBotCreate | null };

export async function submitBotCreate(input: {
  readonly form: BotEditorForm;
  readonly failed: FailedBotCreate | null;
  /** The message when this window has no native API (SynBot cannot be reached). */
  readonly unavailableMessage: string;
}): Promise<BotCreateResult> {
  const api = readNativeApi();
  if (!api) return { ok: false, error: input.unavailableMessage, failed: input.failed };
  const fingerprint = JSON.stringify(input.form);
  const requestId = resolveSaveAttemptRequestId({ failed: input.failed, fingerprint });
  try {
    const bot = await api.bots.create(botCreateInput(input.form, requestId));
    useSynbotStore.getState().applyEvent({ type: "bot-upserted", bot });
    return { ok: true, bot };
  } catch (cause) {
    return {
      ok: false,
      error: describeErrorMessage(cause, String(cause)),
      failed: { requestId, fingerprint },
    };
  }
}
