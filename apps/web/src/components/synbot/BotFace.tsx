// FILE: BotFace.tsx
// Purpose: A bot's outfit and state wherever its face appears in SynBot.
//          A bot that was removed shows as the gray pebble. Optionally its state on the face
//          (OpenBot's "mood by priority"): a ring, amber while it waits for the user and blue
//          while it works, set off by a gap in the surface's color; or a corner badge for how
//          its latest work ended (a check when done, "!" when failed or done with problems).
// Layer: SynBot UI primitive
// Exports: BotFace, FaceRing, FaceBadge, botMood, taskMood, delegationMood

import type { Bot, BotDelegationState, HubWorkState } from "@synara/contracts";

import { Icon } from "./kit/Icon";
import { BotMascot, PebbleMascot, type MascotMood, type MascotSize } from "./kit/Mascot";
import "./botFace.css";

/** The ring around a face: waiting for the user (amber) or working (blue). */
export type FaceRing = "attention" | "active";
/** The corner badge: done (green check), failed (red "!"), done with problems (amber "!"). */
export type FaceBadge = "good" | "bad" | "warn";

/** What a bot's face shows for its status. */
export function botMood(status: Bot["status"] | undefined): MascotMood {
  switch (status) {
    case "working":
    case "waiting":
    case "paused":
      return status;
    default:
      return "idle";
  }
}

/** What a task's bot shows: running, waiting for the user, or done when it finished. */
export function taskMood(state: HubWorkState): MascotMood {
  switch (state) {
    case "starting":
    case "working":
      return "working";
    case "waiting":
      return "waiting";
    case "completed":
      return "done";
    default:
      return "idle";
  }
}

/** Animate hand-offs while they are pending or running; settlement alone has no verdict. */
export function delegationMood(state: BotDelegationState): MascotMood {
  switch (state) {
    case "awaiting-start":
    case "waiting":
      return "waiting";
    case "sent":
    case "working":
      return "working";
    default:
      return "idle";
  }
}

/** An exclamation mark drawn like the kit's icons (no icon file has one). */
function Exclamation() {
  return (
    <span className="hb-icon hb-icon--xs" aria-hidden>
      <svg viewBox="0 0 24 24" fill="none">
        <path d="M12 5v9" stroke="currentColor" strokeLinecap="round" strokeWidth="3.5" />
        <circle cx="12" cy="19" r="2" fill="currentColor" />
      </svg>
    </span>
  );
}

export function BotFace({
  bot,
  size,
  mood,
  still,
  ring,
  badge,
}: {
  readonly bot: Pick<Bot, "id" | "kind" | "mascot"> | null | undefined;
  readonly size: MascotSize;
  readonly mood?: MascotMood | undefined;
  /** No motion (pickers, previews). */
  readonly still?: boolean | undefined;
  /** A ring for the bot's turn. The gap around the face takes `--hb-face-gap` (the surface's
   * color is the page's by default). */
  readonly ring?: FaceRing | null | undefined;
  /** A corner badge for the latest outcome; its border takes `--hb-face-gap` too. */
  readonly badge?: FaceBadge | null | undefined;
}) {
  const face = bot ? (
    <BotMascot
      shape={bot.kind === "main" ? "synara" : bot.mascot.shape}
      color={bot.mascot.color}
      size={size}
      mood={mood}
      seed={bot.id}
      still={still}
    />
  ) : (
    <PebbleMascot size={size} />
  );
  if (!ring && !badge) return face;
  return (
    <span className="hb-face" data-ring={ring ?? undefined}>
      {face}
      {badge ? (
        <span className={`hb-face__badge hb-face__badge--${badge}`} aria-hidden>
          {badge === "good" ? <Icon name="check" size="xs" /> : <Exclamation />}
        </span>
      ) : null}
    </span>
  );
}
