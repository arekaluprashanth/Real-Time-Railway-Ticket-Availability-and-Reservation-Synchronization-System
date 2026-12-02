"use client";

import React, { useState } from "react";
import {
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  Sparkles,
} from "lucide-react";
import { AvailabilityBadge } from "./AvailabilityBadge";
import type { CoachClass, TrainSearchResult } from "@/types/railsync";

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });
}

function formatDuration(mins: number) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export function TrainCard({
  train,
  flashedClasses,
  onBookClass,
  onOpenAi,
}: {
  train: TrainSearchResult;
  flashedClasses: Set<string>;
  onBookClass: (train: TrainSearchResult, classType: CoachClass) => void;
  onOpenAi: (train: TrainSearchResult) => void;
}) {
  const [showRoute, setShowRoute] = useState(false);

  return (
    <article className="rounded-2xl border border-slate-800/90 bg-[#10151e] p-5 transition hover:border-slate-700/80">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        {/* Train Identity */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tabular rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-xs font-bold text-sky-300">
              {train.trainNumber}
            </span>
            <h3 className="text-base font-bold text-white">{train.trainName}</h3>
            <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-slate-300 uppercase">
              {train.trainType.replace("_", " ")}
            </span>
            {train.isCancelled && (
              <span className="rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                CANCELLED
              </span>
            )}
          </div>

          {/* Timing Corridor */}
          <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
            <div>
              <p className="font-mono-tabular text-lg font-bold text-white">
                {formatTime(train.departureTime)}
              </p>
              <p className="text-xs text-slate-400">
                {train.sourceCode} · {train.sourceName}
              </p>
            </div>

            <div className="flex flex-col items-center px-2">
              <span className="font-mono-tabular flex items-center gap-1 text-[11px] text-slate-400">
                <Clock className="h-3 w-3" />
                {formatDuration(train.durationMinutes)}
              </span>
              <div className="my-1 h-px w-20 bg-gradient-to-r from-slate-700 via-sky-500/60 to-slate-700" />
              <span className="font-mono-tabular text-[10px] text-slate-500">
                {train.distanceKm} km
              </span>
            </div>

            <div>
              <p className="font-mono-tabular text-lg font-bold text-white">
                {formatTime(train.arrivalTime)}
              </p>
              <p className="text-xs text-slate-400">
                {train.destCode} · {train.destName}
              </p>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRoute((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0b0f16] px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white"
          >
            <MapPin className="h-3.5 w-3.5 text-slate-400" />
            Route ({train.routeStops.length} halts)
            {showRoute ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onOpenAi(train)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/20"
          >
            <BrainCircuit className="h-3.5 w-3.5" />
            AI Forecast &amp; Alternatives
          </button>
        </div>
      </div>

      {/* Live-Updating Class Inventory Grid */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {train.inventory.map((item) => {
          const flashKey = `${train.scheduleId}:${item.classType}`;
          const isFlashed = flashedClasses.has(flashKey);
          const disabled = item.availableSeats === 0 || train.isCancelled;

          return (
            <div
              key={item.classType}
              className={`flex flex-col justify-between rounded-xl border p-3.5 transition ${
                isFlashed ? "animate-seat-flash border-emerald-400/70" : "border-slate-800"
              } bg-[#0b0f16]`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular text-sm font-bold text-white">
                    {item.classType}
                  </span>
                  <span className="font-mono-tabular text-sm font-semibold text-slate-200">
                    ₹{item.baseFare}
                  </span>
                </div>
                <div className="mt-2">
                  <AvailabilityBadge
                    status={item.status}
                    availableSeats={item.availableSeats}
                    racSeats={item.racSeats}
                    waitlistCount={item.waitlistCount}
                  />
                </div>
              </div>

              <div className="mt-3">
                {disabled ? (
                  <button
                    type="button"
                    onClick={() => onOpenAi(train)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Sold Out · Alternatives
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onBookClass(train, item.classType)}
                    className="w-full rounded-lg bg-sky-500 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
                  >
                    Book {item.classType}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Expandable Route & Intermediate Halts */}
      {showRoute && (
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-800 bg-[#0b0f16]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-[11px] text-slate-400 uppercase">
              <tr>
                <th className="px-4 py-2">Stop</th>
                <th className="px-4 py-2">Station</th>
                <th className="px-4 py-2">Offset</th>
                <th className="px-4 py-2">Halt</th>
                <th className="px-4 py-2">Distance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {train.routeStops.map((st) => (
                <tr key={st.stationCode}>
                  <td className="font-mono-tabular px-4 py-2 text-slate-400">
                    #{st.stopOrder}
                  </td>
                  <td className="px-4 py-2 font-medium text-slate-200">
                    <span className="font-mono-tabular text-sky-400">
                      {st.stationCode}
                    </span>{" "}
                    · {st.stationName}
                  </td>
                  <td className="font-mono-tabular px-4 py-2 text-slate-300">
                    +{st.departureOffsetMin} min
                  </td>
                  <td className="font-mono-tabular px-4 py-2 text-slate-400">
                    {st.haltMin > 0 ? `${st.haltMin} min` : "Origin/Term"}
                  </td>
                  <td className="font-mono-tabular px-4 py-2 text-slate-300">
                    {st.distanceKm} km
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}
