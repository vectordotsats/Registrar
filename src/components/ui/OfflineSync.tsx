"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CloudOff, Loader2, RefreshCw, Trash2, Wifi, WifiOff, X } from "lucide-react";
import { createClient } from "@/lib/supabase-browser";
import { useAuth } from "@/components/layout/AuthProvider";
import { useToast } from "@/components/ui/Toast";
import { timeAgo, countLabel } from "@/lib/utils";
import {
  DATA_CHANGED,
  QUEUE_CHANGED,
  isNetworkError,
  clearFailed,
  markFailed,
  readQueue,
  removeFromQueue,
  type PendingMovement,
} from "@/lib/offlineQueue";

// Connection banner + the queue of stock movements saved on this phone
// while offline. Sends them when the connection is back (and on open, and
// every 20s while any are waiting). Only the person who recorded an entry
// can send it.

const subscribeQueue = (cb: () => void) => {
  window.addEventListener(QUEUE_CHANGED, cb);
  window.addEventListener("storage", cb); // other tabs
  return () => {
    window.removeEventListener(QUEUE_CHANGED, cb);
    window.removeEventListener("storage", cb);
  };
};
const readQueueRaw = () => {
  try {
    return localStorage.getItem("registrar.pendingMovements") || "[]";
  } catch {
    return "[]";
  }
};
const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

export default function OfflineSync() {
  const supabase = createClient();
  const { userId } = useAuth();
  const toast = useToast();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const raw = useSyncExternalStore(subscribeQueue, readQueueRaw, () => "[]");
  const mine: PendingMovement[] = (() => {
    try {
      return (JSON.parse(raw) as PendingMovement[]).filter((x) => x.userId === userId);
    } catch {
      return [];
    }
  })();
  const waiting = mine.filter((x) => !x.error);
  const failed = mine.filter((x) => x.error);

  const [backOnline, setBackOnline] = useState(false);
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const busy = useRef(false);

  // Send everything waiting (oldest first). Stops at the first network
  // error and tries again later; a refusal from the server is kept with its
  // reason for the user to decide.
  const sendAll = useCallback(
    async (manual = false) => {
      if (busy.current || !userId || !navigator.onLine) return;
      const queue = readQueue().filter((x) => x.userId === userId && !x.error);
      if (!queue.length) return;
      busy.current = true;
      setSending(true);
      let sent = 0;
      for (const item of queue) {
        const { error } = await supabase.rpc("record_movement", item.args);
        if (!error) {
          removeFromQueue(item.args.p_batch_id);
          sent++;
          continue;
        }
        if (isNetworkError(error.message) || /jwt|token|auth/i.test(error.message)) break;
        markFailed(item.args.p_batch_id, error.message);
      }
      busy.current = false;
      setSending(false);
      if (sent) {
        toast(`Sent ${countLabel(sent, "saved movement")} from this phone`);
        window.dispatchEvent(new Event(DATA_CHANGED));
      } else if (manual && !navigator.onLine) {
        toast("Still offline — they'll be sent when you're back online", "error");
      }
    },
    [supabase, userId, toast],
  );

  // When: back online, on open, every 20s while any are waiting
  useEffect(() => {
    const onOnline = () => {
      setBackOnline(true);
      setTimeout(() => setBackOnline(false), 3000);
      sendAll();
    };
    window.addEventListener("online", onOnline);
    const first = setTimeout(() => sendAll(), 1500);
    const t = setInterval(() => sendAll(), 20_000);
    return () => {
      window.removeEventListener("online", onOnline);
      clearTimeout(first);
      clearInterval(t);
    };
  }, [sendAll]);

  return (
    <>
      {/* Connection banner */}
      {(!online || backOnline) && (
        <div className="fixed top-0 left-0 right-0 z-[100]">
          {!online ? (
            <div className="bg-gray-900 text-white text-center py-2 px-4 text-xs sm:text-sm font-medium flex items-center justify-center gap-2">
              <WifiOff size={15} className="shrink-0" />
              You&apos;re offline — stock movements are saved on this phone and
              sent when you&apos;re back online.
            </div>
          ) : (
            <div className="bg-green-600 text-white text-center py-2 px-4 text-sm font-medium flex items-center justify-center gap-2">
              <Wifi size={15} />
              Back online
            </div>
          )}
        </div>
      )}

      {/* Waiting badge */}
      {mine.length > 0 && (
        <button
          onClick={() => setOpen(true)}
          className={`fixed z-[99] left-1/2 -translate-x-1/2 lg:ml-32 ${
            online ? "top-3" : "top-[4.25rem] sm:top-12"
          } flex items-center gap-2 pl-3 pr-4 py-2 rounded-full shadow-lg text-xs font-semibold text-white whitespace-nowrap cursor-pointer ${
            failed.length ? "bg-red-600" : "bg-amber-500"
          }`}
        >
          {sending ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <CloudOff size={15} />
          )}
          {failed.length
            ? `${countLabel(failed.length, "movement")} not sent — tap to review`
            : `${waiting.length} waiting to send`}
        </button>
      )}

      {/* List */}
      {open && (
        <div
          className="fixed inset-0 bg-black/40 z-[70] flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl shadow-xl p-5 pb-8 sm:pb-5 max-h-[80vh] flex flex-col"
          >
            <div className="flex items-start justify-between gap-3 mb-1">
              <div>
                <h2 className="text-base font-semibold text-gray-900">
                  Saved on this phone
                </h2>
                <p className="text-xs text-gray-500">
                  {online
                    ? "Sending automatically. You can also send now."
                    : "Sent automatically when you're back online."}
                </p>
              </div>
              <button
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="p-1.5 -mr-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-3 overflow-y-auto divide-y divide-gray-100 -mx-1 px-1">
              {mine.map((m) => (
                <div key={m.args.p_batch_id} className="py-3 flex items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-900">{m.summary}</p>
                    <p className="text-xs text-gray-400">
                      Saved {timeAgo(m.savedAt)}
                    </p>
                    {m.error && (
                      <>
                        <p className="text-xs text-red-500 mt-0.5">
                          Not sent: {m.error}
                        </p>
                        <button
                          onClick={() => {
                            clearFailed(m.args.p_batch_id);
                            sendAll(true);
                          }}
                          className="mt-1 text-xs font-medium text-[var(--color-primary)] cursor-pointer"
                        >
                          Try again
                        </button>
                      </>
                    )}
                  </div>
                  <button
                    onClick={() => {
                      removeFromQueue(m.args.p_batch_id);
                      toast(`Discarded: ${m.summary}`);
                    }}
                    title="Discard"
                    aria-label={`Discard ${m.summary}`}
                    className="shrink-0 p-2 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>

            {waiting.length > 0 && (
              <button
                onClick={() => sendAll(true)}
                disabled={sending || !online}
                className="mt-4 w-full py-3 rounded-xl text-sm font-medium bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)] text-white cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {sending ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <RefreshCw size={15} />
                )}
                {online ? `Send now (${waiting.length})` : "Waiting for connection"}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
