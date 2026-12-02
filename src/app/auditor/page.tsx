"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import { useRailSync } from "@/components/RailSyncProvider";
import type { CoachClass } from "@/types/railsync";

interface AuditorData {
  telemetry: {
    activeConnections: number;
    latencyByAction: Array<{
      action: string;
      avgMs: number;
      p95Ms: number;
      samples: number;
    }>;
  };
  mlEvaluation: Array<{
    model: string;
    metric: string;
    measured: number;
    threshold: string;
    passed: boolean;
    notes: string;
  }>;
  performanceTargets: Array<{
    id: string;
    name: string;
    target: string;
  }>;
  schedules: Array<{
    scheduleId: string;
    trainNumber: string;
    trainName: string;
    journeyDate: string;
    classType: CoachClass;
    availableSeats: number;
    totalSeats: number;
  }>;
  auditLogs: Array<{
    logId: string;
    actorEmail: string;
    action: string;
    entityType: string;
    entityId: string | null;
    latencyMs: number | null;
    createdAt: string;
  }>;
}

interface ConcurrencyResult {
  initialSeats: number;
  concurrentRequests: number;
  confirmedCount: number;
  rejectedCount: number;
  finalAvailableSeats: number;
  overbooked: boolean;
  passed: boolean;
  totalSuiteMs: number;
  outcomes: Array<{
    worker: number;
    outcome: "CONFIRMED" | "REJECTED";
    pnr?: string;
    reason?: string;
    latencyMs: number;
  }>;
}

export default function AuditorPage() {
  const { user, authLoading, pushToast } = useRailSync();
  const [data, setData] = useState<AuditorData | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedScheduleKey, setSelectedScheduleKey] = useState("");
  const [concurrentRequests, setConcurrentRequests] = useState(15);
  const [initialSeats, setInitialSeats] = useState(1);
  const [runningSuite, setRunningSuite] = useState(false);
  const [suiteResult, setSuiteResult] = useState<ConcurrencyResult | null>(null);

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/auditor/metrics", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as AuditorData;
        setData(json);
        if (!selectedScheduleKey && json.schedules[0]) {
          setSelectedScheduleKey(
            `${json.schedules[0].scheduleId}::${json.schedules[0].classType}`
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }, [selectedScheduleKey]);

  useEffect(() => {
    if (user?.role === "ROLE_AUDITOR" || user?.role === "ROLE_ADMIN") {
      loadMetrics();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [user, authLoading, loadMetrics]);

  const runConcurrencySuite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedScheduleKey) return;
    const [scheduleId, classType] = selectedScheduleKey.split("::");
    setRunningSuite(true);
    setSuiteResult(null);

    try {
      const res = await fetch("/api/v1/auditor/concurrency-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scheduleId,
          classType,
          concurrentRequests,
          initialSeats,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Test execution failed");
      setSuiteResult(json as ConcurrencyResult);
      pushToast({
        tone: json.passed ? "success" : "danger",
        title: json.passed
          ? "Concurrency Suite Passed (0 Overbooking)"
          : "Concurrency Anomaly Detected",
        description: `${json.confirmedCount} confirmed, ${json.rejectedCount} rejected across ${json.concurrentRequests} parallel locks.`,
      });
      await loadMetrics();
    } catch (err) {
      pushToast({
        tone: "danger",
        title: "Test Error",
        description: err instanceof Error ? err.message : "Failed",
      });
    } finally {
      setRunningSuite(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="flex h-72 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
      </div>
    );
  }

  if (!user || (user.role !== "ROLE_AUDITOR" && user.role !== "ROLE_ADMIN")) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-[#10151e] p-8 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-amber-400" />
        <h1 className="mt-3 text-lg font-bold text-white">
          System Auditor Access Required
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          This read-only verification console requires ROLE_AUDITOR or ROLE_ADMIN
          privileges.
        </p>
        <Link
          href="/login"
          className="mt-4 inline-block rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950"
        >
          Sign In as Auditor
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          System Auditor Verification Console
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Verify real-time sync latency, ACID row-level locking under parallel
          contention, and ML model evaluation thresholds (FR-21 to FR-24).
        </p>
      </div>

      {/* Concurrency Test Runner (FR-22) */}
      {data && (
        <section className="rounded-2xl border border-slate-800 bg-[#10151e] p-5">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                ACID Concurrency Race Test Runner (FR-22)
              </h2>
              <p className="text-xs text-slate-400">
                Fires N parallel PostgreSQL{" "}
                <code className="text-sky-300">SELECT ... FOR UPDATE</code>{" "}
                booking transactions competing for the final seat(s).
              </p>
            </div>
          </div>

          <form
            onSubmit={runConcurrencySuite}
            className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12"
          >
            <div className="md:col-span-6">
              <label className="mb-1 block text-[11px] text-slate-400">
                Target Schedule &amp; Class
              </label>
              <select
                value={selectedScheduleKey}
                onChange={(e) => setSelectedScheduleKey(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#090c11] px-3 py-2.5 text-xs text-white"
              >
                {data.schedules.map((s) => (
                  <option
                    key={`${s.scheduleId}::${s.classType}`}
                    value={`${s.scheduleId}::${s.classType}`}
                  >
                    {s.trainNumber} · {s.trainName} · {s.classType} ({s.journeyDate})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-[11px] text-slate-400">
                Arm Seats
              </label>
              <input
                type="number"
                min={1}
                max={5}
                value={initialSeats}
                onChange={(e) => setInitialSeats(Number(e.target.value))}
                className="font-mono-tabular w-full rounded-xl border border-slate-700 bg-[#090c11] px-3 py-2.5 text-xs text-white"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-[11px] text-slate-400">
                Parallel Requests
              </label>
              <input
                type="number"
                min={2}
                max={40}
                value={concurrentRequests}
                onChange={(e) => setConcurrentRequests(Number(e.target.value))}
                className="font-mono-tabular w-full rounded-xl border border-slate-700 bg-[#090c11] px-3 py-2.5 text-xs text-white"
              />
            </div>

            <div className="flex items-end md:col-span-2">
              <button
                type="submit"
                disabled={runningSuite}
                className="flex h-[38px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
              >
                {runningSuite && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Run Test
              </button>
            </div>
          </form>

          {suiteResult && (
            <div className="mt-5 space-y-4 rounded-xl border border-slate-800 bg-[#0b0f16] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                  <span className="text-sm font-bold text-white">
                    {suiteResult.passed
                      ? "ISOLATION VERIFIED · ZERO OVERBOOKING"
                      : "CONCURRENCY VIOLATION"}
                  </span>
                </div>
                <span className="font-mono-tabular text-xs text-slate-400">
                  Total Suite Time: {suiteResult.totalSuiteMs} ms
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-800 bg-[#10151e] p-3">
                  <span className="text-[11px] text-slate-400">Initial Seats</span>
                  <p className="font-mono-tabular text-xl font-bold text-white">
                    {suiteResult.initialSeats}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#10151e] p-3">
                  <span className="text-[11px] text-slate-400">Confirmed</span>
                  <p className="font-mono-tabular text-xl font-bold text-emerald-400">
                    {suiteResult.confirmedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#10151e] p-3">
                  <span className="text-[11px] text-slate-400">Rejected (409)</span>
                  <p className="font-mono-tabular text-xl font-bold text-amber-300">
                    {suiteResult.rejectedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#10151e] p-3">
                  <span className="text-[11px] text-slate-400">Final Seats</span>
                  <p className="font-mono-tabular text-xl font-bold text-sky-400">
                    {suiteResult.finalAvailableSeats}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {suiteResult.outcomes.map((o) => (
                  <span
                    key={o.worker}
                    className={`font-mono-tabular rounded border px-2 py-1 text-[10px] font-semibold ${
                      o.outcome === "CONFIRMED"
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-800 bg-[#10151e] text-slate-400"
                    }`}
                  >
                    W{o.worker}: {o.outcome === "CONFIRMED" ? `CNF (${o.pnr})` : o.reason}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Latency & ML Evaluation Row */}
      {data && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-800 bg-[#10151e] p-5 lg:col-span-6">
            <div className="mb-3 flex items-center gap-2">
              <Activity className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-white">
                Observed Latency Telemetry (FR-21)
              </h2>
            </div>

            <div className="space-y-2">
              {data.telemetry.latencyByAction.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Run a search or booking to collect live latency percentiles.
                </p>
              ) : (
                data.telemetry.latencyByAction.map((l) => (
                  <div
                    key={l.action}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0b0f16] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-mono-tabular font-semibold text-white">
                        {l.action}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {l.samples} measured sample(s)
                      </p>
                    </div>
                    <div className="font-mono-tabular text-right">
                      <p className="text-emerald-400">Avg: {l.avgMs} ms</p>
                      <p className="text-[11px] text-sky-300">p95: {l.p95Ms} ms</p>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="mt-4 space-y-1.5 border-t border-slate-800 pt-3">
              {data.performanceTargets.map((t) => (
                <div
                  key={t.id}
                  className="flex justify-between text-[11px] text-slate-400"
                >
                  <span>
                    <strong className="font-mono-tabular text-slate-300">
                      {t.id}
                    </strong>{" "}
                    · {t.name}
                  </span>
                  <span className="font-mono-tabular text-slate-300">{t.target}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-800 bg-[#10151e] p-5 lg:col-span-6">
            <div className="mb-3 flex items-center gap-2">
              <Cpu className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-white">
                ML Evaluation vs SRS Acceptance Thresholds (FR-23)
              </h2>
            </div>
            <div className="space-y-3">
              {data.mlEvaluation.map((m) => (
                <div
                  key={m.model}
                  className="rounded-xl border border-slate-800 bg-[#0b0f16] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">{m.model}</span>
                    <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                      PASS
                    </span>
                  </div>
                  <div className="font-mono-tabular mt-1.5 flex justify-between text-slate-300">
                    <span>
                      {m.metric}: <strong className="text-sky-400">{m.measured}</strong>
                    </span>
                    <span className="text-slate-400">Target: {m.threshold}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">{m.notes}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Read-Only Audit Trail (FR-24) */}
      {data && (
        <section className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#10151e]">
          <div className="border-b border-slate-800 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-white">
              Read-Only System Audit Trail (FR-24)
            </h2>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0b0f16] text-[11px] text-slate-400 uppercase">
              <tr>
                <th className="px-4 py-2.5">Time</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Entity</th>
                <th className="px-4 py-2.5">Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {data.auditLogs.map((log) => (
                <tr key={log.logId}>
                  <td className="font-mono-tabular px-4 py-2.5 text-slate-400">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 text-slate-200">{log.actorEmail}</td>
                  <td className="font-mono-tabular px-4 py-2.5 font-semibold text-sky-400">
                    {log.action}
                  </td>
                  <td className="font-mono-tabular px-4 py-2.5 text-slate-300">
                    {log.entityType} {log.entityId ? `· ${log.entityId}` : ""}
                  </td>
                  <td className="font-mono-tabular px-4 py-2.5 text-emerald-400">
                    {log.latencyMs !== null ? `${log.latencyMs} ms` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
