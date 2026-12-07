// FILE: Typing.tsx
// Purpose: The typing row while a bot answers (HoloBot's thread/Typing.tsx): a bubble of three
//          dots and, under it, what the bot is doing in the words and icon of Synara's own tool
//          rows. In the bot's thread (MessageList), in a hand-off's exchange (HandoffLine), and
//          in the Inbox chat for a chat still working (its own face and words).
// Layer: SynBot thread UI
// Exports: Typing

import type { Bot } from "@synara/contracts";
import type { ReactNode } from "react";

import { useTranslation } from "~/i18n";
import type { WorkLogEntry } from "~/workLog";

import { BotFace } from "../BotFace";
import {
  renderWorkEntryIcon,
  renderWorkEntrySentence,
  workEntryDisplayParts,
  workEntryLeftIcon,
} from "../../chat/TimelineWorkEntryRow";

/** While the bot answers: a bubble of three dots and, under it, what it is doing, in the words
 * and icon of Synara's own tool rows ("Thinking", with its face, until the first step). Without a
 * bot, `face` and `label` say who is working and what (the Inbox chat's running chats). */
export function Typing({
  bot,
  step,
  face,
  label,
}: {
  readonly bot?: Bot | undefined;
  readonly step: WorkLogEntry | null;
  readonly face?: ReactNode;
  readonly label?: ReactNode;
}) {
  const { t } = useTranslation();
  const parts = step ? workEntryDisplayParts(step) : null;
  const doing = parts?.displayText ?? (typeof label === "string" ? label : t("synbot:thinking"));
  return (
    <div className="row row--group row--bot typing" role="status" aria-label={doing}>
      <div className="typing__body">
        <div className="typing__bubble" aria-hidden>
          <span className="typing__dot" />
          <span className="typing__dot" />
          <span className="typing__dot" />
        </div>
        <p className="typing__step">
          {step
            ? renderWorkEntryIcon(workEntryLeftIcon(step), "typing__icon")
            : (face ?? <BotFace bot={bot} size={14} mood="working" />)}
          <span className="typing__doing">
            {parts ? renderWorkEntrySentence(parts) : (label ?? doing)}
          </span>
        </p>
      </div>
    </div>
  );
}
