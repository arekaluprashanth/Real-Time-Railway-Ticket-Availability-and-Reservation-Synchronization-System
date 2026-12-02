"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Download,
  Loader2,
  Plus,
  Power,
  RefreshCw,
  ShieldAlert,
  Sliders,
  TrainFront,
  Users,
  Zap,
} from "lucide-react";
import { useRailSync } from "@/components/RailSyncProvider";
import type {
  AuthUser,
  CoachClass,
  Station,
  TrainSearchResult,
  UserRole,
} from "@/types/railsync";

interface AdminOverview {
  telemetry: {
    activeConnections: number;
    aiServiceEnabled: boolean;
    totals: {
      users: number;
      activeTrains: number;
      bookings: number;
      confirmedBookings: number;
      cancelledBookings: number;
    };
    recentEvents: Array<{
      eventId: number;
      eventType: string;
      trainNumber: string;
      classType: string;
      availableSeats: number;
      totalSeats: number;
      message: string;
      createdAt: string;
    }>;
  };
  trains: Array<{
    trainId: string;
    trainNumber: string;
    trainName: string;
    trainType: string;
    distanceKm: number;
    isActive: boolean;
    sourceCode: string;
    destCode: string;
  }>;
  users: AuthUser[];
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

export default function AdminPage() {
  const { user, authLoading, pushToast } = useRailSync();
  const todayStr = new Date().toISOString().slice(0, 10);

  const [tab, setTab] = useState<"control" | "trains" | "users" | "logs">(
    "control"
  );
  const [data, setData] = useState<AdminOverview | null>(null);
  const [schedules, setSchedules] = useState<TrainSearchResult[]>([]);
  const [stations, setStations] = useState<Station[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Quota form state
  const [quotaScheduleId, setQuotaScheduleId] = useState("");
  const [quotaClass, setQuotaClass] = useState<CoachClass>("3A");
  const [quotaTotal, setQuotaTotal] = useState(72);
  const [quotaAvail, setQuotaAvail] = useState(20);
  const [quotaFare, setQuotaFare] = useState(1240);

  // New train form state
  const [newTrainNumber, setNewTrainNumber] = useState("");
  const [newTrainName, setNewTrainName] = useState("");
  const [newSrc, setNewSrc] = useState("ADI");
  const [newDst, setNewDst] = useState("MMCT");
  const [newDistance, setNewDistance] = useState(491);
  const [newDate, setNewDate] = useState(todayStr);
  const [newDepTime, setNewDepTime] = useState("14:30");
  const [newDuration, setNewDuration] = useState(360);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, trRes, stRes] = await Promise.all([
        fetch("/api/v1/admin/overview", { cache: "no-store" }),
        fetch(`/api/v1/trains/search?date=${todayStr}`, { cache: "no-store" }),
        fetch("/api/v1/stations", { cache: "no-store" }),
      ]);
      if (ovRes.ok) {
        const ov = (await ovRes.json()) as AdminOverview;
        setData(ov);
      }
      if (trRes.ok) {
        const tr = await trRes.json();
        const list = (tr.trains ?? []) as TrainSearchResult[];
        setSchedules(list);
        if (!quotaScheduleId && list[0]) {
          setQuotaScheduleId(list[0].scheduleId);
          const cls = list[0].inventory.find((i) => i.classType === "3A");
          if (cls) {
            setQuotaTotal(cls.totalSeats);
            setQuotaAvail(cls.availableSeats);
            setQuotaFare(cls.baseFare);
          }
        }
      }
      if (stRes.ok) {
        const st = await stRes.json();
        setStations(st.stations ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [todayStr, quotaScheduleId]);

  useEffect(() => {
    if (user?.role === "ROLE_ADMIN") {
      loadAll();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [user, authLoading, loadAll]);

  const runSimulation = async (
    action: "BOOK_SYNTHETIC" | "RELEASE_SYNTHETIC" | "TOGGLE_AI",
    aiEnabled?: boolean
  ) => {
    setBusyAction(action);
    try {
      const res = await fetch("/api/v1/admin/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, aiEnabled }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Simulation failed");

      pushToast({
        tone: "info",
        title:
          action === "TOGGLE_AI"
            ? `AI Service ${json.aiServiceEnabled ? "Online" : "Simulated Offline"}`
            : "Live Event Published",
        description: json.event?.message ?? "System setting updated.",
      });
      await loadAll();
    } catch (err) {
      pushToast({
        tone: "danger",
        title: "Simulation Error",
        description: err instanceof Error ? err.message : "Failed",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleQuotaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quotaScheduleId) return;
    setBusyAction("QUOTA");
    try {
      const res = await fetch("/api/v1/admin/quotas", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scheduleId: quotaScheduleId,
          classType: quotaClass,
          totalSeats: quotaTotal,
          availableSeats: quotaAvail,
          baseFare: quotaFare,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Update failed");
      pushToast({
        tone: "success",
        title: "Coach Quota Broadcast",
        description: `Updated ${quotaClass} quota to ${quotaAvail}/${quotaTotal} seats.`,
      });
      await loadAll();
    } catch (err) {
      pushToast({
        tone: "danger",
        title: "Quota update failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleScheduleCancelToggle = async (
    scheduleId: string,
    nextCancelled: boolean
  ) => {
    setBusyAction(`CANCEL-${scheduleId}`);
    try {
      const res = await fetch("/api/v1/admin/quotas", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduleId, isCancelled: nextCancelled }),
      });
      if (!res.ok) throw new Error("Failed to toggle schedule");
      pushToast({
        tone: nextCancelled ? "warning" : "success",
        title: nextCancelled ? "Schedule Cancelled" : "Schedule Restored",
        description: "Change broadcast to all live search clients.",
      });
      await loadAll();
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateTrain = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction("CREATE_TRAIN");
    try {
      const res = await fetch("/api/v1/admin/trains", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trainNumber: newTrainNumber,
          trainName: newTrainName,
          sourceCode: newSrc,
          destCode: newDst,
          trainType: "SUPERFAST",
          distanceKm: Number(newDistance),
          journeyDate: newDate,
          departureTime: newDepTime,
          durationMinutes: Number(newDuration),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not create train");

      pushToast({
        tone: "success",
        title: `Train ${newTrainNumber} Created`,
        description: `${newTrainName} scheduled for ${newDate}.`,
      });
      setNewTrainNumber("");
      setNewTrainName("");
      await loadAll();
    } catch (err) {
      pushToast({
        tone: "danger",
        title: "Train creation failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleTrain = async (trainId: string, nextActive: boolean) => {
    setBusyAction(`TR-${trainId}`);
    try {
      await fetch("/api/v1/admin/trains", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trainId, isActive: nextActive }),
      });
      await loadAll();
    } finally {
      setBusyAction(null);
    }
  };

  const handleUserUpdate = async (
    targetUserId: string,
    patch: { role?: UserRole; isActive?: boolean }
  ) => {
    setBusyAction(`USR-${targetUserId}`);
    try {
      const res = await fetch("/api/v1/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId, ...patch }),
      });
      if (!res.ok) throw new Error("Update failed");
      pushToast({
        tone: "success",
        title: "User Updated",
        description: "Account permissions updated in PostgreSQL.",
      });
      await loadAll();
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportBackup = () => {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `railsync-admin-backup-${todayStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (authLoading || loading) {
    return (
      <div className="flex h-72 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
      </div>
    );
  }

  if (!user || user.role !== "ROLE_ADMIN") {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-[#10151e] p-8 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-amber-400" />
        <h1 className="mt-3 text-lg font-bold text-white">
          Administrator Access Required
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          This console is protected by RBAC middleware (ROLE_ADMIN only). Sign in
          with the Administrator demo account on the login page to test it.
        </p>
        <Link
          href="/login"
          className="mt-4 inline-block rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950"
        >
          Sign In as Admin
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            System Administrator Console
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage trains, schedules, coach quotas, user RBAC roles, and live
            WebSocket/SSE traffic (FR-13 to FR-20).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#10151e] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/20"
          >
            <Download className="h-3.5 w-3.5" />
            Export Snapshot
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      {data && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-xl border border-slate-800 bg-[#10151e] p-4">
            <p className="text-[11px] text-slate-400">Active Streams</p>
            <p className="font-mono-tabular mt-1 text-2xl font-bold text-emerald-400">
              {data.telemetry.activeConnections}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#10151e] p-4">
            <p className="text-[11px] text-slate-400">Active Trains</p>
            <p className="font-mono-tabular mt-1 text-2xl font-bold text-white">
              {data.telemetry.totals.activeTrains}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#10151e] p-4">
            <p className="text-[11px] text-slate-400">Confirmed PNRs</p>
            <p className="font-mono-tabular mt-1 text-2xl font-bold text-sky-400">
              {data.telemetry.totals.confirmedBookings}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#10151e] p-4">
            <p className="text-[11px] text-slate-400">Cancelled PNRs</p>
            <p className="font-mono-tabular mt-1 text-2xl font-bold text-rose-400">
              {data.telemetry.totals.cancelledBookings}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#10151e] p-4">
            <p className="text-[11px] text-slate-400">Registered Users</p>
            <p className="font-mono-tabular mt-1 text-2xl font-bold text-white">
              {data.telemetry.totals.users}
            </p>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        {[
          { id: "control", label: "Live Control & Quotas", icon: Sliders },
          { id: "trains", label: "Trains & Schedules", icon: TrainFront },
          { id: "users", label: "Users & RBAC", icon: Users },
          { id: "logs", label: "Audit & Sync Logs", icon: Activity },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                tab === item.id
                  ? "bg-sky-500 text-slate-950"
                  : "border border-slate-800 bg-[#10151e] text-slate-300 hover:bg-slate-800"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Live Control & Quotas */}
      {tab === "control" && data && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-6">
            {/* Simulator Controls */}
            <section className="rounded-2xl border border-slate-800 bg-[#10151e] p-5">
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-400" />
                <h2 className="text-sm font-semibold text-white">
                  Real-Time Stream &amp; Fault Simulators
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Trigger live seat changes across all open browser tabs or test
                FR-36 AI outage resilience.
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => runSimulation("BOOK_SYNTHETIC")}
                  className="rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  Simulate Seat Booking (-1)
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => runSimulation("RELEASE_SYNTHETIC")}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                >
                  Simulate Cancellation (+1)
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    runSimulation("TOGGLE_AI", !data.telemetry.aiServiceEnabled)
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold ${
                    data.telemetry.aiServiceEnabled
                      ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                      : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  {data.telemetry.aiServiceEnabled
                    ? "Simulate AI Outage"
                    : "Restore AI Service"}
                </button>
              </div>
            </section>

            {/* Coach Quota Configurator (FR-16) */}
            <section className="rounded-2xl border border-slate-800 bg-[#10151e] p-5">
              <h2 className="text-sm font-semibold text-white">
                Coach Quota Configuration (FR-16)
              </h2>
              <form onSubmit={handleQuotaSubmit} className="mt-4 space-y-3">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Schedule (Today)
                  </label>
                  <select
                    value={quotaScheduleId}
                    onChange={(e) => setQuotaScheduleId(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-[#090c11] px-3 py-2 text-xs text-white"
                  >
                    {schedules.map((s) => (
                      <option key={s.scheduleId} value={s.scheduleId}>
                        {s.trainNumber} · {s.trainName} ({s.sourceCode}→{s.destCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Class
                    </label>
                    <select
                      value={quotaClass}
                      onChange={(e) =>
                        setQuotaClass(e.target.value as CoachClass)
                      }
                      className="font-mono-tabular w-full rounded-xl border border-slate-700 bg-[#090c11] px-2.5 py-2 text-xs text-white"
                    >
                      <option value="1A">1A</option>
                      <option value="2A">2A</option>
                      <option value="3A">3A</option>
                      <option value="SL">SL</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Total Seats
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      value={quotaTotal}
                      onChange={(e) => setQuotaTotal(Number(e.target.value))}
                      className="font-mono-tabular w-full rounded-xl border border-slate-700 bg-[#090c11] px-2.5 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Available
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={quotaTotal}
                      value={quotaAvail}
                      onChange={(e) => setQuotaAvail(Number(e.target.value))}
                      className="font-mono-tabular w-full rounded-xl border border-slate-700 bg-[#090c11] px-2.5 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Fare (₹)
                    </label>
                    <input
                      type="number"
                      min={50}
                      value={quotaFare}
                      onChange={(e) => setQuotaFare(Number(e.target.value))}
                      className="font-mono-tabular w-full rounded-xl border border-slate-700 bg-[#090c11] px-2.5 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busyAction === "QUOTA"}
                  className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                >
                  Apply &amp; Broadcast Quota
                </button>
              </form>
            </section>
          </div>

          {/* Schedule Cancellation Toggles (FR-15) */}
          <section className="rounded-2xl border border-slate-800 bg-[#10151e] p-5 lg:col-span-6">
            <h2 className="text-sm font-semibold text-white">
              Today&apos;s Schedules Status (FR-15)
            </h2>
            <div className="mt-3 max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
              {schedules.map((s) => (
                <div
                  key={s.scheduleId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0b0f16] p-3 text-xs"
                >
                  <div>
                    <p className="font-mono-tabular font-bold text-sky-400">
                      {s.trainNumber} · {s.sourceCode} → {s.destCode}
                    </p>
                    <p className="font-medium text-white">{s.trainName}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === `CANCEL-${s.scheduleId}`}
                    onClick={() =>
                      handleScheduleCancelToggle(s.scheduleId, !s.isCancelled)
                    }
                    className={`rounded-lg border px-3 py-1.5 text-[11px] font-semibold ${
                      s.isCancelled
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-rose-500/40 bg-rose-500/10 text-rose-300"
                    }`}
                  >
                    {s.isCancelled ? "Restore Schedule" : "Mark Cancelled"}
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Trains & Routes Management */}
      {tab === "trains" && data && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-800 bg-[#10151e] p-5 lg:col-span-5">
            <div className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-white">
                Add Train &amp; Schedule (FR-14 / FR-15)
              </h2>
            </div>
            <form onSubmit={handleCreateTrain} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Train Number
                  </label>
                  <input
                    type="text"
                    required
                    value={newTrainNumber}
                    onChange={(e) => setNewTrainNumber(e.target.value)}
                    placeholder="e.g. 22990"
                    className="font-mono-tabular w-full rounded-lg border border-slate-700 bg-[#090c11] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Distance (km)
                  </label>
                  <input
                    type="number"
                    required
                    min={20}
                    value={newDistance}
                    onChange={(e) => setNewDistance(Number(e.target.value))}
                    className="font-mono-tabular w-full rounded-lg border border-slate-700 bg-[#090c11] px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Train Name
                </label>
                <input
                  type="text"
                  required
                  value={newTrainName}
                  onChange={(e) => setNewTrainName(e.target.value)}
                  placeholder="e.g. Saurashtra Intercity SF"
                  className="w-full rounded-lg border border-slate-700 bg-[#090c11] px-3 py-2 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Source Station
                  </label>
                  <select
                    value={newSrc}
                    onChange={(e) => setNewSrc(e.target.value)}
                    className="font-mono-tabular w-full rounded-lg border border-slate-700 bg-[#090c11] px-3 py-2 text-xs text-white"
                  >
                    {stations.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.code} · {st.city}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Destination Station
                  </label>
                  <select
                    value={newDst}
                    onChange={(e) => setNewDst(e.target.value)}
                    className="font-mono-tabular w-full rounded-lg border border-slate-700 bg-[#090c11] px-3 py-2 text-xs text-white"
                  >
                    {stations.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.code} · {st.city}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Date
                  </label>
                  <input
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="font-mono-tabular w-full rounded-lg border border-slate-700 bg-[#090c11] px-2 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Dep (IST)
                  </label>
                  <input
                    type="time"
                    value={newDepTime}
                    onChange={(e) => setNewDepTime(e.target.value)}
                    className="font-mono-tabular w-full rounded-lg border border-slate-700 bg-[#090c11] px-2 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Mins
                  </label>
                  <input
                    type="number"
                    min={30}
                    value={newDuration}
                    onChange={(e) => setNewDuration(Number(e.target.value))}
                    className="font-mono-tabular w-full rounded-lg border border-slate-700 bg-[#090c11] px-2 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busyAction === "CREATE_TRAIN"}
                className="w-full rounded-lg bg-sky-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
              >
                Create Train &amp; Inventory
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-slate-800 bg-[#10151e] p-5 lg:col-span-7">
            <h2 className="text-sm font-semibold text-white">
              Registered Fleet ({data.trains.length})
            </h2>
            <div className="mt-3 max-h-[450px] space-y-2 overflow-y-auto">
              {data.trains.map((t) => (
                <div
                  key={t.trainId}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0b0f16] px-4 py-3 text-xs"
                >
                  <div>
                    <p className="font-mono-tabular font-bold text-sky-400">
                      {t.trainNumber} · {t.sourceCode} → {t.destCode} ({t.distanceKm} km)
                    </p>
                    <p className="font-medium text-white">{t.trainName}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === `TR-${t.trainId}`}
                    onClick={() => handleToggleTrain(t.trainId, !t.isActive)}
                    className={`rounded-lg border px-3 py-1.5 text-[11px] font-semibold ${
                      t.isActive
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-700 bg-slate-800 text-slate-400"
                    }`}
                  >
                    {t.isActive ? "Active" : "Deactivated"}
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: Users & RBAC */}
      {tab === "users" && data && (
        <section className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#10151e]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-[#0b0f16] text-[11px] text-slate-400 uppercase">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role (RBAC)</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {data.users.map((u) => (
                <tr key={u.userId}>
                  <td className="px-4 py-3 font-medium text-white">{u.name}</td>
                  <td className="font-mono-tabular px-4 py-3 text-slate-300">
                    {u.email}
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={u.role}
                      disabled={busyAction === `USR-${u.userId}`}
                      onChange={(e) =>
                        handleUserUpdate(u.userId, {
                          role: e.target.value as UserRole,
                        })
                      }
                      className="font-mono-tabular rounded-lg border border-slate-700 bg-[#090c11] px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="ROLE_PASSENGER">ROLE_PASSENGER</option>
                      <option value="ROLE_ADMIN">ROLE_ADMIN</option>
                      <option value="ROLE_AUDITOR">ROLE_AUDITOR</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      disabled={busyAction === `USR-${u.userId}`}
                      onClick={() =>
                        handleUserUpdate(u.userId, { isActive: !u.isActive })
                      }
                      className={`rounded-lg border px-3 py-1 text-[11px] font-semibold ${
                        u.isActive
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : "border-rose-500/40 bg-rose-500/15 text-rose-300"
                      }`}
                    >
                      {u.isActive ? "Active" : "Disabled"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* TAB 4: Audit & Sync Logs */}
      {tab === "logs" && data && (
        <section className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#10151e]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-[#0b0f16] text-[11px] text-slate-400 uppercase">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Latency</th>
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
