import { describe, expect, it } from "vitest";

import { delegationStateKey, delegationTone, queueReasonKey, resultHeadKey } from "./stateWords";

describe("queueReasonKey", () => {
  it("says why a task is queued in the user's words, never the server's raw string", () => {
    expect(queueReasonKey("Waiting for an available worker slot")).toBe("synbot:queue_waitingSlot");
    expect(queueReasonKey("Resume this hub before starting work")).toBe("synbot:queue_resumeBot");
    expect(queueReasonKey("Link this repository before starting")).toBe("synbot:queue_linkProject");
    expect(queueReasonKey("Something new from the server")).toBe("synbot:task_queued");
    expect(queueReasonKey(null)).toBe("synbot:task_queued");
  });
});

describe("hand-off words", () => {
  it("never calls a failed or stopped hand-off finished", () => {
    expect(resultHeadKey("completed")).toBe("synbot:result_finished");
    expect(resultHeadKey("failed")).toBe("synbot:result_failed");
    expect(resultHeadKey("cancelled")).toBe("synbot:result_stopped");
    expect(resultHeadKey("working")).toBeNull();
    expect(delegationTone("completed")).toBe("good");
    expect(delegationTone("failed")).toBe("bad");
    expect(delegationTone("cancelled")).toBe("muted");
    expect(delegationStateKey("failed")).toBe("synbot:delegation_failed");
  });
});
