// FILE: ThreadPane.tsx
// Purpose: A bot's thread on the SynBot page (HoloBot's ThreadPane.tsx): the rows scroll under
//          a floating header with no bar (the bot's face and name in a centered capsule, the
//          chat's permission, model and context controls under it, which ChatView draws there
//          instead of under the composer, and ⓘ on the right) and Synara's own composer floats
//          over their end, its Send button in HoloBot's metal ring: the pane is Synara's ChatView
//          for the bot's thread, with HoloBot's rows (MessageList) in its transcript's place.
//          The header publishes its height (--thread-top) and the composer's comes from
//          ChatView, so the list keeps its first and last rows clear of them and fades only
//          where it runs under them; the thread's error banner (Synara's own, drawn by the rows)
//          sits under the header. The name capsule and ⓘ show the bot's details (BotDetails) in
//          place of the chat, which stays mounted underneath so its draft and scroll survive.
//          Diffs and browser links open in the thread's own view, thread links in the SynBot
//          page.
// Layer: SynBot thread UI
// Exports: ThreadPane

import type { Bot, ThreadId } from "@synara/contracts";
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { useTranslation } from "~/i18n";
import { ChevronLeftIcon, InfoIcon } from "~/lib/icons";
import type { SplitViewPanePanelState } from "~/splitViewStore";

import { DeferredChatView, noopChatSurfaceAction } from "../../chat/ChatThreadSurfacePrimitives";
import type { ChatTranscriptSlotInput } from "../../chat/chatTranscriptSlot";
import { SidebarTrigger } from "../../ui/sidebar";
import { BotFace, botMood } from "../BotFace";
import { BotDetails } from "../editor/BotDetails";
import { SendRing } from "../kit/controls";
import { Backdrop } from "../kit/Backdrop";
import { useBotDetails } from "../synbotNav";
import { useEmbeddedChatPanels, useOpenThreadLink } from "./chatLinks";
import { MessageList } from "./MessageList";
import type { TranscriptEdges } from "./Transcript";
import { useBotAnswering } from "./useBotThread";
import "./thread.css";
import "./header.css";

/** The top strip's height, published on the pane: the list keeps its first row clear of it. */
function useBarHeights(pane: RefObject<HTMLElement | null>, top: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const [el, topEl] = [pane.current, top.current];
    if (!el || !topEl) return;
    const publish = () => el.style.setProperty("--thread-top", `${topEl.offsetHeight}px`);
    const observer = new ResizeObserver(publish);
    observer.observe(topEl);
    publish();
    return () => observer.disconnect();
  }, [pane, top]);
}

/** The floating header (no bar): the bot's face and name in a capsule at the center, the chat's
 * permission, model and context controls under it (ChatView draws them there), ⓘ on the right.
 * Both the capsule and ⓘ toggle the details; while they show, the capsule reads "Details" and
 * "‹ Chat" on the left goes back. On a narrow window the sidebar's toggle is a capsule on the
 * left. */
function ThreadHeader({
  bot,
  answering,
  details,
  onDetails,
  controlsRef,
}: {
  readonly bot: Bot;
  readonly answering: boolean;
  readonly details: boolean;
  readonly onDetails: (open: boolean) => void;
  /** Where ChatView draws the chat's controls. */
  readonly controlsRef: (element: HTMLDivElement | null) => void;
}) {
  const { t } = useTranslation();
  return (
    <header className="thread-head" data-details={details || undefined}>
      <div className="thread-head__start">
        {details ? (
          <button
            type="button"
            className="thread-head__capsule thread-head__back"
            aria-label={t("synbot:backToChat")}
            onClick={() => onDetails(false)}
          >
            <ChevronLeftIcon aria-hidden className="size-4" />
            <span>{t("synbot:chat")}</span>
          </button>
        ) : (
          <SidebarTrigger
            aria-label={t("workspace:sidebar_toggleThreadSidebar")}
            className="thread-head__capsule thread-head__round md:hidden"
          />
        )}
      </div>
      <div className="thread-head__center">
        {details ? (
          <h2 className="thread-head__capsule thread-head__title">{t("synbot:details")}</h2>
        ) : (
          <button
            type="button"
            className="thread-head__capsule thread-head__name"
            title={t("synbot:detailsOpen")}
            onClick={() => onDetails(true)}
          >
            <BotFace bot={bot} size="pill" mood={answering ? "working" : botMood(bot.status)} />
            <span className="thread-head__name-text">{bot.name}</span>
          </button>
        )}
      </div>
      <div className="thread-head__end">
        <button
          type="button"
          className="thread-head__capsule thread-head__round thread-head__info"
          aria-label={t("synbot:details")}
          aria-pressed={details}
          title={details ? t("synbot:backToChat") : t("synbot:detailsOpen")}
          onClick={() => onDetails(!details)}
        >
          <InfoIcon aria-hidden className="size-[18px]" />
        </button>
      </div>
      <div className="thread-head__model" ref={controlsRef} />
    </header>
  );
}

const EMBEDDED_PANEL_STATE: SplitViewPanePanelState = {
  panel: null,
  diffTurnId: null,
  diffFilePath: null,
  hasOpenedPanel: false,
  lastOpenPanel: "browser",
};

export function ThreadPane({
  bot,
  openWorkerThreadId,
  details,
}: {
  readonly bot: Bot;
  readonly openWorkerThreadId: ThreadId | null;
  /** The bot's details show in place of its chat (`?info=1`). */
  readonly details: boolean;
}) {
  const { t } = useTranslation();
  const showDetails = useBotDetails();
  const onDetails = useCallback((open: boolean) => showDetails(bot, open), [bot, showDetails]);
  const pane = useRef<HTMLElement>(null);
  const top = useRef<HTMLDivElement>(null);
  useBarHeights(pane, top);
  const [edges, setEdges] = useState<TranscriptEdges>({ top: false, bottom: false });
  const answering = useBotAnswering(bot.threadId);
  const [controls, setControls] = useState<HTMLDivElement | null>(null);
  const [bannerTarget, setBannerTarget] = useState<HTMLDivElement | null>(null);
  const { openTurnDiff, openBrowserUrl } = useEmbeddedChatPanels(bot.threadId);
  const openThreadLink = useOpenThreadLink();
  // ChatView draws the composer (Synara's own) and hands its transcript's place to the rows.
  const renderTranscript = useCallback(
    (slot: ChatTranscriptSlotInput) => (
      <MessageList bot={bot} slot={slot} bannerTarget={bannerTarget} onEdges={setEdges} />
    ),
    [bannerTarget, bot],
  );
  return (
    <section
      ref={pane}
      className="hb-pane hb-pane--fill thread-pane"
      data-under-top={edges.top || undefined}
      data-under-bottom={edges.bottom || undefined}
      data-details={details || undefined}
    >
      <Backdrop />
      <div className="thread-pane__top" ref={top}>
        <ThreadHeader
          bot={bot}
          answering={answering}
          details={details}
          onDetails={onDetails}
          controlsRef={setControls}
        />
        <div className="thread-pane__banner" ref={setBannerTarget} />
      </div>
      {/* The chat stays mounted under the details, so its draft and scroll survive them. */}
      <div
        className="thread-pane__chat"
        inert={details || undefined}
        aria-hidden={details || undefined}
      >
        <DeferredChatView
          key={bot.threadId}
          threadId={bot.threadId}
          hideHeader
          paneScopeId={`synbot:${bot.id}`}
          deferMount={false}
          surfaceMode="single"
          isFocusedPane
          panelState={EMBEDDED_PANEL_STATE}
          onToggleDiff={noopChatSurfaceAction}
          onToggleBrowser={noopChatSurfaceAction}
          onOpenBrowserUrl={openBrowserUrl}
          onOpenTurnDiff={openTurnDiff}
          onOpenLinkedThread={openThreadLink}
          openHubWorkerThreadId={openWorkerThreadId}
          renderTranscript={renderTranscript}
          dockPendingApprovals
          composerPlaceholder={t("synbot:placeholder", { name: bot.name })}
          composerStatusTarget={controls}
          composerSendUnderlay={<SendRing moving={answering} />}
        />
      </div>
      {details ? <BotDetails bot={bot} /> : null}
    </section>
  );
}
