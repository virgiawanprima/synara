// FILE: PlanCard.tsx
// Purpose: The asking bot's side of its hand-offs. The plan card: one card for the hand-offs of
//          one request, a line per bot (its face, its name, the brief's first line while it runs
//          or its result once over, and where it stands: "Working · 40s" in blue, "Waiting for
//          you ›" in amber, "✓ Done" in green, "Failed" in red, "Stopped" quiet), each line
//          opening that bot, a small Stop on a running line under the pointer or focus; then a
//          grey strip with a thin progress bar, "1 of 3 done · 1m 10s" and a hint. The presence
//          line: at the end of the asking bot's chat, while bots work on its hand-offs, "Docs
//          index is working · 40s" (or "A and B are working") with their faces, and what one bot
//          is doing when its task says, shimmering.
// Layer: SynBot thread UI
// Exports: PlanCard, PresenceLine

import {
  BOT_DELEGATION_TERMINAL_STATES,
  BotDelegationNotice,
  type Bot,
  type BotDelegation,
  type ThreadId,
} from "@synara/contracts";
import { Option, Schema } from "effect";
import { type CSSProperties, Fragment, useMemo } from "react";

import { useTranslation } from "~/i18n";
import { readNativeApi } from "~/nativeApi";
import { formatClockElapsed } from "~/session-logic";
import {
  delegationStep,
  firstLine,
  noticeDelegationId,
  planProgress,
  planSpan,
  presenceParts,
  runningOutgoing,
  delegationShownState,
  type BatonState,
  type PlanItem,
} from "~/synbot/botThread.logic";
import { botById, delegationById } from "~/synbot/synbotState.logic";
import { useSynbotStore } from "~/synbot/synbotStore";

import { LiveElapsedTimer } from "../../chat/LiveElapsedTimer";
import { BotFace, delegationMood } from "../BotFace";
import { IconButton } from "../kit/controls";
import { Icon } from "../kit/Icon";
import { useOpenBot } from "../synbotNav";
import { useBatonState } from "./BatonCard";
import { delegationStateKey, delegationTone } from "./stateWords";
import { useStopAction } from "./useStopAction";

const decodeDelegationNotice = Schema.decodeUnknownOption(BotDelegationNotice);

/** A bot's name in its own color, mixed with the text so it reads in both themes. */
function tintStyle(bot: Bot | null): CSSProperties | undefined {
  return bot ? ({ ["--name-tint" as string]: bot.mascot.color } as CSSProperties) : undefined;
}

/** Where a line's hand-off stands, in words and tone; nothing once it is over but unknown. */
function StateWord({
  state,
  since,
}: {
  readonly state: BatonState;
  readonly since: string | null;
}) {
  const { t } = useTranslation();
  if (state === "settled") return null;
  const tone = delegationTone(state);
  const word = t(delegationStateKey(state));
  return (
    <span className={`plan-row__state plan-row__state--${tone}`}>
      {state === "completed" ? <Icon name="check" size="xs" /> : null}
      {word}
      {(state === "sent" || state === "working") && since ? (
        <>
          {" · "}
          <LiveElapsedTimer startedAt={since} />
        </>
      ) : null}
      {tone === "attention" ? <span aria-hidden> ›</span> : null}
    </span>
  );
}

/** One bot's line in the plan: it opens that bot; Stop shows on it while it runs. */
function PlanRow({ item }: { readonly item: PlanItem }) {
  const { t } = useTranslation();
  const openBot = useOpenBot();
  const decoded = useMemo(() => decodeDelegationNotice(item.notice.payload), [item.notice]);
  const notice = Option.isSome(decoded) ? decoded.value : null;
  const delegationId = notice?.delegationId ?? noticeDelegationId(item.notice);
  const delegation = useSynbotStore((store) =>
    delegationId ? delegationById(store.data, delegationId) : null,
  );
  const to = useSynbotStore((store) =>
    botById(store.data, notice?.toBotId ?? delegation?.toBotId ?? null),
  );
  const { stopping, stop: runStop } = useStopAction();
  const state = useBatonState({
    delegation,
    createdAt: notice?.createdAt ?? null,
    startOpen: false,
    startAnswered: false,
  });
  const over = state === "settled" || BOT_DELEGATION_TERMINAL_STATES.has(state);
  // A bot that waits on an approval in its own chat reads "Waiting for you ›", not Working.
  const shown = delegationShownState(state, to?.status);
  const brief = delegation?.brief ?? notice?.brief ?? "";
  const result = over ? (delegation?.resultSummary ?? null) : null;
  const sub = firstLine(result ?? brief);
  const stoppable = delegation !== null && !over && delegationId !== null;
  const stop = () =>
    runStop(() =>
      delegationId ? readNativeApi()?.bots.cancelDelegation({ delegationId }) : undefined,
    );
  return (
    <li className="plan-row" data-state={shown} data-stoppable={stoppable || undefined}>
      <button
        type="button"
        className="plan-row__open"
        disabled={!to}
        title={to ? t("synbot:openBot", { name: to.name }) : undefined}
        onClick={to ? () => openBot(to) : undefined}
      >
        <BotFace
          bot={to}
          size={24}
          mood={over || shown === "settled" ? "idle" : delegationMood(shown)}
          still={over}
        />
        <span className="plan-row__text">
          <span className="plan-row__name">{to?.name ?? t("synbot:removedBot")}</span>
          {sub ? <span className="plan-row__sub">{sub}</span> : null}
        </span>
        <StateWord state={shown} since={delegation?.startedAt ?? delegation?.createdAt ?? null} />
      </button>
      {stoppable ? (
        <IconButton
          icon="stop"
          kind="ghost"
          className="plan-row__stop"
          label={t("synbot:stop")}
          disabled={stopping}
          onClick={stop}
        />
      ) : null}
    </li>
  );
}

/** The hand-offs of one request: a line per bot, then how far the plan is and how long. */
export function PlanCard({ items }: { readonly items: readonly PlanItem[] }) {
  const { t } = useTranslation();
  const data = useSynbotStore((store) => store.data);
  const live = items.flatMap((item): BotDelegation[] => {
    const id = noticeDelegationId(item.notice);
    const delegation = id ? delegationById(data, id) : null;
    return delegation ? [delegation] : [];
  });
  // Without the live hand-offs (they left the snapshot) the strip has nothing true to say.
  const known = live.length === items.length;
  const { done, total } = planProgress(live.map((delegation) => delegation.state));
  const span = planSpan(live);
  const elapsed =
    span.start === null ? null : span.end === null ? (
      <LiveElapsedTimer startedAt={span.start} />
    ) : (
      formatClockElapsed(span.start, span.end)
    );
  return (
    <article className="baton plan-card">
      <ol className="plan-card__rows">
        {items.map((item) => (
          <PlanRow key={item.entryId} item={item} />
        ))}
      </ol>
      {known && total > 0 ? (
        <div className="plan-card__foot">
          <span
            className="plan-card__bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            aria-label={t("synbot:plan_progress", { done, total })}
          >
            <span
              className="plan-card__fill"
              style={{ width: `${Math.round((done / total) * 100)}%` }}
            />
          </span>
          <span className="plan-card__progress">
            {t("synbot:plan_progress", { done, total })}
            {elapsed ? <> · {elapsed}</> : null}
          </span>
          <span className="plan-card__hint">
            {done < total && data.settings.recapMode === "request"
              ? t("synbot:plan_hintOpen")
              : t("synbot:plan_hintDone")}
          </span>
        </div>
      ) : null}
    </article>
  );
}

/**
 * At the end of the asking bot's chat while bots work on its hand-offs: their faces, their
 * names in their colors, "is working · 40s" (one) or "are working", and for one bot the step
 * its task is on. Nothing while none works.
 */
export function PresenceLine({ threadId }: { readonly threadId: ThreadId }) {
  const { t } = useTranslation();
  const data = useSynbotStore((store) => store.data);
  const running = useMemo(
    // A bot waiting on the user is not "working": its line in the plan says it waits.
    () =>
      runningOutgoing(data.delegations, threadId).filter(
        (delegation) => botById(data, delegation.toBotId)?.status !== "waiting",
      ),
    [data, threadId],
  );
  if (running.length === 0) return null;
  const { shown, more } = presenceParts(running);
  const one = running.length === 1 ? running[0]! : null;
  const step = one
    ? delegationStep(
        one,
        data.tasks.map((entry) => entry.task),
      )
    : null;
  return (
    <div className="presence">
      <p className="presence__line">
        <span className="presence__faces" aria-hidden>
          {shown.map((delegation) => (
            <BotFace
              key={delegation.id}
              bot={botById(data, delegation.toBotId)}
              size={16}
              mood="working"
            />
          ))}
        </span>
        <span className="presence__text">
          {shown.map((delegation, index) => {
            const bot = botById(data, delegation.toBotId);
            return (
              <Fragment key={delegation.id}>
                {index > 0 ? ` ${t("synbot:presence_and")} ` : null}
                <span className="presence__name" style={tintStyle(bot)}>
                  {bot?.name ?? t("synbot:removedBot")}
                </span>
              </Fragment>
            );
          })}
          {more > 0
            ? ` ${t("synbot:presence_and")} ${t("synbot:presence_more", { count: more })}`
            : null}{" "}
          {running.length === 1 ? t("synbot:presence_isWorking") : t("synbot:presence_areWorking")}
          {one ? (
            <>
              {" · "}
              <LiveElapsedTimer startedAt={one.startedAt ?? one.createdAt} />
            </>
          ) : null}
        </span>
      </p>
      {step ? <p className="presence__step">{step}</p> : null}
    </div>
  );
}
