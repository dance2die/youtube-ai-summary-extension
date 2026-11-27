import { useCallback, useEffect, useState } from "react";
import {
  EMPTY_SESSION_QUEUE,
  SESSION_QUEUE_STORAGE_KEY,
} from "../shared/queue-store";
import type { ExtensionMessage, SessionQueueState } from "../shared/types";

function normalizeQueueState(raw: unknown): SessionQueueState {
  if (!raw || typeof raw !== "object") {
    return { jobs: [], activeJobId: null };
  }
  const candidate = raw as Partial<SessionQueueState>;
  if (!Array.isArray(candidate.jobs)) {
    return { jobs: [], activeJobId: null };
  }
  return {
    jobs: candidate.jobs,
    activeJobId:
      typeof candidate.activeJobId === "string" ? candidate.activeJobId : null,
  };
}

export interface UseSessionQueueResult {
  queue: SessionQueueState;
  deleteJob: (jobId: string) => void;
  clearAll: () => void;
}

export function useSessionQueue(): UseSessionQueueResult {
  const [queue, setQueue] = useState<SessionQueueState>(EMPTY_SESSION_QUEUE);

  useEffect(() => {
    if (typeof chrome === "undefined" || !chrome.storage?.session) {
      return;
    }

    let cancelled = false;

    void chrome.storage.session
      .get(SESSION_QUEUE_STORAGE_KEY)
      .then((data) => {
        if (cancelled) return;
        setQueue(normalizeQueueState(data?.[SESSION_QUEUE_STORAGE_KEY]));
      })
      .catch(() => {
        // Ignore storage read errors in restricted contexts.
      });

    const handleStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
    ) => {
      if (SESSION_QUEUE_STORAGE_KEY in changes) {
        setQueue(normalizeQueueState(changes[SESSION_QUEUE_STORAGE_KEY]?.newValue));
      }
    };

    chrome.storage.session.onChanged?.addListener(handleStorageChange);

    return () => {
      cancelled = true;
      chrome.storage.session.onChanged?.removeListener(handleStorageChange);
    };
  }, []);

  const deleteJob = useCallback((jobId: string) => {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
      return;
    }
    const message: ExtensionMessage = { type: "DELETE_JOB", jobId };
    void Promise.resolve(chrome.runtime.sendMessage(message)).catch(() => {
      // Background worker may be waking up or unavailable.
    });
  }, []);

  const clearAll = useCallback(() => {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
      return;
    }
    const message: ExtensionMessage = { type: "CLEAR_SESSION_QUEUE" };
    void Promise.resolve(chrome.runtime.sendMessage(message)).catch(() => {
      // Background worker may be waking up or unavailable.
    });
  }, []);

  return { queue, deleteJob, clearAll };
}
