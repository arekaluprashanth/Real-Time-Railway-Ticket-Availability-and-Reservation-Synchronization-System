"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Loader2,
  Lock,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useRailSync } from "./RailSyncProvider";
import type {
  AlternativeRecommendation,
  BerthPreference,
  BookingRecord,
  CoachClass,
  Gender,
  InventoryItem,
  PassengerInput,
  TrainSearchResult,
} from "@/types/railsync";

export function BookingModal({
  train,
  initialClass,
  onClose,
  onBooked,
  onSelectAlternative,
}: {
  train: TrainSearchResult;
  initialClass: CoachClass;
  onClose: () => void;
  onBooked: (booking: BookingRecord) => void;
  onSelectAlternative: (alt: AlternativeRecommendation) => void;
}) {
  const { user, pushToast } = useRailSync();
  const [selectedClass, setSelectedClass] = useState<CoachClass>(initialClass);
  const [passengers, setPassengers] = useState<PassengerInput[]>([
    {
      name: user?.name || "",
      age: 24,
      gender: "M",
      berthPreference: "LB",
    },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alternatives, setAlternatives] = useState<AlternativeRecommendation[]>([]);

  const inv: InventoryItem | undefined = useMemo(
    () => train.inventory.find((i) => i.classType === selectedClass),
    [train.inventory, selectedClass]
  );

  const fare = useMemo(() => {
    const base = inv?.baseFare ?? 0;
    const count = passengers.length;
    const ticketBase = base * count;
    const reservationCharge = 40 * count;
    const superfastCharge = 30 * count;
    const gst = Math.round((ticketBase + reservationCharge) * 0.05);
    return {
      ticketBase,
      reservationCharge,
      superfastCharge,
      gst,
      total: ticketBase + reservationCharge + superfastCharge + gst,
    };
  }, [inv, passengers.length]);

  const addPassenger = () => {
    if (passengers.length >= 6) return;
    setPassengers((prev) => [
      ...prev,
      { name: "", age: 25, gender: "F", berthPreference: "NONE" },
    ]);
  };

  const removePassenger = (index: number) => {
    if (passengers.length <= 1) return;
    setPassengers((prev) => prev.filter((_, idx) => idx !== index));
  };

  const updatePassenger = <K extends keyof PassengerInput>(
    index: number,
    field: K,
    value: PassengerInput[K]
  ) => {
    setPassengers((prev) =>
      prev.map((p, idx) => (idx === index ? { ...p, [field]: value } : p))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAlternatives([]);

    if (!user) {
      setError("Please sign in first to complete your reservation.");
      return;
    }

    for (let i = 0; i < passengers.length; i++) {
      if (passengers[i].name.trim().length < 2) {
        setError(`Enter a valid name for Passenger ${i + 1}.`);
        return;
      }
      if (passengers[i].age < 1 || passengers[i].age > 120) {
        setError(`Enter a valid age (1–120) for Passenger ${i + 1}.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/bookings/reserve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scheduleId: train.scheduleId,
          classType: selectedClass,
          passengers,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (Array.isArray(json.alternatives)) {
          setAlternatives(json.alternatives);
        }
        throw new Error(json.error || "Reservation failed");
      }

      pushToast({
        tone: "success",
        title: `Booking Confirmed · PNR ${json.pnr}`,
        description: `Reserved ${passengers.length} seat(s) in ${selectedClass} on ${train.trainNumber} (${json.latencyMs} ms).`,
      });
      onBooked(json.ticket as BookingRecord);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Booking failed");
    } finally {
      setSubmitting(false);
    }
  };

  const isSoldOut = !inv || inv.availableSeats === 0 || train.isCancelled;
  const insufficient = inv ? passengers.length > inv.availableSeats : true;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reserve Railway Tickets"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-[#10151e] p-6 shadow-2xl">
        <div className="mb-5 flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <p className="font-mono-tabular text-xs font-semibold text-sky-400">
              {train.trainNumber} · {train.sourceCode} → {train.destCode} ·{" "}
              {train.journeyDate}
            </p>
            <h2 className="mt-0.5 text-lg font-bold text-white">
              {train.trainName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close booking modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Class Switcher with Live Count */}
        <div className="mb-5">
          <label className="mb-2 block text-xs font-semibold text-slate-400 uppercase">
            Select Travel Class (Live Synced)
          </label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {train.inventory.map((item) => {
              const active = item.classType === selectedClass;
              return (
                <button
                  key={item.classType}
                  type="button"
                  onClick={() => setSelectedClass(item.classType)}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    active
                      ? "border-sky-500 bg-sky-500/15"
                      : "border-slate-800 bg-[#0b0f16] hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular text-xs font-bold text-white">
                      {item.classType}
                    </span>
                    <span className="font-mono-tabular text-xs text-slate-300">
                      ₹{item.baseFare}
                    </span>
                  </div>
                  <p
                    className={`mt-1 text-[11px] font-semibold ${
                      item.availableSeats === 0
                        ? "text-rose-400"
                        : item.availableSeats <= 2
                        ? "text-amber-300"
                        : "text-emerald-400"
                    }`}
                  >
                    {item.availableSeats === 0
                      ? "SOLD OUT"
                      : `${item.availableSeats} seats`}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {!user && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200">
            <span>Sign in to reserve seats under your Passenger account.</span>
            <Link
              href="/login"
              onClick={onClose}
              className="rounded-lg bg-amber-400 px-3 py-1.5 font-semibold text-slate-950 transition hover:bg-amber-300"
            >
              Sign In Now
            </Link>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Passenger Details ({passengers.length}/6)
            </h3>
            <button
              type="button"
              onClick={addPassenger}
              disabled={passengers.length >= 6}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Passenger
            </button>
          </div>

          <div className="space-y-3">
            {passengers.map((p, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-800 bg-[#0b0f16] p-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-5">
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={p.name}
                    onChange={(e) => updatePassenger(idx, "name", e.target.value)}
                    placeholder="e.g. Aarav Patel"
                    className="w-full rounded-lg border border-slate-700 bg-[#10151e] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Age
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={120}
                    value={p.age}
                    onChange={(e) =>
                      updatePassenger(idx, "age", Number(e.target.value) || 1)
                    }
                    className="font-mono-tabular w-full rounded-lg border border-slate-700 bg-[#10151e] px-2.5 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Sex
                  </label>
                  <select
                    value={p.gender}
                    onChange={(e) =>
                      updatePassenger(idx, "gender", e.target.value as Gender)
                    }
                    className="w-full rounded-lg border border-slate-700 bg-[#10151e] px-2 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                  >
                    <option value="M">Male</option>
                    <option value="F">Female</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
                <div className="flex items-end gap-2 sm:col-span-3">
                  <div className="flex-1">
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Berth
                    </label>
                    <select
                      value={p.berthPreference}
                      onChange={(e) =>
                        updatePassenger(
                          idx,
                          "berthPreference",
                          e.target.value as BerthPreference
                        )
                      }
                      className="w-full rounded-lg border border-slate-700 bg-[#10151e] px-2 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                    >
                      <option value="NONE">Any</option>
                      <option value="LB">Lower (LB)</option>
                      <option value="MB">Middle (MB)</option>
                      <option value="UB">Upper (UB)</option>
                      <option value="SL">Side Lower</option>
                      <option value="SU">Side Upper</option>
                    </select>
                  </div>
                  {passengers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removePassenger(idx)}
                      aria-label={`Remove passenger ${idx + 1}`}
                      className="rounded-lg border border-slate-800 p-2 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Live Fare Breakdown */}
          <div className="rounded-xl border border-slate-800 bg-[#0b0f16] p-4 text-xs">
            <div className="flex justify-between text-slate-400">
              <span>
                Base Fare ({passengers.length} × ₹{inv?.baseFare ?? 0})
              </span>
              <span className="font-mono-tabular text-slate-200">
                ₹{fare.ticketBase.toFixed(2)}
              </span>
            </div>
            <div className="mt-1.5 flex justify-between text-slate-400">
              <span>Reservation &amp; Superfast Charges</span>
              <span className="font-mono-tabular text-slate-200">
                ₹{(fare.reservationCharge + fare.superfastCharge).toFixed(2)}
              </span>
            </div>
            <div className="mt-1.5 flex justify-between text-slate-400">
              <span>GST (5%)</span>
              <span className="font-mono-tabular text-slate-200">
                ₹{fare.gst.toFixed(2)}
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-800 pt-2.5 text-sm font-bold text-white">
              <span>Total Payable (Simulated)</span>
              <span className="font-mono-tabular text-sky-400">
                ₹{fare.total.toFixed(2)}
              </span>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {alternatives.length > 0 && (
            <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
              <p className="text-xs font-semibold text-emerald-300">
                Recommended Corridor Alternatives (±4h Window):
              </p>
              {alternatives.map((alt) => (
                <div
                  key={`${alt.scheduleId}-${alt.classType}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0b0f16] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-white">
                      {alt.trainNumber} · {alt.trainName}
                    </p>
                    <p className="text-[11px] text-slate-400">{alt.reason}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectAlternative(alt)}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950"
                  >
                    Switch <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Lock className="h-3.5 w-3.5 text-emerald-400" />
              Protected by SELECT ... FOR UPDATE row locking
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || isSoldOut || insufficient || !user}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {isSoldOut
                  ? "SOLD OUT"
                  : insufficient
                  ? `Only ${inv?.availableSeats ?? 0} left`
                  : "Confirm & Issue e-Ticket"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
