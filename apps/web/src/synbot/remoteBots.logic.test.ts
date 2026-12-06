import { ProjectId } from "@synara/contracts";
import { describe, expect, it } from "vitest";

import { remoteBotPath, remoteSelection } from "./remoteBots.logic";

describe("remote bots", () => {
  it("opens SynBot without a bot and any other bot by id", () => {
    expect(remoteBotPath({ id: ProjectId.makeUnsafe("main"), kind: "main" })).toBe("/synbot");
    expect(remoteBotPath({ id: ProjectId.makeUnsafe("b 1"), kind: "bot" })).toBe(
      "/synbot?bot=b%201",
    );
  });

  it("reads which remote bot the page shows", () => {
    const search = new URLSearchParams({ environment: "env-1", path: "/synbot?bot=b%201" });
    expect(remoteSelection("/remote", search.toString())).toEqual({
      environmentId: "env-1",
      botId: "b 1",
    });
    expect(
      remoteSelection(
        "/remote",
        new URLSearchParams({ environment: "e", path: "/synbot" }).toString(),
      ),
    ).toEqual({ environmentId: "e", botId: null });
    expect(
      remoteSelection("/remote", new URLSearchParams({ environment: "e", path: "/t1" }).toString()),
    ).toBeNull();
    expect(remoteSelection("/synbot", "")).toBeNull();
  });
});
