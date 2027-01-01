import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { PluginSidebarProject, PluginSidebarThread } from "@get-bb/plugin-sdk/app";

/**
 * The sidebar's threads and projects, read once by the list that renders the
 * rows. Each mounted `experimental_useSidebarThreads` derives titles across
 * the whole thread list, so rows read this context instead of the hook.
 */
export type SharedSidebarThreads = {
  threads: readonly PluginSidebarThread[];
  projects: readonly PluginSidebarProject[];
  /** Child thread IDs by parent ID, built once per thread list. */
  childIdsByParent: ReadonlyMap<string, readonly string[]>;
};

const SharedSidebarThreadsContext = createContext<SharedSidebarThreads | null>(null);

export function SharedSidebarThreadsProvider({
  threads,
  projects,
  children,
}: {
  threads: readonly PluginSidebarThread[];
  projects: readonly PluginSidebarProject[];
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({ threads, projects, childIdsByParent: childIdsByParent(threads) }),
    [threads, projects],
  );
  return (
    <SharedSidebarThreadsContext.Provider value={value}>
      {children}
    </SharedSidebarThreadsContext.Provider>
  );
}

export function useSharedSidebarThreads(): SharedSidebarThreads {
  const shared = useContext(SharedSidebarThreadsContext);
  if (shared === null) {
    throw new Error("Thread rows render inside SharedSidebarThreadsProvider.");
  }
  return shared;
}

function childIdsByParent(
  threads: readonly PluginSidebarThread[],
): Map<string, string[]> {
  const children = new Map<string, string[]>();
  for (const thread of threads) {
    if (!thread.parentThreadId) continue;
    const siblings = children.get(thread.parentThreadId);
    if (siblings) siblings.push(thread.id);
    else children.set(thread.parentThreadId, [thread.id]);
  }
  return children;
}

/** Every thread below `rootId`, at any depth. */
export function countDescendants(
  rootId: string,
  childIds: ReadonlyMap<string, readonly string[]>,
): number {
  let count = 0;
  const seen = new Set([rootId]);
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    for (const childId of childIds.get(id) ?? []) {
      if (seen.has(childId)) continue;
      seen.add(childId);
      count += 1;
      stack.push(childId);
    }
  }
  return count;
}
