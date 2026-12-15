"use client";

// Stock movements recorded without a connection wait here, on this phone,
// and are sent when it's back (components/ui/OfflineSync.tsx).
// Each keeps the batch id made in the stock dialog, so sending it again
// never counts it twice (record_movement, migration 11).

export interface RecordMovementArgs {
  p_batch_id: string;
  p_type: "in" | "out" | "transfer";
  p_from: string | null;
  p_to: string | null;
  p_items: { product_id: string; quantity: number }[];
  p_notes: string;
}

export interface PendingMovement {
  args: RecordMovementArgs;
  summary: string; // "Recorded 7 bags of Garri into Main Store"
  userId: string; // only the person who recorded it can send it
  savedAt: string;
  error?: string; // set when the server refused it (needs a decision)
}

const KEY = "registrar.pendingMovements";
export const QUEUE_CHANGED = "registrar:queue-changed";
// Fired after saved movements reach the server, so pages can refresh
export const DATA_CHANGED = "registrar:data-changed";

export function readQueue(): PendingMovement[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function writeQueue(q: PendingMovement[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(q));
  } catch {}
  window.dispatchEvent(new Event(QUEUE_CHANGED));
}

export function enqueueMovement(item: PendingMovement) {
  const q = readQueue().filter((x) => x.args.p_batch_id !== item.args.p_batch_id);
  writeQueue([...q, item]);
}

export function removeFromQueue(batchId: string) {
  writeQueue(readQueue().filter((x) => x.args.p_batch_id !== batchId));
}

export function clearFailed(batchId: string) {
  writeQueue(
    readQueue().map((x) =>
      x.args.p_batch_id === batchId ? { ...x, error: undefined } : x,
    ),
  );
}

export function markFailed(batchId: string, error: string) {
  writeQueue(
    readQueue().map((x) => (x.args.p_batch_id === batchId ? { ...x, error } : x)),
  );
}

// No connection, or the request never got an answer
export function isNetworkError(message?: string) {
  return (
    !navigator.onLine ||
    /fetch|network|load failed|timed? ?out|aborted/i.test(message || "")
  );
}
