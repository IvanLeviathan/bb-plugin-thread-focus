import { useEffect, useRef, useState } from "react";
import { useSdk } from "@get-bb/plugin-sdk/app";
import type { experimental_useSidebarThreads as useSidebarThreads } from "@get-bb/plugin-sdk/app";
import { latestMessageTime } from "./model.mjs";

type SidebarThread = ReturnType<typeof useSidebarThreads>["threads"][number];

type CacheEntry = { revision: string; time: number | null; minute: number };
const CACHE_KEY = "thread-focus.message-times.v1";
const MAX_CACHE_ENTRIES = 600;

function readCache(): Map<string, CacheEntry> {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return new Map();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Map();
    const map = new Map<string, CacheEntry>();
    for (const item of parsed) {
      if (Array.isArray(item) && typeof item[0] === "string" && item[1] && typeof item[1] === "object") {
        const entry = item[1] as Partial<CacheEntry>;
        if (typeof entry.revision === "string" && (typeof entry.time === "number" || entry.time === null) && typeof entry.minute === "number") {
          map.set(item[0], { revision: entry.revision, time: entry.time, minute: entry.minute });
        }
      }
    }
    return map;
  } catch {
    return new Map();
  }
}

function writeCache(map: Map<string, CacheEntry>) {
  try {
    const entries = Array.from(map.entries());
    const trimmed = entries.length > MAX_CACHE_ENTRIES ? entries.slice(-MAX_CACHE_ENTRIES) : entries;
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(trimmed));
  } catch { /* Private browsing or quota limits. */ }
}

/** Fetch one deferred tail segment, once per thread revision, without reading whole histories. */
export function useMessageTimes(threads: readonly SidebarThread[], now: number, enabled: boolean) {
  const sdk = useSdk();
  const cache = useRef<Map<string, CacheEntry> | null>(null);
  if (cache.current === null) cache.current = readCache();
  const [times, setTimes] = useState<ReadonlyMap<string, number | null>>(
    () => new Map(Array.from(cache.current!, ([id, entry]) => [id, entry.time])),
  );
  const visible = enabled ? threads.filter(thread => !thread.isHidden) : [];
  // Execution transitions cover messages sent to a running/idle thread; metadata
  // edits and read receipts are deliberately excluded from the message clock.
  const revision = visible.map(thread => `${thread.id}:${thread.latestAttentionAt}:${thread.status}`).sort().join("|");

  useEffect(() => {
    if (!enabled) return;
    const store = cache.current!;
    const controller = new AbortController();
    const minute = Math.floor(now / 60_000);
    const candidates = visible.map(thread => ({ threadId: thread.id, revision: `${thread.latestAttentionAt}:${thread.status}`, busy: ["starting", "active", "stopping"].includes(thread.status) }))
      .filter(thread => {
        const entry = store.get(thread.threadId);
        return entry?.revision !== thread.revision || (thread.busy && entry.minute !== minute);
      });
    const ids = new Set(visible.map(thread => thread.id));
    let dirty = false;
    for (const id of store.keys()) {
      if (!ids.has(id)) {
        store.delete(id);
        dirty = true;
      }
    }
    let flushTimer: number | null = null;
    function flush() {
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
        flushTimer = null;
      }
      if (!dirty || controller.signal.aborted) return;
      dirty = false;
      writeCache(store);
      setTimes(new Map(Array.from(store, ([id, entry]) => [id, entry.time])));
    }
    function scheduleFlush() {
      dirty = true;
      if (flushTimer === null) flushTimer = window.setTimeout(flush, 150);
    }
    if (dirty && candidates.length === 0) flush();
    let index = 0;
    async function worker() {
      while (!controller.signal.aborted && index < candidates.length) {
        const thread = candidates[index++];
        try {
          const timeline = await sdk.threads.timeline({ threadId: thread.threadId, segmentLimit: "1", deferContent: "true", includeNestedRows: "false", summaryOnly: "false", signal: controller.signal });
          if (controller.signal.aborted) return;
          const time = latestMessageTime(timeline.rows);
          store.set(thread.threadId, { revision: thread.revision, time, minute });
          scheduleFlush();
        } catch {
          // Keep any previous timestamp and retry on the next minute or revision.
          // An unavailable timestamp is rendered as a dash, never as thread.updatedAt.
          if (controller.signal.aborted) return;
        }
      }
    }
    if (candidates.length) {
      void Promise.all(Array.from({ length: Math.min(3, candidates.length) }, worker)).then(flush);
    }
    return () => {
      controller.abort();
      if (flushTimer !== null) window.clearTimeout(flushTimer);
    };
  }, [sdk, revision, now, enabled]);

  return times;
}
