// FILE: BatonCard.tsx
// Purpose: A hand-off as the receiving bot sees it, the brief another bot sent: an app card like
//          a rich link in iMessage. A grey caption strip on top ("Brief from SynBot", and when the
//          chain started from the user, "13:34 · from your request in SynBot"), the brief, then
//          the foot: while its Start card is open, the engine it will work on with Not now and
//          Start (A / B answer them while the card has focus); otherwise "Open SynBot ›". The
//          asking bot's face sits beside it like a message group's (MessageList). Also where a
//          hand-off stands for a card without its live delegation (useBatonState, shared with
//          the plan card).
// Layer: SynBot thread UI
// Exports: BatonCard, BatonStart, useBatonState

import { type BotCard, type BotDelegation, type ProjectId, type ThreadId } from "@synara/contracts";
import { useState } from "react";

import { useAppSettings } from "~/appSettings";
import { useNowMs } from "~/hooks/useNowMs";
import { useTranslation } from "~/i18n";
import { batonState, withinBatonGrace, type BatonState } from "~/synbot/botThread.logic";
import { botById, delegationById } from "~/synbot/synbotState.logic";
import { useSynbotStore } from "~/synbot/synbotStore";
import { formatShortTimestamp } from "~/timestampFormat";
import type { WorkLogSynbotNotice } from "~/workLog";

import { CapsuleButton } from "../kit/controls";
import { Icon } from "../kit/Icon";
import { useOpenBot } from "../synbotNav";
import { ModelChip } from "./CardParts";
import { letterKeyHandler } from "./cardKeys";
import { InlineText } from "./ChoiceParts";
import { useCardAnswer } from "./useCardAnswer";

/** The delegation's start card, answered from the brief card in the receiving bot's thread. */
export interface BatonStart {
  readonly card: BotCard;
  readonly threadId: ThreadId | null;
  readonly resolution: WorkLogSynbotNotice["resolution"];
}

/** How often a card without its delegation checks whether its grace has run out. */
const GRACE_TICK_MS = 15_000;

/**
 * Where a hand-off stands on a card: the live delegation's state, else (batonState) waiting
 * while its Start card is open, sent for a few seconds after sending, then settled. Only a
 * hand-off sent moments ago and not yet in the snapshot needs the clock; an old one settles at
 * once and never ticks.
 */
export function useBatonState(input: {
  readonly delegation: BotDelegation | null;
  readonly createdAt: string | null;
  readonly startOpen: boolean;
  readonly startAnswered: boolean;
}): BatonState {
  const snapshotReady = useSynbotStore((store) => store.status === "ready");
  const [mountedAt] = useState(Date.now);
  const now = useNowMs(
    input.delegation === null && withinBatonGrace(input.createdAt, mountedAt),
    GRACE_TICK_MS,
  );
  return batonState({
    live: input.delegation?.state ?? null,
    startOpen: input.startOpen,
    startAnswered: input.startAnswered,
    snapshotReady,
    createdAt: input.createdAt,
    nowMs: now,
  });
}

export function BatonCard({
  delegationId,
  fromBotId,
  toBotId,
  brief,
  createdAt,
  start,
}: {
  readonly delegationId: string;
  readonly fromBotId?: ProjectId | null;
  readonly toBotId?: ProjectId | null;
  /** What was asked; null when no brief is known (the internal prompt never shows). */
  readonly brief: string | null;
  /** When the hand-off was sent, for a delegation the snapshot no longer has. */
  readonly createdAt?: string | null;
  readonly start?: BatonStart | null;
}) {
  const { t } = useTranslation();
  const { settings } = useAppSettings();
  const openBot = useOpenBot();
  const data = useSynbotStore((store) => store.data);
  const delegation = delegationById(data, delegationId);
  const from = botById(data, fromBotId ?? delegation?.fromBotId ?? null);
  const to = botById(data, toBotId ?? delegation?.toBotId ?? null);
  const startOpen = start != null && !start.resolution;
  const { pending, answered, answer } = useCardAnswer(
    startOpen ? start.card : null,
    start?.threadId ?? null,
  );
  // "From your request in SynBot": the bot the user wrote to, where the chain began.
  const root = delegation?.humanRooted
    ? (delegationById(data, delegation.rootId) ?? delegation)
    : null;
  const requestBot = root ? botById(data, root.fromBotId) : null;
  const sentAt = delegation?.createdAt ?? createdAt ?? null;
  const time = sentAt ? formatShortTimestamp(sentAt, settings.timestampFormat) : null;
  const fromName = from?.name ?? t("synbot:removedBot");
  const sub =
    requestBot && time
      ? t("synbot:brief_fromRequest", { time, name: requestBot.name })
      : (time ?? null);
  // The Start card's answers: Not now first, Start (primary) last on the right; A / B too.
  const options = startOpen
    ? start.card.options.toSorted(
        (left, right) => Number(left.tone === "primary") - Number(right.tone === "primary"),
      )
    : [];
  const answerable = startOpen && pending === null && !answered;
  const onKeyDown = letterKeyHandler(answerable ? options.length : 0, (index) => {
    const option = options[index];
    if (option) answer(option.id, option.label);
  });
  const engine = to ? (to.taskModelSelection ?? to.modelSelection) : null;
  const chosen = answered ?? start?.resolution ?? null;
  return (
    <article className="baton brief-card" onKeyDown={answerable ? onKeyDown : undefined}>
      <div className="brief-card__caption">
        <span className="brief-card__title">{t("synbot:brief_from", { name: fromName })}</span>
        {sub ? <span className="brief-card__sub">{sub}</span> : null}
      </div>
      {brief ? (
        <p className="brief-card__brief">
          <InlineText text={brief} />
        </p>
      ) : null}
      {startOpen && !answered ? (
        <div className="brief-card__foot brief-card__foot--answers">
          {engine ? <ModelChip selection={engine} /> : null}
          <div className="baton__actions" role="group" aria-label={t("synbot:answers")}>
            {options.map((option) => (
              <CapsuleButton
                key={option.id}
                kind={option.tone === "primary" ? "primary" : "normal"}
                compact
                disabled={pending !== null}
                onClick={() => answer(option.id, option.label)}
              >
                {option.label}
              </CapsuleButton>
            ))}
          </div>
        </div>
      ) : from || chosen ? (
        <button
          type="button"
          className="brief-card__foot brief-card__open"
          disabled={!from}
          onClick={from ? () => openBot(from) : undefined}
        >
          {chosen ? (
            <span className="brief-card__answered">
              <Icon name="check" size="xs" />
              {chosen.label}
            </span>
          ) : null}
          {from ? (
            <span className="brief-card__go">
              {t("synbot:openBot", { name: from.name })}
              <span aria-hidden>›</span>
            </span>
          ) : null}
        </button>
      ) : null}
    </article>
  );
}
