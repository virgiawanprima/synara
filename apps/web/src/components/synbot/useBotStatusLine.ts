// FILE: useBotStatusLine.ts
// Purpose: The one status line under a bot's name (HoloBot's row): what waits on the user,
//          what it is doing while it works (the step its newest running task is on, else how
//          many tasks run), paused, or the bot's role when it is idle.
// Layer: SynBot UI hook
// Exports: useBotStatusLine

import type { Bot, HubWorkItem } from "@synara/contracts";
import { useCallback } from "react";

import { useTranslation } from "~/i18n";

const ACTIVE_STATES = new Set(["queued", "starting", "working"]);

export function useBotStatusLine() {
  const { t } = useTranslation();
  return useCallback(
    (bot: Bot, tasks: readonly HubWorkItem[]): string => {
      if (bot.status === "paused") return t("synbot:status_paused");
      if (bot.status === "waiting") return t("synbot:status_waiting");
      const active = tasks.filter((task) => ACTIVE_STATES.has(task.state));
      const running = active.length;
      if (bot.status === "working") {
        // `tasks` come newest first: the step the newest running task is on.
        const step = active
          .map((task) => task.progress?.steps.find((entry) => entry.status === "inProgress"))
          .find((entry) => entry !== undefined);
        if (step) return step.text;
        return running > 0
          ? t("synbot:status_workingTasks", { count: running })
          : t("synbot:status_working");
      }
      return bot.role || t("synbot:status_idle");
    },
    [t],
  );
}
