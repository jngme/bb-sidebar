// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk";
import {
  DEFAULT_SNOOZE_PRESET_CONFIG,
  formatSnoozeWakeTime,
  parseConfiguredSnoozePresets,
  resolveConfiguredSnoozePreset,
} from "./lifecycle";

// jsdom has no scrollIntoView; Radix Select calls it when its list opens.
Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: () => {} });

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

it("formats snooze wake times only while a row's snooze list is open", async () => {
  const rows = 60;
  const Original = Intl.DateTimeFormat;
  let constructed = 0;
  Intl.DateTimeFormat = class extends Original {
    constructor(...args: ConstructorParameters<typeof Original>) {
      super(...args);
      constructed += 1;
    }
  } as typeof Intl.DateTimeFormat;
  // One clock for the row and the expected title, so a run across the weekly
  // rollover still compares the same "Next week".
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 6, 10));
  try {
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
    await waitFor(() => expect(screen.getAllByRole("combobox", { name: "Snooze thread" })).toHaveLength(rows));
    expect(constructed).toBeLessThan(rows);

    const trigger = screen.getAllByRole("combobox", { name: "Snooze thread" })[0]!;
    fireEvent.keyDown(trigger, { key: "Enter" });
    const option = await screen.findByRole("option", { name: "Next week" });
    const nextWeek = parseConfiguredSnoozePresets(DEFAULT_SNOOZE_PRESET_CONFIG)
      .find((preset) => preset.label === "Next week")!;
    expect(option.getAttribute("title")).toBe(formatSnoozeWakeTime(resolveConfiguredSnoozePreset(nextWeek)!));
    // The row still learns its list is open, so its actions stay shown while
    // the pointer is over the list.
    expect(trigger.parentElement!.className).toContain("pointer-events-auto opacity-100");
  } finally {
    vi.useRealTimers();
    Intl.DateTimeFormat = Original;
  }
});
