// FILE: remoteBots.logic.ts
// Purpose: Where another computer's bot opens and which one its page shows: the controlling
//          window shows a connected computer's SynBot page at
//          `/remote?environment=<id>&path=/synbot?bot=<id>` (SynBot itself without `bot`).
// Layer: SynBot logic
// Exports: remoteSelection, remoteBotPath

import type { Bot } from "@synara/contracts";

import { synbotPageSearch } from "./synbotNotifications.logic";

/** Which remote bot the page shows: `/remote?environment=…&path=/synbot?bot=…`. */
export function remoteSelection(
  pathname: string,
  searchStr: string,
): { readonly environmentId: string; readonly botId: string | null } | null {
  if (pathname !== "/remote") return null;
  const params = new URLSearchParams(searchStr);
  const environmentId = params.get("environment");
  const path = params.get("path") ?? "";
  if (!environmentId || !path.startsWith("/synbot")) return null;
  const query = path.split("?")[1] ?? "";
  return { environmentId, botId: new URLSearchParams(query).get("bot") };
}

export function remoteBotPath(bot: Pick<Bot, "id" | "kind">): string {
  const search = synbotPageSearch(bot);
  return search.bot ? `/synbot?bot=${encodeURIComponent(search.bot)}` : "/synbot";
}
