// FILE: NewBotInChat.tsx
// Purpose: New bot made in SynBot's own chat (Paper "New bot in chat", variant B): a plain New
//          bot on this computer (botEditorStore's `create.inChat`) opens SynBot's main chat
//          (NewBotInChatRoute, mounted once on the SynBot page) and SynBot answers at the end
//          of its transcript with a short bubble and an app card: the live face, the name and
//          the role to edit in place, the outfits (folded to a few faces and "+N") and the
//          colors, and a gray caption strip with what it starts on (model · effort · new work)
//          and Create. Enter in a field creates, Esc or × puts the card away (no confirmation).
//          Create is New bot's own (botCreate.ts: a request id per submit, reused on retry);
//          then the card closes into one quiet line, "Created <name> ›", that opens the bot. An
//          error stays in the card with the values. The card's state lives in this window only
//          (never persisted): leaving SynBot's chat and coming back keeps it while it is open.
// Layer: SynBot editor UI
// Exports: NewBotInChat, NewBotInChatRoute

import { BOT_NAME_MAX_LENGTH, BOT_ROLE_MAX_LENGTH, type Bot } from "@synara/contracts";
import { formatModelDisplayName } from "@synara/shared/model";
import { useEffect, useMemo, useRef, type KeyboardEvent } from "react";
import { create } from "zustand";

import { useWorkspaceComputers } from "~/components/hosts/ComputerPicker";
import { useOpenBot } from "~/components/synbot/synbotNav";
import { useTranslation } from "~/i18n";
import { resolvePromptEffortFromModelSelection } from "~/lib/composerSend";
import { ChevronRightIcon } from "~/lib/icons";
import { useSynbotStore } from "~/synbot/synbotStore";

import { CapsuleButton, IconButton } from "../kit/controls";
import { BotMascot } from "../kit/Mascot";
import { blankBotEditorForm, botEditorIssue, type BotEditorForm } from "./botEditor.logic";
import { submitBotCreate, type FailedBotCreate } from "./botCreate";
import { useBotEditor } from "./botEditorStore";
import { MascotPicker } from "./MascotPicker";
import { choosesComputer } from "./NewBotDialog";
import { newBotSummary } from "./newBot.logic";
import { useBotDefaultEngine } from "./useBotDefaultEngine";
import "./bots.css";
import "./newBot.css";

/** Faces the folded outfit row shows before "+N". */
const CARD_OUTFITS = 6;

type CreatedBot = Pick<Bot, "id" | "kind" | "name" | "mascot">;

/** One New bot card (`session`, the editor's): its form once edited, its create's state. */
interface NewBotDraft {
  readonly session: number;
  /** Null until the first edit: the blank form (the default engine, the next look) shows. */
  readonly form: BotEditorForm | null;
  readonly saving: boolean;
  readonly error: string | null;
  readonly failed: FailedBotCreate | null;
  readonly created: CreatedBot | null;
}

const useNewBotDraft = create<{ readonly draft: NewBotDraft | null }>()(() => ({ draft: null }));

/** Changes the draft of `session` only: a create that ends after the card went away is dropped. */
function patchDraft(session: number, patch: Partial<Omit<NewBotDraft, "session">>) {
  useNewBotDraft.setState((state) =>
    state.draft?.session === session ? { draft: { ...state.draft, ...patch } } : state,
  );
}

function freshDraft(session: number): NewBotDraft {
  return { session, form: null, saving: false, error: null, failed: null, created: null };
}

/**
 * Mounted once on the SynBot page: tells the editor that a plain New bot can be made in SynBot's
 * chat here (SynBot ready, this computer the only one), and opens SynBot's chat when one starts.
 */
export function NewBotInChatRoute() {
  const status = useSynbotStore((store) => store.status);
  const main = useSynbotStore((store) => store.data.bots.find((bot) => bot.kind === "main"));
  const { computers } = useWorkspaceComputers();
  const host =
    main !== undefined &&
    status !== "unavailable" &&
    status !== "subscription_required" &&
    !choosesComputer(computers.length);
  useEffect(() => {
    useBotEditor.getState().setChatHost(host);
    return () => useBotEditor.getState().setChatHost(false);
  }, [host]);

  const openBot = useOpenBot();
  const session = useBotEditor((store) => store.session);
  const inChat = useBotEditor(
    (store) => store.open && store.target?.mode === "create" && store.target.inChat === true,
  );
  // Once per New bot: the user may then go to another chat while the card stays open.
  const routed = useRef<number | null>(null);
  useEffect(() => {
    if (!inChat || !main || routed.current === session) return;
    routed.current = session;
    openBot(main);
  }, [inChat, main, openBot, session]);
  return null;
}

/** The last row of SynBot's own transcript while a New bot card is open or was just used. */
export function NewBotInChat({ bot }: { readonly bot: Bot }) {
  const session = useBotEditor((store) => store.session);
  const open = useBotEditor(
    (store) => store.open && store.target?.mode === "create" && store.target.inChat === true,
  );
  const draft = useNewBotDraft((store) => store.draft);
  const current = draft?.session === session ? draft : null;
  const created = current?.created ?? null;

  // A fresh card for each New bot.
  useEffect(() => {
    if (!open) return;
    if (useNewBotDraft.getState().draft?.session !== session) {
      useNewBotDraft.setState({ draft: freshDraft(session) });
    }
  }, [open, session]);
  // "Created …" belongs to the visit that made the bot: leaving SynBot's chat clears it.
  useEffect(
    () => () => {
      const left = useNewBotDraft.getState().draft;
      if (left?.created) useNewBotDraft.setState({ draft: null });
    },
    [],
  );

  if (bot.kind !== "main") return null;
  if (open) return <NewBotCard session={session} draft={current} />;
  return created ? <CreatedLine bot={created} /> : null;
}

function NewBotCard({
  session,
  draft,
}: {
  readonly session: number;
  readonly draft: NewBotDraft | null;
}) {
  const { t } = useTranslation();
  const defaultEngine = useBotDefaultEngine();
  const otherBots = useSynbotStore(
    (store) => store.data.bots.filter((entry) => entry.kind !== "main").length,
  );
  const blank = useMemo(
    () => blankBotEditorForm({ modelSelection: defaultEngine, mascotIndex: otherBots }),
    [defaultEngine, otherBots],
  );
  // A new bot follows the default engine (the card has no engine picker).
  const form: BotEditorForm = { ...(draft?.form ?? blank), modelSelection: defaultEngine };
  const saving = draft?.saving === true;
  const error = draft?.error ?? null;
  const issue = botEditorIssue(form);

  const root = useRef<HTMLDivElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  // Opened from New bot: the card comes into view with the name ready to type.
  useEffect(() => {
    nameInput.current?.focus({ preventScroll: true });
    root.current?.scrollIntoView({ block: "end" });
  }, [session]);

  const update = (patch: Partial<BotEditorForm>) =>
    patchDraft(session, { form: { ...form, ...patch }, error: null });
  const dismiss = () => {
    if (saving) return;
    useBotEditor.getState().close();
    useNewBotDraft.setState({ draft: null });
  };
  const submit = async () => {
    if (saving || issue) return;
    patchDraft(session, { form, saving: true, error: null });
    const result = await submitBotCreate({
      form,
      failed: draft?.failed ?? null,
      unavailableMessage: t("synbotEditor:unavailable"),
    });
    if (!result.ok) {
      patchDraft(session, { saving: false, error: result.error, failed: result.failed });
      return;
    }
    const { id, kind, name, mascot } = result.bot;
    patchDraft(session, { saving: false, failed: null, created: { id, kind, name, mascot } });
    const editor = useBotEditor.getState();
    if (editor.session === session) editor.close();
  };
  const onFieldKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void submit();
  };
  const onCardKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    dismiss();
  };

  const summary = newBotSummary({
    model: formatModelDisplayName(form.modelSelection.model) ?? form.modelSelection.model,
    effort: resolvePromptEffortFromModelSelection(form.modelSelection),
    autonomy:
      form.autonomy === "ask" ? t("synbotEditor:autonomyAskShort") : t("synbotEditor:autonomyAuto"),
  });

  return (
    <div ref={root} className="row row--group row--bot new-bot-chat">
      <div className="bot bot--card">
        <div className="bubble bubble--bot">{t("synbotEditor:inChatReply")}</div>
        <section
          className="new-bot-card"
          aria-label={t("synbotEditor:newTitle")}
          aria-busy={saving || undefined}
          onKeyDown={onCardKey}
        >
          <div className="new-bot-card__head">
            <span className="new-bot-card__face">
              <BotMascot shape={form.mascot.shape} color={form.mascot.color} size={52} />
            </span>
            <div className="new-bot-card__fields">
              <input
                ref={nameInput}
                className="new-bot-card__name"
                value={form.name}
                placeholder={t("synbotEditor:namePlaceholder")}
                maxLength={BOT_NAME_MAX_LENGTH}
                aria-label={t("synbotEditor:name")}
                disabled={saving}
                onChange={(event) => update({ name: event.target.value })}
                onKeyDown={onFieldKey}
              />
              <input
                className="new-bot-card__role"
                value={form.role}
                placeholder={t("synbotEditor:rolePlaceholder")}
                maxLength={BOT_ROLE_MAX_LENGTH}
                aria-label={t("synbotEditor:role")}
                disabled={saving}
                onChange={(event) => update({ role: event.target.value })}
                onKeyDown={onFieldKey}
              />
            </div>
            <IconButton
              icon="close"
              kind="ghost"
              className="new-bot-card__close"
              label={t("synbot:close")}
              disabled={saving}
              onClick={dismiss}
            />
          </div>
          <div className="new-bot-card__look">
            <MascotPicker
              mascot={form.mascot}
              fold={CARD_OUTFITS}
              onChange={(mascot) => update({ mascot })}
            />
          </div>
          {error ? (
            <p className="new-bot-card__error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="new-bot-card__caption">
            <span className="new-bot-card__caption-text">
              <span className="new-bot-card__caption-title">{t("synbotEditor:newTitle")}</span>
              <span className="new-bot-card__caption-sub" title={summary}>
                {summary}
              </span>
            </span>
            <CapsuleButton
              kind="primary"
              compact
              disabled={saving || issue !== null}
              onClick={() => void submit()}
            >
              {t("synbotEditor:createShort")}
            </CapsuleButton>
          </div>
        </section>
      </div>
    </div>
  );
}

/** What the card closes into: the new bot's face and name; it opens the bot's chat. */
function CreatedLine({ bot }: { readonly bot: CreatedBot }) {
  const { t } = useTranslation();
  const openBot = useOpenBot();
  return (
    <div className="row row--group row--bot new-bot-chat">
      <div className="bot bot--card">
        <button type="button" className="new-bot-done" onClick={() => openBot(bot)}>
          <BotMascot shape={bot.mascot.shape} color={bot.mascot.color} size={22} still />
          <span className="new-bot-done__text">
            {t("synbotEditor:inChatCreated", { name: bot.name })}
          </span>
          <ChevronRightIcon className="new-bot-done__chevron" aria-hidden />
        </button>
      </div>
    </div>
  );
}
