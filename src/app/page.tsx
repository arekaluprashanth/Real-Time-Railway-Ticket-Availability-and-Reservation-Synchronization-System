"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Calendar,
  Loader2,
  Radio,
  Search,
  Sparkles,
  TrainFront,
} from "lucide-react";
import { AIInsightDrawer } from "@/components/AIInsightDrawer";
import { BookingModal } from "@/components/BookingModal";
import { useRailSync } from "@/components/RailSyncProvider";
import { TicketModal } from "@/components/TicketModal";
import { TrainCard } from "@/components/TrainCard";
import { deriveAvailabilityStatus } from "@/lib/availability";
import type {
  AlternativeRecommendation,
  BookingRecord,
  CoachClass,
  Station,
  SyncEvent,
  TrainSearchResult,
} from "@/types/railsync";

const POPULAR_CORRIDORS = [
  { label: "ADI → MMCT", src: "ADI", dst: "MMCT" },
  { label: "RJT → MMCT", src: "RJT", dst: "MMCT" },
  { label: "ADI → NDLS", src: "ADI", dst: "NDLS" },
  { label: "MAS → SBC", src: "MAS", dst: "SBC" },
  { label: "HWH → NDLS", src: "HWH", dst: "NDLS" },
  { label: "PUNE → MMCT", src: "PUNE", dst: "MMCT" },
];

export default function HomePage() {
  const {
    subscribeSync,
    subscribeReconnect,
    recentEvents,
    syncStatus,
    pushToast,
  } = useRailSync();

  const todayStr = new Date().toISOString().slice(0, 10);

  const [stations, setStations] = useState<Station[]>([]);
  const [srcQuery, setSrcQuery] = useState("ADI");
  const [dstQuery, setDstQuery] = useState("MMCT");
  const [date, setDate] = useState(todayStr);
  const [classFilter, setClassFilter] = useState<CoachClass | "ALL">("ALL");

  const [srcOpen, setSrcOpen] = useState(false);
  const [dstOpen, setDstOpen] = useState(false);

  const [trains, setTrains] = useState<TrainSearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchLatencyMs, setSearchLatencyMs] = useState<number | null>(null);

  const [flashedClasses, setFlashedClasses] = useState<Set<string>>(new Set());
  const [bookingTarget, setBookingTarget] = useState<{
    train: TrainSearchResult;
    classType: CoachClass;
  } | null>(null);
  const [issuedTicket, setIssuedTicket] = useState<BookingRecord | null>(null);
  const [aiTarget, setAiTarget] = useState<{
    trainId: string;
    journeyDate: string;
  } | null>(null);

  const searchBoxRef = useRef<HTMLDivElement>(null);

  const runSearch = useCallback(
    async (
      s = srcQuery,
      d = dstQuery,
      dt = date,
      cls: CoachClass | "ALL" = classFilter
    ) => {
      setLoading(true);
      setSearchError(null);
      try {
        const params = new URLSearchParams();
        if (s.trim()) params.set("src", s.trim().toUpperCase());
        if (d.trim()) params.set("dst", d.trim().toUpperCase());
        if (dt) params.set("date", dt);
        if (cls !== "ALL") params.set("classType", cls);

        const res = await fetch(`/api/v1/trains/search?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || "Search failed");
        }
        setTrains(json.trains ?? []);
        setSearchLatencyMs(json.meta?.latencyMs ?? null);
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : "Failed to load trains");
      } finally {
        setLoading(false);
      }
    },
    [srcQuery, dstQuery, date, classFilter]
  );

  useEffect(() => {
    fetch("/api/v1/stations")
      .then((r) => r.json())
      .then((d) => setStations(d.stations ?? []))
      .catch(() => undefined);

    runSearch("ADI", "MMCT", todayStr, "ALL");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close station dropdowns when clicking outside
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSrcOpen(false);
        setDstOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  // Zero-refresh real-time availability patch from SSE events (FR-06, FR-25, FR-29)
  useEffect(() => {
    const unsubSync = subscribeSync((ev: SyncEvent) => {
      setTrains((prev) =>
        prev.map((train) => {
          if (train.scheduleId !== ev.scheduleId) return train;

          if (ev.eventType === "SCHEDULE_CANCELLED") {
            return {
              ...train,
              isCancelled: ev.message.includes("CANCELLED"),
            };
          }

          return {
            ...train,
            inventory: train.inventory.map((inv) => {
              if (inv.classType !== ev.classType) return inv;
              return {
                ...inv,
                availableSeats: ev.availableSeats,
                totalSeats: ev.totalSeats,
                status: deriveAvailabilityStatus(
                  ev.availableSeats,
                  inv.racSeats,
                  inv.waitlistCount
                ),
              };
            }),
          };
        })
      );

      // Keep active booking modal synchronized live as well
      setBookingTarget((prev) => {
        if (!prev || prev.train.scheduleId !== ev.scheduleId) return prev;
        return {
          ...prev,
          train: {
            ...prev.train,
            inventory: prev.train.inventory.map((inv) =>
              inv.classType === ev.classType
                ? {
                    ...inv,
                    availableSeats: ev.availableSeats,
                    totalSeats: ev.totalSeats,
                    status: deriveAvailabilityStatus(
                      ev.availableSeats,
                      inv.racSeats,
                      inv.waitlistCount
                    ),
                  }
                : inv
            ),
          },
        };
      });

      const key = `${ev.scheduleId}:${ev.classType}`;
      setFlashedClasses((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
      setTimeout(() => {
        setFlashedClasses((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }, 1300);
    });

    const unsubReconnect = subscribeReconnect(() => {
      runSearch();
    });

    return () => {
      unsubSync();
      unsubReconnect();
    };
  }, [subscribeSync, subscribeReconnect, runSearch]);

  const handleSwapStations = () => {
    const prevSrc = srcQuery;
    setSrcQuery(dstQuery);
    setDstQuery(prevSrc);
  };

  const handleSelectAlternative = async (alt: AlternativeRecommendation) => {
    const existing = trains.find((t) => t.scheduleId === alt.scheduleId);
    if (existing) {
      setBookingTarget({ train: existing, classType: alt.classType });
      return;
    }
    try {
      const res = await fetch(`/api/v1/trains/${alt.scheduleId}/availability`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok && json.snapshot) {
        setBookingTarget({ train: json.snapshot, classType: alt.classType });
      }
    } catch {
      pushToast({
        tone: "warning",
        title: "Could not switch train",
        description: "Try searching the corridor again.",
      });
    }
  };

  const filteredSrcStations = stations.filter((st) => {
    const q = srcQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      st.code.toLowerCase().includes(q) ||
      st.name.toLowerCase().includes(q) ||
      st.city.toLowerCase().includes(q)
    );
  });

  const filteredDstStations = stations.filter((st) => {
    const q = dstQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      st.code.toLowerCase().includes(q) ||
      st.name.toLowerCase().includes(q) ||
      st.city.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Hero + Search Console */}
      <section className="rounded-2xl border border-slate-800/90 bg-gradient-to-b from-[#111723] to-[#0c1018] p-5 sm:p-7">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-[11px] font-semibold text-sky-300">
              <Radio className="h-3.5 w-3.5" />
              Zero-Refresh Seat Synchronization · PostgreSQL Row Locking
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Live Railway Availability &amp; Concurrency-Safe Booking
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-400">
              Seat changes, cancellations, and sold-out alerts stream to every
              connected passenger in real time without refreshing the page.
            </p>
          </div>
          {searchLatencyMs !== null && (
            <div className="font-mono-tabular self-start rounded-lg border border-slate-800 bg-[#090c11] px-3 py-1.5 text-xs text-slate-400 lg:self-auto">
              Search API:{" "}
              <span className="font-semibold text-emerald-400">
                {searchLatencyMs} ms
              </span>
            </div>
          )}
        </div>

        {/* Search Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSrcOpen(false);
            setDstOpen(false);
            runSearch();
          }}
          className="mt-6"
        >
          <div
            ref={searchBoxRef}
            className="grid grid-cols-1 gap-3 md:grid-cols-12"
          >
            {/* Source Station Autocomplete */}
            <div className="relative md:col-span-3">
              <label
                htmlFor="src-station"
                className="mb-1.5 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase"
              >
                From Station
              </label>
              <input
                id="src-station"
                type="text"
                value={srcQuery}
                onFocus={() => {
                  setSrcOpen(true);
                  setDstOpen(false);
                }}
                onChange={(e) => {
                  setSrcQuery(e.target.value);
                  setSrcOpen(true);
                }}
                placeholder="Code or city (e.g. ADI)"
                className="font-mono-tabular w-full rounded-xl border border-slate-700/80 bg-[#090c11] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
              {srcOpen && filteredSrcStations.length > 0 && (
                <ul className="absolute z-30 mt-1.5 max-h-56 w-full overflow-y-auto rounded-xl border border-slate-700 bg-[#10151e] py-1 shadow-2xl">
                  {filteredSrcStations.map((st) => (
                    <li key={st.code}>
                      <button
                        type="button"
                        onClick={() => {
                          setSrcQuery(st.code);
                          setSrcOpen(false);
                        }}
                        className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs hover:bg-slate-800"
                      >
                        <span className="font-medium text-slate-100">
                          {st.name}
                        </span>
                        <span className="font-mono-tabular font-bold text-sky-400">
                          {st.code}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Swap Button */}
            <div className="flex items-end justify-center md:col-span-1">
              <button
                type="button"
                onClick={handleSwapStations}
                aria-label="Swap source and destination stations"
                className="flex h-[42px] w-full items-center justify-center rounded-xl border border-slate-700/80 bg-[#090c11] text-slate-300 transition hover:border-sky-500/60 hover:text-sky-400"
              >
                <ArrowLeftRight className="h-4 w-4" />
              </button>
            </div>

            {/* Destination Station Autocomplete */}
            <div className="relative md:col-span-3">
              <label
                htmlFor="dst-station"
                className="mb-1.5 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase"
              >
                To Station
              </label>
              <input
                id="dst-station"
                type="text"
                value={dstQuery}
                onFocus={() => {
                  setDstOpen(true);
                  setSrcOpen(false);
                }}
                onChange={(e) => {
                  setDstQuery(e.target.value);
                  setDstOpen(true);
                }}
                placeholder="Code or city (e.g. MMCT)"
                className="font-mono-tabular w-full rounded-xl border border-slate-700/80 bg-[#090c11] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
              {dstOpen && filteredDstStations.length > 0 && (
                <ul className="absolute z-30 mt-1.5 max-h-56 w-full overflow-y-auto rounded-xl border border-slate-700 bg-[#10151e] py-1 shadow-2xl">
                  {filteredDstStations.map((st) => (
                    <li key={st.code}>
                      <button
                        type="button"
                        onClick={() => {
                          setDstQuery(st.code);
                          setDstOpen(false);
                        }}
                        className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs hover:bg-slate-800"
                      >
                        <span className="font-medium text-slate-100">
                          {st.name}
                        </span>
                        <span className="font-mono-tabular font-bold text-sky-400">
                          {st.code}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Date Picker */}
            <div className="md:col-span-2">
              <label
                htmlFor="journey-date"
                className="mb-1.5 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase"
              >
                Journey Date
              </label>
              <div className="relative">
                <Calendar className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
                <input
                  id="journey-date"
                  type="date"
                  value={date}
                  min={todayStr}
                  onChange={(e) => setDate(e.target.value)}
                  className="font-mono-tabular w-full rounded-xl border border-slate-700/80 bg-[#090c11] py-2.5 pr-3 pl-9 text-sm text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Class Filter */}
            <div className="md:col-span-1">
              <label
                htmlFor="class-filter"
                className="mb-1.5 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase"
              >
                Class
              </label>
              <select
                id="class-filter"
                value={classFilter}
                onChange={(e) =>
                  setClassFilter(e.target.value as CoachClass | "ALL")
                }
                className="font-mono-tabular w-full rounded-xl border border-slate-700/80 bg-[#090c11] px-2.5 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
              >
                <option value="ALL">ALL</option>
                <option value="1A">1A</option>
                <option value="2A">2A</option>
                <option value="3A">3A</option>
                <option value="SL">SL</option>
              </select>
            </div>

            {/* Search Button */}
            <div className="flex items-end md:col-span-2">
              <button
                type="submit"
                disabled={loading}
                className="flex h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                Search
              </button>
            </div>
          </div>
        </form>

        {/* Quick Corridor Chips */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-slate-500">
            Active Corridors:
          </span>
          {POPULAR_CORRIDORS.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => {
                setSrcQuery(c.src);
                setDstQuery(c.dst);
                runSearch(c.src, c.dst, date, classFilter);
              }}
              className={`font-mono-tabular rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                srcQuery.toUpperCase() === c.src &&
                dstQuery.toUpperCase() === c.dst
                  ? "border-sky-500/60 bg-sky-500/15 text-sky-300"
                  : "border-slate-800 bg-[#090c11] text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              {c.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setSrcQuery("");
              setDstQuery("");
              runSearch("", "", date, classFilter);
            }}
            className="rounded-lg border border-slate-800 bg-[#090c11] px-2.5 py-1 text-[11px] font-medium text-slate-400 transition hover:border-slate-700 hover:text-slate-200"
          >
            Show All Trains
          </button>
        </div>
      </section>

      {/* Live Sync Event Ticker */}
      {recentEvents.length > 0 && (
        <section className="flex items-center gap-3 overflow-x-auto rounded-xl border border-slate-800/80 bg-[#0d121a] px-4 py-2.5 text-xs">
          <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-emerald-400">
            <Sparkles className="h-3.5 w-3.5" />
            Live Feed ({syncStatus})
          </span>
          <span className="truncate text-slate-300">
            {recentEvents[0].message}
          </span>
        </section>
      )}

      {/* Search Results */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-200">
            {loading
              ? "Querying live train schedules..."
              : `${trains.length} train${trains.length === 1 ? "" : "s"} found`}
            {srcQuery && dstQuery
              ? ` · ${srcQuery.toUpperCase()} → ${dstQuery.toUpperCase()}`
              : ""}
            {date ? ` · ${date}` : ""}
          </h2>
          <p className="text-xs text-slate-500">
            Click any class button to reserve seats atomically
          </p>
        </div>

        {searchError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
            {searchError}
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-44 animate-pulse rounded-2xl border border-slate-800 bg-[#10151e]"
              />
            ))}
          </div>
        ) : trains.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-[#10151e] px-6 py-14 text-center">
            <TrainFront className="h-9 w-9 text-slate-600" />
            <h3 className="mt-3 text-base font-semibold text-white">
              No scheduled trains match this route &amp; date
            </h3>
            <p className="mt-1 max-w-md text-xs text-slate-400">
              Try picking one of the active corridors above or clear the station
              filters to inspect all simulated schedules.
            </p>
            <button
              type="button"
              onClick={() => {
                setSrcQuery("ADI");
                setDstQuery("MMCT");
                setDate(todayStr);
                setClassFilter("ALL");
                runSearch("ADI", "MMCT", todayStr, "ALL");
              }}
              className="mt-4 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              Reset to ADI → MMCT Today
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {trains.map((train) => (
              <TrainCard
                key={train.scheduleId}
                train={train}
                flashedClasses={flashedClasses}
                onBookClass={(tr, cls) =>
                  setBookingTarget({ train: tr, classType: cls })
                }
                onOpenAi={(tr) =>
                  setAiTarget({
                    trainId: tr.trainId,
                    journeyDate: tr.journeyDate,
                  })
                }
              />
            ))}
          </div>
        )}
      </section>

      {/* Modals & Drawers */}
      {bookingTarget && (
        <BookingModal
          train={bookingTarget.train}
          initialClass={bookingTarget.classType}
          onClose={() => setBookingTarget(null)}
          onBooked={(ticket) => {
            setBookingTarget(null);
            setIssuedTicket(ticket);
            runSearch();
          }}
          onSelectAlternative={handleSelectAlternative}
        />
      )}

      {issuedTicket && (
        <TicketModal
          booking={issuedTicket}
          onClose={() => setIssuedTicket(null)}
        />
      )}

      {aiTarget && (
        <AIInsightDrawer
          trainId={aiTarget.trainId}
          journeyDate={aiTarget.journeyDate}
          onClose={() => setAiTarget(null)}
          onSelectAlternative={handleSelectAlternative}
        />
      )}
    </div>
  );
}
