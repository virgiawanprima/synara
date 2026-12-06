// FILE: botThread.logic.ts
// Purpose: The rows of a bot's thread on the SynBot page (HoloBot's thread row model,
//          engine/view/thread.ts + thread/fold.ts), built from Synara's timeline entries: a date
//          separator at the start, after an hour's gap and on a new day; messages grouped by side
//          within five minutes; SynBot cards, hand-offs received and task cards among them; worker
//          status rows; failed turns. Each Hub task of the bot shows once, as a card at the place
//          of its latest activity. Tool rows stay out (the typing row says what the bot is
//          doing); SILENT replies and automation check-ins never show, and neither does a
//          delegation's internal prompt (its brief stands in). Also where a hand-off stands once
//          its delegation left the client's snapshot, and whether the running turn is a check-in.
//          The asking bot's hand-offs of one request join into one plan card; the plan's
//          progress and span, the bots still working on its hand-offs for the presence line,
//          where a run of rows from one speaker ends (its face goes there), the first line of a
//          brief, and the bot a proposal card created.
// Layer: Web domain logic (pure)
// Exports: BotThreadRow, PlanItem, buildBotThreadRows, latestWorkStep, replyStreaming,
//          delegationBriefFromPrompt, checkinTurnRunning, batonState, BatonState,
//          withinBatonGrace, noticeDelegationId, planProgress, planSpan, runningOutgoing,
//          presenceParts, delegationStep, runEnds, firstLine, createdBotOf

import {
  BOT_DELEGATION_MESSAGE_PREFIX,
  BOT_DELEGATION_TERMINAL_STATES,
  type Bot,
  type BotCard,
  type BotDelegation,
  type BotDelegationState,
  type HubWorkItem,
  type TurnId,
} from "@synara/contracts";
import {
  isCoordinatorCheckinUserMessage,
  isSilentCoordinatorCheckinReply,
} from "@synara/shared/coordinatorCheckin";

import type { ChatMessage } from "../types";
import type { TimelineEntry, WorkLogEntry, WorkLogSynbotNotice } from "../workLog";

/** A separator follows an hour's silence and opens each new day. */
const SEPARATOR_GAP_MS = 60 * 60 * 1000;
/** Messages from one side within five minutes sit close together. */
const GROUP_MS = 5 * 60 * 1000;

/** One hand-off in a plan card: the asking bot's copy of its `synbot.delegation` notice. */
export interface PlanItem {
  readonly entryId: string;
  readonly notice: WorkLogSynbotNotice;
}

export type BotThreadRow =
  /** A centered date over what follows (`at`: when it is labeled from). */
  | { readonly kind: "separator"; readonly key: string; readonly at: string }
  /** A bubble; `groupStart`: the first of a run from one side (more space above). */
  | {
      readonly kind: "message";
      readonly key: string;
      readonly message: ChatMessage;
      readonly groupStart: boolean;
    }
  /** Work another bot handed to this one: its baton with the brief (null when no brief is
   * known: never the internal prompt). `at`: when it arrived. */
  | {
      readonly kind: "from";
      readonly key: string;
      readonly delegationId: string;
      readonly brief: string | null;
      readonly at: string;
    }
  /** A SynBot card (`synbot.*` activity): delegation, choice, report or control line. */
  | {
      readonly kind: "card";
      readonly key: string;
      readonly entryId: string;
      readonly notice: WorkLogSynbotNotice;
    }
  /** The asking bot's hand-offs of one request (one each when the request is unknown), as
   * one plan card: a line per bot. */
  | { readonly kind: "plan"; readonly key: string; readonly items: readonly PlanItem[] }
  /** A worker status row (a worker notice no task card stands for). */
  | { readonly kind: "system"; readonly key: string; readonly entry: WorkLogEntry }
  /** A turn that failed (or paused at a usage limit), with its recovery. */
  | { readonly kind: "failure"; readonly key: string; readonly entry: WorkLogEntry }
  /** One Hub task of this bot, as a card. */
  | { readonly kind: "task"; readonly key: string; readonly task: HubWorkItem };

type Content = Exclude<BotThreadRow, { kind: "separator" }>;
type Placed = {
  readonly row: Content;
  readonly at: number;
  readonly iso: string;
  /** A plan's request, which the next hand-off of the same request joins. */
  readonly request?: string | null;
};

const parse = (iso: string, fallback: number) => {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : fallback;
};

const localDay = (ms: number) => {
  const date = new Date(ms);
  return date.getFullYear() * 10_000 + date.getMonth() * 100 + date.getDate();
};

const isUserSide = (row: Content) => row.kind === "message" && row.message.role === "user";

/** An assistant message with nothing to show: empty and settled, or the SILENT sentinel. */
function isQuietReply(message: ChatMessage): boolean {
  if (message.role !== "assistant") return false;
  if (message.streaming) return false;
  return isSilentCoordinatorCheckinReply(message.text);
}

/** The worker threads a worker notice is about. */
function noticeThreadIds(entry: WorkLogEntry): readonly string[] {
  return entry.synaraWorkerNotice?.threads.map((thread) => thread.threadId) ?? [];
}

const BRIEF_OPEN = "\n\nBrief:\n\n";
const BRIEF_CLOSE = "\n\nOriginal human messages";

/**
 * The brief inside a delegation's internal prompt (the server's renderDelegationMessage: "Brief:"
 * then the brief, then the source messages as one-line JSON), or null when it has another shape.
 */
export function delegationBriefFromPrompt(text: string): string | null {
  const open = text.indexOf(BRIEF_OPEN);
  if (open < 0) return null;
  const start = open + BRIEF_OPEN.length;
  // The JSON after the brief has no raw newlines, so the last marker closes the brief.
  const close = text.lastIndexOf(BRIEF_CLOSE);
  const brief = (close > start ? text.slice(start, close) : "").trim();
  return brief.length > 0 ? brief : null;
}

/** The delegation a `synbot.delegation` notice is about (null for another shape). */
export function noticeDelegationId(notice: WorkLogSynbotNotice): string | null {
  const payload = notice.payload as { delegationId?: unknown } | null;
  return typeof payload?.delegationId === "string" ? payload.delegationId : null;
}

/** Each delegation's brief from its `synbot.delegation` notices (either thread's copy). */
function noticeBriefs(entries: readonly TimelineEntry[]): ReadonlyMap<string, string> {
  const briefs = new Map<string, string>();
  for (const entry of entries) {
    if (entry.kind !== "work") continue;
    const notice = entry.entry.synbotNotice;
    if (notice?.kind !== "synbot.delegation") continue;
    const payload = notice.payload as { delegationId?: unknown; brief?: unknown } | null;
    if (typeof payload?.delegationId !== "string" || typeof payload.brief !== "string") continue;
    if (payload.brief.trim()) briefs.set(payload.delegationId, payload.brief);
  }
  return briefs;
}

/**
 * The rows for a bot thread's timeline `entries` (oldest first) and the bot's Hub `tasks`
 * (those this thread started). Delegation briefs come from `briefOf` (the live delegation),
 * then the delegation's notice, then the brief inside its prompt; never the prompt itself.
 * Hand-offs in a row with the same request (`requestOf`, the live delegation's) share one plan.
 */
export function buildBotThreadRows(input: {
  readonly entries: readonly TimelineEntry[];
  readonly tasks: readonly HubWorkItem[];
  readonly briefOf?: (delegationId: string) => string | null;
  readonly requestOf?: (delegationId: string) => string | null;
}): BotThreadRow[] {
  const tasksByWorker = new Map<string, HubWorkItem>();
  for (const task of input.tasks) {
    if (task.workerThreadId) tasksByWorker.set(task.workerThreadId, task);
  }
  const briefs = noticeBriefs(input.entries);
  // Where each task's card goes: its latest folded notice, else when it was created.
  const taskAt = new Map<string, { at: number; iso: string }>(
    input.tasks.map((task) => [task.id, { at: parse(task.createdAt, 0), iso: task.createdAt }]),
  );
  const placed: Placed[] = [];
  const seenMessages = new Set<string>();
  let last = 0;
  for (const entry of input.entries) {
    const at = parse(entry.createdAt, last);
    last = at;
    if (entry.kind === "proposed-plan") continue;
    if (entry.kind === "message" || entry.kind === "message-segment") {
      const message = entry.message;
      // A reply split around tool rows is one bubble here.
      if (seenMessages.has(message.id)) continue;
      seenMessages.add(message.id);
      if (message.role === "system") continue;
      if (message.role === "user" && message.id.startsWith(BOT_DELEGATION_MESSAGE_PREFIX)) {
        const delegationId = message.id.slice(BOT_DELEGATION_MESSAGE_PREFIX.length);
        placed.push({
          row: {
            kind: "from",
            key: `from:${message.id}`,
            delegationId,
            brief:
              input.briefOf?.(delegationId) ??
              briefs.get(delegationId) ??
              delegationBriefFromPrompt(message.text),
            at: entry.createdAt,
          },
          at,
          iso: entry.createdAt,
        });
        continue;
      }
      if (isQuietReply(message)) continue;
      placed.push({
        row: { kind: "message", key: `msg:${message.id}`, message, groupStart: false },
        at,
        iso: entry.createdAt,
      });
      continue;
    }
    const work = entry.entry;
    if (work.synbotNotice) {
      const notice = work.synbotNotice;
      // The target chat shows a delegation as its received baton instead.
      if (notice.kind === "synbot.delegation" && work.id.endsWith(":to")) continue;
      if (notice.kind === "synbot.card.resolved") continue;
      if (notice.kind === "synbot.delegation") {
        const item: PlanItem = { entryId: work.id, notice };
        const delegationId = noticeDelegationId(notice);
        const request = delegationId ? (input.requestOf?.(delegationId) ?? null) : null;
        const previous = placed.at(-1);
        if (request !== null && previous?.row.kind === "plan" && previous.request === request) {
          placed[placed.length - 1] = {
            ...previous,
            row: { ...previous.row, items: [...previous.row.items, item] },
          };
          continue;
        }
        placed.push({
          row: { kind: "plan", key: `plan:${work.id}`, items: [item] },
          at,
          iso: entry.createdAt,
          request,
        });
        continue;
      }
      placed.push({
        row: { kind: "card", key: `card:${work.id}`, entryId: work.id, notice },
        at,
        iso: entry.createdAt,
      });
      continue;
    }
    if (work.turnFailure) {
      placed.push({
        row: { kind: "failure", key: `fail:${work.id}`, entry: work },
        at,
        iso: entry.createdAt,
      });
      continue;
    }
    if (work.synaraWorkerNotice) {
      const threadIds = noticeThreadIds(work);
      const folded = threadIds.length > 0 && threadIds.every((id) => tasksByWorker.has(id));
      if (folded) {
        for (const id of threadIds) {
          const task = tasksByWorker.get(id)!;
          const current = taskAt.get(task.id);
          if (!current || current.at <= at) taskAt.set(task.id, { at, iso: entry.createdAt });
        }
        continue;
      }
      placed.push({
        row: { kind: "system", key: `line:${work.id}`, entry: work },
        at,
        iso: entry.createdAt,
      });
    }
    // Tool and reasoning rows stay out of a bot's thread.
  }

  // Task cards join at their place; ties go after what is already there.
  const tasks = input.tasks
    .map((task) => ({
      row: { kind: "task", key: `task:${task.id}`, task } as const,
      ...(taskAt.get(task.id) ?? { at: 0, iso: task.createdAt }),
    }))
    .toSorted((left, right) => left.at - right.at);
  const merged: Placed[] = [];
  let taskIndex = 0;
  for (const item of placed) {
    while (taskIndex < tasks.length && tasks[taskIndex]!.at < item.at) {
      merged.push(tasks[taskIndex]!);
      taskIndex += 1;
    }
    merged.push(item);
  }
  merged.push(...tasks.slice(taskIndex));

  const rows: BotThreadRow[] = [];
  let previous: { readonly row: Content; readonly at: number } | null = null;
  for (const item of merged) {
    const separator =
      previous === null ||
      item.at - previous.at >= SEPARATOR_GAP_MS ||
      localDay(item.at) !== localDay(previous.at);
    if (separator) rows.push({ kind: "separator", key: `sep:${item.row.key}`, at: item.iso });
    if (item.row.kind === "message") {
      const before: Content | null = previous?.row ?? null;
      const groupStart =
        separator ||
        before === null ||
        before.kind !== "message" ||
        isUserSide(before) !== isUserSide(item.row) ||
        item.at - (previous?.at ?? 0) >= GROUP_MS;
      rows.push({ ...item.row, groupStart });
    } else {
      rows.push(item.row);
    }
    previous = { row: item.row, at: item.at };
  }
  return rows;
}

/** What the bot is doing now, for the typing row: the newest tool step of the running turn. */
export function latestWorkStep(
  entries: readonly TimelineEntry[],
  activeTurnId: TurnId | null | undefined,
): string | null {
  if (!activeTurnId) return null;
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]!;
    if (entry.kind !== "work") continue;
    const work = entry.entry;
    if (work.turnId !== activeTurnId) continue;
    if (work.synbotNotice || work.synaraWorkerNotice) continue;
    if (work.tone !== "tool") continue;
    const step = work.displayToolTitle ?? work.toolTitle ?? work.label;
    if (step.trim()) return step;
  }
  return null;
}

/**
 * The running turn is at work after its newest words: its latest entry is a step (thinking or
 * a tool), not text. A reply that said something and then went on working still shows the
 * typing row under it.
 */
export function workingAfterReply(
  entries: readonly TimelineEntry[],
  activeTurnId: TurnId | null | undefined,
): boolean {
  if (!activeTurnId) return false;
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]!;
    if (entry.kind === "message" || entry.kind === "message-segment") return false;
    if (entry.kind !== "work") continue;
    const work = entry.entry;
    if (work.synbotNotice || work.synaraWorkerNotice) continue;
    return work.turnId === activeTurnId;
  }
  return false;
}

/** The reply of the latest turn is streaming in: the typing row gives way to it. */
export function replyStreaming(rows: readonly BotThreadRow[]): boolean {
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index]!;
    if (row.kind !== "message") continue;
    if (row.message.role === "user") return false;
    if (row.message.streaming && row.message.text.trim().length > 0) return true;
  }
  return false;
}

/**
 * The running turn is an automation check-in (its SILENT reply never shows, so no typing row
 * either): the newest user message is a check-in's and belongs to that turn (or is not bound
 * to one yet).
 */
export function checkinTurnRunning(
  messages: readonly Pick<ChatMessage, "role" | "dispatchOrigin" | "turnId">[],
  activeTurnId: TurnId | null | undefined,
): boolean {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]!;
    if (message.role !== "user") continue;
    if (!isCoordinatorCheckinUserMessage(message)) return false;
    return message.turnId == null || activeTurnId == null || message.turnId === activeTurnId;
  }
  return false;
}

/** Where a hand-off stands: a delegation state, or "settled" once it is over but unknown. */
export type BatonState = BotDelegationState | "settled";

/** A notice younger than this can arrive before its delegation reaches the snapshot. */
const BATON_GRACE_MS = 60_000;

/** The hand-off was sent so recently that its delegation may not have reached the client. */
export function withinBatonGrace(createdAt: string | null, nowMs: number): boolean {
  const created = createdAt ? Date.parse(createdAt) : Number.NaN;
  return Number.isFinite(created) && nowMs - created < BATON_GRACE_MS;
}

/**
 * Where a hand-off's baton stands. The live delegation's state when the client has it. Without
 * it: waiting while its Start card is open; settled once that card was answered, and settled
 * when the snapshot (the server keeps the latest delegations only) no longer has it, unless the
 * snapshot is still loading or the hand-off is seconds old (then it was just sent).
 */
export function batonState(input: {
  readonly live: BotDelegationState | null;
  readonly startOpen: boolean;
  readonly startAnswered: boolean;
  readonly snapshotReady: boolean;
  readonly createdAt: string | null;
  readonly nowMs: number;
}): BatonState {
  if (input.live) return input.live;
  if (input.startOpen) return "awaiting-start";
  if (input.startAnswered) return "settled";
  return !input.snapshotReady || withinBatonGrace(input.createdAt, input.nowMs)
    ? "sent"
    : "settled";
}

// ── Plans, presence and faces ────────────────────────────────────────

type DelegationTimes = Pick<BotDelegation, "state" | "createdAt" | "startedAt" | "settledAt">;

/** How many of a plan's hand-offs are over (done, failed or stopped) out of all of them. */
export function planProgress(states: readonly BotDelegationState[]): {
  readonly done: number;
  readonly total: number;
} {
  return {
    done: states.filter((state) => BOT_DELEGATION_TERMINAL_STATES.has(state)).length,
    total: states.length,
  };
}

/** When a plan's work began (its first hand-off's start, else when it was sent) and, once every
 * hand-off is over, when the last one ended (null while one still runs). */
export function planSpan(delegations: readonly DelegationTimes[]): {
  readonly start: string | null;
  readonly end: string | null;
} {
  let start: string | null = null;
  let end: string | null = null;
  let open = delegations.length === 0;
  for (const delegation of delegations) {
    const began = delegation.startedAt ?? delegation.createdAt;
    if (start === null || Date.parse(began) < Date.parse(start)) start = began;
    if (!BOT_DELEGATION_TERMINAL_STATES.has(delegation.state)) {
      open = true;
      continue;
    }
    const ended = delegation.settledAt ?? delegation.startedAt ?? delegation.createdAt;
    if (end === null || Date.parse(ended) > Date.parse(end)) end = ended;
  }
  return { start, end: open ? null : end };
}

/** The asking thread's hand-offs a bot is working on now (sent or working), oldest first. */
export function runningOutgoing<
  T extends Pick<BotDelegation, "fromThreadId" | "state" | "createdAt">,
>(delegations: readonly T[], threadId: string): T[] {
  return delegations
    .filter(
      (delegation) =>
        delegation.fromThreadId === threadId &&
        (delegation.state === "sent" || delegation.state === "working"),
    )
    .toSorted((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt));
}

/**
 * How a running hand-off reads: "Waiting for you" while its bot waits on the user (an approval
 * or a question in its own chat; the hand-off itself still counts as running), else its state.
 */
export function delegationShownState<S extends string>(
  state: S,
  botStatus: string | null | undefined,
): S | "waiting" {
  return (state === "sent" || state === "working") && botStatus === "waiting" ? "waiting" : state;
}

/** Who a presence line names: the first two, then "and N more". */
export function presenceParts<T>(
  items: readonly T[],
  shown = 2,
): {
  readonly shown: readonly T[];
  readonly more: number;
} {
  if (items.length <= shown) return { shown: items, more: 0 };
  return { shown: items.slice(0, shown - 1), more: items.length - (shown - 1) };
}

/** What a hand-off's bot is doing, when its tasks say: the step under way, else null. */
export function delegationStep(
  delegation: Pick<BotDelegation, "taskIds">,
  tasks: readonly Pick<HubWorkItem, "id" | "progress">[],
): string | null {
  for (const id of delegation.taskIds) {
    const task = tasks.find((entry) => entry.id === id);
    const step = task?.progress?.steps.find((entry) => entry.status === "inProgress");
    if (step) return step.text;
  }
  return null;
}

/**
 * For each row's speaker (null: no one, a centered line or the user), whether its run of rows
 * from that speaker ends there: the face sits at a run's last row, as in a message group.
 */
export function runEnds(speakers: readonly (string | null)[]): boolean[] {
  return speakers.map((speaker, index) => speaker !== null && speakers[index + 1] !== speaker);
}

/** A brief's first non-empty line, for a one-line place. */
export function firstLine(text: string): string {
  return (
    text
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? ""
  );
}

/**
 * The bot an answered proposal or suggestion card created: its one chosen draft, matched by
 * name among bots created after the card. Null when it cannot tell (several, or none found).
 */
export function createdBotOf<T extends Pick<Bot, "kind" | "name" | "createdAt">>(
  card: Pick<BotCard, "kind" | "drafts" | "createdAt">,
  optionId: string,
  bots: readonly T[],
): T | null {
  if (card.kind !== "bot-proposal" && card.kind !== "bot-suggestions") return null;
  const match = /^create:(\d+)$/.exec(optionId);
  if (!match) return null;
  const draft = card.drafts?.[Number(match[1])];
  if (!draft) return null;
  const since = Date.parse(card.createdAt);
  const found = bots.filter(
    (bot) =>
      bot.kind !== "main" && bot.name === draft.name.trim() && !(Date.parse(bot.createdAt) < since),
  );
  return found.length === 1 ? found[0]! : null;
}
