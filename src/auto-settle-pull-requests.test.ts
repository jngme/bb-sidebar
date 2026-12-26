import { describe, expect, it } from "vitest";
import { toAutoSettlePullRequest } from "./auto-settle-pull-requests";

describe("toAutoSettlePullRequest", () => {
  it("keeps the state and update time of a readable PR", () => {
    expect(toAutoSettlePullRequest({
      outcome: "available",
      pullRequest: { number: 3, state: "merged", updatedAt: "2026-12-26T00:00:00Z", title: "x" },
    })).toEqual({ outcome: "available", state: "merged", updatedAt: "2026-12-26T00:00:00Z" });
  });

  it("reads a definite no-PR answer as absent", () => {
    expect(toAutoSettlePullRequest({ outcome: "absent" })).toEqual({ outcome: "absent" });
  });

  it.each([
    ["an unavailable machine", { outcome: "unavailable", message: "offline" }],
    ["a missing row", undefined],
    ["an unexpected PR state", { outcome: "available", pullRequest: { state: "queued", updatedAt: "x" } }],
  ])("reads %s as unknown", (_, row) => {
    expect(toAutoSettlePullRequest(row)).toEqual({ outcome: "unknown" });
  });
});
