// FILE: botEditorStore.ts
// Purpose: Opens and closes the bot editor from anywhere in the window (the SynBot page, the
//          panel, cards). `BotEditorHost` renders whatever this store points at, except a plain
//          New bot while SynBot's chat can take it (`chatHost`): that one is made in SynBot's
//          chat (`create.inChat`, NewBotInChat). Client state only, never persisted.
// Layer: UI state store
// Exports: useBotEditor, BotEditorTarget, opensNewBotInChat

import { ProjectId } from "@synara/contracts";
import { create } from "zustand";

/**
 * `create.template`: a template name ("Frontend"), "crew" for the three-bot crew, or null for
 * the template picker. `create.startAt`: "bot" when step one already picked this computer
 * (on another computer's page), so the New bot steps go on from the Bot step.
 * `create.inChat`: made in SynBot's chat (its card), not in the dialog. `edit.botId`: the bot
 * (its Hub project id).
 */
export type BotEditorTarget =
  | {
      readonly mode: "create";
      readonly template: string | null;
      readonly startAt?: "bot";
      readonly inChat?: true;
    }
  | { readonly mode: "edit"; readonly botId: ProjectId };

/**
 * A plain New bot (no template, not continuing on another computer's page) is made in SynBot's
 * chat while that chat can take it; everything else keeps the dialog.
 */
export function opensNewBotInChat(input: {
  readonly template?: string | null | undefined;
  readonly startAt?: string | undefined;
  readonly chatHost: boolean;
}): boolean {
  return input.chatHost && !input.template && !input.startAt;
}

interface BotEditorState {
  readonly open: boolean;
  /** Kept after `close()` so the sheet keeps its content while it animates out. */
  readonly target: BotEditorTarget | null;
  /** Bumped on every open: a fresh form per open. */
  readonly session: number;
  /** A save or remove is in flight: Escape and the backdrop do not close the sheet. */
  readonly busy: boolean;
  /** SynBot's page is open on this computer with SynBot's chat ready: a plain New bot goes
   * there (set by NewBotInChatRoute). */
  readonly chatHost: boolean;
  readonly openCreate: (options?: { readonly template?: string; readonly startAt?: "bot" }) => void;
  readonly openEdit: (botId: string) => void;
  readonly close: () => void;
  readonly setBusy: (busy: boolean) => void;
  readonly setChatHost: (chatHost: boolean) => void;
}

export const useBotEditor = create<BotEditorState>()((set) => ({
  open: false,
  target: null,
  session: 0,
  busy: false,
  chatHost: false,
  openCreate: (options) =>
    set((state) => ({
      open: true,
      target: {
        mode: "create",
        template: options?.template ?? null,
        ...(options?.startAt ? { startAt: options.startAt } : {}),
        ...(opensNewBotInChat({ ...options, chatHost: state.chatHost }) ? { inChat: true } : {}),
      },
      session: state.session + 1,
    })),
  openEdit: (botId) =>
    set((state) => ({
      open: true,
      target: { mode: "edit", botId: ProjectId.makeUnsafe(botId) },
      session: state.session + 1,
    })),
  close: () => set({ open: false }),
  setBusy: (busy) => set({ busy }),
  setChatHost: (chatHost) => set({ chatHost }),
}));
