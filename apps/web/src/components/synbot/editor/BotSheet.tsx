// FILE: BotSheet.tsx
// Purpose: The bot editor's host (HoloBot's bots/BotSheetHost.tsx), mounted on the SynBot page
//          and in Settings → SynBot and opened with `useBotEditor`. A new bot is made in steps
//          (NewBotDialog; a new bot made in SynBot's chat is drawn there instead, so the host
//          stays out of the way); the coding team in one sheet that makes its missing bots at
//          once (each from its template, on the engine chosen there; a request id per submit,
//          reused when the same submit is retried). Edit opens the bot's details in place of its
//          chat (`?info=1`, BotDetails.tsx) instead of a dialog.
// Layer: SynBot editor UI
// Exports: BotSheetHost

import { type Bot } from "@synara/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { describeErrorMessage } from "@synara/shared/errorMessages";

import { resolveSaveAttemptRequestId } from "~/components/chat/group/groupSettingsDialog.logic";
import { useTranslation } from "~/i18n";
import { readWorkspaceFrame } from "~/lib/hosts/workspaceFrame";
import { readNativeApi } from "~/nativeApi";
import { botDetailsSearch } from "~/components/synbot/synbotNav";
import { startSynbotLiveSync, useSynbotStore } from "~/synbot/synbotStore";

import { Dialog } from "../kit/Dialog";
import { CapsuleButton } from "../kit/controls";
import { BotMascot } from "../kit/Mascot";
import { SynbotConfirmDialog } from "../SynbotConfirmDialog";
import {
  BOT_EDITOR_CREW_TEMPLATE,
  availableBotTemplates,
  crewCreateInputs,
  missingCrewTemplates,
} from "./botEditor.logic";
import { useBotEditor } from "./botEditorStore";
import { BotFieldRows, EngineField } from "./BotFields";
import { BotTemplateChip } from "./BotTemplateChip";
import { NewBotDialog } from "./NewBotDialog";
import { useBotDefaultEngine } from "./useBotDefaultEngine";
import "./bots.css";

/** Mount once (the SynBot page, Settings → SynBot); open it with `useBotEditor`. Inside a
 * workspace frame, where the app root's SynbotDesktopBridge is not mounted, it also shows
 * SynBot's confirmation. */
export function BotSheetHost() {
  return (
    <>
      <BotSheetSwitch />
      {readWorkspaceFrame() ? <SynbotConfirmDialog /> : null}
    </>
  );
}

function BotSheetSwitch() {
  const open = useBotEditor((store) => store.open);
  const target = useBotEditor((store) => store.target);
  const session = useBotEditor((store) => store.session);
  const close = useBotEditor((store) => store.close);
  const status = useSynbotStore((store) => store.status);
  const bots = useSynbotStore((store) => store.data.bots);
  const navigate = useNavigate();
  const editing = open && target?.mode === "edit" ? target.botId : null;
  const editBot = editing ? (bots.find((entry) => entry.id === editing) ?? null) : null;
  const editMissing = editing !== null && status === "ready" && editBot === null;

  useEffect(() => {
    startSynbotLiveSync();
  }, []);
  // Edit shows the bot's details in place of its chat; a bot removed meanwhile just closes.
  useEffect(() => {
    if (editBot) {
      close();
      void navigate({ to: "/synbot", search: botDetailsSearch(editBot) });
    } else if (editMissing) {
      close();
    }
  }, [close, editBot, editMissing, navigate]);

  if (!open || !target || target.mode === "edit") return null;
  // A new bot made in SynBot's chat is drawn in the chat itself.
  if ("inChat" in target && target.inChat === true) return null;
  if (target.template?.toLowerCase() === BOT_EDITOR_CREW_TEMPLATE.toLowerCase()) {
    return <CrewSheet key={session} bots={bots} onClose={close} />;
  }
  return <NewBotDialog key={session} target={target} bots={bots} onClose={close} />;
}

/** The coding team: the missing crew members at once, on one engine. Picking a single template
 * goes on in New bot's steps. */
function CrewSheet({
  bots,
  onClose,
}: {
  readonly bots: readonly Bot[];
  readonly onClose: () => void;
}) {
  const { t, formatLocale } = useTranslation();
  const defaultEngine = useBotDefaultEngine();
  /** The team follows the default engine until one is picked. */
  const [picked, setPicked] = useState<typeof defaultEngine | null>(null);
  const modelSelection = picked ?? defaultEngine;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The last failed create: a retry of the same payload reuses its request id.
  const failedAttemptRef = useRef<{ requestId: string; fingerprint: string } | null>(null);
  useEffect(() => {
    useBotEditor.getState().setBusy(saving);
    return () => useBotEditor.getState().setBusy(false);
  }, [saving]);

  const crew = missingCrewTemplates(bots);
  const names = new Intl.ListFormat(formatLocale).format(crew.map((entry) => entry.name));

  const save = async () => {
    if (saving || crew.length === 0) return;
    const api = readNativeApi();
    if (!api) {
      setError(t("synbotEditor:unavailable"));
      return;
    }
    const fingerprint = JSON.stringify({ crew: true, modelSelection });
    const requestId = resolveSaveAttemptRequestId({
      failed: failedAttemptRef.current,
      fingerprint,
    });
    setSaving(true);
    setError(null);
    try {
      const store = useSynbotStore.getState();
      for (const input of crewCreateInputs({ bots, modelSelection, requestId })) {
        store.applyEvent({ type: "bot-upserted", bot: await api.bots.create(input) });
      }
      failedAttemptRef.current = null;
      setSaving(false);
      onClose();
    } catch (cause) {
      failedAttemptRef.current = { requestId, fingerprint };
      setError(describeErrorMessage(cause, String(cause)));
      setSaving(false);
    }
  };

  const footer = (
    <div className="bot-sheet__footer">
      {error ? (
        <span className="bot-sheet__error" role="alert">
          {error}
        </span>
      ) : null}
      <span className="bot-sheet__spacer" />
      <CapsuleButton kind="ghost" compact disabled={saving} onClick={onClose}>
        {t("common:form_cancel")}
      </CapsuleButton>
      <CapsuleButton
        kind="primary"
        compact
        disabled={saving || crew.length === 0}
        onClick={() => void save()}
      >
        {t("synbotEditor:createCrew", { count: crew.length })}
      </CapsuleButton>
    </div>
  );

  return (
    <Dialog
      open
      onClose={() => !saving && onClose()}
      closable={!saving}
      title={t("synbotEditor:crewTitle")}
      wide
      footer={footer}
    >
      <div className="bot-sheet">
        <div className="bot-sheet__templates" role="group" aria-label={t("synbotEditor:startFrom")}>
          <span className="bot-sheet__label">{t("synbotEditor:startFrom")}</span>
          {availableBotTemplates(bots).map((template) => (
            <BotTemplateChip
              key={template.name}
              template={template}
              chosen={false}
              size="small"
              onPick={() => useBotEditor.getState().openCreate({ template: template.name })}
            />
          ))}
        </div>
        <p className="bot-sheet__hint">
          {crew.length === 0
            ? t("synbotEditor:crewComplete")
            : t("synbotEditor:crewDescription", { names })}
        </p>
        <ul className="bot-sheet__crew">
          {crew.map((template) => (
            <li key={template.name} className="bot-sheet__crew-row">
              <BotMascot shape={template.mascot.shape} color={template.mascot.color} size={28} />
              <span className="bot-sheet__crew-text">
                <span className="bot-sheet__crew-name">{template.name}</span>
                <span className="bot-sheet__hint">{template.role}</span>
              </span>
            </li>
          ))}
        </ul>
        <BotFieldRows>
          <EngineField
            label={t("synbotEditor:engine")}
            selection={modelSelection}
            onChange={setPicked}
          />
        </BotFieldRows>
        <p className="bot-sheet__hint">{t("synbotEditor:modelHint")}</p>
      </div>
    </Dialog>
  );
}
