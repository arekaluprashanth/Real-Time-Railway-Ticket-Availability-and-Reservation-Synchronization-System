"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BrainCircuit,
  Info,
  Loader2,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import type { AIPredictionResponse, TrainSearchResult } from "@/types/railsync";

export default function AIInsightsPage() {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [trains, setTrains] = useState<TrainSearchResult[]>([]);
  const [selectedTrainId, setSelectedTrainId] = useState<string>("");
  const [date, setDate] = useState<string>(todayStr);
  const [horizon, setHorizon] = useState<7 | 14 | 30>(14);
  const [prediction, setPrediction] = useState<AIPredictionResponse | null>(null);
  const [loadingTrains, setLoadingTrains] = useState(true);
  const [loadingPred, setLoadingPred] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/v1/trains/search?date=${todayStr}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const list = (d.trains ?? []) as TrainSearchResult[];
        setTrains(list);
        if (list[0]) setSelectedTrainId(list[0].trainId);
      })
      .finally(() => setLoadingTrains(false));
  }, [todayStr]);

  useEffect(() => {
    if (!selectedTrainId) return;
    let cancelled = false;
    setLoadingPred(true);
    setError(null);

    fetch(
      `/api/v1/ai/predictions/${selectedTrainId}?date=${encodeURIComponent(
        date
      )}&horizon=${horizon}`,
      { cache: "no-store" }
    )
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Prediction failed");
        return json as AIPredictionResponse;
      })
      .then((data) => {
        if (!cancelled) setPrediction(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setPrediction(null);
          setError(err instanceof Error ? err.message : "AI service unavailable");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPred(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedTrainId, date, horizon]);

  const maxBookings = Math.max(
    ...(prediction?.demandForecast.map((p) => p.upperBound) ?? [1]),
    1
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-[11px] font-semibold text-sky-300">
            <BrainCircuit className="h-3.5 w-3.5" />
            AI/ML Predictive Intelligence (FR-31 to FR-36)
          </div>
          <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-white">
            Demand Forecasting &amp; Sell-Out Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Advisory demand curves (Ridge/Random Forest), per-class sell-out
            probability (XGBoost), and Cox Proportional Hazards waitlist survival.
          </p>
        </div>

        <Link
          href="/"
          className="self-start rounded-lg border border-slate-700 bg-[#10151e] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 sm:self-auto"
        >
          Back to Train Search
        </Link>
      </div>

      {/* Controls */}
      <section className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-800 bg-[#10151e] p-5 md:grid-cols-3">
        <div>
          <label className="mb-1.5 block text-[11px] font-semibold text-slate-400 uppercase">
            Select Train
          </label>
          <select
            value={selectedTrainId}
            disabled={loadingTrains}
            onChange={(e) => setSelectedTrainId(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-[#090c11] px-3 py-2.5 text-xs text-white focus:border-sky-500 focus:outline-none"
          >
            {trains.map((t) => (
              <option key={t.trainId} value={t.trainId}>
                {t.trainNumber} · {t.trainName} ({t.sourceCode} → {t.destCode})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1.5 block text-[11px] font-semibold text-slate-400 uppercase">
            Journey Date
          </label>
          <input
            type="date"
            value={date}
            min={todayStr}
            onChange={(e) => setDate(e.target.value)}
            className="font-mono-tabular w-full rounded-xl border border-slate-700 bg-[#090c11] px-3 py-2.5 text-xs text-white focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-[11px] font-semibold text-slate-400 uppercase">
            Forecast Horizon
          </label>
          <div className="grid grid-cols-3 gap-2">
            {([7, 14, 30] as const).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setHorizon(h)}
                className={`rounded-xl border py-2 text-xs font-semibold transition ${
                  horizon === h
                    ? "border-sky-500 bg-sky-500 text-slate-950"
                    : "border-slate-700 bg-[#090c11] text-slate-300 hover:border-slate-600"
                }`}
              >
                {h} Days
              </button>
            ))}
          </div>
        </div>
      </section>

      {loadingPred ? (
        <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-800 bg-[#10151e]">
          <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6 text-sm text-amber-200">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div>
              <h2 className="font-bold">AI Prediction Service Unavailable</h2>
              <p className="mt-1 text-xs text-amber-200/85">{error}</p>
            </div>
          </div>
        </div>
      ) : prediction ? (
        <div className="space-y-6">
          {/* KPI Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-800 bg-[#10151e] p-4">
              <span className="text-xs text-slate-400">Demand Score</span>
              <p className="font-mono-tabular mt-1 text-3xl font-bold text-white">
                {prediction.demandScore}
                <span className="text-sm font-normal text-slate-500">/100</span>
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-[#10151e] p-4">
              <span className="text-xs text-slate-400">Peak Sell-Out Prob</span>
              <p className="font-mono-tabular mt-1 text-3xl font-bold text-amber-300">
                {Math.round(prediction.sellOutProb * 100)}%
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-[#10151e] p-4">
              <span className="text-xs text-slate-400">Inference Latency</span>
              <p className="font-mono-tabular mt-1 text-3xl font-bold text-emerald-400">
                {prediction.inferenceMs}
                <span className="text-sm font-normal text-slate-400"> ms</span>
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-[#10151e] p-4">
              <span className="text-xs text-slate-400">Confidence Profile</span>
              <p className="mt-2 text-sm font-semibold text-white">
                {prediction.isColdStart ? "Cold-Start Corridor" : "Calibrated History"}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-slate-800 bg-[#0d121a] p-4 text-xs text-slate-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
            <p>{prediction.advisoryNotice}</p>
          </div>

          {/* Demand Chart + Class Risk */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-slate-800 bg-[#10151e] p-5 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-sky-400" />
                  <h2 className="text-sm font-semibold text-white">
                    {horizon}-Day Booking Demand Forecast
                  </h2>
                </div>
                <span className="font-mono-tabular text-[11px] text-slate-400">
                  {prediction.trainNumber} · {prediction.trainName}
                </span>
              </div>

              <div className="flex h-52 items-end gap-1.5 pt-4">
                {prediction.demandForecast.map((pt) => {
                  const pct = Math.max(
                    8,
                    Math.round((pt.predictedBookings / maxBookings) * 100)
                  );
                  return (
                    <div
                      key={pt.dayOffset}
                      title={`${pt.date}: ${pt.predictedBookings} seats (${pt.lowerBound}-${pt.upperBound})`}
                      className="group flex h-full flex-1 flex-col items-center justify-end"
                    >
                      <div
                        className="w-full rounded-t bg-sky-500/80 transition group-hover:bg-sky-400"
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="font-mono-tabular mt-3 flex justify-between text-[11px] text-slate-400">
                <span>{prediction.demandForecast[0]?.date}</span>
                <span>
                  Range:{" "}
                  {Math.min(
                    ...prediction.demandForecast.map((p) => p.predictedBookings)
                  )}
                  –
                  {Math.max(
                    ...prediction.demandForecast.map((p) => p.predictedBookings)
                  )}{" "}
                  seats/day
                </span>
                <span>
                  {
                    prediction.demandForecast[
                      prediction.demandForecast.length - 1
                    ]?.date
                  }
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#10151e] p-5 lg:col-span-5">
              <h2 className="mb-3 text-sm font-semibold text-white">
                Class Risk &amp; Waitlist Survival
              </h2>
              <div className="space-y-3">
                {prediction.classPredictions.map((cp) => (
                  <div
                    key={cp.classType}
                    className="rounded-xl border border-slate-800 bg-[#0b0f16] p-3.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono-tabular font-bold text-white">
                        Class {cp.classType}
                      </span>
                      <span className="font-mono-tabular text-slate-300">
                        {cp.availableSeats}/{cp.totalSeats} avail ·{" "}
                        <strong className="text-amber-300">
                          {Math.round(cp.sellOutProbability * 100)}% sell-out
                        </strong>
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full ${
                          cp.riskLevel === "CRITICAL"
                            ? "bg-rose-500"
                            : cp.riskLevel === "HIGH"
                            ? "bg-orange-500"
                            : cp.riskLevel === "MODERATE"
                            ? "bg-amber-400"
                            : "bg-emerald-400"
                        }`}
                        style={{
                          width: `${Math.round(cp.sellOutProbability * 100)}%`,
                        }}
                      />
                    </div>
                    <div className="font-mono-tabular mt-2 flex justify-between text-[11px] text-slate-400">
                      <span>Velocity: {cp.factors.bookingVelocityPerHour}/hr</span>
                      <span>
                        {cp.waitlistConfirmationProb !== null
                          ? `WL Confirm: ${Math.round(
                              cp.waitlistConfirmationProb * 100
                            )}%`
                          : `${cp.factors.daysToDeparture}d to depart`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Alternatives */}
          {prediction.alternatives.length > 0 && (
            <section className="rounded-2xl border border-slate-800 bg-[#10151e] p-5">
              <div className="mb-3 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-white">
                  Ranked Corridor Alternatives (±4h Window)
                </h2>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {prediction.alternatives.map((alt) => (
                  <div
                    key={`${alt.scheduleId}-${alt.classType}`}
                    className="rounded-xl border border-slate-800 bg-[#0b0f16] p-4"
                  >
                    <p className="font-mono-tabular text-xs font-bold text-sky-400">
                      {alt.trainNumber} · Score {alt.utilityScore.toFixed(3)}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-white">
                      {alt.trainName}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">{alt.reason}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : null}
    </div>
  );
}
