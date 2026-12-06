// FILE: SynbotCards.tsx
// Purpose: SynBot's cards in a bot's thread: choice cards (suggestions, proposals, Start / Not
//          now, git init) answered through bots.cardAction, folding to one check line once
//          answered ("Created Docs index ›" when the answer made a bot); a hand-off as the plan
//          card in the asking bot's thread (PlanCard, a line per bot) and the brief card in the
//          receiving bot's (BatonCard); the report that stands in for the requester's wake-up
//          message, as one result card per hand-off ("Frontend finished", its result, "✓ Done"
//          and Open chat); and the quiet "From <bot>" line in a chat a bot wrote to. The same
//          cards render in Synara's transcript when a bot thread opens there (SynbotNoticeRow).
//          A choice card's letters answer it while it has focus.
// Layer: SynBot thread UI
// Exports: SynbotCard, MessageFromRow, delegationStartCard, isLineCard

import {
  BotCard,
  BotControlNotice,
  BotReportNotice,
  type BotDelegationState,
  type ProjectId,
  type ThreadId,
} from "@synara/contracts";
import { Option, Schema } from "effect";
import type { ReactNode } from "react";

import { useTranslation } from "~/i18n";
import { createdBotOf } from "~/synbot/botThread.logic";
import { botById, delegationById } from "~/synbot/synbotState.logic";
import { useSynbotStore } from "~/synbot/synbotStore";
import type { WorkLogSynbotNotice } from "~/workLog";

import { BotFace } from "../BotFace";
import { IconButton } from "../kit/controls";
import { Icon } from "../kit/Icon";
import { useOpenBot } from "../synbotNav";
import { BatonCard, type BatonStart } from "./BatonCard";
import { LETTERS, letterKeyHandler } from "./cardKeys";
import { ChoiceRows, InlineText, Pair, type ChoiceRow } from "./ChoiceParts";
import { PlanCard } from "./PlanCard";
import { delegationStateKey, delegationTone, resultHeadKey } from "./stateWords";
import { useCardAnswer } from "./useCardAnswer";

const decodeCard = Schema.decodeUnknownOption(BotCard);
const decodeReportNotice = Schema.decodeUnknownOption(BotReportNotice);
const decodeControlNotice = Schema.decodeUnknownOption(BotControlNotice);

// ── Choice cards ─────────────────────────────────────────────────────

function BotChoiceCard({
  card,
  threadId,
  resolution,
}: {
  readonly card: BotCard;
  readonly threadId: ThreadId | null;
  readonly resolution: WorkLogSynbotNotice["resolution"];
}) {
  const { t } = useTranslation();
  const { pending, answered, answer } = useCardAnswer(card, threadId);
  const chosen = resolution ?? answered;
  const openBot = useOpenBot();
  // The bot this answer made, when the card can tell which one it is.
  const created = useSynbotStore((store) =>
    chosen ? createdBotOf(card, chosen.optionId, store.data.bots) : null,
  );
  const open = chosen === null && threadId !== null;
  const close = card.options.find((option) => option.tone === "dismiss");
  const choices = card.options.filter((option) => option.tone !== "dismiss");
  const rows: ChoiceRow[] = (open ? choices : card.options)
    .filter((option) => open || option.id === chosen?.optionId)
    .map((option) => {
      // Answered, the pick keeps the letter it had (a dismiss had none: a check).
      const place = choices.indexOf(option);
      return {
        id: option.id,
        label: option.label,
        danger: option.tone === "danger",
        primary: option.tone === "primary",
        picked: option.id === chosen?.optionId,
        letter: place >= 0 ? (LETTERS[place] ?? null) : null,
      };
    });
  const pick = (row: ChoiceRow) => answer(row.id, row.label);
  // Two answers and no ×: two small buttons under the question (HoloBot's pair).
  const pair = open && !close && choices.length === 2;
  const onKeyDown = letterKeyHandler(open && pending === null ? rows.length : 0, (index) => {
    const row = rows[index];
    if (row) pick(row);
  });
  return (
    <div
      className={open ? (pair ? "choice choice--pair" : "choice") : "choice choice--done"}
      onKeyDown={open ? onKeyDown : undefined}
    >
      <div className="choice__head">
        <p className="choice__title">
          <InlineText text={card.title} />
        </p>
        {close && open ? (
          <IconButton
            icon="close"
            kind="ghost"
            className="choice__close"
            label={close.label}
            disabled={pending !== null}
            onClick={() => answer(close.id, close.label)}
          />
        ) : null}
      </div>
      {card.body ? (
        <p className="choice__body">
          <InlineText text={card.body} />
        </p>
      ) : null}
      {pair ? (
        <Pair buttons={rows} disabled={pending !== null} onPick={pick} />
      ) : chosen !== null ? (
        // Answered: one quiet confirmation line reads as done. Rendering the pick as a
        // disabled button instead looked exactly like the unanswered card, so a created
        // bot left the user guessing whether anything had happened.
        created ? (
          <button
            type="button"
            className="choice__chosen choice__created"
            onClick={() => openBot(created)}
          >
            <BotFace bot={created} size={20} mood="idle" still />
            <span className="choice__created-name">
              {t("synbot:createdBot", { name: created.name })}
            </span>
            <span aria-hidden>›</span>
          </button>
        ) : (
          <p className="choice__chosen">
            <Icon name="check" size="sm" />
            {chosen.label}
          </p>
        )
      ) : rows.length > 0 ? (
        <ChoiceRows rows={rows} open={open} disabled={pending !== null} onPick={pick} />
      ) : null}
    </div>
  );
}

// ── Delegations ──────────────────────────────────────────────────────

/**
 * In the target's thread (and in Synara's transcript): the hand-off another bot sent, as its
 * brief card. `start` is the delegation's start card when the thread shows it here instead.
 */
export function MessageFromRow({
  delegationId,
  brief,
  createdAt,
  start,
  face,
}: {
  readonly delegationId: string;
  readonly brief: string | null;
  readonly createdAt?: string | null;
  readonly start?: BatonStart | null;
  /** The asking bot's face beside the card, in a bot's own thread. */
  readonly face?: ReactNode;
}) {
  return (
    <div className="row row--group row--bot">
      {face}
      <BatonCard
        delegationId={delegationId}
        brief={brief}
        createdAt={createdAt ?? null}
        start={start ?? null}
      />
    </div>
  );
}

/** A delegation's start card on its own (no hand-off message yet): the hand-off's brief card,
 * its brief from the live delegation (the card's own text once the delegation is gone). */
function StartBaton({
  card,
  delegationId,
  threadId,
  resolution,
}: {
  readonly card: BotCard;
  readonly delegationId: string;
  readonly threadId: ThreadId | null;
  readonly resolution: WorkLogSynbotNotice["resolution"];
}) {
  const brief = useSynbotStore(
    (store) => delegationById(store.data, delegationId)?.brief ?? card.body ?? card.title,
  );
  return (
    <BatonCard
      delegationId={delegationId}
      toBotId={card.botId}
      brief={brief}
      createdAt={card.createdAt}
      start={{ card, threadId, resolution }}
    />
  );
}

/** A `synbot.card` that is a delegation's Start / Not now, with the delegation it belongs to. */
export function delegationStartCard(notice: WorkLogSynbotNotice): BotCard | null {
  if (notice.kind !== "synbot.card") return null;
  const decoded = decodeCard(notice.payload);
  if (Option.isNone(decoded)) return null;
  const card = decoded.value;
  return card.kind === "delegation-start" && card.delegationId ? card : null;
}

// ── Reports ──────────────────────────────────────────────────────────

/** One hand-off in a report: who did it, how it ended and its result. */
interface ReportLine {
  readonly id: string;
  readonly toBotId: ProjectId;
  readonly state: BotDelegationState;
  readonly resultSummary: string | null;
}

/** One hand-off's result: "<Bot> finished" (failed, was stopped) with its face, the result,
 * then a grey strip with how it ended and Open chat. */
function ResultCard({ line }: { readonly line: ReportLine }) {
  const { t } = useTranslation();
  const openBot = useOpenBot();
  const bot = useSynbotStore((store) => botById(store.data, line.toBotId));
  const name = bot?.name ?? t("synbot:removedBot");
  const head = resultHeadKey(line.state);
  const tone = delegationTone(line.state);
  return (
    <div className="result-card" data-state={line.state}>
      <div className="result-card__body">
        <p className="result-card__head">
          <BotFace bot={bot} size={20} mood="idle" still />
          <span className="result-card__title">{head ? t(head, { name }) : name}</span>
        </p>
        {line.resultSummary ? (
          <p className="result-card__text">
            <InlineText text={line.resultSummary} />
          </p>
        ) : null}
      </div>
      <div className="result-card__foot">
        <span className={`result-card__outcome result-card__outcome--${tone}`}>
          {line.state === "completed" ? <Icon name="check" size="xs" /> : null}
          {t(delegationStateKey(line.state))}
        </span>
        {bot ? (
          <button type="button" className="result-card__open" onClick={() => openBot(bot)}>
            {t("synbot:result_openChat")}
            <span aria-hidden>›</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** The report that woke the requester: one result card per hand-off. Live delegations first;
 * the notice's own copy covers ones that left the snapshot. */
function ReportCard({ notice }: { readonly notice: BotReportNotice }) {
  const data = useSynbotStore((store) => store.data);
  const lines = notice.delegationIds.flatMap((id): ReportLine[] => {
    const live = delegationById(data, id);
    if (live) {
      return [{ id, toBotId: live.toBotId, state: live.state, resultSummary: live.resultSummary }];
    }
    const kept = notice.entries?.find((entry) => entry.delegationId === id);
    return kept
      ? [{ id, toBotId: kept.toBotId, state: kept.state, resultSummary: kept.resultSummary }]
      : [];
  });
  if (lines.length === 0) return null;
  return (
    <article className="report">
      {lines.map((line) => (
        <ResultCard key={line.id} line={line} />
      ))}
    </article>
  );
}

// ── Control lines ────────────────────────────────────────────────────

/** "From <bot>" or "Stopped by <bot>" in a chat a bot wrote to or stopped. */
export function ControlLine({ notice }: { readonly notice: BotControlNotice }) {
  const { t } = useTranslation();
  const bot = useSynbotStore((store) => botById(store.data, notice.botId));
  return (
    <p className="system-line">
      <BotFace bot={bot} size="card" still />
      <span className="system-line__text">
        {notice.action === "interrupt"
          ? t("synbot:controlInterrupted", { name: notice.botName })
          : t("synbot:controlMessage", { name: notice.botName })}
      </span>
    </p>
  );
}

/** One SynBot card for a `synbot.*` work-log entry (activity id in `entryId`). */
export function SynbotCard({
  entryId,
  notice,
  threadId,
}: {
  readonly entryId: string;
  readonly notice: WorkLogSynbotNotice;
  readonly threadId: ThreadId | null;
}) {
  switch (notice.kind) {
    case "synbot.delegation":
      // The target chat shows the delegation as its "Message from" row instead; here it is a
      // plan of one (a bot's own thread joins a request's hand-offs into one plan).
      return entryId.endsWith(":to") ? null : <PlanCard items={[{ entryId, notice }]} />;
    case "synbot.card": {
      const decoded = decodeCard(notice.payload);
      if (Option.isNone(decoded)) return null;
      const card = decoded.value;
      // A hand-off waiting for its Start reaches the receiving bot as this card alone: it is
      // drawn as that hand-off's baton, with Start / Not now on it.
      if (card.kind === "delegation-start" && card.delegationId) {
        return (
          <StartBaton
            card={card}
            delegationId={card.delegationId}
            threadId={threadId}
            resolution={notice.resolution}
          />
        );
      }
      return <BotChoiceCard card={card} threadId={threadId} resolution={notice.resolution} />;
    }
    case "synbot.report": {
      const decoded = decodeReportNotice(notice.payload);
      return Option.isSome(decoded) ? <ReportCard notice={decoded.value} /> : null;
    }
    case "synbot.control": {
      const decoded = decodeControlNotice(notice.payload);
      return Option.isSome(decoded) ? <ControlLine notice={decoded.value} /> : null;
    }
    default:
      return null;
  }
}

/** Card kinds that are a quiet line, not a card in the bot's column. */
export function isLineCard(notice: WorkLogSynbotNotice): boolean {
  return notice.kind === "synbot.control";
}
