// FILE: synbotNav.ts
// Purpose: Moving around the SynBot page: open a bot's thread (`?bot=`), open a task's thread
//          in the right pane (`?task=`, HoloBot's right-pane task thread), close it, and show or
//          hide a bot's details in place of its chat (`?info=1`).
// Layer: SynBot UI hooks
// Exports: useOpenBot, useOpenTask, useBotDetails, botDetailsSearch

import type { Bot, ThreadId } from "@synara/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { synbotPageSearch } from "~/synbot/synbotNotifications.logic";

import { useOptionalSidebar } from "../ui/sidebar";

/** Opens `bot`'s thread (SynBot's is the page without `?bot`). */
export function useOpenBot() {
  const navigate = useNavigate();
  const setOpenMobile = useOptionalSidebar()?.setOpenMobile;
  return useCallback(
    (bot: Pick<Bot, "id" | "kind">) => {
      setOpenMobile?.(false);
      void navigate({ to: "/synbot", search: synbotPageSearch(bot) });
    },
    [navigate, setOpenMobile],
  );
}

/** The SynBot page's search for `bot`'s details (its chat with `?info=1`). */
export function botDetailsSearch(bot: Pick<Bot, "id" | "kind">): {
  readonly bot?: string;
  readonly info: 1;
} {
  return { ...synbotPageSearch(bot), info: 1 };
}

/**
 * Shows `bot`'s details in place of its chat (`open`), or goes back to the chat. Showing them
 * for the bot already on screen keeps its open task; another bot's details open on their own.
 */
export function useBotDetails() {
  const navigate = useNavigate();
  const setOpenMobile = useOptionalSidebar()?.setOpenMobile;
  return useCallback(
    (bot: Pick<Bot, "id" | "kind">, open: boolean) => {
      setOpenMobile?.(false);
      const page = synbotPageSearch(bot);
      void navigate({
        to: "/synbot",
        search: (previous: { readonly bot?: string; readonly task?: string }) => ({
          ...page,
          ...(previous.task && previous.bot === page.bot ? { task: previous.task } : {}),
          ...(open ? { info: 1 as const } : {}),
        }),
      });
    },
    [navigate, setOpenMobile],
  );
}

/** Opens a task's own thread in the right pane, or closes it (null). */
export function useOpenTask() {
  const navigate = useNavigate();
  return useCallback(
    (threadId: ThreadId | null) =>
      void navigate({
        to: "/synbot",
        search: (previous: { readonly bot?: string; readonly task?: string }) => ({
          ...(previous.bot ? { bot: previous.bot } : {}),
          ...(threadId ? { task: threadId } : {}),
        }),
      }),
    [navigate],
  );
}
