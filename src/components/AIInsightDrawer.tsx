"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BrainCircuit,
  Info,
  Loader2,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import type {
  AIPredictionResponse,
  AlternativeRecommendation,
  CoachClass,
} from "@/types/railsync";

export function AIInsightDrawer({
  trainId,
  journeyDate,
  onClose,
  onSelectAlternative,
}: {
  trainId: string;
  journeyDate: string;
  onClose: () => void;
  onSelectAlternative?: (alt: AlternativeRecommendation) => void;
}) {
  const [horizon, setHorizon] = useState<7 | 14 | 30>(14);
  const [data, setData] = useState<AIPredictionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(
      `/api/v1/ai/predictions/${trainId}?date=${encodeURIComponent(
        journeyDate
      )}&horizon=${horizon}`,
      { cache: "no-store" }
    )
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || "Unable to fetch AI forecast");
        }
        return json as AIPredictionResponse;
      })
      .then((pred) => {
        if (!cancelled) setData(pred);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "AI service unavailable. Booking remains operational."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [trainId, journeyDate, horizon]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI Demand & Sell-Out Intelligence"
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-slate-800 bg-[#0d121a] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-400">
              <BrainCircuit className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-white">
                AI Demand &amp; Sell-Out Forecast
              </h2>
              <p className="text-[11px] text-slate-400">
                Advisory ML intelligence · Does not override database seat counts
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI drawer"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="flex h-64 flex-col items-center justify-center gap-3 text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
              <p className="text-xs">Computing Ridge &amp; XGBoost inference...</p>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                <div>
                  <p className="font-semibold">AI Service Temporarily Unavailable</p>
                  <p className="mt-1 text-xs leading-relaxed text-amber-200/85">
                    {error}
                  </p>
                  <p className="mt-2 text-xs text-emerald-300">
                    Live seat search, booking, and cancellation continue working normally.
                  </p>
                </div>
              </div>
            </div>
          ) : data ? (
            <div className="space-y-5">
              {/* Header Metrics */}
              <div className="rounded-xl border border-slate-800 bg-[#101621] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-mono-tabular text-xs font-semibold text-sky-400">
                      {data.trainNumber} · {data.journeyDate}
                    </p>
                    <h3 className="text-base font-bold text-white">
                      {data.trainName}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    {data.isColdStart && (
                      <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-300">
                        Cold-Start Corridor
                      </span>
                    )}
                    <span className="font-mono-tabular rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[10px] text-slate-300">
                      {data.inferenceMs} ms
                    </span>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-slate-800/80 bg-[#0b0f16] p-3">
                    <span className="text-[11px] text-slate-400">Demand Index</span>
                    <p className="font-mono-tabular mt-1 text-2xl font-bold text-white">
                      {data.demandScore}
                      <span className="text-xs font-normal text-slate-400">/100</span>
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800/80 bg-[#0b0f16] p-3">
                    <span className="text-[11px] text-slate-400">
                      Peak Sell-Out Risk
                    </span>
                    <p className="font-mono-tabular mt-1 text-2xl font-bold text-amber-300">
                      {Math.round(data.sellOutProb * 100)}%
                    </p>
                  </div>
                </div>
              </div>

              {/* Advisory Notice */}
              <div className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-[#0b1018] p-3 text-xs text-slate-300">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                <p className="leading-relaxed">{data.advisoryNotice}</p>
              </div>

              {/* Class Sell-Out Probability & Waitlist Survival */}
              <div>
                <h4 className="mb-2.5 text-xs font-semibold tracking-wider text-slate-400 uppercase">
                  Per-Class Sell-Out &amp; Waitlist Probability
                </h4>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {data.classPredictions.map((cp) => {
                    const pct = Math.round(cp.sellOutProbability * 100);
                    const barColor =
                      cp.riskLevel === "CRITICAL"
                        ? "bg-rose-500"
                        : cp.riskLevel === "HIGH"
                        ? "bg-orange-500"
                        : cp.riskLevel === "MODERATE"
                        ? "bg-amber-400"
                        : "bg-emerald-400";

                    return (
                      <div
                        key={cp.classType}
                        className="rounded-xl border border-slate-800 bg-[#101621] p-3.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono-tabular text-sm font-bold text-white">
                            Class {cp.classType}
                          </span>
                          <span className="font-mono-tabular text-xs text-slate-300">
                            {cp.availableSeats}/{cp.totalSeats} left
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full ${barColor}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="mt-2 flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">
                            Sell-out:{" "}
                            <strong className="font-mono-tabular text-slate-200">
                              {pct}%
                            </strong>
                          </span>
                          <span className="font-mono-tabular text-slate-400">
                            {cp.factors.bookingVelocityPerHour}/hr pace
                          </span>
                        </div>
                        {cp.waitlistConfirmationProb !== null && (
                          <p className="mt-1.5 rounded bg-sky-500/10 px-2 py-1 text-[11px] text-sky-300">
                            Cox PH Waitlist Confirm:{" "}
                            <strong className="font-mono-tabular">
                              {Math.round(cp.waitlistConfirmationProb * 100)}%
                            </strong>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Demand Forecast Chart (7/14/30d) */}
              <div className="rounded-xl border border-slate-800 bg-[#101621] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-sky-400" />
                    <h4 className="text-xs font-semibold text-white">
                      Demand Forecast ({horizon}-Day Horizon)
                    </h4>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#090c11] p-0.5 text-[11px]">
                    {([7, 14, 30] as const).map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => setHorizon(h)}
                        className={`rounded-md px-2 py-1 font-medium transition ${
                          horizon === h
                            ? "bg-sky-500 text-slate-950"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {h}d
                      </button>
                    ))}
                  </div>
                </div>

                <DemandBarChart points={data.demandForecast} />
              </div>

              {/* Top-3 Alternative Trains */}
              {data.alternatives.length > 0 && (
                <div>
                  <div className="mb-2.5 flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-emerald-400" />
                    <h4 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                      Top Corridor Alternatives (±4h Window)
                    </h4>
                  </div>
                  <div className="space-y-2.5">
                    {data.alternatives.map((alt) => (
                      <div
                        key={`${alt.scheduleId}-${alt.classType}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#101621] p-3.5"
                      >
                        <div className="min-w-0">
                          <p className="font-mono-tabular text-xs font-semibold text-sky-400">
                            {alt.trainNumber} · Score {alt.utilityScore.toFixed(2)}
                          </p>
                          <p className="truncate text-sm font-semibold text-white">
                            {alt.trainName}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-400">
                            {alt.reason}
                          </p>
                        </div>
                        {onSelectAlternative && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectAlternative(alt);
                              onClose();
                            }}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
                          >
                            Book {alt.classType as CoachClass}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="font-mono-tabular text-right text-[10px] text-slate-500">
                {data.modelVersion}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function DemandBarChart({
  points,
}: {
  points: AIPredictionResponse["demandForecast"];
}) {
  const maxVal = Math.max(...points.map((p) => p.upperBound), 1);
  return (
    <div>
      <div className="flex h-36 items-end gap-1.5 pt-4">
        {points.map((pt) => {
          const heightPct = Math.max(10, Math.round((pt.predictedBookings / maxVal) * 100));
          return (
            <div
              key={pt.dayOffset}
              title={`${pt.date}: ${pt.predictedBookings} predicted bookings (${pt.lowerBound}–${pt.upperBound})`}
              className="group relative flex h-full flex-1 flex-col items-center justify-end"
            >
              <div
                className="w-full rounded-t-sm bg-sky-500/75 transition-all group-hover:bg-sky-400"
                style={{ height: `${heightPct}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="font-mono-tabular mt-2 flex justify-between text-[10px] text-slate-500">
        <span>{points[0]?.date}</span>
        <span>Peak: {Math.max(...points.map((p) => p.predictedBookings))} seats/day</span>
        <span>{points[points.length - 1]?.date}</span>
      </div>
    </div>
  );
}
