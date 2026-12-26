// Pull request lookups for the automatic settle pass, batched through the
// GitHub PR Status plugin.
//
// `environments.pullRequest` is a retired shim over the same plugin that sends
// one environment per call. A plugin caller gets a row no older than 10
// seconds, so one call per environment meant one GitHub check and one host
// round trip per environment. A keyed read takes up to 200 environments and lets the plugin
// group the checks per machine.
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import type { AutoSettlePullRequest } from "./auto-settle";

const GITHUB_PR_STATUS_PLUGIN_ID = "bb--github-pr-status";
/** The plugin's `pullRequests` input accepts at most this many keys. */
export const PULL_REQUEST_BATCH_SIZE = 200;

const rowsSchema = z.record(z.string(), z.unknown());
const availableRowSchema = z.object({
  outcome: z.literal("available"),
  pullRequest: z.object({
    state: z.enum(["closed", "draft", "merged", "open"]),
    updatedAt: z.string(),
  }),
});

/**
 * One plugin row as the policy sees it. Anything that is neither a readable
 * PR nor a definite "no PR" is unknown, so the policy keeps the thread where
 * it is rather than settling on a guess.
 */
export function toAutoSettlePullRequest(row: unknown): AutoSettlePullRequest {
  const available = availableRowSchema.safeParse(row);
  if (available.success) {
    return {
      outcome: "available",
      state: available.data.pullRequest.state,
      updatedAt: available.data.pullRequest.updatedAt,
    };
  }
  if (
    typeof row === "object" &&
    row !== null &&
    (row as { outcome?: unknown }).outcome === "absent"
  ) {
    return { outcome: "absent" };
  }
  return { outcome: "unknown" };
}

export interface PullRequestLookupResult {
  calls: number;
  /** Batches that threw; their environments read as unknown. */
  failedBatches: number;
  pullRequests: Map<string, AutoSettlePullRequest>;
}

/**
 * Batches run one after another: each one already fans out across machines
 * inside the plugin, and a pass of a few hundred environments is two calls.
 */
export async function loadAutoSettlePullRequests(
  bb: BbPluginApi,
  environmentIds: readonly string[],
): Promise<PullRequestLookupResult> {
  const pullRequests = new Map<string, AutoSettlePullRequest>();
  let calls = 0;
  let failedBatches = 0;
  for (
    let start = 0;
    start < environmentIds.length;
    start += PULL_REQUEST_BATCH_SIZE
  ) {
    const keys = environmentIds.slice(start, start + PULL_REQUEST_BATCH_SIZE);
    calls += 1;
    try {
      const rows = await bb.sdk.plugins.callRpc({
        pluginId: GITHUB_PR_STATUS_PLUGIN_ID,
        method: "pullRequests",
        input: { keys },
        outputSchema: rowsSchema,
      });
      for (const key of keys) {
        pullRequests.set(key, toAutoSettlePullRequest(rows[key]));
      }
    } catch (error) {
      failedBatches += 1;
      // Plugin disabled, missing or failing: no evidence either way.
      bb.log.warn(
        `Pull request lookup for ${keys.length} environments failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      for (const key of keys) pullRequests.set(key, { outcome: "unknown" });
    }
  }
  return { calls, failedBatches, pullRequests };
}
