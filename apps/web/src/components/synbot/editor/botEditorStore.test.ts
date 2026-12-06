import { afterEach, describe, expect, it } from "vitest";

import { opensNewBotInChat, useBotEditor } from "./botEditorStore";

afterEach(() => {
  useBotEditor.setState(useBotEditor.getInitialState(), true);
});

describe("opensNewBotInChat", () => {
  it("takes only a plain New bot, and only while SynBot's chat can show it", () => {
    expect(opensNewBotInChat({ chatHost: true })).toBe(true);
    expect(opensNewBotInChat({ chatHost: false })).toBe(false);
    expect(opensNewBotInChat({ chatHost: true, template: "Frontend" })).toBe(false);
    expect(opensNewBotInChat({ chatHost: true, template: "crew" })).toBe(false);
    expect(opensNewBotInChat({ chatHost: true, startAt: "bot" })).toBe(false);
  });
});

describe("useBotEditor.openCreate", () => {
  it("marks a plain New bot for SynBot's chat while the page hosts it", () => {
    useBotEditor.getState().setChatHost(true);
    useBotEditor.getState().openCreate();
    expect(useBotEditor.getState().target).toEqual({
      mode: "create",
      template: null,
      inChat: true,
    });
  });

  it("keeps the dialog for templates, another computer's page and without the chat", () => {
    useBotEditor.getState().openCreate();
    expect(useBotEditor.getState().target).toEqual({ mode: "create", template: null });

    useBotEditor.getState().setChatHost(true);
    useBotEditor.getState().openCreate({ template: "crew" });
    expect(useBotEditor.getState().target).toEqual({ mode: "create", template: "crew" });
    useBotEditor.getState().openCreate({ startAt: "bot" });
    expect(useBotEditor.getState().target).toEqual({
      mode: "create",
      template: null,
      startAt: "bot",
    });
  });
});
