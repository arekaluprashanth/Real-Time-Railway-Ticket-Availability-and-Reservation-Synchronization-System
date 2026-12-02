"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import type { AuthUser, SyncEvent } from "@/types/railsync";

export type SyncConnectionStatus = "connected" | "reconnecting";

export interface ToastItem {
  id: string;
  tone: "info" | "success" | "warning" | "danger";
  title: string;
  description: string;
}

interface RailSyncContextValue {
  user: AuthUser | null;
  authLoading: boolean;
  refreshUser: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<AuthUser | null>>;
  logout: () => Promise<void>;
  syncStatus: SyncConnectionStatus;
  lastEventId: number;
  recentEvents: SyncEvent[];
  pushToast: (toast: Omit<ToastItem, "id">) => void;
  subscribeSync: (listener: (event: SyncEvent) => void) => () => void;
  subscribeReconnect: (listener: () => void) => () => void;
}

const RailSyncContext = createContext<RailSyncContextValue | null>(null);

export function RailSyncProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncConnectionStatus>("reconnecting");
  const [lastEventId, setLastEventId] = useState<number>(0);
  const [recentEvents, setRecentEvents] = useState<SyncEvent[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const lastEventIdRef = useRef<number>(0);
  const syncListenersRef = useRef<Set<(ev: SyncEvent) => void>>(new Set());
  const reconnectListenersRef = useRef<Set<() => void>>(new Set());

  const pushToast = useCallback((toast: Omit<ToastItem, "id">) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user ?? null);
      }
    } catch {
      // Ignore network hiccup
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await fetch("/api/v1/auth/logout", { method: "POST" });
    setUser(null);
    pushToast({
      tone: "info",
      title: "Signed out",
      description: "Your session has been closed securely.",
    });
  }, [pushToast]);

  const subscribeSync = useCallback((listener: (event: SyncEvent) => void) => {
    syncListenersRef.current.add(listener);
    return () => {
      syncListenersRef.current.delete(listener);
    };
  }, []);

  const subscribeReconnect = useCallback((listener: () => void) => {
    reconnectListenersRef.current.add(listener);
    return () => {
      reconnectListenersRef.current.delete(listener);
    };
  }, []);

  const handleIncomingSyncEvent = useCallback(
    (ev: SyncEvent) => {
      if (ev.eventId <= lastEventIdRef.current) return;
      lastEventIdRef.current = ev.eventId;
      setLastEventId(ev.eventId);
      setRecentEvents((prev) => [ev, ...prev].slice(0, 15));

      for (const listener of syncListenersRef.current) {
        listener(ev);
      }

      if (ev.eventType === "SOLD_OUT") {
        pushToast({
          tone: "danger",
          title: `Sold Out · ${ev.trainNumber} (${ev.classType})`,
          description: ev.message,
        });
      } else if (ev.eventType === "INVENTORY_RESTORED") {
        pushToast({
          tone: "success",
          title: `Seat Released · ${ev.trainNumber} (${ev.classType})`,
          description: ev.message,
        });
      } else if (ev.availableSeats > 0 && ev.availableSeats <= 2) {
        pushToast({
          tone: "warning",
          title: `Low Availability · ${ev.trainNumber} (${ev.classType})`,
          description: ev.message,
        });
      }
    },
    [pushToast]
  );

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // Real-Time SSE connection with exponential backoff (1s -> 30s) + reconnect reconciliation (FR-30)
  useEffect(() => {
    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let closed = false;
    let backoffMs = 1000;
    let hasConnectedOnce = false;

    const connectSse = () => {
      if (closed) return;
      const qs =
        lastEventIdRef.current > 0
          ? `?lastEventId=${lastEventIdRef.current}`
          : "";
      es = new EventSource(`/api/v1/sync/stream${qs}`);

      es.addEventListener("connected", (e) => {
        const payload = JSON.parse((e as MessageEvent).data) as {
          lastEventId?: number;
        };
        if (
          payload.lastEventId &&
          lastEventIdRef.current === 0 &&
          payload.lastEventId > 0
        ) {
          lastEventIdRef.current = payload.lastEventId;
          setLastEventId(payload.lastEventId);
        }
        setSyncStatus("connected");
        backoffMs = 1000;
        if (hasConnectedOnce) {
          for (const listener of reconnectListenersRef.current) {
            listener();
          }
        }
        hasConnectedOnce = true;
      });

      es.addEventListener("sync", (e) => {
        try {
          const ev = JSON.parse((e as MessageEvent).data) as SyncEvent;
          handleIncomingSyncEvent(ev);
        } catch {
          // Malformed event frame
        }
      });

      es.addEventListener("ping", () => {
        setSyncStatus("connected");
      });

      es.onerror = () => {
        setSyncStatus("reconnecting");
        es?.close();
        es = null;
        if (!closed) {
          const wait = backoffMs;
          backoffMs = Math.min(30_000, backoffMs * 2);
          reconnectTimer = setTimeout(connectSse, wait);
        }
      };
    };

    connectSse();

    // Serverless reconciliation fallback poll every 4s for cross-lambda Vercel consistency
    pollTimer = setInterval(async () => {
      try {
        const since = lastEventIdRef.current;
        const res = await fetch(`/api/v1/sync/events?since=${since}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          latestEventId: number;
          events: SyncEvent[];
        };
        if (since === 0 && data.latestEventId > 0) {
          lastEventIdRef.current = data.latestEventId;
          setLastEventId(data.latestEventId);
        } else {
          for (const ev of data.events) {
            handleIncomingSyncEvent(ev);
          }
        }
      } catch {
        // Ignore transient network poll error
      }
    }, 4_000);

    return () => {
      closed = true;
      es?.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [handleIncomingSyncEvent]);

  return (
    <RailSyncContext.Provider
      value={{
        user,
        authLoading,
        refreshUser,
        setUser,
        logout,
        syncStatus,
        lastEventId,
        recentEvents,
        pushToast,
        subscribeSync,
        subscribeReconnect,
      }}
    >
      {children}
      {/* Live Toast Feed (FR-12) */}
      <div
        aria-live="polite"
        className="no-print pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2.5 pl-4"
      >
        {toasts.map((toast) => {
          const toneMap = {
            info: {
              border: "border-sky-500/40",
              bg: "bg-[#101826]/95",
              icon: <Info className="h-4 w-4 text-sky-400" />,
            },
            success: {
              border: "border-emerald-500/40",
              bg: "bg-[#0e1c18]/95",
              icon: <CheckCircle2 className="h-4 w-4 text-emerald-400" />,
            },
            warning: {
              border: "border-amber-500/40",
              bg: "bg-[#1c160d]/95",
              icon: <AlertTriangle className="h-4 w-4 text-amber-400" />,
            },
            danger: {
              border: "border-rose-500/40",
              bg: "bg-[#1e1014]/95",
              icon: <AlertTriangle className="h-4 w-4 text-rose-400" />,
            },
          }[toast.tone];

          return (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border ${toneMap.border} ${toneMap.bg} p-3.5 shadow-2xl backdrop-blur-md transition-all`}
            >
              <div className="mt-0.5 shrink-0">{toneMap.icon}</div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-100">
                  {toast.title}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
                  {toast.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="rounded-md p-1 text-slate-400 transition hover:bg-white/10 hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </RailSyncContext.Provider>
  );
}

export function useRailSync() {
  const ctx = useContext(RailSyncContext);
  if (!ctx) {
    throw new Error("useRailSync must be used inside RailSyncProvider");
  }
  return ctx;
}
