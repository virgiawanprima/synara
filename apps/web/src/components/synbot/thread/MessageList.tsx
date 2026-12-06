// FILE: MessageList.tsx
// Purpose: The bot thread's rows in its transcript (HoloBot's thread/MessageList.tsx,
//          MessageRow.tsx and Typing.tsx), a chat like iMessage: date separators, the user's
//          ink bubble on the right with its images (they open in the chat's image viewer), the
//          bot's gray bubbles on the left with its face at the bottom of each run (Copy shows
//          on hover), SynBot cards, task cards, a request's hand-offs as one plan card, a
//          received hand-off as its brief card (its Start / Not now on it, the asking bot's face
//          beside it), worker notices as in Synara's own transcript, failed turns with
//          Continue; at the end "Waiting for you · approve below" while an approval waits
//          (ChatView docks it on the composer), the question card, the typing row (three dots,
//          what the bot is doing and for how long) while it answers, and the presence line while
//          other bots work on this bot's hand-offs. The thread's error shows under the top strip
//          (`bannerTarget`). Until the thread's history has loaded, an empty thread shows the
//          loading state, not the first-use intro. ChatView draws this in its transcript's
//          place, under Synara's own composer.
// Layer: SynBot thread UI
// Exports: MessageList

import type { Bot, TurnId } from "@synara/contracts";
import { memo, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { useAppSettings } from "~/appSettings";
import { useTranslation } from "~/i18n";
import { getAppTypographyScale } from "~/lib/appTypography";
import { runEnds, type BotThreadRow } from "~/synbot/botThread.logic";
import { useSynbotStore } from "~/synbot/synbotStore";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import type { ChatAttachment, ChatMessage } from "~/types";

import { BotFace } from "../BotFace";
import { NewBotInChat } from "../editor/NewBotInChat";
import { Text } from "../kit/controls";
import { useOpenTask } from "../synbotNav";
import { ChatText } from "./ChatText";
import { QuestionCard } from "./PendingCards";
import type { BatonStart } from "./BatonCard";
import { PlanCard, PresenceLine } from "./PlanCard";
import { MessageFromRow, SynbotCard, delegationStartCard, isLineCard } from "./SynbotCards";
import { TaskCard } from "./TaskCard";
import { Transcript, type TranscriptEdges } from "./Transcript";
import { useBotThread, type BotThread } from "./useBotThread";
import type { ChatTranscriptSlotInput } from "../../chat/chatTranscriptSlot";
import {
  buildExpandedImagePreview,
  type ExpandedImagePreview,
} from "../../chat/ExpandedImagePreview";
import { LiveElapsedTimer } from "../../chat/LiveElapsedTimer";
import { MessageCopyButton } from "../../chat/MessageCopyButton";
import { ThreadDetailHydrationState } from "../../chat/ThreadDetailHydrationState";
import { ThreadErrorBanner } from "../../chat/ThreadErrorBanner";
import { UsageLimitPauseDivider } from "../../chat/UsageLimitPauseDivider";
import { UserMessageCollapsibleText } from "../../chat/UserMessageCollapsibleText";
import { WorkerMonitorNoticePill } from "../../chat/WorkerMonitorNoticePill";

type ImageAttachment = Extract<ChatAttachment, { type: "image" }>;

function imagesOf(message: ChatMessage): readonly ImageAttachment[] {
  return (message.attachments ?? []).filter(
    (attachment): attachment is ImageAttachment =>
      attachment.type === "image" && Boolean(attachment.previewUrl),
  );
}

/** The user's words: the app's ink bubble; images above it, each opening the chat's image
 * viewer. */
function UserBubble({
  message,
  onExpandImage,
}: {
  readonly message: ChatMessage;
  readonly onExpandImage: (preview: ExpandedImagePreview) => void;
}) {
  const { t } = useTranslation();
  const { settings } = useAppSettings();
  const [expanded, setExpanded] = useState(false);
  const images = imagesOf(message);
  // thread.css sets the bubble's text at --hb-text-chat (chat size + 1px) on a 1.43 leading.
  const lineHeightPx = (getAppTypographyScale(settings.chatFontSizePx).chatPx + 1) * 1.43;
  const bubble = message.text.trim() ? (
    <div className="bubble bubble--user">
      {/* A long message folds to twelve lines with Show more, as in every Synara chat. */}
      <UserMessageCollapsibleText
        text={message.text}
        expanded={expanded}
        lineHeightPx={lineHeightPx}
        toggleClassName="bubble__more"
        onToggle={() => setExpanded((value) => !value)}
      >
        <ChatText text={message.text} tone="user" />
      </UserMessageCollapsibleText>
    </div>
  ) : null;
  if (images.length === 0) return bubble;
  return (
    <div className="user-stack">
      <div className="message-images" data-count={images.length > 1 ? "many" : "one"}>
        {images.map((image) => (
          <button
            key={image.id}
            type="button"
            className="message-image"
            aria-label={t("chat:preview", { value0: image.name })}
            title={image.name}
            onClick={() => {
              const preview = buildExpandedImagePreview(images, image.id);
              if (preview) onExpandImage(preview);
            }}
          >
            <img src={image.previewUrl} alt={image.name} />
          </button>
        ))}
      </div>
      {bubble}
    </div>
  );
}

/** What a failed turn's row can do: Continue the latest one, change the model first. */
interface Recovery {
  readonly recoverableTurnId: TurnId | null;
  readonly disabled: boolean;
  readonly onContinue: (turnId: TurnId) => Promise<boolean>;
  readonly onChangeModel: () => void;
}

/** The face at the bottom of a run of rows from one speaker, as in a message group. */
function RowFace({ bot, working }: { readonly bot: Bot | null; readonly working?: boolean }) {
  return (
    <span className="row__face" aria-hidden>
      <BotFace bot={bot} size={28} mood={working ? "working" : "idle"} still={!working} />
    </span>
  );
}

const Row = memo(function Row({
  row,
  bot,
  thread,
  start,
  recovery,
  hasFace,
  faceBot,
  onExpandImage,
}: {
  readonly row: BotThreadRow;
  readonly bot: Bot;
  readonly thread: BotThread["threadId"];
  readonly start: BatonStart | null;
  readonly recovery: Recovery;
  /** This row ends its speaker's run: the speaker's face sits beside it. */
  readonly hasFace: boolean;
  readonly faceBot: Bot | null;
  readonly onExpandImage: (preview: ExpandedImagePreview) => void;
}) {
  const { t } = useTranslation();
  const { settings } = useAppSettings();
  const openTask = useOpenTask();
  const face = hasFace ? <RowFace bot={faceBot} /> : null;
  switch (row.kind) {
    case "separator":
      return (
        <div className="separator" role="separator">
          {formatDayAwareTimestamp(row.at, settings.timestampFormat)}
        </div>
      );
    case "system": {
      const notice = row.entry.synaraWorkerNotice;
      if (!notice) return null;
      // As in Synara's own coordinator transcript: each worker linked (it opens in the task
      // pane here), its outcome, and Retry / Stop / Open when it needs you.
      return (
        <div className="row row--group row--bot">
          {face}
          <div className="bubble bubble--bot worker-note">
            <WorkerMonitorNoticePill entry={row.entry} notice={notice} onOpenThread={openTask} />
          </div>
        </div>
      );
    }
    case "failure": {
      const failure = row.entry.turnFailure;
      if (!failure) return null;
      const turnId = row.entry.turnId ?? null;
      const recoverable = turnId !== null && turnId === recovery.recoverableTurnId;
      return (
        <div className="row row--group failure-row">
          {failure.usageLimit ? (
            <UsageLimitPauseDivider
              provider={failure.provider}
              createdAt={row.entry.createdAt}
              cause={failure.cause}
              timestampFormat={settings.timestampFormat}
              onContinue={recoverable ? () => void recovery.onContinue(turnId) : undefined}
              continueDisabled={recovery.disabled}
            />
          ) : (
            <ThreadErrorBanner
              title={t("chat:taskInterrupted")}
              error={failure.message}
              {...(recoverable
                ? {
                    onContinue: () => void recovery.onContinue(turnId),
                    onChangeModel: recovery.onChangeModel,
                  }
                : {})}
              recoveryDisabled={recovery.disabled}
            />
          )}
        </div>
      );
    }
    case "from":
      return (
        <MessageFromRow
          delegationId={row.delegationId}
          brief={row.brief}
          createdAt={row.at}
          start={start}
          face={face}
        />
      );
    case "card":
      return isLineCard(row.notice) ? (
        <SynbotCard entryId={row.entryId} notice={row.notice} threadId={thread} />
      ) : (
        <div className="row row--group row--bot">
          {face}
          <div className="bot bot--card">
            <SynbotCard entryId={row.entryId} notice={row.notice} threadId={thread} />
          </div>
        </div>
      );
    case "plan":
      return (
        <div className="row row--group row--bot">
          {face}
          <div className="bot bot--card">
            <PlanCard items={row.items} />
          </div>
        </div>
      );
    case "task":
      return (
        <div className="row row--group row--bot">
          {face}
          <TaskCard task={row.task} bot={bot} />
        </div>
      );
    case "message": {
      const spacing = row.groupStart ? "row row--group" : "row";
      if (row.message.role === "user") {
        return (
          <div className={`${spacing} row--user`} data-message={row.message.id}>
            <UserBubble message={row.message} onExpandImage={onExpandImage} />
          </div>
        );
      }
      const settled = !row.message.streaming && row.message.text.trim().length > 0;
      return (
        <div className={`${spacing} row--bot`} data-message={row.message.id}>
          {face}
          <div className="bot bot--reply">
            <div className="bubble bubble--bot">
              <ChatText
                text={row.message.text}
                threadId={thread}
                streaming={row.message.streaming}
              />
            </div>
            {settled ? (
              <div className="bot__actions">
                <MessageCopyButton text={row.message.text} />
              </div>
            ) : null}
          </div>
        </div>
      );
    }
  }
});

/** While the bot answers: a bubble of three dots and, under it, what it is doing ("Thinking"
 * until the first step) and for how long; its face at work beside them. */
function Typing({
  bot,
  step,
  since,
  group,
}: {
  readonly bot: Bot;
  readonly step: string | null;
  readonly since: string | null;
  /** It starts a run (more space above) rather than joining the bot's rows above it. */
  readonly group: boolean;
}) {
  const { t } = useTranslation();
  const doing = step ?? t("synbot:thinking");
  return (
    <div
      className={group ? "row row--group row--bot typing" : "row row--bot typing"}
      role="status"
      aria-label={doing}
    >
      <RowFace bot={bot} working />
      <div className="typing__body">
        <div className="typing__bubble" aria-hidden>
          <span className="typing__dot" />
          <span className="typing__dot" />
          <span className="typing__dot" />
        </div>
        <p className="typing__step" aria-hidden>
          <span className="typing__doing">{doing}</span>
          {since ? (
            <span className="typing__since">
              {"· "}
              <LiveElapsedTimer startedAt={since} />
            </span>
          ) : null}
        </p>
      </div>
    </div>
  );
}

/** Under the bot's last message while an approval waits: it is docked on the composer. */
function WaitingNote({ bot, face }: { readonly bot: Bot; readonly face: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="row row--bot wait-note">
      {face ? <RowFace bot={bot} /> : null}
      <p className="wait-note__text">
        {t("synbot:waitingApproval")}
        <span aria-hidden> ↓</span>
      </p>
    </div>
  );
}

function FirstUse({ bot }: { readonly bot: Bot }) {
  const { t } = useTranslation();
  return (
    <div className="first-use">
      <BotFace bot={bot} size={72} mood="idle" />
      <Text variant="title" as="h1">
        {bot.name}
      </Text>
      <Text variant="small" tone="muted">
        {bot.kind === "main" ? t("synbot:firstUseMain") : bot.role || t("synbot:firstUseBot")}
      </Text>
    </div>
  );
}

/**
 * Each hand-off's Start card, drawn on the hand-off's baton (so the brief shows once) and
 * hidden as its own card.
 */
function threadShape(rows: readonly BotThreadRow[], threadId: BotThread["threadId"]) {
  const fromIds = new Set<string>();
  for (const row of rows) {
    if (row.kind === "from") fromIds.add(row.delegationId);
  }
  const starts = new Map<string, BatonStart>();
  const mergedCardKeys = new Set<string>();
  for (const row of rows) {
    if (row.kind !== "card") continue;
    const card = delegationStartCard(row.notice);
    if (!card?.delegationId || !fromIds.has(card.delegationId)) continue;
    starts.set(card.delegationId, { card, threadId, resolution: row.notice.resolution });
    mergedCardKeys.add(row.key);
  }
  return { starts, mergedCardKeys };
}

/** Who a row speaks for, so a run's last row gets the face: the bot itself, the bot that sent
 * a received hand-off (`from:<delegation>`), or no one (separators, centered lines, the user). */
function speakerOf(row: BotThreadRow): string | null {
  switch (row.kind) {
    case "separator":
    case "failure":
      return null;
    case "message":
      return row.message.role === "user" ? null : "self";
    case "from":
      return `from:${row.delegationId}`;
    case "card": {
      if (isLineCard(row.notice)) return null;
      const start = delegationStartCard(row.notice);
      return start?.delegationId ? `from:${start.delegationId}` : "self";
    }
    case "plan":
    case "task":
    case "system":
      return "self";
  }
}

/** The user's newest message (not a bot's delegation): a new one is a send. */
function newestUserMessageId(rows: readonly BotThreadRow[]): string | null {
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index]!;
    if (row.kind === "message" && row.message.role === "user") return row.message.id;
  }
  return null;
}

/** Drawn by ChatView in its transcript's place: the composer above them is Synara's own. */
export function MessageList({
  bot,
  slot,
  bannerTarget,
  onEdges,
}: {
  readonly bot: Bot;
  readonly slot: ChatTranscriptSlotInput;
  /** Where the thread's error banner goes (under the pane's top strip). */
  readonly bannerTarget: HTMLElement | null;
  readonly onEdges: (edges: TranscriptEdges) => void;
}) {
  const { rows, answering, step, threadId, turnStartedAt } = useBotThread(bot);
  // Answered in Synara's own panel docked on the composer (ChatView's dockPendingApprovals).
  const approval = slot.pendingApprovals[0] ?? null;
  const asking = slot.pendingUserInput.input !== null;
  const typing = answering && approval === null && !asking;
  const { starts, mergedCardKeys } = useMemo(() => threadShape(rows, threadId), [rows, threadId]);
  const shown = useMemo(
    () => rows.filter((row) => !mergedCardKeys.has(row.key)),
    [mergedCardKeys, rows],
  );
  // Each run of rows from one speaker ends on its face; the rows drawn after them (the
  // waiting note, the question, the typing row) are the bot's own and continue its run.
  const delegations = useSynbotStore((store) => store.data.delegations);
  const bots = useSynbotStore((store) => store.data.bots);
  // At most two follow the rows: the waiting note and the question, or the typing row alone.
  const tailKey = Number(approval !== null) + Number(asking) + Number(typing);
  const faces = useMemo(() => {
    const speakers = shown.map(speakerOf);
    const ends = runEnds([...speakers, ...Array.from({ length: tailKey }, () => "self")]);
    const faceOf = (speaker: string | null): Bot | null => {
      if (speaker === null || speaker === "self") return bot;
      const id = speaker.slice("from:".length);
      const fromBotId = delegations.find((delegation) => delegation.id === id)?.fromBotId;
      return bots.find((entry) => entry.id === fromBotId) ?? null;
    };
    return {
      rows: shown.map((_, index) => ({
        has: ends[index] ?? false,
        bot: ends[index] ? faceOf(speakers[index] ?? null) : null,
      })),
      /** The bot's last row before the tail continues its run (so no face of its own). */
      tailJoins: speakers.at(-1) === "self",
    };
  }, [bot, bots, delegations, shown, tailKey]);
  const { recoverableTurnId, turnRecoveryDisabled, onContinueFailedTurn, onChangeRecoveryModel } =
    slot;
  const recovery = useMemo<Recovery>(
    () => ({
      recoverableTurnId,
      disabled: turnRecoveryDisabled,
      onContinue: onContinueFailedTurn,
      onChangeModel: onChangeRecoveryModel,
    }),
    [recoverableTurnId, turnRecoveryDisabled, onContinueFailedTurn, onChangeRecoveryModel],
  );
  const hydrated = slot.threadDetailHydration === "ready";
  // A failed turn already drawn in the rows carries the error: no second banner for it.
  const errorInRows =
    slot.threadError !== null &&
    rows.some((row) => row.kind === "failure" && row.entry.turnFailure?.cause === slot.threadError);
  const banner =
    slot.threadError && !errorInRows && bannerTarget
      ? createPortal(
          <div className="thread-banner">
            <ThreadErrorBanner
              error={slot.threadError}
              unblocking={slot.unblockingThread}
              onDismiss={slot.onDismissThreadError}
              onUnblock={slot.onUnblockThread}
            />
          </div>,
          bannerTarget,
        )
      : null;
  return (
    <>
      {banner}
      <Transcript
        opens={threadId}
        watch={[rows, answering, step, approval, asking, hydrated]}
        followKey={newestUserMessageId(rows)}
        bottomInsetPx={slot.contentInsetBottomPx}
        onEdges={onEdges}
      >
        {rows.length === 0 && !answering ? (
          hydrated ? (
            <FirstUse bot={bot} />
          ) : (
            <div className="first-use">
              <ThreadDetailHydrationState
                state={slot.threadDetailHydration === "failed" ? "failed" : "loading"}
                onRetry={slot.onRetryThreadDetailSync}
              />
            </div>
          )
        ) : null}
        {shown.map((row, index) => {
          const start = row.kind === "from" ? (starts.get(row.delegationId) ?? null) : null;
          const face = faces.rows[index];
          return (
            <Row
              key={row.key}
              row={row}
              bot={bot}
              thread={threadId}
              start={start}
              recovery={recovery}
              hasFace={face?.has ?? false}
              faceBot={face?.bot ?? null}
              onExpandImage={slot.onExpandImage}
            />
          );
        })}
        {approval ? <WaitingNote bot={bot} face={!asking} /> : null}
        {asking ? (
          <div className="row row--group row--bot">
            <RowFace bot={bot} />
            <div className="bot bot--card">
              <QuestionCard pending={slot.pendingUserInput} />
            </div>
          </div>
        ) : null}
        {typing ? (
          <Typing bot={bot} step={step} since={turnStartedAt} group={!faces.tailJoins} />
        ) : null}
        <PresenceLine threadId={threadId} />
        <NewBotInChat bot={bot} />
      </Transcript>
    </>
  );
}
