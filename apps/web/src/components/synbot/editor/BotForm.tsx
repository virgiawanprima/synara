// FILE: BotForm.tsx
// Purpose: A bot's settings as grouped inset sections (iOS's Settings): its instructions, how it
//          works (chat engine, task engine, what it does with new work, pinned skills), where it
//          works (projects and folders) and its name and look (name, role, outfit and color).
//          SynBot keeps its fixed name, role, scope and look, so it shows only the first two
//          groups and a line on its scope. The form is controlled: the bot's details save each
//          change on their own (BotDetails.tsx); text fields report `text` changes so the caller
//          can wait for a pause in typing, and `onTextDone` when the field loses focus.
// Layer: SynBot editor UI
// Exports: BotForm, BotFormGroup

import {
  BOT_INSTRUCTIONS_MAX_LENGTH,
  BOT_NAME_MAX_LENGTH,
  BOT_ROLE_MAX_LENGTH,
} from "@synara/contracts";
import type { ReactNode } from "react";

import { useTranslation } from "~/i18n";

import { Field, TextField } from "../kit/controls";
import type { BotEditorForm, BotEditorIssue } from "./botEditor.logic";
import {
  AutonomyField,
  BotFieldRows,
  EngineField,
  FoldersField,
  ProjectsField,
  SkillsField,
} from "./BotFields";
import { MascotPicker } from "./MascotPicker";
import { useBotProjects } from "./useBotProjects";
import "./bots.css";

/** A titled inset group: a small title over a card. */
export function BotFormGroup({
  title,
  footer,
  className,
  children,
}: {
  readonly title?: string;
  /** A quiet line under the card. */
  readonly footer?: ReactNode;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="bot-form__group">
      {title ? <h3 className="bot-form__title">{title}</h3> : null}
      <div className={className ? `bot-form__card ${className}` : "bot-form__card"}>{children}</div>
      {footer ? <div className="bot-form__footer">{footer}</div> : null}
    </section>
  );
}

export function BotForm({
  form,
  paths,
  main,
  issue,
  onChange,
  onPathsChange,
  onTextDone,
}: {
  readonly form: BotEditorForm;
  /** The folders as typed (comma-separated). */
  readonly paths: string;
  /** SynBot: its name, role, scope and look stay fixed. */
  readonly main: boolean;
  readonly issue: BotEditorIssue | null;
  readonly onChange: (patch: Partial<BotEditorForm>, text?: boolean) => void;
  readonly onPathsChange: (paths: string) => void;
  readonly onTextDone: () => void;
}) {
  const { t } = useTranslation();
  const projects = useBotProjects();
  return (
    <>
      <BotFormGroup title={t("synbotEditor:instructions")} className="bot-form__card--text">
        <textarea
          className="bot-form__instructions"
          value={form.instructions}
          maxLength={BOT_INSTRUCTIONS_MAX_LENGTH}
          rows={3}
          placeholder={t("synbotEditor:instructionsPlaceholder")}
          aria-label={t("synbotEditor:instructions")}
          onChange={(event) => onChange({ instructions: event.target.value }, true)}
          onBlur={onTextDone}
        />
        <p className="bot-form__hint">{t("synbotEditor:instructionsAutosave")}</p>
      </BotFormGroup>

      <BotFormGroup title={t("synbotEditor:howItWorks")} className="bot-form__card--rows">
        <BotFieldRows>
          <EngineField
            label={t("synbotEditor:engine")}
            selection={form.modelSelection}
            onChange={(modelSelection) => onChange({ modelSelection })}
          />
          <EngineField
            label={t("synbotEditor:taskEngine")}
            selection={form.taskModelSelection ?? form.modelSelection}
            onChange={(taskModelSelection) => onChange({ taskModelSelection })}
            sameAs={{
              checked: form.taskModelSelection === null,
              label: t("synbotEditor:sameTaskEngine"),
              onSelect: () => onChange({ taskModelSelection: null }),
            }}
          />
          <AutonomyField value={form.autonomy} onChange={(autonomy) => onChange({ autonomy })} />
          <SkillsField
            value={form.pinnedSkills}
            onChange={(pinnedSkills) => onChange({ pinnedSkills })}
          />
        </BotFieldRows>
      </BotFormGroup>

      {main ? (
        <p className="bot-form__note">{t("synbotEditor:mainScope")}</p>
      ) : (
        <BotFormGroup
          title={t("synbotEditor:whereItWorks")}
          className="bot-form__card--rows"
          footer={
            issue === "projects-required" ? (
              <span className="bot-sheet__error" role="alert">
                {t("synbotEditor:projectsRequired")}
              </span>
            ) : (
              t("synbotEditor:startHint")
            )
          }
        >
          <BotFieldRows>
            <ProjectsField form={form} projects={projects} onChange={onChange} />
            <div className="bot-form__inset">
              <FoldersField value={paths} onChange={onPathsChange} onBlur={onTextDone} />
            </div>
          </BotFieldRows>
        </BotFormGroup>
      )}

      {main ? (
        <p className="bot-form__note">{t("synbotEditor:mainDescription")}</p>
      ) : (
        <BotFormGroup
          title={t("synbotEditor:lookSection")}
          footer={
            issue === "name-required" ? (
              <span className="bot-sheet__error" role="alert">
                {t("synbotEditor:nameRequired")}
              </span>
            ) : null
          }
        >
          <div className="bot-sheet__pair">
            <Field title={t("synbotEditor:name")}>
              <TextField
                value={form.name}
                onChange={(name) => onChange({ name }, true)}
                onBlur={onTextDone}
                placeholder={t("synbotEditor:namePlaceholder")}
                maxLength={BOT_NAME_MAX_LENGTH}
                invalid={issue === "name-required"}
                aria-label={t("synbotEditor:name")}
              />
            </Field>
            <Field title={t("synbotEditor:role")}>
              <TextField
                value={form.role}
                onChange={(role) => onChange({ role }, true)}
                onBlur={onTextDone}
                placeholder={t("synbotEditor:rolePlaceholder")}
                maxLength={BOT_ROLE_MAX_LENGTH}
                aria-label={t("synbotEditor:role")}
              />
            </Field>
          </div>
          <MascotPicker mascot={form.mascot} onChange={(mascot) => onChange({ mascot })} />
        </BotFormGroup>
      )}
    </>
  );
}
