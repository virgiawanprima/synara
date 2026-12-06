import { expect, test } from "./synbot.ts";

test("New bot: SynBot makes it in its chat; the card validates the name and creates a working bot", async ({
  synbot,
  screen,
  browser,
  app,
}) => {
  await synbot.open();
  await screen.getByRole("button", "New bot").tap();
  // SynBot answers at the end of its own chat with a card, not a dialog.
  const card = browser.locator(".synbot-shell .new-bot-card");
  await expect(card).toBeVisible();
  await expect(screen.getByText("Here it is. Change anything you like.")).toBeVisible();
  await expect(screen.getByRole("dialog")).not.toBeVisible();
  await app.screenshot("new-bot-card");

  const name = card.getByLabel("Name");
  const create = card.getByRole("button", "Create");
  await name.fill("   ");
  await app.screenshot("new-bot-blank-name");
  await expect(create).toBeDisabled();

  const botName = `Card ${Date.now() % 100000}`;
  await name.fill(botName);
  await card.getByLabel("Role").fill("Checks the in-chat flow");
  await expect(create).toBeEnabled();
  await create.tap();

  // The card closes into one line that opens the new bot.
  const created = screen.getByRole("button", `Created ${botName}`);
  await expect(created).toBeVisible({ timeout: 30_000 });
  await expect(card).not.toBeVisible();
  await app.screenshot("new-bot-after-create");

  await expect
    .poll(async () => (await synbot.bots()).bots.map((b) => b.name), { timeout: 30_000 })
    .toContain(botName);
  const made = (await synbot.bots()).bots.find((b) => b.name === botName)!;
  // The card starts the bot on an engine the server can actually run.
  const full = (
    await synbot.rpc<{ bots: Array<{ id: string; modelSelection: { provider: string } }> }>(
      "bots.list",
    )
  ).bots.find((b) => b.id === made.id)!;
  expect(full.modelSelection.provider).toBe("grok");

  await created.tap();
  await expect(browser).toHaveURL(new RegExp(`bot=${made.id}`), { timeout: 30_000 });
  await app.screenshot("new-bot-created");
});

test("New bot: Esc puts SynBot's card away without making a bot", async ({
  synbot,
  screen,
  browser,
  app,
}) => {
  await synbot.open();
  const before = (await synbot.bots()).bots.length;
  await screen.getByRole("button", "New bot").tap();
  const card = browser.locator(".synbot-shell .new-bot-card");
  await expect(card).toBeVisible();
  await card.getByLabel("Name").fill("Never made");
  await browser.keyboard.press("Escape");
  await expect(card).not.toBeVisible();
  await app.screenshot("new-bot-card-dismissed");
  expect((await synbot.bots()).bots.length).toBe(before);
});

test("New bot: another computer's page still goes on in the dialog from the Bot step", async ({
  synbot,
  screen,
  browser,
  app,
}) => {
  await synbot.open();
  // `?new=bot`: step one already chose this computer on another computer's SynBot page.
  await browser.evaluate(async () => {
    (await import("/src/appNavigation.ts")).appHistory.push("/synbot?new=bot");
    return null;
  });
  const dialog = screen.getByRole("dialog");
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await app.screenshot("new-bot-dialog-bot-step");

  const name = dialog.getByLabel("Name");
  const proceed = dialog.getByRole("button", "Continue");
  await name.fill("   ");
  await expect(proceed).toBeDisabled();

  const botName = `Dialog ${Date.now() % 100000}`;
  await name.fill(botName);
  await dialog.getByLabel("Role").fill("Checks the dialog flow");
  await expect(proceed).toBeEnabled();
  await proceed.tap();
  await app.screenshot("new-bot-dialog-start-step");

  const createButton = dialog.getByRole("button", `Create ${botName}`);
  await expect(createButton).toBeVisible();
  await createButton.tap();
  await expect
    .poll(async () => (await synbot.bots()).bots.map((b) => b.name), { timeout: 30_000 })
    .toContain(botName);
  await app.screenshot("new-bot-dialog-created");
});

test("New bot: a name at the 80-character limit keeps the sidebar and header readable", async ({
  synbot,
  browser,
  app,
}) => {
  const longName = `Very long bot name ${"x".repeat(200)}`.slice(0, 80);
  const bot = await synbot.bot({ name: longName });
  await synbot.open(bot);
  await app.screenshot("long-name");
  const overflow = await browser.evaluate(() => ({
    page: document.documentElement.scrollWidth - window.innerWidth,
    nav: (() => {
      const nav = document.querySelector('nav[aria-label="My bots"]');
      return nav ? nav.scrollWidth - nav.clientWidth : 0;
    })(),
  }));
  expect(overflow.page).toBeLessThanOrEqual(0);
  expect(overflow.nav).toBeLessThanOrEqual(0);
});
