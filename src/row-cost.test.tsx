// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk";

// Each mounted `experimental_useSidebarThreads` derives titles across the whole
// thread list, so rows must not call it. Count the calls by wrapping the test
// runtime's hook before the plugin binds to it.
const hookCalls = { count: 0 };
const app = await loadPluginApp(async () => {
  const host = globalThis as unknown as {
    __bbPluginRuntime: { pluginSdkApp: Record<string, unknown> };
  };
  const sdk = host.__bbPluginRuntime.pluginSdkApp;
  const original = sdk.experimental_useSidebarThreads as () => unknown;
  host.__bbPluginRuntime.pluginSdkApp = {
    ...sdk,
    experimental_useSidebarThreads() {
      hookCalls.count += 1;
      return original();
    },
  };
  return import("../app");
});
const inbox = app.threadLists[0]!;

afterEach(cleanup);

function thread(index: number): PluginSidebarThread {
  return {
    id: `thr_${index}`,
    projectId: "proj_1",
    title: `Thread ${index}`,
    titleFallback: null,
    parentThreadId: null,
    sectionId: null,
    originKind: null,
    originPluginId: null,
    providerId: "codex",
    hasPendingInteraction: false,
    activity: { workflows: 0, backgroundAgents: 0, backgroundCommands: 0, planMode: 0, goals: 0 },
    indicator: "none",
    indicatorLabel: null,
    isUnread: false,
    isPinned: false,
    isArchived: false,
    environment: null,
    host: null,
    createdAt: 100 + index,
    updatedAt: 100 + index,
    lastReadAt: 100 + index,
    latestAttentionAt: 100 + index,
  };
}

it("reads the sidebar's threads once for the list, not once per row", async () => {
  const rows = 60;
  hookCalls.count = 0;
  renderSlot(inbox, {
    activeThreadId: null,
    activeProjectId: null,
    isCompactViewport: false,
    onNavigate: () => {},
    searchQuery: "",
    Original: () => null,
  }, {
    sidebarThreads: {
      status: "ready",
      threads: Array.from({ length: rows }, (_, index) => thread(index)),
      projects: [{ id: "proj_1", name: "bb", isPersonal: false }],
    },
    rpc: { listLifecycle: () => ({ rows: [] }) },
  });
  await waitFor(() => expect(screen.getAllByRole("link", { name: /^Thread \d+$/ })).toHaveLength(rows));
  expect(hookCalls.count).toBeLessThan(rows);
});
