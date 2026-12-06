// FILE: BotDetails.tsx
// Purpose: A bot's details in place of its chat (iMessage's contact card; the header's ⓘ, the
//          name capsule and every "Edit" open it): a large face, the name, the role and a quiet
//          line (created, tasks); a row of action tiles (its model, its approvals, Stop while it
//          works or Pin/Unpin, SynBot settings); then its settings as grouped inset sections
//          (BotForm.tsx) and, for any bot but SynBot, Remove bot (which asks first).
//          Edits save on their own: a choice at once, text after a pause in typing or when its
//          field loses focus. Saves run one at a time, each against the store's latest revision
//          after folding in changes made elsewhere (botDetails.logic.ts), so a quick second edit
//          never trips over the first one's revision; a real conflict offers Reload.
// Layer: SynBot editor UI
// Exports: BotDetails

import type { Bot } from "@synara/contracts";
import { describeErrorMessage } from "@synara/shared/errorMessages";
import { useNavigate } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";

import { ProviderIcon } from "~/components/ProviderIcon";
import { useTranslation } from "~/i18n";
import { PinFilledIcon, PinIcon, SettingsIcon, StopIcon } from "~/lib/icons";
import { readNativeApi } from "~/nativeApi";
import { askToRemoveBot, stopBots } from "~/synbot/synbotActions";
import { useSynbotStore } from "~/synbot/synbotStore";

import { BotFace, botMood } from "../BotFace";
import { CapsuleButton } from "../kit/controls";
import { BotMascot } from "../kit/Mascot";
import { Menu } from "../kit/Menu";
import { useEngineMenu } from "../thread/useEngineMenu";
import { useStopAction } from "../thread/useStopAction";
import {
  botEditorFormFromBot,
  botEditorIssue,
  isBotConflictError,
  type BotEditorForm,
} from "./botEditor.logic";
import { botAutosave, botDetailsActions, type BotDetailsAction } from "./botDetails.logic";
import { autonomyMenuItems, useAutonomyChoices } from "./BotFields";
import { BotForm, BotFormGroup } from "./BotForm";
import "./bots.css";

/** How long typing may pause before a text field saves. */
const TEXT_SAVE_DELAY_MS = 800;

type SaveState =
  | { readonly kind: "idle" }
  | { readonly kind: "saving" }
  | { readonly kind: "saved" }
  | { readonly kind: "conflict" }
  | { readonly kind: "error"; readonly text: string };

const sameJson = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

/** The bot's form, saved on its own (see the file header). */
function useBotAutosave(bot: Bot) {
  const { t } = useTranslation();
  const botId = bot.id;
  const [form, setFormState] = useState<BotEditorForm>(() => botEditorFormFromBot(bot));
  const [paths, setPaths] = useState(() => bot.scope.paths.join(", "));
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const formRef = useRef(form);
  /** The bot's form as last folded into `form`. */
  const seenRef = useRef(form);
  const timer = useRef<number | null>(null);
  const inflight = useRef(false);
  const again = useRef(false);

  const fold = useCallback((latest: Bot) => {
    const step = botAutosave({ form: formRef.current, seen: seenRef.current, latest });
    seenRef.current = step.seen;
    if (!sameJson(step.form, formRef.current)) {
      if (!sameJson(step.form.paths, formRef.current.paths)) setPaths(step.form.paths.join(", "));
      formRef.current = step.form;
      setFormState(step.form);
    }
    return step;
  }, []);

  // A change made elsewhere (another window, the sidebar's Pin) reaches the untouched fields.
  useEffect(() => {
    fold(bot);
  }, [bot, fold]);

  const flush = useCallback(
    function run() {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
      if (inflight.current) {
        again.current = true;
        return;
      }
      const latest = useSynbotStore.getState().data.bots.find((entry) => entry.id === botId);
      if (!latest) return;
      const step = fold(latest);
      if (!step.update) return;
      const api = readNativeApi();
      if (!api) {
        setState({ kind: "error", text: t("synbotEditor:unavailable") });
        return;
      }
      inflight.current = true;
      setState({ kind: "saving" });
      void api.bots
        .update(step.update)
        .then(
          (next) => {
            useSynbotStore.getState().applyEvent({ type: "bot-upserted", bot: next });
            setState({ kind: "saved" });
          },
          (cause: unknown) => {
            // A failed save waits for the next edit or Reload instead of retrying in a loop.
            again.current = false;
            const text = describeErrorMessage(cause, String(cause));
            setState(isBotConflictError(text) ? { kind: "conflict" } : { kind: "error", text });
          },
        )
        .finally(() => {
          inflight.current = false;
          if (!again.current) return;
          again.current = false;
          run();
        });
    },
    [botId, fold, t],
  );

  // Leaving the details saves what was still waiting for a pause in typing.
  useEffect(
    () => () => {
      if (timer.current !== null) flush();
    },
    [flush],
  );

  const update = useCallback(
    (patch: Partial<BotEditorForm>, text = false) => {
      const next = { ...formRef.current, ...patch };
      formRef.current = next;
      setFormState(next);
      if (!text) {
        flush();
        return;
      }
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, TEXT_SAVE_DELAY_MS);
    },
    [flush],
  );
  const changePaths = useCallback(
    (next: string) => {
      setPaths(next);
      update({ paths: next.split(",") }, true);
    },
    [update],
  );
  return { form, paths, state, update, changePaths, flush };
}

/** One action tile: an icon over a short label. Menus pass it as their trigger. */
function Tile({
  icon,
  label,
  title,
  ref,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  readonly icon: ReactNode;
  readonly label: string;
  readonly ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button ref={ref} type="button" className="bot-details__tile" title={title} {...rest}>
      <span className="bot-details__tile-icon" aria-hidden>
        {icon}
      </span>
      <span className="bot-details__tile-label">{label}</span>
    </button>
  );
}

function ActionTiles({
  bot,
  form,
  update,
}: {
  readonly bot: Bot;
  readonly form: BotEditorForm;
  readonly update: (patch: Partial<BotEditorForm>) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const engine = useEngineMenu({
    selection: form.modelSelection,
    onChange: (modelSelection) => update({ modelSelection }),
    withProviderIcons: true,
  });
  const choices = useAutonomyChoices();
  const autonomy = choices.find((choice) => choice.value === form.autonomy);
  const { stopping, stop } = useStopAction();
  const tile = (action: BotDetailsAction) => {
    switch (action) {
      case "model":
        return (
          <Menu
            key={action}
            label={t("synbot:detailsModel")}
            items={engine.items}
            place="below-start"
            onOpenChange={engine.setOpen}
            trigger={
              <Tile
                icon={<ProviderIcon provider={form.modelSelection.provider} className="size-4" />}
                label={t("synbot:detailsModel")}
                title={engine.label}
              />
            }
          />
        );
      case "approvals":
        return (
          <Menu
            key={action}
            label={t("synbot:detailsApprovals")}
            items={autonomyMenuItems(choices, form.autonomy, (value) =>
              update({ autonomy: value }),
            )}
            place="below-start"
            trigger={
              <Tile
                icon={autonomy?.glyph}
                label={t("synbot:detailsApprovals")}
                title={autonomy?.label}
              />
            }
          />
        );
      case "stop":
        return (
          <Tile
            key={action}
            icon={<StopIcon className="size-4" />}
            label={t("synbot:stop")}
            disabled={stopping}
            onClick={() => stop(() => stopBots(bot))}
          />
        );
      case "pin":
      case "unpin":
        return (
          <Tile
            key={action}
            icon={
              action === "unpin" ? (
                <PinFilledIcon className="size-4" />
              ) : (
                <PinIcon className="size-4" />
              )
            }
            label={action === "unpin" ? t("synbot:unpin") : t("synbot:pin")}
            aria-pressed={action === "unpin"}
            onClick={() => update({ pinned: action === "pin" })}
          />
        );
      case "settings":
        return (
          <Tile
            key={action}
            icon={<SettingsIcon className="size-4" />}
            label={t("synbot:settings")}
            onClick={() => void navigate({ to: "/settings", search: { section: "synbot" } })}
          />
        );
    }
  };
  return (
    <div className="bot-details__tiles">
      {botDetailsActions({ ...bot, pinned: form.pinned }).map(tile)}
    </div>
  );
}

export function BotDetails({ bot }: { readonly bot: Bot }) {
  const { t, formatLocale } = useTranslation();
  const main = bot.kind === "main";
  const { form, paths, state, update, changePaths, flush } = useBotAutosave(bot);
  const taskCount = useSynbotStore(
    (store) => store.data.tasks.filter((entry) => entry.botId === bot.id).length,
  );
  const created = new Intl.DateTimeFormat(formatLocale, { day: "numeric", month: "short" }).format(
    new Date(bot.createdAt),
  );
  const quiet = [
    t("synbot:detailsCreated", { date: created }),
    ...(taskCount > 0 ? [t("synbot:detailsTasks", { count: taskCount })] : []),
  ].join(" · ");

  return (
    <div className="bot-details" role="region" aria-label={t("synbot:details")}>
      <div className="bot-details__column">
        <header className="bot-details__hero">
          {main ? (
            <BotFace bot={bot} size={80} mood={botMood(bot.status)} />
          ) : (
            <BotMascot
              shape={form.mascot.shape}
              color={form.mascot.color}
              size={80}
              mood={botMood(bot.status)}
              seed={bot.id}
            />
          )}
          <h2 className="bot-details__name">{form.name.trim() || bot.name}</h2>
          {form.role.trim() ? <p className="bot-details__role">{form.role}</p> : null}
          <p className="bot-details__quiet">{quiet}</p>
        </header>

        <ActionTiles bot={bot} form={form} update={update} />

        <p className="bot-details__status" role="status" aria-live="polite">
          {state.kind === "saving" ? t("synbot:detailsSaving") : null}
          {state.kind === "saved" ? t("synbot:detailsSaved") : null}
          {state.kind === "error" ? <span className="bot-sheet__error">{state.text}</span> : null}
          {state.kind === "conflict" ? (
            <span className="bot-sheet__error">
              {t("synbotEditor:conflict")}
              <CapsuleButton kind="normal" small onClick={flush}>
                {t("synbotEditor:reload")}
              </CapsuleButton>
            </span>
          ) : null}
        </p>

        <BotForm
          form={form}
          paths={paths}
          main={main}
          issue={botEditorIssue(form)}
          onChange={update}
          onPathsChange={changePaths}
          onTextDone={flush}
        />

        {main ? null : (
          <BotFormGroup>
            <button
              type="button"
              className="bot-details__remove"
              onClick={() => askToRemoveBot(bot)}
            >
              {t("synbotEditor:remove")}
            </button>
          </BotFormGroup>
        )}
      </div>
    </div>
  );
}
